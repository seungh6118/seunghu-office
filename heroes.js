/* =========================================================
   어벤져스타워 — heroes.js (도트 버전)
   캐릭터 그림 = 대장님이 준비한 도트 이미지
     assets/pixel/hero-<id>.png        대기(전신)
     assets/pixel/hero-<id>-walk.png   걷기 프레임 스트립 (가로로 이어 붙임)
     assets/pixel/hero-<id>-work.png   타이핑 프레임 스트립 (있는 캐릭터만)
     assets/pixel/hero-<id>-cheer.png  환호 프레임 스트립 (있는 캐릭터만)
     assets/pixel/hero-<id>-sleep.png  졸기(앉아서) 프레임 스트립 (있는 캐릭터만)
     assets/pixel/hero-<id>-face.png   얼굴 아이콘
   모든 프레임은 캐릭터별로 같은 칸 크기·같은 발바닥 기준으로 맞춰져 있다.
   동작 프레임이 없는 캐릭터/동작은 대기 그림을 CSS 로 통통 움직여 대신한다.
   ========================================================= */
(function () {
  'use strict';

  /* 칸 크기(도트)와 동작별 프레임 수 */
  const META = {"huhu":{"w":54,"h":49,"walk":4,"work":2,"cheer":2,"sleep":2},"muse":{"w":51,"h":49,"walk":4,"work":2,"cheer":2,"sleep":2},"cue":{"w":62,"h":49,"walk":4,"work":2,"cheer":2,"sleep":2},"gemini":{"w":44,"h":49,"walk":4,"work":2,"cheer":2,"sleep":2},"vooy":{"w":48,"h":47,"walk":4,"work":2,"cheer":2,"sleep":2},"seunghu":{"w":39,"h":47,"walk":4,"work":2,"cheer":4,"sleep":2}};
  const PX = 2;                          /* 월드에서 도트 한 칸 = 화면 2px (정수 배율 → 뭉개지지 않음) */
  const VER = '20261128-px4';
  const FACE = { huhu: 1, muse: 1, cue: 1, gemini: 1, vooy: 1, seunghu: 1 };

  const base = (id) => `assets/pixel/hero-${id}`;
  const src = (id, act) => `${base(id)}${act ? `-${act}` : ''}.png?v=${VER}`;
  const face = (id) => `${base(id)}-face.png?v=${VER}`;

  function size(id) {
    const m = META[id];
    return m ? { w: m.w * PX, h: m.h * PX } : { w: 68, h: 90 };
  }

  /* 미리 받아 두면 첫 화면에서 깜빡이지 않는다 */
  Object.keys(META).forEach((id) => {
    const m = META[id];
    [src(id), face(id)].concat(['walk', 'work', 'cheer', 'sleep'].filter((a) => m[a]).map((a) => src(id, a))).forEach((u) => { const i = new Image(); i.src = u; });
  });

  function strip(id, act) {
    const m = META[id];
    const n = m[act];
    if (!n) return '';
    const w = m.w * PX;
    const h = m.h * PX;
    return `<i class="h-anim h-${act}" style="background-image:url(${src(id, act)});background-size:${w * n}px ${h}px;--sw:${w * n}px;animation-timing-function:steps(${n})"></i>`;
  }

  window.HeroArt = {
    ids: Object.keys(META),
    has: (id) => !!META[id],
    size,
    PX,
    VER,
    sprite(id) {
      const m = META[id];
      if (!m) return null;
      const s = size(id);
      const has = ['walk', 'work', 'cheer', 'sleep'].filter((a) => m[a]).map((a) => `has-${a}`).join(' ');
      return `<div class="hero-art is-sprite ${has}" data-hero="${id}" style="width:${s.w}px;height:${s.h}px">
        <span class="h-shadow" aria-hidden="true"></span>
        <span class="h-body"><img class="h-img" src="${src(id)}" alt="" draggable="false" decoding="async" />${strip(id, 'walk')}${strip(id, 'work')}${strip(id, 'cheer')}${strip(id, 'sleep')}</span>
        <span class="h-holo" aria-hidden="true"></span>
      </div>`;
    },
    bust(id) {
      if (!FACE[id]) return null;
      return `<img class="hero-art is-bust" src="${face(id)}" alt="" draggable="false" decoding="async" />`;
    }
  };
})();
