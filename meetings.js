/* =========================================================
   어벤져스타워 — meetings.js (회의: 안건 → 의견 → 요약 → 결정)
   전체회의는 회의실(boardroom) 채팅에서 태그로 진행한다. 이 파일은 그 글을 읽어서
   안건 카드 · 참석자별 의견 현황 · 요약 · 결정을 한눈에 보여 준다. (별도 테이블·비용 없음)

     [안건] 제목 | 배경: … | 결정할 것: … | 의견 마감: 18:00
     [의견] 찬성|반대|조건부 | 근거 한두 줄            (뒤에 #<안건 글 id> 를 붙이면 그 안건에)
     [요약] …                                        (팀장이 자기 팀 의견 정리)
     [결정] …                                        (대장)

   [의견]·[요약]·[결정] 은 번호를 안 붙이면 가장 최근 안건에 붙는다.
   app.js 전역(allMessages, parseContent, charById …)을 그대로 쓴다.
   ========================================================= */
(function () {
  'use strict';

  const TAG_RE = /^\s*\[(안건|의견|요약|결정)(?:\s*#\s*(\d+))?\]\s*([\s\S]*)$/;
  const PARTICIPANTS = ['huhu', 'muse', 'gemini', 'cue', 'vooy'];
  const STANCE_RE = /^[\s*_~`>\-–—:：.,·|]*(찬성|반대|조건부(?:\s*찬성)?|보류|중립)/;
  const LABELS = [
    [/^(제목|안건)\s*[:：]/, 'title'], [/^배경\s*[:：]/, 'background'],
    [/^(결정할\s*것|결정\s*사항|논의)\s*[:：]/, 'decide'], [/^(의견\s*)?마감\s*[:：]/, 'deadline']
  ];
  let tab = 'open';
  let curId = null;

  /* ---------------- 파싱 ---------------- */
  function bodyOf(m) {
    const t = typeof parseContent === 'function' ? parseContent(m.text).text : String(m.text || '');
    return t.replace(/^\s*(@\S+\s*)+/, '').trim();   /* 앞의 @멘션은 뗀다 */
  }

  function parseDeadline(str, base) {
    if (!str) return null;
    let m = /(\d{1,2})\s*[\/.]\s*(\d{1,2})\s*(?:\([^)]*\))?\s*(\d{1,2})\s*:\s*(\d{2})/.exec(str);
    const b = new Date(base);
    if (m) {
      const d = new Date(b.getFullYear(), Number(m[1]) - 1, Number(m[2]), Number(m[3]), Number(m[4]));
      if (d.getTime() < b.getTime() - 30 * 86400000) d.setFullYear(d.getFullYear() + 1);
      return d;
    }
    m = /(\d{1,2})\s*:\s*(\d{2})/.exec(str);
    if (m) {
      const d = new Date(b.getFullYear(), b.getMonth(), b.getDate(), Number(m[1]), Number(m[2]));
      if (d.getTime() < b.getTime()) d.setDate(d.getDate() + 1);
      return d;
    }
    return null;
  }

  function parseAgenda(m, rest) {
    const lines = rest.split('\n').filter((l, i) => i === 0 || !/^\s*@/.test(l));
    const segs = lines.join(' | ').split('|').map((s) => s.trim()).filter(Boolean);
    const f = { title: '', background: '', decide: '', deadline: '' };
    const free = [];
    segs.forEach((s) => {
      const hit = LABELS.find(([re]) => re.test(s));
      if (hit) f[hit[1]] = s.replace(hit[0], '').trim();
      else free.push(s);
    });
    ['title', 'background', 'decide'].forEach((k) => { if (!f[k] && free.length) f[k] = free.shift(); });
    if (!f.deadline) { const t = free.find((s) => /\d{1,2}\s*:\s*\d{2}/.test(s)); if (t) f.deadline = t; }
    return { title: f.title || '(제목 없음)', background: f.background, decide: f.decide, deadlineText: f.deadline, deadline: parseDeadline(f.deadline, m.at) };
  }

  function parseOpinion(rest) {
    const mm = STANCE_RE.exec(rest);
    const stance = mm ? mm[1].replace(/\s+/g, '') : '의견';
    const reason = (mm ? rest.slice(mm[0].length) : rest).replace(/^[\s|:：\-–—·,.]+/, '').trim();
    return { stance, reason };
  }

  function agendas() {
    if (typeof allMessages !== 'function') return [];
    const list = [];
    allMessages().forEach((m) => {
      if (m.room !== 'boardroom' || m.source === 'inflight') return;
      const mm = TAG_RE.exec(bodyOf(m));
      if (!mm) return;
      const tag = mm[1];
      const rest = mm[3].trim();
      if (tag === '안건') {
        list.push(Object.assign({ id: String(m.dbId != null ? m.dbId : m.id), at: m.at, authorId: m.authorId, authorName: m.senderName || '', opinions: {}, summaries: [], decision: null, extra: [] }, parseAgenda(m, rest)));
        return;
      }
      let target = null;
      if (mm[2]) target = list.find((a) => a.id === mm[2]);
      if (!target) { for (let i = list.length - 1; i >= 0; i -= 1) { if (!list[i].decision || tag === '결정') { target = list[i]; break; } } }
      if (!target && list.length) target = list[list.length - 1];
      if (!target) return;
      const who = m.authorId || `x:${m.senderName}`;
      if (tag === '의견') target.opinions[who] = Object.assign({ at: m.at, name: m.senderName || '' }, parseOpinion(rest));
      else if (tag === '요약') target.summaries.push({ authorId: m.authorId, name: m.senderName || '', at: m.at, text: rest });
      else if (tag === '결정') target.decision = { authorId: m.authorId, name: m.senderName || '', at: m.at, text: rest };
    });
    return list;
  }

  const stateOf = (a) => (a.decision ? 'done' : a.deadline && a.deadline.getTime() < Date.now() ? 'late' : 'open');
  const submitted = (a) => PARTICIPANTS.filter((id) => a.opinions[id]).length;
  const missing = (a) => PARTICIPANTS.filter((id) => !a.opinions[id]);
  const openCount = () => agendas().filter((a) => !a.decision).length;

  /* ---------------- 표시 도우미 ---------------- */
  const fmtDl = (a) => {
    if (!a.deadline) return a.deadlineText ? `마감 ${a.deadlineText}` : '마감 없음';
    const diff = a.deadline.getTime() - Date.now();
    const clock = `${a.deadline.getMonth() + 1}/${a.deadline.getDate()} ${String(a.deadline.getHours()).padStart(2, '0')}:${String(a.deadline.getMinutes()).padStart(2, '0')}`;
    if (a.decision) return `마감 ${clock}`;
    if (diff < 0) return `마감 지남 (${clock})`;
    const h = Math.floor(diff / 3600000);
    const mi = Math.floor((diff % 3600000) / 60000);
    return `${h ? `${h}시간 ` : ''}${mi}분 남음 (${clock})`;
  };
  const stanceCls = (s) => (s === '찬성' ? 'yes' : s === '반대' ? 'no' : /조건부/.test(s) ? 'cond' : 'etc');
  const avOf = (id) => (typeof charArt === 'function' && charArt(id)) || '';
  const nameOf = (id) => (id && typeof charById === 'function' ? charById(id).name : '');
  const when = (iso) => (typeof fmtStamp === 'function' ? fmtStamp(iso) : '');

  function dots(a) {
    return `<span class="mt-dots">${PARTICIPANTS.map((id) => `<span class="mt-dot ${a.opinions[id] ? `is-in is-${stanceCls(a.opinions[id].stance)}` : ''}" title="${esc(nameOf(id))}">${avOf(id)}<i>${a.opinions[id] ? '✔' : '⏳'}</i></span>`).join('')}</span>`;
  }
  const chip = (a) => { const s = stateOf(a); return `<em class="mt-chip is-${s}">${s === 'done' ? '결정됨' : s === 'late' ? '마감 지남' : '진행중'}</em>`; };

  /* ---------------- 목록 ---------------- */
  function listHtml() {
    const all = agendas().reverse();
    const rows = all.filter((a) => (tab === 'all' ? true : tab === 'done' ? a.decision : !a.decision));
    const cnt = { open: all.filter((a) => !a.decision).length, done: all.filter((a) => a.decision).length };
    const tabs = [['open', `진행중 ${cnt.open}`], ['done', `결정됨 ${cnt.done}`], ['all', '전체']].map(([id, l]) => `<button type="button" class="seg-btn ${tab === id ? 'is-active' : ''}" data-mt-tab="${id}">${l}</button>`).join('');
    const cards = rows.map((a) => `<button class="mt-card is-${stateOf(a)}" type="button" data-mt="${esc(a.id)}">
      <span class="mt-main"><b>${esc(a.title)}</b>
        <span class="mt-meta">${esc(a.authorName || nameOf(a.authorId) || '')} · ${esc(when(a.at))} · ${esc(fmtDl(a))}</span>
        <span class="mt-row">${dots(a)}<small>의견 ${submitted(a)}/${PARTICIPANTS.length}</small></span></span>
      <span class="mt-side">${chip(a)}</span></button>`).join('');
    return `<div class="ms-toolbar"><button class="primary-btn" type="button" data-mt-new>＋ 안건 올리기</button></div>
      <div class="seg is-fill">${tabs}</div>
      <div class="mt-list">${cards || '<p class="gr-empty">안건이 없어요. ＋ 안건 올리기로 회의를 시작해 보세요.<br>에이전트가 회의실에 <code>[안건]</code> 글을 올려도 여기에 나타나요.</p>'}</div>
      <p class="sh-note">회의는 회의실 채팅의 <code>[안건]</code> <code>[의견]</code> <code>[요약]</code> <code>[결정]</code> 글로 진행돼요.</p>`;
  }

  function open(opts) {
    curId = null;
    if (opts && opts.tab) tab = opts.tab;
    openSheet({
      emoji: '🗣️', title: '회의 · 안건', sub: '안건 → 의견 → 요약 → 결정', doc: true,
      html: listHtml(), onClick: click, onMount: () => { if (window.Archive) Archive.load(false); }
    });
  }
  function rerender() {
    const sheet = document.getElementById('sheet');
    const body = document.getElementById('sheet-body');
    if (!sheet || sheet.hidden || !body || !body.querySelector('.mt-list')) return;
    const top = body.scrollTop;
    body.innerHTML = listHtml();
    body.scrollTop = top;
  }
  document.addEventListener('tower:data', () => { rerender(); updateBadge(); });
  function updateBadge() { document.querySelectorAll('[data-mt-badge]').forEach((b) => { const n = openCount(); b.hidden = n < 1; b.textContent = String(n); }); }

  /* ---------------- 상세 ---------------- */
  function detail(id) {
    const a = agendas().find((x) => x.id === String(id));
    if (!a) { toast('안건을 찾지 못했어요', 'error'); return; }
    curId = a.id;
    const s = stateOf(a);
    const rows = PARTICIPANTS.map((pid) => {
      const o = a.opinions[pid];
      return `<li class="mt-op ${o ? '' : 'is-none'}"><span class="mt-opav">${avOf(pid)}</span>
        <span class="mt-opmain"><b>${esc(nameOf(pid))}${teamOf(pid) ? `<small>${esc(teamOf(pid).emoji)}${pid === teamOf(pid).leader ? ' 팀장' : ''}</small>` : '<small>✨ 자문</small>'}</b>
        ${o ? `<span class="mt-stance is-${stanceCls(o.stance)}">${esc(o.stance)}</span><span class="mt-reason">${esc(o.reason || '(근거 없음)')}</span>` : '<span class="mt-wait">⏳ 아직 의견을 내지 않았어요</span>'}</span></li>`;
    }).join('');
    const extra = Object.keys(a.opinions).filter((k) => !PARTICIPANTS.includes(k)).map((k) => { const o = a.opinions[k]; return `<li class="mt-op"><span class="mt-opav">${avOf(k) || ''}</span><span class="mt-opmain"><b>${esc(o.name || nameOf(k) || k)}</b><span class="mt-stance is-${stanceCls(o.stance)}">${esc(o.stance)}</span><span class="mt-reason">${esc(o.reason)}</span></span></li>`; }).join('');
    const sums = a.summaries.map((x) => `<div class="mt-sum"><b>${esc(x.name || nameOf(x.authorId))}</b><p>${esc(x.text)}</p></div>`).join('');
    const miss = missing(a);
    openSheet({
      emoji: '🗣️', title: a.title, sub: `${a.authorName || nameOf(a.authorId) || ''} · ${when(a.at)}`, doc: true,
      html: `<button class="doc-back" type="button" data-mt-back>← 회의 목록</button>
        <div class="doc-head-chips">${chip(a)}<span class="doc-kind">⏰ ${esc(fmtDl(a))}</span><span class="doc-kind">의견 ${submitted(a)}/${PARTICIPANTS.length}</span></div>
        ${a.background ? `<div class="ms-next"><b>배경</b><span>${esc(a.background)}</span></div>` : ''}
        ${a.decide ? `<div class="ms-next mt-decide"><b>결정할 것</b><span>${esc(a.decide)}</span></div>` : ''}
        <h4 class="ms-h">💬 참석자 의견</h4>
        <ul class="mt-ops">${rows}${extra}</ul>
        ${sums ? `<h4 class="ms-h">🧑‍💼 팀장 요약</h4>${sums}` : ''}
        <h4 class="ms-h">👑 결정</h4>
        ${a.decision ? `<div class="mt-decision"><b>${esc(a.decision.name || nameOf(a.decision.authorId))} · ${esc(when(a.decision.at))}</b><p>${esc(a.decision.text)}</p></div>` : `
          <form class="mt-decform" data-mt-dec><label class="field"><span>결정 내용 <em>(회의실에 <code>[결정]</code> 으로 올라가요)</em></span>
            <textarea name="text" rows="3" maxlength="500" required placeholder="예: 1안으로 진행. 담당은 뮤즈, 12/2까지."></textarea></label>
            <div class="sheet-actions"><button class="primary-btn" type="submit">✅ 결정 내리기</button></div></form>`}
        <div class="doc-actions">
          ${!a.decision && miss.length ? '<button type="button" class="ghost-btn" data-mt-nudge>🔔 의견 재촉</button>' : ''}
          <button type="button" class="ghost-btn" data-mt-chat>💬 회의실 보기</button>
          <button type="button" class="ghost-btn" data-mt-minutes>📝 회의록으로 저장</button>
          ${a.decision ? '<button type="button" class="ghost-btn" data-mt-mission>🎯 결정을 미션으로</button>' : ''}
        </div>`,
      onClick: click,
      onSubmit: (e) => {
        if (!e.target.matches('[data-mt-dec]')) return;
        e.preventDefault();
        const t = e.target.text.value.trim();
        if (!t) return;
        post(`[결정 #${a.id}] ${t}`);
        toast('결정을 회의실에 올렸어요');
        setTimeout(() => detail(a.id), 900);
      }
    });
  }

  /* ---------------- 동작 ---------------- */
  function post(body) {
    if (typeof inflight === 'undefined' || typeof processInflight !== 'function') return;
    const tmp = {
      id: `tmp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, room: 'boardroom', authorId: OWNER_ID, senderName: charById(OWNER_ID).name,
      quote: '', body, files: [], text: body, at: new Date().toISOString(), status: 'sending'
    };
    inflight.push(tmp);
    processInflight(tmp);
  }

  function minutesMd(a) {
    const ops = PARTICIPANTS.map((id) => { const o = a.opinions[id]; return `| ${nameOf(id)} | ${o ? o.stance : '미제출'} | ${o ? (o.reason || '').replace(/\|/g, '/').replace(/\n/g, ' ') : ''} |`; }).join('\n');
    return `## 안건\n${a.title}\n\n${a.background ? `**배경** ${a.background}\n\n` : ''}${a.decide ? `**결정할 것** ${a.decide}\n\n` : ''}## 의견\n\n| 참석자 | 입장 | 근거 |\n| --- | --- | --- |\n${ops}\n\n${a.summaries.length ? `## 팀장 요약\n${a.summaries.map((s) => `- **${s.name || nameOf(s.authorId)}** ${s.text}`).join('\n')}\n\n` : ''}## 결정\n${a.decision ? a.decision.text : '(아직 결정 전)'}\n`;
  }

  function click(e) {
    const t = e.target.closest('[data-mt-tab]');
    if (t) { tab = t.dataset.mtTab; rerender(); return; }
    if (e.target.closest('[data-mt-new]')) { newAgenda(); return; }
    const c = e.target.closest('[data-mt]');
    if (c) { detail(c.dataset.mt); return; }
    if (e.target.closest('[data-mt-back]')) { open(); return; }
    const a = curId ? agendas().find((x) => x.id === curId) : null;
    if (!a) return;
    if (e.target.closest('[data-mt-chat]')) { if (typeof closeSheet === 'function') closeSheet(); if (typeof openChatOverlay === 'function') openChatOverlay('boardroom'); else if (typeof openChatRoom === 'function') openChatRoom('boardroom'); return; }
    if (e.target.closest('[data-mt-nudge]')) {
      const names = missing(a).map((id) => `@${nameOf(id)}`).join(' ');
      post(`${names} 🔔 [안건 #${a.id}] 「${a.title}」 의견 부탁해요. (${fmtDl(a)})\n형식: [의견 #${a.id}] 찬성/반대/조건부 | 근거 한두 줄`);
      toast('의견을 재촉했어요');
      return;
    }
    if (e.target.closest('[data-mt-minutes]') && window.Archive) {
      Archive.openEditor(null, { title: `회의록 — ${a.title}`, kind: 'minutes', team: 'all', author: '대장', status: a.decision ? '확정' : '초안', content: minutesMd(a), tags: ['회의록'], from: { label: '← 안건으로', fn: () => detail(a.id) } });
      return;
    }
    if (e.target.closest('[data-mt-mission]') && window.Missions) {
      window.Missions.create({ title: a.decision.text.split('\n')[0].slice(0, 60), content: `결정 사항 (회의: ${a.title})\n${a.decision.text}\n\n- [ ] `, owner: '후후' });
    }
  }

  /* ---------------- 안건 올리기 ---------------- */
  function newAgenda() {
    const d = new Date(Date.now() + 3 * 3600000);
    const dl = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}T${String(d.getHours()).padStart(2, '0')}:00`;
    openSheet({
      emoji: '📣', title: '안건 올리기', sub: '회의실에 [안건] 글이 올라가고, 비서들이 모여요', doc: true,
      html: `<form class="sheet-form" data-mt-form>
        <label class="field"><span>안건 제목</span><input name="title" type="text" maxlength="80" required placeholder="예: 원스랩 소개글 1안 vs 2안" /></label>
        <label class="field"><span>배경 <em>(선택)</em></span><textarea name="bg" rows="3" maxlength="400" placeholder="왜 이 안건이 필요한지"></textarea></label>
        <label class="field"><span>결정할 것</span><textarea name="decide" rows="2" maxlength="300" required placeholder="예: 둘 중 어느 안으로 갈지"></textarea></label>
        <label class="field"><span>의견 마감</span><input name="dl" type="datetime-local" value="${dl}" required /></label>
        <div class="sheet-actions"><button class="ghost-btn" type="button" data-mt-back>취소</button><button class="primary-btn" type="submit">📣 안건 올리기</button></div></form>`,
      onClick: click,
      onSubmit: (e) => {
        e.preventDefault();
        const f = e.target;
        const v = f.dl.value ? new Date(f.dl.value) : null;
        const dlTxt = v ? `${v.getMonth() + 1}/${v.getDate()} ${String(v.getHours()).padStart(2, '0')}:${String(v.getMinutes()).padStart(2, '0')}` : '';
        const one = (s) => s.replace(/\s*\n+\s*/g, ' ').replace(/\|/g, '/').trim();
        const body = `[안건] ${one(f.title.value)}${f.bg.value.trim() ? ` | 배경: ${one(f.bg.value)}` : ''} | 결정할 것: ${one(f.decide.value)}${dlTxt ? ` | 의견 마감: ${dlTxt}` : ''}\n@전원 의견 부탁드려요. 형식: [의견] 찬성/반대/조건부 | 근거 한두 줄`;
        post(body);
        toast('안건을 회의실에 올렸어요');
        setTimeout(() => open(), 900);
      }
    });
  }

  document.addEventListener('DOMContentLoaded', updateBadge);
  window.Meetings = { open, detail, agendas, openCount, updateBadge, parseAgenda };
})();
