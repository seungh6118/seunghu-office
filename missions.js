/* =========================================================
   어벤져스타워 — missions.js (미션창)
   미션 = 직원(비서)별 "오늘 할 일".
     · 제목 · 내용(무엇을 하는지) · 진행률 · 상태 · 목표 체크리스트
     · 날짜별로 넘겨 볼 수 있고, 못 끝낸 미션은 "밀린 미션"으로 따라온다
   저장소: Supabase `office_missions` (없으면 이 기기에만 저장 + SQL 안내)
   프로젝트(office_tasks: 길게 가는 일)는 보드의 [프로젝트] 탭에서 본다.
   app.js 전역(sbSelect, projectRows, saveTask, openSheet …)을 그대로 쓴다.
   ========================================================= */
(function () {
  'use strict';

  const TABLE = 'office_missions';
  const LKEY = 'seunghuOffice.missions.v1';
  const STEP_RE = /^\s*[-*]\s*\[( |x|X)\]\s*(.+?)\s*$/;
  const STATUSES = ['대기', '진행중', '완료', '보류'];
  const B_LABEL = { doing: '진행중', wait: '대기', done: '완료' };
  const ORDER = ['huhu', 'muse', 'gemini', 'cue', 'vooy', 'seunghu'];
  const WEEK = ['일', '월', '화', '수', '목', '금', '토'];

  const SQL = `create table if not exists public.office_missions (
  id text primary key,
  day date default ((now() at time zone 'Asia/Seoul')::date),
  owner text not null,
  title text not null,
  content text,
  status text default '대기',
  progress int default 0,
  priority int default 0,
  team text,
  link text,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);
alter table public.office_missions enable row level security;
create policy "office_missions all" on public.office_missions
  for all to anon, authenticated using (true) with check (true);
create or replace function public.office_missions_touch() returns trigger as $$
begin new.updated_at = now(); return new; end; $$ language plpgsql;
drop trigger if exists office_missions_touch on public.office_missions;
create trigger office_missions_touch before update on public.office_missions
  for each row execute function public.office_missions_touch();`;

  const M = { rows: null, table: null, at: 0, loading: false, first: true, error: null };
  let view = 'daily';          /* daily | project */
  let dayOffset = 0;
  let projTab = 'doing';
  let curId = null;            /* 열려 있는 미션 id */
  let curKind = null;          /* 'm' | 'p' */
  let known = null;
  let bonusHtml = '';

  /* ---------------- 날짜 ---------------- */
  const pad2 = (n) => String(n).padStart(2, '0');
  const dayKey = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  const todayKey = () => dayKey(new Date());
  function shiftDay(key, n) { const [y, m, d] = key.split('-').map(Number); const t = new Date(y, m - 1, d + n); return dayKey(t); }
  function dayLabel(key) {
    const [y, m, d] = key.split('-').map(Number);
    return `${m}/${d} (${WEEK[new Date(y, m - 1, d).getDay()]})`;
  }
  const viewDay = () => shiftDay(todayKey(), dayOffset);

  /* ---------------- 목표(체크리스트) ---------------- */
  function parse(text) {
    const steps = [];
    const note = [];
    String(text || '').replace(/\r\n?/g, '\n').split('\n').forEach((l) => {
      const m = STEP_RE.exec(l);
      if (m) steps.push({ done: m[1] !== ' ', text: m[2] });
      else note.push(l);
    });
    return { steps, note: note.join('\n').trim() };
  }
  function build(steps, note) {
    const s = steps.map((x) => `- [${x.done ? 'x' : ' '}] ${x.text}`).join('\n');
    return [note, s].filter(Boolean).join('\n\n');
  }

  /* ---------------- 미션(office_missions) ---------------- */
  const localRows = () => { try { const l = JSON.parse(localStorage.getItem(LKEY) || '[]'); return Array.isArray(l) ? l : []; } catch (e) { return []; } };
  const saveLocal = (l) => { try { localStorage.setItem(LKEY, JSON.stringify(l.slice(0, 300))); } catch (e) { /* 저장 공간 부족은 무시 */ } };

  function norm(r, source) {
    const ownerId = normSender(r.owner) || null;
    let status = String(r.status || '대기').trim();
    const bucket = taskBucket(status);
    if (!STATUSES.includes(status)) status = bucket === 'done' ? '완료' : bucket === 'wait' ? '대기' : '진행중';
    let progress = Math.max(0, Math.min(100, Math.round(Number(r.progress) || 0)));
    if (bucket === 'done') progress = 100;
    return {
      id: String(r.id), day: String(r.day || todayKey()).slice(0, 10), owner: r.owner || '', ownerId,
      title: String(r.title || '(제목 없음)'), content: String(r.content || ''), status, progress,
      priority: Number(r.priority) || 0, team: r.team || '', link: r.link || '',
      created_at: r.created_at || r.updated_at || new Date().toISOString(), updated_at: r.updated_at || r.created_at || new Date().toISOString(),
      source: source || 'supabase'
    };
  }
  function allMissions() {
    const out = [];
    const have = new Set();
    (M.rows || []).forEach((r) => { out.push(norm(r, 'supabase')); have.add(String(r.id)); });
    localRows().forEach((r) => { if (!have.has(String(r.id))) out.push(norm(r, 'local')); });
    return out;
  }
  const findMission = (id) => allMissions().find((m) => m.id === String(id)) || null;
  const bucketOf = (m) => taskBucket(m.status);
  const byOrder = (a, b) => (b.priority - a.priority) || (ts(a.created_at) - ts(b.created_at));
  const ownerKey = (m) => m.ownerId || `x:${m.owner}`;
  const dayMissions = (key) => allMissions().filter((m) => m.day === key).sort(byOrder);
  const carryMissions = () => { const t = todayKey(); return allMissions().filter((m) => m.day < t && bucketOf(m) !== 'done').sort((a, b) => a.day.localeCompare(b.day) || byOrder(a, b)); };
  const todayOpen = () => dayMissions(todayKey()).filter((m) => bucketOf(m) !== 'done').length + carryMissions().length;

  async function load(force) {
    if (M.loading) return;
    if (!force && Date.now() - M.at < 9000) return;
    if (typeof sb === 'undefined' || !sb.ok) return;
    M.loading = true;
    try {
      const rows = await sbSelect(TABLE, '&order=day.desc,updated_at.desc&limit=400');
      M.rows = Array.isArray(rows) ? rows : [];
      M.table = true;
      M.error = null;
      const ids = new Set(M.rows.map((r) => String(r.id)));
      if (known && !M.first) {
        const fresh = M.rows.filter((r) => !known.has(String(r.id)) && normSender(r.owner) !== OWNER_ID && String(r.day || '').slice(0, 10) === todayKey());
        if (fresh.length && typeof toast === 'function') toast(`🎯 새 미션 ${fresh.length}건 — ${fresh[0].title}`);
      }
      known = ids;
      M.first = false;
    } catch (err) {
      const msg = String((err && err.message) || err);
      if (/office_missions|schema cache|does not exist|relation|PGRST20|HTTP 404/i.test(msg)) M.table = false;
      M.error = msg;
    } finally {
      M.loading = false;
      M.at = Date.now();
      document.dispatchEvent(new CustomEvent('tower:missions'));
      renderBadge();
      rerenderIfOpen();
    }
  }

  const dbRow = (m) => ({
    id: m.id, day: m.day, owner: m.owner, title: m.title, content: m.content || '', status: m.status, progress: m.progress,
    priority: m.priority || 0, team: m.team || null, link: m.link || null
  });

  async function persist(m) {
    if (sb.ok && M.table !== false) {
      try {
        const rows = await sbUpsert(TABLE, dbRow(m));
        const saved = Array.isArray(rows) && rows[0] ? rows[0] : Object.assign(dbRow(m), { updated_at: new Date().toISOString(), created_at: m.created_at });
        M.rows = (M.rows || []).filter((r) => String(r.id) !== String(saved.id));
        M.rows.unshift(saved);
        M.table = true;
        saveLocal(localRows().filter((r) => String(r.id) !== String(m.id)));
        if (known) known.add(String(saved.id));
        return 'db';
      } catch (err) {
        const msg = String((err && err.message) || err);
        if (/office_missions|schema cache|does not exist|relation|PGRST20|HTTP 404/i.test(msg)) M.table = false;
        else { toast(`저장 실패 — ${msg}`, 'error'); return null; }
      }
    }
    const l = localRows().filter((r) => String(r.id) !== String(m.id));
    l.unshift(Object.assign({}, m, { updated_at: new Date().toISOString() }));
    saveLocal(l);
    return 'local';
  }

  async function removeMission(m) {
    if (m.source === 'supabase') {
      try { await sbRemove(TABLE, m.id); } catch (err) { toast('삭제 실패 — 잠시 후 다시 시도해 주세요', 'error'); return false; }
      M.rows = (M.rows || []).filter((r) => String(r.id) !== String(m.id));
    }
    saveLocal(localRows().filter((r) => String(r.id) !== String(m.id)));
    toast('미션을 삭제했어요');
    return true;
  }

  const notify = () => { document.dispatchEvent(new CustomEvent('tower:missions')); document.dispatchEvent(new CustomEvent('tower:data', { detail: { tasks: true } })); renderBadge(); };

  /* ---------------- 공통 조각 ---------------- */
  const ownerAv = (name, id) => { const a = id && typeof charArt === 'function' ? charArt(id) : null; return a || `<span class="doc-av-x">${esc(String(name || '?').slice(0, 1))}</span>`; };
  const teamLabelOf = (id) => { const t = id ? teamOf(id) : null; return t ? `${t.emoji} ${t.name}` : '지원'; };
  const presLabel = (id) => {
    try { const p = window.TowerGame && window.TowerGame.presence ? window.TowerGame.presence(id).key : ''; return p === 'online' ? '🟢 접속 중' : p === 'away' ? '🟡 자리 비움' : p === 'offline' ? '⚪ 오프라인' : ''; } catch (e) { return ''; }
  };
  const nowTask = (id) => {
    const a = (sb.agents || []).find((r) => agentKey(r) === id);
    return a && a.current_task ? a.current_task : '';
  };
  const docCount = (id) => (window.Archive ? Archive.docsOfTask(id).length : 0);
  const snippet = (m) => { const n = parse(m.content).note.replace(/[#>*`|]/g, '').replace(/\s+/g, ' ').trim(); return n.length > 60 ? `${n.slice(0, 59)}…` : n; };
  const stepInfo = (m) => { const p = parse(m.content); return { total: p.steps.length, done: p.steps.filter((s) => s.done).length }; };

  function cardHtml(m, showDay) {
    const b = bucketOf(m);
    const si = stepInfo(m);
    const dc = docCount(m.id);
    return `<button class="ms-card is-${b}" type="button" data-mm="${esc(m.id)}">
      <span class="ms-main"><b>${esc(m.title)}</b>
        ${snippet(m) ? `<span class="ms-snip">${esc(snippet(m))}</span>` : ''}
        <span class="ms-meta">${showDay ? `${esc(dayLabel(m.day))} · ` : ''}${m.status === '보류' ? '보류 · ' : ''}${si.total ? `목표 ${si.done}/${si.total}` : '목표 없음'}${dc ? ` · 📁 ${dc}` : ''}</span>
        <span class="gb st"><i style="width:${m.progress}%"></i></span></span>
      <span class="ms-side"><em class="ms-chip is-${b}">${b === 'done' ? '완료' : `${m.progress}%`}</em></span>
    </button>`;
  }

  function setupNote() {
    if (M.table !== false) return '';
    return `<div class="doc-setup"><b>🛠️ 미션 저장소 만들기 (한 번만)</b>
      <p>Supabase 에 <code>office_missions</code> 테이블이 아직 없어요. 그 전에 만든 미션은 <b>이 기기에만</b> 저장돼요. SQL 을 복사해 Supabase → SQL Editor 에서 Run 하면, 비서들도 오늘 할 일을 올릴 수 있어요.</p>
      <div class="doc-setup-btns"><button type="button" class="ghost-btn" data-mm-copy-sql>SQL 복사</button></div></div>`;
  }

  /* ---------------- 보드: 오늘의 미션 ---------------- */
  function dailyHtml() {
    const key = viewDay();
    const isToday = key === todayKey();
    const list = dayMissions(key);
    const carry = isToday ? carryMissions() : [];
    const done = list.filter((m) => bucketOf(m) === 'done').length;
    const avg = list.length ? Math.round(list.reduce((s, m) => s + m.progress, 0) / list.length) : 0;
    const groups = {};
    list.forEach((m) => { (groups[ownerKey(m)] = groups[ownerKey(m)] || []).push(m); });
    const ids = ORDER.filter((id) => id !== 'seunghu' || groups.seunghu).concat(Object.keys(groups).filter((k) => !ORDER.includes(k)));
    const emp = ids.map((id) => {
      const ms = groups[id] || [];
      const isChar = ORDER.includes(id);
      const name = isChar ? charById(id).name : (ms[0] && ms[0].owner) || id.slice(2);
      const dn = ms.filter((m) => bucketOf(m) === 'done').length;
      const now = isChar && id !== 'seunghu' && isToday ? nowTask(id) : '';
      return `<section class="ms-emp">
        <header class="ms-emp-h"><span class="ms-av">${ownerAv(name, isChar ? id : null)}</span>
          <span class="ms-emp-id"><b>${esc(name)}<small>${isChar ? esc(teamLabelOf(id)) : ''}${isChar && id !== 'seunghu' && isToday && presLabel(id) ? ` · ${presLabel(id)}` : ''}</small></b>${now ? `<small class="ms-now">지금: ${esc(now)}</small>` : ''}</span>
          <em class="ms-cnt ${ms.length && dn === ms.length ? 'is-all' : ''}">${ms.length ? `${dn}/${ms.length}` : '—'}</em></header>
        ${ms.length ? `<div class="ms-list">${ms.map((m) => cardHtml(m)).join('')}</div>` : '<p class="ms-none">이 날 등록된 미션이 없어요</p>'}
      </section>`;
    }).join('');
    const sch = isToday ? ((state && state.schedules) || []).filter((s) => /^오늘/.test(s.when || '')) : [];
    return `${setupNote()}
      <div class="ms-day"><button type="button" data-mm-day="-1" aria-label="전날">◀</button>
        <span><b>${esc(dayLabel(key))}</b>${isToday ? '<em>오늘</em>' : `<button type="button" class="text-btn" data-mm-day="0">오늘로</button>`}</span>
        <button type="button" data-mm-day="1" aria-label="다음 날">▶</button></div>
      <div class="ms-total"><span><b>${done}/${list.length}</b> 완료</span><span class="gb st"><i style="width:${avg}%"></i></span><b>${avg}%</b></div>
      <div class="ms-toolbar"><button class="primary-btn" type="button" data-mm-new>＋ 새 미션</button></div>
      ${carry.length ? `<section class="ms-emp is-carry"><header class="ms-emp-h"><span class="ms-av ms-av-ico">⏳</span><span class="ms-emp-id"><b>밀린 미션<small>어제까지 못 끝낸 일</small></b></span><em class="ms-cnt">${carry.length}</em></header><div class="ms-list">${carry.map((m) => `<div class="ms-carry-row"><span class="ms-carry-who">${esc(m.owner)}</span>${cardHtml(m, true)}</div>`).join('')}</div></section>` : ''}
      ${emp}
      ${sch.length ? `<section class="ms-emp"><header class="ms-emp-h"><span class="ms-av ms-av-ico">📅</span><span class="ms-emp-id"><b>오늘 일정<small>정해진 시각이 있는 일</small></b></span></header><ul class="ms-sched">${sch.map((s) => `<li><time>${esc(s.time || '')}</time><span><b>${esc(s.title)}</b><small>${esc(s.agent || '')}${s.desc ? ` · ${esc(s.desc)}` : ''}</small></span><em>${esc(s.status || '')}</em></li>`).join('')}</ul></section>` : ''}
      ${isToday && bonusHtml ? `<h4 class="sh-h">🎁 게임 보너스 (칭찬·간식·지령)</h4><ul class="mission-list">${bonusHtml}</ul>` : ''}`;
  }

  /* ---------------- 보드: 프로젝트(office_tasks) ---------------- */
  const prows = () => { try { return projectRows(); } catch (e) { return []; } };
  const prow = (id) => prows().find((r) => String(r.id) === String(id)) || null;
  const pOwner = (r) => normSender(r.owner) || null;
  const pPct = (r) => Math.max(0, Math.min(100, Math.round(Number(r.progress) || 0)));
  function projectCard(r) {
    const b = taskBucket(r.status);
    const si = (() => { const p = parse(r.detail); return { total: p.steps.length, done: p.steps.filter((s) => s.done).length }; })();
    return `<button class="ms-card is-${b}" type="button" data-mp="${esc(r.id)}">
      <span class="ms-av">${ownerAv(r.owner, pOwner(r))}</span>
      <span class="ms-main"><b>${esc(r.emoji || '📌')} ${esc(r.title)}</b>
        <span class="ms-meta">${esc(r.owner || '미정')} · ${esc(r.status || '')}${si.total ? ` · 목표 ${si.done}/${si.total}` : ''}${docCount(r.id) ? ` · 📁 ${docCount(r.id)}` : ''}</span>
        <span class="gb st"><i style="width:${pPct(r)}%"></i></span></span>
      <span class="ms-side"><em class="ms-chip is-${b}">${b === 'done' ? '완료' : `${pPct(r)}%`}</em></span></button>`;
  }
  function projectHtml() {
    const all = prows();
    const count = { doing: 0, wait: 0, done: 0 };
    all.forEach((r) => { count[taskBucket(r.status)] += 1; });
    const list = all.filter((r) => projTab === 'all' || taskBucket(r.status) === projTab);
    const tabs = [['doing', '진행중'], ['wait', '대기'], ['done', '완료'], ['all', '전체']]
      .map(([id, l]) => `<button type="button" class="seg-btn ${projTab === id ? 'is-active' : ''}" data-mp-tab="${id}">${l}${id !== 'all' ? ` ${count[id]}` : ''}</button>`).join('');
    return `<p class="ms-hint">길게 이어지는 일(블로그 개편·채널 운영 등)이에요. 오늘 할 일은 [오늘 미션]에서 봐요.</p>
      <div class="ms-toolbar"><button class="ghost-btn" type="button" data-mp-new>＋ 새 프로젝트</button></div>
      <div class="seg is-fill">${tabs}</div>
      <div class="ms-list ms-gap">${list.length ? list.map(projectCard).join('') : '<p class="gr-empty">이 조건의 프로젝트가 없어요.</p>'}</div>`;
  }

  function boardHtml() {
    const seg = `<div class="seg is-fill ms-view"><button type="button" class="seg-btn ${view === 'daily' ? 'is-active' : ''}" data-mm-view="daily">🎯 오늘 미션</button><button type="button" class="seg-btn ${view === 'project' ? 'is-active' : ''}" data-mm-view="project">📂 프로젝트</button></div>`;
    return `${seg}${view === 'daily' ? dailyHtml() : projectHtml()}`;
  }

  let boardOpen = false;
  function board(opts) {
    if (opts && opts.bonus !== undefined) bonusHtml = opts.bonus;
    if (opts && opts.view) view = opts.view;
    if (opts && typeof opts.day === 'number') dayOffset = opts.day;
    curId = null; curKind = null; boardOpen = true;
    openSheet({
      emoji: '🎯', title: '미션 보드', sub: '직원별 오늘 할 일 · 진행률 · 내용을 한눈에', doc: true,
      html: boardHtml(), onClick: boardClick,
      onMount: () => { load(true); }
    });
  }
  function rerenderIfOpen() {
    const sheet = document.getElementById('sheet');
    const body = document.getElementById('sheet-body');
    if (!boardOpen || !sheet || sheet.hidden || !body || curId || !body.querySelector('.ms-view')) return;
    const top = body.scrollTop;
    body.innerHTML = boardHtml();
    body.scrollTop = top;
  }
  function boardClick(e) {
    const v = e.target.closest('[data-mm-view]');
    if (v) { view = v.dataset.mmView; rerenderIfOpen(); return; }
    const d = e.target.closest('[data-mm-day]');
    if (d) { const n = Number(d.dataset.mmDay); dayOffset = n === 0 ? 0 : dayOffset + n; rerenderIfOpen(); return; }
    if (e.target.closest('[data-mm-new]')) { openEditor(null, { day: viewDay() }); return; }
    if (e.target.closest('[data-mm-copy-sql]')) { navigator.clipboard.writeText(SQL).then(() => toast('SQL 을 복사했어요'), () => toast('복사하지 못했어요', 'error')); return; }
    const c = e.target.closest('[data-mm]');
    if (c) { openMission(c.dataset.mm); return; }
    const pt = e.target.closest('[data-mp-tab]');
    if (pt) { projTab = pt.dataset.mpTab; rerenderIfOpen(); return; }
    if (e.target.closest('[data-mp-new]')) { openTaskSheet(null); return; }
    const pc = e.target.closest('[data-mp]');
    if (pc) openProject(pc.dataset.mp);
  }

  /* ---------------- 미션창 (오늘 할 일 한 건) ---------------- */
  function reopenKeepScroll(fn) {
    const body = document.getElementById('sheet-body');
    const top = body ? body.scrollTop : 0;
    fn();
    const b2 = document.getElementById('sheet-body');
    if (b2) b2.scrollTop = top;
  }

  function openMission(id) {
    const m = findMission(id);
    if (!m) { toast('미션을 찾지 못했어요', 'error'); return; }
    curId = m.id; curKind = 'm';
    const b = bucketOf(m);
    const p = parse(m.content);
    const docs = window.Archive ? Archive.docsOfTask(m.id) : [];
    const steps = p.steps.map((s, i) => `<li class="ms-stepli ${s.done ? 'is-done' : ''}"><button type="button" class="ms-step" data-ms-step="${i}" aria-pressed="${s.done}"><span class="ms-cb" aria-hidden="true"></span><span class="ms-st">${esc(s.text)}</span></button><button type="button" class="ms-sdel" data-ms-sdel="${i}" aria-label="목표 삭제">✕</button></li>`).join('');
    const done = p.steps.filter((s) => s.done).length;
    const hasGame = window.TowerGame && typeof window.TowerGame.order === 'function' && m.ownerId && m.ownerId !== 'seunghu';
    const late = m.day < todayKey() && b !== 'done';
    openSheet({
      emoji: '🎯', title: m.title, sub: `${m.owner || '미정'} · ${dayLabel(m.day)}${late ? ' · 밀린 미션' : ''} · ${m.status}`, doc: true,
      html: `<button class="doc-back" type="button" data-ms-back>← 미션 보드</button>
        <div class="ms-win is-${b}">
          <div class="ms-banner"><span>MISSION</span><em class="ms-chip is-${b}">${B_LABEL[b]}</em></div>
          <div class="ms-owner"><span class="ms-av">${ownerAv(m.owner, m.ownerId)}</span><span><b>${esc(m.owner || '미정')}</b><small>${esc(teamLabelOf(m.ownerId))} · ${esc(dayLabel(m.day))}${late ? ' (밀림)' : ''}${m.ownerId && m.ownerId !== 'seunghu' && presLabel(m.ownerId) ? ` · ${presLabel(m.ownerId)}` : ''}</small></span></div>
          <h4 class="ms-h">📌 미션 제목</h4>
          <p class="ms-title">${esc(m.title)}</p>
          <h4 class="ms-h">📊 진행 상황</h4>
          <div class="ms-prog"><span class="gb st"><i style="width:${m.progress}%"></i></span><b>${m.progress}%</b></div>
          <div class="seg is-fill ms-stseg">${STATUSES.map((s) => `<button type="button" class="seg-btn ${s === m.status ? 'is-active' : ''}" data-ms-status="${s}">${s}</button>`).join('')}</div>
          ${p.steps.length ? '' : `<label class="ms-range"><span>진행률 조정</span><input type="range" min="0" max="100" step="5" value="${m.progress}" data-ms-range /><b data-ms-range-out>${m.progress}%</b></label>`}
          <h4 class="ms-h">📝 미션 내용</h4>
          ${p.note ? `<article class="md ms-content">${window.Archive ? Archive.md(p.note) : `<p>${esc(p.note)}</p>`}</article>` : '<p class="ms-empty">내용이 없어요. ✏️ 편집에서 무엇을 하는 미션인지 적어 주세요.</p>'}
          <h4 class="ms-h">🎯 목표 ${p.steps.length ? `<small>${done}/${p.steps.length}</small>` : ''}</h4>
          ${p.steps.length ? `<ul class="ms-steps">${steps}</ul>` : '<p class="ms-empty">목표를 추가하면 체크한 만큼 진행률이 자동으로 올라가요.</p>'}
          <form class="ms-addstep" data-ms-add><input name="step" type="text" maxlength="80" placeholder="＋ 목표 추가 (예: 가격 3곳 비교)" autocomplete="off" /><button type="submit" class="ghost-btn">추가</button></form>
          ${m.link && safeUrl(m.link) ? `<a class="doc-link" href="${esc(safeUrl(m.link))}" target="_blank" rel="noopener">🔗 관련 링크 열기</a>` : ''}
          <h4 class="ms-h">📁 연결된 자료 <small>${docs.length}건</small></h4>
          <div class="doc-list">${docs.length ? docs.map((d) => `<button class="doc-card" type="button" data-doc="${esc(d.id)}"><span class="doc-ico">${(Archive.KINDS.find((k) => k.id === d.kind) || {}).ico || '📄'}</span><span class="doc-main"><b>${esc(d.title)}</b><span class="doc-meta">${esc(d.author || '')} · ${esc(fmtListTime(d.updated_at))}</span></span><span class="doc-side"><em class="doc-st is-${({ 초안: 'draft', 검토중: 'review', 수정요청: 'fix', 확정: 'ok' })[d.status] || 'draft'}">${esc(d.status)}</em></span></button>`).join('') : '<p class="ms-empty">아직 올라온 자료가 없어요.</p>'}</div>
          <div class="ms-reward">🏆 완료 보상 <b>+30 XP</b> · <b>+25🪙</b></div>
          <div class="doc-actions">
            <button type="button" class="ghost-btn" data-ms-report>📁 보고서 쓰기</button>
            ${hasGame ? '<button type="button" class="ghost-btn" data-ms-order>📣 지령 내리기</button>' : ''}
            <button type="button" class="ghost-btn" data-ms-edit>✏️ 편집</button>
            ${late ? '<button type="button" class="ghost-btn" data-ms-today>📅 오늘로 옮기기</button>' : ''}
            ${b !== 'done' ? '<button type="button" class="primary-btn" data-ms-finish>🏁 미션 완료</button>' : '<button type="button" class="ghost-btn" data-ms-reopen>↩︎ 다시 진행</button>'}
          </div>
        </div>`,
      onClick: missionClick,
      onInput: (e) => { if (e.target.matches('[data-ms-range]')) { const o = document.querySelector('[data-ms-range-out]'); if (o) o.textContent = `${e.target.value}%`; } },
      onSubmit: (e) => {
        if (!e.target.matches('[data-ms-add]')) return;
        e.preventDefault();
        const v = e.target.step.value.trim();
        if (v) mutate((st) => { st.push({ done: false, text: v }); return st; });
      },
      onMount: (body) => {
        const r = body.querySelector('[data-ms-range]');
        if (r) r.addEventListener('change', () => setProgress(Number(r.value)));
      }
    });
  }

  async function savePatch(m, change) {
    const next = norm(Object.assign({}, m, change, { updated_at: new Date().toISOString() }), m.source);
    const where = await persist(next);
    if (where) notify();
    return where;
  }

  async function mutate(fn) {
    const m = findMission(curId);
    if (!m) return;
    const p = parse(m.content);
    const steps = fn(p.steps.map((s) => Object.assign({}, s))) || p.steps;
    const done = steps.filter((s) => s.done).length;
    let status = m.status;
    let progress = steps.length ? Math.round((done / steps.length) * 100) : m.progress;
    if (steps.length && done === steps.length) status = '완료';
    else if (bucketOf(m) === 'done' || (bucketOf(m) === 'wait' && done > 0)) status = '진행중';
    if (status === '완료') progress = 100;
    const where = await savePatch(m, { content: build(steps, p.note), status, progress });
    if (where) reopenKeepScroll(() => openMission(m.id));
  }

  async function setStatus(s) {
    const m = findMission(curId);
    if (!m || m.status === s) return;
    const progress = s === '완료' ? 100 : (m.progress === 100 ? (s === '대기' ? 0 : 90) : m.progress);
    const where = await savePatch(m, { status: s, progress });
    if (where) { if (s === '완료') toast('🏁 미션 완료!'); reopenKeepScroll(() => openMission(m.id)); }
  }
  async function setProgress(n) {
    const m = findMission(curId);
    if (!m) return;
    let status = m.status;
    if (n >= 100) status = '완료';
    else if (n > 0 && bucketOf(m) !== 'doing') status = '진행중';
    else if (n === 0 && bucketOf(m) === 'done') status = '대기';
    const where = await savePatch(m, { progress: n, status });
    if (where) { if (status === '완료') toast('🏁 미션 완료!'); reopenKeepScroll(() => openMission(m.id)); }
  }

  async function missionClick(e) {
    const m = findMission(curId);
    if (!m) return;
    if (e.target.closest('[data-ms-back]')) { board(); return; }
    const st = e.target.closest('[data-ms-step]');
    if (st) { const i = Number(st.dataset.msStep); mutate((s) => { s[i].done = !s[i].done; return s; }); return; }
    const sd = e.target.closest('[data-ms-sdel]');
    if (sd) { const i = Number(sd.dataset.msSdel); mutate((s) => { s.splice(i, 1); return s; }); return; }
    const ss = e.target.closest('[data-ms-status]');
    if (ss) { setStatus(ss.dataset.msStatus); return; }
    const dc = e.target.closest('[data-doc]');
    if (dc && window.Archive) { Archive.openDoc(dc.dataset.doc, { label: '← 미션으로', fn: () => openMission(m.id) }); return; }
    if (e.target.closest('[data-ms-report]') && window.Archive) {
      Archive.openEditor(null, {
        title: `${m.title} — 보고`, task_id: m.id, author: m.owner || '대장',
        team: m.ownerId && teamOf(m.ownerId) ? teamOf(m.ownerId).id : 'all', kind: 'report', status: '초안',
        from: { label: '← 미션으로', fn: () => openMission(m.id) }
      });
      return;
    }
    if (e.target.closest('[data-ms-order]')) { closeSheet(); window.TowerGame.order(m.ownerId); return; }
    if (e.target.closest('[data-ms-edit]')) { openEditor(m); return; }
    if (e.target.closest('[data-ms-today]')) { const w = await savePatch(m, { day: todayKey() }); if (w) { toast('오늘 미션으로 옮겼어요'); reopenKeepScroll(() => openMission(m.id)); } return; }
    if (e.target.closest('[data-ms-finish]')) { const p = parse(m.content); const w = await savePatch(m, { status: '완료', progress: 100, content: build(p.steps.map((s) => ({ done: true, text: s.text })), p.note) }); if (w) { toast('🏁 미션 완료!'); reopenKeepScroll(() => openMission(m.id)); } return; }
    if (e.target.closest('[data-ms-reopen]')) { setStatus('진행중'); }
  }

  /* ---------------- 작성 · 편집 ---------------- */
  const newId = (owner) => `${(normSender(owner) || 'm')}-${todayKey().replace(/-/g, '')}-${Math.random().toString(36).slice(2, 6)}`;
  function openEditor(m, preset) {
    const isNew = !m;
    const pr = preset || {};
    const owners = OWNER_OPTIONS.slice();
    const cur = m || { id: '', day: pr.day || todayKey(), owner: pr.owner || '후후', title: pr.title || '', content: pr.content || '', status: '대기', progress: 0, link: '' };
    if (cur.owner && !owners.includes(cur.owner)) owners.push(cur.owner);
    openSheet({
      emoji: isNew ? '📝' : '✏️', title: isNew ? '새 미션' : '미션 편집', sub: '누가 · 언제 · 무엇을 할지 정해 주세요', doc: true,
      html: `<form class="sheet-form" data-mm-form>
        <label class="field"><span>미션 제목</span><input name="title" type="text" maxlength="80" required value="${esc(cur.title)}" placeholder="예: 핫딜 조사 초안 작성" /></label>
        <div class="doc-grid">
          <label class="field"><span>담당</span><select name="owner">${owners.map((o) => `<option ${o === cur.owner ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select></label>
          <label class="field"><span>날짜</span><input name="day" type="date" required value="${esc(cur.day)}" /></label>
        </div>
        <div class="field"><span>상태</span><div class="seg is-fill">${STATUSES.map((s) => `<button type="button" class="seg-btn ${s === cur.status ? 'is-active' : ''}" data-mm-st="${s}">${s}</button>`).join('')}</div><input type="hidden" name="status" value="${esc(cur.status)}" /></div>
        <label class="field"><span>진행률 <b class="prog-out">${cur.progress}%</b></span><input name="progress" type="range" min="0" max="100" step="5" value="${cur.progress}" /></label>
        <label class="field"><span>미션 내용 <em>(무엇을 하는지 · 목표는 한 줄에 <code>- [ ] 할 일</code>)</em></span>
          <textarea name="content" class="doc-ta" rows="9" maxlength="3000" placeholder="2팀 핫딜 3건 조사해서 초안 보고&#10;&#10;- [ ] 가격 3곳 비교&#10;- [ ] 후보 3건 선정&#10;- [ ] 초안 자료실에 올리기">${esc(cur.content)}</textarea></label>
        <label class="field"><span>링크 <em>(선택)</em></span><input name="link" type="url" inputmode="url" value="${esc(cur.link || '')}" placeholder="https://" /></label>
        <label class="check-row"><input type="checkbox" name="share" ${isNew ? 'checked' : ''} /> <span>채팅방에 알리기 (담당 비서 @멘션)</span></label>
        <div class="sheet-actions">${isNew ? '' : '<button class="ghost-btn is-danger" type="button" data-mm-del>삭제</button>'}<button class="primary-btn" type="submit">${isNew ? '미션 등록' : '저장'}</button></div>
      </form>`,
      onClick: async (e) => {
        const st = e.target.closest('[data-mm-st]');
        if (st) { const f = document.querySelector('[data-mm-form]'); f.status.value = st.dataset.mmSt; f.querySelectorAll('[data-mm-st]').forEach((b) => b.classList.toggle('is-active', b === st)); if (st.dataset.mmSt === '완료') { f.progress.value = 100; f.querySelector('.prog-out').textContent = '100%'; } return; }
        const del = e.target.closest('[data-mm-del]');
        if (del) {
          if (!del.classList.contains('is-confirm')) { del.classList.add('is-confirm'); del.textContent = '한 번 더 누르면 삭제'; return; }
          if (await removeMission(m)) { notify(); board(); }
        }
      },
      onInput: (e) => { if (e.target.name === 'progress') { const o = document.querySelector('[data-mm-form] .prog-out'); if (o) o.textContent = `${e.target.value}%`; } },
      onSubmit: async (e) => {
        e.preventDefault();
        const f = e.target;
        const title = f.title.value.trim();
        if (!title) { f.title.focus(); return; }
        const btn = f.querySelector('[type="submit"]');
        if (btn) btn.disabled = true;
        const owner = f.owner.value;
        const row = norm(Object.assign({}, cur, {
          id: cur.id || newId(owner), title, owner, day: f.day.value || todayKey(), status: f.status.value, progress: Number(f.progress.value) || 0,
          content: f.content.value.trim(), link: f.link.value.trim(), team: (normSender(owner) && teamOf(normSender(owner)) ? teamOf(normSender(owner)).id : ''),
          created_at: cur.created_at || new Date().toISOString()
        }), m ? m.source : 'supabase');
        const where = await persist(row);
        if (btn) btn.disabled = false;
        if (!where) return;
        toast(where === 'db' ? '미션을 저장했어요' : '이 기기에만 저장했어요 (DB 설정 전)', where === 'db' ? '' : 'error');
        notify();
        if (f.share.checked) shareToChat(row, isNew);
        openMission(row.id);
      }
    });
  }

  function shareToChat(m, isNew) {
    if (typeof inflight === 'undefined' || typeof processInflight !== 'function') return;
    const id = m.ownerId;
    const mention = id && id !== OWNER_ID ? `@${charById(id).name} ` : '';
    const body = `${mention}🎯 ${isNew ? '오늘의 새 미션' : '미션 업데이트'} — ${m.title}\n${dayLabel(m.day)} · ${m.status} · ${m.progress}%`;
    const tmp = {
      id: `tmp-${Date.now()}-ms`, room: id ? chatRoomFor(id) : 'boardroom', authorId: OWNER_ID, senderName: charById(OWNER_ID).name,
      quote: '', body, files: [], text: body, at: new Date().toISOString(), status: 'sending'
    };
    inflight.push(tmp);
    processInflight(tmp);
  }

  /* ---------------- 프로젝트 창 (office_tasks) ---------------- */
  function openProject(id) {
    const r = prow(id);
    if (!r) { toast('프로젝트를 찾지 못했어요', 'error'); return; }
    curId = String(r.id); curKind = 'p';
    const b = taskBucket(r.status);
    const p = parse(r.detail);
    const docs = window.Archive ? Archive.docsOfTask(r.id) : [];
    const oid = pOwner(r);
    const steps = p.steps.map((s, i) => `<li class="ms-stepli ${s.done ? 'is-done' : ''}"><button type="button" class="ms-step" data-ms-step="${i}" aria-pressed="${s.done}"><span class="ms-cb" aria-hidden="true"></span><span class="ms-st">${esc(s.text)}</span></button><button type="button" class="ms-sdel" data-ms-sdel="${i}" aria-label="목표 삭제">✕</button></li>`).join('');
    const done = p.steps.filter((s) => s.done).length;
    const tags = (r.tags || []).map((t) => `<span class="doc-tag">#${esc(t)}</span>`).join('');
    openSheet({
      emoji: r.emoji || '📌', title: r.title, sub: `${r.owner || '미정'} · ${teamLabelOf(oid)} · ${r.status || ''}`, doc: true,
      html: `<button class="doc-back" type="button" data-mp-back>← 미션 보드</button>
        <div class="ms-win is-${b}">
          <div class="ms-banner"><span>PROJECT</span><em class="ms-chip is-${b}">${B_LABEL[b]}</em></div>
          <div class="ms-owner"><span class="ms-av">${ownerAv(r.owner, oid)}</span><span><b>${esc(r.owner || '미정')}</b><small>${esc(teamLabelOf(oid))}${r.badge ? ` · ${esc(r.badge)}` : ''}</small></span></div>
          <div class="ms-prog"><span class="gb st"><i style="width:${pPct(r)}%"></i></span><b>${pPct(r)}%</b></div>
          <h4 class="ms-h">🎯 목표 ${p.steps.length ? `<small>${done}/${p.steps.length}</small>` : ''}</h4>
          ${p.steps.length ? `<ul class="ms-steps">${steps}</ul>` : '<p class="ms-empty">아직 목표가 없어요. 아래에 한 줄씩 추가하면 진행률이 자동으로 계산돼요.</p>'}
          <form class="ms-addstep" data-mp-add><input name="step" type="text" maxlength="80" placeholder="＋ 목표 추가" autocomplete="off" /><button type="submit" class="ghost-btn">추가</button></form>
          ${r.next ? `<div class="ms-next"><b>다음 할 일</b><span>${esc(r.next)}</span></div>` : ''}
          ${p.note ? `<div class="ms-note">${esc(p.note)}</div>` : ''}
          ${tags ? `<div class="doc-head-chips">${tags}</div>` : ''}
          ${r.link && safeUrl(r.link) ? `<a class="doc-link" href="${esc(safeUrl(r.link))}" target="_blank" rel="noopener">🔗 관련 링크 열기</a>` : ''}
          <h4 class="ms-h">📁 연결된 자료 <small>${docs.length}건</small></h4>
          <div class="doc-list">${docs.length ? docs.map((d) => `<button class="doc-card" type="button" data-doc="${esc(d.id)}"><span class="doc-ico">${(Archive.KINDS.find((k) => k.id === d.kind) || {}).ico || '📄'}</span><span class="doc-main"><b>${esc(d.title)}</b><span class="doc-meta">${esc(d.author || '')} · ${esc(fmtListTime(d.updated_at))}</span></span></button>`).join('') : '<p class="ms-empty">아직 올라온 자료가 없어요.</p>'}</div>
          <div class="doc-actions">
            <button type="button" class="ghost-btn" data-mp-report>📁 보고서 쓰기</button>
            <button type="button" class="ghost-btn" data-mp-edit>✏️ 편집</button>
            ${b !== 'done' ? '<button type="button" class="primary-btn" data-mp-finish>🏁 완료</button>' : '<button type="button" class="ghost-btn" data-mp-reopen>↩︎ 다시 진행</button>'}
          </div>
        </div>`,
      onClick: projectClick,
      onSubmit: (e) => { if (!e.target.matches('[data-mp-add]')) return; e.preventDefault(); const v = e.target.step.value.trim(); if (v) pmutate((s) => { s.push({ done: false, text: v }); return s; }); }
    });
  }
  async function psave(r, next) {
    const ok = await saveTask({ id: r.id, title: r.title, status: next.status, progress: next.progress, owner: r.owner, detail: next.detail, link: r.link || null }, r, true);
    if (ok) notify();
    return ok;
  }
  async function pmutate(fn) {
    const r = prow(curId);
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
    const ok = await psave(r, { status, progress, detail: [p.note, steps.map((s) => `- [${s.done ? 'x' : ' '}] ${s.text}`).join('\n')].filter(Boolean).join('\n') });
    if (ok) reopenKeepScroll(() => openProject(r.id));
  }
  async function projectClick(e) {
    const r = prow(curId);
    if (!r) return;
    if (e.target.closest('[data-mp-back]')) { view = 'project'; board(); return; }
    const st = e.target.closest('[data-ms-step]');
    if (st) { const i = Number(st.dataset.msStep); pmutate((s) => { s[i].done = !s[i].done; return s; }); return; }
    const sd = e.target.closest('[data-ms-sdel]');
    if (sd) { const i = Number(sd.dataset.msSdel); pmutate((s) => { s.splice(i, 1); return s; }); return; }
    const dc = e.target.closest('[data-doc]');
    if (dc && window.Archive) { Archive.openDoc(dc.dataset.doc, { label: '← 프로젝트로', fn: () => openProject(r.id) }); return; }
    if (e.target.closest('[data-mp-report]') && window.Archive) {
      const oid = pOwner(r);
      Archive.openEditor(null, { title: `${r.title} — 보고`, task_id: String(r.id), author: r.owner && r.owner !== '미정' ? r.owner : '대장', team: oid && teamOf(oid) ? teamOf(oid).id : 'all', kind: 'report', status: '초안', from: { label: '← 프로젝트로', fn: () => openProject(r.id) } });
      return;
    }
    if (e.target.closest('[data-mp-edit]')) { openTaskSheet(r.id); return; }
    const p = parse(r.detail);
    const note = p.note;
    const mk = (steps) => [note, steps.map((s) => `- [${s.done ? 'x' : ' '}] ${s.text}`).join('\n')].filter(Boolean).join('\n');
    if (e.target.closest('[data-mp-finish]')) { if (await psave(r, { status: '완료', progress: 100, detail: mk(p.steps.map((s) => ({ done: true, text: s.text }))) })) { toast('🏁 프로젝트 완료!'); reopenKeepScroll(() => openProject(r.id)); } return; }
    if (e.target.closest('[data-mp-reopen]')) { if (await psave(r, { status: '진행중', progress: Math.min(90, Number(r.progress) || 0), detail: mk(p.steps) })) reopenKeepScroll(() => openProject(r.id)); }
  }

  /* ---------------- 비서 카드 · 배지 · 연결 ---------------- */
  function heroHtml(charId) {
    const key = todayKey();
    const mine = allMissions().filter((m) => m.ownerId === charId && bucketOf(m) !== 'done' && m.day <= key)
      .sort((a, b) => a.day.localeCompare(b.day) || byOrder(a, b)).slice(0, 3);
    const doneN = allMissions().filter((m) => m.ownerId === charId && m.day === key && bucketOf(m) === 'done').length;
    if (!mine.length && !doneN) return '';
    return `<div class="gc-ms"><span class="k">오늘 미션</span><div>${mine.map((m) => `<button type="button" class="gc-ms-row" data-ms-open="${esc(m.id)}"><b>${esc(m.title)}</b><span class="gb st"><i style="width:${m.progress}%"></i></span><em>${m.progress}%</em></button>`).join('')}${doneN ? `<small class="gc-ms-done">✔ 오늘 완료 ${doneN}건</small>` : ''}</div></div>`;
  }
  function renderBadge() {
    const n = todayOpen();
    document.querySelectorAll('[data-ms-badge]').forEach((b) => { b.hidden = n < 1; b.textContent = n > 99 ? '99+' : String(n); });
  }
  function open(id) {
    if (findMission(id)) { boardOpen = true; openMission(id); return; }
    if (prow(id)) { boardOpen = true; openProject(id); return; }
    toast('미션을 찾지 못했어요', 'error');
  }
  function find(id) {
    const m = findMission(id);
    if (m) return { id: m.id, title: m.title, progress: m.progress, kind: 'mission' };
    const r = prow(id);
    return r ? { id: String(r.id), title: r.title, progress: pPct(r), kind: 'project' } : null;
  }
  function linkables() {
    const key = todayKey();
    const ms = allMissions().filter((m) => m.day >= shiftDay(key, -7) || bucketOf(m) !== 'done').sort((a, b) => b.day.localeCompare(a.day));
    return ms.map((m) => ({ id: m.id, title: `${dayLabel(m.day)} ${m.owner} · ${m.title}`, group: '미션' }))
      .concat(prows().map((r) => ({ id: String(r.id), title: r.title, group: '프로젝트' })));
  }

  document.addEventListener('tower:data', () => { load(false); renderBadge(); });
  setInterval(() => { if (!document.hidden) load(false); }, 20000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) load(false); });
  document.addEventListener('tower:docs', () => rerenderIfOpen());

  window.Missions = {
    board, open, find, linkables, create: (preset) => openEditor(null, preset), heroHtml, renderBadge, load, parse, build, SQL,
    today: () => dayMissions(todayKey()), carry: carryMissions, all: allMissions, activeCount: todayOpen,
    status: () => ({ table: M.table, count: allMissions().length })
  };
})();
