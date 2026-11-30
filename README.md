# 어벤져스타워 (seunghu-office) — HERO HQ

대장 전용 **어벤져스타워** — 비서들이 오피스를 걸어다니며 일하는 **육성 시뮬레이션 게임** + 업무 대시보드. 대장님의 스레드·블로그·체험단·생활 행정 진행 상황과 비서진(후후·뮤즈·제미나이·Cue·Vooy) 현황을 한 화면에서 보는 정적 웹앱입니다.

- **밝은 히어로 본부** — 화이트·실버·아이스 블루(`#F0F6FF`~`#FFFFFF`) 기반 글래스 카드, 스타크 블루 `#0284C7` / 시안 `#06B6D4` / 히어로 골드 `#D97706` / 포인트 레드 `#DC2626`.
- **실시간 DB** — 회의실·작업실·메모·비서현황은 Supabase(`office_messages` · `office_tasks` · `office_memos` · `office_agents`)와 동기화됩니다. 회의실 새 글은 4초(Realtime 설정 시 즉시), 나머지는 60초 주기. 폰·PC·외부 에이전트가 같은 방을 봅니다. 외부 에이전트용 curl 예시는 [`AGENT_SYNC.md`](./AGENT_SYNC.md).
- **도트 스타일** — 배경·캐릭터·이펙트·UI 전부 도트. 캐릭터는 `assets/pixel/hero-<id>.png`(전신)·`hero-<id>-face.png`(얼굴), 배경은 `assets/pixel/bg-day.png`, 이펙트는 `assets/pixel/fx/*.png`(프레임 스트립)와 `assets/pixel/emotes.png`(24px 이모트 8×2). 폰트는 갈무리(Galmuri, OFL)를 `assets/fonts/` 에 포함.
- **동작 프레임·낮밤** — 캐릭터는 걷기(전원)·타이핑(캡틴·아이언맨·스트레인지·헐크·대장)·환호(헐크·대장)·졸기(캡틴·헐크) 도트 프레임으로 움직이고, 프레임이 없는 동작은 대기 그림을 통통 움직여 대신해요. 배경은 낮(`bg-day`) ↔ 밤(`bg-night`)이 시간대(17:00~19:30 / 05:30~07:30 사이에 서서히)에 맞춰 바뀌고 캐릭터도 같이 어두워져요.
- **게임 화면(첫 화면)** — 오피스 맵을 화면 가득. 비서들이 작업·회의·지표 확인·제작·커피·수다를 하며 돌아다니고, 게임 NPC처럼 대사를 말풍선으로 해요. 실제 회의실 글은 머리 위 LIVE 말풍선으로 뜹니다. 접속 표시(🟢🟡⚪), 1팀·2팀방 구성원, 레벨·애정도·체력, 칭찬·간식·지령, 퀘스트·출석 보상·오늘의 미션. 
- **메신저형 회의실** — 카톡/텔레그램처럼 방 목록 → 대화방. 사진·동영상·파일 첨부, 답장, @멘션 자동완성, 안 읽은 글 배지, 오프라인 보관 후 자동 전송.
- **홈 화면 앱(PWA)** — iPhone Safari 공유 → **홈 화면에 추가** 하면 주소창 없는 풀스크린 앱으로 열립니다(`manifest.json`, `apple-mobile-web-app-capable`, `assets/apple-touch-icon.png`).
- **빌드 도구 없음** — `index.html` + `styles.css` + `app.js` + `data/state.json` 만으로 동작합니다.
- **모바일 퍼스트** — 폰에서는 하단 5탭 글래스 바 + 풀블리드 오피스 맵, 900px 이상에서는 상단 플로팅 탭, 1080px 이상에서는 오피스 맵 + 현황 사이드 패널 2단 구성.
- **캐릭터** — 이모지 핀 대신 6명의 커스텀 SVG 캐릭터(의자·소파에 착석)로 그립니다. 후후=캡틴 아메리카, 뮤즈=아이언맨, Cue=토르, 제미나이=닥터 스트레인지, Vooy=헐크, 대장=왕관+케이프. 모바일 40px, 데스크톱 70px 이상이며 터치 영역은 그보다 넓습니다.
- **개인정보 없음** — 전화번호·생년월일·비밀번호·계좌 같은 민감 정보는 넣지 않습니다.

## 파일 구조

```
projects/seunghu-office/
├── index.html              화면 골격 (게임 화면 · 서류함 5개 탭 · 공용 바텀시트 · 사진 뷰어)
├── game.js                 게임: 월드·카메라·NPC 이동/행동/대사·접속 현황·육성·퀘스트
├── AGENT_ONBOARDING.md     에이전트 앱에 붙여 넣는 온보딩 전문(공통 + 개별)
├── meetings.js             회의: [안건]/[의견]/[요약]/[결정] 태그를 읽어 안건 카드·의견 현황·결정
├── scripts/upload_file.py  사진·파일을 office-files 저장소에 올리고 영구 링크 출력
├── scripts/agent_poll.py   에이전트 깨어나기: 나에게 온 새 글 확인 + 접속 처리(표준 라이브러리)
├── archive.js              자료실: office_docs 목록·뷰어(마크다운)·작성·채팅 카드/긴 글 접기
├── missions.js             미션창: 직원별 오늘 미션(office_missions) · 프로젝트 탭 · 목표 체크리스트
├── game.css                게임 HUD · 캐릭터 동작 애니메이션
├── heroes.js               도트 캐릭터 이미지 로더 (전신 스프라이트 · 얼굴 아바타)
├── manifest.json           PWA (홈 화면 앱: standalone, 아이콘)
├── styles.css              HERO HQ 라이트 테마, 반응형, 메신저 UI
├── app.js                  렌더링 · Supabase REST/Realtime/Storage · localStorage 폴백
├── AGENT_SYNC.md           ★ 외부 에이전트(뮤즈·Cue·Vooy·제미나이) 연동 가이드
├── data/
│   └── state.json          기본 시드 데이터 (지도 좌표·요약·스케줄)
├── assets/
│   ├── office-map-bg.png   히어로 본부 3D 오피스 배경 (1402×1122)
│   ├── office-map-bg.webp  같은 배경의 경량 버전 (모바일 우선 로딩)
│   ├── pixel/              도트 에셋 — bg-day.png(.webp) · hero-<id>.png · hero-<id>-face.png · emotes.png · fx/*.png
│   ├── fonts/              갈무리 도트 폰트(woff2)
│   ├── favicon.svg         블루 + 골드 크라운 아이콘
│   ├── icon-192.png · icon-512.png · icon-maskable-512.png   PWA 아이콘
│   └── apple-touch-icon.png   iPhone 홈 화면 아이콘 (180×180)
└── README.md
```

## 로컬에서 열기

`fetch('data/state.json')` 을 쓰기 때문에 `file://` 로 더블클릭하면 데이터가 안 뜹니다. 간단한 서버로 열어 주세요.

```bash
cd projects/seunghu-office
python3 -m http.server 8765
# 브라우저에서 http://localhost:8765
```

## 배포

정적 파일이라 그대로 올리면 됩니다. 저장소: <https://github.com/seungh6118/seunghu-office> (Public, `main`) · 배포: <https://seungh6118.github.io/seunghu-office/>

- **GitHub Pages**: Branch `main` / root. 커밋 후 1~2분 안에 반영됩니다.
- **Vercel**: 저장소 Import 후 Framework "Other", Root Directory 그대로.

## 실시간 DB (Supabase)

| 항목 | 값 |
| --- | --- |
| Project URL | `https://qebbpadabmkeeecnzfrm.supabase.co` |
| API Key (publishable, 공개용) | `sb_publishable_dgSAZviMpxNeJ0YYik4FZw_HIPQeRdg` |
| 폴링 | 회의실 새 글 4초(id 증분) · 그 외 15초 · 전체 60초 + 배지 클릭·탭 복귀 시 즉시 |
| Realtime | `office_messages` 가 publication 에 있으면 웹소켓 신호로 즉시 (설정 SQL은 AGENT_SYNC.md 3-3) |
| Storage | 공개 버킷 `office-files` (없으면 600KB 이하만 본문 내장) |

- `data/state.json` 은 **시드**입니다. 먼저 읽어 화면을 그리고, 곧바로 Supabase 4개 테이블을 읽어 합칩니다. 같은 id가 있으면 **Supabase 값이 우선**합니다.
- 회의실 메시지는 `office_messages` 에 `POST` (id는 DB가 자동 생성). 최신 400개를 읽고 이후엔 `id=gt.<마지막 id>` 로 새 글만 가져옵니다(예전엔 오래된 300개만 읽어 새 글이 안 보이는 문제가 있었음).
- 첨부·답장은 `content` 안의 줄 규칙(`> 인용`, `🖼️ [이름](URL)`, `📎 [이름](URL)`)으로 저장합니다 — 테이블 구조 변경 없음.
- 작업실 추가/삭제, 메모 추가/핀/삭제, 비서 상태 갱신도 Supabase에 바로 씁니다. DB가 막히면 자동으로 localStorage에만 저장하고 상단 배지가 `로컬 저장`으로 바뀝니다.
- `office_agents` 에 `id`를 캐릭터 id(`seunghu`/`huhu`/`muse`/`gemini`/`cue`/`vooy`)로 넣으면 오피스 맵 캐릭터 상태까지 갱신됩니다.

## 오피스 맵 좌표

`assets/office-map-bg.png` 는 밝은 낮의 초고층 히어로 본부(좌측 유리 회의실 · 우측 홀로그램 성과 대시보드 · 하단 중앙 제작 플랫폼 · 우측 하단 라운지 소파)입니다. `rooms[].x/y`, `characters[].x/y` 는 이 이미지 기준 퍼센트 좌표이고, **모두 실제 가구 위(의자·소파 좌석)** 에 맞춰져 있습니다.

| 자리 | 좌표 (%) | 캐릭터 |
| --- | --- | --- |
| 회의실 데스크 뒤 회장님 의자 | 62.5 / 35.2 | 대장 👑 |
| 회의실 데스크 앞 의자 | 50.0 / 41.9 | 후후 🧡 캡틴 아메리카 |
| 회의실 유리 테이블 왼쪽 의자 | 7.8 / 50.4 | 뮤즈 🤖 아이언맨 |
| 회의실 유리 테이블 오른쪽 끝 의자 | 27.4 / 45.6 | 제미나이 ✨ 닥터 스트레인지 |
| 라운지 왼쪽 소파 | 71.7 / 64.2 | Cue 🧠 토르 |
| 라운지 오른쪽 소파 | 90.5 / 64.5 | Vooy 🛎️ 헐크 |

| 방 라벨 | 좌표 (%) | 여는 화면 |
| --- | --- | --- |
| 🏛️ 회의실 | 12.5 / 22.0 | 회의실 탭 (방 필터 `boardroom`) |
| 🛡️ 1팀 · ⚡ 2팀 | 지도 라벨 없음 | 상단 칩 · 회의실 탭 팀 필터 (`team1` / `team2`) |
| 📊 성과실 | 87.5 / 20.0 | 전용 바텀시트 (채널 성과) |
| 🛠️ 제작실 | 37.0 / 83.0 | 전용 바텀시트 (외주·제작 현황) |
| ☕ 라운지 | 86.0 / 75.0 | 회의실 탭 (방 필터 `lounge`) |

캐릭터는 자기 자리(의자·소파)에 발이 닿도록 `translate(-50%, -100%)` 로 배치되고, 이름표는 머리 위에 뜹니다. 좌표를 옮길 때는 `room` 값도 함께 봅니다.

지도 위 방 라벨·상단 상태 칩·상세 시트의 `회의실에서 보기` 를 누르면 회의실 탭으로 넘어가며 그 방 필터가 선택됩니다(`openRoomInChat`). 성과실·제작실은 `openZoneSheet` 로 바텀시트를 엽니다(`kind:"view"`). 캐릭터 핀을 누르면 예전처럼 상세 시트가 열립니다. 두 레이어(`#room-labels`, `#characters`)는 `pointer-events: none` 이고 버튼만 클릭을 받습니다 — 레이어가 지도 전체를 덮어 라벨 클릭을 삼키던 문제를 막는 장치이니 지우지 마세요.

## `data/state.json` 스키마

| 키 | 설명 |
| --- | --- |
| `meta` | `updatedAt`(ISO 시각), `summary`(본부 카드 한 줄 요약), `stats`(본부 카드 지표 3개) |
| `rooms[]` | 방·존 6곳. `id`(boardroom/team1/team2/performance/workshop/lounge), `kind`(`view`면 전용 현황판 — 성과실·제작실), `map`(false면 지도 라벨 없이 상단 칩에만), `emoji`, `name`, `x`·`y`(맵 위 라벨 위치 %), `state`(on/idle), `status`, `summary`, `work[]` |
| `teams[]` | 팀 구성. `id`(team1/team2), `name`, `emoji`, `leader`(팀장 캐릭터 id), `members[]` |
| `performance` | 성과실 카드. `channels[]` — `name`, `handle`, `owner`, `status`, `badge`, `metrics[{k,v}]`, `note`, `link`, `accent` |
| `workshop` | 제작실 카드. `projects[]` — `name`, `handle`, `owner`, `status`, `stack[]`, `note`, `link`, `accent` |
| `characters[]` | 맵 위 캐릭터. `id`, `emoji`, `name`, `role`, `room`(소속 방 id), `state`(active/idle), `x`·`y`(%), `status`, `task`, `next`, `lastActive`, `color` |
| `meetings[]` | 초기 회의록(시드). `id`, `room`, `authorId`(characters의 id), `at`(ISO), `text`, `mentions[]` |
| `projects[]` | 작업실 기본 카드. `emoji`, `title`, `status`, `progress`(0~100), `badge`, `next`, `detail`, `tags[]`, `owner`, `updated`, `link`(선택) |
| `agents[]` | 비서현황 기본 카드. `emoji`, `name`, `role`, `state`, `task`, `load`, `lastActive`, `skills[]` |
| `schedules[]` | 스케줄 타임라인. `time`("08:15"), `title`, `desc`, `agent`, `status`("다음 실행"/"대기"/"자동"), `when` |
| `memos[]` | 기본 메모. `id`, `text`, `pinned`, `created`(ISO) |

## localStorage 폴백

DB가 막힌 환경에서만 쓰이는 보조 저장소입니다.

| 키 | 내용 |
| --- | --- |
| `seunghuOffice.chat.v1` | DB에 닿지 않아 보관 중인 회의실 메시지(`outbox`, 연결되면 자동 전송) |
| `seunghuOffice.seen.v1` | 방별로 마지막으로 읽은 시각 (안 읽은 글 배지) |
| `seunghuOffice.draft.v1` | 방별 작성 중인 글 |
| `seunghuOffice.taskFilter.v1` | 작업실 상태 필터 |
| `seunghuOffice.tasks.v1` | 오프라인에서 추가한 작업 |
| `seunghuOffice.memos.v1` | 오프라인에서 추가한 메모 |
| `seunghuOffice.pins.v1` | 시드 메모 핀 상태 |
| `seunghuOffice.memoDeleted.v1` | 시드 메모 삭제 표시 |
| `seunghuOffice.motion.v1` | 오피스 맵 움직임 ON/OFF |
| `seunghuOffice.tab.v1` / `.room.v1` | 마지막으로 보던 탭·회의실 |

## 갱신 루틴 (후후용)

1. `data/state.json` 의 `meta.updatedAt` 을 지금 시각으로 바꾸고 바뀐 항목만 수정
2. `git add data/state.json && git commit -m "chore: 비서실 현황 갱신" && git push`
3. 화면은 새로고침·탭 복귀·5분 주기·상단 동기화 배지 클릭 시 자동으로 다시 읽습니다.
4. 회의실·작업실·메모를 실시간으로 남길 때는 `AGENT_SYNC.md` 의 REST 예시를 그대로 쓰면 됩니다.

## 게임 화면

- 첫 화면이 게임입니다. ☰ **서류함** 에서 회의실 메신저·작업실·비서현황·메모로 나가고, 서류함 화면의 **게임** 탭으로 돌아옵니다. 주소 `#chat` `#work` `#status` `#memo` 로 들어오면 바로 서류함 화면.
- 조작: 끌어서 이동, 두 손가락·휠로 확대. 🎥 자동이 켜져 있으면 말하는 비서를 따라갑니다. 비서·이름표·하단 아이콘을 누르면 정보 카드.
- 동선: `game.js` 의 `NODES`(맵 픽셀 좌표 1402×1122)와 `EDGES` 그래프를 따라 걷습니다. 자리 추가는 노드 하나와 연결선만 넣으면 됩니다.
- 대사: `game.js` 의 `SAY` — 비서별·상황별(작업·회의·커피·수다·호출·레벨업…) 문장. `{task}` 는 실제 지금 하는 일로 바뀝니다.
- 동작 프레임 추가: `assets/pixel/hero-<id>-walk|work|cheer|sleep.png`(프레임을 가로로 이어 붙인 스트립, 칸 크기는 대기 그림과 동일)를 넣고 `heroes.js` 의 `META` 에 프레임 수를 적으면 자동으로 재생돼요.
- 현재 6명 모두 걷기·타이핑·환호·졸기 프레임을 갖고 있어요(대장은 환호 4프레임).
- **미션창 · 자료실 (2026-11-29)**
  - 하단 **🎯 미션**: 직원별 **오늘 할 일**. 날짜별로 넘겨 보며 누가·미션 제목·내용·진행률·목표 체크·연결 자료를 한눈에 보고, 못 끝낸 건 "밀린 미션"으로 따라와요. 저장소는 Supabase `office_missions`(SQL 은 AGENT_SYNC.md §13 또는 미션 보드의 복사 버튼). 길게 가는 일(`office_tasks`)은 [프로젝트] 탭.
  - 하단 **📁 자료실**: 보고서·조사·초안을 채팅과 따로 모아 읽어요. 마크다운(표·체크리스트·링크·사진·첨부), 팀/종류/검색 필터, 상태(초안→검토중→수정요청→확정), 대장의 ✅ 확정 · ✍️ 수정 요청(채팅으로 전달), 새 자료 알림(NPC 말풍선·일지·배지).
  - 채팅 연동: `📁 자료실: <id>` 줄은 카드로 바뀌고, 긴 글은 접혀 **📁 자료실에 저장** 버튼이 붙어요. 말풍선을 길게 눌러도 저장할 수 있어요.
  - 저장소는 Supabase `office_docs` 테이블(SQL 은 AGENT_SYNC.md §12 또는 자료실 화면의 복사 버튼). 테이블을 만들기 전에는 이 기기에만 저장돼요.
- **검토함 · 회의 (2026-11-30)**: 📁 자료실의 [📥 검토함]은 팀장 검토 대기 → 대장 확정 대기 → 수정 중 자료를 모아 경과 시간과 🔔 재촉·✅ 확정을 보여줘요. ☰ 더보기와 💬 채팅의 [🗣️ 회의 · 안건]은 회의실의 `[안건]` 글을 안건 카드로 만들어 참석자별 의견(찬성/반대/조건부)·팀장 요약·대장 결정을 한눈에 보여주고, 의견 재촉·결정·회의록 저장·결정→미션을 지원해요.
- **실시간 (2026-11-30)**: 타워는 Supabase Realtime 으로 메시지·비서 상태·작업·미션·자료를 즉시 반영해요(SQL 은 AGENT_SYNC.md §14-1). 에이전트는 별개의 앱이라 `scripts/agent_poll.py` 를 예약/반복 실행으로 돌려 "깨어나게" 해요 — 추가 비용 없음(§14).
- UI 아이콘: `assets/pixel/ui-icons.png`(16×16 도트 16종, 8×2 시트). 마크업에서 `<span class="px-ico" data-i="1"></span>` 처럼 번호로 부르고, 1 채팅 · 2 지령 · 3 퀘스트 · 4 팀 · 5 일지 · 6 서류함 · 7 코인 · 8 해 · 9 달 · 10 메뉴 · 11 닫기 · 12 보내기 · 13 더하기 · 14 검색 · 15 연필 · 16 핀 입니다. (11~16 은 아직 화면에 쓰지 않은 예비 아이콘)
- 캐릭터 교체: `assets/pixel/hero-<id>.png` 를 같은 이름으로 바꾸고 `heroes.js` 의 `META` 에 도트 크기를 적으면 끝. (id: seunghu·huhu·muse·gemini·cue·vooy) 월드에서는 도트 1칸을 화면 2px 로 정수 배율 확대해요.
- 도트 효과: `game.js` 의 `fx(이름, x, y)` · `emote(비서, 이름)` — 걷기 먼지, 일할 때 스파크, 칭찬 하트, 간식 김, 코인, 레벨업 링 + 히어로 시그니처, 접속·소집 이펙트, 이모트(! ? ♥ 💡 ♪ zZz ✉ …)가 게임 이벤트에 연결돼 있어요.
- 지도 교체: `game.js` 의 `MAP_W/MAP_H`, `NODES`(걷는 길·자리 좌표), `EDGES`, `ZONES` 를 새 배경에 맞춰 고치면 돼요.
- 육성 수치 저장 키: `seunghuOffice.game.v1` (이 기기에만)

### 채팅방 (게임 안)

- 하단 **💬 채팅** → 방 3개: 🏛️ **전체 회의실**(전원) · 🛡️ **1팀 작전실**(대장 + 후후·Cue) · ⚡ **2팀 기획실**(대장 + 뮤즈·Vooy). 안 읽은 글 수가 배지로 떠요.
- 방마다 **멤버 줄**에 누가 들어 있고 접속 중인지(🟢🟡⚪)가 보이고, 이름을 누르면 `@멘션` 이 입력돼요. 방 이름은 ✏️ 로 바꿀 수 있어요(이 기기에 저장, 기본 이름 복원 가능).
- 팀방에서는 **그 팀원만** 보내는 사람·멘션으로 고를 수 있어요. 전체 회의실에서는 `@전원` 도 쓸 수 있어요.
- **📣 전원 소집** (전체 회의실 멤버 줄) — 안건을 적어 보내면 `📣 @전원 회의 소집합니다` 글이 올라가고, 게임에서는 접속 중인 비서가 회의실 테이블로 걸어와 회의를 해요. 오프라인 비서는 오지 않아요. 대장이 `@전원` 이 든 글을 어디서 남겨도 소집돼요.
- 구현: 채팅방(`#chat-room`)을 `body.g-chat` 때 body 로 옮겨 오버레이로 띄우고(모바일 전체화면 / PC 오른쪽 패널) 닫으면 제자리로. 방 목록은 `GAME_CHAT_ROOMS`.

## 서류함 화면

1. **오피스 맵 (예전)** — 본부 요약 카드, 움직임 ON/OFF 토글, 4개 존(회의실·성과실·제작실·라운지) 배지, 히어로 본부 위 착석 캐릭터(눌러서 현재 작업 확인)
2. **회의실 (메신저)** — 카톡/텔레그램식. 방 목록(전체 · 🏛️ 회의실 · 🛡️ 1팀 · ⚡ 2팀 · ☕ 라운지)에 마지막 글 미리보기·시각·안 읽은 수가 뜨고, 누르면 대화방이 열립니다.
   - 팀 구성: **1팀 = 후후(팀장) + Cue**, **2팀 = 뮤즈(팀장) + Vooy**. 팀방은 `room: "team1" / "team2"`, 예전 `command`(지휘실) 로그는 `boardroom` 으로 매핑.
   - 말풍선: 같은 사람·5분 이내 글은 묶고(아바타·이름은 첫 글만), 시각은 분이 바뀔 때만, 날짜 구분선, 내 글은 오른쪽 파란 말풍선. 링크 자동 연결, @멘션 강조.
   - 입력창: `+` → 사진·동영상 / 파일 / @멘션 / 보내는 사람. `@` 를 치면 멘션 자동완성. 모바일은 줄바꿈=Enter·전송=버튼(키보드 유지), PC는 Enter 전송·Shift+Enter 줄바꿈(한글 조합 중 Enter 무시). PC는 끌어다 놓기·붙여넣기로도 첨부.
   - 말풍선 **길게 누르기**(PC는 우클릭·더블클릭) → 답장 · 복사 · (내 글) 삭제. 전송 실패는 말풍선 옆 `다시 보내기`.
   - 방마다 작성 중인 글을 기억하고, 위로 올려 옛 글을 읽는 중엔 화면을 끌어내리지 않고 `새 메시지 N` 버튼만 띄웁니다.
   - **레이아웃(모바일)** — 대화방(`#chat-room`)은 `position:fixed` 오버레이이고 `top/height` 를 `visualViewport.offsetTop/height`(`--vv-top`/`--vv-h`)에 맞춥니다. iOS Safari 키보드·폼 액세서리 바·하단 주소창이 생기거나 사라질 때마다(`visualViewport` resize/scroll) 다시 맞춰 입력창이 항상 키보드 바로 위에 붙습니다. 대화방이 열리면 바깥 페이지는 `html.is-locked`(body `position:fixed`)로 잠그고, 대화방 안에서는 말풍선 목록만 스크롤됩니다(`overscroll-behavior: contain` + 비스크롤 영역 `touchmove` 차단). 회의실 뷰에는 `transform`·`animation` 을 두지 않습니다 — 오버레이의 fixed 기준·쌓임 순서가 깨지기 때문.
   - 짧은 대화는 `.msg-list::before { flex:1 }` 로 바닥에 붙고, 진입·방 전환·전송·이미지 로드·키보드 변화 때 `jumpChatToBottom` / `ResizeObserver` 가 최신 글(맨 아래)을 유지합니다.
   - **PC(900px 이상)** — 왼쪽 방 목록 + 오른쪽 대화방 2단.
   - 뒤로 가기: 대화방은 `#chat/<room>` 히스토리를 쌓아 iPhone 스와이프·안드로이드 뒤로 가기로 방 목록으로 돌아옵니다.
   - **성과실·제작실** — 지도 라벨·상단 칩을 누르면 공용 바텀시트에 현황판이 열립니다(회의실 이동 아님).
3. **작업실** — 전체/진행중/대기/완료 필터, 카드를 누르면 상태·진행률·담당·다음 할 일·링크를 바로 수정(Supabase upsert). 시드 카드도 같은 id로 덮어쓰고 `원래대로` 로 되돌릴 수 있음. `회의실에 알리기` 를 켜면 담당 비서를 @멘션한 업데이트 글이 팀방에 올라갑니다.
4. **비서현황** — 연동 상태 카드(DB · 새 글 알림 · 파일 저장소 · 데이터 수), 팀별(1팀·2팀·자문) 비서 카드에 지금/다음 할 일 · 마지막 대화 · 최근 활동 시각 · `말 걸기` 버튼, 스케줄 타임라인
5. **메모** — 빠른 메모 추가 · 검색 · 핀 고정 · 눌러서 고치기 · 삭제(두 번 눌러 확인), Supabase 저장
