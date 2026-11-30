/* =========================================================
   어벤져스타워 — archive.js (자료실)
   채팅에는 대화만, 보고서·조사 자료·초안은 여기에 따로 저장해서 읽는다.
   - 저장소: Supabase `office_docs` 테이블 (없으면 이 기기에만 저장 + 설정 안내)
   - 본문은 마크다운(제목·표·체크리스트·링크·사진·첨부 파일)
   - 채팅에 `📁 자료실: <문서id>` 한 줄을 남기면 카드로 바뀌어 바로 열린다
   app.js 의 전역(sbSelect, openSheet, esc, charById …)을 그대로 쓴다.
   ========================================================= */
(function () {
  'use strict';

  const TABLE = 'office_docs';
  const LKEY = 'seunghuOffice.docs.v1';
  const SKEY = 'seunghuOffice.docsSeen.v1';
  const FKEY = 'seunghuOffice.docsFilter.v1';

  const KINDS = [
    { id: 'report', ico: '📊', label: '보고서' },
    { id: 'research', ico: '🔎', label: '조사' },
    { id: 'draft', ico: '📝', label: '초안' },
    { id: 'data', ico: '🗃️', label: '자료' },
    { id: 'minutes', ico: '🗒️', label: '회의록' },
    { id: 'note', ico: '📌', label: '메모' }
  ];
  const KIND = {};
  KINDS.forEach((k) => { KIND[k.id] = k; });
  const STATUSES = ['초안', '검토중', '수정요청', '승인대기', '확정'];
  const STATUS_CLS = { 초안: 'draft', 검토중: 'review', 수정요청: 'fix', 승인대기: 'wait', 확정: 'ok' };
  const KIND_ALIAS = { 보고: 'report', 보고서: 'report', 조사: 'research', 리서치: 'research', 초안: 'draft', 자료: 'data', 데이터: 'data', 회의록: 'minutes', 메모: 'note' };

  const SQL = `create table if not exists public.office_docs (
  id text primary key,
  title text not null,
  kind text default 'report',
  team text,
  author text,
  task_id text,
  status text default '초안',
  summary text,
  content text,
  tags text,
  link text,
  pinned boolean default false,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);
alter table public.office_docs enable row level security;
create policy "office_docs all" on public.office_docs
  for all to anon, authenticated using (true) with check (true);
create or replace function public.office_docs_touch() returns trigger as $$
begin new.updated_at = now(); return new; end; $$ language plpgsql;
drop trigger if exists office_docs_touch on public.office_docs;
create trigger office_docs_touch before update on public.office_docs
  for each row execute function public.office_docs_touch();`;

  /* ---------------- 상태 ---------------- */
  const AR = { rows: null, table: null, error: null, at: 0, loading: false, firstLoad: true };
  let filter = Object.assign({ team: 'all', kind: 'all', q: '', view: 'all' }, readJson(FKEY, {}));
  filter.view = 'all';
  filter.q = '';
  const foldOpen = new Set();

  function readJson(key, fb) { try { const r = localStorage.getItem(key); return r === null ? fb : JSON.parse(r); } catch (e) { return fb; } }
  function writeJson(key, v) { try { localStorage.setItem(key, JSON.stringify(v)); } catch (e) { /* 저장 공간 부족은 무시 */ } }

  const localDocs = () => { const l = readJson(LKEY, []); return Array.isArray(l) ? l : []; };
  const saveLocalDocs = (l) => writeJson(LKEY, l.slice(0, 200));

  const SEED_HOWTO = {
    id: 'doc-example-hotdeal',
    title: '핫딜 조사 초안 (예시)',
    kind: 'research',
    team: 'team2',
    author: '뮤즈',
    status: '초안',
    summary: '자료실이 이렇게 보여요. 이 예시는 자료가 하나도 없을 때만 나타나요.',
    content: `## 이번 주 핫딜 후보 3건

> 채팅에는 "초안 올렸어요 📁" 한 줄만, 본문은 이렇게 자료실에 저장해요.

| 상품 | 최저가 | 출처 | 메모 |
| --- | --- | --- | --- |
| 무선 청소기 A | 189,000원 | 쿠팡 | 전주 대비 -18% |
| 에어프라이어 B | 59,900원 | 네이버 | 쿠폰 중복 가능 |
| 공기청정기 C | 129,000원 | 11번가 | 필터 포함 |

### 다음 할 일
- [x] 가격 3곳 비교
- [x] 후보 3건 선정
- [ ] 대장님 검토 → 확정되면 글 작성
- [ ] 이미지 소스 확보

**참고** 링크: https://example.com/hotdeal`,
    tags: '핫딜,초안,2팀',
    pinned: false,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    source: 'seed'
  };

  /* ---------------- 변환 ---------------- */
  function teamIdOf(raw, authorId) {
    const t = String(raw || '').trim().toLowerCase();
    if (/^(team-?1|1팀)$/.test(t)) return 'team1';
    if (/^(team-?2|2팀)$/.test(t)) return 'team2';
    if (t) return 'all';
    const tm = authorId && typeof teamOf === 'function' ? teamOf(authorId) : null;
    return tm ? tm.id : 'all';
  }

  function norm(r, source) {
    const authorId = normSender(r.author) || null;
    let kind = String(r.kind || 'report').trim();
    kind = KIND[kind] ? kind : (KIND_ALIAS[kind] || 'report');
    let status = String(r.status || '초안').trim();
    if (!STATUSES.includes(status)) status = /승인대기|결재|대장/.test(status) ? '승인대기' : /확정|완료|승인/.test(status) ? '확정' : /검토/.test(status) ? '검토중' : /수정/.test(status) ? '수정요청' : '초안';
    const tags = Array.isArray(r.tags) ? r.tags : String(r.tags || '').split(/[,#]/).map((x) => x.trim()).filter(Boolean);
    return {
      id: String(r.id),
      title: String(r.title || '(제목 없음)'),
      kind,
      team: teamIdOf(r.team, authorId),
      author: r.author || '',
      authorId,
      task_id: r.task_id || '',
      status,
      summary: String(r.summary || ''),
      content: String(r.content || ''),
      tags,
      link: r.link || '',
      pinned: !!r.pinned,
      created_at: r.created_at || r.updated_at || new Date().toISOString(),
      updated_at: r.updated_at || r.created_at || new Date().toISOString(),
      source: source || 'supabase'
    };
  }

  function allDocs() {
    const out = [];
    const have = new Set();
    (AR.rows || []).forEach((r) => { out.push(norm(r, 'supabase')); have.add(String(r.id)); });
    localDocs().forEach((r) => { if (!have.has(String(r.id))) out.push(norm(r, 'local')); });
    if (!out.length) out.push(norm(SEED_HOWTO, 'seed'));
    out.sort((a, b) => (b.pinned - a.pinned) || (ts(b.updated_at) - ts(a.updated_at)));
    return out;
  }
  const realDocs = () => allDocs().filter((d) => d.source !== 'seed');
  const findDoc = (id) => allDocs().find((d) => d.id === String(id)) || null;
  const docsOfTask = (taskId) => realDocs().filter((d) => d.task_id && String(d.task_id) === String(taskId));

  const teamName = (id) => {
    const t = ((typeof state !== 'undefined' && state && state.teams) || []).find((x) => x.id === id);
    return t ? `${t.emoji} ${t.name}` : '전체';
  };
  const roomOf = (d) => (d.team === 'team1' || d.team === 'team2' ? d.team : 'boardroom');

  /* ---------------- 읽지 않음 ---------------- */
  const seenAt = () => Number(readJson(SKEY, 0)) || 0;
  function unseenDocs() {
    const s = seenAt();
    return realDocs().filter((d) => ts(d.updated_at) > s && d.authorId !== OWNER_ID);
  }
  function renderBadge() {
    const n = unseenDocs().length;
    document.querySelectorAll('[data-doc-badge]').forEach((b) => {
      b.hidden = n < 1;
      b.textContent = n > 99 ? '99+' : String(n);
    });
  }
  function markSeen() { writeJson(SKEY, Date.now()); renderBadge(); }

  /* ---------------- 불러오기 ---------------- */
  let knownIds = null;
  async function load(force) {
    if (AR.loading) return;
    if (!force && Date.now() - AR.at < 9000) return;
    if (typeof sb === 'undefined' || !sb.ok) return;
    AR.loading = true;
    try {
      const rows = await sbSelect(TABLE, '&order=updated_at.desc&limit=300');
      AR.rows = Array.isArray(rows) ? rows : [];
      AR.table = true;
      AR.error = null;
      const ids = new Set(AR.rows.map((r) => String(r.id)));
      if (knownIds && !AR.firstLoad) {
        const fresh = AR.rows.filter((r) => !knownIds.has(String(r.id)) && normSender(r.author) !== OWNER_ID);
        if (fresh.length) {
          const d = norm(fresh[0], 'supabase');
          if (typeof toast === 'function') toast(`📁 새 자료 — ${d.title}`);
          document.dispatchEvent(new CustomEvent('tower:newdoc', { detail: { docs: fresh.map((r) => norm(r, 'supabase')) } }));
        }
      }
      knownIds = ids;
      AR.firstLoad = false;
    } catch (err) {
      const msg = String((err && err.message) || err);
      if (/office_docs|schema cache|does not exist|relation|PGRST20|HTTP 404/i.test(msg)) AR.table = false;
      AR.error = msg;
    } finally {
      AR.loading = false;
      AR.at = Date.now();
      renderBadge();
      document.dispatchEvent(new CustomEvent('tower:docs'));
      renderList(true);
    }
  }

  /* ---------------- 마크다운 ---------------- */
  const TABLE_SEP = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/;
  function inline(src) {
    const stash = [];
    const hold = (html) => { stash.push(html); return `\u0000${stash.length - 1}\u0000`; };
    let s = String(src);
    s = s.replace(/`([^`\n]+)`/g, (m, c) => hold(`<code>${esc(c)}</code>`));
    s = s.replace(/!\[([^\]\n]*)\]\((https?:\/\/[^\s)]+)\)/g, (m, a, u) => hold(`<span class="md-imgbox"><img class="md-img" src="${esc(u)}" alt="${esc(a)}" loading="lazy" referrerpolicy="no-referrer" data-md-src="${esc(u)}" /></span>`));
    s = s.replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g, (m, a, u) => hold(`<a href="${esc(u)}" target="_blank" rel="noopener">${esc(a)}</a>`));
    s = s.replace(/(https?:\/\/[^\s<>\u0000]+[^\s<>.,!?)\]}'"\u0000])/g, (m) => hold(`<a href="${esc(m)}" target="_blank" rel="noopener">${esc(m)}</a>`));
    let h = esc(s);
    h = h.replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>').replace(/(^|[^*])\*([^*\s][^*\n]*?)\*(?!\*)/g, '$1<i>$2</i>').replace(/~~([^~\n]+)~~/g, '<s>$1</s>');
    h = h.replace(typeof MENTION_RE !== 'undefined' ? MENTION_RE : /$^/, '<span class="mention">@$1</span>');
    return h.replace(/\u0000(\d+)\u0000/g, (m, i) => stash[Number(i)]);
  }

  function attFromLine(t) {
    const m = typeof ATT_RE !== 'undefined' ? ATT_RE.exec(t) : null;
    if (!m) return null;
    const kind = m[1] === '📎' ? 'file' : m[1] === '🎬' ? 'video' : 'image';
    const meta = String(m[4] || '').split('·').map((x) => x.trim()).filter(Boolean);
    const dims = meta.find((x) => /^\d+x\d+$/.test(x));
    const size = meta.find((x) => !/^\d+x\d+$/.test(x)) || '';
    return { kind, name: m[2] || '첨부', url: m[3], size, dims };
  }

  function md(src) {
    const lines = String(src || '').replace(/\r\n?/g, '\n').split('\n');
    const out = [];
    let i = 0;
    let para = [];
    const flush = () => { if (para.length) { out.push(`<p>${para.map(inline).join('<br>')}</p>`); para = []; } };
    while (i < lines.length) {
      const line = lines[i];
      const t = line.trim();
      if (!t) { flush(); i += 1; continue; }
      if (/^```/.test(t)) {
        flush();
        const buf = [];
        i += 1;
        while (i < lines.length && !/^```/.test(lines[i].trim())) { buf.push(lines[i]); i += 1; }
        i += 1;
        out.push(`<pre class="md-pre"><code>${esc(buf.join('\n'))}</code></pre>`);
        continue;
      }
      const att = attFromLine(t);
      if (att) {
        flush();
        out.push(typeof attachmentsHtml === 'function' ? `<div class="md-att">${attachmentsHtml([att], null)}</div>` : '');
        i += 1;
        continue;
      }
      let m = /^(#{1,4})\s+(.*)$/.exec(t);
      if (m) { flush(); out.push(`<h${m[1].length + 1} class="md-h">${inline(m[2])}</h${m[1].length + 1}>`); i += 1; continue; }
      if (/^(-{3,}|\*{3,})$/.test(t)) { flush(); out.push('<hr class="md-hr">'); i += 1; continue; }
      if (t.startsWith('|') && i + 1 < lines.length && TABLE_SEP.test(lines[i + 1]) && lines[i + 1].includes('-')) {
        flush();
        const cells = (row) => row.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
        const head = cells(t);
        i += 2;
        const rows = [];
        while (i < lines.length && lines[i].trim().startsWith('|')) { rows.push(cells(lines[i])); i += 1; }
        out.push(`<div class="md-tablewrap"><table class="md-table"><thead><tr>${head.map((c) => `<th>${inline(c)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${head.map((_, k) => `<td>${inline(r[k] || '')}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`);
        continue;
      }
      if (/^>\s?/.test(t)) {
        flush();
        const buf = [];
        while (i < lines.length && /^\s*>\s?/.test(lines[i])) { buf.push(lines[i].replace(/^\s*>\s?/, '')); i += 1; }
        out.push(`<blockquote class="md-quote">${buf.map(inline).join('<br>')}</blockquote>`);
        continue;
      }
      m = /^(\s*)([-*•]|\d+[.)])\s+(.*)$/.exec(line);
      if (m) {
        flush();
        const items = [];
        while (i < lines.length) {
          const mm = /^(\s*)([-*•]|\d+[.)])\s+(.*)$/.exec(lines[i]);
          if (!mm) break;
          const lvl = Math.min(3, Math.floor(mm[1].replace(/\t/g, '  ').length / 2));
          const num = /^\d/.test(mm[2]) ? mm[2] : '';
          const cb = /^\[( |x|X)\]\s+(.*)$/.exec(mm[3]);
          items.push(`<li class="md-li l${lvl}${cb ? ' has-cb' : ''}${cb && cb[1] !== ' ' ? ' is-done' : ''}">${cb ? `<span class="md-cb" aria-hidden="true">${cb[1] === ' ' ? '☐' : '☑'}</span>` : `<span class="md-bu" aria-hidden="true">${num || '•'}</span>`}<span>${inline(cb ? cb[2] : mm[3])}</span></li>`);
          i += 1;
        }
        out.push(`<ul class="md-ul">${items.join('')}</ul>`);
        continue;
      }
      para.push(t);
      i += 1;
    }
    flush();
    return out.join('');
  }

  /* ---------------- 목록 ---------------- */
  let listOpen = false;
  let sheetRoute = null;

  const kindIco = (d) => (KIND[d.kind] || KIND.report).ico;
  function statusChip(d) { return `<em class="doc-st is-${STATUS_CLS[d.status] || 'draft'}">${esc(d.status)}</em>`; }
  function avatarOf(d) { const a = d.authorId && typeof charArt === 'function' ? charArt(d.authorId) : null; return a || `<span class="doc-av-x">${esc((d.author || '?').slice(0, 1))}</span>`; }

  function cardHtml(d, unseen) {
    return `<button class="doc-card ${d.pinned ? 'is-pinned' : ''}" type="button" data-doc="${esc(d.id)}">
      <span class="doc-ico">${kindIco(d)}</span>
      <span class="doc-main">
        <b>${unseen ? '<i class="doc-new">N</i>' : ''}${d.pinned ? '📌 ' : ''}${esc(d.title)}</b>
        ${d.summary ? `<span class="doc-sum">${esc(d.summary)}</span>` : ''}
        <span class="doc-meta"><span class="doc-av">${avatarOf(d)}</span>${esc(d.author || '미상')} · ${esc(teamName(d.team))} · ${esc(typeof fmtListTime === 'function' ? fmtListTime(d.updated_at) : '')}</span>
      </span>
      <span class="doc-side">${statusChip(d)}${d.source === 'local' ? '<small>이 기기만</small>' : d.source === 'seed' ? '<small>예시</small>' : ''}</span>
    </button>`;
  }

  function setupNote() {
    if (AR.table !== false) return '';
    return `<div class="doc-setup"><b>🛠️ 자료실 저장소 만들기 (한 번만)</b>
      <p>Supabase 에 <code>office_docs</code> 테이블이 아직 없어요. 그 전에 올린 자료는 <b>이 기기에만</b> 저장돼요. 아래 SQL 을 Supabase → SQL Editor 에 붙여 넣고 Run 하면, 비서들도 자료를 올릴 수 있어요.</p>
      <div class="doc-setup-btns"><button type="button" class="ghost-btn" data-doc-copy-sql>SQL 복사</button></div></div>`;
  }

  function listHtmlAll() {
    const all = allDocs();
    const unseen = new Set(unseenDocs().map((d) => d.id));
    const q = filter.q.trim().toLowerCase();
    const rows = all.filter((d) => {
      if (filter.team !== 'all' && d.team !== filter.team) return false;
      if (filter.kind !== 'all' && d.kind !== filter.kind) return false;
      if (q && !`${d.title} ${d.summary} ${d.content} ${d.tags.join(' ')} ${d.author}`.toLowerCase().includes(q)) return false;
      return true;
    });
    const teams = [{ id: 'all', label: '전체' }].concat(((state && state.teams) || []).map((t) => ({ id: t.id, label: `${t.emoji} ${t.name}` })));
    const teamSeg = teams.map((t) => `<button type="button" class="seg-btn ${filter.team === t.id ? 'is-active' : ''}" data-doc-team="${t.id}">${esc(t.label)}</button>`).join('');
    const kindSeg = [{ id: 'all', label: '모든 종류', ico: '' }].concat(KINDS).map((k) => `<button type="button" class="doc-chip ${filter.kind === k.id ? 'is-active' : ''}" data-doc-kind="${k.id}">${k.ico ? `${k.ico} ` : ''}${esc(k.label)}</button>`).join('');
    return `${setupNote()}
      <div class="doc-tools"><div class="seg is-fill">${teamSeg}</div>
        <input class="doc-search" type="search" placeholder="제목·내용·태그 검색" value="${esc(filter.q)}" data-doc-search enterkeyhint="search" /></div>
      <div class="doc-chips">${kindSeg}</div>
      <div class="doc-list" data-doc-list>${rows.length ? rows.map((d) => cardHtml(d, unseen.has(d.id))).join('') : `<p class="gr-empty">${q || filter.kind !== 'all' || filter.team !== 'all' ? '조건에 맞는 자료가 없어요.' : '아직 올라온 자료가 없어요. 오른쪽 위 ＋ 로 첫 자료를 남겨 보세요.'}</p>`}</div>`;
  }


  /* ---------------- 검토함 (팀장 검토 → 대장 승인) ---------------- */
  const PENDING = ['검토중', '수정요청', '승인대기'];
  const pendingDocs = () => realDocs().filter((d) => PENDING.includes(d.status));
  function reviewerOf(d) {
    const teams = (typeof state !== 'undefined' && state && state.teams) || [];
    const t = teams.find((x) => x.id === d.team) || (d.authorId && typeof teamOf === 'function' ? teamOf(d.authorId) : null);
    if (!t || !t.leader || t.leader === d.authorId) return OWNER_ID;
    return t.leader;
  }
  function ago(iso) {
    const m = Math.max(0, Math.round((Date.now() - ts(iso)) / 60000));
    if (m < 2) return '방금';
    if (m < 60) return `${m}분째`;
    if (m < 60 * 24) return `${Math.floor(m / 60)}시간째`;
    return `${Math.floor(m / 1440)}일째`;
  }
  const isLate = (d) => Date.now() - ts(d.updated_at) > 6 * 3600 * 1000;

  function rvItem(d, kind) {
    const who = kind === 'fix' ? (d.author || '작성자') : charById(reviewerOf(d)).name;
    const label = kind === 'fix' ? `${who} 수정 중` : (reviewerOf(d) === OWNER_ID ? '대장 확정 대기' : `${who} 검토 대기`);
    return `<div class="rv-item ${isLate(d) ? 'is-late' : ''}">${cardHtml(d, false)}
      <div class="rv-bar"><span class="rv-age">⏱ ${esc(label)} · ${esc(ago(d.updated_at))}</span>
        ${kind === 'boss' ? '' : `<button type="button" class="ghost-btn" data-rv-nudge="${esc(d.id)}">🔔 재촉</button>`}
        ${kind !== 'fix' ? `<button type="button" class="primary-btn" data-rv-ok="${esc(d.id)}">✅ 확정</button>` : ''}</div></div>`;
  }
  function reviewHtml() {
    const docs = pendingDocs();
    const leaderQ = docs.filter((d) => d.status === '검토중' && reviewerOf(d) !== OWNER_ID);
    const bossQ = docs.filter((d) => d.status === '승인대기' || (d.status === '검토중' && reviewerOf(d) === OWNER_ID));
    const fixQ = docs.filter((d) => d.status === '수정요청');
    const byAge = (a, b) => ts(a.updated_at) - ts(b.updated_at);
    const sec = (title, sub, list, kind) => `<section class="rv-sec"><h4 class="sh-h">${title} <small>${list.length}건</small></h4><p class="rv-sub">${sub}</p>${list.length ? list.sort(byAge).map((d) => rvItem(d, kind)).join('') : '<p class="ms-none">없어요 👍</p>'}</section>`;
    return `${setupNote()}
      <div class="rv-sum"><span><b>${leaderQ.length}</b>팀장 검토</span><span><b>${bossQ.length}</b>대장 확정</span><span><b>${fixQ.length}</b>수정 중</span></div>
      <div data-doc-list>
      ${sec('🧑‍💼 팀장 검토 대기', '팀원이 올린 자료를 팀장이 먼저 봐요. 6시간이 넘으면 빨간 줄이 떠요.', leaderQ, 'leader')}
      ${sec('👑 대장 확정 대기', '팀장 검토를 마쳤거나 팀장이 직접 올린 자료예요.', bossQ, 'boss')}
      ${sec('✍️ 수정 요청 중', '대장·팀장이 고쳐 달라고 한 자료예요.', fixQ, 'fix')}
      </div>`;
  }
  async function rvClick(e) {
    const ok = e.target.closest('[data-rv-ok]');
    if (ok) {
      const d = findDoc(ok.dataset.rvOk);
      if (d) { await patch(d, { status: '확정' }); notifyAuthor(d, `✅ 「${d.title}」 확정했어요. 수고했어요!`); toast('✅ 확정했어요'); renderList(); }
      return true;
    }
    const nu = e.target.closest('[data-rv-nudge]');
    if (nu) {
      const d = findDoc(nu.dataset.rvNudge);
      if (!d) return true;
      const target = d.status === '수정요청' ? d.authorId : reviewerOf(d);
      const tag = target && target !== OWNER_ID ? `@${charById(target).name} ` : '';
      const what = d.status === '수정요청' ? '수정을 마무리해 주세요' : '검토를 부탁해요';
      postToChat(roomOf(d), `${tag}🔔 ${what} — 「${d.title}」 (${ago(d.updated_at)} 대기)\n📁 자료실: ${d.id}`);
      toast('채팅으로 재촉했어요');
      return true;
    }
    return false;
  }

  function viewToggle() {
    const n = pendingDocs().length;
    return `<div class="seg is-fill doc-viewseg"><button type="button" class="seg-btn ${filter.view === 'all' ? 'is-active' : ''}" data-doc-view="all">📁 전체 자료</button><button type="button" class="seg-btn ${filter.view === 'review' ? 'is-active' : ''}" data-doc-view="review">📥 검토함${n ? ` ${n}` : ''}</button></div>`;
  }

  function listHtml() {
    if (filter.view === 'review') return `${viewToggle()}${reviewHtml()}`;
    return `${viewToggle()}${listHtmlAll()}`;
  }

  function renderList(soft) {
    const sheet = document.getElementById('sheet');
    const body = document.getElementById('sheet-body');
    if (!sheet || sheet.hidden || !body) return;
    const host = body.querySelector('[data-doc-list]');
    if (!host) return;
    if (soft && host && document.activeElement && document.activeElement.matches('[data-doc-search]')) {
      /* 검색 중에는 입력창을 건드리지 않고 목록만 바꾼다 */
      const tmp = document.createElement('div');
      tmp.innerHTML = listHtml();
      host.innerHTML = tmp.querySelector('[data-doc-list]').innerHTML;
      return;
    }
    const top = body.scrollTop;
    body.innerHTML = listHtml();
    body.scrollTop = top;
  }

  function openList(opts) {
    const o = opts || {};
    curFrom = null;
    if (o.view) filter.view = o.view;
    if (o.team) filter.team = o.team;
    if (o.taskId === undefined) filter.q = filter.q || '';
    listOpen = true;
    sheetRoute = 'list';
    openSheet({
      emoji: '📁', title: '자료실', sub: '보고서 · 조사 자료 · 초안을 채팅과 따로 모아 봐요', doc: true,
      html: listHtml(),
      onClick: listClick,
      onInput: (e) => {
        if (e.target.matches('[data-doc-search]')) { filter.q = e.target.value; renderList(true); }
      },
      onMount: () => {
        markSeen();
        const head = document.querySelector('#sheet .sheet-head');
        if (head && !head.querySelector('[data-doc-new]')) {
          const b = document.createElement('button');
          b.type = 'button'; b.className = 'doc-plus'; b.dataset.docNew = '1'; b.setAttribute('aria-label', '새 자료'); b.textContent = '＋';
          b.addEventListener('click', () => openEditor(null, o.preset));
          const close = head.querySelector('#sheet-close, .sheet-close');
          head.insertBefore(b, close || null);
        }
        load(true);
      }
    });
  }

  function listClick(e) {
    const vw = e.target.closest('[data-doc-view]');
    if (vw) { filter.view = vw.dataset.docView; renderList(); return; }
    if (e.target.closest('[data-rv-ok], [data-rv-nudge]')) { rvClick(e); return; }
    const c = e.target.closest('[data-doc]');
    if (c) { openDoc(c.dataset.doc); return; }
    const t = e.target.closest('[data-doc-team]');
    if (t) { filter.team = t.dataset.docTeam; writeJson(FKEY, { team: filter.team, kind: filter.kind }); renderList(); return; }
    const k = e.target.closest('[data-doc-kind]');
    if (k) { filter.kind = k.dataset.docKind; writeJson(FKEY, { team: filter.team, kind: filter.kind }); renderList(); return; }
    if (e.target.closest('[data-doc-copy-sql]')) copyText(SQL, 'SQL 을 복사했어요');
  }

  async function copyText(text, okMsg) {
    try { await navigator.clipboard.writeText(text); toast(okMsg || '복사했어요'); } catch (err) { toast('복사하지 못했어요', 'error'); }
  }

  /* ---------------- 상세 ---------------- */
  let curDoc = null;
  let curFrom = null;
  function openDoc(id, from) {
    if (from !== undefined) curFrom = from && from.fn ? from : null;
    from = curFrom;
    let d = findDoc(id);
    if (!d) {
      /* 채팅 카드에서 눌렀는데 아직 못 불러온 경우 */
      load(true).then(() => { const x = findDoc(id); if (x) openDoc(id, from); else toast('자료를 찾지 못했어요 (DB 연결을 확인해 주세요)', 'error'); });
      return;
    }
    curDoc = d;
    listOpen = false;
    sheetRoute = 'doc';
    const mission = d.task_id && window.Missions ? window.Missions.find(d.task_id) : null;
    const editable = d.source !== 'seed';
    const back = from && from.fn
      ? `<button class="doc-back" type="button" data-doc-backfn>${esc(from.label || '← 뒤로')}</button>`
      : '<button class="doc-back" type="button" data-doc-back>← 자료실 목록</button>';
    openSheet({
      emoji: kindIco(d), title: d.title, doc: true,
      sub: `${d.author || '미상'} · ${teamName(d.team)} · ${typeof fmtStamp === 'function' ? fmtStamp(d.updated_at) : ''}`,
      html: `${back}
        <div class="doc-head-chips">${statusChip(d)}<span class="doc-kind">${kindIco(d)} ${esc((KIND[d.kind] || KIND.report).label)}</span>${d.tags.map((t) => `<span class="doc-tag">#${esc(t)}</span>`).join('')}</div>
        ${mission ? `<button class="doc-mission" type="button" data-doc-mission="${esc(mission.id)}">🎯 연결된 ${mission.kind === 'project' ? '프로젝트' : '미션'} · <b>${esc(mission.title)}</b> <span>${Math.round(Number(mission.progress) || 0)}%</span></button>` : ''}
        ${d.summary ? `<p class="doc-summary">${esc(d.summary)}</p>` : ''}
        <article class="md">${md(d.content) || '<p class="gr-empty">본문이 비어 있어요.</p>'}</article>
        ${d.link && safeUrl(d.link) ? `<a class="doc-link" href="${esc(safeUrl(d.link))}" target="_blank" rel="noopener">🔗 원문 링크 열기</a>` : ''}
        ${editable ? reviewBar(d) : '<p class="sh-note">예시 자료예요. 실제 자료가 올라오면 이 예시는 사라져요.</p>'}`,
      onClick: docClick,
      onSubmit: (e) => { if (e.target.matches('[data-doc-fixform]')) { e.preventDefault(); requestFix(e.target); } }
    });
  }

  function reviewBar(d) {
    return `<div class="doc-actions">
      ${d.status !== '확정' ? '<button type="button" class="primary-btn" data-doc-ok>✅ 확정</button>' : '<button type="button" class="ghost-btn" data-doc-reopen>↩︎ 다시 검토</button>'}
      <button type="button" class="ghost-btn" data-doc-fix>✍️ 수정 요청</button>
      <button type="button" class="ghost-btn" data-doc-share>💬 채팅에 공유</button>
      <button type="button" class="ghost-btn" data-doc-copy>⧉ 복사</button>
      <button type="button" class="ghost-btn" data-doc-pin>${d.pinned ? '📌 고정 해제' : '📌 고정'}</button>
      <button type="button" class="ghost-btn" data-doc-edit>✏️ 편집</button>
      <button type="button" class="ghost-btn is-danger" data-doc-del>🗑 삭제</button>
    </div>
    <form class="doc-fixform" data-doc-fixform hidden>
      <label class="field"><span>수정 요청 내용 <em>(${esc(d.author || '작성자')}에게 채팅으로 전달돼요)</em></span>
        <textarea name="note" rows="3" maxlength="400" required placeholder="예: 가격 비교 표에 배송비도 넣어 주세요"></textarea></label>
      <div class="sheet-actions"><button class="ghost-btn" type="button" data-doc-fixcancel>취소</button><button class="primary-btn" type="submit">보내기</button></div>
    </form>`;
  }

  async function docClick(e) {
    const d = curDoc;
    if (!d) return;
    if (e.target.closest('[data-doc-back]')) { curFrom = null; openList(); return; }
    if (e.target.closest('[data-doc-backfn]')) { const f = curFrom && curFrom.fn; curFrom = null; if (f) f(); return; }
    const ms = e.target.closest('[data-doc-mission]');
    if (ms) { if (window.Missions) window.Missions.open(ms.dataset.docMission); return; }
    if (e.target.closest('[data-doc-ok]')) { await patch(d, { status: '확정' }); toast('✅ 확정했어요'); notifyAuthor(d, `✅ 「${d.title}」 확정했어요. 수고했어요!`); openDoc(d.id); return; }
    if (e.target.closest('[data-doc-reopen]')) { await patch(d, { status: '검토중' }); openDoc(d.id); return; }
    if (e.target.closest('[data-doc-fix]')) { const f = document.querySelector('[data-doc-fixform]'); if (f) { f.hidden = false; const t = f.querySelector('textarea'); if (t) t.focus(); } return; }
    if (e.target.closest('[data-doc-fixcancel]')) { const f = document.querySelector('[data-doc-fixform]'); if (f) f.hidden = true; return; }
    if (e.target.closest('[data-doc-share]')) { shareToChat(d, ''); toast('채팅방에 공유했어요'); return; }
    if (e.target.closest('[data-doc-copy]')) { copyText(`# ${d.title}\n\n${d.content}`, '마크다운으로 복사했어요'); return; }
    if (e.target.closest('[data-doc-pin]')) { await patch(d, { pinned: !d.pinned }); openDoc(d.id); return; }
    if (e.target.closest('[data-doc-edit]')) { openEditor(d); return; }
    const del = e.target.closest('[data-doc-del]');
    if (del) {
      if (!del.classList.contains('is-confirm')) { del.classList.add('is-confirm'); del.textContent = '한 번 더 누르면 삭제'; return; }
      await remove(d);
      const f = curFrom && curFrom.fn;
      curFrom = null;
      if (f) f(); else openList();
    }
  }

  function requestFix(form) {
    const d = curDoc;
    const note = form.note.value.trim();
    if (!d || !note) return;
    patch(d, { status: '수정요청' }).then(() => {
      shareToChat(d, `✍️ 수정 요청\n${note}`, true);
      toast('수정 요청을 채팅으로 보냈어요');
      openDoc(d.id);
    });
  }

  /* ---------------- 저장 · 수정 · 삭제 ---------------- */
  function rowForDb(d) {
    return {
      id: d.id, title: d.title, kind: d.kind, team: d.team, author: d.author, task_id: d.task_id || null,
      status: d.status, summary: d.summary || null, content: d.content || '', tags: (d.tags || []).join(','),
      link: d.link || null, pinned: !!d.pinned
    };
  }

  async function persist(d) {
    if (sb.ok && AR.table !== false) {
      try {
        const rows = await sbUpsert(TABLE, rowForDb(d));
        const saved = Array.isArray(rows) && rows[0] ? rows[0] : Object.assign(rowForDb(d), { updated_at: new Date().toISOString(), created_at: d.created_at });
        AR.rows = (AR.rows || []).filter((r) => String(r.id) !== String(saved.id));
        AR.rows.unshift(saved);
        AR.table = true;
        saveLocalDocs(localDocs().filter((r) => String(r.id) !== String(d.id)));
        if (knownIds) knownIds.add(String(saved.id));
        renderBadge();
        return 'db';
      } catch (err) {
        const msg = String((err && err.message) || err);
        if (/office_docs|schema cache|does not exist|relation|PGRST20|HTTP 404/i.test(msg)) AR.table = false;
        else { toast(`저장 실패 — ${msg}`, 'error'); return null; }
      }
    }
    const l = localDocs().filter((r) => String(r.id) !== String(d.id));
    l.unshift(Object.assign({}, d, { tags: (d.tags || []).join(','), updated_at: new Date().toISOString() }));
    saveLocalDocs(l);
    return 'local';
  }

  async function patch(d, change) {
    const next = Object.assign({}, d, change, { updated_at: new Date().toISOString() });
    const where = await persist(next);
    curDoc = findDoc(d.id) || next;
    document.dispatchEvent(new CustomEvent('tower:docs'));
    return where;
  }

  async function remove(d) {
    if (d.source === 'supabase') {
      try { await sbRemove(TABLE, d.id); } catch (err) { toast('삭제 실패 — 잠시 후 다시 시도해 주세요', 'error'); return; }
      AR.rows = (AR.rows || []).filter((r) => String(r.id) !== String(d.id));
    }
    saveLocalDocs(localDocs().filter((r) => String(r.id) !== String(d.id)));
    toast('자료를 삭제했어요');
    document.dispatchEvent(new CustomEvent('tower:docs'));
    renderBadge();
  }

  /* ---------------- 채팅 공유 ---------------- */
  function postToChat(room, body) {
    if (typeof inflight === 'undefined' || typeof processInflight !== 'function') return;
    const tmp = {
      id: `tmp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, room, authorId: OWNER_ID, senderName: charById(OWNER_ID).name,
      quote: '', body, files: [], text: body, at: new Date().toISOString(), status: 'sending'
    };
    inflight.push(tmp);
    processInflight(tmp);
  }
  function shareToChat(d, note, mention) {
    const tag = mention && d.authorId && d.authorId !== OWNER_ID ? `@${charById(d.authorId).name} ` : '';
    postToChat(roomOf(d), `${tag}${note ? `${note}\n` : ''}📁 자료실: ${d.id}`);
  }
  function notifyAuthor(d, text) {
    if (!d.authorId || d.authorId === OWNER_ID) return;
    postToChat(roomOf(d), `@${charById(d.authorId).name} ${text}\n📁 자료실: ${d.id}`);
  }

  /* ---------------- 작성 · 편집 ---------------- */
  let editFiles = [];
  function newId() { return `doc-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${Math.random().toString(36).slice(2, 6)}`; }

  function openEditor(d, preset) {
    const isNew = !d;
    const p = preset || {};
    const cur = d || {
      id: newId(), title: p.title || '', kind: p.kind || 'report', team: p.team || 'all', author: p.author || '대장', task_id: p.task_id || '',
      status: p.status || '초안', summary: p.summary || '', content: p.content || '', tags: p.tags || [], link: '', pinned: false, created_at: new Date().toISOString()
    };
    editFiles = [];
    listOpen = false;
    sheetRoute = 'edit';
    const owners = OWNER_OPTIONS.slice();
    if (cur.author && !owners.includes(cur.author)) owners.push(cur.author);
    const missions = window.Missions ? window.Missions.linkables() : [];
    const teams = [{ id: 'all', label: '전체' }].concat(((state && state.teams) || []).map((t) => ({ id: t.id, label: `${t.emoji} ${t.name}` })));
    openSheet({
      emoji: isNew ? '📝' : '✏️', title: isNew ? '새 자료' : '자료 편집', sub: '본문은 마크다운 — 제목(##)·표(|)·체크리스트(- [ ])를 쓸 수 있어요', doc: true,
      html: `<form class="sheet-form" data-doc-form>
        <label class="field"><span>제목</span><input name="title" type="text" maxlength="100" required value="${esc(cur.title)}" placeholder="예: 핫딜 조사 초안 (11/29)" /></label>
        <div class="doc-grid">
          <label class="field"><span>종류</span><select name="kind">${KINDS.map((k) => `<option value="${k.id}" ${k.id === cur.kind ? 'selected' : ''}>${k.ico} ${k.label}</option>`).join('')}</select></label>
          <label class="field"><span>팀</span><select name="team">${teams.map((t) => `<option value="${t.id}" ${t.id === cur.team ? 'selected' : ''}>${esc(t.label)}</option>`).join('')}</select></label>
          <label class="field"><span>작성자</span><select name="author">${owners.map((o) => `<option ${o === cur.author ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select></label>
          <label class="field"><span>상태</span><select name="status">${STATUSES.map((s) => `<option ${s === cur.status ? 'selected' : ''}>${s}</option>`).join('')}</select></label>
        </div>
        <label class="field"><span>연결할 미션 <em>(선택)</em></span><select name="task_id"><option value="">— 없음 —</option>${['미션', '프로젝트'].map((g) => { const l = missions.filter((m) => m.group === g); return l.length ? `<optgroup label="${g}">${l.map((m) => `<option value="${esc(m.id)}" ${String(m.id) === String(cur.task_id) ? 'selected' : ''}>${esc(m.title)}</option>`).join('')}</optgroup>` : ''; }).join('')}</select></label>
        <label class="field"><span>한 줄 요약 <em>(목록에 보여요)</em></span><input name="summary" type="text" maxlength="160" value="${esc(cur.summary)}" placeholder="예: 후보 3건 · 최저가 기준 비교" /></label>
        <label class="field"><span>본문</span><textarea name="content" class="doc-ta" rows="12" placeholder="## 요약&#10;- 핵심 1&#10;&#10;| 항목 | 값 |&#10;| --- | --- |">${esc(cur.content)}</textarea></label>
        <div class="doc-attach"><button type="button" class="ghost-btn" data-doc-attach>📎 파일·사진 첨부</button><input type="file" multiple hidden data-doc-file /><span class="doc-attach-n" data-doc-attach-n></span></div>
        <label class="field"><span>태그 <em>(쉼표로 구분)</em></span><input name="tags" type="text" maxlength="80" value="${esc((cur.tags || []).join(', '))}" placeholder="핫딜, 초안" /></label>
        <label class="field"><span>링크 <em>(선택)</em></span><input name="link" type="url" inputmode="url" value="${esc(cur.link || '')}" placeholder="https://" /></label>
        <label class="check-row"><input type="checkbox" name="share" ${isNew ? 'checked' : ''} /> <span>채팅방에 알리기 (📁 카드 한 장)</span></label>
        <div class="sheet-actions">${isNew ? '' : '<button class="ghost-btn" type="button" data-doc-cancel>취소</button>'}<button class="primary-btn" type="submit">${isNew ? '자료실에 저장' : '저장'}</button></div>
      </form>`,
      onClick: (e) => {
        if (e.target.closest('[data-doc-attach]')) { const f = document.querySelector('[data-doc-file]'); if (f) f.click(); return; }
        if (e.target.closest('[data-doc-cancel]')) { openDoc(cur.id); }
      },
      onMount: (body) => {
        const f = body.querySelector('[data-doc-file]');
        if (f) f.addEventListener('change', () => {
          Array.from(f.files || []).forEach((file) => {
            const type = file.type || '';
            editFiles.push({ file, kind: type.startsWith('image/') ? 'image' : type.startsWith('video/') ? 'video' : 'file', name: file.name || '첨부', size: file.size });
          });
          f.value = '';
          const n = body.querySelector('[data-doc-attach-n]');
          if (n) n.textContent = editFiles.length ? `${editFiles.length}개 첨부 예정: ${editFiles.map((x) => x.name).join(', ').slice(0, 60)}` : '';
        });
      },
      onSubmit: async (e) => {
        e.preventDefault();
        const f = e.target;
        const title = f.title.value.trim();
        if (!title) { f.title.focus(); return; }
        const btn = f.querySelector('[type="submit"]');
        if (btn) { btn.disabled = true; btn.textContent = '저장 중…'; }
        let content = f.content.value;
        try {
          const lines = [];
          for (const it of editFiles) lines.push(await uploadAttachment(it, () => {}));
          if (lines.length) content = `${content.replace(/\s+$/, '')}\n\n${lines.join('\n')}\n`;
        } catch (err) {
          toast(err && err.message ? err.message : '첨부를 올리지 못했어요', 'error');
          if (btn) { btn.disabled = false; btn.textContent = isNew ? '자료실에 저장' : '저장'; }
          return;
        }
        const row = Object.assign({}, cur, {
          title, kind: f.kind.value, team: f.team.value, author: f.author.value, status: f.status.value, task_id: f.task_id.value,
          summary: f.summary.value.trim(), content, tags: f.tags.value.split(/[,#]/).map((x) => x.trim()).filter(Boolean), link: f.link.value.trim()
        });
        const where = await persist(row);
        if (!where) { if (btn) { btn.disabled = false; btn.textContent = isNew ? '자료실에 저장' : '저장'; } return; }
        toast(where === 'db' ? '자료실에 저장했어요' : '이 기기에만 저장했어요 (DB 설정 전)', where === 'db' ? '' : 'error');
        document.dispatchEvent(new CustomEvent('tower:docs'));
        const saved = findDoc(row.id) || row;
        if (f.share.checked) shareToChat(saved, isNew ? '📁 새 자료를 올렸어요' : '📁 자료를 고쳤어요');
        openDoc(row.id, p.from);
      }
    });
  }

  /* 채팅 메시지 → 자료실에 저장 (긴 글·보고를 대화에서 옮길 때) */
  function saveFromText(text, authorName, room) {
    const parsed = typeof parseContent === 'function' ? parseContent(text) : { text, attachments: [] };
    const body = parsed.text || '';
    const first = (body.split('\n').find((l) => l.trim()) || '자료').replace(/^[#>*\-\s]+/, '').replace(/^\[[^\]]*\]\s*/, '').slice(0, 60);
    const att = (parsed.attachments || []).map((a) => (typeof attLine === 'function' ? attLine(a.kind, a.name, a.url, a.dims, 0) : '')).filter(Boolean);
    const content = `${body}${att.length ? `\n\n${att.join('\n')}` : ''}`;
    const team = room === 'team1' || room === 'team2' ? room : 'all';
    openEditor(null, { title: first, author: authorName || '대장', team, content, kind: /초안/.test(first) ? 'draft' : /조사|리서치/.test(first) ? 'research' : 'report', status: '초안' });
  }

  /* ---------------- 채팅 말풍선 연동 ---------------- */
  const DOC_REF_RE = /^\s*📁\s*자료실\s*[:：]\s*([A-Za-z0-9_.\-]+)\s*$/;
  function docRefs(text) {
    const ids = [];
    String(text || '').split('\n').forEach((l) => { const m = DOC_REF_RE.exec(l); if (m) ids.push(m[1]); });
    return ids;
  }
  function stripRefs(text) {
    return String(text || '').split('\n').filter((l) => !DOC_REF_RE.test(l)).join('\n').trim();
  }
  function chatCards(text) {
    return docRefs(text).map((id) => {
      const d = findDoc(id);
      return d && d.source !== 'seed'
        ? `<button class="doc-ref" type="button" data-doc-open="${esc(d.id)}"><span class="doc-ico">${kindIco(d)}</span><span class="doc-main"><b>${esc(d.title)}</b><span class="doc-meta">📁 자료실 · ${esc(d.author || '')} ${statusChip(d)}</span></span><span class="doc-go">열기</span></button>`
        : `<button class="doc-ref" type="button" data-doc-open="${esc(id)}"><span class="doc-ico">📁</span><span class="doc-main"><b>자료실 문서</b><span class="doc-meta">${esc(id)}</span></span><span class="doc-go">열기</span></button>`;
    }).join('');
  }
  const LONG_CHARS = 380;
  const LONG_LINES = 9;
  function isLong(text) { const t = String(text || ''); return t.length > LONG_CHARS || t.split('\n').length > LONG_LINES; }
  function bubbleBody(mid, text, rich, isMine) {
    const clean = stripRefs(text);
    let html = '';
    if (clean) {
      if (isLong(clean)) {
        const open = foldOpen.has(String(mid));
        html += `<div class="b-fold ${open ? 'is-open' : ''}"><p class="b-text">${rich(clean)}</p></div>
          <div class="b-fold-bar"><button type="button" data-fold="${esc(mid)}">${open ? '접기 ▲' : '더 보기 ▼'}</button><button type="button" data-doc-save="${esc(mid)}">📁 자료실에 저장</button></div>`;
      } else {
        html += `<p class="b-text">${rich(clean)}</p>`;
      }
    }
    html += chatCards(text);
    return html;
  }
  function toggleFold(mid) { const k = String(mid); if (foldOpen.has(k)) foldOpen.delete(k); else foldOpen.add(k); }

  /* 문서 안 사진: 눌러서 크게 보기 · 못 불러오면 원본 링크 안내 (만료·로그인 필요 링크 대비) */
  document.addEventListener('error', (e) => {
    const img = e.target;
    if (!img || img.tagName !== 'IMG' || !img.classList.contains('md-img')) return;
    const box = img.closest('.md-imgbox');
    if (!box || box.dataset.failed) return;
    box.dataset.failed = '1';
    const src = img.dataset.mdSrc || img.src;
    box.innerHTML = `<span class="md-imgfail"><b>🖼️ 사진을 불러오지 못했어요</b><small>${esc(img.alt || '')}</small><span>링크가 만료됐거나 로그인이 필요한 주소일 수 있어요. 에이전트에게 "사진을 office-files 저장소에 올려서 영구 링크로 바꿔 줘"라고 요청하세요.</span><a href="${esc(src)}" target="_blank" rel="noopener">원본 링크 열어 보기 ↗</a></span>`;
  }, true);
  document.addEventListener('click', (e) => {
    const img = e.target.closest && e.target.closest('.md-img');
    if (img && typeof openViewer === 'function') openViewer(img.currentSrc || img.src, img.alt || '');
  });

  /* ---------------- 시작 ---------------- */
  document.addEventListener('tower:data', () => { load(false); renderBadge(); });
  setInterval(() => { if (!document.hidden) load(false); }, 20000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) load(false); });

  window.Archive = {
    open: openList, openDoc, openEditor, saveFromText, load, md, docsOfTask, findDoc, realDocs, unseenCount: () => unseenDocs().length,
    renderBadge, openReview: () => openList({ view: 'review' }), reviewCount: () => pendingDocs().length, reviewerOf, bubbleBody, chatCards, stripRefs, isLong, toggleFold, KINDS, SQL,
    status: () => ({ table: AR.table, error: AR.error, count: realDocs().length })
  };
  window.addEventListener('pageshow', renderBadge);
})();
