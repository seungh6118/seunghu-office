/* =========================================================
   어벤져스타워 — heroes.js (도트 버전)
   캐릭터 그림 = 대장님이 준비한 도트 이미지 (assets/pixel/hero-<id>.png · hero-<id>-face.png)
   · sprite(id) : 게임 월드용 전신 — 원본 도트 크기 그대로, CSS 로 정수 배율(PX)로 키운다
   · bust(id)   : 아바타·카드용 얼굴 도트
   ========================================================= */
(function () {
  'use strict';

  /* 도트 원본 크기 [가로, 세로] */
  const META = {
    huhu: [28, 44],
    muse: [25, 44],
    cue: [29, 44],
    gemini: [31, 44],
    vooy: [31, 44],
    seunghu: [27, 44]
  };
  const PX = 2;                          /* 월드에서 도트 한 칸 = 화면 2px (정수 배율 → 뭉개지지 않음) */
  const VER = '20261128-px1';

  const src = (id) => `assets/pixel/hero-${id}.png?v=${VER}`;
  const face = (id) => `assets/pixel/hero-${id}-face.png?v=${VER}`;

  function size(id) {
    const m = META[id];
    return m ? { w: m[0] * PX, h: m[1] * PX } : { w: 56, h: 88 };
  }

  /* 미리 받아 두면 첫 화면에서 깜빡이지 않는다 */
  Object.keys(META).forEach((id) => {
    const a = new Image(); a.src = src(id);
    const b = new Image(); b.src = face(id);
  });

  window.HeroArt = {
    ids: Object.keys(META),
    has: (id) => !!META[id],
    size,
    PX,
    VER,
    sprite(id) {
      if (!META[id]) return null;
      const s = size(id);
      return `<div class="hero-art is-sprite" data-hero="${id}" style="width:${s.w}px;height:${s.h}px">
        <span class="h-shadow" aria-hidden="true"></span>
        <span class="h-body"><img class="h-img" src="${src(id)}" alt="" draggable="false" decoding="async" /></span>
        <span class="h-holo" aria-hidden="true"></span>
      </div>`;
    },
    bust(id) {
      if (!META[id]) return null;
      return `<img class="hero-art is-bust" src="${face(id)}" alt="" draggable="false" decoding="async" />`;
    }
  };
})();
