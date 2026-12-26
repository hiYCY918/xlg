/* ============================================================
 * 图标库：农作物 & 收集物 的自绘 SVG 矢量插图
 * 无外部依赖、无版权风险，与暖色主题风格统一
 * ============================================================ */
"use strict";

const ICON = (body) =>
  '<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">' + body + "</svg>";

/* 通用兜底图标 */
const GENERIC_ICON = ICON(
  '<circle cx="32" cy="32" r="18" fill="#cfe3b8"/>' +
  '<path d="M32 50V24M32 24c-5-4-10-4-14 0M32 24c5-4 10-4 14 0" stroke="#5f9e3f" stroke-width="4" fill="none" stroke-linecap="round"/>'
);

/* 通用鱼兜底图标 */
const FISH_ICON = ICON(
  '<ellipse cx="32" cy="33" rx="22" ry="13" fill="#7fb3d5"/>' +
  '<path d="M54 33l-10-6v12z" fill="#5a8fb0"/>' +
  '<circle cx="22" cy="30" r="2.2" fill="#2c4a63"/>' +
  '<path d="M28 26c2-2 6-2 8 0" stroke="#5a8fb0" stroke-width="2" fill="none" stroke-linecap="round"/>'
);

/* 通用矿物/矿石兜底图标 */
const MINERAL_ICON = ICON(
  '<path d="M16 44l6-22 12 4 10-6 6 24z" fill="#8b8f9a"/>' +
  '<path d="M16 44l6-22 6 4-10 18z" fill="#a7abb5"/>' +
  '<path d="M34 22l6 4M40 18l4 4" stroke="#f4c542" stroke-width="3" stroke-linecap="round"/>' +
  '<circle cx="42" cy="14" r="2" fill="#f4c542"/>'
);

/* 通用怪物兜底图标 */
const MONSTER_ICON = ICON(
  '<path d="M14 44V26c0-10 8-16 18-16s18 6 18 16v18z" fill="#7b5aa6"/>' +
  '<circle cx="24" cy="30" r="4" fill="#f4ecd8"/>' +
  '<circle cx="40" cy="30" r="4" fill="#f4ecd8"/>' +
  '<path d="M28 40l4 4 4-4" stroke="#f4ecd8" stroke-width="2.5" fill="none" stroke-linecap="round"/>' +
  '<path d="M17 22l-4-7M47 22l4-7" stroke="#7b5aa6" stroke-width="3" stroke-linecap="round"/>'
);

/* ---------- 农作物 ---------- */
const CROP_ICONS = {
  parsnip: ICON(
    '<path d="M32 52c-3-8-5-18 0-26 5 8 3 18 0 26z" fill="#eee0bf"/>' +
    '<path d="M32 26c-3-5-8-9-14-12M32 26c-1-7-3-14-1-20M32 26c3-5 8-9 14-12" stroke="#6b9e3a" stroke-width="4" fill="none" stroke-linecap="round"/>'
  ),
  potato: ICON(
    '<ellipse cx="32" cy="34" rx="18" ry="14" fill="#b98a54"/>' +
    '<ellipse cx="26" cy="30" rx="2" ry="1.5" fill="#8a6135"/><ellipse cx="36" cy="40" rx="2" ry="1.5" fill="#8a6135"/><ellipse cx="38" cy="26" rx="1.5" ry="1" fill="#8a6135"/>'
  ),
  greenbean: ICON(
    '<path d="M22 16c6 12 14 20 22 30" stroke="#5f9e3f" stroke-width="10" fill="none" stroke-linecap="round"/>' +
    '<path d="M22 16c6 12 14 20 22 30" stroke="#7cb342" stroke-width="5" fill="none" stroke-linecap="round"/>'
  ),
  cauliflower: ICON(
    '<circle cx="32" cy="26" r="15" fill="#f4ecd8"/>' +
    '<circle cx="26" cy="22" r="8" fill="#faf6ea"/><circle cx="38" cy="24" r="8" fill="#faf6ea"/><circle cx="32" cy="30" r="8" fill="#e8e0cc"/>' +
    '<path d="M18 46c-2-10 2-18 10-24M46 46c2-10-2-18-10-24" stroke="#5f9e3f" stroke-width="5" fill="none" stroke-linecap="round"/>' +
    '<path d="M26 52h12" stroke="#5f9e3f" stroke-width="5" stroke-linecap="round"/>'
  ),
  strawberry: ICON(
    '<path d="M32 22c10 4 16 12 16 20 0 8-7 14-16 14s-16-6-16-14c0-8 6-16 16-20z" fill="#e05252"/>' +
    '<g fill="#f7d27a"><circle cx="27" cy="38" r="1.3"/><circle cx="33" cy="44" r="1.3"/><circle cx="38" cy="36" r="1.3"/><circle cx="30" cy="50" r="1.3"/><circle cx="37" cy="48" r="1.3"/><circle cx="26" cy="46" r="1.3"/></g>' +
    '<path d="M32 22l-9-6M32 22l9-6M32 22l-5-8M32 22l5-8" stroke="#5f9e3f" stroke-width="4" stroke-linecap="round"/>'
  ),
  kale: ICON(
    '<path d="M32 52c-2-8-2-16 2-22M32 52c4-6 4-14 0-20" stroke="#5f9e3f" stroke-width="5" fill="none" stroke-linecap="round"/>' +
    '<path d="M32 30c-10-2-16-10-16-18 8 2 14 8 16 18z" fill="#7cb342"/>' +
    '<path d="M32 30c10-2 16-10 16-18-8 2-14 8-16 18z" fill="#5f9e3f"/>'
  ),
  blueberry: ICON(
    '<circle cx="26" cy="36" r="10" fill="#5a86c5"/><circle cx="38" cy="36" r="10" fill="#4a74b0"/><circle cx="32" cy="26" r="9" fill="#6f9fc4"/>' +
    '<circle cx="30" cy="24" r="3" fill="#9cc0dd"/>' +
    '<path d="M32 26c-3-4-6-7-6-11M32 26c3-4 6-7 6-11" stroke="#5f9e3f" stroke-width="3" stroke-linecap="round"/>'
  ),
  melon: ICON(
    '<circle cx="32" cy="34" r="20" fill="#7cb342"/>' +
    '<path d="M18 26c4-2 8 0 10 3M28 22c3-1 6 0 8 2M32 16c-4-3-8-2-10 2M42 24c2-1 4-1 6 0" stroke="#5f9e3f" stroke-width="3" fill="none"/>'
  ),
  tomato: ICON(
    '<circle cx="32" cy="36" r="18" fill="#e05252"/>' +
    '<ellipse cx="27" cy="32" rx="4" ry="2.5" fill="#f0735f" transform="rotate(-30 27 32)"/>' +
    '<path d="M32 20l-6-6M32 20l6-6M32 20l-10-2M32 20l10-2M32 20l-4-9" stroke="#5f9e3f" stroke-width="4" stroke-linecap="round"/>'
  ),
  hotpepper: ICON(
    '<path d="M30 20c4-2 10-2 12 2 2 5 0 10-4 16-3-6-6-12-8-18z" fill="#e05252"/>' +
    '<path d="M44 38c2 8 0 14-6 16-3-8-1-14 6-16z" fill="#d14040"/>' +
    '<path d="M30 20c-2-4-1-8 2-12" stroke="#5f9e3f" stroke-width="4" stroke-linecap="round"/>'
  ),
  wheat: ICON(
    '<path d="M32 54V26" stroke="#c99a3f" stroke-width="4" stroke-linecap="round"/>' +
    '<ellipse cx="32" cy="22" rx="4" ry="9" fill="#f4c542"/><ellipse cx="32" cy="14" rx="3.5" ry="8" fill="#e0a53a"/>' +
    '<path d="M26 40c4-2 8-2 12 0M25 48c4-2 8-2 12 0" stroke="#c99a3f" stroke-width="3" fill="none" stroke-linecap="round"/>'
  ),
  corn: ICON(
    '<path d="M20 22c-3 10-3 20 0 30h24c3-10 3-20 0-30z" fill="#f4c542"/>' +
    '<path d="M26 24c2 8 2 18 0 26M32 22c0 9 0 19 0 28M38 24c-2 8-2 18 0 26" stroke="#e0a53a" stroke-width="2"/>' +
    '<path d="M14 16c4-4 12-6 18-6M50 16c-4-4-12-6-18-6" stroke="#5f9e3f" stroke-width="5" fill="none" stroke-linecap="round"/>'
  ),
  sunflower: ICON(
    '<g fill="#f4c542"><ellipse cx="32" cy="14" rx="4" ry="8"/><ellipse cx="32" cy="50" rx="4" ry="8"/><ellipse cx="14" cy="32" rx="8" ry="4"/><ellipse cx="50" cy="32" rx="8" ry="4"/><ellipse cx="19" cy="19" rx="4" ry="8" transform="rotate(45 19 19)"/><ellipse cx="45" cy="45" rx="4" ry="8" transform="rotate(45 45 45)"/><ellipse cx="45" cy="19" rx="4" ry="8" transform="rotate(-45 45 19)"/><ellipse cx="19" cy="45" rx="4" ry="8" transform="rotate(-45 19 45)"/></g>' +
    '<circle cx="32" cy="32" r="13" fill="#8a5a33"/><circle cx="32" cy="32" r="11" fill="#a06a3f"/>'
  ),
  pumpkin: ICON(
    '<path d="M32 20c-10-4-20 4-20 14 0 10 8 18 20 18s20-8 20-18c0-10-10-18-20-14z" fill="#e08a2e"/>' +
    '<path d="M24 22c-1 8-1 18 0 28M32 20c0 10 0 20 0 30M40 22c1 8 1 18 0 28" stroke="#c9701f" stroke-width="3" fill="none"/>' +
    '<path d="M32 20c-2-4-4-6-4-10M32 20c2-4 4-6 4-10" stroke="#5f9e3f" stroke-width="4" stroke-linecap="round"/>'
  ),
  cranberry: ICON(
    '<circle cx="24" cy="38" r="9" fill="#c0392b"/><circle cx="40" cy="38" r="9" fill="#e05252"/><circle cx="32" cy="28" r="8" fill="#d14040"/>' +
    '<circle cx="24" cy="38" r="2.5" fill="#e8847a"/><circle cx="40" cy="38" r="2.5" fill="#e8847a"/>' +
    '<path d="M32 28c-4-5-8-8-8-13M32 28c4-5 8-8 8-13" stroke="#5f9e3f" stroke-width="3" stroke-linecap="round"/>'
  ),
  eggplant: ICON(
    '<path d="M32 24c-8 4-12 14-12 24 0 4 2 6 4 6 6 0 16 0 16-6 0-10-4-20-8-24z" fill="#7b5aa6"/>' +
    '<path d="M32 24c-3-4-4-8-2-12M32 24c3-4 4-8 2-12" stroke="#5f9e3f" stroke-width="4" stroke-linecap="round"/>' +
    '<path d="M24 22c4-3 8-3 12 0" stroke="#5f9e3f" stroke-width="4" fill="none"/>'
  ),
  yam: ICON(
    '<path d="M32 52c-2-10 2-20 4-28 1-4 2-8 1-12-1-3-3-4-5-4s-4 1-5 4c-1 4 0 8 1 12 2 8 6 18 4 28z" fill="#a06a3f"/>' +
    '<path d="M32 16c-2-4-6-6-11-8" stroke="#8a5a33" stroke-width="4" fill="none" stroke-linecap="round"/>'
  ),
  amaranth: ICON(
    '<path d="M32 52V34" stroke="#9c4a5c" stroke-width="5" stroke-linecap="round"/>' +
    '<path d="M32 34c-9-2-14-9-14-16 7 1 12 6 14 16z" fill="#c2536b"/>' +
    '<path d="M32 34c9-2 14-9 14-16-7 1-12 6-14 16z" fill="#a8405a"/>'
  ),
  artichoke: ICON(
    '<path d="M32 20c-8 3-13 10-13 18 0 6 3 9 7 9h12c4 0 7-3 7-9 0-8-5-15-13-18z" fill="#6b9e3a"/>' +
    '<path d="M32 20c-4 3-7 7-8 12M32 20c4 3 7 7 8 12M32 20v16" stroke="#5f9e3f" stroke-width="3" fill="none"/>' +
    '<path d="M32 18v-6" stroke="#5f9e3f" stroke-width="4" stroke-linecap="round"/>'
  ),
};

/* ---------- 收集物 ---------- */
const COLLECT_ICONS = {
  "wild-horseradish": ICON(
    '<path d="M32 52c-3-10-5-20 0-30 5 10 3 20 0 30z" fill="#f2e6c8"/>' +
    '<path d="M32 22c-3-5-8-8-13-11M32 22c3-5 8-8 13-11" stroke="#7cb342" stroke-width="4" fill="none" stroke-linecap="round"/>'
  ),
  daffodil: ICON(
    '<g fill="#f4c542"><ellipse cx="32" cy="20" rx="5" ry="9"/><ellipse cx="32" cy="44" rx="5" ry="9"/><ellipse cx="20" cy="32" rx="9" ry="5"/><ellipse cx="44" cy="32" rx="9" ry="5"/></g>' +
    '<circle cx="32" cy="32" r="9" fill="#f7b733"/><circle cx="32" cy="32" r="5" fill="#e08a2e"/>' +
    '<path d="M32 50V58" stroke="#5f9e3f" stroke-width="4" stroke-linecap="round"/>'
  ),
  leek: ICON(
    '<path d="M32 54V26" stroke="#f2f6e8" stroke-width="12" stroke-linecap="round"/>' +
    '<path d="M32 26c-8-2-12-8-12-14 8 2 12 6 12 14z" fill="#7cb342"/>' +
    '<path d="M32 26c8-2 12-8 12-14-8 2-12 6-12 14z" fill="#5f9e3f"/>'
  ),
  dandelion: ICON(
    '<g fill="#f4c542"><circle cx="32" cy="20" r="6"/><circle cx="32" cy="44" r="6"/><circle cx="20" cy="32" r="6"/><circle cx="44" cy="32" r="6"/><circle cx="24" cy="24" r="5"/><circle cx="40" cy="40" r="5"/><circle cx="40" cy="24" r="5"/><circle cx="24" cy="40" r="5"/></g>' +
    '<circle cx="32" cy="32" r="8" fill="#e08a2e"/>' +
    '<path d="M32 50V58" stroke="#5f9e3f" stroke-width="4" stroke-linecap="round"/>'
  ),
  "spring-onion": ICON(
    '<path d="M32 56V30" stroke="#f2f6e8" stroke-width="8" stroke-linecap="round"/>' +
    '<path d="M32 30c-6-2-9-7-9-13M32 30c6-2 9-7 9-13" stroke="#6b9e3a" stroke-width="5" fill="none" stroke-linecap="round"/>' +
    '<path d="M32 56c-3 2-6 2-8 0M32 56c3 2 6 2 8 0" stroke="#f2f6e8" stroke-width="3" fill="none"/>'
  ),
  "spice-berry": ICON(
    '<circle cx="26" cy="38" r="9" fill="#e05252"/><circle cx="38" cy="38" r="9" fill="#e08a2e"/><circle cx="32" cy="28" r="8" fill="#d14040"/>' +
    '<path d="M32 28c-4-5-8-8-8-13M32 28c4-5 8-8 8-13" stroke="#5f9e3f" stroke-width="3" stroke-linecap="round"/>'
  ),
  grape: ICON(
    '<circle cx="24" cy="30" r="7" fill="#8e6bb8"/><circle cx="40" cy="30" r="7" fill="#7b5aa6"/><circle cx="32" cy="22" r="7" fill="#9a78c4"/><circle cx="26" cy="42" r="7" fill="#7b5aa6"/><circle cx="38" cy="42" r="7" fill="#8e6bb8"/><circle cx="32" cy="48" r="7" fill="#6b4f9e"/>' +
    '<path d="M32 22c-3-4-4-7-4-11" stroke="#5f9e3f" stroke-width="4" stroke-linecap="round"/>'
  ),
  "sweet-pea": ICON(
    '<g fill="#e88bb5"><ellipse cx="32" cy="20" rx="5" ry="8"/><ellipse cx="32" cy="44" rx="5" ry="8"/><ellipse cx="20" cy="32" rx="8" ry="5"/><ellipse cx="44" cy="32" rx="8" ry="5"/></g>' +
    '<circle cx="32" cy="32" r="7" fill="#f0a8c8"/>' +
    '<path d="M32 50V58" stroke="#5f9e3f" stroke-width="4" stroke-linecap="round"/>'
  ),
  "fiddlehead-fern": ICON(
    '<path d="M32 54C32 40 32 30 38 24c4-4 9-4 12-2" stroke="#5f9e3f" stroke-width="6" fill="none" stroke-linecap="round"/>' +
    '<path d="M50 22c0-4-2-7-5-8" stroke="#7cb342" stroke-width="5" fill="none" stroke-linecap="round"/>' +
    '<circle cx="45" cy="15" r="3" fill="#7cb342"/>'
  ),
  "common-mushroom": ICON(
    '<path d="M20 38c0-9 5-15 12-15s12 6 12 15c0 6-5 8-12 8s-12-2-12-8z" fill="#b98a54"/>' +
    '<path d="M28 40V54M36 40V54" stroke="#f2e6c8" stroke-width="8" stroke-linecap="round"/>'
  ),
  "wild-plum": ICON(
    '<circle cx="32" cy="36" r="16" fill="#8e6bb8"/>' +
    '<ellipse cx="27" cy="31" rx="4" ry="3" fill="#a98cc8" transform="rotate(-30 27 31)"/>' +
    '<path d="M32 22c-1-4-2-6-5-8" stroke="#8a5a33" stroke-width="3" stroke-linecap="round"/>'
  ),
  hazelnut: ICON(
    '<circle cx="32" cy="38" r="14" fill="#a06a3f"/>' +
    '<path d="M22 40c-2-6 0-12 5-16" stroke="#7a4f2c" stroke-width="4" fill="none" stroke-linecap="round"/>' +
    '<circle cx="28" cy="34" r="2" fill="#7a4f2c"/>' +
    '<path d="M28 24c-3-3-4-6-3-9M34 24c2-3 3-6 2-9" stroke="#8a5a33" stroke-width="3" stroke-linecap="round"/>'
  ),
  blackberry: ICON(
    '<circle cx="26" cy="34" r="8" fill="#3d2a4d"/><circle cx="38" cy="34" r="8" fill="#4a3458"/><circle cx="32" cy="26" r="7" fill="#553a66"/><circle cx="28" cy="44" r="7" fill="#4a3458"/><circle cx="38" cy="44" r="7" fill="#3d2a4d"/><circle cx="32" cy="48" r="6" fill="#553a66"/>' +
    '<path d="M32 26c-3-4-4-7-4-10M32 26c3-4 4-7 4-10" stroke="#5f9e3f" stroke-width="3" stroke-linecap="round"/>'
  ),
  chanterelle: ICON(
    '<path d="M22 34c-2-8 3-14 10-14s12 6 10 14c-2 4-6 6-10 6s-8-2-10-6z" fill="#e0a53a"/>' +
    '<path d="M32 40c-2 8-2 12 0 14M32 40c2 8 2 12 0 14" stroke="#f2c96a" stroke-width="7" fill="none" stroke-linecap="round"/>'
  ),
  "winter-root": ICON(
    '<path d="M32 52c-3-10-4-20 0-30 4 10 3 20 0 30z" fill="#d9b98a"/>' +
    '<path d="M32 22c-2-4-6-7-10-9M32 22c2-4 6-7 10-9" stroke="#b98a54" stroke-width="4" fill="none" stroke-linecap="round"/>'
  ),
  "crystal-fruit": ICON(
    '<path d="M32 14l12 14-12 22L20 28z" fill="#6f9fc4"/>' +
    '<path d="M32 14l12 14H20l12-14z" fill="#9cc0dd"/>' +
    '<path d="M20 28h24" stroke="#4a74a8" stroke-width="2"/>'
  ),
  "snow-yam": ICON(
    '<path d="M32 52c-4-9-5-18 0-28 5 10 4 19 0 28z" fill="#f4ecd8"/>' +
    '<path d="M32 24c-2-4-5-7-9-9M32 24c2-4 5-7 9-9" stroke="#d9c9a6" stroke-width="4" fill="none" stroke-linecap="round"/>'
  ),
  crocus: ICON(
    '<path d="M24 30c0-6 3-10 8-10s8 4 8 10c-5-2-11-2-16 0z" fill="#8e6bb8"/>' +
    '<path d="M32 30c-4 4-6 8-6 13M32 30c4 4 6 8 6 13" stroke="#5f9e3f" stroke-width="3" fill="none" stroke-linecap="round"/>' +
    '<path d="M24 28c-2-3-3-6-2-9M40 28c2-3 3-6 2-9" stroke="#7b5aa6" stroke-width="3" fill="none" stroke-linecap="round"/>'
  ),
  holly: ICON(
    '<path d="M24 26c-6-2-10 2-11 8 6 2 10-2 11-8z" fill="#5f9e3f"/>' +
    '<path d="M40 26c6-2 10 2 11 8-6 2-10-2-11-8z" fill="#6b9e3a"/>' +
    '<circle cx="28" cy="44" r="5" fill="#d14040"/><circle cx="38" cy="46" r="5" fill="#e05252"/><circle cx="32" cy="40" r="4" fill="#c0392b"/>'
  ),
};

/* ============================================================
 * 星露谷物语 · 8 大像素艺术游戏场景横幅（纯手绘 crispEdges 像素 SVG）
 * ------------------------------------------------------------
 * - 日间/夜间自动联动 CSS 变量（夜间亮起月亮、繁星、农舍暖窗与灯塔光柱）
 * - 零外部依赖、全矢量 16-bit 像素锐利边缘、叠加真实游戏贴图道具（R23 整数倍）
 * ============================================================ */
const PX_SCENE = (body) =>
  '<svg class="scene-svg" viewBox="0 0 512 72" preserveAspectRatio="xMidYMax slice" shape-rendering="crispEdges" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">' +
  body + "</svg>";

const SCENE_BIOME_SVGS = {
  /* 1. 阳光农场 · 梯田农舍与木篱笆（512×72 全景像素横幅） */
  farm: PX_SCENE(
    '<rect class="px-sky1" x="0" y="0" width="512" height="18"/>' +
    '<rect class="px-sky2" x="0" y="18" width="512" height="18"/>' +
    '<rect class="px-sky3" x="0" y="36" width="512" height="14"/>' +
    /* 日间太阳 & 夜间优雅像素弯月与繁星 */
    '<g class="px-sun"><rect x="404" y="6" width="12" height="12" fill="#ffe57f"/><rect x="406" y="4" width="8" height="16" fill="#fff4b8"/><rect x="402" y="8" width="16" height="8" fill="#fff4b8"/><rect x="406" y="8" width="8" height="8" fill="#ffd24c"/></g>' +
    '<g class="px-moon" fill="#fff3b0"><rect x="406" y="4" width="6" height="2"/><rect x="404" y="6" width="4" height="2"/><rect x="402" y="8" width="4" height="6"/><rect x="404" y="14" width="4" height="2"/><rect x="406" y="16" width="6" height="2"/></g>' +
    '<g class="px-stars" fill="#fff3b0"><rect x="28" y="6" width="2" height="2"/><rect x="82" y="12" width="2" height="2"/><rect x="148" y="6" width="2" height="2"/><rect x="214" y="10" width="2" height="2"/><rect x="278" y="5" width="2" height="2"/><rect x="336" y="12" width="2" height="2"/><rect x="392" y="7" width="2" height="2"/><rect x="484" y="10" width="2" height="2"/></g>' +
    /* 像素白云群 */
    '<g class="px-cloud"><rect x="42" y="10" width="26" height="6"/><rect x="48" y="6" width="14" height="4"/><rect x="186" y="8" width="32" height="6"/><rect x="194" y="4" width="16" height="4"/><rect x="328" y="12" width="28" height="6"/><rect x="334" y="8" width="16" height="4"/></g>' +
    /* 远山与松林剪影 */
    '<path class="px-hill2" d="M0 48V38h24v-4h32v-4h38v4h34v4h54v-6h42v-4h44v4h36v6h56v-4h42v-4h44v6h66v12z"/>' +
    '<path class="px-hill1" d="M0 54V44h40v-4h52v4h48v4h62v-4h54v-4h52v6h68v-4h60v4h76v8z"/>' +
    /* 像素松树点缀 */
    '<g fill="#2e6e36"><rect x="256" y="34" width="4" height="16"/><rect x="252" y="38" width="12" height="6"/><rect x="254" y="32" width="8" height="6"/><rect x="272" y="36" width="4" height="14"/><rect x="268" y="40" width="12" height="6"/><rect x="270" y="35" width="8" height="5"/><rect x="404" y="34" width="4" height="16"/><rect x="400" y="38" width="12" height="6"/><rect x="402" y="32" width="8" height="6"/></g>' +
    /* 中右星露谷经典红顶农舍 + 烟囱炊烟 + 暖光窗 */
    '<rect x="364" y="20" width="6" height="14" fill="#8b4528"/>' +
    '<rect class="px-cloud" x="366" y="13" width="4" height="4"/><rect class="px-cloud" x="370" y="8" width="5" height="4"/>' +
    '<rect x="328" y="28" width="46" height="4" fill="#bd4233"/><rect x="332" y="24" width="38" height="4" fill="#d95542"/><rect x="338" y="20" width="26" height="4" fill="#eb7059"/>' +
    '<rect x="334" y="32" width="34" height="18" fill="#dba45c"/><rect x="334" y="32" width="34" height="2" fill="#8a4f26"/>' +
    '<rect class="px-win" x="339" y="36" width="7" height="6"/><rect class="px-win" x="356" y="36" width="7" height="6"/>' +
    '<rect x="348" y="40" width="6" height="10" fill="#6b3719"/>' +
    /* 前景绿草、木篱笆与翻耕农田 */
    '<rect class="px-ground1" x="0" y="50" width="512" height="8"/>' +
    '<g fill="#8c5428"><rect x="196" y="44" width="4" height="10"/><rect x="214" y="44" width="4" height="10"/><rect x="232" y="44" width="4" height="10"/><rect x="250" y="44" width="4" height="10"/><rect x="268" y="44" width="4" height="10"/><rect x="286" y="44" width="4" height="10"/><rect x="304" y="44" width="4" height="10"/><rect x="322" y="44" width="4" height="10"/></g>' +
    '<rect x="194" y="46" width="134" height="2" fill="#bd7d44"/><rect x="194" y="50" width="134" height="2" fill="#9c5e2c"/>' +
    '<rect class="px-ground2" x="0" y="58" width="512" height="14"/>' +
    /* 翻耕垄沟与绿色嫩芽 */
    '<g fill="#5b3419"><rect x="20" y="62" width="44" height="3"/><rect x="78" y="62" width="44" height="3"/><rect x="136" y="62" width="44" height="3"/><rect x="194" y="62" width="44" height="3"/><rect x="252" y="62" width="44" height="3"/><rect x="310" y="62" width="44" height="3"/><rect x="368" y="62" width="44" height="3"/><rect x="426" y="62" width="64" height="3"/></g>' +
    '<g fill="#7ac74c"><rect x="32" y="59" width="4" height="3"/><rect x="92" y="59" width="4" height="3"/><rect x="150" y="59" width="4" height="3"/><rect x="208" y="59" width="4" height="3"/><rect x="266" y="59" width="4" height="3"/><rect x="324" y="59" width="4" height="3"/><rect x="384" y="59" width="4" height="3"/></g>'
  ),

  /* 2. 玛妮牧场 · 红顶大畜棚、石筒仓与牧草花坡 */
  ranch: PX_SCENE(
    '<rect class="px-sky1" x="0" y="0" width="512" height="18"/>' +
    '<rect class="px-sky2" x="0" y="18" width="512" height="18"/>' +
    '<rect class="px-sky3" x="0" y="36" width="512" height="14"/>' +
    '<g class="px-sun"><rect x="404" y="6" width="12" height="12" fill="#ffe066"/><rect x="406" y="4" width="8" height="16" fill="#fff4b8"/><rect x="402" y="8" width="16" height="8" fill="#fff4b8"/></g>' +
    '<g class="px-moon" fill="#fff3b0"><rect x="406" y="4" width="6" height="2"/><rect x="404" y="6" width="4" height="2"/><rect x="402" y="8" width="4" height="6"/><rect x="404" y="14" width="4" height="2"/><rect x="406" y="16" width="6" height="2"/></g>' +
    '<g class="px-stars" fill="#fff3b0"><rect x="36" y="8" width="2" height="2"/><rect x="112" y="6" width="2" height="2"/><rect x="204" y="12" width="2" height="2"/><rect x="292" y="6" width="2" height="2"/><rect x="386" y="10" width="2" height="2"/><rect x="488" y="8" width="2" height="2"/></g>' +
    '<g class="px-cloud"><rect x="64" y="10" width="30" height="6"/><rect x="72" y="6" width="14" height="4"/><rect x="228" y="8" width="28" height="6"/><rect x="234" y="4" width="14" height="4"/></g>' +
    '<path class="px-hill2" d="M0 48V38h68v-4h82v4h72v4h92v-6h86v4h112v10z"/>' +
    '<path class="px-hill1" d="M0 54V44h88v-4h102v4h112v-4h104v4h106v10z"/>' +
    /* 石筒仓 + 星露谷标志性红白大畜棚 */
    '<rect x="384" y="18" width="16" height="32" fill="#b8673a"/><rect x="382" y="14" width="20" height="4" fill="#708090"/><rect x="386" y="10" width="12" height="4" fill="#92a4b5"/>' +
    '<rect x="386" y="24" width="12" height="2" fill="#824522"/><rect x="386" y="34" width="12" height="2" fill="#824522"/>' +
    '<rect x="322" y="28" width="54" height="22" fill="#bd3d32"/><rect x="318" y="24" width="62" height="4" fill="#6b3420"/><rect x="324" y="20" width="50" height="4" fill="#854229"/><rect x="334" y="16" width="30" height="4" fill="#9e5336"/>' +
    '<rect x="342" y="36" width="16" height="14" fill="#82241d"/><rect x="344" y="38" width="12" height="12" fill="#bd3d32"/>' +
    '<rect x="344" y="38" width="12" height="2" fill="#f7e7c8"/><rect x="344" y="48" width="12" height="2" fill="#f7e7c8"/><rect x="349" y="40" width="2" height="8" fill="#f7e7c8"/>' +
    '<rect class="px-win" x="346" y="26" width="8" height="6"/>' +
    /* 牧场青草坡、浅木围栏、干草垛与野花 */
    '<rect class="px-ground1" x="0" y="50" width="512" height="10"/>' +
    '<rect class="px-ground2" x="0" y="60" width="512" height="12"/>' +
    '<g fill="#c98b49"><rect x="194" y="46" width="4" height="10"/><rect x="218" y="46" width="4" height="10"/><rect x="242" y="46" width="4" height="10"/><rect x="266" y="46" width="4" height="10"/><rect x="290" y="46" width="4" height="10"/><rect x="314" y="46" width="4" height="10"/></g>' +
    '<rect x="192" y="48" width="128" height="2" fill="#f0d5a3"/><rect x="192" y="52" width="128" height="2" fill="#d9b478"/>' +
    '<rect x="414" y="48" width="16" height="10" fill="#e5b842"/><rect x="416" y="50" width="12" height="2" fill="#c79124"/><rect x="416" y="54" width="12" height="2" fill="#c79124"/>' +
    '<g fill="#ffe066"><rect x="220" y="64" width="3" height="3"/><rect x="306" y="62" width="3" height="3"/><rect x="394" y="64" width="3" height="3"/></g>' +
    '<g fill="#ff8fa3"><rect x="260" y="65" width="3" height="3"/><rect x="352" y="63" width="3" height="3"/><rect x="432" y="65" width="3" height="3"/></g>'
  ),

  /* 3. 工坊工匠室 · 橡木梁壁、暖炉壁火与田字窗景 */
  workshop: PX_SCENE(
    '<rect class="px-wall1" x="0" y="0" width="512" height="54"/>' +
    '<g class="px-seam"><rect x="0" y="13" width="512" height="2"/><rect x="0" y="26" width="512" height="2"/><rect x="0" y="39" width="512" height="2"/></g>' +
    '<rect class="px-beam" x="0" y="0" width="512" height="6"/>' +
    '<rect class="px-beam" x="14" y="6" width="8" height="48"/><rect class="px-beam" x="234" y="6" width="8" height="48"/><rect class="px-beam" x="490" y="6" width="8" height="48"/>' +
    /* 农舍田字木窗（窗外日夜变色） */
    '<rect x="356" y="12" width="44" height="30" fill="#5e3218"/>' +
    '<rect class="px-sky1" x="360" y="16" width="36" height="12"/><rect class="px-sky2" x="360" y="28" width="36" height="10"/>' +
    '<rect class="px-hill1" x="360" y="34" width="36" height="4"/>' +
    '<g class="px-stars" fill="#fff3b0"><rect x="366" y="18" width="2" height="2"/><rect x="384" y="20" width="2" height="2"/></g>' +
    '<rect x="377" y="16" width="2" height="22" fill="#5e3218"/><rect x="360" y="26" width="36" height="2" fill="#5e3218"/>' +
    /* 温馨砖石壁炉与跳动像素炉火 */
    '<rect x="278" y="14" width="50" height="40" fill="#7a736e"/><rect x="274" y="12" width="58" height="4" fill="#5b3419"/>' +
    '<rect x="282" y="18" width="14" height="6" fill="#918a84"/><rect x="300" y="18" width="18" height="6" fill="#918a84"/><rect x="286" y="26" width="16" height="5" fill="#68615c"/><rect x="308" y="26" width="14" height="5" fill="#68615c"/>' +
    '<rect x="290" y="35" width="26" height="19" fill="#2b1812"/>' +
    '<rect class="px-glow" x="294" y="41" width="18" height="11" fill="#ff7b24"/><rect x="298" y="37" width="10" height="13" fill="#ffb833"/><rect x="301" y="43" width="4" height="8" fill="#fff099"/>' +
    /* 挂墙瓶罐置物架 */
    '<rect x="414" y="24" width="62" height="4" fill="#5e3218"/><rect x="420" y="28" width="4" height="6" fill="#45220e"/><rect x="466" y="28" width="4" height="6" fill="#45220e"/>' +
    '<rect x="422" y="16" width="7" height="8" fill="#c94a38"/><rect x="434" y="14" width="7" height="10" fill="#7cb342"/><rect x="446" y="16" width="9" height="8" fill="#e5a93c"/><rect x="460" y="15" width="7" height="9" fill="#6b9bd2"/>' +
    /* 温暖橡木地板 */
    '<rect class="px-ground1" x="0" y="54" width="512" height="18"/>' +
    '<rect x="0" y="54" width="512" height="2" fill="#4d2912"/><rect x="0" y="62" width="512" height="2" fill="#7a4522"/>'
  ),

  /* 4. 碧波海岸 · 红白灯塔、闪烁浪花与木栈桥 */
  water: PX_SCENE(
    '<rect class="px-sky1" x="0" y="0" width="512" height="16"/>' +
    '<rect class="px-sky2" x="0" y="16" width="512" height="14"/>' +
    '<rect class="px-sky3" x="0" y="30" width="512" height="8"/>' +
    '<g class="px-sun"><rect x="404" y="5" width="12" height="12" fill="#ffe57f"/><rect x="406" y="3" width="8" height="16" fill="#fff6cc"/><rect x="402" y="7" width="16" height="8" fill="#fff6cc"/></g>' +
    '<g class="px-moon" fill="#fff3b0"><rect x="406" y="4" width="6" height="2"/><rect x="404" y="6" width="4" height="2"/><rect x="402" y="8" width="4" height="6"/><rect x="404" y="14" width="4" height="2"/><rect x="406" y="16" width="6" height="2"/></g>' +
    '<g class="px-stars" fill="#fff3b0"><rect x="42" y="6" width="2" height="2"/><rect x="128" y="10" width="2" height="2"/><rect x="218" y="5" width="2" height="2"/><rect x="308" y="8" width="2" height="2"/><rect x="478" y="8" width="2" height="2"/></g>' +
    '<g class="px-cloud"><rect x="54" y="8" width="28" height="5"/><rect x="62" y="4" width="14" height="4"/><rect x="228" y="10" width="26" height="5"/><rect x="234" y="6" width="12" height="4"/></g>' +
    /* 远岸岬角 + 红白灯塔 + 灯塔光柱 */
    '<path class="px-hill2" d="M316 38V30h34v-4h48v4h62v8z"/>' +
    '<polygon class="px-win" points="354,10 318,4 318,16" opacity="0.26"/>' +
    '<rect x="356" y="12" width="12" height="22" fill="#f5f0e6"/>' +
    '<rect x="356" y="16" width="12" height="4" fill="#d1493f"/><rect x="356" y="24" width="12" height="4" fill="#d1493f"/>' +
    '<rect x="354" y="10" width="16" height="2" fill="#3a261c"/><rect class="px-win" x="358" y="6" width="8" height="4"/><rect x="356" y="4" width="12" height="2" fill="#d1493f"/>' +
    /* 3 层碧波海浪与波光 */
    '<rect class="px-water1" x="0" y="38" width="512" height="10"/>' +
    '<rect class="px-water2" x="0" y="48" width="512" height="10"/>' +
    '<rect class="px-water3" x="0" y="58" width="512" height="14"/>' +
    '<g class="px-wave" fill="#d8f5ff"><rect x="228" y="42" width="16" height="2"/><rect x="298" y="44" width="18" height="2"/><rect x="392" y="42" width="16" height="2"/><rect x="464" y="45" width="20" height="2"/><rect x="256" y="52" width="20" height="2"/><rect x="348" y="53" width="16" height="2"/><rect x="434" y="52" width="18" height="2"/><rect x="310" y="63" width="20" height="2"/><rect x="424" y="65" width="22" height="2"/></g>' +
    /* 前景木码头栈桥与立桩 */
    '<rect x="0" y="52" width="278" height="8" fill="#8f582c"/><rect x="0" y="52" width="278" height="2" fill="#bd7d46"/><rect x="0" y="58" width="278" height="2" fill="#5c3416"/>' +
    '<g fill="#5c3416"><rect x="24" y="48" width="6" height="24"/><rect x="86" y="48" width="6" height="24"/><rect x="148" y="48" width="6" height="24"/><rect x="210" y="48" width="6" height="24"/><rect x="268" y="48" width="6" height="24"/></g>' +
    '<g fill="#8c5428"><rect x="26" y="48" width="2" height="24"/><rect x="88" y="48" width="2" height="24"/><rect x="150" y="48" width="2" height="24"/><rect x="212" y="48" width="2" height="24"/><rect x="270" y="48" width="2" height="24"/></g>'
  ),

  /* 5. 幽暗矿井与火山地牢 · 洞顶钟乳石、墙火把、晶簇与矿车铁轨 */
  cave: PX_SCENE(
    '<rect x="0" y="0" width="512" height="72" fill="#231d33"/>' +
    '<rect x="0" y="14" width="512" height="42" fill="#2e2645"/>' +
    '<g fill="#3a3157"><rect x="16" y="18" width="30" height="10"/><rect x="66" y="22" width="36" height="10"/><rect x="132" y="18" width="32" height="10"/><rect x="218" y="20" width="38" height="10"/><rect x="282" y="26" width="34" height="10"/><rect x="358" y="18" width="38" height="10"/><rect x="438" y="22" width="42" height="10"/><rect x="244" y="38" width="34" height="10"/><rect x="386" y="38" width="38" height="10"/></g>' +
    /* 洞顶像素钟乳石群 */
    '<path fill="#171224" d="M0 0h512v10h-18v8h-12v-6h-26v10h-12v-8h-34v12h-12v-10h-36v8h-12v-6h-40v12h-12v-10h-38v8h-12v-6h-36v10h-14v-8h-34v12h-12v-10h-38v8h-12v-6H52v10H40v-8H16v6H0z"/>' +
    /* 双墙火把与暖金光晕 */
    '<g><rect x="246" y="22" width="26" height="26" fill="rgba(255,176,59,0.14)"/><rect x="250" y="26" width="18" height="18" fill="rgba(255,176,59,0.24)"/><rect x="257" y="35" width="4" height="11" fill="#6b3e1f"/><rect x="256" y="30" width="6" height="5" fill="#ff7b24"/><rect x="257" y="27" width="4" height="5" fill="#ffd954"/></g>' +
    '<g><rect x="382" y="22" width="26" height="26" fill="rgba(255,176,59,0.14)"/><rect x="386" y="26" width="18" height="18" fill="rgba(255,176,59,0.24)"/><rect x="393" y="35" width="4" height="11" fill="#6b3e1f"/><rect x="392" y="30" width="6" height="5" fill="#ff7b24"/><rect x="393" y="27" width="4" height="5" fill="#ffd954"/></g>' +
    /* 紫水晶、海蓝宝与红宝石晶簇 */
    '<g><rect x="206" y="44" width="6" height="12" fill="#b76df0"/><rect x="212" y="40" width="6" height="16" fill="#d99bff"/><rect x="218" y="46" width="4" height="10" fill="#8f4ac7"/></g>' +
    '<g><rect x="314" y="44" width="6" height="12" fill="#46c2cb"/><rect x="320" y="38" width="6" height="18" fill="#87eef5"/><rect x="326" y="46" width="5" height="10" fill="#2d949e"/></g>' +
    '<g><rect x="442" y="42" width="6" height="14" fill="#e6536c"/><rect x="448" y="38" width="6" height="18" fill="#ff8ba0"/></g>' +
    /* 石板地面与矿车铁轨 */
    '<rect x="0" y="56" width="512" height="16" fill="#1d182b"/><rect x="0" y="56" width="512" height="2" fill="#473c66"/>' +
    '<rect x="0" y="63" width="512" height="2" fill="#7c879e"/><rect x="0" y="68" width="512" height="2" fill="#5e677d"/>' +
    '<g fill="#59351c"><rect x="20" y="62" width="5" height="9"/><rect x="56" y="62" width="5" height="9"/><rect x="92" y="62" width="5" height="9"/><rect x="128" y="62" width="5" height="9"/><rect x="164" y="62" width="5" height="9"/><rect x="200" y="62" width="5" height="9"/><rect x="236" y="62" width="5" height="9"/><rect x="272" y="62" width="5" height="9"/><rect x="308" y="62" width="5" height="9"/><rect x="344" y="62" width="5" height="9"/><rect x="380" y="62" width="5" height="9"/><rect x="416" y="62" width="5" height="9"/><rect x="452" y="62" width="5" height="9"/><rect x="488" y="62" width="5" height="9"/></g>'
  ),

  /* 6. 姜岛秘境 · 火山熔岩峰、热带椰林与碧海金滩 */
  island: PX_SCENE(
    '<rect class="px-sky1" x="0" y="0" width="512" height="16"/>' +
    '<rect class="px-sky2" x="0" y="16" width="512" height="16"/>' +
    '<rect class="px-sky3" x="0" y="32" width="512" height="12"/>' +
    '<g class="px-sun"><rect x="236" y="6" width="12" height="12" fill="#ffe57f"/><rect x="238" y="4" width="8" height="16" fill="#fff6cc"/></g>' +
    '<g class="px-moon" fill="#fff3b0"><rect x="238" y="4" width="6" height="2"/><rect x="236" y="6" width="4" height="2"/><rect x="234" y="8" width="4" height="6"/><rect x="236" y="14" width="4" height="2"/><rect x="238" y="16" width="6" height="2"/></g>' +
    '<g class="px-stars" fill="#fff3b0"><rect x="48" y="8" width="2" height="2"/><rect x="138" y="6" width="2" height="2"/><rect x="290" y="10" width="2" height="2"/><rect x="466" y="8" width="2" height="2"/></g>' +
    '<g class="px-cloud"><rect x="66" y="10" width="26" height="5"/><rect x="72" y="6" width="14" height="4"/><rect x="176" y="8" width="24" height="5"/><rect x="182" y="4" width="12" height="4"/></g>' +
    /* 姜岛雄伟火山峰与熔岩口 + 火山烟柱 */
    '<path fill="#4a3e54" d="M294 44V36h12v-8h12v-8h12v-8h28v8h12v8h12v8h12v8z"/>' +
    '<rect x="330" y="12" width="28" height="3" fill="#ff6b2b"/><rect x="334" y="10" width="20" height="2" fill="#ffbf47"/>' +
    '<rect class="px-cloud" x="340" y="5" width="8" height="4"/><rect class="px-cloud" x="348" y="1" width="10" height="4"/>' +
    /* 两棵热带像素椰树 */
    '<g fill="#7a4c28"><rect x="418" y="28" width="4" height="24"/><rect x="420" y="20" width="4" height="10"/><rect x="276" y="32" width="4" height="20"/></g>' +
    '<g fill="#2e8b47"><rect x="404" y="16" width="16" height="4"/><rect x="422" y="16" width="16" height="4"/><rect x="408" y="12" width="24" height="4"/><rect x="400" y="20" width="8" height="3"/><rect x="434" y="20" width="8" height="3"/><rect x="266" y="26" width="24" height="4"/><rect x="270" y="22" width="16" height="4"/></g>' +
    /* 碧蓝泻湖与金色沙滩 */
    '<rect class="px-water1" x="0" y="44" width="512" height="10"/>' +
    '<g fill="#baf7ff"><rect x="224" y="47" width="16" height="2"/><rect x="312" y="49" width="20" height="2"/><rect x="416" y="47" width="16" height="2"/></g>' +
    '<rect class="px-sand1" x="0" y="54" width="512" height="8"/>' +
    '<rect class="px-sand2" x="0" y="62" width="512" height="10"/>' +
    '<g fill="#ff758f"><rect x="242" y="60" width="4" height="4"/><rect x="356" y="64" width="4" height="3"/></g>' +
    '<g fill="#ffe9a6"><rect x="294" y="59" width="4" height="3"/><rect x="412" y="61" width="4" height="3"/></g>'
  ),

  /* 7. 鹈鹕镇广场 · 节日彩旗串、皮埃尔与星之果实餐吧、石砖广场 */
  town: PX_SCENE(
    '<rect class="px-sky1" x="0" y="0" width="512" height="18"/>' +
    '<rect class="px-sky2" x="0" y="18" width="512" height="18"/>' +
    '<rect class="px-sky3" x="0" y="36" width="512" height="14"/>' +
    '<g class="px-moon" fill="#fff3b0"><rect x="406" y="10" width="6" height="2"/><rect x="404" y="12" width="4" height="2"/><rect x="402" y="14" width="4" height="6"/><rect x="404" y="20" width="4" height="2"/><rect x="406" y="22" width="6" height="2"/></g>' +
    '<g class="px-stars" fill="#fff3b0"><rect x="34" y="14" width="2" height="2"/><rect x="134" y="12" width="2" height="2"/><rect x="244" y="14" width="2" height="2"/><rect x="348" y="12" width="2" height="2"/><rect x="428" y="14" width="2" height="2"/></g>' +
    '<g class="px-cloud"><rect x="208" y="14" width="26" height="5"/><rect x="214" y="10" width="14" height="4"/></g>' +
    /* 横跨广场上空的彩色像素节日彩旗串 */
    '<rect x="0" y="4" width="512" height="2" fill="#5e371a"/>' +
    '<g>' +
    '<rect x="12" y="6" width="8" height="6" fill="#e05252"/><rect x="14" y="12" width="4" height="2" fill="#e05252"/>' +
    '<rect x="36" y="6" width="8" height="6" fill="#f4c542"/><rect x="38" y="12" width="4" height="2" fill="#f4c542"/>' +
    '<rect x="60" y="6" width="8" height="6" fill="#5cb85c"/><rect x="62" y="12" width="4" height="2" fill="#5cb85c"/>' +
    '<rect x="84" y="6" width="8" height="6" fill="#5bc0de"/><rect x="86" y="12" width="4" height="2" fill="#5bc0de"/>' +
    '<rect x="108" y="6" width="8" height="6" fill="#e05252"/><rect x="110" y="12" width="4" height="2" fill="#e05252"/>' +
    '<rect x="132" y="6" width="8" height="6" fill="#f4c542"/><rect x="134" y="12" width="4" height="2" fill="#f4c542"/>' +
    '<rect x="156" y="6" width="8" height="6" fill="#5cb85c"/><rect x="158" y="12" width="4" height="2" fill="#5cb85c"/>' +
    '<rect x="180" y="6" width="8" height="6" fill="#5bc0de"/><rect x="182" y="12" width="4" height="2" fill="#5bc0de"/>' +
    '<rect x="204" y="6" width="8" height="6" fill="#e05252"/><rect x="206" y="12" width="4" height="2" fill="#e05252"/>' +
    '<rect x="228" y="6" width="8" height="6" fill="#f4c542"/><rect x="230" y="12" width="4" height="2" fill="#f4c542"/>' +
    '<rect x="252" y="6" width="8" height="6" fill="#5cb85c"/><rect x="254" y="12" width="4" height="2" fill="#5cb85c"/>' +
    '<rect x="276" y="6" width="8" height="6" fill="#5bc0de"/><rect x="278" y="12" width="4" height="2" fill="#5bc0de"/>' +
    '<rect x="300" y="6" width="8" height="6" fill="#e05252"/><rect x="302" y="12" width="4" height="2" fill="#e05252"/>' +
    '<rect x="324" y="6" width="8" height="6" fill="#f4c542"/><rect x="326" y="12" width="4" height="2" fill="#f4c542"/>' +
    '<rect x="348" y="6" width="8" height="6" fill="#5cb85c"/><rect x="350" y="12" width="4" height="2" fill="#5cb85c"/>' +
    '<rect x="372" y="6" width="8" height="6" fill="#5bc0de"/><rect x="374" y="12" width="4" height="2" fill="#5bc0de"/>' +
    '<rect x="396" y="6" width="8" height="6" fill="#e05252"/><rect x="398" y="12" width="4" height="2" fill="#e05252"/>' +
    '<rect x="420" y="6" width="8" height="6" fill="#f4c542"/><rect x="422" y="12" width="4" height="2" fill="#f4c542"/>' +
    '<rect x="444" y="6" width="8" height="6" fill="#5cb85c"/><rect x="446" y="12" width="4" height="2" fill="#5cb85c"/>' +
    '<rect x="468" y="6" width="8" height="6" fill="#5bc0de"/><rect x="470" y="12" width="4" height="2" fill="#5bc0de"/>' +
    '<rect x="492" y="6" width="8" height="6" fill="#e05252"/><rect x="494" y="12" width="4" height="2" fill="#e05252"/>' +
    '</g>' +
    /* 城镇绿树 + 皮埃尔杂货店与星之果实餐吧 */
    '<path class="px-hill1" d="M0 50V40h66v-4h58v6h126v-6h60v4h202v10z"/>' +
    '<rect x="282" y="28" width="52" height="22" fill="#edd09d"/><rect x="278" y="24" width="60" height="4" fill="#4f7eb5"/><rect x="284" y="20" width="48" height="4" fill="#6395cf"/>' +
    '<rect x="286" y="32" width="44" height="4" fill="#d94e45"/><rect x="292" y="32" width="7" height="4" fill="#fff4df"/><rect x="306" y="32" width="7" height="4" fill="#fff4df"/><rect x="320" y="32" width="7" height="4" fill="#fff4df"/>' +
    '<rect class="px-win" x="290" y="38" width="9" height="6"/><rect class="px-win" x="316" y="38" width="9" height="6"/>' +
    '<rect x="348" y="24" width="44" height="26" fill="#c7834c"/><rect x="344" y="20" width="52" height="4" fill="#823e2c"/><rect x="350" y="16" width="40" height="4" fill="#a34e38"/>' +
    '<rect class="px-win" x="355" y="30" width="9" height="7"/><rect class="px-win" x="376" y="30" width="9" height="7"/>' +
    /* 鹈鹕镇暖色石砖广场 */
    '<rect class="px-ground1" x="0" y="50" width="512" height="22"/>' +
    '<rect x="0" y="50" width="512" height="2" fill="#8a6c4e"/>' +
    '<g fill="rgba(90,62,36,0.18)"><rect x="12" y="55" width="16" height="5"/><rect x="42" y="55" width="16" height="5"/><rect x="72" y="55" width="16" height="5"/><rect x="102" y="55" width="16" height="5"/><rect x="132" y="55" width="16" height="5"/><rect x="162" y="55" width="16" height="5"/><rect x="192" y="55" width="16" height="5"/><rect x="222" y="55" width="16" height="5"/><rect x="252" y="55" width="16" height="5"/><rect x="282" y="55" width="16" height="5"/><rect x="312" y="55" width="16" height="5"/><rect x="342" y="55" width="16" height="5"/><rect x="372" y="55" width="16" height="5"/><rect x="402" y="55" width="16" height="5"/><rect x="432" y="55" width="16" height="5"/><rect x="462" y="55" width="16" height="5"/><rect x="26" y="64" width="16" height="5"/><rect x="56" y="64" width="16" height="5"/><rect x="86" y="64" width="16" height="5"/><rect x="116" y="64" width="16" height="5"/><rect x="146" y="64" width="16" height="5"/><rect x="176" y="64" width="16" height="5"/><rect x="206" y="64" width="16" height="5"/><rect x="236" y="64" width="16" height="5"/><rect x="266" y="64" width="16" height="5"/><rect x="296" y="64" width="16" height="5"/><rect x="326" y="64" width="16" height="5"/><rect x="356" y="64" width="16" height="5"/><rect x="386" y="64" width="16" height="5"/><rect x="416" y="64" width="16" height="5"/><rect x="446" y="64" width="16" height="5"/><rect x="476" y="64" width="16" height="5"/></g>'
  ),

  /* 8. 社区中心 & 魔法星厅 · 星光拱窗、彩色书架与祝尼魔光尘 */
  magic: PX_SCENE(
    '<rect class="px-wall1" x="0" y="0" width="512" height="54"/>' +
    '<rect class="px-beam" x="0" y="0" width="512" height="6"/>' +
    '<rect class="px-beam" x="18" y="6" width="8" height="48"/><rect class="px-beam" x="238" y="6" width="8" height="48"/><rect class="px-beam" x="486" y="6" width="8" height="48"/>' +
    /* 中央哥特星光大拱窗 */
    '<rect x="274" y="10" width="52" height="40" fill="#5e3a20"/>' +
    '<rect x="282" y="6" width="36" height="6" fill="#5e3a20"/>' +
    '<rect x="278" y="12" width="44" height="34" fill="#1e2754"/>' +
    '<rect x="286" y="8" width="28" height="4" fill="#1e2754"/>' +
    '<g fill="#ffe26a"><rect x="298" y="16" width="4" height="4"/><rect x="296" y="18" width="8" height="2"/><rect x="299" y="14" width="2" height="8"/></g>' +
    '<g fill="#9fe870"><rect x="284" y="26" width="3" height="3"/><rect x="312" y="30" width="3" height="3"/><rect x="290" y="36" width="2" height="2"/></g>' +
    '<rect x="299" y="12" width="2" height="34" fill="#5e3a20"/><rect x="278" y="28" width="44" height="2" fill="#5e3a20"/>' +
    /* 彩色藏书架与社区中心金色星徽 */
    '<rect x="344" y="14" width="42" height="40" fill="#6b3b1e"/><rect x="348" y="18" width="34" height="8" fill="#422210"/><rect x="348" y="30" width="34" height="8" fill="#422210"/><rect x="348" y="42" width="34" height="8" fill="#422210"/>' +
    '<rect x="350" y="20" width="5" height="6" fill="#d94e45"/><rect x="356" y="19" width="5" height="7" fill="#5da642"/><rect x="362" y="20" width="5" height="6" fill="#4f8bc9"/><rect x="369" y="20" width="6" height="6" fill="#e8b83c"/>' +
    '<rect x="351" y="32" width="6" height="6" fill="#9c68d4"/><rect x="359" y="31" width="5" height="7" fill="#e07a38"/><rect x="366" y="32" width="6" height="6" fill="#4cb5a8"/><rect x="374" y="32" width="5" height="6" fill="#e85d75"/>' +
    /* 空中漂浮像素金星与祝尼魔翡翠微光 */
    '<g fill="#ffe57f"><rect x="206" y="14" width="3" height="3"/><rect x="252" y="24" width="3" height="3"/><rect x="404" y="16" width="3" height="3"/><rect x="444" y="26" width="3" height="3"/></g>' +
    '<g fill="#8ef07a"><rect x="220" y="32" width="3" height="3"/><rect x="334" y="22" width="3" height="3"/><rect x="424" y="34" width="3" height="3"/></g>' +
    /* 橡木地砖 */
    '<rect class="px-ground1" x="0" y="54" width="512" height="18"/>' +
    '<rect x="0" y="54" width="512" height="2" fill="#4d2c16"/><rect x="0" y="62" width="512" height="2" fill="#704425"/>'
  ),
};

const SCENE_MODULE_META = {
  crops:        { biome: "farm",     place: "阳光农场 · 农田",   props: ["parsnip", "strawberry", "starfruit"] },
  seeds:        { biome: "farm",     place: "阳光农场 · 种子屋", props: ["melon-seeds", "starfruit-seeds", "sunflower-seeds"] },
  fruittrees:   { biome: "farm",     place: "阳光农场 · 果园",   props: ["apple", "pineapple", "apple-sapling"] },
  trees:        { biome: "farm",     place: "煤矿森林 · 林地",   props: ["oak-tree", "apple-sapling", "sunflower"] },
  farmmaps:     { biome: "farm",     place: "山谷全景 · 农场图", props: ["greenhouse", "junimo-hut", "parsnip"] },
  animals:      { biome: "ranch",    place: "玛妮牧场 · 牧草坡", props: ["white-chicken", "cow", "pig"] },
  products:     { biome: "ranch",    place: "玛妮牧场 · 乳品坊", props: ["cheese", "truffle", "goat-cheese"] },
  buildings:    { biome: "ranch",    place: "罗宾木匠 · 建筑铺", props: ["barn", "coop", "greenhouse"] },
  artisan:      { biome: "workshop", place: "工匠酒窖 · 酿造室", props: ["keg", "preserves-jar", "wine"] },
  crafting:     { biome: "workshop", place: "木工工坊 · 制作台", props: ["furnace", "chest", "cheese-press"] },
  cooking:      { biome: "workshop", place: "农舍厨房 · 暖炉灶", props: ["cheese-cauliflower", "cheese", "wine"] },
  tools:        { biome: "workshop", place: "克林特铁匠铺",     props: ["axe", "pickaxe", "furnace"] },
  fishing:      { biome: "water",    place: "碧波码头 · 威利鱼店", props: ["legend", "pufferfish", "carp"] },
  collect:      { biome: "water",    place: "山谷溪畔 · 采集林", props: ["daffodil", "wild-horseradish", "truffle"] },
  mining:       { biome: "cave",     place: "幽暗矿井 · 晶石层", props: ["prismatic", "diamond", "amethyst"] },
  combat:       { biome: "cave",     place: "冒险家公会 · 地牢", props: ["slime", "galaxy-sword", "ruby"] },
  weapons:      { biome: "cave",     place: "火山锻造 · 兵器架", props: ["galaxy-sword", "ruby", "diamond"] },
  rings:        { biome: "cave",     place: "晶石洞窟 · 锻戒台", props: ["iridium-band", "ruby-ring", "emerald-ring"] },
  trinkets:     { biome: "cave",     place: "火山地牢 · 附魔坛", props: ["trinket-parrot-egg", "prismatic", "amethyst"] },
  walnuts:      { biome: "island",   place: "姜岛秘境 · 热带林", props: ["golden-walnut", "trinket-parrot-egg", "pineapple"] },
  locations:    { biome: "island",   place: "鹈鹕镇 & 姜岛地标", props: ["qi-s-walnut-room", "the-stardrop-saloon", "greenhouse"] },
  notes:        { biome: "island",   place: "隐秘线索 · 纸条残页", props: ["dwarf-scroll-i", "golden-walnut", "prismatic"] },
  npc:          { biome: "town",     place: "鹈鹕镇广场 · 居民", props: ["npc-abigail", "npc-robin", "npc-emily"] },
  calendar:     { biome: "town",     place: "皮埃尔门前 · 镇历", props: ["npc-lewis", "sunflower", "pumpkin"] },
  festivals:    { biome: "town",     place: "鹈鹕镇 · 季节庆典", props: ["sunflower", "pumpkin", "npc-pierre"] },
  events:       { biome: "town",     place: "山谷记忆 · 心事件", props: ["npc-abigail", "npc-emily", "npc-lewis"] },
  quests:       { biome: "town",     place: "镇广场 · 布告栏",   props: ["npc-lewis", "npc-pierre", "chest"] },
  bundles:      { biome: "magic",    place: "社区中心 · 祝尼魔厅", props: ["npc-junimo", "golden-walnut", "starfruit"] },
  artifacts:    { biome: "magic",    place: "冈瑟博物馆 · 展厅", props: ["dwarf-scroll-iv", "chicken-statue", "prehistoric-handaxe"] },
  skills:       { biome: "magic",    place: "成长天赋 · 技能树", props: ["axe", "pickaxe", "parsnip"] },
  mastery:      { biome: "magic",    place: "煤矿森林 · 精通山洞", props: ["perfection", "prismatic", "galaxy-sword"] },
  achievements: { biome: "magic",    place: "星之果实 · 荣誉殿堂", props: ["perfection", "mystery-of-the-stardrops", "golden-walnut"] },
  books:        { biome: "magic",    place: "法师塔 & 书商藏书", props: ["book-price-catalogue", "dwarf-scroll-i", "npc-rasmodius"] },
};

function sceneMetaFor(moduleId) {
  return SCENE_MODULE_META[moduleId] || { biome: "farm", place: "星露谷山谷", props: ["parsnip", "strawberry", "starfruit"] };
}
function sceneBannerHtml(m) {
  const meta = sceneMetaFor(m.id);
  const svg = SCENE_BIOME_SVGS[meta.biome] || SCENE_BIOME_SVGS.farm;
  const propsHtml = (meta.props || []).map((p, idx) =>
    `<img class="scene-prop scene-prop-${idx + 1}" src="img/${p}.png" alt="" decoding="async" onerror="this.remove()">`
  ).join("");
  return `<div class="scene-backdrop biome-${meta.biome}" aria-hidden="true">${svg}<div class="scene-props">${propsHtml}</div></div>` +
    `<div class="scene-plaque-tag"><span class="scene-dot"></span><span>${meta.place}</span></div>`;
}
