/* =========================================================
   어벤져스타워 — missions.js (미션창)
   하는 일(office_tasks) 하나하나를 게임 미션처럼 보여 준다.
   - 목표(단계) 체크리스트: office_tasks.detail 안의 `- [ ] 할 일` / `- [x] 한 일` 줄
     (비서가 PATCH 로 detail·progress 를 바꾸면 그대로 반영된다)
   - 진행률은 체크한 목표 수로 자동 계산, 모두 체크하면 완료
   - 미션에 연결된 자료(office_docs.task_id)를 바로 열고, 보고서를 바로 쓸 수 있다
   app.js 전역(projectRows, saveTask, openTaskSheet …)을 그대로 쓴다.
   ========================================================= */
(function () {
  'use strict';

  const STEP_RE = /^\s*[-*]\s*\[( |x|X)\]\s*(.+?)\s*$/;
  const B_LABEL = { doing: '진행중', wait: '대기', done: '완료' };
  let tab = 'doing';
  let teamF = 'all';
  let curId = null;
  let dailyHtml = '';

  function parse(detail) {
    const steps = [];
    const note = [];
    String(detail || '').replace(/\r\n?/g, '\n').split('\n').forEach((l) => {
      const m = STEP_RE.exec(l);
      if (m) steps.push({ done: m[1] !== ' ', text: m[2] });
      else note.push(l);
    });
    return { steps, note: note.join('\n').trim() };
  }
  function build(steps, note) {
    const s = steps.map((x) => `- [${x.done ? 'x' : ' '}] ${x.text}`).join('\n');
    return [s, note].filter(Boolean).join('\n');
  }

  const rows = () => { try { return projectRows(); } catch (e) { return []; } };
  const rowOf = (id) => rows().find((r) => String(r.id) === String(id)) || null;
  const ownerId = (r) => normSender(r.owner) || null;
  const teamIdOf = (r) => { const t = ownerId(r) ? teamOf(ownerId(r)) : null; return t ? t.id : 'all'; };
  const teamLabel = (r) => { const t = ownerId(r) ? teamOf(ownerId(r)) : null; return t ? `${t.emoji} ${t.name}` : '지원'; };
  const pct = (r) => Math.max(0, Math.min(100, Math.round(Number(r.progress) || 0)));
  const av = (r) => { const id = ownerId(r); const a = id && typeof charArt === 'function' ? charArt(id) : null; return a || `<span class="doc-av-x">${esc(String(r.owner || '?').slice(0, 1))}</span>`; };
  const docCount = (r) => (window.Archive ? Archive.docsOfTask(r.id).length : 0);
  const stepInfo = (r) => { const p = parse(r.detail); const d = p.steps.filter((s) => s.done).length; return { total: p.steps.length, done: d }; };
  const notify = () => document.dispatchEvent(new CustomEvent('tower:data', { detail: { tasks: true } }));

  /* ---------------- 보드 ---------------- */
  function cardHtml(r) {
    const b = taskBucket(r.status);
    const si = stepInfo(r);
    const dc = docCount(r);
    return `<button class="ms-card is-${b}" type="button" data-ms="${esc(r.id)}">
      <span class="ms-av">${av(r)}</span>
      <span class="ms-main"><b>${esc(r.emoji || '📌')} ${esc(r.title)}</b>
        <span class="ms-meta">${esc(r.owner || '미정')} · ${esc(teamLabel(r))}${si.total ? ` · 목표 ${si.done}/${si.total}` : ''}</span>
        <span class="gb st"><i style="width:${pct(r)}%"></i></span></span>
      <span class="ms-side"><em class="ms-chip is-${b}">${b === 'done' ? '완료' : `${pct(r)}%`}</em>${dc ? `<small>📁 ${dc}</small>` : ''}</span>
    </button>`;
  }

  function boardHtml() {
    const all = rows();
    const inTeam = all.filter((r) => teamF === 'all' || teamIdOf(r) === teamF);
    const count = { doing: 0, wait: 0, done: 0 };
    inTeam.forEach((r) => { count[taskBucket(r.status)] += 1; });
    const list = inTeam.filter((r) => tab === 'all' || taskBucket(r.status) === tab)
      .sort((a, b) => ({ doing: 0, wait: 1, done: 2 }[taskBucket(a.status)] - { doing: 0, wait: 1, done: 2 }[taskBucket(b.status)]) || (pct(b) - pct(a)));
    const tabs = [['doing', '진행중'], ['wait', '대기'], ['done', '완료'], ['all', '전체']]
      .map(([id, l]) => `<button type="button" class="seg-btn ${tab === id ? 'is-active' : ''}" data-ms-tab="${id}">${l}${id !== 'all' ? ` ${count[id]}` : ''}</button>`).join('');
    const teams = [{ id: 'all', label: '모든 팀' }].concat(((state && state.teams) || []).map((t) => ({ id: t.id, label: `${t.emoji} ${t.name}` })));
    const teamChips = teams.map((t) => `<button type="button" class="doc-chip ${teamF === t.id ? 'is-active' : ''}" data-ms-team="${t.id}">${esc(t.label)}</button>`).join('');
    return `<div class="ms-sum"><span><b>${count.doing}</b>진행</span><span><b>${count.wait}</b>대기</span><span><b>${count.done}</b>완료</span>
        <button class="text-btn" type="button" data-ms-new>＋ 새 미션</button></div>
      <div class="seg is-fill">${tabs}</div>
      <div class="doc-chips">${teamChips}</div>
      <div class="ms-list">${list.length ? list.map(cardHtml).join('') : '<p class="gr-empty">이 조건의 미션이 없어요. ＋ 새 미션으로 시작해 보세요.</p>'}</div>
      ${dailyHtml ? `<h4 class="sh-h">오늘의 일일 미션</h4><ul class="mission-list">${dailyHtml}</ul>` : ''}`;
  }

  function board(opts) {
    if (opts && opts.daily !== undefined) dailyHtml = opts.daily;
    curId = null;
    openSheet({
      emoji: '🎯', title: '미션 보드', sub: '미션을 열면 목표·자료·보고서를 한 번에 볼 수 있어요. 완료하면 +60 XP · +50🪙',
      html: boardHtml(),
      onClick: (e) => {
        const t = e.target.closest('[data-ms-tab]');
        if (t) { tab = t.dataset.msTab; rerender(); return; }
        const tm = e.target.closest('[data-ms-team]');
        if (tm) { teamF = tm.dataset.msTeam; rerender(); return; }
        if (e.target.closest('[data-ms-new]')) { openTaskSheet(null); return; }
        const c = e.target.closest('[data-ms]');
        if (c) open(c.dataset.ms);
      }
    });
  }
  function rerender() {
    const body = document.getElementById('sheet-body');
    if (body) { const top = body.scrollTop; body.innerHTML = boardHtml(); body.scrollTop = top; }
  }

  /* ---------------- 미션창 ---------------- */
  function open(id) {
    const r = rowOf(id);
    if (!r) { toast('미션을 찾지 못했어요', 'error'); return; }
    curId = String(r.id);
    const b = taskBucket(r.status);
    const p = parse(r.detail);
    const docs = window.Archive ? Archive.docsOfTask(r.id) : [];
    const oid = ownerId(r);
    const steps = p.steps.map((s, i) => `<li class="ms-stepli ${s.done ? 'is-done' : ''}"><button type="button" class="ms-step" data-ms-step="${i}" aria-pressed="${s.done}"><span class="ms-cb" aria-hidden="true"></span><span class="ms-st">${esc(s.text)}</span></button><button type="button" class="ms-sdel" data-ms-sdel="${i}" aria-label="목표 삭제">✕</button></li>`).join('');
    const done = p.steps.filter((s) => s.done).length;
    const tags = (r.tags || []).map((t) => `<span class="doc-tag">#${esc(t)}</span>`).join('');
    const hasGame = window.TowerGame && typeof window.TowerGame.order === 'function' && oid && oid !== 'seunghu';
    openSheet({
      emoji: r.emoji || '📌', title: r.title, sub: `${r.owner || '미정'} · ${teamLabel(r)} · ${r.status || ''}`, doc: true,
      html: `<button class="doc-back" type="button" data-ms-back>← 미션 보드</button>
        <div class="ms-win is-${b}">
          <div class="ms-banner"><span>MISSION</span><em class="ms-chip is-${b}">${B_LABEL[b]}</em></div>
          <div class="ms-owner"><span class="ms-av">${av(r)}</span><span><b>${esc(r.owner || '미정')}</b><small>${esc(teamLabel(r))}${r.badge ? ` · ${esc(r.badge)}` : ''}</small></span></div>
          <div class="ms-prog"><span class="gb st"><i style="width:${pct(r)}%"></i></span><b>${pct(r)}%</b></div>
          <h4 class="ms-h">🎯 목표 ${p.steps.length ? `<small>${done}/${p.steps.length}</small>` : ''}</h4>
          ${p.steps.length ? `<ul class="ms-steps">${steps}</ul>` : '<p class="ms-empty">아직 목표가 없어요. 아래에 한 줄씩 추가하면 진행률이 자동으로 계산돼요.</p>'}
          <form class="ms-addstep" data-ms-add><input name="step" type="text" maxlength="80" placeholder="＋ 목표 추가 (예: 가격 3곳 비교)" autocomplete="off" /><button type="submit" class="ghost-btn">추가</button></form>
          ${r.next ? `<div class="ms-next"><b>다음 할 일</b><span>${esc(r.next)}</span></div>` : ''}
          ${p.note ? `<div class="ms-note">${esc(p.note)}</div>` : ''}
          ${tags ? `<div class="doc-head-chips">${tags}</div>` : ''}
          ${r.link && safeUrl(r.link) ? `<a class="doc-link" href="${esc(safeUrl(r.link))}" target="_blank" rel="noopener">🔗 관련 링크 열기</a>` : ''}
          <h4 class="ms-h">📁 연결된 자료 <small>${docs.length}건</small></h4>
          <div class="doc-list">${docs.length ? docs.map((d) => `<button class="doc-card" type="button" data-doc="${esc(d.id)}"><span class="doc-ico">${(Archive.KINDS.find((k) => k.id === d.kind) || {}).ico || '📄'}</span><span class="doc-main"><b>${esc(d.title)}</b><span class="doc-meta">${esc(d.author || '')} · ${esc(fmtListTime(d.updated_at))}</span></span><span class="doc-side"><em class="doc-st is-${({ 초안: 'draft', 검토중: 'review', 수정요청: 'fix', 확정: 'ok' })[d.status] || 'draft'}">${esc(d.status)}</em></span></button>`).join('') : '<p class="ms-empty">아직 올라온 자료가 없어요.</p>'}</div>
          <div class="ms-reward">🏆 완료 보상 <b>+60 XP</b> · <b>+50🪙</b></div>
          <div class="doc-actions">
            <button type="button" class="ghost-btn" data-ms-report>📁 보고서 쓰기</button>
            ${hasGame ? '<button type="button" class="ghost-btn" data-ms-order>📣 지령 내리기</button>' : ''}
            <button type="button" class="ghost-btn" data-ms-edit>✏️ 편집</button>
            ${b !== 'done' ? '<button type="button" class="primary-btn" data-ms-finish>🏁 미션 완료</button>' : '<button type="button" class="ghost-btn" data-ms-reopen>↩︎ 다시 진행</button>'}
          </div>
        </div>`,
      onClick: click,
      onSubmit: (e) => {
        if (!e.target.matches('[data-ms-add]')) return;
        e.preventDefault();
        const v = e.target.step.value.trim();
        if (!v) return;
        mutate((st) => { st.push({ done: false, text: v }); return st; });
      }
    });
  }

  function click(e) {
    const r = rowOf(curId);
    if (!r) return;
    if (e.target.closest('[data-ms-back]')) { board(); return; }
    const st = e.target.closest('[data-ms-step]');
    if (st) { const i = Number(st.dataset.msStep); mutate((s) => { s[i].done = !s[i].done; return s; }); return; }
    const sd = e.target.closest('[data-ms-sdel]');
    if (sd) { const i = Number(sd.dataset.msSdel); mutate((s) => { s.splice(i, 1); return s; }); return; }
    const dc = e.target.closest('[data-doc]');
    if (dc && window.Archive) { Archive.openDoc(dc.dataset.doc, { label: '← 미션으로', fn: () => open(r.id) }); return; }
    if (e.target.closest('[data-ms-report]') && window.Archive) {
      const oid = ownerId(r);
      Archive.openEditor(null, {
        title: `${r.title} — 보고`, task_id: String(r.id), author: r.owner && r.owner !== '미정' ? r.owner : '대장',
        team: oid && teamOf(oid) ? teamOf(oid).id : 'all', kind: 'report', status: '초안',
        from: { label: '← 미션으로', fn: () => open(r.id) }
      });
      return;
    }
    if (e.target.closest('[data-ms-order]')) { const oid = ownerId(r); closeSheet(); window.TowerGame.order(oid); return; }
    if (e.target.closest('[data-ms-edit]')) { openTaskSheet(r.id); return; }
    if (e.target.closest('[data-ms-finish]')) { finish(r, true); return; }
    if (e.target.closest('[data-ms-reopen]')) { finish(r, false); return; }
  }

  async function save(r, next) {
    const row = {
      id: r.id, title: r.title, status: next.status, progress: next.progress, owner: r.owner,
      detail: next.detail, link: r.link || null
    };
    const ok = await saveTask(row, r, true);
    if (ok) notify();
    return ok;
  }

  async function mutate(fn) {
    const r = rowOf(curId);
    if (!r) return;
    const p = parse(r.detail);
    const steps = fn(p.steps.map((s) => Object.assign({}, s))) || p.steps;
    const done = steps.filter((s) => s.done).length;
    const b = taskBucket(r.status);
    let status = r.status;
    let progress = steps.length ? Math.round((done / steps.length) * 100) : (Number(r.progress) || 0);
    if (steps.length && done === steps.length) status = '완료';
    else if (b === 'done' || (b === 'wait' && done > 0)) status = '진행중';
    if (status === '완료') progress = 100;
    const ok = await save(r, { status, progress, detail: build(steps, p.note) });
    if (ok) open(r.id);
  }

  async function finish(r, complete) {
    const p = parse(r.detail);
    const ok = await save(r, {
      status: complete ? '완료' : '진행중',
      progress: complete ? 100 : Math.min(90, Number(r.progress) || 0),
      detail: build(complete ? p.steps.map((s) => ({ done: true, text: s.text })) : p.steps, p.note)
    });
    if (ok) { toast(complete ? '🏁 미션 완료!' : '미션을 다시 진행해요'); open(r.id); }
  }

  /* 비서 카드에 붙는 "진행 중 미션" 요약 */
  function heroHtml(charId) {
    const mine = rows().filter((r) => ownerId(r) === charId && taskBucket(r.status) !== 'done')
      .sort((a, b) => pct(b) - pct(a)).slice(0, 2);
    if (!mine.length) return '';
    return `<div class="gc-ms"><span class="k">미션</span><div>${mine.map((r) => `<button type="button" class="gc-ms-row" data-ms-open="${esc(r.id)}"><b>${esc(r.title)}</b><span class="gb st"><i style="width:${pct(r)}%"></i></span><em>${pct(r)}%</em></button>`).join('')}</div></div>`;
  }

  window.Missions = { board, open, heroHtml, parse, build, activeCount: () => rows().filter((r) => taskBucket(r.status) !== 'done').length };
})();
