/* ============================================================
 * 星露谷物语 · 攻略站交互逻辑
 * ============================================================ */
"use strict";

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

function esc(str) {
  return String(str ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[c]));
}

/* ---------- 季节工具 ---------- */
const SEASON_CLASS = { 春: "spring", 夏: "summer", 秋: "fall", 冬: "winter" };
function seasonClass(s) { return SEASON_CLASS[s] || "all"; }
function seasonBadges(seasons) {
  const set = new Set(seasons);
  if (SEASONS.every((s) => set.has(s))) return '<span class="badge all">全年</span>';
  return seasons.map((s) => `<span class="badge ${seasonClass(s)}">${s}</span>`).join(" ");
}
function seasonLabel(seasons) {
  return SEASONS.every((s) => seasons.includes(s)) ? "全年" : seasons.join(" / ");
}
function stars(n) {
  if (n <= 0) return "蟹笼";
  const s = Math.min(5, Math.max(1, Math.ceil(n / 20)));
  return '<span class="stars">' + "★".repeat(s) + "☆".repeat(5 - s) + "</span>";
}

/* 部分怪物（如金史莱姆）的属性随它所替换的本体而变，数据中以 0 表示 */
function monsterStat(v) {
  return v > 0 ? String(v) : "随本体";
}

/* ============================================================
 * 农作物经济模型
 * ------------------------------------------------------------
 * 每日净收益 =（28 天季节内总收获额 − 种子价）÷ 末次收获日
 *   单次收获：收获 1 次，末次收获日 = 成熟天数
 *   多次收获：1 + ⌊(28 − 成熟天数) ÷ 再收间隔⌋ 次
 * 该口径与玩家常用的「金/天」一致，用于横向比较作物效率。
 * ============================================================ */
const SEASON_DAYS = 28;

/* 成熟天数容错解析：数据中 growth 可能是数字，也可能是 "6-8" 这样的区间
 * （如水稻近水可提前 2 天成熟）。取区间上限，作为偏保守的收益估算。 */
function cropGrowthDays(c) {
  if (typeof c.growth === "number" && Number.isFinite(c.growth)) return c.growth;
  const nums = String(c.growth == null ? "" : c.growth).match(/\d+/g);
  return nums ? Math.max.apply(null, nums.map(Number)) : 0;
}
function cropGrowthText(c) {
  return typeof c.growth === "number" ? c.growth + " 天" : String(c.growth) + " 天";
}
function cropHarvests(c) {
  const g = cropGrowthDays(c);
  if (c.regrow > 0) {
    const extra = Math.floor((SEASON_DAYS - g) / c.regrow);
    return 1 + (extra > 0 ? extra : 0);
  }
  return 1;
}
function cropLastDay(c, growthOverride) {
  const g = growthOverride != null ? growthOverride : cropGrowthDays(c);
  const h = cropHarvestsWithGrowth(c, g);
  return g + (h - 1) * (c.regrow > 0 ? c.regrow : 0);
}
function cropHarvestsWithGrowth(c, g) {
  if (c.regrow > 0) {
    const extra = Math.floor((SEASON_DAYS - g) / c.regrow);
    return 1 + (extra > 0 ? extra : 0);
  }
  return 1;
}
function cropProfit(c) {
  const last = cropLastDay(c);
  if (!(last > 0)) return 0;
  return (cropHarvests(c) * c.sell - c.seed) / last;
}

/* 增强农作物收益计算器（职业 / 生长肥料 / 加工方式）
 * 默认不传参数时与 cropProfit(c) 口径完全一致，保证既有基准值不变。 */
const CROP_FERT_RATE = { none: 0, speed: 0.10, deluxe: 0.25, hyper: 0.33 };
const CROP_FRUIT_IDS = new Set([
  "strawberry", "blueberry", "melon", "hotpepper", "cranberry", "rhubarb",
  "starfruit", "grape-crop", "powder-melon", "mango", "pineapple", "qi-fruit", "ancient-fruit",
]);
const CROP_NO_PROC_IDS = new Set([
  "sweet-gem-berry", "tulip", "blue-jazz", "poppy", "summer-spangle", "fairy-rose", "sunflower",
]);
function cropUnitSell(c, prof, proc) {
  if (proc === "raw" || CROP_NO_PROC_IDS.has(c.id)) {
    const mult = prof === "tiller" ? 1.1 : 1;
    return { sell: Math.floor(c.sell * mult), processed: false };
  }
  let base = c.sell;
  if (proc === "keg") {
    if (c.id === "hops") base = 300;
    else if (c.id === "wheat") base = 200;
    else if (c.id === "tea-leaves") base = 100;
    else if (c.id === "coffee-bean") base = 30;
    else if (CROP_FRUIT_IDS.has(c.id)) base = Math.floor(c.sell * 3);
    else base = Math.floor(c.sell * 2.25);
  } else if (proc === "jar") {
    base = c.sell * 2 + 50;
  }
  const mult = prof === "artisan" ? 1.4 : 1;
  return { sell: Math.floor(base * mult), processed: true };
}
/* ============================================================
 * 全局技能职业配置（持久化至 localStorage，全站 6 大模块联动算价）
 * + 4 档品质价格速查（普通 / 银 1.25× / 金 1.5× / 铱 2×）
 * ============================================================ */
const PROFS_KEY = "xlg.professions.v1";
const THEME_KEY = "xlg.theme.v1";
const PRODUCT_NO_RANCHER_IDS = new Set(["slime", "slime-ball", "roe"]);
const CASK_ARTISAN_IDS = new Set(["wine", "cheese", "goat-cheese", "beer", "pale-ale", "mead"]);

function readProfs() {
  try {
    const raw = localStorage.getItem(PROFS_KEY);
    const o = raw ? JSON.parse(raw) : null;
    if (!o || typeof o !== "object") return {};
    return {
      tiller: !!o.tiller,
      rancher: !!o.rancher,
      artisan: !!o.artisan,
      fishProf: (o.fishProf === "fisher" || o.fishProf === "angler") ? o.fishProf : "none",
      blacksmith: !!o.blacksmith,
      gemologist: !!o.gemologist,
      tapper: !!o.tapper,
    };
  } catch (err) { return {}; }
}
function saveProfsFromState() {
  const obj = {
    tiller: state.cropProf === "tiller",
    rancher: !!state.profRancher,
    artisan: !!state.artisanProf || state.cropProf === "artisan",
    fishProf: state.artisanFishProf || "none",
    blacksmith: !!state.profBlacksmith,
    gemologist: !!state.profGemologist,
    tapper: !!state.artisanTapper,
  };
  try { localStorage.setItem(PROFS_KEY, JSON.stringify(obj)); } catch (err) { /* 忽略 */ }
}
function restoreProfs() {
  const p = readProfs();
  if (p.artisan) state.cropProf = "artisan";
  else if (p.tiller) state.cropProf = "tiller";
  state.artisanProf = !!p.artisan;
  state.artisanTapper = !!p.tapper;
  state.artisanFishProf = p.fishProf || "none";
  state.profRancher = !!p.rancher;
  state.profBlacksmith = !!p.blacksmith;
  state.profGemologist = !!p.gemologist;
}
function fishSellCalc(f, fishProf) {
  const fp = fishProf !== undefined ? fishProf : (state.artisanFishProf || "none");
  if (fp === "angler") return { sell: Math.floor(f.sell * 1.5), mult: 1.5, badge: "垂钓者 +50%" };
  if (fp === "fisher") return { sell: Math.floor(f.sell * 1.25), mult: 1.25, badge: "渔夫 +25%" };
  return { sell: f.sell, mult: 1, badge: "" };
}
function mineralSellCalc(m, opts) {
  const o = opts || { blacksmith: state.profBlacksmith, gemologist: state.profGemologist };
  if (m.sell > 0 && m.type === "矿锭" && o.blacksmith) {
    return { sell: Math.floor(m.sell * 1.5), mult: 1.5, badge: "铁匠 +50%" };
  }
  if (m.sell > 0 && (m.type === "宝石" || m.type === "矿物") && o.gemologist) {
    return { sell: Math.floor(m.sell * 1.3), mult: 1.3, badge: "宝石学家 +30%" };
  }
  return { sell: m.sell, mult: 1, badge: "" };
}
function productSellCalc(p, rancher) {
  const r = rancher !== undefined ? rancher : !!state.profRancher;
  if (p.sell != null && r && !PRODUCT_NO_RANCHER_IDS.has(p.id)) {
    return { sell: Math.floor(p.sell * 1.2), mult: 1.2, badge: "畜牧人 +20%" };
  }
  return { sell: p.sell, mult: 1, badge: "" };
}
function qualityPrices(baseSell, mult) {
  const m = mult || 1;
  return {
    normal: Math.floor(baseSell * m),
    silver: Math.floor(Math.floor(baseSell * 1.25) * m),
    gold: Math.floor(Math.floor(baseSell * 1.5) * m),
    iridium: Math.floor(Math.floor(baseSell * 2) * m),
  };
}
function qualityPriceSection(baseSell, mult, title) {
  if (!(baseSell > 0)) return "";
  const q = qualityPrices(baseSell, mult);
  return detailSection(title || "品质售价对照", `
    <div class="quality-grid">
      <div class="q-cell"><span class="q-tag q-normal">普通</span><b>${q.normal} 金</b></div>
      <div class="q-cell"><span class="q-tag q-silver">银星</span><b>${q.silver} 金</b></div>
      <div class="q-cell"><span class="q-tag q-gold">金星</span><b>${q.gold} 金</b></div>
      <div class="q-cell"><span class="q-tag q-iridium">铱星</span><b>${q.iridium} 金</b></div>
    </div>`);
}
function applyTheme(mode) {
  const m = mode === "dark" ? "dark" : "light";
  state.theme = m;
  if (typeof document !== "undefined" && document.documentElement && document.documentElement.dataset) {
    document.documentElement.dataset.theme = m;
  }
}
function restoreTheme() {
  const saved = readSetting(THEME_KEY);
  applyTheme(saved === "dark" ? "dark" : "light");
}
const renderedModules = new Set();
function ensureModuleRendered(id) {
  const sec = SECTION[id];
  if (!sec || renderedModules.has(id)) return;
  renderedModules.add(id);
  sec.render();
}
function rerenderIfRendered(id) {
  const sec = SECTION[id];
  if (!sec) return;
  if (renderedModules.has(id)) sec.render();
  else updateModuleCount(sec);
}
function rerenderPricedModules() {
  ["crops", "artisan", "fishing", "mining", "products"].forEach(rerenderIfRendered);
}

function cropCalc(c, opts) {
  const o = opts || {};
  const prof = o.prof || "none";
  const fert = o.fert || "none";
  const proc = o.proc || "raw";
  const baseG = cropGrowthDays(c);
  const rate = CROP_FERT_RATE[fert] || 0;
  const g = rate > 0 ? Math.max(1, Math.floor(baseG * (1 - rate))) : baseG;
  const harvests = cropHarvestsWithGrowth(c, g);
  const lastDay = cropLastDay(c, g);
  const u = cropUnitSell(c, prof, proc);
  const profit = lastDay > 0 ? (harvests * u.sell - c.seed) / lastDay : 0;
  return { growth: g, harvests: harvests, lastDay: lastDay, unitSell: u.sell, processed: u.processed, profit: profit };
}
function fmt1(n) {
  return (Math.round(n * 10) / 10).toFixed(1);
}

/* ---------- 通用渲染助手 ---------- */
function chipBar(values, active, onClick) {
  const wrap = document.createElement("div");
  wrap.className = "filter-row";
  values.forEach((v) => {
    const b = document.createElement("button");
    b.className = "filter-chip" + (v.value === active ? " is-active" : "");
    b.textContent = v.label;
    b.addEventListener("click", () => onClick(v.value));
    wrap.appendChild(b);
  });
  return wrap;
}
function emptyState(text) {
  /* 空状态的大装饰图标也换成贴图（原来是 emoji）——尺寸用独立的 .icon-lg-48 类定成 48px，
   * 正好是素材的 1:1，不做任何重采样（R23）。 */
  return `<div class="empty-state"><p>${esc(text)}</p></div>`;
}

/* 安全更新计数（元素缺失时静默跳过，避免拖垮整个页面） */
function setCount(id, val) {
  const el = $("#" + id);
  if (el) el.textContent = val;
}

/* 模块标题里的「当前显示 N 条」——未筛选时留空，避免与总数重复 */
function setShown(moduleId, shown, total) {
  const el = $("#shown-" + moduleId);
  if (!el) return;
  el.textContent = shown === total ? "" : ` · 当前显示 ${shown} 条`;
}

/* 计数一律由 renderSection() 统一更新，渲染函数不再各自 setCount，
 * 从根本上消除「新增模块忘写计数」这一类漏配（R1 的机制化版本）。 */
/* 计数：默认写数据条数；注册表声明了 countText 时改用自定义文案
 * （收集包模块显示「已完成 12 / 31 包已齐」，条数对它没有意义） */
function updateModuleCount(section) {
  const total = section.data ? section.data.length : 0;
  const text = typeof section.countText === "function" ? section.countText(total) : total;
  setCount(section.id + "Count", text);
  return total;
}

function controlRow() {
  const row = document.createElement("div");
  row.className = "control-row";
  for (let i = 0; i < arguments.length; i++) {
    if (arguments[i]) row.appendChild(arguments[i]);
  }
  return row;
}
function hintNode(text) {
  if (!text) return null;
  const s = document.createElement("span");
  s.className = "toolbar-hint";
  s.textContent = text;
  return s;
}
/* 重渲染会让下拉框失焦，键盘用户每次切换排序都要重新 Tab。
 * 用 pendingFocus 标记本次重建需要归还焦点的控件。 */
let pendingFocus = null;
function sortSelect(options, active, onChange, focusKey) {
  const sel = document.createElement("select");
  sel.className = "sort-select";
  options.forEach((o) => {
    const opt = document.createElement("option");
    opt.value = o.value;
    opt.textContent = o.label;
    sel.appendChild(opt);
  });
  sel.value = active;
  sel.addEventListener("change", () => onChange(sel.value));
  if (focusKey && pendingFocus === focusKey) {
    pendingFocus = null;
    if (typeof sel.focus === "function") sel.focus();
  }
  return sel;
}

/* 物品图标：真实贴图 + 备用 SVG。
 * **兜底默认收起，只在贴图真的加载失败时才展开**（onerror 给容器加 .icon-failed）。
 * 为什么不能像早先那样「兜底常驻在下层」：官方贴图是带 alpha 通道的，object-fit:contain
 * 还会给长条物体留白，于是**兜底的每一个像素都会从贴图的透明区透出来**——实测格子内平均
 * 48.5% 的面积在露兜底图，一半贴图超过 50%（见 PROBLEMS #80）。
 * 也不能反过来「加载成功再隐藏兜底」：那条路径依赖 onload，缓存命中时可能不触发，
 * 兜底就会一直盖住贴图（本项目曾因此全站只显示兜底图标）。
 * 用 onerror 驱动最稳：它只在失败时触发，不受缓存影响。 */
/* extraClass：少数模块的图源不是 48×48 像素精灵（如建筑的截图），需要更大的图标位。
 * 见 css 里 .item-icon.icon-lg 的注释。 */
function itemIconHtml(id, name, svgFallback, extraClass) {
  return `
      <span class="item-icon has-img${extraClass ? " " + extraClass : ""}">
        <img class="icon-img" src="img/${esc(id)}.png" alt="${esc(name)}" loading="lazy" decoding="async"
             onerror="this.parentNode.classList.add('icon-failed'); this.remove()">
        <span class="icon-fallback">${svgFallback}</span>
      </span>`;
}

/* 行内标签：用**文字**，不用图标。
 *
 * 演进过程记在这里，免得将来又绕回去：
 *   ① 最初是 emoji（🎂 📍 💰…）—— 随系统字体变样，且与卡片上的像素画贴图是两种视觉语言；
 *   ② 换成游戏贴图（两步，共 23 种）—— 视觉统一了，但**图标本身不说明它是什么**：
 *      「生日 / 地点 / 时间」光看一个小图认不出来，尤其 `map-tab` 和 `weather-icon` 很容易混；
 *   ③ 现在改成文字标签 —— 一眼就懂，且不受平台字体、16px 尺寸网格、加载失败兜底这些问题影响。
 *
 * 标签统一用**全角冒号**（与正文的中文标点一致），由本函数补，调用处只写标签本身。
 * 贴图那版的素材与 .label-icon 的 CSS **暂时保留**（方案 A：留退路，合计 3.7 KB），
 * 确定不再回头了再连同 scripts/make-label-icons.py 一起清掉。 */
function label(text) {
  return `<span class="meta-label">${esc(text)}：</span>`;
}

/* NPC 头像：真实立绘 + emoji 兜底（同样由 onerror 决定是否露出兜底） */
function npcIconHtml(id, name, emoji) {
  return `
    <span class="item-icon npc-icon has-img">
      <img class="icon-img" src="img/npc-${esc(id)}.png" alt="${esc(name)}" loading="lazy" decoding="async"
           onerror="this.parentNode.classList.add('icon-failed'); this.remove()">
      <span class="icon-fallback npc-fallback">${emoji}</span>
    </span>`;
}

/* 模块图标：真实游戏贴图 + emoji 兜底（同上；导航栏图标只有 24px，透出更明显） */
function moduleIconHtml(m) {
  return `<span class="mod-icon has-img">` +
    `<img src="img/${esc(m.sprite)}.png" alt="" decoding="async" ` +
    `onerror="this.parentNode.classList.add('icon-failed'); this.remove()">` +
    `<span class="mod-icon-fallback">${m.icon}</span>` +
    `</span>`;
}

const NO_SPRITE_IDS = new Set(["gold-slime", "dusty"]);
function chipMiniIconHtml(moduleId, id) {
  const sec = SECTION[moduleId];
  if (!sec || !Object.prototype.hasOwnProperty.call(sec, "spriteFor")) return "";
  if (!id || NO_SPRITE_IDS.has(id)) return "";
  return `<img class="chip-mini-icon" src="img/${esc(sec.spriteFor + id)}.png" alt="" loading="lazy" decoding="async" onerror="this.remove()">`;
}

/* 视图密度（卡片视图 / 游戏内收藏图鉴墙） */
const VIEW_MODE_KEY = "xlg.viewMode.v1";
const VIEW_MODE_MODS = ["crops", "collect", "fishing", "mining", "cooking", "crafting", "artifacts"];
function restoreViewMode() {
  const v = readSetting(VIEW_MODE_KEY);
  state.viewMode = v === "grid" ? "grid" : "cards";
}
function viewModeToggleBar(onRender) {
  return chipBar(
    [{ value: "cards", label: "卡片视图" }, { value: "grid", label: "图鉴墙" }],
    state.viewMode || "cards",
    (v) => {
      state.viewMode = v === "grid" ? "grid" : "cards";
      writeSetting(VIEW_MODE_KEY, state.viewMode);
      VIEW_MODE_MODS.forEach(rerenderIfRendered);
      if (typeof onRender === "function" && !VIEW_MODE_MODS.some((id) => renderedModules.has(id))) onRender();
    }
  );
}
function renderCollectionWall(list, opts) {
  const wall = document.createElement("div");
  wall.className = "collection-wall";
  const isDoneFn = opts && typeof opts.isDoneFn === "function" ? opts.isDoneFn : null;
  const fallbackFn = opts && typeof opts.fallbackFn === "function" ? opts.fallbackFn : () => GENERIC_ICON;
  const subFn = opts && typeof opts.subFn === "function" ? opts.subFn : null;
  const emptyText = (opts && opts.emptyText) || "暂无条目";
  wall.innerHTML = list.map((it) => {
    const done = isDoneFn ? !!isDoneFn(it) : null;
    const cls = done === null ? "is-neutral" : (done ? "is-done" : "is-undone");
    const sub = subFn ? subFn(it) : "";
    const tip = it.name + (sub ? " · " + sub : "") + (done === true ? "（已收集）" : (done === false ? "（未收集）" : ""));
    return `
      <div class="coll-tile clickable ${cls}" data-id="${esc(it.id)}" role="button" tabindex="0" title="${esc(tip)}">
        ${itemIconHtml(it.id, it.name, fallbackFn(it))}
        <span class="coll-name">${esc(it.name)}</span>
      </div>`;
  }).join("") || emptyState(emptyText);
  return wall;
}

/* ============================================================
 * 各模块渲染
 * ============================================================ */const state = {
  crops: "全部", cropSort: "default", cropProf: "none", cropFert: "none", cropProc: "raw",
  collect: "全部",
  fishingLoc: "全部", fishingSeason: "全部", fishingTodo: false, fishingPondOnly: false, fishingPondCracker: false,
  mining: "全部", miningQ: "", combat: "全部",
  npc: "全部",
  quests: "全部", questsQ: "", events: "全部", eventsQ: "",
  bundles: "全部", bundleMode: "standard",
  artifactsTodo: false,
  cooking: "全部", cookSort: "default", cookingTodo: false, cookingQ: "",
  crafting: "全部", craftSort: "default", craftingTodo: false, craftingQ: "",
  achievementsTodo: false, achTab: "all",
  shippingCat: "全部", shippingTodo: false,
  artisan: "全部", artisanProf: false, artisanTapper: false, artisanFishProf: "none",
  profRancher: false, profBlacksmith: false, profGemologist: false,
  theme: "light",
  viewMode: "cards",
  layoutGhMode: "iridium6",
  seasonFx: true,
  compare: [],
  seeds: "全部", seedSort: "default",
  fruittrees: "全部", treeSort: "default",
  trees: "全部",
  animals: "全部",
  products: "全部",
  tools: "全部",
  buildings: "全部",
  weapons: "全部",
  dashSeason: "春", dashWeather: "全部",
  calSeason: "春", calRoutine: true,
  booksTodo: false,
  walnuts: "全部", walnutsTodo: false,
  masteryTodo: false,
  trinkets: "全部",
  notes: "全部", notesTodo: false,
  locationsShopMode: false,
  farmMapsMode: "maps",
  giftNpcs: [],
  batchCropId: "parsnip", batchTiles: 96, batchSprinkler: "iridium",
};

/* 卡片统一带上可点击语义（详情弹窗由 #page 上的事件委托处理） */
function cardAttrs(id, extraClass) {
  return `class="card clickable${extraClass ? " " + extraClass : ""}" data-id="${esc(id)}" role="button" tabindex="0"`;
}

/* ---- 农作物 ---- */
/* 季节筛选入口。必须覆盖 data.js 中出现过的全部季节，
 * 否则该季节的作物将永远无法通过筛选触达（冬季曾因此漏掉霜瓜）。 */
const CROP_SEASON_FILTERS = ["全部", "春", "夏", "秋", "冬"];
const CROP_SORTS = [
  { value: "default", label: "默认顺序" },
  { value: "profit", label: "每日收益 ↓" },
  { value: "growth", label: "成熟天数 ↑" },
  { value: "sell", label: "售价 ↓" },
  { value: "seed", label: "种子价 ↑" },
];
const CROP_PROFS = [
  { value: "none", label: "职业：无加成" },
  { value: "tiller", label: "农耕人（作物 +10%）" },
  { value: "artisan", label: "工匠（加工品 +40%）" },
];
const CROP_FERTS = [
  { value: "none", label: "肥料：无" },
  { value: "speed", label: "生长激素（-10%）" },
  { value: "deluxe", label: "高级生长激素（-25%）" },
  { value: "hyper", label: "顶级生长激素（-33%）" },
];
const CROP_PROCS = [
  { value: "raw", label: "出售：直接卖" },
  { value: "keg", label: "加工：小桶酿造" },
  { value: "jar", label: "加工：罐头瓶腌制" },
];
function currentCropOpts() {
  return { prof: state.cropProf, fert: state.cropFert, proc: state.cropProc };
}
function sortCrops(list, mode, opts) {
  const arr = list.slice();
  const o = opts || currentCropOpts();
  const by = {
    profit: (a, b) => cropCalc(b, o).profit - cropCalc(a, o).profit,
    growth: (a, b) => cropCalc(a, o).growth - cropCalc(b, o).growth,
    sell: (a, b) => cropCalc(b, o).unitSell - cropCalc(a, o).unitSell,
    seed: (a, b) => a.seed - b.seed,
  }[mode];
  return by ? arr.sort(by) : arr;
}

function renderCrops() {
  const body = $("#body-crops");
  body.innerHTML = "";
  const opts = currentCropOpts();
  const isCustom = opts.prof !== "none" || opts.fert !== "none" || opts.proc !== "raw";
  const list = sortCrops(
    CROPS.filter((c) => state.crops === "全部" || c.season.includes(state.crops)),
    state.cropSort,
    opts
  );
  const total = updateModuleCount(SECTION.crops);
  setShown("crops", list.length, total);

  const toolbar = document.createElement("div");
  toolbar.className = "toolbar";
  toolbar.appendChild(chipBar(
    CROP_SEASON_FILTERS.map((s) => ({ value: s, label: s === "全部" ? "全部" : s + "季" })),
    state.crops,
    (v) => { state.crops = v; renderCrops(); }
  ));
  toolbar.appendChild(controlRow(
    sortSelect(CROP_SORTS, state.cropSort, (v) => {
      state.cropSort = v;
      pendingFocus = "cropSort";
      renderCrops();
    }, "cropSort"),
    sortSelect(CROP_PROFS, state.cropProf, (v) => {
      state.cropProf = v;
      if (v === "artisan") state.artisanProf = true;
      else if (v === "tiller") state.artisanProf = false;
      saveProfsFromState();
      pendingFocus = "cropProf";
      rerenderPricedModules();
    }, "cropProf"),
    sortSelect(CROP_FERTS, state.cropFert, (v) => {
      state.cropFert = v;
      pendingFocus = "cropFert";
      renderCrops();
    }, "cropFert"),
    sortSelect(CROP_PROCS, state.cropProc, (v) => {
      state.cropProc = v;
      pendingFocus = "cropProc";
      renderCrops();
    }, "cropProc"),
    hintNode(isCustom ? "已按所选职业/肥料/加工口径重算每日净收益（不含肥料成本）" : (state.cropSort === "profit" ? "按 28 天季节的每日净收益排序" : ""))
  ));
  const cmpBtn = document.createElement("button");
  cmpBtn.type = "button";
  cmpBtn.className = "progress-btn";
  cmpBtn.textContent = "温室 / 畜牧收益对比";
  cmpBtn.addEventListener("click", () => openProfitCompareModal("greenhouse"));
  const batchBtn = document.createElement("button");
  batchBtn.type = "button";
  batchBtn.className = "progress-btn";
  batchBtn.textContent = "批量采购计算器";
  batchBtn.addEventListener("click", () => openProfitCompareModal("batch"));
  toolbar.appendChild(controlRow(cmpBtn, batchBtn));
  toolbar.appendChild(viewModeToggleBar(renderCrops));
  body.appendChild(toolbar);

  if (state.viewMode === "grid") {
    body.appendChild(renderCollectionWall(list, {
      fallbackFn: (c) => CROP_ICONS[c.id] || GENERIC_ICON,
      subFn: (c) => `${seasonLabel(c.season)} · ${fmt1(cropCalc(c, opts).profit)} 金/天`,
      emptyText: "该季节暂无作物数据",
    }));
    return;
  }

  const grid = document.createElement("div");
  grid.className = "grid";

  grid.innerHTML = list.map((c) => {
    const calc = cropCalc(c, opts);
    const harvests = calc.harvests;
    const profit = calc.profit;
    const growDisp = opts.fert !== "none" ? `${calc.growth} 天` : cropGrowthText(c);
    const growText = c.regrow > 0
      ? `成熟 ${growDisp} · 每 ${c.regrow} 天再收`
      : `成熟 ${growDisp}`;
    const sellLabel = calc.processed
      ? (opts.proc === "keg" ? "小桶" : "罐头")
      : "售价";
    return `
      <div ${cardAttrs(c.id)}>
        ${itemIconHtml(c.id, c.name, CROP_ICONS[c.id] || GENERIC_ICON)}
        <h3>${esc(c.name)}</h3>
        <div>${seasonBadges(c.season)}</div>
        <div class="meta">${growText}</div>
        <div class="meta">种子 <span class="gold-text">${c.seed}</span> · ${sellLabel} <span class="gold-text">${calc.unitSell}</span></div>
        <div class="foot">
          <div class="profit-row">
            <span class="profit-num${profit < 0 ? " is-negative" : ""}">${fmt1(profit)}</span>
            <span class="profit-unit">金 / 天</span>
            <span class="profit-tag">${harvests > 1 ? `28 天 ×${harvests} 收` : "单次收获"}</span>
          </div>
          <div class="muted">${profit < 0 ? "种子价高于售价，靠收获物回本：" : ""}${esc(c.note)}</div>
        </div>
      </div>`;
  }).join("") || emptyState("该季节暂无作物数据");
  body.appendChild(grid);
}

/* ---- 收集物 ---- */
function renderCollect() {
  const body = $("#body-collect");
  body.innerHTML = "";
  const list = COLLECTIBLES.filter((c) => state.collect === "全部" || c.season.includes(state.collect));
  const total = updateModuleCount(SECTION.collect);
  setShown("collect", list.length, total);

  const toolbar = document.createElement("div");
  toolbar.className = "toolbar";
  toolbar.appendChild(chipBar(
    [{ value: "全部", label: "全部" }, ...SEASONS.map((s) => ({ value: s, label: s + "季" }))],
    state.collect,
    (v) => { state.collect = v; renderCollect(); }
  ));
  toolbar.appendChild(viewModeToggleBar(renderCollect));
  body.appendChild(toolbar);

  if (state.viewMode === "grid") {
    body.appendChild(renderCollectionWall(list, {
      fallbackFn: (c) => COLLECT_ICONS[c.id] || GENERIC_ICON,
      subFn: (c) => `${seasonLabel(c.season)} · 售价 ${c.sell} 金`,
      emptyText: "该季节暂无采集物数据",
    }));
    return;
  }

  const grid = document.createElement("div");
  grid.className = "grid";
  grid.innerHTML = list.map((c) => `
    <div ${cardAttrs(c.id)}>
      ${itemIconHtml(c.id, c.name, COLLECT_ICONS[c.id] || GENERIC_ICON)}
      <h3>${esc(c.name)}</h3>
      <div>${seasonBadges(c.season)}</div>
      <div class="meta">${label("地点")}${esc(c.location)}</div>
      <div class="foot">售价 <span class="gold-text">${c.sell}</span><br><span class="muted">${esc(c.use)}</span></div>
    </div>`).join("") || emptyState("该季节暂无采集物数据");
  body.appendChild(grid);
}

/* ---- 钓鱼 ---- */
const FISH_LOCS = ["全部", "山湖", "河流", "海洋", "蟹笼", "矿井", "沙漠", "姜岛", "其他"];
const FISH_POND_MAP = new Map(FISH_PONDS.map((p) => [p.id, p]));
function fishPondSection(fishId) {
  const p = FISH_POND_MAP.get(fishId);
  if (!p) return "";
  const art = state.artisanProf ? 1.4 : 1;
  const mult = state.fishingPondCracker ? 2 : 1;
  const agedPrice = p.aged > 0 ? Math.round(p.aged * art) : 0;
  const agedTotal = agedPrice * mult;
  const tagParts = [];
  if (state.artisanProf) tagParts.push("工匠 +40%");
  if (state.fishingPondCracker) tagParts.push("黄金饼干 ×2");
  const agedText = p.aged > 0
    ? (agedTotal + " 金" + (tagParts.length ? "（" + tagParts.join(" + ") + "，基础 " + p.aged + " 金）" : "") + (fishId === "sturgeon" ? " · 鱼子酱" : ""))
    : "不产鱼籽";
  return detailSection("鱼塘养殖与高价值副产物",
    kvGrid([
      ["最大容量", p.cap + " 条"],
      ["繁殖周期", p.breed],
      ["陈酿鱼籽售价", agedText],
      ["池水颜色", p.water],
      ["扩建任务材料", p.quests],
    ]) +
    (p.drops && p.drops.length
      ? `<div class="chip-list" style="margin-top:8px">${p.drops.map(linkChip).join("")}</div>`
      : "") +
    `<p class="muted" style="margin-top:6px">${esc(p.tip)}</p>`);
}
function npcScheduleSection(npcId) {
  const sc = NPC_SCHEDULES[npcId];
  if (!sc) return "";
  return detailSection("常见行程速查", kvGrid([
    ["晴天常驻", sc.usual],
    ["雨天常驻", sc.rain],
    ["高频固定点", sc.tip],
  ]));
}

function renderFishing() {
  const body = $("#body-fishing");
  body.innerHTML = "";
  const isPond = !!state.fishingPondOnly;
  const list = isPond
    ? FISH_PONDS.map((p) => ({ pond: p, fish: FISH.find((f) => f.id === p.id) })).filter((x) => x.fish)
    : FISH.filter((f) => {
        const okLoc = state.fishingLoc === "全部" || f.locCat === state.fishingLoc;
        const okSea = state.fishingSeason === "全部" || f.season.includes(state.fishingSeason);
        const okTodo = !state.fishingTodo || !isChecked("fishing", f.id);
        return okLoc && okSea && okTodo;
      });
  const total = updateModuleCount(SECTION.fishing);
  setShown("fishing", list.length, total);

  const toolbar = document.createElement("div");
  toolbar.className = "toolbar";
  toolbar.append(
    chipBar(
      [{ value: false, label: "全部鱼类图鉴" }, { value: true, label: `鱼塘产出速查（${FISH_PONDS.length}）` }],
      isPond,
      (v) => { state.fishingPondOnly = v; renderFishing(); }
    )
  );
  if (isPond) {
    toolbar.append(
      chipBar(
        [{ value: false, label: "普通产量" }, { value: true, label: "已喂黄金动物饼干（×2）" }],
        !!state.fishingPondCracker,
        (v) => { state.fishingPondCracker = v; renderFishing(); }
      )
    );
  } else {
    toolbar.append(
      chipBar(
        FISH_LOCS.map((l) => ({ value: l, label: l === "全部" ? "全部水域" : l })),
        state.fishingLoc,
        (v) => { state.fishingLoc = v; renderFishing(); }
      ),
      chipBar(
        [{ value: "全部", label: "全部季节" }, ...SEASONS.map((s) => ({ value: s, label: s + "季" }))],
        state.fishingSeason,
        (v) => { state.fishingSeason = v; renderFishing(); }
      ),
      todoFilterBar("fishing", state.fishingTodo, (v) => { state.fishingTodo = v; renderFishing(); }, "已钓"),
      viewModeToggleBar(renderFishing)
    );
  }
  body.appendChild(toolbar);

  if (!isPond && state.viewMode === "grid") {
    body.appendChild(renderCollectionWall(list, {
      isDoneFn: (f) => isChecked("fishing", f.id),
      fallbackFn: () => (typeof FISH_ICON !== "undefined" ? FISH_ICON : GENERIC_ICON),
      subFn: (f) => `${f.location} · ${seasonLabel(f.season)} · ${f.time}`,
      emptyText: "没有符合条件的鱼",
    }));
    return;
  }

  const grid = document.createElement("div");
  grid.className = "grid";
  if (isPond) {
    const art = state.artisanProf ? 1.4 : 1;
    const mult = state.fishingPondCracker ? 2 : 1;
    grid.innerHTML = list.map(({ pond: p, fish: f }) => {
      const aged = p.aged > 0 ? Math.round(p.aged * art) * mult : 0;
      const tags = [];
      if (state.artisanProf) tags.push("工匠");
      if (state.fishingPondCracker) tags.push("饼干×2");
      return `
      <div ${cardAttrs(f.id)}>
        ${itemIconHtml(f.id, f.name, typeof FISH_ICON !== "undefined" ? FISH_ICON : GENERIC_ICON)}
        <h3>${esc(f.name)}</h3>
        <div><span class="badge blue">容量 ${p.cap} 条</span> <span class="badge brown">繁殖 ${esc(p.breed)}</span>${p.water !== "标准" ? ` <span class="badge green">${esc(p.water)}水</span>` : ""}</div>
        <div class="meta">陈酿鱼籽：${aged > 0 ? `<b class="gold-text">${aged.toLocaleString("zh-CN")} 金</b>${tags.length ? "（" + tags.join("+") + "）" : ""}` : "不产鱼籽"}</div>
        <div class="meta">特色副产：<span class="chip-list">${p.drops.map(linkChip).join("")}</span></div>
        <div class="foot muted">${esc(p.tip)}</div>
      </div>`;
    }).join("");
    body.appendChild(grid);
    return;
  }

  grid.innerHTML = list.map((f) => {
    const done = isChecked("fishing", f.id);
    const fc = fishSellCalc(f);
    return `
    <div ${cardAttrs(f.id, done ? "is-checked" : "")}>
      ${checkBtnHtml("fishing", f.id, done, "已钓", "标记已钓")}
      ${itemIconHtml(f.id, f.name, typeof FISH_ICON !== "undefined" ? FISH_ICON : GENERIC_ICON)}
      <h3>${esc(f.name)}</h3>
      <div><span class="badge brown">${esc(f.location)}</span> ${seasonBadges(f.season)}</div>
      <div class="meta">${label("时间")}${esc(f.time)} · ${label("天气")}${esc(f.weather)}</div>
      <div class="meta">难度 ${stars(f.difficulty)}</div>
      <div class="foot">售价 <span class="gold-text">${fc.sell}</span>${fc.badge ? ` <span class="badge green">${esc(fc.badge)}</span>` : ""}<br><span class="muted">${esc(f.use)}</span></div>
    </div>`;
  }).join("") || emptyState("没有符合条件的鱼");
  body.appendChild(grid);
}

let pendingFilterFocus = "";
function matchPageQ(q, fields) {
  const kw = String(q || "").trim().toLowerCase();
  if (!kw) return true;
  const hay = fields.filter(Boolean).join(" ").toLowerCase();
  return hay.includes(kw);
}
function pageFilterInput(stateKey, placeholder, onRender) {
  const inp = document.createElement("input");
  inp.type = "search";
  inp.className = "page-filter-input";
  inp.placeholder = placeholder;
  inp.value = state[stateKey] || "";
  inp.setAttribute("aria-label", placeholder);
  inp.addEventListener("input", () => {
    state[stateKey] = inp.value;
    pendingFilterFocus = stateKey;
    onRender();
  });
  if (pendingFilterFocus === stateKey) {
    pendingFilterFocus = "";
    setTimeout(() => {
      if (typeof inp.focus === "function") inp.focus();
      if (typeof inp.setSelectionRange === "function") inp.setSelectionRange(inp.value.length, inp.value.length);
    }, 0);
  }
  return inp;
}

/* ---- 采矿 ---- */
function renderMining() {
  const body = $("#body-mining");
  body.innerHTML = "";
  const types = [...new Set(MINERALS.map((m) => m.type))];
  const list = MINERALS.filter((m) =>
    (state.mining === "全部" || m.type === state.mining) &&
    matchPageQ(state.miningQ, [m.name, m.id, m.type, m.level, m.use])
  );
  const total = updateModuleCount(SECTION.mining);
  setShown("mining", list.length, total);

  const toolbar = document.createElement("div");
  toolbar.className = "toolbar";
  toolbar.appendChild(chipBar(
    [{ value: "全部", label: "全部" }, ...types.map((t) => ({ value: t, label: t }))],
    state.mining,
    (v) => { state.mining = v; renderMining(); }
  ));
  toolbar.appendChild(controlRow(pageFilterInput("miningQ", "本页过滤矿石 / 宝石 / 用途…", renderMining)));
  toolbar.appendChild(viewModeToggleBar(renderMining));
  body.appendChild(toolbar);

  if (state.viewMode === "grid") {
    body.appendChild(renderCollectionWall(list, {
      fallbackFn: () => MINERAL_ICON,
      subFn: (m) => `${m.type} · 售价 ${mineralSellCalc(m).sell} 金`,
      emptyText: "没有符合条件的矿物",
    }));
    return;
  }

  const grid = document.createElement("div");
  grid.className = "grid";
  grid.innerHTML = list.map((m) => {
    const mc = mineralSellCalc(m);
    return `
    <div ${cardAttrs(m.id)}>
      ${itemIconHtml(m.id, m.name, MINERAL_ICON)}
      <h3>${esc(m.name)}</h3>
      <div><span class="badge brown">${esc(m.type)}</span></div>
      <div class="meta">${label("出没")}${esc(m.level)}</div>
      <div class="foot">售价 <span class="gold-text">${mc.sell}</span>${mc.badge ? ` <span class="badge green">${esc(mc.badge)}</span>` : ""}<br><span class="muted">${esc(m.use)}</span></div>
    </div>`;
  }).join("") || emptyState("没有符合条件的矿物");
  body.appendChild(grid);
}

/* ---- 战斗 ---- */
const COMBAT_LOCS = ["全部", "矿井", "沙漠矿洞", "姜岛", "其他"];
const MAIN_LOCS = ["矿井", "沙漠矿洞", "姜岛"];
function renderCombat() {
  const body = $("#body-combat");
  body.innerHTML = "";
  const isSlayer = state.combat === "公会目标";
  const slayerDone = checkedCount("slayer");
  const list = isSlayer ? [] : MONSTERS.filter((m) => {
    if (state.combat === "全部") return true;
    if (state.combat === "其他") return !MAIN_LOCS.some((l) => m.location.includes(l));
    return m.location.includes(state.combat);
  });
  const total = updateModuleCount(SECTION.combat);
  setShown("combat", isSlayer ? SLAYER_GOALS.length : list.length, total);

  const toolbar = document.createElement("div");
  toolbar.className = "toolbar";
  const locChips = COMBAT_LOCS.map((l) => ({ value: l, label: l }));
  locChips.push({ value: "公会目标", label: `公会清除目标（${slayerDone}/${SLAYER_GOALS.length}）` });
  toolbar.appendChild(chipBar(
    locChips,
    state.combat,
    (v) => { state.combat = v; renderCombat(); }
  ));
  body.appendChild(toolbar);

  if (isSlayer) {
    const grid = document.createElement("div");
    grid.className = "grid";
    grid.innerHTML = SLAYER_GOALS.map((g) => {
      const done = isChecked("slayer", g.id);
      return `
        <div class="card${done ? " is-done" : ""}">
          <h3>${esc(g.name)} <span class="badge red">击杀 ${g.need} 只</span></h3>
          ${checkBtnHtml("slayer", g.id, done, "已完成", "标记完成")}
          <div class="meta">${label("推荐地点")}${esc(g.loc)}</div>
          <div class="meta">${label("吉尔奖励")}<span class="chip-list">${linkChip(g.reward)}</span></div>
          <div class="foot muted">${esc(g.effect)}</div>
        </div>`;
    }).join("");
    body.appendChild(grid);
    return;
  }

  const grid = document.createElement("div");
  grid.className = "grid";
  grid.innerHTML = list.map((m) => `
    <div ${cardAttrs(m.id)}>
      ${itemIconHtml(m.id, m.name, MONSTER_ICON)}
      <h3>${esc(m.name)}</h3>
      <div><span class="badge red">${esc(m.type)}</span></div>
      <div class="meta">${label("生命")}${monsterStat(m.hp)} · ${label("伤害")}${monsterStat(m.damage)}</div>
      <div class="meta">${label("地点")}${esc(m.location)}</div>
      <div class="foot">掉落：<span class="chip-list">${m.drops.map(linkChip).join("")}</span></div>
    </div>`).join("") || emptyState("没有符合条件的怪物");
  body.appendChild(grid);
}

/* ---- 任务 ---- */
function raccoonPrizeCardsHtml() {
  return `
    <div class="list">
      <div class="card">
        <h3>1.6 浣熊家族任务线（大树桩 · 9 轮）</h3>
        <div class="dash-list" style="margin-top:8px">${RACCOON_AND_PRIZE.raccoon.map((r) => `
          <div class="dash-item">
            <span class="badge green">${esc(r.step)}</span>
            <span class="dash-sub"><b>需求：</b>${esc(r.req)} · <b>奖励：</b>${esc(r.reward)}</span>
          </div>`).join("")}</div>
      </div>
      <div class="card">
        <h3>镇长家奖品机（22 档核心奖励表）</h3>
        <div class="dash-list" style="margin-top:8px">${RACCOON_AND_PRIZE.prizeMachine.map((p) => `
          <div class="dash-item">
            <span class="badge gold">${esc(p.tier)}</span>
            <span class="dash-sub"><b>${esc(p.reward)}</b>（${esc(p.note)}）</span>
          </div>`).join("")}</div>
      </div>
    </div>`;
}
function movieGuideCardsHtml() {
  return `
    <div class="list">
      <div class="card">
        <h3>电影院观影好感机制</h3>
        <p class="desc">${esc(MOVIE_GUIDE.tip)}</p>
      </div>
      <div class="card">
        <h3>全年 8 部轮播排片 & 最爱村民与零食</h3>
        <div class="dash-list" style="margin-top:8px">${MOVIE_GUIDE.movies.map((m) => `
          <div class="dash-item">
            <span class="badge brown">${esc(m.season)}</span>
            <b>${esc(m.name)}</b>
            <span class="dash-sub">最爱村民：${esc(m.loves)} · 推荐零食：<b>${esc(m.snack)}</b></span>
          </div>`).join("")}</div>
      </div>
    </div>`;
}
function petCrackerCardsHtml() {
  return `
    <div class="list">
      <div class="card">
        <h3>1.6 宠物 5 心满好感每日回礼（20% 概率）</h3>
        <div class="dash-list" style="margin-top:8px">${PET_AND_CRACKER.pets.map((p) => `
          <div class="dash-item">
            <span class="badge blue">${esc(p.kind)}</span>
            <span class="dash-sub"><b>回礼：</b>${esc(p.gift)}（${esc(p.tip)}）</span>
          </div>`).join("")}</div>
      </div>
      <div class="card">
        <h3>黄金动物饼干喂养优先级（永久双倍产出）</h3>
        <div class="dash-list" style="margin-top:8px">${PET_AND_CRACKER.crackerRank.map((c) => `
          <div class="dash-item">
            <span class="badge ${c.rank === "注意" ? "red" : "gold"}">${esc(c.rank)}</span>
            <b>${esc(c.target)}</b>
            <span class="dash-sub">${esc(c.effect)} — ${esc(c.note)}</span>
          </div>`).join("")}</div>
      </div>
    </div>`;
}

function renderQuests() {
  const body = $("#body-quests");
  body.innerHTML = "";
  const isRaccoon = state.quests === "浣熊与奖品机";
  const types = [...new Set(QUESTS.map((q) => q.type))];
  const list = isRaccoon ? [] : QUESTS.filter((q) =>
    (state.quests === "全部" || q.type === state.quests) &&
    matchPageQ(state.questsQ, [q.name, q.source, q.objective, q.need, q.reward])
  );
  const total = updateModuleCount(SECTION.quests);
  setShown("quests", isRaccoon ? 2 : list.length, total);

  const toolbar = document.createElement("div");
  toolbar.className = "toolbar";
  toolbar.appendChild(chipBar(
    [{ value: "全部", label: "全部" }, ...types.map((t) => ({ value: t, label: t })), { value: "浣熊与奖品机", label: "浣熊与奖品机" }],
    state.quests,
    (v) => { state.quests = v; renderQuests(); }
  ));
  if (!isRaccoon) {
    toolbar.appendChild(controlRow(pageFilterInput("questsQ", "本页过滤任务名 / 委托人 / 奖励…", renderQuests)));
  }
  body.appendChild(toolbar);

  if (isRaccoon) {
    const wrap = document.createElement("div");
    wrap.innerHTML = raccoonPrizeCardsHtml();
    body.appendChild(wrap);
    return;
  }

  const wrap = document.createElement("div");
  wrap.className = "list";
  wrap.innerHTML = list.map((q) => `
    <div class="list-item clickable" data-id="${esc(q.id)}" role="button" tabindex="0">
      <h3>${esc(q.name)} <span class="badge gold">${esc(q.type)}</span></h3>
      <p class="desc">${esc(q.objective)}</p>
      <div class="kv"><span>来源：<b>${esc(q.source)}</b></span><span>奖励：<b class="gold-text">${esc(q.reward)}</b></span></div>
    </div>`).join("") || emptyState("没有符合条件的任务");
  body.appendChild(wrap);
}

/* ---- NPC ---- */
const NPC_AVATARS = ["💜", "🎨", "📚", "🔬", "✨", "📷", "🎸", "💻", "🏈", "🩺", "🖋️", "🐔", "🪚", "🔨", "🐄", "🏪", "🎣", "🏛️"];
function npcAvatar(i) { return NPC_AVATARS[i % NPC_AVATARS.length]; }

function renderNpc() {
  const body = $("#body-npc");
  body.innerHTML = "";
  const isMovie = state.npc === "电影院喜好";
  const list = isMovie ? [] : NPCS.filter((n) =>
    state.npc === "全部" || (state.npc === "可婚" ? n.marriageable : !n.marriageable)
  );
  const total = updateModuleCount(SECTION.npc);
  setShown("npc", isMovie ? MOVIE_GUIDE.movies.length : list.length, total);

  const toolbar = document.createElement("div");
  toolbar.className = "toolbar";
  toolbar.appendChild(chipBar(
    [{ value: "全部", label: "全部" }, { value: "可婚", label: "可结婚" }, { value: "不可婚", label: "不可结婚" }, { value: "电影院喜好", label: "电影院喜好（8 部）" }],
    state.npc,
    (v) => { state.npc = v; renderNpc(); }
  ));
  body.appendChild(toolbar);

  if (isMovie) {
    const wrap = document.createElement("div");
    wrap.innerHTML = movieGuideCardsHtml();
    body.appendChild(wrap);
    return;
  }

  const grid = document.createElement("div");
  grid.className = "grid";
  grid.innerHTML = list.map((n) => {
    const idx = NPCS.indexOf(n);
    return `
      <div class="card clickable npc-card" data-id="${esc(n.id)}" role="button" tabindex="0">
        ${npcIconHtml(n.id, n.name, npcAvatar(idx))}
        <h3>${esc(n.name)}</h3>
        <p class="loc">${label("住址")}${esc(n.location)}</p>
        <div class="meta">${label("生日")}${esc(n.birthday)} · ${n.marriageable ? '<span class="badge green">可结婚</span>' : '<span class="badge brown">不可结婚</span>'}</div>
        <div class="foot">最爱：${n.loves.map(giftChip).join("")}</div>
      </div>`;
  }).join("") || emptyState("没有找到匹配的 NPC");
  body.appendChild(grid);
}

/* ---- 季节日历（4×7 网格月历，聚合村民生日 + 节日 + 固定日程） ---- */
const CAL_WEEKDAYS = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"];
const CAL_SEASON_KEY = "xlg.calSeason.v1";
function calendarSeasonDays(season) {
  const s = SEASONS.indexOf(season) >= 0 ? season : "春";
  const bdayByDay = new Map();
  NPCS.forEach((n) => {
    const b = String(n.birthday || "");
    if (!b.startsWith(s)) return;
    const m = b.match(/\d+/);
    if (!m) return;
    const d = Number(m[0]);
    if (!bdayByDay.has(d)) bdayByDay.set(d, []);
    bdayByDay.get(d).push(n);
  });
  const festByDay = new Map();
  FESTIVALS.forEach((f) => {
    if (f.season !== s || !f.day) return;
    const rawDay = String(f.day).trim();
    const range = rawDay.match(/^(\d+)\s*[-–~]\s*(\d+)$/);
    if (range) {
      const a = Number(range[1]);
      const b = Number(range[2]);
      for (let d = a; d <= b && d <= 28; d++) {
        if (!festByDay.has(d)) festByDay.set(d, []);
        festByDay.get(d).push(f);
      }
      return;
    }
    const single = Number(rawDay);
    if (single >= 1 && single <= 28) {
      if (!festByDay.has(single)) festByDay.set(single, []);
      festByDay.get(single).push(f);
    }
  });
  const days = [];
  for (let d = 1; d <= 28; d++) {
    const wd = (d - 1) % 7;
    const routines = [];
    if (wd === 4 || wd === 6) routines.push("旅行货车");
    if (wd === 6) routines.push("酱料女皇");
    else if (wd === 2) routines.push("酱料重播");
    days.push({
      day: d,
      weekday: CAL_WEEKDAYS[wd],
      festivals: festByDay.get(d) || [],
      birthdays: bdayByDay.get(d) || [],
      routines: routines,
    });
  }
  return days;
}
function renderCalendar() {
  const body = $("#body-calendar");
  body.innerHTML = "";
  const s = SEASONS.indexOf(state.calSeason) >= 0 ? state.calSeason : "春";
  const days = calendarSeasonDays(s);
  const total = updateModuleCount(SECTION.calendar);
  setShown("calendar", total, total);

  const toolbar = document.createElement("div");
  toolbar.className = "toolbar";
  toolbar.appendChild(chipBar(
    SEASONS.map((x) => ({ value: x, label: x + "季" })),
    s,
    (v) => { state.calSeason = v; writeSetting(CAL_SEASON_KEY, v); applySeasonFx(state.seasonFx, v); renderCalendar(); }
  ));
  toolbar.appendChild(chipBar(
    [{ value: true, label: "显示固定日程（货车/酱料女皇）" }, { value: false, label: "仅看生日与节日" }],
    !!state.calRoutine,
    (v) => { state.calRoutine = v; renderCalendar(); }
  ));
  body.appendChild(toolbar);

  const wrap = document.createElement("div");
  wrap.className = "cal-wrap";
  const headHtml = `<div class="cal-weekdays">${CAL_WEEKDAYS.map((w) => `<div class="cal-wd">${w}</div>`).join("")}</div>`;
  const cellsHtml = days.map((it) => {
    const festHtml = it.festivals.map((f) =>
      `<div class="cal-tag cal-fest" data-goto-module="festivals" data-goto-id="${esc(f.id)}" role="button" tabindex="0" title="${esc(f.location + " · " + f.time)}">${esc(f.name)}</div>`
    ).join("");
    const bdayHtml = it.birthdays.map((n) =>
      `<div class="cal-tag cal-bday" data-goto-module="npc" data-goto-id="${esc(n.id)}" role="button" tabindex="0" title="最爱：${esc((n.loves || []).join("、"))}">` +
      `<img class="cal-avatar" src="img/npc-${esc(n.id)}.png" alt="" loading="lazy" decoding="async" onerror="this.remove()">` +
      `<span>${esc(n.name)}</span></div>`
    ).join("");
    const routineHtml = state.calRoutine && it.routines.length
      ? `<div class="cal-routines">${it.routines.map((r) => `<span class="cal-routine">${esc(r)}</span>`).join("")}</div>`
      : "";
    const hasEvent = it.festivals.length > 0 || it.birthdays.length > 0;
    return `
      <div class="cal-cell${it.festivals.length ? " is-fest" : ""}${hasEvent ? " has-event" : ""}">
        <div class="cal-day-num">${it.day}</div>
        <div class="cal-events">${festHtml}${bdayHtml}</div>
        ${routineHtml}
      </div>`;
  }).join("");
  wrap.innerHTML = headHtml + `<div class="cal-grid">${cellsHtml}</div>`;
  body.appendChild(wrap);
}

/* ---- 节日 ---- */
const SEASON_ORDER = { 春: 0, 夏: 1, 秋: 2, 冬: 3 };
function renderFestivals() {
  const body = $("#body-festivals");
  const dayNum = (d) => parseInt(String(d), 10) || 0;
  const sorted = [...FESTIVALS].sort((a, b) => (SEASON_ORDER[a.season] - SEASON_ORDER[b.season]) || (dayNum(a.day) - dayNum(b.day)));
  const total = updateModuleCount(SECTION.festivals);
  setShown("festivals", sorted.length, total);
  const wrap = document.createElement("div");
  wrap.className = "list";
  wrap.innerHTML = sorted.map((f) => `
    <div class="list-item clickable" data-id="${esc(f.id)}" role="button" tabindex="0">
      <h3>${esc(f.name)} <span class="badge ${seasonClass(f.season)}">${f.season} · ${f.day} 日</span></h3>
      <p class="desc">${esc(f.desc)}</p>
      <div class="kv"><span>地点：<b>${esc(f.location)}</b></span><span>时间：<b>${esc(f.time)}</b></span></div>
    </div>`).join("");
  body.innerHTML = "";
  body.appendChild(wrap);
}

/* ---- 收集包（社区中心） ---- */
/* 进度存 localStorage：{ 包 id: [已勾选的槽位下标] }。
 * 用「槽位下标」而非计数，才能记住玩家在「任选 N 个」包里具体选了哪几个。 */
const BUNDLE_PROGRESS_KEY = "xlg.bundleProgress.v1";
const BUNDLE_QUALITY_LABEL = { gold: "金星", silver: "银星", iridium: "铱星" };
let bundleResetArmed = false;
let bundleResetTimer = null;

/* 收集包「需要提交的格数」与「可选物品总数」是两个概念：
 * 全交包两者相等；任选包（choose>0）只需交 choose 格，物品却可能多得多。
 * 混用会导致任选包永远判不出「已完成」（曾把 9 种物品当成要交 9 格）。 */
function bundleNeeded(b) {
  if (b.price) return 0;
  const items = (b.items || []).length;
  return b.choose > 0 ? Math.min(b.choose, items) : items;
}
function bundleSlotCount(b) {
  return b.price ? 0 : (b.items || []).length;
}
function bundleItemNames(it) {
  return it.alts && it.alts.length ? it.alts : [it.name];
}
function bundleItemLabel(it) {
  const names = bundleItemNames(it);
  return names.map((n) => (it.qty > 1 ? n + " ×" + it.qty : n)).join(" / ");
}

/* localStorage 在隐私模式/沙箱下可能抛错，读写一律兜住，绝不让存储问题拖垮整页 */
function readBundleProgress() {
  try {
    const raw = localStorage.getItem(BUNDLE_PROGRESS_KEY);
    const obj = raw ? JSON.parse(raw) : null;
    return obj && typeof obj === "object" ? obj : {};
  } catch (err) { return {}; }
}
function writeBundleProgress(obj) {
  try { localStorage.setItem(BUNDLE_PROGRESS_KEY, JSON.stringify(obj)); } catch (err) { /* 忽略 */ }
}
/* 进度读取：下标一律归一化为整数再返回。
 * 必须容忍字符串下标——DOM 的 dataset 取回来是 "0" 而不是 0，
 * 早期版本用 Number.isInteger 过滤会把它整条丢掉，造成「界面显示已勾选、
 * 实际进度为 0」的静默不一致（勾选看着生效，刷新后又没了）。 */
function slotIndexList(v) {
  if (!Array.isArray(v)) return [];
  const out = [];
  for (const x of v) {
    const n = Number(x);
    if (Number.isInteger(n) && n >= 0 && out.indexOf(n) < 0) out.push(n);
  }
  return out;
}
/* 同时接受「包 id」与「包对象」：早期只接受 id，传入对象时会静默返回空数组
 * （查不到 key），表现为「明明勾选了却显示 0」，且不报任何错。 */
function bundleProgress(idOrBundle) {
  const id = idOrBundle && typeof idOrBundle === "object" ? idOrBundle.id : idOrBundle;
  return slotIndexList(readBundleProgress()[id]);
}
function bundleFilled(b) {
  const needed = bundleNeeded(b);
  const total = bundleSlotCount(b);
  const n = bundleProgress(b.id).filter((i) => i < total).length;
  return Math.min(n, needed);
}
function isBundleDone(b) {
  const needed = bundleNeeded(b);
  return needed > 0 && bundleFilled(b) >= needed;
}
function doneBundleCount() {
  return (SECTION.bundles ? SECTION.bundles.data : []).filter(isBundleDone).length;
}
/* 切换某个槽位的捐赠状态；返回是否发生变化。
 * 已完成的包**允许撤销**——游戏里提交后仍可取回物品，进度面板也不该比游戏更死板。 */
function toggleBundleSlot(b, index, on) {
  const total = bundleSlotCount(b);
  const slot = Number(index);            /* 收口成数字：调用方可能传 dataset 里的字符串 */
  if (!Number.isInteger(slot) || slot < 0 || slot >= total) return false;
  const next = bundleProgress(b.id).filter((i) => i < total);
  const has = next.indexOf(slot) >= 0;
  if ((on === true && has) || (on === false && !has)) return false;
  if (!has) next.push(slot);
  else if (on === false || on === undefined) next.splice(next.indexOf(slot), 1);
  const all = readBundleProgress();
  all[b.id] = next;
  writeBundleProgress(all);
  return true;
}
function clearBundleProgress() {
  writeBundleProgress({});
  pendingFocus = "bundleReset";
}

/* 收集包物品 → 站内条目（用于交叉跳转） */
function bundleItemChip(name) {
  const hit = BUNDLE_ITEM_INDEX.get(name);
  if (!hit) return `<span class="chip">${esc(name)}</span>`;
  return `<span class="chip chip-link" data-goto-module="${esc(hit.module)}" data-goto-id="${esc(hit.id)}" role="button" tabindex="0" title="查看${esc(name)}">${chipMiniIconHtml(hit.module, hit.id)}${esc(name)}</span>`;
}
function bundleQualityTag(q) {
  return q ? ` <span class="bundle-quality">${esc(BUNDLE_QUALITY_LABEL[q] || q)}</span>` : "";
}

function renderBundles() {
  const body = $("#body-bundles");
  body.innerHTML = "";
  const isRemixed = state.bundleMode === "remixed";
  const srcList = isRemixed ? REMIXED_BUNDLES : BUNDLES;
  const list = srcList.filter((b) => state.bundles === "全部" || b.room === state.bundles);
  const total = updateModuleCount(SECTION.bundles);
  setShown("bundles", list.length, isRemixed ? REMIXED_BUNDLES.length : total);

  const toolbar = document.createElement("div");
  toolbar.className = "toolbar";
  toolbar.appendChild(chipBar(
    [{ value: "standard", label: `标准收集包（${BUNDLES.length}）` }, { value: "remixed", label: `混搭替换包（${REMIXED_BUNDLES.length}）` }],
    state.bundleMode,
    (v) => { state.bundleMode = v; renderBundles(); }
  ));
  toolbar.appendChild(chipBar(
    [{ value: "全部", label: "全部房间" }, ...BUNDLE_ROOMS.map((r) => ({ value: r.name, label: isRemixed ? r.name : (r.name + " " + r.count) }))],
    state.bundles,
    (v) => { state.bundles = v; renderBundles(); }
  ));
  body.appendChild(toolbar);

  const hint = document.createElement("p");
  hint.className = "bundle-hint";
  hint.textContent = isRemixed
    ? "混搭模式（Remixed）：新建存档勾选混搭收集包时，下列 15 个包可能随机替换对应标准收集包，同样支持勾选留存。"
    : "勾选表示已捐赠。进度保存在本机浏览器，可随时清空。";
  const resetBtn = document.createElement("button");
  resetBtn.className = "bundle-reset" + (bundleResetArmed ? " is-armed" : "");
  resetBtn.textContent = bundleResetArmed ? "再点一次确认清空" : "清空进度";
  if (pendingFocus === "bundleReset") { pendingFocus = null; if (typeof resetBtn.focus === "function") resetBtn.focus(); }
  resetBtn.addEventListener("click", () => {
    if (!bundleResetArmed) {
      bundleResetArmed = true;
      if (bundleResetTimer) clearTimeout(bundleResetTimer);
      bundleResetTimer = setTimeout(() => { bundleResetArmed = false; renderBundles(); }, 4000);
      renderBundles();
      return;
    }
    bundleResetArmed = false;
    if (bundleResetTimer) clearTimeout(bundleResetTimer);
    clearBundleProgress();
    renderBundles();
  });
  const row = document.createElement("div");
  row.className = "bundle-actions";
  row.appendChild(hint);
  const pa = progressActions(renderBundles);
  const bundleBtns = document.createElement("span");
  bundleBtns.className = "bundle-btn-group";
  bundleBtns.appendChild(pa.buttons);
  bundleBtns.appendChild(resetBtn);
  row.appendChild(bundleBtns);
  row.appendChild(pa.panel);
  body.appendChild(row);

  const grid = document.createElement("div");
  grid.className = "grid";
  grid.innerHTML = list.map((b) => {
    const needed = bundleNeeded(b);
    const filled = bundleFilled(b);
    const done = isBundleDone(b);
    const pct = needed ? Math.round((filled / needed) * 100) : 0;
    const rew = (b.rewards || []).map((r) => r.name + (r.qty > 1 ? " ×" + r.qty : "")).join("、") || "—";

    const chips = b.price
      ? `<div class="bundle-items"><span class="bundle-price">${label("需要")}${b.price} 金</span></div>`
      : `<div class="bundle-items">` + (b.items || []).map((it, i) => {
        const on = bundleProgress(b.id).indexOf(i) >= 0;
        const label = bundleItemLabel(it);
        return `<button class="bundle-item${on ? " is-done" : ""}" data-bundle="${esc(b.id)}" data-slot="${i}"` +
          ` role="checkbox" aria-checked="${on ? "true" : "false"}" title="${esc(label)}">` +
          `<span class="bundle-box">${on ? "✔" : ""}</span><span class="bundle-item-text">${esc(label)}</span></button>`;
      }).join("") + `</div>`;

    return `
      <div class="card clickable bundle-card${done ? " is-done" : ""}" data-id="${esc(b.id)}" role="button" tabindex="0">
        <h3>${esc(b.name)} <span class="badge brown">${esc(b.room)}</span>${b.replaces ? ` <span class="badge blue">替换：${esc(b.replaces)}</span>` : ""}</h3>
        <div class="bundle-progress">
          <div class="bundle-bar"><i style="width: ${pct}%"></i></div>
          <span class="bundle-count">${b.price ? "待购买" : filled + " / " + needed + (b.choose ? "（任选）" : "")}</span>
        </div>
        ${chips}
        <div class="foot">奖励 <span class="gold-text">${esc(rew)}</span></div>
      </div>`;
  }).join("") || emptyState("该房间暂无收集包数据");
  body.appendChild(grid);
}

/* ---- 料理（烹饪） ---- */
const COOK_SORTS = [
  { value: "default", label: "默认顺序" },
  { value: "sell", label: "售价 ↓" },
  { value: "energy", label: "回复体力 ↓" },
  { value: "ingredients", label: "原料数 ↑" },
];
function sortCooking(list, mode) {
  const arr = list.slice();
  const by = {
    sell: (a, b) => b.sell - a.sell,
    energy: (a, b) => b.edibility - a.edibility,
    ingredients: (a, b) => (a.ingredients || []).length - (b.ingredients || []).length,
  }[mode];
  return by ? arr.sort(by) : arr;
}
function renderCooking() {
  const body = $("#body-cooking");
  body.innerHTML = "";
  const list = sortCooking(
    COOKING.filter((c) => {
      const okBuff = state.cooking === "全部" || (state.cooking === "有增益" ? (c.buffs || []).length > 0 : !(c.buffs || []).length);
      const okTodo = !state.cookingTodo || !isChecked("cooking", c.id);
      const okQ = matchPageQ(state.cookingQ, [c.name, c.id, c.source].concat(c.buffs || [], (c.ingredients || []).map((i) => i.name)));
      return okBuff && okTodo && okQ;
    }),
    state.cookSort
  );
  const total = updateModuleCount(SECTION.cooking);
  setShown("cooking", list.length, total);

  const toolbar = document.createElement("div");
  toolbar.className = "toolbar";
  toolbar.appendChild(chipBar(
    [{ value: "全部", label: "全部" }, { value: "有增益", label: "有增益" }, { value: "无增益", label: "无增益" }],
    state.cooking,
    (v) => { state.cooking = v; renderCooking(); }
  ));
  toolbar.appendChild(controlRow(pageFilterInput("cookingQ", "本页过滤料理名 / 原料 / 增益…", renderCooking)));
  toolbar.appendChild(todoFilterBar("cooking", state.cookingTodo, (v) => { state.cookingTodo = v; renderCooking(); }, "已烹"));
  toolbar.appendChild(controlRow(
    sortSelect(COOK_SORTS, state.cookSort, (v) => {
      state.cookSort = v;
      pendingFocus = "cookSort";
      renderCooking();
    }, "cookSort"),
    hintNode(state.cookSort === "sell" ? "按基础售价排序（不含品质加成）" : "")
  ));
  toolbar.appendChild(viewModeToggleBar(renderCooking));
  body.appendChild(toolbar);

  if (state.viewMode === "grid") {
    body.appendChild(renderCollectionWall(list, {
      isDoneFn: (c) => isChecked("cooking", c.id),
      subFn: (c) => `售价 ${c.sell} 金 · 体力 ${c.edibility}`,
      emptyText: "没有符合条件的料理",
    }));
    return;
  }

  const grid = document.createElement("div");
  grid.className = "grid";
  grid.innerHTML = list.map((c) => {
    const done = isChecked("cooking", c.id);
    return `
    <div ${cardAttrs(c.id, done ? "is-checked" : "")}>
      ${checkBtnHtml("cooking", c.id, done, "已烹", "标记已烹")}
      ${itemIconHtml(c.id, c.name, GENERIC_ICON)}
      <h3>${esc(c.name)}</h3>
      <div class="meta">售价 <span class="gold-text">${c.sell}</span> · 回复体力 ${c.edibility}</div>
      ${buffChips(c.buffs)}
      <div class="chip-list">${(c.ingredients || []).map(ingredientChip).join("")}</div>
      <div class="foot"><span class="muted">${c.source ? "菜谱：" + esc(c.source) : "菜谱获取方式见详情"}</span></div>
    </div>`;
  }).join("") || emptyState("没有符合条件的料理");
  body.appendChild(grid);
}

/* ---- 种子 ---- */
/* 季节筛选入口必须覆盖数据里出现过的全部季节（R17：否则内容「存在但不可达」） */
const SEED_SEASON_FILTERS = ["全部", "春", "夏", "秋", "冬"];
const SEED_SORTS = [
  { value: "default", label: "默认顺序" },
  { value: "sell", label: "售价 ↓" },
  { value: "buy", label: "购买价 ↑" },
  { value: "growth", label: "成熟天数 ↑" },
];
/* 成熟天数：生长时间不定的种子（松果 / 草籽…）用很大的值排在最后，
 * 排序比较器里出现 NaN 会污染整个列表顺序（R16），所以显式兜底 */
function seedGrowthDays(s) {
  return s.growth == null ? 9999 : s.growth;
}
function sortSeeds(list, mode) {
  const arr = list.slice();
  const by = {
    sell: (a, b) => (b.sell || 0) - (a.sell || 0),
    buy: (a, b) => (a.buy || 0) - (b.buy || 0),
    growth: (a, b) => seedGrowthDays(a) - seedGrowthDays(b),
  }[mode];
  return by ? arr.sort(by) : arr;
}
/* 成熟时间文案：数字用「N 天」，不定的用原始文字（不定 / 立即 / 不固定） */
function seedGrowthText(s) {
  return s.growth == null ? (s.growthText || "不定") : s.growth + " 天";
}
/* 售价 0 在游戏里是「不可出售」，直接显示 0 金会被当成解析错误（R24：正确性≠可读性） */
function seedPriceText(s) {
  return s.sell > 0 ? s.sell + " 金" : "不可出售";
}
/* 获取方式串较长，卡片上只留前两段，完整内容在详情里 */
function shortSource(src) {
  const parts = String(src || "").split(" / ");
  return parts.slice(0, 2).join(" / ") + (parts.length > 2 ? " 等" : "");
}
function renderSeeds() {
  const body = $("#body-seeds");
  body.innerHTML = "";
  const list = sortSeeds(
    SEEDS.filter((s) => state.seeds === "全部" || s.season.indexOf(state.seeds) >= 0),
    state.seedSort
  );
  const total = updateModuleCount(SECTION.seeds);
  setShown("seeds", list.length, total);

  const toolbar = document.createElement("div");
  toolbar.className = "toolbar";
  toolbar.appendChild(chipBar(
    SEED_SEASON_FILTERS.map((v) => ({ value: v, label: v === "全部" ? "全部" : v + "季" })),
    state.seeds,
    (v) => { state.seeds = v; renderSeeds(); }
  ));
  toolbar.appendChild(controlRow(
    sortSelect(SEED_SORTS, state.seedSort, (v) => {
      state.seedSort = v;
      pendingFocus = "seedSort";
      renderSeeds();
    }, "seedSort"),
    hintNode("全季节种子在任一季节筛选下都会出现")
  ));
  body.appendChild(toolbar);

  const grid = document.createElement("div");
  grid.className = "grid";
  grid.innerHTML = list.map((s) => `
    <div ${cardAttrs(s.id)}>
      ${itemIconHtml(s.id, s.name, GENERIC_ICON)}
      <h3>${esc(s.name)}</h3>
      <div class="meta">${esc(seasonLabel(s.season))} · 成熟 ${esc(seedGrowthText(s))}</div>
      <div class="meta">售价 <span class="gold-text">${esc(seedPriceText(s))}</span>${s.buy != null ? " · 购买 " + s.buy + " 金" : ""}</div>
      <div class="meta">成熟后得到：${s.crop ? linkChip(s.crop) : "不固定"}</div>
      <div class="foot"><span class="muted">${esc(shortSource(s.source))}</span></div>
    </div>`).join("") || emptyState("没有符合条件的种子");
  body.appendChild(grid);
}

/* ---- 果树 ---- */
/* 季节筛选项**从数据派生**：以后新增在别的季节结果的果树，筛选栏自动跟上（R17） */
const TREE_SEASONS = ["春", "夏", "秋", "冬"].filter((s) => FRUIT_TREES.some((t) => t.season.indexOf(s) >= 0));
const TREE_SORTS = [
  { value: "default", label: "默认顺序" },
  { value: "fruit", label: "果实售价 ↓" },
  { value: "sapling", label: "树苗价 ↑" },
];
function sortTrees(list, mode) {
  const arr = list.slice();
  const by = {
    fruit: (a, b) => (b.fruitSell || 0) - (a.fruitSell || 0),
    sapling: (a, b) => (a.saplingSell || 0) - (b.saplingSell || 0),
  }[mode];
  return by ? arr.sort(by) : arr;
}
function renderFruitTrees() {
  const body = $("#body-fruittrees");
  body.innerHTML = "";
  const list = sortTrees(
    FRUIT_TREES.filter((t) => state.fruittrees === "全部" || t.season.indexOf(state.fruittrees) >= 0),
    state.treeSort
  );
  const total = updateModuleCount(SECTION.fruittrees);
  setShown("fruittrees", list.length, total);

  const toolbar = document.createElement("div");
  toolbar.className = "toolbar";
  toolbar.appendChild(chipBar(
    [{ value: "全部", label: "全部" }].concat(TREE_SEASONS.map((s) => ({ value: s, label: s + "季" }))),
    state.fruittrees,
    (v) => { state.fruittrees = v; renderFruitTrees(); }
  ));
  toolbar.appendChild(controlRow(
    sortSelect(TREE_SORTS, state.treeSort, (v) => {
      state.treeSort = v;
      pendingFocus = "treeSort";
      renderFruitTrees();
    }, "treeSort"),
    hintNode("果树成熟后当季每天结果，果实最多累积 3 天")
  ));
  body.appendChild(toolbar);

  const grid = document.createElement("div");
  grid.className = "grid";
  grid.innerHTML = list.map((t) => `
    <div ${cardAttrs(t.id)}>
      ${itemIconHtml(t.id, t.fruit, GENERIC_ICON)}
      <h3>${esc(t.name)}</h3>
      <div class="meta">${esc(seasonLabel(t.season))}结果 · 成熟 ${t.growth} 天</div>
      <div class="meta">果实 <b>${esc(t.fruit)}</b> · 售价 <span class="gold-text">${t.fruitSell} 金</span></div>
      <div class="meta">由 ${saplingChip(t)} 种出</div>
      <div class="foot"><span class="muted">${t.island ? "姜岛上全年结果" : "需 3×3 空地，冬季不结果"}</span></div>
    </div>`).join("") || emptyState("没有符合条件的果树");
  body.appendChild(grid);
}
/* 树苗 chip：一定落在种子模块（收口断言已保证每个树苗都能在 SEEDS 里找到） */
function saplingChip(t) {
  const hit = NAME_INDEX.get(t.sapling);
  if (!hit) return `<span class="chip chip-plain">${esc(t.sapling)}</span>`;
  return `<span class="chip chip-link" data-goto-module="${esc(hit.module)}" data-goto-id="${esc(hit.id)}" role="button" tabindex="0" title="查看${esc(t.sapling)}">${chipMiniIconHtml(hit.module, hit.id)}${esc(t.sapling)}</span>`;
}

/* ---- 树木 ---- */
/* 筛选维度：能不能装树液采集器（玩家最常问的就是「哪种树出糖浆」）。
 * 由数据派生，不写死条数——以后新增树自动进入对应分组。 */
const TREE_FILTERS = [
  { value: "全部", label: "全部" },
  { value: "有产物", label: "可装采集器" },
  { value: "无产物", label: "不可装" },
];
function renderTrees() {
  const body = $("#body-trees");
  body.innerHTML = "";
  const list = TREES.filter((t) =>
    state.trees === "全部" ? true : (state.trees === "有产物" ? !!t.tapper : !t.tapper));
  const total = updateModuleCount(SECTION.trees);
  setShown("trees", list.length, total);

  const toolbar = document.createElement("div");
  toolbar.className = "toolbar";
  toolbar.appendChild(chipBar(TREE_FILTERS, state.trees, (v) => { state.trees = v; renderTrees(); }));
  toolbar.appendChild(controlRow(hintNode("树木全年生长，用树液采集器可产出对应产物")));
  body.appendChild(toolbar);

  const grid = document.createElement("div");
  grid.className = "grid";
  grid.innerHTML = list.map((t) => `
    <div ${cardAttrs(t.id)}>
      ${itemIconHtml(t.id, t.name, GENERIC_ICON)}
      <h3>${esc(t.name)}</h3>
      <div class="meta">成熟 ${esc(t.growth == null ? (t.growthText || "不定") : t.growth + " 天")}</div>
      <div class="meta">采集器：${t.tapper ? "产出 " + esc(t.tapper) : "不可安装"}</div>
      <div class="meta">${t.seed ? "由 " + seedChip(t.seed) + " 种出" : "野生，无法种植"}</div>
      <div class="foot"><span class="muted">${esc(t.note || "砍倒可得木材，装采集器可稳定产出")}</span></div>
    </div>`).join("") || emptyState("没有符合条件的树木");
  body.appendChild(grid);
}
/* 名字能落到某个条目上就出链接，否则退化成纯文本 chip。
 * 素材缺口期的条目**不该渲染成死链**——这也是缺口表能逐步收缩的前提。 */
function nameChip(name, prefix) {
  const hit = NAME_INDEX.get(name);
  if (!hit) return `<span class="chip chip-plain">${esc(name)}</span>`;
  return `<span class="chip chip-link" data-goto-module="${esc(hit.module)}" data-goto-id="${esc(hit.id)}" ` +
    `role="button" tabindex="0" title="查看${esc(name)}">${chipMiniIconHtml(hit.module, hit.id)}${prefix || ""}${esc(name)}</span>`;
}
/* 种子 chip：落在种子模块（收口断言保证每棵树的 seed 都能在 SEEDS 里找到） */
function seedChip(name) {
  return nameChip(name);
}

/* ---- 动物 ---- */
const ANIMAL_FILTERS = [
  { value: "全部", label: "全部" },
  { value: "鸡舍", label: "鸡舍动物" },
  { value: "畜棚", label: "畜棚动物" },
  { value: "宠物", label: "宠物" },
];
function renderAnimals() {
  const body = $("#body-animals");
  body.innerHTML = "";
  const isPetGuide = state.animals === "宠物与饼干";
  const list = isPetGuide ? [] : ANIMALS.filter((a) => state.animals === "全部" || a.type === state.animals);
  const total = updateModuleCount(SECTION.animals);
  setShown("animals", isPetGuide ? PET_AND_CRACKER.pets.length : list.length, total);

  const toolbar = document.createElement("div");
  toolbar.className = "toolbar";
  toolbar.appendChild(chipBar(
    ANIMAL_FILTERS.concat([{ value: "宠物与饼干", label: "宠物回礼 & 黄金饼干" }]),
    state.animals,
    (v) => { state.animals = v; renderAnimals(); }
  ));
  if (!isPetGuide) {
    toolbar.appendChild(controlRow(hintNode("先建好对应建筑才能在玛妮的牧场购买；除宠物外都会产出可加工的动物制品")));
  }
  body.appendChild(toolbar);

  if (isPetGuide) {
    const wrap = document.createElement("div");
    wrap.innerHTML = petCrackerCardsHtml();
    body.appendChild(wrap);
    return;
  }

  const grid = document.createElement("div");
  grid.className = "grid";
  grid.innerHTML = list.map((a) => `
    <div ${cardAttrs(a.id)}>
      ${itemIconHtml(a.id, a.name, GENERIC_ICON)}
      <h3>${esc(a.name)}</h3>
      <div class="meta"><span class="chip chip-plain">${esc(a.type)}</span></div>
      <div class="meta">所需建筑：${a.building ? esc(a.building) : "无需"}</div>
      <div class="meta">${label("购买价")}${a.buyprice != null ? `<span class="coin">${a.buyprice}</span>` : esc(a.buyText || "不适用")}</div>
      <div class="meta">${label("产出")}${a.produce && a.produce.length ? a.produce.map((p) => nameChip(p)).join(" ") : "无产出"}</div>
      <div class="foot"><span class="muted">${esc(a.note || (a.building ? "养在" + a.building + "里，每天可收获产物" : "农场宠物"))}</span></div>
    </div>`).join("") || emptyState("没有符合条件的动物");
  body.appendChild(grid);
}

/* ---- 动物制品 ---- */
/* 产物 → 产出它的动物（反向索引）：筛选分组与详情里的「由这些动物产出」都靠它。
 * 数据源就是 ANIMALS 自己的 produce 字段，不另建一份映射——避免两处走偏。 */
const PRODUCT_BY = new Map();
ANIMALS.forEach((a) => (a.produce || []).forEach((p) => {
  if (!PRODUCT_BY.has(p)) PRODUCT_BY.set(p, []);
  PRODUCT_BY.get(p).push(a);
}));
const PRODUCT_FILTERS = [
  { value: "全部", label: "全部" },
  { value: "鸡舍", label: "鸡舍产物" },
  { value: "畜棚", label: "畜棚产物" },
  { value: "其他", label: "其他来源" },
];
function productKinds(p) {
  const kinds = [...new Set((PRODUCT_BY.get(p.name) || []).map((a) => a.type))];
  return kinds.length ? kinds : ["其他"];
}
function renderProducts() {
  const body = $("#body-products");
  body.innerHTML = "";
  const list = ANIMAL_PRODUCTS.filter((p) =>
    state.products === "全部" ? true : productKinds(p).indexOf(state.products) >= 0);
  const total = updateModuleCount(SECTION.products);
  setShown("products", list.length, total);

  const toolbar = document.createElement("div");
  toolbar.className = "toolbar";
  toolbar.appendChild(chipBar(PRODUCT_FILTERS, state.products, (v) => { state.products = v; renderProducts(); }));
  const cmpBtn = document.createElement("button");
  cmpBtn.type = "button";
  cmpBtn.className = "progress-btn";
  cmpBtn.textContent = "畜牧 / 温室收益对比";
  cmpBtn.addEventListener("click", () => openProfitCompareModal("livestock"));
  toolbar.appendChild(controlRow(cmpBtn, hintNode("牧场动物的产物大多可以直接出售，也可以加工成工匠制品卖出更高价")));
  body.appendChild(toolbar);

  const grid = document.createElement("div");
  grid.className = "grid";
  grid.innerHTML = list.map((p) => {
    const from = PRODUCT_BY.get(p.name) || [];
    return `
    <div ${cardAttrs(p.id)}>
      ${itemIconHtml(p.id, p.name, GENERIC_ICON)}
      <h3>${esc(p.name)}</h3>
      <div class="meta">${cardSellLine(p)}</div>
      <div class="meta">${label("回复体力")}${p.edibility != null ? p.edibility : "—"}</div>
      <div class="meta">${label("产出")}${from.length ? from.map((a) => nameChip(a.name)).join(" ") : esc(p.source)}</div>
      <div class="foot"><span class="muted">${esc(p.quality ? "有品质分级，品质越高售价越高" : "无品质分级")}</span></div>
    </div>`;
  }).join("") || emptyState("没有符合条件的动物制品");
  body.appendChild(grid);
}
/* 售价不一定是数字：鱼籽是「30 +（鱼的基础售价 × 0.5）」这样的公式 */
function cardSellLine(p) {
  if (p.sell != null) {
    const pc = productSellCalc(p);
    return `${label("售价")}<span class="coin">${pc.sell}</span>${pc.badge ? ` <span class="badge green">${esc(pc.badge)}</span>` : ""}`;
  }
  if (p.sellText) return `${label("售价")}${esc(p.sellText)}`;
  return `不可出售`;
}

/* ---- 工具 ---- */
/* 工具分组：数据里没有"用途"这个维度，是呈现层的归类。
 * 用**显式 id 清单**而不是命名规则（`-rod` 之类）——规则会随命名漂移，清单不会；
 * 并配断言：每个工具 id 必须恰好出现在一组里（R17：筛选必须覆盖全部数据值）。 */
const TOOL_CATS = {
  "可升级工具": ["axe", "pickaxe", "watering-can", "hoe", "trash-can", "pan"],
  "镰刀": ["scythe", "golden-scythe", "iridium-scythe"],
  "鱼竿": ["bamboo-pole", "training-rod", "fiberglass-rod", "iridium-rod", "advanced-iridium-rod"],
  "畜牧用品": ["shears", "milk-pail", "heater", "auto-petter", "auto-grabber"],
  "建筑设施": ["hay-hopper", "incubator"],
};
const TOOL_CAT_OF = (() => {
  const m = new Map();
  for (const [cat, ids] of Object.entries(TOOL_CATS)) ids.forEach((id) => m.set(id, cat));
  return m;
})();
const TOOL_FILTERS = [{ value: "全部", label: "全部" }]
  .concat(Object.keys(TOOL_CATS).map((c) => ({ value: c, label: c })));
function toolCostText(t) {
  if (t.cost != null) return t.cost + " 金";
  return t.costText || "不可购买";
}
function renderTools() {
  const body = $("#body-tools");
  body.innerHTML = "";
  const list = TOOLS.filter((t) => state.tools === "全部" || TOOL_CAT_OF.get(t.id) === state.tools);
  const total = updateModuleCount(SECTION.tools);
  setShown("tools", list.length, total);

  const toolbar = document.createElement("div");
  toolbar.className = "toolbar";
  toolbar.appendChild(chipBar(TOOL_FILTERS, state.tools, (v) => { state.tools = v; renderTools(); }));
  toolbar.appendChild(controlRow(hintNode("基础工具在铁匠铺升级；畜牧用品与鱼竿在对应商店购买")));
  body.appendChild(toolbar);

  const grid = document.createElement("div");
  grid.className = "grid";
  grid.innerHTML = list.map((t) => {
    const top = t.tiers && t.tiers.length ? t.tiers[t.tiers.length - 1] : null;
    return `
    <div ${cardAttrs(t.id)}>
      ${itemIconHtml(t.id, t.name, GENERIC_ICON)}
      <h3>${esc(t.name)}</h3>
      <div class="meta"><span class="chip chip-plain">${esc(TOOL_CAT_OF.get(t.id) || "其它")}</span></div>
      <div class="meta">${label("价格")}${esc(toolCostText(t))}</div>
      <div class="meta">${t.soldby ? "购买：" + nameChip(t.soldby) : "来源：" + esc(t.source || "—")}</div>
      <div class="foot"><span class="muted">${esc(t.tiers && t.tiers.length
        ? "共 " + t.tiers.length + " 级，最高：" + (top ? top.name : "")
        : (t.source || "建筑自带设施"))}</span></div>
    </div>`;
  }).join("") || emptyState("没有符合条件的工具");
  body.appendChild(grid);
}
/* 等级表：名称 / 花费 / 材料 / 提升说明 */
function tierRows(t) {
  return (t.tiers || []).map((x, i) => `
    <div class="list-item">
      <div class="list-head"><b>${esc(x.name)}</b>${i === 0 ? ' <span class="chip chip-plain">初始</span>' : ""}</div>
      <div class="meta">${label("造价")}${esc(x.cost || "—")}${x.materials && x.materials.length
        ? " · " + label("材料") + x.materials.map((m) => nameChip(m.name) + " ×" + m.qty).join("、") : ""}</div>
      <div class="muted">${esc(x.effect || "")}</div>
    </div>`).join("");
}

/* ---- 建筑 ---- */
const BUILDING_FILTERS = [
  { value: "全部", label: "全部" },
  { value: "农场建筑", label: "农场建筑" },
  { value: "城镇地点", label: "城镇地点" },
];
function buildingCostText(b) {
  if (b.cost != null) return b.cost + " 金";
  if (b.costText) return b.costText;
  /* 可升级建筑（畜棚/鸡舍/小屋）没有独立的 cost 字段——它们的造价就在升级表第一档里，
   * 直接取出来用，免得界面上写「见说明」把读者支使到别处找。 */
  if (b.tiers && b.tiers.length && b.tiers[0].cost) return b.tiers[0].cost + " 金";
  return "见说明";
}
function renderBuildings() {
  const body = $("#body-buildings");
  body.innerHTML = "";
  const list = BUILDINGS.filter((b) => state.buildings === "全部" || b.type === state.buildings);
  const total = updateModuleCount(SECTION.buildings);
  setShown("buildings", list.length, total);

  const toolbar = document.createElement("div");
  toolbar.className = "toolbar";
  toolbar.appendChild(chipBar(BUILDING_FILTERS, state.buildings, (v) => { state.buildings = v; renderBuildings(); }));
  toolbar.appendChild(controlRow(hintNode("农场建筑在木匠的商店建造；城镇地点标出营业时间与常驻居民")));
  body.appendChild(toolbar);

  const grid = document.createElement("div");
  grid.className = "grid";
  grid.innerHTML = list.map((b) => {
    const isLoc = b.type === "城镇地点";
    const metas = isLoc
      ? [
          b.openHours ? `${label("营业时间")}${esc(b.openHours)}` : null,
          b.closed ? `休息日：${esc(b.closed)}` : null,
          b.address ? `${label("地址")}${esc(b.address)}` : null,
          b.occupants && b.occupants.length ? `常驻居民：${b.occupants.map((n) => nameChip(n)).join(" ")}` : null,
        ]
      : [
          `${label("造价")}${esc(buildingCostText(b))}`,
          b.materials && b.materials.length
            ? `${label("材料")}${b.materials.map((m) => nameChip(m.name) + " ×" + m.qty).join("、")}` : null,
          b.size ? `占地：${esc(b.size)} 格` : null,
          b.capacity != null ? `${label("容量")}${b.capacity} 只` : null,
        ];
    return `
    <div ${cardAttrs(b.id)}>
      ${itemIconHtml(b.id, b.name, GENERIC_ICON, "icon-lg")}
      <h3>${esc(b.name)}</h3>
      <div class="meta"><span class="chip chip-plain">${esc(b.type)}</span></div>
      ${metas.filter(Boolean).map((x) => `<div class="meta">${x}</div>`).join("")}
      <div class="foot"><span class="muted">${esc(b.tiers && b.tiers.length
        ? "可升级：" + b.tiers.map((t) => t.name).join(" → ")
        : (isLoc ? "镇上的设施" : "在木匠的商店建造"))}</span></div>
    </div>`;
  }).join("") || emptyState("没有符合条件的建筑");
  body.appendChild(grid);
}

/* ---- 武器 ---- */
const WEAPON_FILTERS = [
  { value: "全部", label: "全部" },
  { value: "剑", label: "剑" },
  { value: "匕首", label: "匕首" },
  { value: "棍棒", label: "棍棒" },
  { value: "弹弓", label: "弹弓" },
];
/* 暴击率在数据里是小数（0.04 = 4%），界面统一按百分比显示 */
function critText(csc) {
  if (csc == null) return "—";
  return (csc * 100).toFixed(0) + "%";
}
function weaponStatText(stats) {
  if (!stats || !stats.length) return "—";
  return stats.map((s) => s.name + " " + s.mod).join("、");
}
function renderWeapons() {
  const body = $("#body-weapons");
  body.innerHTML = "";
  const list = WEAPONS.filter((w) => state.weapons === "全部" || w.type === state.weapons);
  const total = updateModuleCount(SECTION.weapons);
  setShown("weapons", list.length, total);

  const toolbar = document.createElement("div");
  toolbar.className = "toolbar";
  toolbar.appendChild(chipBar(WEAPON_FILTERS, state.weapons, (v) => { state.weapons = v; renderWeapons(); }));
  toolbar.appendChild(controlRow(hintNode("伤害是「最小-最大」区间；暴击率与附加属性决定实战手感，等级越高越强")));
  body.appendChild(toolbar);

  const grid = document.createElement("div");
  grid.className = "grid";
  grid.innerHTML = list.map((w) => `
    <div ${cardAttrs(w.id)}>
      ${itemIconHtml(w.id, w.name, GENERIC_ICON)}
      <h3>${esc(w.name)}</h3>
      <div class="meta"><span class="chip chip-plain">${esc(w.type || "武器")}</span>${w.level != null ? ` <span class="chip chip-plain">Lv ${w.level}</span>` : ""}</div>
      <div class="meta">${label("伤害")}${esc(w.damage || "—")}</div>
      <div class="meta">暴击：${esc(critText(w.csc))}</div>
      <div class="meta">附加属性：${esc(weaponStatText(w.stats))}</div>
      <div class="foot"><span class="muted">${w.gprice != null ? "商店售价 " + w.gprice + " 金" : "售价 " + (w.value != null ? w.value + " 金" : "—")}</span></div>
    </div>`).join("") || emptyState("没有符合条件的武器");
  body.appendChild(grid);
}

/* ---- 戒指 ---- */
function ringEffectText(r) {
  if (r.stats && r.stats.length) return r.stats.map((s) => s.name + " " + s.mod).join("、");
  return r.effect || "见说明";
}
function renderRings() {
  const body = $("#body-rings");
  body.innerHTML = "";
  const list = RINGS;
  const total = updateModuleCount(SECTION.rings);
  setShown("rings", list.length, total);

  const toolbar = document.createElement("div");
  toolbar.className = "toolbar";
  toolbar.appendChild(controlRow(hintNode("同时只能戴两枚戒指；效果可以叠加，按需搭配")));
  body.appendChild(toolbar);

  const grid = document.createElement("div");
  grid.className = "grid";
  grid.innerHTML = list.map((r) => `
    <div ${cardAttrs(r.id)}>
      ${itemIconHtml(r.id, r.name, GENERIC_ICON)}
      <h3>${esc(r.name)}</h3>
      <div class="meta">效果：${esc(ringEffectText(r))}</div>
      <div class="meta">${label("售价")}${r.gprice != null ? r.gprice + " 金" : esc(r.gpriceText || "不可购买")}</div>
      <div class="meta">${label("回收价")}${r.value != null ? r.value + " 金" : "—"}</div>
      <div class="foot"><span class="muted">${esc(r.source || "—")}</span></div>
    </div>`).join("") || emptyState("没有戒指");
  body.appendChild(grid);
}

/* ---- 事件 ---- */
/* ---- 打造（制造配方） ---- */
const CRAFT_SORTS = [
  { value: "default", label: "默认顺序" },
  { value: "sell", label: "售价 ↓" },
  { value: "materials", label: "材料数 ↑" },
];
function sortCrafting(list, mode) {
  const arr = list.slice();
  const by = {
    sell: (a, b) => (b.sell || 0) - (a.sell || 0),
    materials: (a, b) => (a.ingredients || []).length - (b.ingredients || []).length,
  }[mode];
  return by ? arr.sort(by) : arr;
}
/* 每次打造的产出数量（大于 1 时在名称后标出，如「顶级肥料 ×5」） */
function craftOut(r) {
  return r.count > 1 ? ` ×${r.count}` : "";
}
/* 材料 chip：能对上站内条目的可跳转（如「木材」→ 采矿） */
function craftMaterialChip(ing) {
  const hit = NAME_INDEX.get(ing.name);
  const label = esc(ing.name) + (ing.qty > 1 ? ` ×${ing.qty}` : "");
  if (!hit) return `<span class="chip">${label}</span>`;
  return `<span class="chip chip-link" data-goto-module="${esc(hit.module)}" data-goto-id="${esc(hit.id)}" role="button" tabindex="0" title="查看${esc(ing.name)}">${chipMiniIconHtml(hit.module, hit.id)}${label}</span>`;
}
function renderCrafting() {
  const body = $("#body-crafting");
  body.innerHTML = "";
  const list = sortCrafting(
    CRAFTING.filter((c) => {
      const okCat = state.crafting === "全部" || c.cat === state.crafting;
      const okTodo = !state.craftingTodo || !isChecked("crafting", c.id);
      const okQ = matchPageQ(state.craftingQ, [c.name, c.id, c.cat, c.source].concat((c.ingredients || []).map((i) => i.name)));
      return okCat && okTodo && okQ;
    }),
    state.craftSort
  );
  const total = updateModuleCount(SECTION.crafting);
  setShown("crafting", list.length, total);

  const toolbar = document.createElement("div");
  toolbar.className = "toolbar";
  toolbar.appendChild(controlRow(pageFilterInput("craftingQ", "本页过滤打造配方 / 所需材料…", renderCrafting)));
  toolbar.appendChild(chipBar(
    [{ value: "全部", label: "全部分类" }].concat(CRAFT_CATS.map((c) => ({ value: c, label: c }))),
    state.crafting,
    (v) => { state.crafting = v; renderCrafting(); }
  ));
  toolbar.appendChild(todoFilterBar("crafting", state.craftingTodo, (v) => { state.craftingTodo = v; renderCrafting(); }, "已造"));
  toolbar.appendChild(controlRow(
    sortSelect(CRAFT_SORTS, state.craftSort, (v) => {
      state.craftSort = v;
      pendingFocus = "craftSort";
      renderCrafting();
    }, "craftSort"),
    hintNode(state.craftSort === "sell" ? "按基础售价排序（围栏/地板等无售价者排在后面）" : "")
  ));
  toolbar.appendChild(viewModeToggleBar(renderCrafting));
  body.appendChild(toolbar);

  if (state.viewMode === "grid") {
    body.appendChild(renderCollectionWall(list, {
      isDoneFn: (c) => isChecked("crafting", c.id),
      subFn: (c) => c.cat + (c.sell ? ` · 售价 ${c.sell} 金` : ""),
      emptyText: "该分类暂无配方",
    }));
    return;
  }

  const grid = document.createElement("div");
  grid.className = "grid";
  grid.innerHTML = list.map((c) => {
    const done = isChecked("crafting", c.id);
    return `
    <div ${cardAttrs(c.id, done ? "is-checked" : "")}>
      ${checkBtnHtml("crafting", c.id, done, "已造", "标记已造")}
      ${itemIconHtml(c.id, c.name, GENERIC_ICON)}
      <h3>${esc(c.name)}${craftOut(c)} <span class="badge brown">${esc(c.cat)}</span></h3>
      ${(c.ingredients || []).length
        ? `<div class="chip-list">${c.ingredients.map(craftMaterialChip).join("")}</div>`
        : `<div class="meta">无材料</div>`}
      <div class="foot">${c.sell ? `售价 <span class="gold-text">${c.sell}</span> · ` : ""}<span class="muted">配方：${esc(c.source || "—")}</span></div>
    </div>`;
  }).join("") || emptyState("该分类暂无配方");
  body.appendChild(grid);
}

/* ---- 工匠制品（加工品） ---- */
/* 产出机器清单：从数据派生，保证筛选入口随数据自动扩展（R17 的口径） */
function artisanMachines() {
  const set = [];
  ARTISAN.forEach((a) => (a.machines || []).forEach((m) => { if (set.indexOf(m) < 0) set.push(m); }));
  return set;
}

/* 工匠制品技能职业加成模型（星露谷 1.6 精确规则）：
 *   1. 耕种 10 级 · 工匠（+40%）：适用于多数工匠制品；油/醋/咖啡/针对性鱼饵/树液产物例外不吃。
 *   2. 采集 10 级 · 树液采集者（+25%）：适用于神秘糖浆/松焦油/枫糖浆/橡树树脂；树液（Sap）不吃。
 *   3. 钓鱼 5/10 级 · 渔夫（+25%）/ 垂钓者（+50%）：1.6 熏鱼专属，与工匠乘算叠加（最高 4.2×）。 */
const ARTISAN_TAPPER_IDS = new Set(["mystic-syrup", "pine-tar", "maple-syrup", "oak-resin"]);
const ARTISAN_NO_PROF_IDS = new Set([
  "oil", "vinegar", "coffee", "targeted-bait", "sap",
  "mystic-syrup", "pine-tar", "maple-syrup", "oak-resin",
]);
const ARTISAN_FISH_PROFS = [
  { value: "none", label: "钓鱼职业：无" },
  { value: "fisher", label: "渔夫（熏鱼 +25%）" },
  { value: "angler", label: "垂钓者（熏鱼 +50%）" },
];
function currentArtisanOpts() {
  return { artisan: !!state.artisanProf, tapper: !!state.artisanTapper, fishProf: state.artisanFishProf || "none" };
}
function fmtCoef(n) {
  return String(Math.round(n * 100) / 100);
}
function scalePriceFormula(note, mult) {
  if (!note || mult === 1) return note || "";
  /* 形如 "2 × 原料价值 + 50" 或 "3 × 原料价值" */
  const m = String(note).match(/^(\d+(?:\.\d+)?)\s*×\s*(.+?)(?:\s*\+\s*(\d+(?:\.\d+)?))?$/);
  if (!m) return note + "（×" + fmtCoef(mult) + "）";
  const k = fmtCoef(Number(m[1]) * mult);
  const tail = m[3] ? " + " + fmtCoef(Number(m[3]) * mult) : "";
  return `${k} × ${m[2].trim()}${tail}`;
}
function artisanCalc(a, opts) {
  const o = opts || {};
  const isTapper = ARTISAN_TAPPER_IDS.has(a.id);
  const canArtisan = !ARTISAN_NO_PROF_IDS.has(a.id);
  const isSmoked = a.id === "smoked-fish";

  let mult = 1;
  const applied = [];
  if (canArtisan && o.artisan) {
    mult *= 1.4;
    applied.push("工匠 +40%");
  }
  if (isTapper && o.tapper) {
    mult *= 1.25;
    applied.push("树液采集者 +25%");
  }
  if (isSmoked && o.fishProf === "fisher") {
    mult *= 1.25;
    applied.push("渔夫 +25%");
  } else if (isSmoked && o.fishProf === "angler") {
    mult *= 1.5;
    applied.push("垂钓者 +50%");
  }

  let eligibleText = "不受工匠或树液采集者职业加成影响";
  if (isSmoked) eligibleText = "受「耕种 10 级 · 工匠（+40%）」与「钓鱼 5/10 级 · 渔夫（+25%）/ 垂钓者（+50%）」乘算影响";
  else if (canArtisan) eligibleText = "受「耕种 10 级 · 工匠（+40%）」影响";
  else if (isTapper) eligibleText = "受「采集 10 级 · 树液采集者（+25%）」影响（不受工匠加成）";

  return {
    mult: mult,
    sell: a.sell ? Math.floor(a.sell * mult) : null,
    formula: a.priceNote ? scalePriceFormula(a.priceNote, mult) : "",
    applied: applied,
    eligibleText: eligibleText,
  };
}

function renderArtisan() {
  const body = $("#body-artisan");
  body.innerHTML = "";
  const opts = currentArtisanOpts();
  const list = ARTISAN.filter((a) => state.artisan === "全部" || (a.machines || []).indexOf(state.artisan) >= 0);
  const total = updateModuleCount(SECTION.artisan);
  setShown("artisan", list.length, total);

  const toolbar = document.createElement("div");
  toolbar.className = "toolbar";
  toolbar.appendChild(chipBar(
    [{ value: "全部", label: "全部机器" }].concat(artisanMachines().map((m) => ({ value: m, label: m }))),
    state.artisan,
    (v) => { state.artisan = v; renderArtisan(); }
  ));

  const profBar = document.createElement("div");
  profBar.className = "filter-row";
  const mkToggle = (text, active, onClick) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "filter-chip" + (active ? " is-active" : "");
    b.textContent = text;
    b.addEventListener("click", onClick);
    return b;
  };
  profBar.appendChild(mkToggle("耕种 · 工匠 (+40%)", state.artisanProf, () => {
    state.artisanProf = !state.artisanProf;
    if (state.artisanProf) state.cropProf = "artisan";
    else if (state.cropProf === "artisan") state.cropProf = "none";
    saveProfsFromState();
    rerenderPricedModules();
  }));
  profBar.appendChild(mkToggle("采集 · 树液采集者 (+25%)", state.artisanTapper, () => {
    state.artisanTapper = !state.artisanTapper;
    saveProfsFromState();
    renderArtisan();
  }));
  toolbar.appendChild(controlRow(
    profBar,
    sortSelect(ARTISAN_FISH_PROFS, state.artisanFishProf, (v) => {
      state.artisanFishProf = v;
      saveProfsFromState();
      pendingFocus = "artisanFishProf";
      rerenderPricedModules();
    }, "artisanFishProf"),
    hintNode((opts.artisan || opts.tapper || opts.fishProf !== "none") ? "已按星露谷 1.6 职业规则实时换算（油/醋/咖啡/树液不吃工匠）" : "")
  ));
  body.appendChild(toolbar);

  const grid = document.createElement("div");
  grid.className = "grid";
  grid.innerHTML = list.map((a) => {
    const calc = artisanCalc(a, opts);
    const boosted = calc.applied.length > 0;
    const priceHtml = a.sell
      ? `售价 <span class="gold-text">${calc.sell}</span>${boosted ? ` <span class="muted">（基础 ${a.sell}）</span>` : ""}`
      : `<span class="muted">${boosted ? esc(calc.formula) : "售价随原料浮动"}</span>`;
    const badgeHtml = boosted
      ? ` <span class="badge green">${esc(calc.applied.join(" · "))}</span>`
      : "";
    return `
    <div ${cardAttrs(a.id)}>
      ${itemIconHtml(a.id, a.name, GENERIC_ICON)}
      <h3>${esc(a.name)}</h3>
      <div class="chip-list">${(a.machines || []).map(machineChip).join("")}</div>
      <div class="foot">
        ${priceHtml}${badgeHtml}
        ${(a.mats || []).length ? `<br><span class="muted">原料：${esc((a.mats || []).join(" / "))}</span>` : ""}
      </div>
    </div>`;
  }).join("") || emptyState("该机器暂无产物");
  body.appendChild(grid);
}

/* ---- 古物与博物馆 ---- */
/* 博物馆可捐赠清单 = 古物 + 矿物（矿物条目已属采矿模块，这里只做进度聚合，不重复造条目） */
const MUSEUM_KEY = "xlg.museum.v1";
function readMuseum() {
  try {
    const raw = localStorage.getItem(MUSEUM_KEY);
    const obj = raw ? JSON.parse(raw) : null;
    return obj && typeof obj === "object" ? obj : {};
  } catch (err) { return {}; }
}
function writeMuseum(obj) {
  try { localStorage.setItem(MUSEUM_KEY, JSON.stringify(obj)); } catch (err) { /* 忽略 */ }
}
function isDonated(name) { return readMuseum()[name] === true; }
/* 切换捐赠状态；返回是否发生变化 */
function toggleDonate(name) {
  const all = readMuseum();
  if (all[name]) delete all[name];
  else all[name] = true;
  writeMuseum(all);
  return true;
}
function museumDonatedCount() {
  return MUSEUM_NAMES.filter(isDonated).length;
}
/* 进度奖励：达到门槛即视为已获得 */
const MUSEUM_REWARDS = [
  { need: 40,  reward: "矮人卷轴 I–IV 齐：解锁矮人语翻译" },
  { need: 41,  reward: "古代种子：冈瑟给古代种子配方" },
  { need: 60,  reward: "冈瑟给下水道钥匙（进入下水道）" },
  { need: 95,  reward: "冈瑟给生锈的钥匙（进入女巫小屋）" },
];

/* ============================================================
 * 图鉴收集进度（钓鱼 / 料理 / 打造 / 成就 / 1.6 书籍 / 姜岛金核桃）
 * 与收集包、博物馆进度一并纳入 JSON 导出 / 导入（v2，兼容 v1）。
 * ============================================================ */
const CHECKLIST_KEY = "xlg.checklist.v1";
const CHECKLIST_CATS = ["fishing", "cooking", "crafting", "achievements", "books", "walnuts", "mastery", "slayer", "notes", "wallet", "shipping"];
function readChecklist() {
  try {
    const raw = localStorage.getItem(CHECKLIST_KEY);
    const obj = raw ? JSON.parse(raw) : null;
    if (!obj || typeof obj !== "object" || Array.isArray(obj)) return {};
    const out = {};
    for (const cat of CHECKLIST_CATS) {
      if (obj[cat] && typeof obj[cat] === "object" && !Array.isArray(obj[cat])) {
        const sub = {};
        for (const id of Object.keys(obj[cat])) if (obj[cat][id] === true) sub[id] = true;
        if (Object.keys(sub).length) out[cat] = sub;
      }
    }
    return out;
  } catch (err) { return {}; }
}
function writeChecklist(obj) {
  try { localStorage.setItem(CHECKLIST_KEY, JSON.stringify(obj)); } catch (err) { /* 忽略 */ }
}
function isChecked(cat, id) {
  const all = readChecklist();
  return !!(all[cat] && all[cat][id] === true);
}
function toggleChecked(cat, id) {
  if (CHECKLIST_CATS.indexOf(cat) < 0 || !id) return false;
  const all = readChecklist();
  if (!all[cat]) all[cat] = {};
  if (all[cat][id]) {
    delete all[cat][id];
    if (!Object.keys(all[cat]).length) delete all[cat];
  } else {
    all[cat][id] = true;
  }
  writeChecklist(all);
  return true;
}
function checkedCount(cat) {
  const all = readChecklist();
  const sub = all[cat] || {};
  if (cat === "shipping") {
    let n = 0;
    for (let i = 0; i < SHIPPING_ITEMS.length; i++) if (sub[SHIPPING_ITEMS[i].sid] === true) n++;
    return n;
  }
  const arr = (SECTION[cat] && SECTION[cat].data) || (cat === "slayer" ? SLAYER_GOALS : (cat === "wallet" ? WALLET_ITEMS : []));
  let n = 0;
  for (let i = 0; i < arr.length; i++) if (sub[arr[i].id] === true) n++;
  return n;
}
function stardropCheckedCount() {
  const sub = readChecklist().wallet || {};
  return WALLET_ITEMS.filter((w) => w.cat === "星之果实" && sub[w.id] === true).length;
}
function walnutCollectedCount() {
  const all = readChecklist();
  const sub = all.walnuts || {};
  return WALNUTS.filter((w) => sub[w.id] === true).reduce((s, w) => s + (w.qty || 0), 0);
}
function walnutTotalCount() {
  return WALNUTS.reduce((s, w) => s + (w.qty || 0), 0);
}
function checkBtnHtml(cat, id, done, doneLabel, todoLabel) {
  return `<button type="button" class="check-toggle${done ? " is-done" : ""}" data-check-cat="${esc(cat)}" data-check-id="${esc(id)}" aria-pressed="${done ? "true" : "false"}">${esc(done ? doneLabel : todoLabel)}</button>`;
}
function detailCheckBar(cat, id, doneLabel, todoLabel) {
  const done = isChecked(cat, id);
  return `<div class="detail-check-bar"><button type="button" class="detail-check-btn${done ? " is-done" : ""}" data-detail-check-cat="${esc(cat)}" data-detail-check-id="${esc(id)}" aria-pressed="${done ? "true" : "false"}">${esc(done ? "已完成：" + doneLabel + "（点击取消）" : todoLabel)}</button></div>`;
}
function todoFilterBar(cat, active, onChange, verb) {
  const done = checkedCount(cat);
  const total = (SECTION[cat] && SECTION[cat].data) ? SECTION[cat].data.length : 0;
  return chipBar([
    { value: false, label: `${verb} ${done} / ${total}` },
    { value: true, label: "只看未完成" },
  ], active, onChange);
}

/* ============================================================
 * 进度导出 / 导入（收集包 + 博物馆 + 图鉴收集）
 *
 * 为什么必须有：勾选是本站最有黏性的功能，而进度只活在本机 localStorage 里——
 * 换设备、清缓存、换浏览器就全没了。等于把用户留在站上的唯一资产锁在一个浏览器里。
 *
 * 三个刻意的取舍：
 *   1. 导出给**两条通道**：下载文件 + 复制到剪贴板。手机上粘贴比下载文件顺手，
 *      桌面上文件更稳妥，只给一条就会有一半人用不了。
 *   2. 导入是**并集**合并，不做覆盖。覆盖会在用户没意识到的情况下删掉本机已有进度。
 *   3. 校验失败一律**返回说明、不抛异常、不写存储**（R2）。半截写入比拒绝导入糟糕得多。
 * ============================================================ */
const PROGRESS_VERSION = 2;

function progressSnapshot() {
  return {
    version: PROGRESS_VERSION,
    exportedAt: new Date().toISOString(),
    bundle: readBundleProgress(),
    museum: readMuseum(),
    checklist: readChecklist(),
    pins: readPins(),
    memo: readMemo(),
    profs: {
      cropProf: state.cropProf,
      profRancher: !!state.profRancher,
      artisanProf: !!state.artisanProf,
      artisanFishProf: state.artisanFishProf || "none",
      artisanTapper: !!state.artisanTapper,
      profBlacksmith: !!state.profBlacksmith,
      profGemologist: !!state.profGemologist,
    },
  };
}
function progressToJson() {
  return JSON.stringify(progressSnapshot(), null, 2);
}

/* 校验并归一化外部数据。bundle 只收「包 id → 非负整数下标数组」，
 * museum 只收「名字 → true」，checklist 只收允许的分类「id → true」，
 * pins 与 profs 为可选扩展字段（完全兼容 v1 与早期 v2 进度文件）。 */
function normalizeImported(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, reason: "内容不是一个 JSON 对象" };
  }
  const v = Number(raw.version);
  if (!Number.isInteger(v) || v < 1) {
    return { ok: false, reason: "缺少有效的 version 字段（这多半不是本站导出的进度文件）" };
  }
  if (v > PROGRESS_VERSION) {
    return { ok: false, reason: "文件来自更新的版本（v" + v + "），当前站点只认到 v" + PROGRESS_VERSION };
  }
  const hasBundle = !!raw.bundle && typeof raw.bundle === "object" && !Array.isArray(raw.bundle);
  const hasMuseum = !!raw.museum && typeof raw.museum === "object" && !Array.isArray(raw.museum);
  const hasChecklist = !!raw.checklist && typeof raw.checklist === "object" && !Array.isArray(raw.checklist);
  const hasPins = Array.isArray(raw.pins);
  const hasMemo = typeof raw.memo === "string";
  if (!hasBundle && !hasMuseum && !hasChecklist && !hasPins && !hasMemo) {
    return { ok: false, reason: "既没有 bundle、museum，也没有 checklist 或 pins 字段" };
  }
  const bundle = {};
  if (hasBundle) {
    for (const k of Object.keys(raw.bundle)) {
      const list = slotIndexList(raw.bundle[k]);
      if (list.length) bundle[k] = list;
    }
  }
  const museum = {};
  if (hasMuseum) {
    for (const k of Object.keys(raw.museum)) if (raw.museum[k] === true) museum[k] = true;
  }
  const checklist = {};
  if (hasChecklist) {
    for (const cat of CHECKLIST_CATS) {
      const src = raw.checklist[cat];
      if (!src || typeof src !== "object" || Array.isArray(src)) continue;
      const sub = {};
      for (const id of Object.keys(src)) if (src[id] === true) sub[id] = true;
      if (Object.keys(sub).length) checklist[cat] = sub;
    }
  }
  const pins = hasPins
    ? raw.pins.filter((x) => x && typeof x.mod === "string" && typeof x.id === "string" && SECTION[x.mod])
        .map((x) => ({ mod: x.mod, id: x.id, qty: Math.max(1, Math.min(999, Math.round(Number(x.qty) || 1))) }))
    : [];
  const profs = (raw.profs && typeof raw.profs === "object" && !Array.isArray(raw.profs)) ? raw.profs : null;
  const memo = hasMemo ? raw.memo.slice(0, 4000) : "";
  return { ok: true, reason: "", bundle: bundle, museum: museum, checklist: checklist, pins: pins, profs: profs, memo: memo };
}

/* 并集合并并落盘。返回新增加了多少，便于给用户一句确切的回执。 */
function mergeProgress(bundle, museum, checklist, pins, profs, memo) {
  const cur = readBundleProgress();
  let addedSlots = 0;
  for (const id of Object.keys(bundle || {})) {
    const merged = slotIndexList(cur[id]);
    for (const i of bundle[id]) if (merged.indexOf(i) < 0) { merged.push(i); addedSlots++; }
    merged.sort((a, b) => a - b);
    cur[id] = merged;
  }
  writeBundleProgress(cur);

  const m = readMuseum();
  let addedDonations = 0;
  for (const name of Object.keys(museum || {})) {
    if (m[name] !== true) { m[name] = true; addedDonations++; }
  }
  writeMuseum(m);

  const ck = readChecklist();
  let addedChecks = 0;
  for (const cat of Object.keys(checklist || {})) {
    if (CHECKLIST_CATS.indexOf(cat) < 0) continue;
    if (!ck[cat]) ck[cat] = {};
    for (const id of Object.keys(checklist[cat])) {
      if (checklist[cat][id] === true && ck[cat][id] !== true) {
        ck[cat][id] = true;
        addedChecks++;
      }
    }
  }
  writeChecklist(ck);

  let addedPins = 0;
  if (Array.isArray(pins) && pins.length) {
    const curPins = readPins();
    for (let i = 0; i < pins.length; i++) {
      const p = pins[i];
      const hit = curPins.find((x) => x.mod === p.mod && x.id === p.id);
      if (hit) hit.qty = Math.max(hit.qty, p.qty);
      else { curPins.push({ mod: p.mod, id: p.id, qty: p.qty }); addedPins++; }
    }
    writePins(curPins);
  }
  if (profs && typeof profs === "object") {
    if (profs.cropProf === "none" || profs.cropProf === "tiller" || profs.cropProf === "artisan") state.cropProf = profs.cropProf;
    if (typeof profs.profRancher === "boolean") state.profRancher = profs.profRancher;
    if (typeof profs.artisanProf === "boolean") state.artisanProf = profs.artisanProf;
    if (profs.artisanFishProf === "none" || profs.artisanFishProf === "fisher" || profs.artisanFishProf === "angler") state.artisanFishProf = profs.artisanFishProf;
    if (typeof profs.artisanTapper === "boolean") state.artisanTapper = profs.artisanTapper;
    if (typeof profs.profBlacksmith === "boolean") state.profBlacksmith = profs.profBlacksmith;
    if (typeof profs.profGemologist === "boolean") state.profGemologist = profs.profGemologist;
    saveProfsFromState();
  }
  if (typeof memo === "string" && memo.trim()) {
    const curMemo = readMemo().trim();
    if (!curMemo) writeMemo(memo.trim());
    else if (!curMemo.includes(memo.trim())) writeMemo(curMemo + "\n" + memo.trim());
  }
  return { addedSlots: addedSlots, addedDonations: addedDonations, addedChecks: addedChecks, addedPins: addedPins };
}

/* 从文本导入。**任何**输入都只返回 {ok, reason}，不抛异常、失败时不碰存储。 */
function applyProgressText(text) {
  if (typeof text !== "string" || !text.trim()) {
    return { ok: false, reason: "没有内容可导入" };
  }
  let raw;
  try {
    raw = JSON.parse(text);
  } catch (err) {
    return { ok: false, reason: "不是合法的 JSON 文本" };
  }
  const norm = normalizeImported(raw);
  if (!norm.ok) return norm;
  const added = mergeProgress(norm.bundle, norm.museum, norm.checklist, norm.pins, norm.profs, norm.memo);
  return { ok: true, reason: "", added: added };
}

/* 下载通道。沙箱 / 隐私模式下 Blob 或 URL 可能不存在，所以逐项判存再调（R2）。 */
function downloadProgressFile() {
  const text = progressToJson();
  try {
    if (typeof Blob === "undefined" || typeof URL === "undefined" || typeof URL.createObjectURL !== "function") return false;
    const blob = new Blob([text], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "xlg-progress-" + new Date().toISOString().slice(0, 10) + ".json";
    document.body.appendChild(a);
    if (typeof a.click === "function") a.click();
    document.body.removeChild(a);
    setTimeout(() => { try { URL.revokeObjectURL(url); } catch (err) { /* 忽略 */ } }, 1000);
    return true;
  } catch (err) {
    return false;
  }
}

/* 剪贴板通道。返回 Promise<boolean>：一定要 resolve 而不是 reject，
 * 否则调用方一个没接住的 rejection 就会变成控制台里的未处理错误。 */
function copyProgressToClipboard() {
  const text = progressToJson();
  try {
    if (typeof navigator !== "undefined" && navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      return navigator.clipboard.writeText(text).then(() => true, () => false);
    }
  } catch (err) { /* 落到下面的 false */ }
  return Promise.resolve(false);
}

/* ============================================================
 * PC 存档 XML 纯前端一键导入（零后端、文件仅在本地浏览器解析）
 * 兼容星露谷 1.5（数字 ID）与 1.6（带 (O) 前缀及字符串 ID）PC 存档。
 * ============================================================ */
const SAVE_FISH_MAP = {
  "128": "pufferfish", "129": "anchovy", "130": "tuna", "131": "sardine", "132": "bream",
  "136": "largemouth", "137": "smallmouth", "138": "rainbow", "139": "salmon", "140": "walleye",
  "141": "perch", "142": "carp", "143": "catfish", "144": "pike", "145": "sunfish",
  "146": "red-mullet", "147": "herring", "148": "eel", "149": "octopus", "150": "red-snapper",
  "151": "squid", "154": "sea-cucumber", "155": "super-cucumber", "156": "ghostfish", "158": "stonefish",
  "159": "crimsonfish", "160": "angler", "161": "ice-pip", "162": "lava-eel", "163": "legend",
  "164": "sandfish", "165": "scorpion-carp", "267": "flounder", "269": "midnight-carp", "372": "clam",
  "682": "mutant-carp", "698": "sturgeon", "699": "tiger", "700": "bullhead", "701": "tilapia",
  "702": "chub", "704": "dorado", "705": "albacore", "706": "shad", "707": "lingcod",
  "708": "halibut", "715": "lobster", "716": "crayfish", "717": "crab", "718": "cockle",
  "719": "mussel", "720": "shrimp", "721": "snail", "722": "periwinkle", "723": "oyster",
  "734": "woodskip", "775": "glacierfish", "795": "void-salmon", "796": "slimejack", "798": "midnight-squid",
  "799": "spook-fish", "800": "blobfish", "836": "stingray", "837": "lionfish", "838": "blue-discus",
  "898": "son-of-crimsonfish", "899": "ms-angler", "900": "legend-2", "901": "radioactive-carp",
  "902": "glacierfish-jr", "Goby": "goby",
};
const SAVE_BUNDLE_MAP = {
  "0": "spring-crops-bundle", "1": "summer-crops-bundle", "2": "fall-crops-bundle",
  "3": "quality-crops-bundle", "4": "animal-bundle", "5": "artisan-bundle",
  "6": "river-fish-bundle", "7": "lake-fish-bundle", "8": "ocean-fish-bundle",
  "9": "night-fishing-bundle", "10": "crab-pot-bundle", "11": "specialty-fish-bundle",
  "13": "spring-foraging-bundle", "14": "summer-foraging-bundle", "15": "fall-foraging-bundle",
  "16": "winter-foraging-bundle", "17": "construction-bundle", "19": "exotic-foraging-bundle",
  "20": "blacksmiths-bundle", "21": "geologists-bundle", "22": "adventurers-bundle",
  "23": "2-500-bundle", "24": "5-000-bundle", "25": "10-000-bundle", "26": "25-000-bundle",
  "31": "chefs-bundle", "32": "dye-bundle", "33": "field-research-bundle",
  "34": "fodder-bundle", "35": "enchanters-bundle", "36": "the-missing-bundle",
};
const SAVE_BOOK_MAP = {
  Book_PriceCatalogue: "book-price-catalogue",
  Book_Marlon: "book-mapping-cave-systems",
  Book_Speed: "book-way-of-the-wind-1",
  Book_Speed2: "book-way-of-the-wind-2",
  Book_Void: "book-monster-compendium",
  Book_Friendship: "book-friendship-101",
  Book_Trash: "book-alleyway-buffet",
  Book_Defense: "book-jack-be-nimble",
  Book_Woodcutting: "book-woodys-secret",
  Book_QueenOfSauce: "book-queen-of-sauce",
  Book_Roe: "book-jewels-of-the-sea",
  Book_Bombs: "book-dwarvish-safety-manual",
  Book_Crabbing: "book-the-art-o-crabbing",
  Book_Diamonds: "book-the-diamond-hunter",
  Book_Mystery: "book-book-of-mysteries",
  Book_Horse: "book-horse-the-book",
  Book_Artifact: "book-treasure-appraisal",
  Book_Grass: "book-ol-slitherlegs",
  Book_AnimalCatalogue: "book-animal-catalogue",
};
const SAVE_MUSEUM_MAP = {
  /* 41 件古物 */
  "96": "矮人卷轴 I", "97": "矮人卷轴 II", "98": "矮人卷轴 III", "99": "矮人卷轴 IV",
  "100": "有缺口的土罐", "101": "箭头", "103": "古代玩偶", "104": "精灵珠宝",
  "105": "咀嚼洁齿棒", "106": "装饰用扇子", "108": "稀有圆盘", "109": "古剑",
  "110": "生锈的汤匙", "111": "生锈的靴刺", "112": "生锈的齿轮", "113": "鸡雕像",
  "114": "古代种子", "115": "史前工具", "116": "干海星", "117": "锚",
  "118": "玻璃碎片", "119": "骨笛", "120": "史前手斧", "121": "矮人头盔",
  "122": "矮人小工具", "123": "古代鼓", "124": "黄金面具", "125": "黄金遗物",
  "126": "诡异玩偶（绿）", "127": "诡异玩偶（黄）", "579": "史前肩胛骨", "580": "史前胫骨",
  "581": "史前头骨", "582": "手部骨骼", "583": "史前肋骨", "584": "史前脊骨",
  "585": "尾部骨骼", "586": "鹦鹉螺化石", "587": "两栖动物化石", "588": "棕榈化石",
  "589": "三叶虫", "107": "恐龙蛋",
  /* 53 件可捐赠矿物 */
  "60": "绿宝石", "62": "海蓝宝石", "64": "红宝石", "66": "紫水晶",
  "68": "黄水晶", "70": "翡翠", "72": "钻石", "74": "五彩碎片",
  "80": "石英", "82": "火水晶", "84": "泪晶", "86": "地晶",
  "538": "透闪石", "539": "黑方石", "540": "重晶石", "541": "青泥石",
  "542": "方解石", "543": "白云石", "544": "硅钙石", "545": "氟磷灰石",
  "546": "杰明石", "547": "日光榴石", "548": "绿水镍矿", "549": "铁铅矿",
  "550": "蓝晶石", "551": "酸性月岩", "552": "孔雀石", "553": "柱星叶石",
  "554": "柠檬石", "555": "新硅钙石", "556": "雌黄", "557": "石化史莱姆",
  "558": "雷公蛋", "559": "黄铁矿", "560": "海洋石", "561": "幽灵水晶",
  "562": "虎眼石", "563": "碧玉", "564": "猫眼石", "565": "赤红猫眼石",
  "566": "天青石", "567": "大理石", "568": "沙岩", "569": "花岗岩",
  "570": "玄武岩", "571": "石灰石", "572": "皂石", "573": "赤铁矿",
  "574": "泥石", "575": "黑曜石", "576": "板岩", "577": "精灵石",
  "578": "陶瓷碎片",
};
const SAVE_COOKING_MAP = {
  "194": "fried-egg", "195": "omelet", "196": "salad", "197": "cheese-cauliflower",
  "198": "baked-fish", "199": "parsnip-soup", "200": "vegetable-medley", "201": "complete-breakfast",
  "202": "fried-calamari", "203": "strange-bun", "204": "lucky-lunch", "205": "fried-mushroom",
  "206": "pizza", "207": "bean-hotpot", "208": "glazed-yams", "209": "carp-surprise",
  "210": "hashbrowns", "211": "pancakes", "212": "salmon-dinner", "213": "fish-taco",
  "214": "crispy-bass", "215": "pepper-poppers", "216": "bread", "218": "tom-kha-soup",
  "219": "trout-soup", "220": "chocolate-cake", "221": "pink-cake", "222": "rhubarb-pie",
  "223": "cookie", "224": "spaghetti", "225": "fried-eel", "226": "spicy-eel",
  "227": "sashimi", "228": "maki-roll", "229": "tortilla", "230": "red-plate",
  "231": "eggplant-parmesan", "232": "rice-pudding", "233": "ice-cream", "234": "blueberry-tart",
  "235": "autumns-bounty", "236": "pumpkin-soup", "237": "super-meal", "238": "cranberry-sauce",
  "239": "stuffing", "240": "farmers-lunch", "241": "survival-burger", "242": "dish-o-the-sea",
  "243": "miners-treat", "244": "roots-platter", "253": "triple-shot-espresso", "265": "seafoam-pudding",
  "456": "algae-soup", "457": "pale-broth", "604": "plum-pudding", "605": "artichoke-dip",
  "606": "stir-fry", "607": "roasted-hazelnuts", "608": "pumpkin-pie", "609": "radish-salad",
  "610": "fruit-salad", "611": "blackberry-cobbler", "612": "cranberry-candy", "618": "bruschetta",
  "648": "coleslaw", "649": "fiddlehead-risotto", "651": "poppyseed-muffin", "727": "chowder",
  "728": "lobster-bisque", "729": "escargot", "730": "fish-stew", "731": "maple-bar",
  "732": "crab-cakes", "733": "shrimp-cocktail", "903": "ginger-ale", "904": "banana-pudding",
  "905": "mango-sticky-rice", "906": "poi", "907": "tropical-curry", "921": "squid-ink-ravioli",
  "MossSoup": "moss-soup",
};
const SAVE_ACHIEVEMENT_MAP = {
  "0": "greenhorn", "1": "cowpoke", "2": "homesteader", "3": "millionaire",
  "4": "legend-achievement", "5": "a-complete-collection", "6": "a-new-friend", "7": "best-friends",
  "9": "the-beloved-farmer", "11": "cliques", "12": "networking", "13": "popular",
  "15": "cook", "16": "sous-chef", "17": "gourmet-chef", "18": "moving-up",
  "19": "living-large", "20": "diy", "21": "artisan", "22": "master-craft",
  "24": "fisherman", "25": "ol-mariner", "26": "master-angler", "27": "mother-catch",
  "28": "treasure-trove", "29": "gofer", "30": "a-big-help", "31": "polyculture",
  "32": "monoculture", "34": "full-shipment", "35": "well-read", "36": "two-thumbs-up",
  "37": "blue-ribbon", "38": "an-unforgettable-soup", "39": "good-neighbors", "40": "a-distant-shore",
  "41": "danger-in-the-deep-achievement", "42": "infinite-power", "44": "perfection",
};
const SAVE_MASTERY_MAP = {
  mastery_0: "mastery-farming",
  mastery_1: "mastery-fishing",
  mastery_2: "mastery-foraging",
  mastery_3: "mastery-mining",
  mastery_4: "mastery-combat",
};
const SAVE_SEASON_MAP = { spring: "春", summer: "夏", fall: "秋", winter: "冬" };
const PERFECTION_KEY = "xlg.perfection.v1";
function readPerfectionMeta() {
  try {
    const raw = localStorage.getItem(PERFECTION_KEY);
    const obj = raw ? JSON.parse(raw) : null;
    return obj && typeof obj === "object" ? obj : null;
  } catch (err) { return null; }
}
function writePerfectionMeta(obj) {
  try {
    if (!obj) localStorage.removeItem(PERFECTION_KEY);
    else localStorage.setItem(PERFECTION_KEY, JSON.stringify(obj));
  } catch (err) { /* 忽略 */ }
}
const SAVE_CRAFT_ALIAS = {
  "wild-seeds-sp": "spring-seeds",
  "wild-seeds-su": "summer-seeds",
  "wild-seeds-fa": "fall-seeds",
  "wild-seeds-wi": "winter-seeds",
  "oil-of-garlic": "oil-of-garlic",
  "jack-o-lantern": "jack-o-lantern",
  "mini-jukebox": "mini-jukebox",
  "mini-obelisk": "mini-obelisk",
  "mini-shipping-bin": "mini-shipping-bin",
  "mini-forge": "mini-forge",
};
const SAVE_SLAYER_GOALS = [
  { need: 1000, names: ["Green Slime", "Frost Jelly", "Sludge", "Tiger Slime"] },
  { need: 150,  names: ["Shadow Guy", "Shadow Shaman", "Shadow Brute", "Shadow Sniper"] },
  { need: 200,  names: ["Bat", "Frost Bat", "Lava Bat", "Iridium Bat"] },
  { need: 50,   names: ["Skeleton", "Skeleton Mage"] },
  { need: 80,   names: ["Bug", "Fly", "Grub", "Mutant Fly", "Mutant Grub"] },
  { need: 30,   names: ["Duggy", "Magma Duggy"] },
  { need: 500,  names: ["Dust Spirit"] },
  { need: 60,   names: ["Rock Crab", "Lava Crab", "Iridium Crab"] },
  { need: 100,  names: ["Mummy"] },
  { need: 50,   names: ["Pepper Rex"] },
  { need: 250,  names: ["Serpent", "Royal Serpent"] },
  { need: 150,  names: ["Magma Sprite", "Magma Sparker"] },
];
const SAVE_STARDROP_MAILS = ["CF_Fair", "CF_Fish", "CF_Mines", "CF_Sewer", "CF_Spouse", "CF_Statue", "museumComplete"];
const SAVE_OBELISK_TYPES = ["Earth Obelisk", "Water Obelisk", "Desert Obelisk", "Island Obelisk"];

function saveSlug(s) {
  return String(s || "").toLowerCase().replace(/['’]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}
function xmlTagText(xml, tag) {
  const m = new RegExp("<" + tag + ">([^<]*)</" + tag + ">").exec(xml);
  return m ? m[1].trim() : "";
}
function xmlBlock(xml, tag) {
  const startRe = new RegExp("<" + tag + "(?:\\s[^>]*)?>");
  const m = startRe.exec(xml);
  if (!m) return "";
  const endTag = "</" + tag + ">";
  const endIdx = xml.indexOf(endTag, m.index + m[0].length);
  return endIdx >= 0 ? xml.slice(m.index + m[0].length, endIdx) : "";
}
function parseStardewSaveXml(xmlText) {
  if (typeof xmlText !== "string" || !xmlText.trim()) {
    return { ok: false, reason: "文件内容为空" };
  }
  if (!/<SaveGame[\s>]|<Farmer[\s>]/.test(xmlText)) {
    return { ok: false, reason: "不是有效的星露谷物语 PC 存档 XML（未找到 <SaveGame> 根节点）" };
  }
  const playerXml = xmlBlock(xmlText, "player") || xmlText;
  const farmer = xmlTagText(playerXml, "name") || "农夫";
  const farmName = xmlTagText(playerXml, "farmName") || "星露谷";
  const seasonRaw = (xmlTagText(xmlText, "currentSeason") || "").toLowerCase();
  const season = SAVE_SEASON_MAP[seasonRaw] || "";
  const day = Number(xmlTagText(xmlText, "dayOfMonth")) || 0;
  const year = Number(xmlTagText(xmlText, "year")) || 0;
  const walnutsFound = Number(xmlTagText(xmlText, "goldenWalnutsFound")) || 0;

  /* 1. 技能职业 */
  const profBlock = xmlBlock(playerXml, "professions");
  const profIds = new Set();
  for (const m of profBlock.matchAll(/<int>(\d+)<\/int>/g)) profIds.add(Number(m[1]));
  const profs = {
    rancher: profIds.has(0),
    tiller: profIds.has(1),
    artisan: profIds.has(4),
    fishProf: profIds.has(8) ? "angler" : (profIds.has(6) ? "fisher" : "none"),
    tapper: profIds.has(14),
    blacksmith: profIds.has(20),
    gemologist: profIds.has(23),
  };

  /* 2. 图鉴与成就进度（钓鱼 / 料理 / 打造 / 成就 / 书籍 / 金核桃 / 精通 / 公会刷怪 / 秘密纸条 / 星之果实与钱包 / 全出货） */
  const checklist = { fishing: {}, cooking: {}, crafting: {}, achievements: {}, books: {}, walnuts: {}, mastery: {}, slayer: {}, notes: {}, wallet: {}, shipping: {} };

  /* 钓鱼：<fishCaught><item><key><string>(O)163</string></key>（兼容 1.5 <int>163</int>） */
  const fishBlock = xmlBlock(playerXml, "fishCaught");
  for (const m of fishBlock.matchAll(/<key>\s*(?:<string>|<int>)([^<]+)(?:<\/string>|<\/int>)\s*<\/key>/g)) {
    const rawKey = m[1].replace(/^\(O\)/, "").trim();
    const fid = SAVE_FISH_MAP[rawKey];
    if (fid) checklist.fishing[fid] = true;
  }

  /* 料理：<recipesCooked> 存物品 ID（194 / MossSoup，兼容 1.5 <int> 与英文菜名兜底） */
  const cookIdSet = new Set(COOKING.map((c) => c.id));
  const cookBlock = xmlBlock(playerXml, "recipesCooked");
  for (const m of cookBlock.matchAll(/<item>\s*<key>\s*(?:<string>|<int>)([^<]+)(?:<\/string>|<\/int>)\s*<\/key>\s*<value>\s*<int>(\d+)<\/int>\s*<\/value>\s*<\/item>/g)) {
    if (Number(m[2]) <= 0) continue;
    const rawKey = m[1].replace(/^\(O\)/, "").trim();
    const cid = SAVE_COOKING_MAP[rawKey] || (cookIdSet.has(saveSlug(rawKey)) ? saveSlug(rawKey) : "");
    if (cid) checklist.cooking[cid] = true;
  }

  /* 打造：<craftingRecipes>（value > 0 表示已打造至少一次，含英文别名兜底） */
  const craftIdSet = new Set(CRAFTING.map((c) => c.id));
  const craftBlock = xmlBlock(playerXml, "craftingRecipes");
  for (const m of craftBlock.matchAll(/<item>\s*<key>\s*<string>([^<]+)<\/string>\s*<\/key>\s*<value>\s*<int>(\d+)<\/int>\s*<\/value>\s*<\/item>/g)) {
    if (Number(m[2]) <= 0) continue;
    const slug = saveSlug(m[1]);
    const cid = craftIdSet.has(slug) ? slug : (SAVE_CRAFT_ALIAS[slug] && craftIdSet.has(SAVE_CRAFT_ALIAS[slug]) ? SAVE_CRAFT_ALIAS[slug] : "");
    if (cid) checklist.crafting[cid] = true;
  }

  /* 成就：<player><achievements><int>N</int> */
  const achBlock = xmlBlock(playerXml, "achievements");
  for (const m of achBlock.matchAll(/<int>(\d+)<\/int>/g)) {
    const aid = SAVE_ACHIEVEMENT_MAP[m[1]];
    if (aid) checklist.achievements[aid] = true;
  }

  /* 秘密纸条 & 姜岛日记残页：<secretNotesSeen><int>1..25 / 1001..1011</int> */
  const notesBlock = xmlBlock(playerXml, "secretNotesSeen");
  for (const m of notesBlock.matchAll(/<int>(\d+)<\/int>/g)) {
    const num = Number(m[1]);
    if (num >= 1 && num <= 25) checklist.notes["sn-" + num] = true;
    else if (num >= 1001 && num <= 1011) checklist.notes["js-" + (num - 1000)] = true;
  }

  /* 1.6 书籍与精通：<stats><Values> 与 <mailReceived> */
  const statsBlock = xmlBlock(playerXml, "stats");
  for (const m of statsBlock.matchAll(/<key>\s*<string>([^<]+)<\/string>\s*<\/key>\s*<value>\s*(?:<unsignedInt>|<int>)(\d+)(?:<\/unsignedInt>|<\/int>)/g)) {
    if (Number(m[2]) <= 0) continue;
    const k = m[1].trim();
    if (SAVE_BOOK_MAP[k]) checklist.books[SAVE_BOOK_MAP[k]] = true;
    if (SAVE_MASTERY_MAP[k]) checklist.mastery[SAVE_MASTERY_MAP[k]] = true;
  }
  const mailSet = new Set();
  const mailBlock = xmlBlock(playerXml, "mailReceived");
  for (const m of mailBlock.matchAll(/<string>([^<]+)<\/string>/g)) {
    const rawMail = m[1].trim();
    mailSet.add(rawMail);
    const k = rawMail.replace(/^Read(?=Book_)/, "");
    if (SAVE_BOOK_MAP[k]) checklist.books[SAVE_BOOK_MAP[k]] = true;
  }

  /* 2.5 姜岛金核桃逐点识别（<collectedNutTracker> + <limitedNutDrops> + 130 颗全齐兜底） */
  const nutSet = new Set();
  const nutBlock = xmlBlock(xmlText, "collectedNutTracker");
  for (const m of nutBlock.matchAll(/<string>([^<]+)<\/string>/g)) nutSet.add(m[1].trim());
  const dropCounts = {};
  const dropBlock = xmlBlock(xmlText, "limitedNutDrops");
  for (const m of dropBlock.matchAll(/<item>\s*<key>\s*<string>([^<]+)<\/string>\s*<\/key>\s*<value>\s*<int>(\d+)<\/int>\s*<\/value>\s*<\/item>/g)) {
    dropCounts[m[1].trim()] = Number(m[2]) || 0;
  }
  if (walnutsFound >= 130) {
    WALNUTS.forEach((w) => { checklist.walnuts[w.id] = true; });
  } else {
    if (nutSet.has("Bush_IslandEast_17_37")) checklist.walnuts["wn-east-bush"] = true;
    if (nutSet.has("TreeNut")) checklist.walnuts["wn-east-leo-tree"] = true;
    if (nutSet.has("BananaShrine")) checklist.walnuts["wn-east-banana"] = true;
    if (nutSet.has("IslandShrine")) checklist.walnuts["wn-east-gems"] = true;
    if (nutSet.has("Mermaid")) checklist.walnuts["wn-south-mermaid"] = true;
    if ((dropCounts.Darts || 0) >= 3) checklist.walnuts["wn-south-darts"] = true;
    if (nutSet.has("TreeNutShot")) checklist.walnuts["wn-north-slingshot"] = true;
    if (nutSet.has("IslandWestCavePuzzle")) checklist.walnuts["wn-west-crystal"] = true;
    if (nutSet.has("WhackAMole")) checklist.walnuts["wn-west-mole"] = true;
    if (nutSet.has("IslandGourmand1") && nutSet.has("IslandGourmand2") && nutSet.has("IslandGourmand3")) {
      checklist.walnuts["wn-west-frog"] = true;
    }
    if (mailSet.has("birdieQuestFinished") || nutSet.has("Birdie")) checklist.walnuts["wn-west-birdie"] = true;
    if ((dropCounts.IslandFarming || 0) >= 5) checklist.walnuts["wn-west-harvest"] = true;
    if ((dropCounts.MusselNode || 0) >= 5) checklist.walnuts["wn-west-mussel"] = true;
    if ((dropCounts.VolcanoMining || 0) >= 5) checklist.walnuts["wn-volcano-mine"] = true;
    if ((dropCounts.VolcanoMonsterDrop || 0) >= 5) checklist.walnuts["wn-volcano-combat"] = true;
    if ((dropCounts.VolcanoBarrel || 0) >= 5) checklist.walnuts["wn-volcano-crates"] = true;
    if ((dropCounts.IslandFishing || 0) >= 5) checklist.walnuts["wn-misc-fishing"] = true;
    if (mailSet.has("goldenCoconutCracked") || (dropCounts.GoldenCoconut || 0) >= 1) {
      checklist.walnuts["wn-misc-coconut"] = true;
    }
  }

  /* 3. 社区中心收集包：<GameLocation xsi:type="CommunityCenter">...<bundles> + 混搭包检测 */
  const bundle = {};
  const bundleDataBlock = xmlBlock(xmlText, "bundleData");
  const remixedBundles = /Sticky|Wild Medicine|Rare Crops|Fish Farmer|Brewer's|Treasure Hunter|Engineer's|Children's|Forager's|Home Cook|Master Fisher/i.test(bundleDataBlock);
  const ccMatch = /<GameLocation[^>]*xsi:type="CommunityCenter"[^>]*>([\s\S]*?)<\/GameLocation>/.exec(xmlText);
  if (ccMatch) {
    const bundlesBlock = xmlBlock(ccMatch[1], "bundles");
    for (const m of bundlesBlock.matchAll(/<item>\s*<key>\s*<int>(\d+)<\/int>\s*<\/key>\s*<value>\s*<ArrayOfBoolean>([\s\S]*?)<\/ArrayOfBoolean>\s*<\/value>\s*<\/item>/g)) {
      const bid = SAVE_BUNDLE_MAP[m[1]];
      if (!bid) continue;
      const bObj = BUNDLES.find((x) => x.id === bid);
      const maxSlots = bObj ? bundleSlotCount(bObj) : 0;
      const slots = [];
      let idx = 0;
      for (const bm of m[2].matchAll(/<boolean>(true|false)<\/boolean>/g)) {
        if (bm[1] === "true" && idx < maxSlots) slots.push(idx);
        idx++;
      }
      if (slots.length) bundle[bid] = slots;
    }
  }

  /* 4. 博物馆捐赠：<GameLocation xsi:type="LibraryMuseum">...<museumPieces> */
  const museum = {};
  const musMatch = /<GameLocation[^>]*xsi:type="LibraryMuseum"[^>]*>([\s\S]*?)<\/GameLocation>/.exec(xmlText);
  if (musMatch) {
    const piecesBlock = xmlBlock(musMatch[1], "museumPieces");
    for (const m of piecesBlock.matchAll(/<value>\s*(?:<string>|<int>)([^<]+)(?:<\/string>|<\/int>)\s*<\/value>/g)) {
      const rawId = m[1].replace(/^\(O\)/, "").trim();
      const nm = SAVE_MUSEUM_MAP[rawId];
      if (nm) museum[nm] = true;
    }
  }

  /* 5. 1.6 齐先生完美度指标（出货 / 尖塔 / 黄金时钟 / 刷怪目标 / 挚友 / 农夫等级 / 星之果实与钱包） */
  const shipSidSet = new Set(SHIPPING_ITEMS.map((s) => s.sid));
  const shippedBlock = xmlBlock(playerXml, "basicShipped");
  let shippedCount = 0;
  for (const m of shippedBlock.matchAll(/<item>\s*<key>\s*(?:<string>|<int>)([^<]+)(?:<\/string>|<\/int>)\s*<\/key>\s*<value>\s*<int>(\d+)<\/int>\s*<\/value>\s*<\/item>/g)) {
    if (Number(m[2]) <= 0) continue;
    shippedCount++;
    const sid = m[1].replace(/^\(O\)/, "").trim();
    if (shipSidSet.has(sid)) checklist.shipping[sid] = true;
  }
  /* 同步 7 颗星之果实与 11 件钱包永久物品 */
  WALLET_ITEMS.forEach((w) => {
    if (w.mail && mailSet.has(w.mail)) checklist.wallet[w.id] = true;
    else if (w.flag && xmlTagText(playerXml, w.flag).toLowerCase() === "true") checklist.wallet[w.id] = true;
  });
  const farmMatch = /<GameLocation[^>]*xsi:type="Farm"[^>]*>([\s\S]*?)<\/GameLocation>/.exec(xmlText);
  const obeliskSet = new Set();
  let goldenClock = false;
  if (farmMatch) {
    for (const m of farmMatch[1].matchAll(/<buildingType>([^<]+)<\/buildingType>/g)) {
      const bt = m[1].trim();
      if (SAVE_OBELISK_TYPES.indexOf(bt) >= 0) obeliskSet.add(bt);
      if (bt === "Gold Clock") goldenClock = true;
    }
  }
  const killCounts = {};
  const killBlock = xmlBlock(statsBlock, "specificMonstersKilled");
  for (const m of killBlock.matchAll(/<item>\s*<key>\s*<string>([^<]+)<\/string>\s*<\/key>\s*<value>\s*<int>(\d+)<\/int>\s*<\/value>\s*<\/item>/g)) {
    killCounts[m[1].trim()] = Number(m[2]) || 0;
  }
  let slayerDone = 0;
  for (let i = 0; i < SLAYER_GOALS.length; i++) {
    const g = SLAYER_GOALS[i];
    const sum = g.monsters.reduce((s, nm) => s + (killCounts[nm] || 0), 0);
    if (sum >= g.need) {
      slayerDone++;
      checklist.slayer[g.id] = true;
    }
  }
  const friendBlock = xmlBlock(playerXml, "friendshipData");
  let greatFriends = 0;
  const npcByEng = new Map();
  NPCS.forEach((n) => {
    if (!NPC_SCHEDULES[n.id]) return;
    const key = n.id === "rasmodius" ? "wizard" : n.id;
    npcByEng.set(key, n);
  });
  const friendPts = new Map();
  for (const m of friendBlock.matchAll(/<item>\s*<key>\s*<string>([^<]+)<\/string>\s*<\/key>\s*<value>\s*<Friendship>[\s\S]*?<Points>(\d+)<\/Points>[\s\S]*?<\/Friendship>\s*<\/value>\s*<\/item>/g)) {
    const k = m[1].trim().toLowerCase();
    const pts = Number(m[2]) || 0;
    friendPts.set(k, pts);
    if (pts >= 2000) greatFriends++;
  }
  const unmaxedFriends = [];
  npcByEng.forEach((n, engKey) => {
    const pts = friendPts.get(engKey) || 0;
    const needHearts = n.marriageable ? 8 : 10;
    const hearts = Math.floor(pts / 250);
    if (hearts < needHearts) {
      unmaxedFriends.push({ id: n.id, name: n.name, hearts, needHearts });
    }
  });
  unmaxedFriends.sort((a, b) => (b.hearts / b.needHearts) - (a.hearts / a.needHearts));
  const lvSum = ["farmingLevel", "fishingLevel", "foragingLevel", "miningLevel", "combatLevel"]
    .reduce((s, tag) => s + Math.min(10, Number(xmlTagText(playerXml, tag)) || 0), 0);
  const farmerLevel = Math.min(25, Math.floor(lvSum / 2));
  const stardrops = SAVE_STARDROP_MAILS.filter((k) => mailSet.has(k)).length;
  const perfection = {
    farmer,
    farmName,
    year,
    season,
    day,
    shipped: Math.min(SHIPPING_ITEMS.length, shippedCount),
    obelisks: obeliskSet.size,
    goldenClock,
    slayerDone,
    greatFriends: Math.min(34, greatFriends),
    unmaxedFriends: unmaxedFriends.slice(0, 12),
    farmerLevel,
    stardrops,
    walnutsFound: Math.min(130, walnutsFound),
  };

  return {
    ok: true,
    reason: "",
    meta: { farmer, farmName, year, season, day, walnutsFound, remixedBundles },
    bundle: bundle,
    museum: museum,
    checklist: checklist,
    profs: profs,
    perfection: perfection,
    counts: {
      bundleSlots: Object.values(bundle).reduce((s, a) => s + a.length, 0),
      museum: Object.keys(museum).length,
      fishing: Object.keys(checklist.fishing).length,
      cooking: Object.keys(checklist.cooking).length,
      crafting: Object.keys(checklist.crafting).length,
      achievements: Object.keys(checklist.achievements).length,
      books: Object.keys(checklist.books).length,
      walnuts: Object.keys(checklist.walnuts).length,
      mastery: Object.keys(checklist.mastery).length,
    },
  };
}

function applyStardewSaveXml(xmlText) {
  const parsed = parseStardewSaveXml(xmlText);
  if (!parsed.ok) return parsed;

  /* 1. 并集合并收集包、博物馆与 7 类图鉴/成就进度 */
  const added = mergeProgress(parsed.bundle, parsed.museum, parsed.checklist);

  /* 2. 保存 1.6 完美度追踪快照 */
  if (parsed.perfection) writePerfectionMeta(parsed.perfection);

  /* 3. 同步存档中的技能职业 */
  const p = parsed.profs;
  state.profRancher = !!p.rancher;
  state.artisanProf = !!p.artisan;
  state.cropProf = p.artisan ? "artisan" : (p.tiller ? "tiller" : "none");
  state.artisanFishProf = p.fishProf || "none";
  state.artisanTapper = !!p.tapper;
  state.profBlacksmith = !!p.blacksmith;
  state.profGemologist = !!p.gemologist;
  saveProfsFromState();

  /* 4. 同步存档当前季节到「本季清单」与「日历」 */
  if (parsed.meta.season) {
    state.dashSeason = parsed.meta.season;
    state.calSeason = parsed.meta.season;
    writeSetting(DASH_SEASON_KEY, parsed.meta.season);
    writeSetting(CAL_SEASON_KEY, parsed.meta.season);
    applySeasonFx(state.seasonFx, parsed.meta.season);
  }

  return { ok: true, reason: "", meta: parsed.meta, counts: parsed.counts, perfection: parsed.perfection, added: added };
}

let saveImportNotice = "";
function saveXmlImporterNode(onDone) {
  const box = document.createElement("div");
  box.className = "save-import-box";

  const tip = document.createElement("p");
  tip.className = "progress-note";
  tip.textContent = "纯本地解析，不上传服务器。Windows：在文件框地址栏粘贴 %AppData%\\StardewValley\\Saves 回车，进农场文件夹选与文件夹同名的无后缀主存档文件。";

  const row = document.createElement("div");
  row.className = "progress-actions";

  const file = document.createElement("input");
  file.type = "file";
  file.className = "progress-file";
  file.setAttribute("aria-label", "选择星露谷物语 PC 存档文件");

  const status = document.createElement("span");
  status.className = "progress-status";
  status.textContent = saveImportNotice;
  const say = (msg) => { saveImportNotice = msg; status.textContent = msg; };

  file.addEventListener("change", () => {
    const f = file.files && file.files[0];
    if (!f) return;
    if (typeof FileReader === "undefined") { say("当前环境不支持读取本地文件"); return; }
    try {
      const fr = new FileReader();
      fr.onload = () => {
        const res = applyStardewSaveXml(String(fr.result || ""));
        if (!res.ok) {
          say("存档解析失败：" + res.reason + "（本机进度未改动）");
          return;
        }
        const m = res.meta;
        const dateStr = m.year && m.season && m.day ? `第 ${m.year} 年${m.season}季 ${m.day} 日` : (m.season ? m.season + "季" : "");
        const c = res.counts;
        say(`已导入「${m.farmer} · ${m.farmName}农场${dateStr ? " · " + dateStr : ""}」：收集包 ${c.bundleSlots} 格、博物馆 ${c.museum} 件、鱼 ${c.fishing} 种、料理 ${c.cooking} 道、打造 ${c.crafting} 项、成就 ${c.achievements} 项、书籍 ${c.books} 本、精通 ${c.mastery} 项，并已同步职业与当前季节` +
          (m.walnutsFound ? `（存档累计金核桃 ${m.walnutsFound} 颗）` : "") +
          (m.remixedBundles ? "（检测到混搭收集包，可在收集包页切换混搭视图）" : ""));
        if (typeof onDone === "function") onDone();
      };
      fr.onerror = () => say("存档文件读取失败");
      fr.readAsText(f);
    } catch (err) {
      say("存档文件读取失败");
    }
  });

  row.appendChild(file);
  row.appendChild(status);
  box.appendChild(tip);
  box.appendChild(row);
  return box;
}

/* 上一次操作的回执。存成模块级变量是为了**跨重渲染保留**：
 * 导入成功要重渲染整个模块，就地写在 DOM 里的话那句回执会跟着被清掉。 */
let progressNotice = "";

function resetAllProgress() {
  writeBundleProgress({});
  writeMuseum({});
  writeChecklist({});
  writePerfectionMeta(null);
  writeMemo("");
  state.cropProf = "none";
  state.profRancher = false;
  state.artisanProf = false;
  state.artisanFishProf = "none";
  state.artisanTapper = false;
  state.profBlacksmith = false;
  state.profGemologist = false;
  saveProfsFromState();
  saveImportNotice = "";
  return true;
}

/* 「导出 / 导入 / 重置」控件。收集包与博物馆共用一份（进度本来就是一份文件里的两半），
 * 但两个模块各挂一套，用户在哪个模块里都能直接导。
 * 导入面板**就地展开**、不弹窗：弹窗会盖住进度本身，用户没法核对到底导入了什么。
 * 返回 { buttons, panel } 两块由调用方分别摆放——面板要独占整行，交给 appendChild
 * 的先后顺序去凑位置太脆（第一版就把面板排到了按钮上面）。 */
function progressActions(onDone, opts) {
  const wrap = document.createElement("span");
  wrap.className = "progress-actions";

  const status = document.createElement("span");
  status.className = "progress-status";
  status.textContent = progressNotice;
  const say = (msg) => { progressNotice = msg; status.textContent = msg; };

  const mkBtn = (label, title) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "progress-btn";
    b.textContent = label;
    if (title) b.title = title;
    return b;
  };

  const exportBtn = mkBtn("导出进度", "下载一份 JSON，含收集包与博物馆进度");
  exportBtn.addEventListener("click", () => {
    say(downloadProgressFile() ? "已下载进度文件" : "当前环境不支持下载，请改用「复制进度」");
  });

  const copyBtn = mkBtn("复制进度", "把进度 JSON 复制到剪贴板（手机上比下载文件顺手）");
  copyBtn.addEventListener("click", () => {
    copyProgressToClipboard().then((ok) => {
      say(ok ? "已复制到剪贴板" : "复制失败，请改用「导出进度」下载文件");
    });
  });

  const importBtn = mkBtn("导入进度", "从文件或粘贴的文本恢复进度（并集合并）");

  const panel = document.createElement("div");
  panel.className = "progress-import";
  panel.hidden = true;

  const file = document.createElement("input");
  file.type = "file";
  file.accept = ".json,application/json";
  file.className = "progress-file";

  const ta = document.createElement("textarea");
  ta.className = "progress-text";
  ta.rows = 3;
  ta.placeholder = "或把导出的 JSON 粘贴到这里";

  const note = document.createElement("p");
  note.className = "progress-note";
  note.textContent = "导入按「并集」合并：两边已勾选的都保留，不会覆盖本机已有进度。";

  const confirmBtn = mkBtn("确认导入");
  confirmBtn.addEventListener("click", () => doImport(ta.value));

  file.addEventListener("change", () => {
    const f = file.files && file.files[0];
    if (!f) return;
    if (typeof FileReader === "undefined") { say("当前环境不支持读取文件，请改用粘贴"); return; }
    try {
      const fr = new FileReader();
      fr.onload = () => doImport(String(fr.result));
      fr.onerror = () => say("文件读取失败");
      fr.readAsText(f);
    } catch (err) {
      say("文件读取失败");
    }
  });

  function doImport(text) {
    const res = applyProgressText(text);
    if (!res.ok) {
      /* 关键：失败时本机进度一个字节都没动，这句要写清楚，否则用户会以为数据被弄坏了 */
      say("导入失败：" + res.reason + "（本机进度未改动）");
      return;
    }
    ta.value = "";
    say("导入完成：新增 " + res.added.addedSlots + " 个收集包格、" + res.added.addedDonations + " 件捐赠、" + res.added.addedChecks + " 项图鉴进度");
    if (typeof onDone === "function") onDone();
  }

  importBtn.addEventListener("click", () => {
    panel.hidden = !panel.hidden;
    if (!panel.hidden && typeof ta.focus === "function") ta.focus();
  });

  panel.appendChild(file);
  panel.appendChild(ta);
  panel.appendChild(confirmBtn);
  panel.appendChild(note);
  wrap.appendChild(exportBtn);
  wrap.appendChild(copyBtn);
  wrap.appendChild(importBtn);

  if (opts && opts.allowReset) {
    const resetBtn = mkBtn("重置全部进度", "清空本机保存的收集包、博物馆、图鉴进度与技能职业（保留外观主题）");
    resetBtn.className = "progress-btn progress-btn-danger";
    const confirmResetBtn = mkBtn("确认清空", "点击后立即清空全部已保存进度");
    confirmResetBtn.className = "progress-btn progress-btn-danger is-confirm";
    confirmResetBtn.hidden = true;
    const cancelResetBtn = mkBtn("取消");
    cancelResetBtn.hidden = true;

    resetBtn.addEventListener("click", () => {
      resetBtn.hidden = true;
      confirmResetBtn.hidden = false;
      cancelResetBtn.hidden = false;
      say("将清空 9 大收集进度与技能职业（不影响外观主题），请确认");
    });
    cancelResetBtn.addEventListener("click", () => {
      resetBtn.hidden = false;
      confirmResetBtn.hidden = true;
      cancelResetBtn.hidden = true;
      say("已取消重置");
    });
    confirmResetBtn.addEventListener("click", () => {
      resetAllProgress();
      say("已重置全部收集进度与技能职业");
      if (typeof onDone === "function") onDone();
    });
    wrap.appendChild(resetBtn);
    wrap.appendChild(confirmResetBtn);
    wrap.appendChild(cancelResetBtn);
  }

  wrap.appendChild(status);
  return { buttons: wrap, panel: panel };
}

function renderArtifacts() {
  const body = $("#body-artifacts");
  body.innerHTML = "";
  const list = state.artifactsTodo ? ARTIFACTS.filter((a) => !isDonated(a.name)) : ARTIFACTS;
  const total = updateModuleCount(SECTION.artifacts);
  setShown("artifacts", list.length, total);

  const donated = museumDonatedCount();
  const arfDonated = ARTIFACTS.filter((a) => isDonated(a.name)).length;
  const minDonated = MUSEUM_MINERALS.filter((n) => isDonated(n)).length;
  const all = MUSEUM_NAMES.length;
  const pct = all ? Math.round((donated / all) * 100) : 0;

  const bar = document.createElement("div");
  bar.className = "museum-bar";
  bar.innerHTML =
    `<div class="museum-progress"><div class="bundle-bar"><i style="width: ${pct}%"></i></div>` +
    `<span class="bundle-count">博物馆捐赠 ${donated} / ${all}（${pct}% · 古物 ${arfDonated}/${ARTIFACTS.length} · 矿物/恐龙蛋 ${minDonated}/${MUSEUM_MINERALS.length}）</span></div>` +
    `<div class="museum-rewards">` + MUSEUM_REWARDS.map((r) =>
      `<span class="chip${donated >= r.need ? " chip-buff" : " chip-plain"}">${donated >= r.need ? "已集齐 " : ""}${r.need} 件：${esc(r.reward)}</span>`
    ).join("") + `</div>`;
  body.appendChild(bar);

  const toolbar = document.createElement("div");
  toolbar.className = "toolbar";
  toolbar.appendChild(chipBar(
    [{ value: "all", label: "全部古物（" + ARTIFACTS.length + "）" }, { value: "todo", label: "只看未捐赠（" + (ARTIFACTS.length - arfDonated) + "）" }],
    state.artifactsTodo ? "todo" : "all",
    (v) => { state.artifactsTodo = (v === "todo"); renderArtifacts(); }
  ));
  body.appendChild(toolbar);

  const resetBtn = document.createElement("button");
  resetBtn.className = "bundle-reset";
  resetBtn.textContent = "清空捐赠进度";
  resetBtn.addEventListener("click", () => {
    writeMuseum({});
    renderArtifacts();
  });
  const row = document.createElement("div");
  row.className = "bundle-actions";
  const hint = document.createElement("p");
  hint.className = "bundle-hint";
  hint.textContent = "勾选表示已捐赠给博物馆（含 41 件古物 + 53 件矿物 + 恐龙蛋，共 95 件）。进度保存在本机浏览器。";
  row.appendChild(hint);
  const pa = progressActions(renderArtifacts);
  const museumBtns = document.createElement("span");
  museumBtns.className = "bundle-btn-group";
  museumBtns.appendChild(pa.buttons);
  museumBtns.appendChild(resetBtn);
  row.appendChild(museumBtns);
  row.appendChild(pa.panel);
  body.appendChild(row);
  const viewRow = document.createElement("div");
  viewRow.className = "toolbar";
  viewRow.appendChild(viewModeToggleBar(renderArtifacts));
  body.appendChild(viewRow);

  if (state.viewMode === "grid") {
    body.appendChild(renderCollectionWall(list, {
      isDoneFn: (a) => isDonated(a.name),
      subFn: (a) => `售价 ${a.sell} 金`,
      emptyText: state.artifactsTodo ? "全部古物均已捐赠完毕" : "暂无古物数据",
    }));
    return;
  }

  const grid = document.createElement("div");
  grid.className = "grid";
  grid.innerHTML = list.map((a) => {
    const on = isDonated(a.name);
    return `
      <div ${cardAttrs(a.id)}>
        ${itemIconHtml(a.id, a.name, GENERIC_ICON)}
        <h3>${esc(a.name)}</h3>
        <button class="bundle-item${on ? " is-done" : ""}" data-donate="${esc(a.name)}" role="checkbox" aria-checked="${on ? "true" : "false"}" title="标记已捐赠">
          <span class="bundle-box">${on ? "✔" : ""}</span><span class="bundle-item-text">${on ? "已捐赠" : "未捐赠"}</span>
        </button>
        <div class="foot">售价 <span class="gold-text">${a.sell}</span><br><span class="muted">${label("来源")}${esc(a.from)}</span></div>
      </div>`;
  }).join("") || emptyState(state.artifactsTodo ? "全部古物均已捐赠完毕" : "暂无古物数据");
  body.appendChild(grid);
}

/* ---- 事件 ---- */
function renderEvents() {
  const body = $("#body-events");
  body.innerHTML = "";
  const list = EVENTS.filter((e) =>
    (state.events === "全部" || e.type === state.events) &&
    matchPageQ(state.eventsQ, [e.name, e.npc, e.trigger, e.desc])
  );
  const total = updateModuleCount(SECTION.events);
  setShown("events", list.length, total);

  const toolbar = document.createElement("div");
  toolbar.className = "toolbar";
  toolbar.appendChild(chipBar(
    [{ value: "全部", label: "全部" }, { value: "随机事件", label: "随机事件" }, { value: "心事件", label: "心事件" }],
    state.events,
    (v) => { state.events = v; renderEvents(); }
  ));
  toolbar.appendChild(controlRow(pageFilterInput("eventsQ", "本页过滤事件名 / 村民 / 触发条件…", renderEvents)));
  body.appendChild(toolbar);

  const wrap = document.createElement("div");
  wrap.className = "list";
  wrap.innerHTML = list.map((e) => `
    <div class="list-item clickable" data-id="${esc(e.id)}" role="button" tabindex="0">
      <h3>${esc(e.name)} <span class="badge ${e.type === "随机事件" ? "gold" : "green"}">${esc(e.type)}</span></h3>
      <p class="desc">${esc(e.desc)}</p>
      ${e.trigger ? `<div class="kv"><span>触发：<b>${esc(e.trigger)}</b></span></div>` : ""}
    </div>`).join("") || emptyState("没有符合条件的事件");
  body.appendChild(wrap);
}

/* ---- 技能（等级解锁与职业选择） ----
 * 数据形态见 data.js 的 SKILLS 注释。渲染只做两件事：
 * ① 卡片列出「5 级二选一」的两个职业名——那是玩家最常问的；
 * ② 详情先按**等级**列配方（chip 可跳到打造/料理），再按**5 级分支**分组列 10 级职业。
 *
 * ⚠️ 10 级的四个职业**不能按出现顺序两两分组**：必须按数据里的 branch 字段归属，
 *    而 branch 是解析时从表格的**列号**读出来的（同一列的上方就是那个分支的 5 级职业）。
 *    这张表最容易错的地方就在这儿——按顺序配会在两个技能上悄悄错位。 */
function skillProfBlock(p) {
  return `
    <div class="prof">
      ${itemIconHtml(p.icon, p.name, GENERIC_ICON, "prof-icon")}
      <div class="prof-body">
        <h4>${esc(p.name)}${p.tier === 5 ? ` <span class="badge green">5 级</span>` : ""}</h4>
        ${(p.desc || []).map((d) => `<p>${esc(d)}</p>`).join("")}
        ${p.note ? `<p class="muted">${esc(p.note)}</p>` : ""}
      </div>
    </div>`;
}

function renderSkills() {
  const body = $("#body-skills");
  body.innerHTML = "";
  const total = updateModuleCount(SECTION.skills);
  setShown("skills", SKILLS.length, total);
  const grid = document.createElement("div");
  grid.className = "grid";
  grid.innerHTML = SKILLS.map((s) => {
    const lv5 = s.professions.filter((p) => p.tier === 5);
    const recipes = s.levels.reduce((n, l) => n + l.items.length, 0);
    return `
      <div ${cardAttrs(s.id)}>
        ${itemIconHtml(s.id, s.name, GENERIC_ICON, "icon-md")}
        <h3>${esc(s.name)}</h3>
        <div class="chip-list">${lv5.map((p) => `<span class="chip chip-machine">${esc(p.name)}</span>`).join("")}</div>
        <div class="foot"><span class="muted">${s.levels.length} 档配方 · 解锁 ${recipes} 项 · ${s.professions.length} 个职业</span></div>
      </div>`;
  }).join("") || emptyState("暂无技能数据");
  body.appendChild(grid);
}

/* ---- 地点（区域与场景） ----
 * 31 个区域，形态比别的模块杂得多：只有 9 页有信息框图，其余是纯散文。
 * 内容按散文渲染：首段当简介，章节首句当「相关方面」。
 *
 * 图片用 **96px 的 .icon-lg 图标位**——图源是游戏截图（小的 96×96，大的 2878×1536），
 * 塞进 48 格要除以 30 以上，基本看不清；建筑模块（同样是截图）走的也是这条路。
 * 入库前已按**整数倍**缩小到不超过 96（R83：`.icon-img` 挂着 pixelated，非整数比会丢行列）。
 * emoji 保留下来当**兜底**：图真的加载失败时显示它（R65，由 onerror 决定，不会常驻）。 */
function specialShopCardHtml(shop) {
  const rows = shop.items.map((it) => {
    const costMat = String(it.cost).replace(/\s*[×x]\d+.*$/, "").trim();
    const costHtml = NAME_INDEX.has(costMat)
      ? `${linkChip(costMat)}${esc(String(it.cost).slice(costMat.length))}`
      : esc(it.cost);
    return `
      <div class="dash-item">
        ${NAME_INDEX.has(it.get) ? linkChip(it.get) : `<span class="chip">${esc(it.get)}</span>`}
        <span class="badge brown">${costHtml}</span>
        <span class="dash-sub">${esc(it.when)}</span>
      </div>`;
  }).join("");
  return `
    <div class="card">
      <h3>${esc(shop.name)}</h3>
      <div class="meta">${esc(shop.where)}</div>
      <div class="dash-list" style="margin-top:8px">${rows}</div>
    </div>`;
}
function specialShopSection(matchId) {
  const matched = SPECIAL_SHOPS.filter((s) => s.id === matchId || s.locId === matchId);
  if (!matched.length) return "";
  return matched.map((shop) => {
    const rows = shop.items.map((it) => {
      const costMat = String(it.cost).replace(/\s*[×x]\d+.*$/, "").trim();
      const costHtml = NAME_INDEX.has(costMat)
        ? `${linkChip(costMat)}${esc(String(it.cost).slice(costMat.length))}`
        : esc(it.cost);
      return `
        <div class="dash-item">
          ${NAME_INDEX.has(it.get) ? linkChip(it.get) : `<span class="chip">${esc(it.get)}</span>`}
          <span class="badge brown">${costHtml}</span>
          <span class="dash-sub">${esc(it.when)}</span>
        </div>`;
    }).join("");
    return detailSection("特色兑换商店 · " + shop.name, `<p class="muted">${esc(shop.where)}</p><div class="dash-list">${rows}</div>`);
  }).join("");
}

function renderLocations() {
  const body = $("#body-locations");
  body.innerHTML = "";
  const isShop = !!state.locationsShopMode;
  const total = updateModuleCount(SECTION.locations);
  setShown("locations", isShop ? SPECIAL_SHOPS.length : LOCATIONS.length, total);

  const toolbar = document.createElement("div");
  toolbar.className = "toolbar";
  toolbar.appendChild(chipBar(
    [{ value: false, label: `全部地点（${LOCATIONS.length}）` }, { value: true, label: `特色兑换商店（${SPECIAL_SHOPS.length}）` }],
    isShop,
    (v) => { state.locationsShopMode = v; renderLocations(); }
  ));
  body.appendChild(toolbar);

  if (isShop) {
    const wrap = document.createElement("div");
    wrap.className = "list";
    wrap.innerHTML = SPECIAL_SHOPS.map(specialShopCardHtml).join("");
    body.appendChild(wrap);
    return;
  }

  const grid = document.createElement("div");
  grid.className = "grid";
  grid.innerHTML = LOCATIONS.map((l) => `
      <div ${cardAttrs(l.id)}>
        ${itemIconHtml(l.id, l.name, l.icon, "icon-lg")}
        <h3>${esc(l.name)}</h3>
        <p class="desc">${esc(l.intro)}</p>
        <div class="foot"><span class="muted">${
          (l.occupants && l.occupants.length ? "常驻 " + l.occupants.length + " 人 · " : "") +
          ((l.sections || []).length ? (l.sections || []).length + " 个方面" : "无子章节")}</span></div>
      </div>`).join("") || emptyState("暂无地点数据");
  body.appendChild(grid);
}

/* ---- 秘密纸条 & 姜岛日记残页 ---- */
function renderNotes() {
  const body = $("#body-notes");
  body.innerHTML = "";
  const list = SECRET_NOTES.filter((n) => {
    const okCat = state.notes === "全部" || n.cat === state.notes;
    const okTodo = !state.notesTodo || !isChecked("notes", n.id);
    return okCat && okTodo;
  });
  const total = updateModuleCount(SECTION.notes);
  setShown("notes", list.length, total);

  const toolbar = document.createElement("div");
  toolbar.className = "toolbar";
  toolbar.append(
    chipBar(
      [
        { value: "全部", label: `全部（${SECRET_NOTES.length}）` },
        { value: "秘密纸条", label: "秘密纸条（25）" },
        { value: "姜岛日记残页", label: "姜岛日记残页（11）" },
      ],
      state.notes,
      (v) => { state.notes = v; renderNotes(); }
    ),
    todoFilterBar("notes", state.notesTodo, (v) => { state.notesTodo = v; renderNotes(); }, "已解")
  );
  body.appendChild(toolbar);

  const grid = document.createElement("div");
  grid.className = "grid";
  grid.innerHTML = list.map((n) => {
    const done = isChecked("notes", n.id);
    return `
      <div ${cardAttrs(n.id, done ? "is-checked" : "")}>
        ${checkBtnHtml("notes", n.id, done, "已解", "标记已解")}
        ${itemIconHtml("book-book-of-mysteries", n.name, GENERIC_ICON)}
        <h3>${esc(n.name)}</h3>
        <div><span class="badge ${n.cat === "秘密纸条" ? "brown" : "green"}">${esc(n.cat)}</span></div>
        <div class="meta">${label("地点")}${esc(n.loc)}</div>
        <div class="foot">奖励：<b class="gold-text">${esc(n.reward)}</b></div>
      </div>`;
  }).join("") || emptyState("所有筛选条目均已解开");
  body.appendChild(grid);
}

/* ---- 成就 ----
 * 49 个成就，每个一张**平台图标**（Steam 插图，64×64，1:1 落在 .icon-md 图标位）。
 * 不用「游戏内图标」的原因：那个只有 12 种星星徽章、多条共用，而且有 10 条在 Wiki 上本来就是空的。
 * unlock 是解锁的奖励物品（多为帽子），**帽子模块本站没做**，所以它是纯文本而不是可跳转 chip。 */
/* ---- 1.6 书籍（19 本书摊永久被动书籍） ---- */
function renderBooks() {
  const body = $("#body-books");
  body.innerHTML = "";
  const list = BOOKS.filter((b) => !state.booksTodo || !isChecked("books", b.id));
  const total = updateModuleCount(SECTION.books);
  setShown("books", list.length, total);

  const toolbar = document.createElement("div");
  toolbar.className = "toolbar";
  toolbar.appendChild(todoFilterBar("books", state.booksTodo, (v) => { state.booksTodo = v; renderBooks(); }, "已读"));
  body.appendChild(toolbar);

  const grid = document.createElement("div");
  grid.className = "grid";
  grid.innerHTML = list.map((b) => {
    const done = isChecked("books", b.id);
    return `
      <div ${cardAttrs(b.id, done ? "is-checked" : "")}>
        ${checkBtnHtml("books", b.id, done, "已读", "标记已读")}
        ${itemIconHtml(b.id, b.name, GENERIC_ICON)}
        <h3>${esc(b.name)}</h3>
        <div><span class="badge green">书籍</span> <span class="badge brown">${esc(b.sub)}</span></div>
        <div class="meta">${label("获取")}${esc(b.source)}</div>
        <div class="foot"><span class="muted">${esc(b.effect)}</span></div>
      </div>`;
  }).join("") || emptyState("全部书籍均已阅读");
  body.appendChild(grid);
}

/* ---- 姜岛 130 颗金核桃追踪清单 ---- */
const WALNUT_REGIONS = ["全部", "姜岛东部", "姜岛南部", "姜岛北部", "姜岛西部", "火山地牢", "全岛通用"];
function renderWalnuts() {
  const body = $("#body-walnuts");
  body.innerHTML = "";
  const wnDone = walnutCollectedCount();
  const wnTotal = walnutTotalCount();
  const list = WALNUTS.filter((w) => {
    const okReg = state.walnuts === "全部" || w.region === state.walnuts;
    const okTodo = !state.walnutsTodo || !isChecked("walnuts", w.id);
    return okReg && okTodo;
  });
  const total = updateModuleCount(SECTION.walnuts);
  setShown("walnuts", list.length, total);

  const toolbar = document.createElement("div");
  toolbar.className = "toolbar";
  toolbar.appendChild(chipBar(
    WALNUT_REGIONS.map((r) => ({ value: r, label: r === "全部" ? "全部区域" : r })),
    state.walnuts,
    (v) => { state.walnuts = v; renderWalnuts(); }
  ));
  toolbar.appendChild(controlRow(
    chipBar([
      { value: false, label: `已收 ${wnDone} / ${wnTotal} 颗` },
      { value: true, label: "只看未收集" },
    ], !!state.walnutsTodo, (v) => { state.walnutsTodo = v; renderWalnuts(); }),
    hintNode("按区域勾选已找到的金核桃，进度自动累加至 130 颗")
  ));
  body.appendChild(toolbar);

  const grid = document.createElement("div");
  grid.className = "grid";
  grid.innerHTML = list.map((w) => {
    const done = isChecked("walnuts", w.id);
    return `
      <div ${cardAttrs(w.id, done ? "is-checked" : "")}>
        ${checkBtnHtml("walnuts", w.id, done, "已收", "标记已收")}
        ${itemIconHtml("golden-walnut", w.name, GENERIC_ICON)}
        <h3>${esc(w.name)}</h3>
        <div><span class="badge brown">${esc(w.region)}</span> <span class="badge gold">${w.qty} 颗</span></div>
        <div class="meta">${label("获取")}${esc(w.source)}</div>
        <div class="foot"><span class="muted">${esc(w.effect)}</span></div>
      </div>`;
  }).join("") || emptyState("该区域金核桃已全部收集");
  body.appendChild(grid);
}

/* ---- 农作物 28 天生长节奏条 & 鱼类 6:00–26:00 昼夜时间轴 ---- */
function buildCropTimelineHtml(c, opts) {
  const calc = cropCalc(c, opts);
  const growth = Math.max(1, calc.growth || 1);
  const regrow = c.regrow > 0 ? c.regrow : 0;
  const harvestDays = new Set();
  if (growth < SEASON_DAYS) {
    let d = 1 + growth;
    while (d <= SEASON_DAYS) {
      harvestDays.add(d);
      if (!regrow) break;
      d += regrow;
    }
  }
  const lastSafePlant = Math.max(1, SEASON_DAYS - growth);
  const firstHarv = Math.min(SEASON_DAYS, 1 + growth);
  const cells = [];
  for (let d = 1; d <= SEASON_DAYS; d++) {
    const isPlant = d === 1;
    const isHarv = harvestDays.has(d);
    const isDeadline = !regrow && d === lastSafePlant && d !== 1 && !isHarv;
    const cls = isHarv ? "tl-harv" : (isPlant ? "tl-plant" : (isDeadline ? "tl-dead" : (d < firstHarv ? "tl-grow" : "tl-idle")));
    const tag = isHarv ? "收" : (isPlant ? "播" : (isDeadline ? "止" : ""));
    const tip = `第 ${d} 天` + (isPlant ? "：首日播种" : "") + (isHarv ? "：可收获" : "") + (isDeadline ? "：本季最晚播种截止日" : "");
    cells.push(`<span class="tl-day ${cls}" title="${tip}"><b>${d}</b><i>${tag}</i></span>`);
  }
  const summary = `第 1 天播种 → 第 ${firstHarv} 天首收（28 天共 ${calc.harvests} 收）` +
    (regrow ? ` · 每 ${regrow} 天复收` : ` · 本季最晚播种日：第 ${lastSafePlant} 天`);
  return detailSection("28 天生长节奏图",
    `<div class="crop-tl">${cells.join("")}</div>` +
    `<div class="tl-legend">` +
      `<span><i class="tl-dot tl-plant"></i>播种</span>` +
      `<span><i class="tl-dot tl-grow"></i>生长期</span>` +
      `<span><i class="tl-dot tl-harv"></i>收获日</span>` +
      (!regrow ? `<span><i class="tl-dot tl-dead"></i>最晚播种</span>` : "") +
      `<span class="muted">${esc(summary)}</span>` +
    `</div>`);
}

function parseFishTimeRanges(timeStr) {
  const s = String(timeStr || "").trim();
  if (!s || /全天|任意|不限/.test(s)) return [[6, 26]];
  const ranges = [];
  const re = /(\d{1,2})\s*:\s*\d{2}\s*[-–—~至]\s*(\d{1,2})\s*:\s*\d{2}/g;
  let m;
  while ((m = re.exec(s))) {
    let a = Number(m[1]);
    let b = Number(m[2]);
    if (a < 6) a += 24;
    if (b <= 6) b += 24;
    if (b <= a) b = Math.min(26, a + 2);
    ranges.push([Math.max(6, Math.min(26, a)), Math.max(6, Math.min(26, b))]);
  }
  return ranges.length ? ranges : [[6, 26]];
}

function buildFishTimeBarHtml(timeStr) {
  const ranges = parseFishTimeRanges(timeStr);
  const segs = ranges.map(([a, b]) => {
    const left = ((a - 6) / 20) * 100;
    const width = Math.max(4, ((b - a) / 20) * 100);
    return `<span class="ft-seg" style="left:${left.toFixed(1)}%;width:${width.toFixed(1)}%" title="${esc(timeStr)}"></span>`;
  }).join("");
  return detailSection("出没时间轴（6:00 – 次日 2:00）",
    `<div class="fish-time-wrap">` +
      `<div class="fish-time-bar">${segs}</div>` +
      `<div class="fish-time-ticks"><span>6:00 清晨</span><span>12:00 正午</span><span>18:00 傍晚</span><span>24:00 深夜</span><span>2:00 昏倒</span></div>` +
    `</div>`);
}

/* ---- 温室 10×12 + 18 果树 / 祝尼魔屋 17×17 / 稻草人可视化格点图 ---- */
function buildGreenhouseGridHtml(mode) {
  const m = mode === "pressure4" ? "pressure4" : "iridium6";
  /* 14 列 × 12 行（外圈为瓷砖地板放 18 棵果树，内圈 r=1..10, c=1..12 为 10×12 耕地） */
  const trees = new Set([
    "0,1", "0,3", "0,5", "0,8", "0,10", "0,12",
    "2,0", "4,0", "7,0", "9,0",
    "2,13", "4,13", "7,13", "9,13",
    "11,2", "11,4", "11,9", "11,11",
  ]);
  const sprs = m === "pressure4"
    ? new Set(["3,3", "3,10", "8,3", "8,10"])
    : new Set(["3,3", "3,8", "8,3", "8,8", "3,13", "8,13"]);
  const cells = [];
  for (let r = 0; r < 12; r++) {
    for (let c = 0; c < 14; c++) {
      const key = r + "," + c;
      const inSoil = r >= 1 && r <= 10 && c >= 1 && c <= 12;
      const isDoor = r === 11 && (c === 6 || c === 7);
      let cls = "lg-floor";
      let txt = "";
      let tip = `外围瓷砖 (${r + 1}, ${c + 1})`;
      if (sprs.has(key)) {
        cls = "lg-spr";
        txt = m === "pressure4" ? "压" : "铱";
        tip = (inSoil ? `耕地内 (${r}, ${c})` : "木框边缘外置") + (m === "pressure4" ? " · 加压铱洒水器 (7×7)" : " · 铱洒水器 (5×5)");
      } else if (trees.has(key)) {
        cls = "lg-tree";
        txt = "树";
        tip = `外围果树位 (${r + 1}, ${c + 1}) · 保证周围 3×3 无障碍`;
      } else if (isDoor) {
        cls = "lg-door";
        txt = "门";
        tip = "温室入口";
      } else if (inSoil) {
        cls = "lg-soil";
        tip = `可种耕地 第 ${r} 行 第 ${c} 列`;
      }
      cells.push(`<span class="lg-cell ${cls}" title="${tip}">${txt}</span>`);
    }
  }
  return `
    <div class="layout-viz">
      <div class="filter-row" style="margin-bottom:8px">
        <button type="button" class="filter-chip${m === "iridium6" ? " is-active" : ""}" data-gh-mode="iridium6">6 铱洒水器（116 格）</button>
        <button type="button" class="filter-chip${m === "pressure4" ? " is-active" : ""}" data-gh-mode="pressure4">4 加压喷头（116 格）</button>
      </div>
      <div class="lg-grid lg-gh">${cells.join("")}</div>
      <div class="tl-legend">
        <span><i class="tl-dot lg-soil"></i>耕地（116 格）</span>
        <span><i class="tl-dot lg-spr"></i>${m === "pressure4" ? "加压铱洒水器（4）" : "铱洒水器（内 4 外 2）"}</span>
        <span><i class="tl-dot lg-tree"></i>果树位（18 棵）</span>
        <span><i class="tl-dot lg-door"></i>入口</span>
      </div>
    </div>`;
}

function buildJunimoGridHtml() {
  const sprs = new Set(["2,2", "2,8", "2,14", "8,2", "8,14", "14,2", "14,8", "14,14"]);
  const cells = [];
  for (let r = 0; r < 17; r++) {
    for (let c = 0; c < 17; c++) {
      const key = r + "," + c;
      const isHut = r >= 6 && r <= 7 && c >= 7 && c <= 9;
      const isDoor = r === 7 && c === 8;
      const isPath = r === 5 || r === 11 || c === 5 || c === 11;
      let cls = "lg-soil";
      let txt = "";
      let tip = `收获耕地 (${r + 1}, ${c + 1})`;
      if (isDoor) { cls = "lg-door"; txt = "门"; tip = "祝尼魔屋正门（覆盖中心：左右各 8 / 上 7 / 下 9）"; }
      else if (isHut) { cls = "lg-hut"; txt = "屋"; tip = "祝尼魔屋主体（3×2）"; }
      else if (sprs.has(key)) { cls = "lg-spr"; txt = "铱"; tip = `铱洒水器 (${r + 1}, ${c + 1}) · 覆盖周围 5×5`; }
      else if (isPath) { cls = "lg-floor"; tip = `走道 / 稻草人位 (${r + 1}, ${c + 1})`; }
      cells.push(`<span class="lg-cell ${cls}" title="${tip}">${txt}</span>`);
    }
  }
  return `
    <div class="layout-viz">
      <div class="lg-grid lg-jh">${cells.join("")}</div>
      <div class="tl-legend">
        <span><i class="tl-dot lg-hut"></i>祝尼魔屋（3×2）</span>
        <span><i class="tl-dot lg-spr"></i>8 铱洒水器</span>
        <span><i class="tl-dot lg-soil"></i>自动收割耕地（192 格）</span>
        <span><i class="tl-dot lg-floor"></i>走道 / 稻草人位</span>
      </div>
    </div>`;
}

function buildScarecrowDiagramHtml() {
  return `
    <div class="scarecrow-viz">
      <div class="sc-box">
        <div class="sc-ring sc-ring-normal"><span class="sc-core">普通</span></div>
        <div class="sc-caption"><b>半径 8 格</b> · 覆盖 248 格<br><span class="muted">每 4–6 个铱洒水器配 1 个</span></div>
      </div>
      <div class="sc-box">
        <div class="sc-ring sc-ring-deluxe"><span class="sc-core">豪华</span></div>
        <div class="sc-caption"><b>半径 16 格</b> · 覆盖 888 格（3.6×）<br><span class="muted">1 个罩住整片祝尼魔屋农田</span></div>
      </div>
    </div>`;
}

function layoutDiagramFor(guideId) {
  if (guideId === "layout-greenhouse") return buildGreenhouseGridHtml(state.layoutGhMode);
  if (guideId === "layout-junimo") return buildJunimoGridHtml();
  if (guideId === "layout-scarecrow") return buildScarecrowDiagramHtml();
  return "";
}

/* ---- 农场地图对比（1.6 全 8 种） ---- */
function farmLayoutCardsHtml() {
  return `<div class="list">${FARM_LAYOUT_GUIDES.map((g) => `
    <div class="card">
      <h3>${esc(g.name)} <span class="badge green">${esc(g.badge)}</span></h3>
      <p class="desc">${esc(g.summary)}</p>
      ${layoutDiagramFor(g.id)}
      <ul class="spot-list" style="margin:8px 0 0;padding-left:18px">${g.steps.map((s) => `<li>${esc(s)}</li>`).join("")}</ul>
    </div>`).join("")}</div>`;
}
function farmLayoutSectionFor(buildingId) {
  const g = FARM_LAYOUT_GUIDES.find((x) => x.buildingId === buildingId);
  if (!g) return "";
  return detailSection("高频格点布局速查 · " + g.badge,
    `<p>${esc(g.summary)}</p>${layoutDiagramFor(g.id)}<ul class="spot-list" style="margin-top:6px">${g.steps.map((s) => `<li>${esc(s)}</li>`).join("")}</ul>`);
}

function renderFarmMaps() {
  const body = $("#body-farmmaps");
  body.innerHTML = "";
  const isLayout = state.farmMapsMode === "layouts";
  const total = updateModuleCount(SECTION.farmmaps);
  setShown("farmmaps", isLayout ? FARM_LAYOUT_GUIDES.length : FARM_MAPS.length, total);

  const toolbar = document.createElement("div");
  toolbar.className = "toolbar";
  toolbar.appendChild(chipBar(
    [{ value: "maps", label: `农场地图（${FARM_MAPS.length} 种）` }, { value: "layouts", label: "布局速查（温室/祝尼魔/稻草人）" }],
    state.farmMapsMode,
    (v) => { state.farmMapsMode = v; renderFarmMaps(); }
  ));
  body.appendChild(toolbar);

  if (isLayout) {
    const wrap = document.createElement("div");
    wrap.innerHTML = farmLayoutCardsHtml();
    body.appendChild(wrap);
    return;
  }

  const grid = document.createElement("div");
  grid.className = "grid";
  grid.innerHTML = FARM_MAPS.map((f) => `
    <div ${cardAttrs(f.id)}>
      ${itemIconHtml(f.id, f.name, GENERIC_ICON, "icon-lg")}
      <h3>${esc(f.name)}</h3>
      <div><span class="badge blue">农场地图</span> <span class="badge brown">${esc(f.sub)}</span></div>
      <div class="meta">${label("特色")}${esc(f.source)}</div>
      <div class="foot"><span class="muted">${esc(f.effect)}</span></div>
    </div>`).join("");
  body.appendChild(grid);
}

/* ---- 1.6 精通山洞（5 大技能终局精通） ---- */
function renderMastery() {
  const body = $("#body-mastery");
  body.innerHTML = "";
  const list = MASTERY.filter((m) => !state.masteryTodo || !isChecked("mastery", m.id));
  const total = updateModuleCount(SECTION.mastery);
  setShown("mastery", list.length, total);

  const toolbar = document.createElement("div");
  toolbar.className = "toolbar";
  toolbar.appendChild(controlRow(
    todoFilterBar("mastery", state.masteryTodo, (v) => { state.masteryTodo = v; renderMastery(); }, "已精通"),
    hintNode("五项技能全满 10 级后，进入煤矿森林南方隐藏门（精通山洞）累积精通经验领取")
  ));
  body.appendChild(toolbar);

  const grid = document.createElement("div");
  grid.className = "grid";
  grid.innerHTML = list.map((m) => {
    const done = isChecked("mastery", m.id);
    return `
      <div ${cardAttrs(m.id, done ? "is-checked" : "")}>
        ${checkBtnHtml("mastery", m.id, done, "已精通", "标记精通")}
        ${itemIconHtml(m.iconId, m.name, GENERIC_ICON, "icon-md")}
        <h3>${esc(m.name)}</h3>
        <div class="chip-list">${m.rewards.map((r) => `<span class="chip chip-buff">${esc(r)}</span>`).join("")}</div>
        <div class="foot"><span class="muted">${esc(m.desc)}</span></div>
      </div>`;
  }).join("") || emptyState("5 大技能已全部精通");
  body.appendChild(grid);
}

/* ---- 1.6 战斗饰品 & 火山锻造附魔 / 宝石锻造 ---- */
const TRINKET_CATS = ["全部", "饰品", "附魔", "宝石锻造"];
function renderTrinkets() {
  const body = $("#body-trinkets");
  body.innerHTML = "";
  const list = TRINKETS.filter((t) => state.trinkets === "全部" || t.cat === state.trinkets);
  const total = updateModuleCount(SECTION.trinkets);
  setShown("trinkets", list.length, total);

  const toolbar = document.createElement("div");
  toolbar.className = "toolbar";
  toolbar.appendChild(chipBar([
    { value: "全部", label: "全部" },
    { value: "饰品", label: "1.6 饰品 (8)" },
    { value: "附魔", label: "火山附魔 (10)" },
    { value: "宝石锻造", label: "宝石锻造 (6)" },
  ], state.trinkets, (v) => { state.trinkets = v; renderTrinkets(); }));
  toolbar.appendChild(controlRow(hintNode("战斗精通解锁饰品槽；火山 10 层锻造台或迷你锻造台可进行附魔与最多 3 次宝石锻造")));
  body.appendChild(toolbar);

  const grid = document.createElement("div");
  grid.className = "grid";
  grid.innerHTML = list.map((t) => `
    <div ${cardAttrs(t.id)}>
      ${itemIconHtml(t.sprite, t.name, GENERIC_ICON)}
      <h3>${esc(t.name)}</h3>
      <div><span class="badge ${t.cat === "饰品" ? "green" : (t.cat === "附魔" ? "gold" : "blue")}">${esc(t.cat)}</span> <span class="badge brown">${esc(t.target)}</span></div>
      <div class="meta">${label("条件")}${esc(t.sub)}</div>
      <div class="foot"><span class="muted">${esc(t.effect)}</span></div>
    </div>`).join("");
  body.appendChild(grid);
}

function renderAchievements() {
  const body = $("#body-achievements");
  body.innerHTML = "";
  const tab = state.achTab || "all";
  const isWalletTab = tab === "stardrops" || tab === "wallet";
  const walletList = isWalletTab
    ? WALLET_ITEMS.filter((w) => w.cat === (tab === "stardrops" ? "星之果实" : "钱包物品"))
    : [];
  const list = isWalletTab ? [] : ACHIEVEMENTS.filter((a) => !state.achievementsTodo || !isChecked("achievements", a.id));
  const total = updateModuleCount(SECTION.achievements);
  setShown("achievements", isWalletTab ? walletList.length : list.length, total);

  const sdDone = stardropCheckedCount();
  const wlSub = readChecklist().wallet || {};
  const wlOnlyDone = WALLET_ITEMS.filter((w) => w.cat === "钱包物品" && wlSub[w.id] === true).length;

  const toolbar = document.createElement("div");
  toolbar.className = "toolbar";
  toolbar.appendChild(chipBar(
    [
      { value: "all",       label: `全部成就（${ACHIEVEMENTS.length}）` },
      { value: "stardrops", label: `星之果实（${sdDone}/7）` },
      { value: "wallet",    label: `钱包物品（${wlOnlyDone}/11）` },
    ],
    tab,
    (v) => { state.achTab = v; renderAchievements(); }
  ));
  if (!isWalletTab) {
    toolbar.appendChild(todoFilterBar("achievements", state.achievementsTodo, (v) => { state.achievementsTodo = v; renderAchievements(); }, "已解锁"));
  }
  body.appendChild(toolbar);

  const grid = document.createElement("div");
  grid.className = "grid";
  if (isWalletTab) {
    grid.innerHTML = walletList.map((w) => {
      const done = isChecked("wallet", w.id);
      return `
        <div class="card${done ? " is-checked" : ""}">
          ${checkBtnHtml("wallet", w.id, done, "已获得", "标记获得")}
          ${itemIconHtml("perfection", w.name, GENERIC_ICON)}
          <h3>${esc(w.name)}</h3>
          <div><span class="badge ${w.cat === "星之果实" ? "gold" : "blue"}">${esc(w.cat)}</span></div>
          <div class="meta">${label("获取")}${esc(w.source)}</div>
          <div class="foot muted">${esc(w.effect)}</div>
        </div>`;
    }).join("");
    body.appendChild(grid);
    return;
  }

  grid.innerHTML = list.map((a) => {
    const done = isChecked("achievements", a.id);
    return `
      <div ${cardAttrs(a.id, done ? "is-checked" : "")}>
        ${checkBtnHtml("achievements", a.id, done, "已解锁", "标记已解锁")}
        ${itemIconHtml(a.id, a.name, "🏆", "icon-md")}
        <h3>${esc(a.name)}${a.hidden ? ' <span class="badge gold">隐藏</span>' : ""}</h3>
        <p class="desc">${esc(a.desc)}</p>
        <div class="foot"><span class="muted">${a.unlock ? "解锁 " + esc(a.unlock) : "无解锁奖励"}</span></div>
      </div>`;
  }).join("") || emptyState("暂无未解锁成就");
  body.appendChild(grid);
}

/* ============================================================
 * 模块注册表（唯一事实来源）
 * ------------------------------------------------------------
 * 每个模块的全部能力都声明在这一处：
 *   label/sub/sprite/icon  导航与标题
 *   data                   数据数组（计数、搜索索引、自检都从这里取）
 *   render                 渲染函数
 *   stateKey/resetFilter   筛选状态与「跳转前重置」
 *   detail                 详情弹窗渲染函数
 *   indexExtra             搜索索引的附加关键词（用途、掉落、礼物…）
 * 新增模块只需在这里加一项 + 在 data.js 加一个数组，
 * 不再需要改动 FILTER_RESET / DETAIL_RENDERERS / buildIndex / check.js 四处。
 * ============================================================ */
const REGISTRY = [
  {
    id: "crops", stateKey: ["crops", "cropSort"], spriteFor: "", sprite: "parsnip", icon: "🌾", label: "农作物",
    sub: "各季节作物成熟时间、价格与收益", data: "CROPS", render: renderCrops,
    resetFilter: (s) => { s.crops = "全部"; s.cropSort = "default"; },
    detail: (c) => {
      const opts = currentCropOpts();
      const calc = cropCalc(c, opts);
      const isCustom = opts.prof !== "none" || opts.fert !== "none" || opts.proc !== "raw";
      const sellTitle = calc.processed ? (opts.proc === "keg" ? "小桶售价" : "罐头瓶售价") : (opts.prof === "tiller" ? "农耕人售价" : "售价");
      const pairs = [
        ["种子价", c.seed + " 金"],
        [sellTitle, calc.unitSell + " 金"],
      ];
      if (isCustom) pairs.push(["基础售价", c.sell + " 金"]);
      pairs.push(
        ["单收净利", money(calc.unitSell - c.seed)],
        ["每日净收益", raw(`<b class="${calc.profit < 0 ? "neg-text" : "gold-text"}">${fmt1(calc.profit)}</b> 金/天`)],
        ["成熟天数", opts.fert !== "none" ? calc.growth + " 天（原 " + cropGrowthText(c) + "）" : cropGrowthText(c)],
        ["再收间隔", c.regrow > 0 ? c.regrow + " 天" : "—"],
        ["28 天可收", calc.harvests + " 次"],
        ["季节总收益", money(calc.harvests * calc.unitSell - c.seed)]
      );
      return detailHead(
        itemIconHtml(c.id, c.name, CROP_ICONS[c.id] || GENERIC_ICON),
        c.name,
        esc(seasonLabel(c.season)) + " · " + (c.regrow > 0 ? "可多次收获" : "单次收获")
      ) +
        detailSection(isCustom ? "经济数据（按当前计算器配置）" : "经济数据", kvGrid(pairs)) +
        buildCropTimelineHtml(c, opts) +
        qualityPriceSection(c.sell, opts.prof === "tiller" ? 1.1 : 1, opts.prof === "tiller" ? "品质售价对照（含农耕人 +10%）" : "品质售价对照") +
        detailSection("备注", `<p>${esc(c.note)}</p>`) +
        giftUsesSection(c.name) +
        bundleUsesSection(c.name) +
        cookedBySection(c.name) +
        craftedBySection(c.name) +
        seededBySection(c.name) +
        detailSection("算法说明", `<p class="muted">每日净收益 =（28 天季节内总收获额 − 种子价）÷ 末次收获日（第 ${calc.lastDay} 天）。多季作物按单季 28 天估算${isCustom ? "；已应用顶部选择的职业/肥料/加工口径（不含肥料成本）" : ""}。</p>`);
    },
  },
  {
    id: "collect", stateKey: ["collect"], spriteFor: "", sprite: "common-mushroom", icon: "🍄", label: "收集物",
    sub: "野外采集物品的季节与地点", data: "COLLECTIBLES", render: renderCollect,
    resetFilter: (s) => { s.collect = "全部"; },
    indexExtra: (c) => [c.use],
    detail: (c) => detailHead(
      itemIconHtml(c.id, c.name, COLLECT_ICONS[c.id] || GENERIC_ICON),
      c.name,
      esc(seasonLabel(c.season)) + " · 野外采集"
    ) +
      detailSection("基础信息", kvGrid([
        ["季节", seasonLabel(c.season)],
        ["采集地点", c.location],
        ["售价", c.sell + " 金"],
      ])) +
      qualityPriceSection(c.sell, 1) +
      detailSection("用途", `<p>${esc(c.use)}</p>`) +
      giftUsesSection(c.name) +
      bundleUsesSection(c.name) +
      cookedBySection(c.name) +
      seededBySection(c.name),
  },
  {
    id: "fishing", stateKey: ["fishingLoc", "fishingSeason", "fishingTodo", "fishingPondOnly"], spriteFor: "", sprite: "legend", icon: "🎣", label: "钓鱼",
    sub: "鱼类出现的水域、季节与时间", data: "FISH", render: renderFishing,
    resetFilter: (s) => { s.fishingLoc = "全部"; s.fishingSeason = "全部"; s.fishingTodo = false; s.fishingPondOnly = false; },
    indexExtra: (f) => [f.use, f.location],
    detail: (f) => {
      const fc = fishSellCalc(f);
      return detailHead(
        itemIconHtml(f.id, f.name, typeof FISH_ICON !== "undefined" ? FISH_ICON : GENERIC_ICON),
        f.name,
        esc(f.location) + " · " + esc(seasonLabel(f.season))
      ) +
        detailCheckBar("fishing", f.id, "已钓", "标记为已钓") +
        detailSection("出没条件", kvGrid([
          ["水域", f.location],
          ["季节", seasonLabel(f.season)],
          ["时间", f.time],
          ["天气", f.weather],
          ["难度", raw(stars(f.difficulty) + ` <span class="muted">(${f.difficulty})</span>`)],
        ])) +
        buildFishTimeBarHtml(f.time) +
        detailSection("经济", kvGrid([
          [fc.badge ? "加成后售价" : "售价", fc.sell + " 金" + (fc.badge ? "（基础 " + f.sell + " 金 · " + fc.badge + "）" : "")],
        ])) +
        qualityPriceSection(f.sell, fc.mult, fc.badge ? "品质售价对照（含" + fc.badge + "）" : "品质售价对照") +
        detailSection("用途", `<p>${esc(f.use)}</p>`) +
        fishPondSection(f.id) +
        giftUsesSection(f.name) +
        bundleUsesSection(f.name) +
        cookedBySection(f.name) +
        craftedBySection(f.name);
    },
  },
  {
    id: "mining", stateKey: ["mining", "miningQ"], spriteFor: "", sprite: "diamond", icon: "⛏️", label: "采矿与材料",
    sub: "矿石、宝石、基础资源与怪物战利品的分布与获取", data: "MINERALS", render: renderMining,
    resetFilter: (s) => { s.mining = "全部"; s.miningQ = ""; },
    indexExtra: (m) => [m.use, m.type, m.level],
    detail: (m) => {
      const mc = mineralSellCalc(m);
      return detailHead(itemIconHtml(m.id, m.name, MINERAL_ICON), m.name, esc(m.type)) +
        detailSection("分布", kvGrid([
          ["类型", m.type],
          ["出现层级", m.level],
          [mc.badge ? "加成后售价" : "售价", mc.sell + " 金" + (mc.badge ? "（基础 " + m.sell + " 金 · " + mc.badge + "）" : "")],
        ])) +
        detailSection("用途", `<p>${esc(m.use)}</p>`) +
        giftUsesSection(m.name) +
        bundleUsesSection(m.name) +
        cookedBySection(m.name) +
        craftedBySection(m.name);
    },
  },
  {
    id: "combat", stateKey: ["combat"], spriteFor: "", sprite: "green-slime", icon: "⚔️", label: "战斗",
    sub: "怪物属性、出没地点与掉落", data: "MONSTERS", render: renderCombat,
    indexExtra: (m) => [m.type, m.location].concat(m.drops || []),
    detail: (m) => detailHead(
      itemIconHtml(m.id, m.name, MONSTER_ICON),
      m.name,
      esc(m.type) + " · " + esc(m.location)
    ) +
      detailSection("属性", kvGrid([
        ["生命值", monsterStat(m.hp)],
        ["伤害", monsterStat(m.damage)],
        ["类型", m.type],
        ["出没地点", m.location],
      ])) +
      giftUsesSection(m.name) +
      bundleUsesSection(m.name) +
      cookedBySection(m.name) +
      detailSection("掉落物", `<div class="chip-list">${m.drops.map(linkChip).join("")}</div>` +
        (m.drops.some((d) => NAME_INDEX.has(d)) ? `<p class="muted">带下划线的掉落物可点击跳转。</p>` : "")),
  },
  {
    id: "quests", stateKey: ["quests", "questsQ"], sprite: "star-shard", icon: "📜", label: "任务",
    sub: "主线与委托任务的目标与奖励", data: "QUESTS", render: renderQuests,
    resetFilter: (s) => { s.quests = "全部"; s.questsQ = ""; },
    /* 需求也进索引：玩家常按「金色核桃」「五彩碎片」这类**目标物**找任务，而不是按任务名 */
    indexExtra: (q) => [q.objective, q.source, q.type, q.need, q.prereq]
      .concat((q.stages || []).map((s) => s.objective + " " + (s.need || ""))),
    /* 副标题只放类型：来源字段是 Wiki 的「触发条件」列，有的很长
     * （「神秘的齐」那条是「放一个电池组在巴士站旁边通道的加密箱里」），
     * 塞进副标题会把标题行撑得很难看——来源在下面的「来源与奖励」里已经列了。 */
    /* 标题图标用该模块**已有的游戏贴图**（侧栏用的就是它），emoji 退回当加载失败的兜底。
     * 原来这 4 个模块直接拿 emoji 当图标，于是同一张卡片上像素画与矢量 emoji 混排。 */
    detail: (q) => detailHead(itemIconHtml("star-shard", "任务", "📜"), q.name, esc(q.type)) +
      detailSection("任务内容", `<p>${esc(q.objective)}</p>`) +
      (q.need ? detailSection("需求", `<p>${esc(q.need)}</p>`) : "") +
      /* 多阶段任务（「神秘的齐」是 rowspan=4）：只显示第 1 段会少给 3 段内容 */
      (q.stages && q.stages.length
        ? detailSection("后续阶段",
          `<div class="quest-stages">${q.stages.map((s, i) => `
            <div class="quest-stage">
              <h5>第 ${i + 2} 阶段</h5>
              <p>${esc(s.objective)}</p>
              ${s.need ? `<p class="muted">需求：${esc(s.need)}</p>` : ""}
            </div>`).join("")}</div>`)
        : "") +
      detailSection("来源与奖励", kvGrid([
        ["类型", q.type],
        ["来源", q.source],
        ...(q.prereq ? [["前置条件", q.prereq]] : []),
        ...(q.deadline ? [["最长时限", q.deadline]] : []),
        ...(q.repeatable ? [["可否重复", "可以重复接取"]] : []),
        ["奖励", q.reward],
      ])) +
      (QI_QUEST_GUIDES[q.id]
        ? detailSection("齐先生周常攻略与性价比",
          kvGrid([["性价比评级", QI_QUEST_GUIDES[q.id].tier], ["齐钻奖励", QI_QUEST_GUIDES[q.id].gems]]) +
          `<p style="margin-top:8px">${esc(QI_QUEST_GUIDES[q.id].tips)}</p>`)
        : ""),
  },
  {
    id: "npc", stateKey: ["npc"], spriteFor: "npc-", sprite: "npc-abigail", icon: "👤", label: "NPC",
    sub: "村民生日、最爱礼物与住址", data: "NPCS", render: renderNpc,
    indexExtra: (n) => n.loves.concat([n.birthday, n.location]),
    detail: (n) => detailHead(
      npcIconHtml(n.id, n.name, npcAvatar(NPCS.indexOf(n))),
      n.name,
      `${label("住址")}${esc(n.location)} · ${n.marriageable ? "可结婚" : "不可结婚"}`
    ) +
      detailSection("简介", `<p>${esc(n.desc)}</p>`) +
      detailSection("生日", `<p>${esc(n.birthday)}</p>`) +
      npcScheduleSection(n.id) +
      detailSection("最爱的礼物", `<div class="chip-list">${n.loves.map(giftChip).join("")}</div>` +
        (n.loves.some((g) => NAME_INDEX.has(g)) ? `<p class="muted">带下划线的礼物可点击查看该物品。</p>` : "")) +
      (NPC_GIFT_WARNINGS[n.id] ? detailSection("送礼避雷提醒", `<p class="neg-text">${esc(NPC_GIFT_WARNINGS[n.id])}</p>`) : "") +
      heartEventSection(n.name) +
      bundleUsesSection(n.name),
  },
  {
    id: "festivals", stateKey: [], sprite: "pumpkin", icon: "🎉", label: "节日",
    sub: "全年节日的日期、地点与玩法", data: "FESTIVALS", render: renderFestivals,
    indexExtra: (f) => [f.location, f.desc, f.prep || "", f.rewards || ""],
    detail: (f) => detailHead(itemIconHtml("pumpkin", "节日", "🎉"), f.name, `${esc(f.season)}季 · ${esc(String(f.day))}${/^\d/.test(String(f.day)) ? " 日" : ""}`) +
      detailSection("时间地点", kvGrid([
        ["季节", f.season],
        ["日期", /^\d/.test(String(f.day)) ? f.day + " 日" : String(f.day)],
        ["地点", f.location],
        ["时间", f.time],
      ])) +
      detailSection("玩法介绍", `<p>${esc(f.desc)}</p>`) +
      (f.prep ? detailSection("事前准备与攻略", `<p>${esc(f.prep)}</p>`) : "") +
      (f.rewards ? detailSection("核心兑换与奖励", `<p>${esc(f.rewards)}</p>`) : ""),
  },
  {
    id: "events", stateKey: ["events", "eventsQ"], sprite: "fairy-rose", icon: "✨", label: "事件",
    sub: "随机事件与心事件的触发条件", data: "EVENTS", render: renderEvents,
    resetFilter: (s) => { s.events = "全部"; s.eventsQ = ""; },
    /* NPC 名与选项文案都进索引：玩家常按「阿比盖尔」「送花束」这类词找事件 */
    indexExtra: (e) => [e.trigger, e.type, e.npc]
      .concat((e.choices || []).map((c) => c.text)),
    detail: (e) => detailHead(itemIconHtml("fairy-rose", "事件", "✨"), e.name,
      e.type === "心事件"
        ? nameChip(e.npc) + " · " + e.hearts + " 心" + (e.group ? "（群体事件）" : "") + (e.after ? "（婚后）" : "")
        : esc(e.type)) +
      /* 触发条件：有 1 条源头就没写（法师 4 心），那种情况整节不渲染，而不是显示一个空段落 */
      (e.trigger ? detailSection("触发条件", `<p>${esc(e.trigger)}</p>`) : "") +
      detailSection("说明", `<p>${esc(e.desc)}</p>`) +
      /* 选项分支：心事件里最实用的一块——玩家想知道"选哪个加好感" */
      (e.choices && e.choices.length
        ? detailSection("对话选项",
          `<div class="choices">${e.choices.map((c) => `
            <div class="choice">
              <span class="choice-text">${esc(c.text)}</span>
              <span class="choice-delta ${c.delta > 0 ? "up" : c.delta < 0 ? "down" : ""}">${
                c.delta > 0 ? "+" : ""}${c.delta}</span>
            </div>`).join("")}</div>` +
          `<p class="muted">数字是与该角色的好感度变化；Wiki 上没标数字的按 0 计。</p>`)
        : ""),
  },
  {
    id: "bundles", stateKey: ["bundles", "bundleMode"], sprite: "npc-junimo", icon: "📦", label: "收集包",
    sub: "社区中心各房间的收集包物品与奖励", data: "BUNDLES", render: renderBundles,
    resetFilter: (s) => { s.bundles = "全部"; s.bundleMode = "standard"; },
    /* 计数文案：收集包模块的核心信息是进度而非条数（后缀由标题模板决定，
     * 故这里自带单位，末尾不再追加「条」） */
    countText: () => doneBundleCount() + " / " + BUNDLES.length + " 包已齐",
    countSuffix: "",
    indexExtra: (b) => [b.room].concat((b.rewards || []).map((r) => r.name)),
    detail: (b) => {
      const needed = bundleNeeded(b);
      const done = isBundleDone(b);
      const filled = bundleFilled(b);
      const room = BUNDLE_ROOMS.find((r) => r.name === b.room);
      const rew = (b.rewards || []).map((r) => `${esc(r.name)} ×${r.qty}`).join("、") || "—";
      const head = detailHead(itemIconHtml("npc-junimo", "收集包", "📦"), b.name,
        `${esc(b.room)}${b.replaces ? " · 混搭替换：" + esc(b.replaces) : (room && room.sub ? " · " + esc(room.sub) : "")}`);

      const need = b.price
        ? `<p>在社区中心金库点击「购买」按钮即可完成，需 <b class="gold-text">${b.price} 金</b>。</p>`
        : `<div class="bundle-need">` + (b.items || []).map((it, i) => {
          const on = bundleProgress(b.id).indexOf(i) >= 0;
          const links = bundleItemNames(it).map(bundleItemChip).join(` <span class="or-text">或</span> `);
          return `<div class="bundle-need-row${on ? " is-done" : ""}">` +
            `<button class="bundle-item" data-bundle-detail="${esc(b.id)}" data-slot="${i}" role="checkbox" aria-checked="${on ? "true" : "false"}">` +
            `<span class="bundle-box">${on ? "✔" : ""}</span></button>` +
            `<span class="bundle-need-name">${links}${bundleQualityTag(it.quality)}` +
            (it.qty > 1 ? ` <b class="gold-text">×${it.qty}</b>` : "") + `</span></div>`;
        }).join("") + `</div>`;

      const progress = b.price ? "" : detailSection("进度",
        `<p>${done ? "该收集包已完成" : `已捐赠 <b class="gold-text">${filled}</b> / ${needed} 格`}` +
        (b.choose ? `（共 ${(b.items || []).length} 种物品，任选 ${b.choose} 种提交即可）` : "") + `</p>`);

      return head + progress +
        detailSection(b.price ? "完成方式" : "所需物品", need) +
        detailSection("奖励", `<p>${rew}</p>`) +
        (room && room.sub ? detailSection("完成该房间", `<p>${esc(room.sub)}</p>`) : "");
    },
  },
  {
    id: "artifacts", stateKey: ["artifactsTodo"], spriteFor: "", sprite: "ancient-doll", icon: "🏺", label: "古物",
    sub: "博物馆收藏品的获取途径与捐赠进度", data: "ARTIFACTS", render: renderArtifacts,
    resetFilter: (s) => { s.artifactsTodo = false; },
    indexExtra: (a) => [a.from],
    detail: (a) => detailHead(itemIconHtml(a.id, a.name, GENERIC_ICON), a.name, "博物馆收藏品") +
      detailSection("数值", kvGrid([
        ["售价", a.sell + " 金"],
        ["捐赠", isDonated(a.name) ? "已捐赠" : "未捐赠"],
      ])) +
      detailSection("获取途径", `<p>${esc(a.from)}</p>`) +
      detailSection("用途", `<p>${esc("可捐赠给博物馆推进收藏进度，也可直接出售（售价通常不高，建议优先捐赠）。")}</p>`) +
      detailSection("相关", `<div class="chip-list"><span class="chip chip-link" data-goto-module="artifacts" data-goto-id="${esc(a.id)}" role="button" tabindex="0">博物馆进度</span></div>`),
  },
  {
    id: "artisan", stateKey: ["artisan"], spriteFor: "", sprite: "cheese-press", icon: "🧀", label: "工匠制品",
    sub: "加工品的产出机器、原料与售价", data: "ARTISAN", render: renderArtisan,
    resetFilter: (s) => { s.artisan = "全部"; },
    indexExtra: (a) => (a.machines || []).concat(a.mats || []),
    detail: (a) => {
      const calc = artisanCalc(a, currentArtisanOpts());
      const boosted = calc.applied.length > 0;
      const kv = [
        [boosted ? "加成后售价" : "基础售价", a.sell ? (calc.sell + " 金" + (boosted ? "（基础 " + a.sell + " 金）" : "")) : "随原料浮动"],
        ["计价规则", calc.formula || (a.producedBy ? "固定售价" : "—")],
        ["产出机器", (a.machines || []).join("、") || "—"],
        ["所需原料", (a.mats || []).join("、") || "—"],
      ];
      let caskSection = "";
      if (CASK_ARTISAN_IDS.has(a.id)) {
        if (a.sell) {
          caskSection = qualityPriceSection(a.sell, calc.mult, "木桶陈酿品质售价" + (boosted ? "（含工匠 +40%）" : ""));
        } else if (a.id === "wine") {
          const baseK = 3 * calc.mult;
          caskSection = detailSection("木桶陈酿倍率" + (boosted ? "（含工匠 +40%）" : ""), `
            <div class="quality-grid">
              <div class="q-cell"><span class="q-tag q-normal">普通</span><b>${fmtCoef(baseK)} × 原料</b></div>
              <div class="q-cell"><span class="q-tag q-silver">银星</span><b>${fmtCoef(baseK * 1.25)} × 原料</b></div>
              <div class="q-cell"><span class="q-tag q-gold">金星</span><b>${fmtCoef(baseK * 1.5)} × 原料</b></div>
              <div class="q-cell"><span class="q-tag q-iridium">铱星</span><b>${fmtCoef(baseK * 2)} × 原料</b></div>
            </div>`);
        }
      }
      return detailHead(itemIconHtml(a.id, a.name, GENERIC_ICON), a.name,
        (a.machines || []).join(" / ") + " 产出") +
        detailSection("数值", kvGrid(kv)) +
        caskSection +
        detailSection("技能职业加成", `<p>${esc(calc.eligibleText)}${boosted ? " · 当前已启用：<b>" + esc(calc.applied.join(" + ")) + "</b>" : ""}</p>`) +
        (!a.sell && a.priceNote ? detailSection("为什么是浮动价", `<p>${esc("这类加工品的售价取决于投入原料的价值，因此没有固定售价：" + (calc.formula || a.priceNote) + "。选贵的原料产出更值钱。")}</p>`) : "") +
        (a.producedBy ? detailSection("产出方式", `<p>${esc(a.producedBy)}</p>`) : "") +
        detailSection("用途", `<p>${esc("可用于送礼、完成收集包，或直接出售换取金币。")}</p>`) +
        giftUsesSection(a.name) +
        bundleUsesSection(a.name) +
        detailSection("产出机器", `<div class="chip-list">${(a.machines || []).map(machineChip).join("")}</div>` +
          ((a.machines || []).some((m) => NAME_INDEX.has(m)) ? `<p class="muted">带下划线的机器或树木可点击查看详情。</p>` : "")) +
        ((a.mats || []).length ? detailSection("所需原料", `<div class="chip-list">${a.mats.map(linkChip).join("")}</div>`) : "");
    },
  },
  {
    id: "crafting", stateKey: ["crafting", "craftSort", "craftingTodo", "craftingQ"], spriteFor: "", sprite: "furnace", icon: "🔨", label: "打造",
    sub: "制造配方的所需材料与获取方式", data: "CRAFTING", render: renderCrafting,
    resetFilter: (s) => { s.crafting = "全部"; s.craftSort = "default"; s.craftingTodo = false; s.craftingQ = ""; },
    indexExtra: (c) => [c.cat, c.source].concat((c.ingredients || []).map((i) => i.name)),
    detail: (c) => {
      const mats = (c.ingredients || []);
      return detailHead(itemIconHtml(c.id, c.name, GENERIC_ICON), c.name,
        esc(c.cat) + (c.count > 1 ? " · 每次打造产出 " + c.count + " 个" : "")) +
        detailCheckBar("crafting", c.id, "已造", "标记为已造") +
        detailSection("数值", kvGrid([
          ["分类", c.cat],
          ["售价", (c.sell ? c.sell + " 金" : "—")],
          ["每次产出", (c.count || 1) + " 个"],
          ["材料种类", mats.length + " 种"],
        ])) +
        detailSection("所需材料", `<div class="chip-list">${mats.map(craftMaterialChip).join("") || "<span class='muted'>—</span>"}</div>` +
          (mats.some((i) => NAME_INDEX.has(i.name)) ? `<p class="muted">带下划线的材料可点击查看。</p>` : "")) +
        (c.source ? detailSection("配方获取", `<p>${esc(c.source)}</p>`) : "") +
        detailSection("用途", `<p>${esc("打造完成后可用于农场经营、采矿或送礼。")}</p>`) +
        giftUsesSection(c.name) +
        bundleUsesSection(c.name) +
        craftedBySection(c.name);
    },
  },
  {
    id: "cooking", stateKey: ["cooking", "cookSort", "cookingTodo", "cookingQ"], spriteFor: "", sprite: "cookout-kit", icon: "🍳", label: "料理",
    sub: "菜肴的原料、回复体力和食用增益", data: "COOKING", render: renderCooking,
    resetFilter: (s) => { s.cooking = "全部"; s.cookSort = "default"; s.cookingTodo = false; s.cookingQ = ""; },
    indexExtra: (c) => [c.source].concat(c.buffs || []).concat((c.ingredients || []).map((i) => i.name)),
    detail: (c) => {
      const ing = (c.ingredients || []).map(ingredientChip).join(" ");
      return detailHead(itemIconHtml(c.id, c.name, GENERIC_ICON), c.name,
        (c.buffs && c.buffs.length ? "食用有增益" : "食用无增益") + (c.duration ? " · 持续 " + esc(c.duration) : "")) +
        detailCheckBar("cooking", c.id, "已烹", "标记为已烹") +
        detailSection("数值", kvGrid([
          ["售价", c.sell + " 金"],
          ["回复体力", String(c.edibility)],
          ["增益", (c.buffs && c.buffs.length) ? c.buffs.join(" / ") : "—"],
          ["持续时间", c.duration || "—"],
        ])) +
        detailSection("所需原料", `<div class="chip-list">${ing || "<span class='muted'>—</span>"}</div>` +
          ((c.ingredients || []).some((i) => NAME_INDEX.has(i.name)) ? `<p class="muted">带下划线的原料可点击查看。</p>` : "")) +
        (c.source ? detailSection("菜谱获取", `<p>${esc(c.source)}</p>`) : "") +
        detailSection("用途", `<p>${esc("可用于送礼、完成收集包或直接食用回复体力。")}</p>`) +
        giftUsesSection(c.name) +
        bundleUsesSection(c.name) +
        cookedBySection(c.name);
    },
  },
  {
    id: "seeds", stateKey: ["seeds", "seedSort"], spriteFor: "", sprite: "parsnip-seeds", icon: "🌱", label: "种子",
    sub: "各季节种子的价格、成熟时间与长成的作物", data: "SEEDS", render: renderSeeds,
    resetFilter: (s) => { s.seeds = "全部"; s.seedSort = "default"; },
    indexExtra: (s) => [s.crop, s.source, s.growthText],
    detail: (s) => detailHead(itemIconHtml(s.id, s.name, GENERIC_ICON), s.name,
      (s.crop ? "成熟后得到 " + s.crop : "成熟结果不固定") + " · " + seedGrowthText(s)) +
      detailSection("数值", kvGrid([
        ["售价", seedPriceText(s)],
        ["购买价", s.buy != null ? s.buy + " 金" : "—"],
        ["成熟时间", seedGrowthText(s)],
        ["季节", seasonLabel(s.season)],
      ])) +
      detailSection("获取方式", `<p>${esc(s.source || "—")}</p>` +
        (s.recipe ? `<p class="muted">配方 / 条件：${esc(s.recipe)}</p>` : "")) +
      detailSection("成熟结果", `<div class="chip-list">${seedCropChip(s)}</div>` +
        (s.crop && NAME_INDEX.has(s.crop) ? `<p class="muted">点击可查看成熟后得到的条目。</p>` : "")) +
      giftUsesSection(s.name) +
      bundleUsesSection(s.name),
  },
  {
    id: "fruittrees", stateKey: ["fruittrees", "treeSort"], spriteFor: "", sprite: "apple", icon: "🍎", label: "果树",
    sub: "果树的成熟周期、结果季节与果实价值", data: "FRUIT_TREES", render: renderFruitTrees,
    resetFilter: (s) => { s.fruittrees = "全部"; s.treeSort = "default"; },
    indexExtra: (t) => [t.fruit, t.sapling],
    detail: (t) => detailHead(itemIconHtml(t.id, t.fruit, GENERIC_ICON), t.name,
      esc(seasonLabel(t.season)) + "结果 · 成熟 " + t.growth + " 天") +
      detailSection("数值", kvGrid([
        ["果实", t.fruit],
        ["果实售价", t.fruitSell + " 金"],
        ["食用回复体力", String(t.edibility)],
        ["成熟时间", t.growth + " 天"],
        ["结果季节", seasonLabel(t.season)],
        ["树苗售价", t.saplingSell != null ? t.saplingSell + " 金" : "—"],
      ])) +
      detailSection("树苗", `<div class="chip-list">${saplingChip(t)}</div>` +
        (t.altSource ? `<p class="muted">其他获取方式：${esc(t.altSource)}</p>` : "")) +
      detailSection("果树通用规则", `<p>${esc(
        "需种在 3×3 空地中央，与其他果树至少间隔 2 格；果树不用浇水，冬季也不会死。" +
        "成熟后在对应季节每天产出一个果实，果实最多累积 3 天。" +
        "成熟一年后开始产出银星果实、两年金星、三年铱星。" +
        "温室与姜岛上的果树全年结果。"
      )}</p>` + (t.island ? `<p class="muted">本树在姜岛上全年结果。</p>` : "")) +
      /* 果实的用途：复用现有的四类反查区块（都按**物品名**索引，传果实名即可） */
      giftUsesSection(t.fruit) +
      bundleUsesSection(t.fruit) +
      cookedBySection(t.fruit) +
      craftedBySection(t.fruit),
  },
  {
    id: "trees", stateKey: ["trees"], spriteFor: "", sprite: "pine-tree", icon: "🌲", label: "树木",
    sub: "野生树木的种子、树液产物与砍伐掉落", data: "TREES", render: renderTrees,
    resetFilter: (s) => { s.trees = "全部"; },
    indexExtra: (t) => [t.seed, t.tapper, t.growthText],
    detail: (t) => detailHead(itemIconHtml(t.id, t.name, GENERIC_ICON), t.name,
      (t.seed ? "由 " + t.seed + " 种出" : "野生树木，无法种植") + " · 成熟 " +
      (t.growth == null ? (t.growthText || "不定") : t.growth + " 天")) +
      detailSection("数值", kvGrid([
        ["成熟时间", t.growth == null ? (t.growthText || "不定") : t.growth + " 天"],
        ["树液采集器", t.tapper || "不可安装"],
        ["种子", t.seed || "无（野生）"],
      ])) +
      /* 种子链路复用种子模块的反向索引（SEEDED_BY 按 seed.crop 建表，早已指向本树） */
      seededBySection(t.name) +
      (t.note ? detailSection("说明", `<p>${esc(t.note)}</p>`) : "") +
      detailSection("砍伐产出", `<p>${esc("砍倒树木可获得木材；桃花心木额外掉落硬木。树木全年生长，冬季不会枯死。")}</p>`),
  },
  {
    id: "animals", stateKey: ["animals"], spriteFor: "", sprite: "white-chicken", icon: "🐄", label: "动物",
    sub: "牧场动物的建筑、价格与产出", data: "ANIMALS", render: renderAnimals,
    resetFilter: (s) => { s.animals = "全部"; },
    indexExtra: (a) => [a.type, a.building, a.buyText].concat(a.produce || []),
    detail: (a) => detailHead(itemIconHtml(a.id, a.name, GENERIC_ICON), a.name,
      a.type + (a.building ? " · " + a.building : " · 宠物")) +
      detailSection("数值", kvGrid([
        ["类别", a.type],
        ["所需建筑", a.building || "无需建筑"],
        ["购买价格", a.buyprice != null ? a.buyprice + " 金" : (a.buyText || "不适用")],
      ])) +
      (a.produce && a.produce.length
        ? detailSection("产出", `<p>${a.produce.map((p) => nameChip(p)).join(" ")}</p>`)
        : "") +
      (a.note ? detailSection("说明", `<p>${esc(a.note)}</p>`) : "") +
      detailSection("饲养要点", `<p>${esc("动物需要先建好对应建筑才能购买；每天抚摸可提升好感度，好感度越高产物品质越好。鸡舍动物（鸡、鸭、兔、恐龙）的产物落在地板上，牛羊要用挤奶桶或剪刀采集，猪会在户外挖松露。")}</p>`),
  },
  {
    id: "products", stateKey: ["products"], spriteFor: "", sprite: "egg", icon: "🥚", label: "动物制品",
    sub: "牧场动物产出的蛋奶毛与其它制品", data: "ANIMAL_PRODUCTS", render: renderProducts,
    resetFilter: (s) => { s.products = "全部"; },
    indexExtra: (p) => [p.eng, p.sellText].concat((PRODUCT_BY.get(p.name) || []).map((a) => a.name)),
    detail: (p) => {
      const from = PRODUCT_BY.get(p.name) || [];
      const kinds = productKinds(p);
      const pc = productSellCalc(p);
      return detailHead(itemIconHtml(p.id, p.name, GENERIC_ICON), p.name,
        (from.length ? "由 " + from.map((a) => a.name).join(" / ") + " 产出" : "来源：" + p.source)) +
        detailSection("数值", kvGrid([
          [pc.badge ? "加成后售价" : "售价", pc.sell != null ? (pc.sell + " 金" + (pc.badge ? "（基础 " + p.sell + " 金 · " + pc.badge + "）" : "")) : (p.sellText || "不可出售")],
          ["回复体力", p.edibility != null ? String(p.edibility) : "不可食用"],
          ["品质分级", p.quality ? "有（普通 / 银 / 金 / 铱星）" : "无"],
          ["所属", kinds.join(" / ")],
        ])) +
        (p.quality && p.sell != null ? qualityPriceSection(p.sell, pc.mult, pc.badge ? "品质售价对照（含" + pc.badge + "）" : "品质售价对照") : "") +
        /* 反向索引：由这些动物产出（与种子模块的 SEEDED_BY 同一套做法） */
        (from.length ? detailSection("由这些动物产出",
          `<p>${from.map((a) => nameChip(a.name)).join(" ")}</p>`) : "") +
        detailSection("获取方式", `<p>${esc(p.source)}</p>`) +
        detailSection("用途", `<p>${esc(p.quality
          ? "可直接出售，也可放进蛋黄酱机 / 奶酪机 / 织布机加工成工匠制品；品质越高售价越高。"
          : "可直接出售，或作为其它配方的材料。")}</p>`);
    },
  },
  {
    id: "tools", stateKey: ["tools"], spriteFor: "", sprite: "axe", icon: "🪓", label: "工具",
    sub: "工具与升级、畜牧用品、鱼竿", data: "TOOLS", render: renderTools,
    resetFilter: (s) => { s.tools = "全部"; },
    indexExtra: (t) => [t.eng, t.soldby, t.source]
      .concat((t.tiers || []).map((x) => x.name))
      .concat((t.tiers || []).flatMap((x) => (x.materials || []).map((m) => m.name))),
    detail: (t) => detailHead(itemIconHtml(t.id, t.name, GENERIC_ICON), t.name,
      (TOOL_CAT_OF.get(t.id) || "其它") +
      (t.tiers && t.tiers.length ? " · 共 " + t.tiers.length + " 级" : "")) +
      detailSection("数值", kvGrid([
        ["类别", TOOL_CAT_OF.get(t.id) || "其它"],
        ["价格", toolCostText(t)],
        ["购买地点", t.soldby || "—"],
        ["升级档数", t.tiers && t.tiers.length ? t.tiers.length + " 级" : "不可升级"],
      ])) +
      (t.tiers && t.tiers.length ? detailSection("升级链", tierRows(t)) + tierTotalSection(t.tiers, "全升级链总账（从初阶升至满级）") : "") +
      (t.source ? detailSection("获取方式", `<p>${esc(t.source)}</p>`) : "") +
      detailSection("说明", `<p>${esc(t.tiers && t.tiers.length
        ? "基础工具在游戏开始时获得，可在铁匠铺用金币与金属锭逐级升级；升级同时提升效率与可破坏的对象范围。"
        : "在对应商店购买后即可使用；畜牧用品放在畜棚 / 鸡舍内生效。")}</p>`),
  },
  {
    id: "buildings", stateKey: ["buildings"], spriteFor: "", sprite: "coop", icon: "🏠", label: "建筑",
    sub: "农场建筑与镇上设施的造价、升级与营业信息", data: "BUILDINGS", render: renderBuildings,
    resetFilter: (s) => { s.buildings = "全部"; },
    indexExtra: (b) => [b.eng, b.address, b.openHours, b.closed, b.size]
      .concat(b.occupants || [])
      .concat((b.materials || []).map((m) => m.name))
      .concat((b.tiers || []).map((t) => t.name))
      .concat((b.tiers || []).flatMap((t) => (t.materials || []).map((m) => m.name))),
    detail: (b) => {
      const isLoc = b.type === "城镇地点";
      const bTierTotal = b.tiers && b.tiers.length > 1 ? tierTotalSection(b.tiers, "全升级链总账（连升至最高档）") : "";
      return detailHead(itemIconHtml(b.id, b.name, GENERIC_ICON, "icon-lg"), b.name,
        b.type + (b.tiers && b.tiers.length ? " · 可升级 " + b.tiers.length + " 档" : "")) +
        detailSection("数值", kvGrid(isLoc ? [
          ["类别", b.type],
          ["营业时间", b.openHours || "—"],
          ["休息日", b.closed || "全年无休"],
          ["位置", b.address || "—"],
        ] : [
          ["类别", b.type],
          ["建造价格", buildingCostText(b)],
          ["占地", b.size ? b.size + " 格" : "—"],
          ["容量", b.capacity != null ? "可养 " + b.capacity + " 只" : "—"],
        ])) +
        (!isLoc && b.materials && b.materials.length
          ? detailSection("所需材料", `<p>${b.materials.map((m) => nameChip(m.name) + " ×" + m.qty).join("　")}</p>`)
          : "") +
        (b.tiers && b.tiers.length ? detailSection("升级档位", tierRows(b)) : "") +
        (b.occupants && b.occupants.length
          ? detailSection("常驻居民", `<p>${b.occupants.map((n) => nameChip(n)).join(" ")}</p>`)
          : "") +
        detailSection("说明", `<p>${esc(isLoc
          ? "镇上的固定设施，按营业时间开放；节日或休息日可能不营业。"
          : "在木匠的商店找罗宾建造，通常需要三天完工；部分建筑可以继续升级。")}</p>`) +
        bTierTotal +
        farmLayoutSectionFor(b.id) +
        specialShopSection(b.id) +
        (b.id === "movie-theater"
          ? detailSection("全年 8 部排片 & 村民喜好零食", `<p class="muted">${esc(MOVIE_GUIDE.tip)}</p><div class="dash-list">${MOVIE_GUIDE.movies.map((m) => `<div class="dash-item"><span class="badge brown">${esc(m.season)}</span><b>${esc(m.name)}</b><span class="dash-sub">最爱：${esc(m.loves)} · 零食：<b>${esc(m.snack)}</b></span></div>`).join("")}</div>`)
          : "");
    },
  },
  {
    id: "weapons", stateKey: ["weapons"], spriteFor: "", sprite: "galaxy-sword", icon: "⚔️", label: "武器",
    sub: "剑 / 匕首 / 棍棒 / 弹弓的伤害、暴击与附加属性", data: "WEAPONS", render: renderWeapons,
    resetFilter: (s) => { s.weapons = "全部"; },
    indexExtra: (w) => [w.type, w.damage, w.recipe].concat((w.stats || []).map((x) => x.name)),
    detail: (w) => detailHead(itemIconHtml(w.id, w.name, GENERIC_ICON), w.name,
      (w.type || "武器") + (w.level != null ? " · 等级 " + w.level : "")) +
      detailSection("战斗数值", kvGrid([
        ["类型", w.type || "—"],
        ["等级", w.level != null ? String(w.level) : "—"],
        ["伤害", w.damage || "—"],
        ["暴击率", critText(w.csc)],
        ["附加属性", weaponStatText(w.stats)],
      ])) +
      detailSection("价格", kvGrid([
        ["售价", w.value != null ? w.value + " 金" : "不可出售"],
        ["商店价", w.gprice != null ? w.gprice + " 金" : "—"],
      ])) +
      (w.source ? detailSection("获取方式", `<p>${esc(w.source)}</p>`) : "") +
      detailSection("说明", `<p>${esc("伤害是最小-最大区间，实际伤害受攻击力与暴击影响；" +
        "剑攻守均衡、匕首攻速快且暴击率高、棍棒伤害高但攻速慢、弹弓是远程武器需要弹药。")}</p>`),
  },
  {
    id: "rings", stateKey: [], spriteFor: "", sprite: "iridium-band", icon: "💍", label: "戒指",
    sub: "戒指的效果、价格与获取方式", data: "RINGS", render: renderRings,
    indexExtra: (r) => [r.effect, r.gpriceText].concat((r.stats || []).map((s) => s.name)),
    detail: (r) => detailHead(itemIconHtml(r.id, r.name, GENERIC_ICON), r.name,
      (r.stats && r.stats.length ? r.stats.map((s) => s.name + " " + s.mod).join("、") : "特殊效果")) +
      detailSection("数值", kvGrid([
        ["效果", ringEffectText(r)],
        ["购买价", r.gprice != null ? r.gprice + " 金" : (r.gpriceText || "不可购买")],
        ["回收价", r.value != null ? r.value + " 金" : "—"],
      ])) +
      (r.effect && r.stats && r.stats.length ? detailSection("说明", `<p>${esc(r.effect)}</p>`) : "") +
      (r.source ? detailSection("获取方式", `<p>${esc(r.source)}</p>`) : "") +
      detailSection("佩戴建议", `<p>${esc("同时只能佩戴两枚戒指，效果可以叠加；" +
        "可打造的戒指在「打造」模块里有配方与材料。")}</p>`),
  },
  {
    id: "skills", stateKey: [], spriteFor: "", sprite: "skill-farming", icon: "🧑‍🌾", label: "技能",
    sub: "各技能每级解锁的配方，以及 5 级 / 10 级的职业选择", data: "SKILLS", render: renderSkills,
    /* 职业名与效果都进搜索索引：玩家常按「工匠」「农业学家」这类**职业名**找，而不是按技能名 */
    indexExtra: (s) => s.professions.map((p) => p.name)
      .concat(s.professions.reduce((a, p) => a.concat(p.desc || []), []))
      .concat(s.levels.map((l) => l.kind)),
    detail: (s) => detailHead(
      itemIconHtml(s.id, s.name, GENERIC_ICON, "icon-md"), s.name,
      s.levels.length + " 档配方 · " + s.professions.length + " 个职业") +
      detailSection("等级解锁",
        `<div class="skill-levels">${s.levels.map((l) => `
          <div class="skill-level">
            <span class="skill-lv">等级 ${l.lv}</span>
            <div class="chip-list">${l.items.map((n) => nameChip(n)).join("")}</div>
            <span class="muted skill-kind">${esc(l.kind)}</span>
          </div>`).join("")}</div>`) +
      detailSection("5 级：二选一（决定 10 级能选哪两个）",
        s.professions.filter((p) => p.tier === 5).map(skillProfBlock).join("")) +
      detailSection("10 级：在所选分支里再二选一",
        s.professions.filter((p) => p.tier === 5).map((b) => `
          <div class="prof-branch">
            <h5>选了「${esc(b.name)}」之后</h5>
            ${s.professions.filter((p) => p.tier === 10 && p.branch === b.name).map(skillProfBlock).join("")}
          </div>`).join("")),
  },
  {
    id: "locations", stateKey: ["locationsShopMode"], spriteFor: "", sprite: "warp-totem-island", icon: "🗺️", label: "地点",
    sub: "各区域的位置、解锁方式、常驻居民与可做的事", data: "LOCATIONS", render: renderLocations,
    resetFilter: (s) => { s.locationsShopMode = false; },
    /* 首段与章节摘要都进搜索索引：玩家常按「怎么去下水道」「矿车」这类**用途**找 */
    indexExtra: (l) => [l.intro]
      .concat(l.occupants || [])
      .concat((l.sections || []).map((s) => s.t + " " + s.b)),
    detail: (l) => detailHead(itemIconHtml(l.id, l.name, l.icon, "icon-lg"), l.name,
      (l.occupants && l.occupants.length ? "常驻 " + l.occupants.join("、") + " · " : "") +
      ((l.sections || []).length + " 个方面")) +
      detailSection("简介", `<p>${esc(l.intro)}</p>`) +
      (l.occupants && l.occupants.length
        ? detailSection("常驻居民", `<div class="chip-list">${l.occupants.map((n) => nameChip(n)).join("")}</div>`)
        : "") +
      specialShopSection(l.id) +
      ((l.sections || []).length
        ? detailSection("相关方面",
          `<div class="loc-sections">${l.sections.map((s) => `
            <div class="loc-section">
              <h5>${esc(s.t)}</h5>
              <p>${esc(s.b)}</p>
            </div>`).join("")}</div>`)
        : ""),
  },
  {
    id: "achievements", stateKey: ["achievementsTodo"], spriteFor: "", sprite: "perfection", icon: "🏆", label: "成就",
    sub: "成就的解锁条件、奖励物品，以及错过之后怎么补", data: "ACHIEVEMENTS", render: renderAchievements,
    resetFilter: (s) => { s.achievementsTodo = false; },
    /* 解锁条件与「补法」都进搜索索引：玩家常按「赚取」「结婚」这类**条件**找成就 */
    indexExtra: (a) => [a.desc, a.unlock, a.missed],
    detail: (a) => detailHead(itemIconHtml(a.id, a.name, "🏆", "icon-md"), a.name,
      a.hidden ? "隐藏成就" : "成就") +
      detailCheckBar("achievements", a.id, "已解锁", "标记为已解锁") +
      detailSection("解锁条件", `<p>${esc(a.desc)}</p>`) +
      (a.unlock ? detailSection("解锁奖励", `<p>${esc(a.unlock)}</p>`) : "") +
      /* 「错过了怎么补」来自页面的第二张表：同一个补法用 rowspan 管住了好几条成就 */
      (a.missed ? detailSection("错过了怎么补", `<p>${esc(a.missed)}</p>`) : ""),
  },
  {
    id: "calendar", stateKey: ["calSeason", "calRoutine"], sprite: "time-icon", icon: "📅", label: "日历",
    sub: "四季 28 天村民生日、节日与每周固定日程月历", data: "CALENDAR", render: renderCalendar,
    resetFilter: (s) => { s.calSeason = "春"; s.calRoutine = true; },
    indexExtra: (c) => [c.season, c.desc],
    detail: (c) => {
      const days = calendarSeasonDays(c.season);
      const fests = days.flatMap((d) => d.festivals.map((f) => ({ day: d.day, f })));
      const bdays = days.flatMap((d) => d.birthdays.map((n) => ({ day: d.day, n })));
      return detailHead(itemIconHtml("time-icon", c.name, GENERIC_ICON), c.name, c.season + "季 28 天总览") +
        detailSection("本季节日（" + fests.length + "）", fests.length
          ? `<div class="dash-list">${fests.map((x) => `<div class="dash-item"><span class="dash-date">${c.season} ${x.day}</span><span class="chip chip-link" data-goto-module="festivals" data-goto-id="${esc(x.f.id)}" role="button" tabindex="0">${esc(x.f.name)}</span><span class="dash-sub">${esc(x.f.location)} · ${esc(x.f.time)}</span></div>`).join("")}</div>`
          : `<p class="muted">本季暂无节日</p>`) +
        detailSection("本季村民生日（" + bdays.length + "）", bdays.length
          ? `<div class="dash-list">${bdays.map((x) => `<div class="dash-item"><span class="dash-date">${c.season} ${x.day}</span><span class="chip chip-link" data-goto-module="npc" data-goto-id="${esc(x.n.id)}" role="button" tabindex="0">${esc(x.n.name)}</span><span class="dash-sub">最爱：${(x.n.loves || []).slice(0, 3).map(linkChip).join(" ")}</span></div>`).join("")}</div>`
          : `<p class="muted">本季暂无村民生日</p>`);
    },
  },
  {
    id: "books", stateKey: ["booksTodo"], spriteFor: "", sprite: "book-price-catalogue", icon: "📖", label: "书籍",
    sub: "1.6 书摊 19 本永久被动书籍的获取渠道与效果（支持勾选已读）", data: "BOOKS", render: renderBooks,
    resetFilter: (s) => { s.booksTodo = false; },
    indexExtra: (b) => [b.sub, b.source, b.effect],
    detail: (b) => detailHead(itemIconHtml(b.id, b.name, GENERIC_ICON), b.name, "1.6 书籍 · " + esc(b.sub)) +
      detailCheckBar("books", b.id, "已读", "标记为已读") +
      detailSection("基础信息", kvGrid([["价格 / 渠道", b.sub], ["类型", "永久被动能力"]])) +
      detailSection("获取方式", `<p>${esc(b.source)}</p>`) +
      detailSection("永久效果", `<p>${esc(b.effect)}</p>`),
  },
  {
    id: "walnuts", stateKey: ["walnuts", "walnutsTodo"], sprite: "golden-walnut", icon: "🌰", label: "金核桃",
    sub: "姜岛 130 颗金核桃分区追踪清单（按颗数自动汇总）", data: "WALNUTS", render: renderWalnuts,
    countText: () => walnutCollectedCount() + " / " + walnutTotalCount() + " 颗",
    resetFilter: (s) => { s.walnuts = "全部"; s.walnutsTodo = false; },
    indexExtra: (w) => [w.region, w.source, w.effect].concat(w.spots || []),
    detail: (w) => detailHead(itemIconHtml("golden-walnut", w.name, GENERIC_ICON), w.name, esc(w.region) + " · " + w.qty + " 颗金核桃") +
      detailCheckBar("walnuts", w.id, "已收", "标记为已收") +
      detailSection("基础信息", kvGrid([["所属区域", w.region], ["核桃数量", w.qty + " 颗"]])) +
      detailSection("获取概览", `<p>${esc(w.source)}</p>`) +
      ((w.spots && w.spots.length)
        ? detailSection("具体位置与获取步骤", `<ul class="spot-list">${w.spots.map((s) => `<li>${esc(s)}</li>`).join("")}</ul>`)
        : ""),
  },
  {
    id: "farmmaps", stateKey: [], spriteFor: "", sprite: "farm", icon: "🏡", label: "农场地图",
    sub: "1.6 全 8 种开局农场地图的可耕地规模、特色与推荐流派对比", data: "FARM_MAPS", render: renderFarmMaps,
    indexExtra: (f) => [f.sub, f.source, f.effect],
    detail: (f) => detailHead(itemIconHtml(f.id, f.name, GENERIC_ICON, "icon-lg"), f.name, "农场地图 · " + esc(f.sub)) +
      detailSection("基础信息", kvGrid([["可耕地规模", f.sub], ["特色机制", f.source]])) +
      detailSection("适合玩法", `<p>${esc(f.effect)}</p>`),
  },
  {
    id: "mastery", stateKey: ["masteryTodo"], sprite: "perfection", icon: "⭐", label: "精通",
    sub: "1.6 精通山洞 5 大终局精通奖励与解锁清单（支持勾选）", data: "MASTERY", render: renderMastery,
    resetFilter: (s) => { s.masteryTodo = false; },
    indexExtra: (m) => [m.unlock, m.desc].concat(m.rewards || []),
    detail: (m) => detailHead(itemIconHtml(m.iconId, m.name, GENERIC_ICON, "icon-md"), m.name, "1.6 精通山洞终局奖励") +
      detailCheckBar("mastery", m.id, "已精通", "标记为已精通") +
      detailSection("解锁条件", `<p>${esc(m.unlock)}</p>`) +
      detailSection("解锁奖励", `<div class="chip-list">${m.rewards.map((r) => linkChip(r.replace(/（.*）$/, ""))).join("")}</div>`) +
      detailSection("效果说明", `<p>${esc(m.desc)}</p>`),
  },
  {
    id: "trinkets", stateKey: ["trinkets"], sprite: "trinket-fairy-box", icon: "✨", label: "饰品与附魔",
    sub: "1.6 战斗饰品（8 种）、火山锻造附魔（10 种）与武器宝石锻造速查（6 种）", data: "TRINKETS", render: renderTrinkets,
    resetFilter: (s) => { s.trinkets = "全部"; },
    indexExtra: (t) => [t.cat, t.sub, t.target, t.source, t.effect, t.gem],
    detail: (t) => {
      const mats = t.gem ? [t.gem, "火山晶石"] : (t.cat === "附魔" ? ["五彩碎片", "火山晶石"] : []);
      return detailHead(itemIconHtml(t.sprite, t.name, GENERIC_ICON), t.name, esc(t.cat + " · " + t.target)) +
        detailSection("基础信息", kvGrid([["分类", t.cat], ["定位 / 效果", t.target], ["规格 / 消耗", t.sub]])) +
        (mats.length ? detailSection("所需材料", `<div class="chip-list">${mats.map(linkChip).join("")}</div>`) : "") +
        detailSection("获取 / 锻造方式", `<p>${esc(t.source)}</p>`) +
        detailSection("详细效果", `<p>${esc(t.effect)}</p>`);
    },
  },
  {
    id: "notes", stateKey: ["notes", "notesTodo"], sprite: "book-book-of-mysteries", icon: "📜", label: "秘密纸条",
    sub: "25 张秘密纸条与 11 张姜岛日记残页的藏宝位置、谜题解法与奖励", data: "SECRET_NOTES", render: renderNotes,
    resetFilter: (s) => { s.notes = "全部"; s.notesTodo = false; },
    indexExtra: (n) => [n.cat, n.loc, n.reward, n.solution],
    detail: (n) => detailHead(itemIconHtml("book-book-of-mysteries", n.name, GENERIC_ICON), n.name, esc(n.cat + " · #" + n.num)) +
      detailCheckBar("notes", n.id, "已解", "标记为已解") +
      detailSection("基础信息", kvGrid([["分类", n.cat], ["关键地点", n.loc], ["核心奖励", n.reward]])) +
      detailSection("精确解法与坐标", `<p>${esc(n.solution)}</p>`),
  },
];

function sumTiersCostAndMats(tiers) {
  let totalGold = 0;
  const matMap = new Map();
  (tiers || []).forEach((t) => {
    const g = Number(String(t.cost == null ? "" : t.cost).replace(/,/g, ""));
    if (Number.isFinite(g) && g > 0) totalGold += g;
    (t.materials || []).forEach((m) => {
      if (!m || !m.name) return;
      matMap.set(m.name, (matMap.get(m.name) || 0) + (Number(m.qty) || 1));
    });
  });
  const materials = [...matMap.entries()].map(([name, qty]) => ({ name, qty }));
  return { totalGold, materials };
}
function tierTotalSection(tiers, title) {
  if (!Array.isArray(tiers) || tiers.length < 2) return "";
  const sum = sumTiersCostAndMats(tiers);
  if (!sum.totalGold && !sum.materials.length) return "";
  const chips = sum.materials.map((m) =>
    NAME_INDEX.has(m.name)
      ? `<span class="chip chip-link" data-goto-module="${esc(NAME_INDEX.get(m.name).module)}" data-goto-id="${esc(NAME_INDEX.get(m.name).id)}" role="button" tabindex="0">${esc(m.name)} ×${m.qty}</span>`
      : `<span class="chip">${esc(m.name)} ×${m.qty}</span>`
  ).join("");
  return detailSection(title || "全升级链总账（连升至满级）",
    `<p>累计金币：<b class="gold-text">${sum.totalGold.toLocaleString("zh-CN")} 金</b></p>` +
    (chips ? `<div class="chip-list" style="margin-top:6px">${chips}</div>` : ""));
}
const MODULE_DATA = {
  CROPS, COLLECTIBLES, FISH, MINERALS, MONSTERS, QUESTS, NPCS, FESTIVALS, EVENTS,
  BUNDLES, BUNDLE_ROOMS, COOKING, CRAFTING, ARTISAN, ARTIFACTS, MUSEUM_MINERALS, SEEDS, FRUIT_TREES, TREES, ANIMALS,
  ANIMAL_PRODUCTS, TOOLS, BUILDINGS, WEAPONS, RINGS, SKILLS, LOCATIONS, ACHIEVEMENTS, CALENDAR, BOOKS, WALNUTS, FARM_MAPS,
  MASTERY, TRINKETS, SECRET_NOTES,
};
/* 打造的分类清单：从数据派生，新增分类自动出现在筛选栏（避免「内容存在但不可达」） */
const CRAFT_CATS = [...new Set(CRAFTING.map((c) => c.cat))];
/* 博物馆可捐赠清单：古物 + 矿物（矿物沿用采矿模块的条目名） */
const MUSEUM_NAMES = ARTIFACTS.map((a) => a.name).concat(MUSEUM_MINERALS);

/* 注册表自洽化：解析 data 引用、补全缺省字段、按 id 建表 */
REGISTRY.forEach((s) => {
  s.dataRef = s.data;                    /* 数组名留档（自检与调试用） */
  s.data = MODULE_DATA[s.dataRef] || [];
  if (!s.stateKey) s.stateKey = [];
  if (!s.indexExtra) s.indexExtra = () => [];
  if (typeof s.resetFilter !== "function") s.resetFilter = () => {};
  if (typeof s.detail !== "function") s.detail = () => null;
});
const SECTION = Object.fromEntries(REGISTRY.map((s) => [s.id, s]));

/* 对外保持 MODULES 形状不变（banner 导航、自检第 6 节都读它） */
const MODULES = REGISTRY.map((s) => ({
  id: s.id, sprite: s.sprite, icon: s.icon, label: s.label, sub: s.sub, render: s.render,
  /* dataRef：数据数组名。自检侧据此由注册表反查数据，做到「加模块不用改测试」 */
  dataRef: s.dataRef,
  /* countSuffix：标题里计数后面的单位，默认「条」；收集包这类自带单位的模块传空串 */
  countSuffix: s.countSuffix,
}));

/* 筛选值 → 结果集（各渲染函数共用，避免同一段 filter 抄 9 遍） */
function selectBy(sectionId, key, value) {
  const list = SECTION[sectionId].data;
  return value === "全部" ? list.slice() : list.filter((x) => (x[key] || "").includes(value));
}
/* 详情渲染器：对外仍是 id → html（不认识/不存在的 id 返回 null，保持空值安全） */
function renderDetail(moduleId, id) {
  const sec = SECTION[moduleId];
  if (!sec || !id) return null;
  const item = sec.data.find((x) => x.id === id) ||
    (moduleId === "bundles" ? REMIXED_BUNDLES.find((x) => x.id === id) : null);
  if (!item) return null;
  try { return sec.detail(item); } catch (err) { return null; }
}
const DETAIL_RENDERERS = Object.fromEntries(REGISTRY.map((s) => [s.id, (id) => renderDetail(s.id, id)]));

/* 物品名 → 条目索引：由注册表驱动，新增模块自动进入（此前是逐个模块手写，
 * 加「料理」时就被漏掉，导致菜肴无法作为礼物/原料被跳转——正是 P0 要消灭的漏配模式）。
 * 支持 `aka` 别名——同一件东西在站内有多个叫法时（如「苹果」↔「苹果树」、「电池」↔「电池组」），
 * 别名也能被索引到。**别名不覆盖已有的正式名**：注册表靠前的模块优先（R53）。 */
const NAME_INDEX = (() => {
  const map = new Map();
  REGISTRY.forEach((sec) => sec.data.forEach((x) => {
    if (!map.has(x.name)) map.set(x.name, { module: sec.id, id: x.id });
  }));
  REGISTRY.forEach((sec) => sec.data.forEach((x) => {
    (x.aka || []).forEach((a) => { if (!map.has(a)) map.set(a, { module: sec.id, id: x.id }); });
  }));
  return map;
})();

/* 别名索引：别名 → 正式名（供反向索引与提示使用，确保双向联动不漏别名） */
const AKA_INDEX = (() => {
  const map = new Map();
  REGISTRY.forEach((sec) => sec.data.forEach((x) => {
    (x.aka || []).forEach((a) => { if (!map.has(a)) map.set(a, x.name); });
  }));
  return map;
})();

function indexWithAlias(map, rawName, item, dedupeKey) {
  const keys = [rawName];
  const canon = AKA_INDEX.get(rawName);
  if (canon && canon !== rawName) keys.push(canon);
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    if (!map.has(k)) map.set(k, []);
    const arr = map.get(k);
    if (!dedupeKey || !arr.some((x) => x[dedupeKey] === item[dedupeKey])) arr.push(item);
  }
}

function linkChip(name) {
  const hit = NAME_INDEX.get(name);
  if (!hit) return `<span class="chip">${esc(name)}</span>`;
  return `<span class="chip chip-link" data-goto-module="${hit.module}" data-goto-id="${esc(hit.id)}" role="button" tabindex="0" title="查看${esc(name)}">${chipMiniIconHtml(hit.module, hit.id)}${esc(name)}</span>`;
}
function machineChip(name) {
  const hit = NAME_INDEX.get(name);
  if (!hit) return `<span class="chip chip-machine">${esc(name)}</span>`;
  return `<span class="chip chip-machine chip-link" data-goto-module="${esc(hit.module)}" data-goto-id="${esc(hit.id)}" role="button" tabindex="0" title="查看${esc(name)}">${chipMiniIconHtml(hit.module, hit.id)}${esc(name)}</span>`;
}

/* 收集包物品 → 站内条目（用于交叉跳转）。
 * 两份来源：①站内已有条目名；②收集包物品自带的「同源 id」（如 wood → mining/木材，
 * 与站内 img/wood.png 同一套命名），后者能接住「词汇不同但同一物品」的情况。 */
const BUNDLE_ITEM_INDEX = (() => {
  const map = new Map();
  REGISTRY.forEach((s) => s.data.forEach((it) => { if (!map.has(it.name)) map.set(it.name, { module: s.id, id: it.id }); }));
  /* ⚠️ 别名也要进表，且必须与 NAME_INDEX 的口径一致（后置、不覆盖正式名）。
   * 少了这一遍，「苹果」「桃子」这类**以别名为准**的名字在收集包里就成了"假缺口"：
   * 缺口表里挂着、界面上渲染成不可点的灰 chip，而站内其实早就有落点（果树模块）。
   * 判据：站内只要有一个索引查别名，其它面向"物品名"的索引就必须一起查——
   * 两套口径并存，出问题的永远是查得少的那一套。 */
  REGISTRY.forEach((s) => s.data.forEach((it) => {
    (it.aka || []).forEach((a) => { if (!map.has(a)) map.set(a, { module: s.id, id: it.id }); });
  }));
  BUNDLES.forEach((b) => (b.items || []).forEach((it) => {
    const names = bundleItemNames(it);
    names.forEach((n) => {
      if (map.has(n) || !it.id) return;
      const host = REGISTRY.find((s) => s.data.some((x) => x.id === it.id));
      if (host) map.set(n, { module: host.id, id: it.id });
    });
  }));
  return map;
})();

/* 反向索引：物品名 → 需要它的收集包（详情页「用于收集包」一节用，含别名归并） */
const BUNDLE_USES = (() => {
  const map = new Map();
  BUNDLES.forEach((b) => (b.items || []).forEach((it) => {
    bundleItemNames(it).forEach((n) => indexWithAlias(map, n, b, "id"));
  }));
  return map;
})();
/* 详情页附加区块：该物品用于哪些收集包 */
function bundleUsesSection(name) {
  const list = BUNDLE_USES.get(name);
  if (!list || !list.length) return "";
  return detailSection("用于收集包", `<div class="chip-list">` +
    list.map((b) => `<span class="chip chip-link" data-goto-module="bundles" data-goto-id="${esc(b.id)}" role="button" tabindex="0" title="查看${esc(b.name)}">${esc(b.name)}</span>`).join("") +
    `</div>`);
}

/* 礼物反向索引：物品名 → 最爱它的村民（含别名归并）。
 * 「不可送礼」「（无礼物）」是数据里的占位说明，不是物品名，单独列出不参与跳转。 */
const GIFT_PLACEHOLDERS = ["不可送礼", "（无礼物）"];
const GIFT_USES = (() => {
  const map = new Map();
  const npcSec = REGISTRY.find((s) => s.id === "npc");
  if (!npcSec) return map;
  npcSec.data.forEach((n) => (n.loves || []).forEach((g) => {
    if (GIFT_PLACEHOLDERS.indexOf(g) >= 0) return;
    indexWithAlias(map, g, n, "id");
  }));
  return map;
})();
/* 村民卡片/详情里的礼物 chip：能对上条目的做成可跳转，对不上的保留纯文本 */
function giftChip(name) {
  if (GIFT_PLACEHOLDERS.indexOf(name) >= 0) return `<span class="chip chip-plain">${esc(name)}</span>`;
  const hit = NAME_INDEX.get(name);
  if (!hit) return `<span class="chip">${esc(name)}</span>`;
  return `<span class="chip chip-link" data-goto-module="${esc(hit.module)}" data-goto-id="${esc(hit.id)}" role="button" tabindex="0" title="查看${esc(name)}">${chipMiniIconHtml(hit.module, hit.id)}${esc(name)}</span>`;
}
/* 详情页附加区块：该物品能送给谁 */
function giftUsesSection(name) {
  const list = GIFT_USES.get(name);
  if (!list || !list.length) return "";
  return detailSection("送礼对象", `<div class="chip-list">` +
    list.map((n) => `<span class="chip chip-link" data-goto-module="npc" data-goto-id="${esc(n.id)}" role="button" tabindex="0" title="查看${esc(n.name)}">${chipMiniIconHtml("npc", n.id)}${esc(n.name)}</span>`).join("") +
    `</div>`);
}

/* 料理反向索引：原料名 → 用得到它的菜肴（详情页「用于料理」一节用，含别名归并） */
const COOKED_BY = (() => {
  const map = new Map();
  COOKING.forEach((c) => (c.ingredients || []).forEach((i) => indexWithAlias(map, i.name, c, "id")));
  return map;
})();
function cookedBySection(name) {
  const list = COOKED_BY.get(name);
  if (!list || !list.length) return "";
  return detailSection("用于料理", `<div class="chip-list">` +
    list.map((c) => `<span class="chip chip-link" data-goto-module="cooking" data-goto-id="${esc(c.id)}" role="button" tabindex="0" title="查看${esc(c.name)}">${chipMiniIconHtml("cooking", c.id)}${esc(c.name)}</span>`).join("") +
    `</div>`);
}
/* 料理的原料 chip 与增益 chip：原料能对上站内条目的可跳转（如「南瓜」→ 农作物） */
function ingredientChip(ing) {
  const hit = NAME_INDEX.get(ing.name);
  const label = esc(ing.name) + (ing.qty > 1 ? ` ×${ing.qty}` : "");
  if (!hit) return `<span class="chip">${label}</span>`;
  return `<span class="chip chip-link" data-goto-module="${esc(hit.module)}" data-goto-id="${esc(hit.id)}" role="button" tabindex="0" title="查看${esc(ing.name)}">${chipMiniIconHtml(hit.module, hit.id)}${label}</span>`;
}
function buffChips(buffs) {
  if (!buffs || !buffs.length) return "";
  return `<div class="buff-list">` + buffs.map((b) => `<span class="chip chip-buff">${esc(b)}</span>`).join("") + `</div>`;
}
/* 打造反向索引：材料名 → 用得到它的配方（详情页「用于打造」一节用，含别名归并） */
const CRAFTED_BY = (() => {
  const map = new Map();
  CRAFTING.forEach((r) => (r.ingredients || []).forEach((i) => indexWithAlias(map, i.name, r, "id")));
  return map;
})();
function craftedBySection(name) {
  const list = CRAFTED_BY.get(name);
  if (!list || !list.length) return "";
  return detailSection("用于打造", `<div class="chip-list">` +
    list.map((r) => `<span class="chip chip-link" data-goto-module="crafting" data-goto-id="${esc(r.id)}" role="button" tabindex="0" title="查看${esc(r.name)}">${esc(r.name)}</span>`).join("") +
    `</div>`);
}
/* 种子反向索引：结果物名 → 能种出它的种子（农作物/收集物详情页「由这些种子种出」一节用）。
 * 以**名字**为键，所以必须保证种子名唯一——自检里有「种子 id 无重复 + 名字无重复」断言兜底（R57）。 */
const SEEDED_BY = (() => {
  const map = new Map();
  SEEDS.forEach((s) => {
    if (!s.crop) return;
    if (!map.has(s.crop)) map.set(s.crop, []);
    if (!map.get(s.crop).some((x) => x.id === s.id)) map.get(s.crop).push(s);
  });
  return map;
})();
function seededBySection(name) {
  const list = SEEDED_BY.get(name);
  if (!list || !list.length) return "";
  return detailSection("由这些种子种出", `<div class="chip-list">` +
    list.map((s) => `<span class="chip chip-link" data-goto-module="seeds" data-goto-id="${esc(s.id)}" role="button" tabindex="0" title="查看${esc(s.name)}">${esc(s.name)}</span>`).join("") +
    `</div>`);
}
/* 种子卡片/详情里的结果物 chip：交给 NAME_INDEX 自动落到农作物 / 收集物 / 任意模块 */
function seedCropChip(s) {
  if (!s.crop) return `<span class="chip chip-plain">结果不固定</span>`;
  return linkChip(s.crop);
}

/* 左侧导航 5 大语义分组：不改 REGISTRY 顺序（保留 NAME_INDEX 同名优先级，R53），
 * 只在侧栏按游玩场景归组展示，降低 26 个模块平铺时的扫读成本。 */
const NAV_GROUPS = [
  { id: "farm",    label: "农场经营",   modules: ["crops", "seeds", "fruittrees", "trees", "animals", "products", "buildings", "farmmaps"] },
  { id: "craft",   label: "生产加工",   modules: ["artisan", "crafting", "cooking", "tools"] },
  { id: "explore", label: "探索与战斗", modules: ["collect", "fishing", "mining", "combat", "weapons", "rings", "trinkets", "locations", "walnuts", "notes"] },
  { id: "social",  label: "社交与剧情", modules: ["calendar", "npc", "events", "festivals", "quests"] },
  { id: "prog",    label: "进度与成长", modules: ["bundles", "artifacts", "skills", "mastery", "achievements", "books"] },
];

function buildNav() {
  const nav = $("#nav");
  /* 侧栏小标题：窄屏的图标条模式里由 CSS 隐藏 */
  const title = document.createElement("div");
  title.className = "nav-title";
  title.textContent = "模 块";
  nav.appendChild(title);

  const modMap = new Map(MODULES.map((m) => [m.id, m]));
  const rendered = new Set();

  function appendModBtn(m) {
    const b = document.createElement("button");
    b.className = "nav-item";
    b.dataset.module = m.id;
    const sec = REGISTRY.find((s) => s.id === m.id);
    const count = (sec && MODULE_DATA[sec.dataRef] ? MODULE_DATA[sec.dataRef].length : 0);
    /* title 在图标条模式（≤1120px，名称与计数被 CSS 隐藏）下是唯一的可读标签 */
    b.title = m.label + "（" + count + " 条）";
    b.innerHTML = moduleIconHtml(m) +
      `<span class="nav-label">${esc(m.label)}</span>` +
      `<span class="nav-count">${count}</span>`;
    b.addEventListener("click", () => gotoItem(m.id, null));
    nav.appendChild(b);
    rendered.add(m.id);
  }

  NAV_GROUPS.forEach((g) => {
    const grpMods = g.modules.map((id) => modMap.get(id)).filter(Boolean);
    if (!grpMods.length) return;
    const head = document.createElement("div");
    head.className = "nav-group-title";
    head.dataset.group = g.id;
    head.textContent = g.label;
    nav.appendChild(head);
    grpMods.forEach(appendModBtn);
  });

  /* 兜底：若将来新增模块忘了加入 NAV_GROUPS，仍追加到末尾保证可达 */
  MODULES.forEach((m) => { if (!rendered.has(m.id)) appendModBtn(m); });
}

function buildSections() {
  const page = $("#page");
  MODULES.forEach((m) => {
    const sec = document.createElement("section");
    sec.className = "module";
    sec.id = "module-" + m.id;
    sec.dataset.module = m.id;
    sec.hidden = true;
    sec.innerHTML = `
      <div class="module-head">
        <h2>${moduleIconHtml(m)}<span class="h2-label">${esc(m.label)}</span></h2>
        <p class="sub">${m.sub} · 共 <span id="${m.id}Count">0</span>${esc(m.countSuffix === undefined ? " 条" : m.countSuffix)}<span class="shown-count" id="shown-${m.id}"></span></p>
      </div>
      <div class="module-body" id="body-${m.id}"></div>`;
    page.appendChild(sec);
  });
}

/* ============================================================
 * 深链接与状态记忆（URL hash：#模块id/条目id）
 * ------------------------------------------------------------
 * 攻略站的常用入口是「搜到某条目 → 把链接发给队友」，所以刷新、分享、
 * 浏览器前进后退都要能回到同一条目。hash 只影响片段、不触发整页刷新。
 * ============================================================ */
const LAST_MODULE_KEY = "xlg.lastModule.v1";

/* routerGuard：程序化写 hash 时置位，避免 hashchange 再跑一遍造成重复跳转 */
let routerGuard = false;

function readSetting(key) {
  try { return localStorage.getItem(key); } catch (err) { return null; }
}
function writeSetting(key, val) {
  try { localStorage.setItem(key, val); } catch (err) { /* 隐私模式下忽略 */ }
}
/* 解析 #模块/条目；两段都要通过校验，非法输入一律安全降级 */
function parseHash(hash) {
  const raw = String(hash == null ? "" : hash).replace(/^#/, "");
  if (!raw) return { module: null, item: null };
  const parts = raw.split("/");
  let module = null, item = null;
  try { module = parts[0] ? decodeURIComponent(parts[0]) : null; } catch (err) { module = parts[0] || null; }
  try { item = parts.length > 1 && parts[1] ? decodeURIComponent(parts[1]) : null; } catch (err) { item = parts[1] || null; }
  if (module && !SECTION[module]) return { module: null, item: null };
  if (item && module && !SECTION[module].data.some((x) => x.id === item)) return { module, item: null };
  return { module, item };
}
function hashFor(moduleId, itemId) {
  return "#" + encodeURIComponent(moduleId) + (itemId ? "/" + encodeURIComponent(itemId) : "");
}
function currentHash() {
  return (typeof location !== "undefined" && location.hash) || "";
}
/* 写 URL 分两种粒度（R41）：
 *   replace（默认）——模块切换只是"就地改写"，不压历史，否则后退要按很多次；
 *   push——「打开某条目详情」才压一条，这样后退键正好关掉弹窗、回到浏览态。 */
function setRouteHash(moduleId, itemId, mode) {
  if (typeof history === "undefined") return;
  const next = hashFor(moduleId, itemId);
  if (currentHash() === next) return;
  routerGuard = true;
  try {
    if (mode === "push" && history.pushState) history.pushState(history.state, "", next);
    else if (history.replaceState) history.replaceState(history.state, "", next);
  } catch (err) { /* file:// 等场景忽略 */ }
  routerGuard = false;
}
function currentModuleId() {
  const active = MODULES.find((m) => {
    const sec = $(`#module-${m.id}`);
    return sec && !sec.hidden;
  });
  return active ? active.id : MODULES[0].id;
}
/* 默认落地模块：优先 URL，其次上次访问，最后第一个模块 */
function defaultModuleId() {
  return parseHash(currentHash()).module || readSetting(LAST_MODULE_KEY) || MODULES[0].id;
}
/* 跳到某个条目：重置目标模块筛选 → 切换 → 高亮滚动。搜索、深链接共用这一条路径。 */
function gotoItem(moduleId, itemId) {
  const sec = SECTION[moduleId];
  if (!sec) return false;
  if (itemId && !sec.data.some((x) => x.id === itemId)) itemId = null;
  resetModuleFilter(moduleId);
  switchModule(moduleId);
  writeSetting(LAST_MODULE_KEY, moduleId);
  setRouteHash(moduleId, itemId);
  const body = $(`#body-${moduleId}`);
  document.querySelectorAll(".is-highlight").forEach((n) => n.classList.remove("is-highlight"));
  const el = body && itemId ? body.querySelector(`[data-id="${itemId}"]`) : null;
  if (el) {
    void el.offsetWidth;   // 重新触发动画
    el.classList.add("is-highlight");
    if (typeof el.scrollIntoView === "function") el.scrollIntoView({ behavior: "smooth", block: "center" });
  }
  return true;
}
/* 启动时按 URL 落地：有 #模块 → 切过去；带条目 → 重置筛选并直接展开详情 */
function restoreRoute() {
  const route = parseHash(currentHash());
  const moduleId = route.module || defaultModuleId();
  if (!SECTION[moduleId]) return false;
  switchModule(moduleId);
  writeSetting(LAST_MODULE_KEY, moduleId);
  if (route.item) {
    resetModuleFilter(moduleId);
    switchModule(moduleId);
    openDetail(moduleId, route.item);
  }
  setRouteHash(moduleId, route.item);
  return true;
}

/* 导航在宽屏是**左侧竖栏**（可纵向滚动）、窄屏变回**顶部横排**（可横向滚动），
 * 所以这里要**看轴向**：哪个方向真的溢出了，就调那个方向的滚动量。
 * 判定用 scrollWidth/Height 与 client 尺寸比较，而不是读媒体查询——
 * 布局由 CSS 决定，JS 只负责"让当前项可见"，不重复一套断点（两处断点必然走偏）。 */
function ensureNavVisible(btn) {
  const nav = $("#nav");
  if (!nav || !btn) return;
  /* test/check.js 的 DOM 模拟没有布局引擎，这些 API 不存在（R2：一律判存不裸调） */
  if (typeof nav.getBoundingClientRect !== "function") return;
  if (typeof btn.getBoundingClientRect !== "function") return;
  const nr = nav.getBoundingClientRect();
  const br = btn.getBoundingClientRect();
  if (!nr || !br || typeof nr.left !== "number") return;

  /* 横向：装在窄屏顶部的那条 */
  if (typeof nav.scrollWidth === "number" && nav.scrollWidth > nav.clientWidth + 1) {
    if (br.left < nr.left) nav.scrollLeft -= (nr.left - br.left) + 8;
    else if (br.right > nr.right) nav.scrollLeft += (br.right - nr.right) + 8;
  }
  /* 纵向：装在宽屏左侧的那一列 */
  if (typeof nav.scrollHeight === "number" && nav.scrollHeight > nav.clientHeight + 1) {
    if (br.top < nr.top) nav.scrollTop -= (nr.top - br.top) + 8;
    else if (br.bottom > nr.bottom) nav.scrollTop += (br.bottom - nr.bottom) + 8;
  }
}

function switchModule(id) {
  ensureModuleRendered(id);
  MODULES.forEach((m) => {
    const active = m.id === id;
    const sec = $(`#module-${m.id}`);
    if (sec) sec.hidden = !active;
    const navBtn = $(`.nav-item[data-module="${m.id}"]`);
    if (navBtn) {
      navBtn.classList.toggle("is-active", active);
      if (active) ensureNavVisible(navBtn);
    }
  });
}

/* 全局搜索跳转前清空该模块筛选，避免目标条目被当前筛选条件挡住（R18）。
 * 重置逻辑由注册表提供，新增模块自动获得该能力。 */
function resetModuleFilter(moduleId) {
  const sec = SECTION[moduleId];
  if (!sec) return;
  sec.resetFilter(state);
  sec.render();
}

/* ============================================================
 * 全局搜索
 * ============================================================ */
/* 索引项 = 名字 + 注册表声明的附加关键词（用途/掉落/礼物/地点…），
 * 让「按用途找东西」这类攻略站最常见的查法可用。 */
function indexTerms(item) {
  if (!item) return [];
  const idStr = item.id ? String(item.id) : "";
  const idWords = idStr ? idStr.replace(/-/g, " ") : "";
  return [item.name, idStr, idWords, item.use, item.note, item.desc, item.objective, item.location, item.type]
    .concat(Array.isArray(item.aka) ? item.aka : [])
    .concat(Array.isArray(item.season) ? item.season : [])
    .concat(item.drops || [])
    .concat(item.loves || [])
    .filter(Boolean);
}
function buildIndex() {
  const out = [];
  const pushExtra = (module, id, name, extraTerms, action, tagLabel) => {
    const idLower = String(id || "").toLowerCase();
    const nameLower = String(name || "").toLowerCase();
    out.push({
      module, id, name, nameLower, idLower,
      idSpace: idLower.replace(/-/g, " "),
      action: action || "",
      tagLabel: tagLabel || "",
      kw: [name, id, idLower.replace(/-/g, " ")].concat(extraTerms || []).filter(Boolean).join(" ").toLowerCase(),
    });
  };
  REGISTRY.forEach((sec) => {
    sec.data.forEach((item) => {
      const idLower = String(item.id || "").toLowerCase();
      const nameLower = String(item.name || "").toLowerCase();
      out.push({
        module: sec.id,
        id: item.id,
        name: item.name,
        nameLower: nameLower,
        idLower: idLower,
        idSpace: idLower.replace(/-/g, " "),
        kw: indexTerms(item).concat(sec.indexExtra(item) || []).filter(Boolean).join(" ").toLowerCase(),
      });
    });
  });
  /* 补齐搜索死角：混搭收集包 / 公会清除目标 / 4 大特色商店 / 星之果实与钱包 / 1.6 趣味专题 */
  REMIXED_BUNDLES.forEach((b) => {
    pushExtra("bundles", b.id, b.name, [b.room, b.replaces, "混搭收集包", "remixed"].concat((b.items || []).map((i) => i.name)), "remix-bundle", "混搭收集包");
  });
  SLAYER_GOALS.forEach((g) => {
    pushExtra("combat", g.id, "公会清除目标 · " + g.name, [g.reward, g.loc, g.effect, "冒险家公会"], "slayer", "公会目标");
  });
  SPECIAL_SHOPS.forEach((s) => {
    pushExtra("locations", s.locId, s.name, [s.where, "特色兑换商店"].concat(s.items.flatMap((i) => [i.get, i.cost, i.when])), "shop", "兑换商店");
  });
  WALLET_ITEMS.forEach((w) => {
    pushExtra("achievements", w.id, w.name, [w.cat, w.source, w.effect], w.cat === "星之果实" ? "stardrops" : "wallet", w.cat);
  });
  pushExtra("quests", "extras-raccoon", "1.6 浣熊家族任务线 & 镇长家奖品机", ["浣熊", "大树桩", "奖品机", "奖品券", "星之果茶", "胡萝卜种子", "妖精粉"], "extras:raccoon", "1.6 专题");
  pushExtra("npc", "extras-movie", "电影院轮播排片 & 村民喜好零食", ["电影院", "电影", "零食", "星之果冰沙", "松露爆米花"], "extras:movie", "1.6 专题");
  pushExtra("animals", "extras-pet", "1.6 宠物 5 心回礼 & 黄金动物饼干排行", ["宠物", "猫", "狗", "乌龟", "黄金动物饼干", "双倍产出"], "extras:pet", "1.6 专题");
  FARM_LAYOUT_GUIDES.forEach((g) => {
    pushExtra("farmmaps", g.id, g.name, [g.badge, g.summary].concat(g.steps || []), "farm-layout", "布局速查");
  });
  return out;
}
function searchIndexEntries(index, kw) {
  const q = String(kw || "").trim().toLowerCase();
  if (!q) return [];
  const scored = [];
  for (let i = 0; i < index.length; i++) {
    const e = index[i];
    if (!e.kw.includes(q)) continue;
    let score = 1;
    if (e.nameLower === q || e.idLower === q || e.idSpace === q) score = 4;
    else if (e.nameLower.startsWith(q) || e.idLower.startsWith(q) || e.idSpace.startsWith(q)) score = 3;
    else if (e.nameLower.includes(q) || e.idLower.includes(q) || e.idSpace.includes(q)) score = 2;
    scored.push({ entry: e, score: score, order: i });
  }
  scored.sort((a, b) => (b.score - a.score) || (a.order - b.order));
  return scored.map((x) => x.entry);
}
const MODULE_LABEL = Object.fromEntries(REGISTRY.map((s) => [s.id, s.label]));

function initGlobalSearch() {
  const index = buildIndex();
  const input = $("#globalSearch");
  const drop = $("#searchDrop");
  if (!input || !drop) return;

  let curHits = [];
  let activeIdx = 0;

  function searchHits(kw) {
    return searchIndexEntries(index, kw);
  }

  function recentHits() {
    return readRecent().map((r) => {
      const sec = SECTION[r.module];
      const item = sec && Array.isArray(sec.data) ? sec.data.find((x) => x.id === r.id) : null;
      return item ? { module: r.module, id: r.id, name: item.name, action: "", tagLabel: MODULE_LABEL[r.module] } : null;
    }).filter(Boolean);
  }

  function highlightMatchHtml(text, q) {
    const raw = String(text || "");
    const needle = String(q || "").trim();
    if (!needle) return esc(raw);
    const idx = raw.toLowerCase().indexOf(needle.toLowerCase());
    if (idx < 0) return esc(raw);
    return esc(raw.slice(0, idx)) +
      `<mark class="search-mark">${esc(raw.slice(idx, idx + needle.length))}</mark>` +
      esc(raw.slice(idx + needle.length));
  }

  function renderDrop(kw) {
    const q = String(kw || "").trim().toLowerCase();
    if (!q) {
      curHits = recentHits();
      if (!curHits.length) { activeIdx = 0; drop.hidden = true; drop.innerHTML = ""; return; }
      if (activeIdx >= curHits.length) activeIdx = 0;
      drop.innerHTML = `<div class="search-head">最近浏览</div>` + curHits.map((h, i) => `
        <div class="search-item${i === activeIdx ? " is-active" : ""}" data-module="${h.module}" data-id="${esc(h.id)}" data-action="" data-idx="${i}">
          <span class="mod-tag">${esc(h.tagLabel)}</span>
          <span class="name">${esc(h.name)}</span>
          <span class="search-id">${esc(h.id)}</span>
        </div>`).join("");
      drop.hidden = false;
      return;
    }
    curHits = searchHits(kw).slice(0, 8);
    if (activeIdx >= curHits.length) activeIdx = 0;
    if (!curHits.length) {
      drop.innerHTML = `<div class="search-empty">没有匹配「${esc(q)}」的结果</div>`;
    } else {
      drop.innerHTML = curHits.map((h, i) => `
        <div class="search-item${i === activeIdx ? " is-active" : ""}" data-module="${h.module}" data-id="${esc(h.id)}" data-action="${esc(h.action || "")}" data-idx="${i}">
          <span class="mod-tag">${esc(h.tagLabel || MODULE_LABEL[h.module])}</span>
          <span class="name">${highlightMatchHtml(h.name, q)}</span>
          <span class="search-id">${esc(h.id)}</span>
        </div>`).join("");
    }
    drop.hidden = false;
  }

  function pickHit(hit) {
    if (!hit) return;
    const act = hit.action || "";
    if (act === "remix-bundle") {
      state.bundleMode = "remixed";
      state.bundles = "全部";
      switchModule("bundles");
      renderBundles();
      openDetail("bundles", hit.id);
    } else if (act === "slayer") {
      state.combat = "公会目标";
      switchModule("combat");
      renderCombat();
    } else if (act === "shop") {
      state.locationsShopMode = true;
      switchModule("locations");
      renderLocations();
    } else if (act === "stardrops" || act === "wallet") {
      state.achTab = act;
      switchModule("achievements");
      renderAchievements();
    } else if (act === "extras:raccoon") {
      state.quests = "浣熊与奖品机";
      switchModule("quests");
      renderQuests();
    } else if (act === "extras:movie") {
      state.npc = "电影院喜好";
      switchModule("npc");
      renderNpc();
    } else if (act === "extras:pet") {
      state.animals = "宠物与饼干";
      switchModule("animals");
      renderAnimals();
    } else if (act === "farm-layout") {
      state.farmMapsMode = "layouts";
      switchModule("farmmaps");
      renderFarmMaps();
    } else {
      gotoItem(hit.module, hit.id);
    }
    curHits = [];
    activeIdx = 0;
    drop.hidden = true;
    input.value = "";
    input.blur();
  }

  input.addEventListener("input", () => { activeIdx = 0; renderDrop(input.value); });
  input.addEventListener("focus", () => renderDrop(input.value));
  input.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { drop.hidden = true; input.blur(); return; }
    if (e.key === "ArrowDown") {
      if (!curHits.length) curHits = searchHits(input.value).slice(0, 8);
      if (!curHits.length) return;
      if (e.preventDefault) e.preventDefault();
      activeIdx = (activeIdx + 1) % curHits.length;
      renderDrop(input.value);
      return;
    }
    if (e.key === "ArrowUp") {
      if (!curHits.length) curHits = searchHits(input.value).slice(0, 8);
      if (!curHits.length) return;
      if (e.preventDefault) e.preventDefault();
      activeIdx = (activeIdx - 1 + curHits.length) % curHits.length;
      renderDrop(input.value);
      return;
    }
    /* 回车直达当前高亮结果（默认第一条）：搜索后不必再用鼠标去点下拉项 */
    if (e.key === "Enter") {
      const hits = curHits.length ? curHits : searchHits(input.value);
      const hit = hits[activeIdx] || hits[0];
      if (!hit) return;
      if (e.preventDefault) e.preventDefault();
      pickHit(hit);
    }
  });

  drop.addEventListener("mousedown", (e) => {
    const item = e.target.closest(".search-item");
    if (!item) return;
    e.preventDefault();
    pickHit({ module: item.dataset.module, id: item.dataset.id, action: item.dataset.action || "" });
  });

  document.addEventListener("click", (e) => {
    if (!e.target.closest(".topbar-search")) drop.hidden = true;
  });

  /* 全局快捷键：按 / 或 Ctrl+K / Cmd+K 快速聚焦搜索框 */
  document.addEventListener("keydown", (e) => {
    const isSlash = e.key === "/" && !e.ctrlKey && !e.metaKey && !e.altKey;
    const isCmdK = (e.key === "k" || e.key === "K") && (e.ctrlKey || e.metaKey);
    if (!isSlash && !isCmdK) return;
    const ae = document.activeElement;
    const tag = ae && ae.tagName ? String(ae.tagName).toUpperCase() : "";
    if (isSlash && (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT")) return;
    const modal = $("#modal");
    if (isSlash && modal && !modal.hidden) return;
    if (e.preventDefault) e.preventDefault();
    if (typeof input.focus === "function") input.focus();
    if (typeof input.select === "function") input.select();
  });
}

/* ============================================================
 * 详情弹窗（9 个模块全覆盖）
 * ============================================================ */
function raw(html) { return { __raw: html }; }

/* 金额展示：负数统一标红警示（如向日葵种子价高于售价） */
function money(n) {
  return n < 0 ? raw(`<b class="neg-text">${n} 金</b>`) : n + " 金";
}

function detailHead(iconHtml, name, sub) {
  return `<div class="modal-head">${iconHtml}<div><h3>${esc(name)}</h3><p class="role">${sub}</p></div></div>`;
}
function detailSection(title, inner) {
  return `<div class="modal-section"><h4>${esc(title)}</h4>${inner}</div>`;
}
function kvGrid(pairs) {
  return `<div class="detail-kv">${pairs.map(([k, v]) => {
    const val = (v && typeof v === "object" && "__raw" in v) ? v.__raw : esc(v);
    return `<div class="kv-cell"><span class="kv-k">${esc(k)}</span><span class="kv-v">${val}</span></div>`;
  }).join("")}</div>`;
}


let lastFocused = null;
let activeDetailCtx = null;
const RECENT_KEY = "xlg.recent.v1";
const MEMO_KEY = "xlg.memo.v1";
function readRecent() {
  try {
    const arr = JSON.parse(localStorage.getItem(RECENT_KEY) || "[]");
    if (!Array.isArray(arr)) return [];
    return arr.filter((x) => x && SECTION[x.module] && typeof x.id === "string").slice(0, 6);
  } catch (err) { return []; }
}
function recordRecent(moduleId, id) {
  if (!SECTION[moduleId] || !id) return;
  const list = readRecent().filter((x) => !(x.module === moduleId && x.id === id));
  list.unshift({ module: moduleId, id });
  try { localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, 6))); } catch (err) { /* 忽略 */ }
}
function readMemo() {
  try { return String(localStorage.getItem(MEMO_KEY) || ""); } catch (err) { return ""; }
}
function writeMemo(text) {
  try {
    const s = String(text || "").slice(0, 4000);
    if (!s) localStorage.removeItem(MEMO_KEY);
    else localStorage.setItem(MEMO_KEY, s);
  } catch (err) { /* 忽略 */ }
}
function detailNeighbor(moduleId, id, delta) {
  const sec = SECTION[moduleId];
  if (!sec || !Array.isArray(sec.data) || sec.data.length < 2) return null;
  const idx = sec.data.findIndex((x) => x.id === id);
  if (idx < 0) return null;
  const nextIdx = (idx + delta + sec.data.length) % sec.data.length;
  return sec.data[nextIdx] || null;
}

function openPanelModal(html) {
  activeDetailCtx = null;
  const content = $("#modalContent");
  const modal = $("#modal");
  if (!content || !modal) return null;
  content.innerHTML = html;
  modal.hidden = false;
  document.body.style.overflow = "hidden";
  if (document.activeElement) lastFocused = document.activeElement;
  const btn = $("#modalClose");
  if (btn && typeof btn.focus === "function") btn.focus();
  return content;
}

/* ============================================================
 * 全站进度总览面板（6 大收集系统一屏查看 + 一键导入/导出）
 * ============================================================ */
function progressOverviewData() {
  const doneBundles = doneBundleCount();
  const donated = museumDonatedCount();
  const nextReward = MUSEUM_REWARDS.find((r) => donated < r.need) || null;
  return {
    rows: [
      { id: "bundles",      label: "社区中心收集包", done: doneBundles,                  total: BUNDLES.length,      unit: "包" },
      { id: "artifacts",    label: "博物馆捐赠",     done: donated,                      total: MUSEUM_NAMES.length, unit: "件", note: nextReward ? `再捐 ${nextReward.need - donated} 件：${nextReward.reward}` : "已达成全部博物馆里程碑" },
      { id: "fishing",      label: "钓鱼图鉴",       done: checkedCount("fishing"),      total: FISH.length,         unit: "种" },
      { id: "cooking",      label: "料理图鉴",       done: checkedCount("cooking"),      total: COOKING.length,      unit: "道" },
      { id: "crafting",     label: "打造图鉴",       done: checkedCount("crafting"),     total: CRAFTING.length,     unit: "项" },
      { id: "achievements", label: "成就进度",       done: checkedCount("achievements"), total: ACHIEVEMENTS.length, unit: "项" },
      { id: "books",        label: "1.6 书籍",       done: checkedCount("books"),        total: BOOKS.length,        unit: "本" },
      { id: "walnuts",      label: "姜岛金核桃",     done: walnutCollectedCount(),       total: walnutTotalCount(),  unit: "颗" },
      { id: "mastery",      label: "1.6 精通山洞",   done: checkedCount("mastery"),      total: MASTERY.length,      unit: "项" },
    ],
  };
}
let activePanelKind = "";

function profControlsHtml() {
  const profChips = [
    { key: "tiller",     label: "农耕人（作物 +10%）",     on: state.cropProf === "tiller" },
    { key: "rancher",    label: "畜牧人（动物制品 +20%）", on: !!state.profRancher },
    { key: "artisan",    label: "工匠（加工品 +40%）",     on: !!state.artisanProf },
    { key: "blacksmith", label: "铁匠（矿锭 +50%）",       on: !!state.profBlacksmith },
    { key: "gemologist", label: "宝石学家（宝石/矿物 +30%）", on: !!state.profGemologist },
    { key: "tapper",     label: "树液采集者（糖浆/树脂 +25%）", on: !!state.artisanTapper },
  ].map((p) => `<button type="button" class="filter-chip${p.on ? " is-active" : ""}" data-prof-toggle="${p.key}">${esc(p.label)}</button>`).join("");
  const fishChips = [
    { val: "none",   label: "钓鱼职业：无" },
    { val: "fisher", label: "渔夫（鱼/熏鱼 +25%）" },
    { val: "angler", label: "垂钓者（鱼/熏鱼 +50%）" },
  ].map((f) => `<button type="button" class="filter-chip${(state.artisanFishProf || "none") === f.val ? " is-active" : ""}" data-prof-fish="${f.val}">${esc(f.label)}</button>`).join("");
  return `<div class="dash-controls"><div class="filter-row">${profChips}</div><div class="filter-row">${fishChips}</div></div>` +
    `<p class="muted">勾选一次后，农作物、工匠制品、钓鱼、采矿与材料、动物制品的售价与品质对照自动联动换算。</p>`;
}

function refreshAllAfterSaveImport(reopenFn) {
  ["bundles", "artifacts", "fishing", "cooking", "crafting", "achievements", "books", "walnuts", "mastery", "notes", "combat", "calendar"].forEach(rerenderIfRendered);
  rerenderPricedModules();
  if (typeof reopenFn === "function") reopenFn();
}

function buildSettingsModalHtml() {
  const isDark = state.theme === "dark";
  const fxOn = !!state.seasonFx;
  const fxSea = state.calSeason || state.dashSeason || "春";
  const fxNames = { 春: "春·樱瓣", 夏: "夏·萤火", 秋: "秋·枫叶", 冬: "冬·雪花" };
  return detailHead(
    itemIconHtml("furnace", "站点设置", GENERIC_ICON),
    "站点设置",
    "外观主题、四季氛围动效与进度备份均保存在本机浏览器"
  ) +
  detailSection("外观主题", `
    <div class="filter-row">
      <button type="button" class="filter-chip${!isDark ? " is-active" : ""}" data-set-theme="light">日间 · 暖色羊皮纸</button>
      <button type="button" class="filter-chip${isDark ? " is-active" : ""}" data-set-theme="dark">夜间 · 暖暗木色</button>
    </div>`) +
  detailSection("四季氛围微动效", `
    <div class="filter-row">
      <button type="button" class="filter-chip${fxOn ? " is-active" : ""}" data-set-fx="on">开启飘落微粒</button>
      <button type="button" class="filter-chip${!fxOn ? " is-active" : ""}" data-set-fx="off">关闭动效</button>
    </div>
    <div class="filter-row" style="margin-top:6px">
      ${SEASONS.map((s) => `<button type="button" class="filter-chip${fxOn && fxSea === s ? " is-active" : ""}" data-fx-season="${s}">${fxNames[s]}</button>`).join("")}
    </div>`) +
  detailSection("导入 PC 存档（XML 一键同步）", `<div id="settingsSaveImport"></div>`) +
  detailSection("跨设备进度备份 / 恢复", `<div id="settingsProgressIo"></div>`);
}
function openSettingsModal() {
  activePanelKind = "settings";
  const content = openPanelModal(buildSettingsModalHtml());
  if (!content) return;
  const saveHost = content.querySelector("#settingsSaveImport");
  if (saveHost) {
    saveHost.appendChild(saveXmlImporterNode(() => refreshAllAfterSaveImport(openSettingsModal)));
  }
  const ioHost = content.querySelector("#settingsProgressIo");
  if (ioHost) {
    const acts = progressActions(() => refreshAllAfterSaveImport(openSettingsModal), { allowReset: true });
    ioHost.appendChild(acts.buttons);
    ioHost.appendChild(acts.panel);
  }
}

function perfectionTrackerData() {
  const sv = readPerfectionMeta();
  const hasSave = !!sv;
  const cookDone = checkedCount("cooking");
  const craftDone = checkedCount("crafting");
  const fishDone = checkedCount("fishing");
  const walnutDone = Math.min(130, Math.max(walnutCollectedCount(), (sv && sv.walnutsFound) || 0));

  const slayerDone = Math.max(checkedCount("slayer"), sv ? sv.slayerDone : 0);
  const shipDone = Math.min(SHIPPING_ITEMS.length, Math.max(checkedCount("shipping"), sv ? sv.shipped : 0));
  const sdDone = Math.min(7, Math.max(stardropCheckedCount(), sv ? sv.stardrops : 0));

  const items = [
    { key: "shipped",      label: "出货收集",     weight: 15, done: shipDone,                 total: SHIPPING_ITEMS.length, fromSave: false, binary: false, jump: "shipping-modal" },
    { key: "obelisks",     label: "农场 4 座尖塔", weight: 4,  done: sv ? sv.obelisks : 0,     total: 4,              fromSave: true,  binary: false, jump: "buildings" },
    { key: "goldenClock",  label: "黄金时钟",     weight: 10, done: sv && sv.goldenClock ? 1 : 0, total: 1,           fromSave: true,  binary: true,  jump: "buildings" },
    { key: "slayer",       label: "怪物清除英雄", weight: 10, done: slayerDone,               total: SLAYER_GOALS.length, fromSave: false, binary: true,  jump: "combat" },
    { key: "friends",      label: "挚友（满心）", weight: 11, done: sv ? sv.greatFriends : 0, total: 34,             fromSave: true,  binary: false, jump: "npc" },
    { key: "farmerLevel",  label: "农夫等级",     weight: 5,  done: sv ? sv.farmerLevel : 0,  total: 25,             fromSave: true,  binary: false, jump: "skills" },
    { key: "stardrops",    label: "星之果实",     weight: 10, done: sdDone,                   total: 7,              fromSave: false, binary: true,  jump: "stardrops-tab" },
    { key: "cooking",      label: "料理图鉴",     weight: 10, done: cookDone,                 total: COOKING.length, fromSave: false, binary: false, jump: "cooking" },
    { key: "crafting",     label: "打造图鉴",     weight: 10, done: craftDone,                total: CRAFTING.length,fromSave: false, binary: false, jump: "crafting" },
    { key: "fishing",      label: "钓鱼图鉴",     weight: 10, done: fishDone,                 total: FISH.length,    fromSave: false, binary: false, jump: "fishing" },
    { key: "walnuts",      label: "姜岛金核桃",   weight: 5,  done: walnutDone,               total: 130,            fromSave: false, binary: false, jump: "walnuts" },
  ].map((it) => {
    const ratio = it.total > 0 ? Math.min(1, it.done / it.total) : 0;
    const earned = it.binary ? (it.done >= it.total ? it.weight : 0) : it.weight * ratio;
    return Object.assign({}, it, { ratio, earned, remain: Math.max(0, it.weight - earned) });
  });

  const totalPct = Math.round(items.reduce((s, x) => s + x.earned, 0) * 10) / 10;
  const weakest = items.slice().filter((x) => x.remain > 0.05).sort((a, b) => b.remain - a.remain)[0] || null;
  return { hasSave, totalPct, weakest, items, farmer: sv ? sv.farmer : "", farmName: sv ? sv.farmName : "" };
}

function buildPerfectionTrackerHtml() {
  const pf = perfectionTrackerData();
  const barPct = Math.min(100, Math.round(pf.totalPct));
  const hint = pf.hasSave
    ? `已联动存档「${esc(pf.farmer)} · ${esc(pf.farmName)}农场」实时按齐先生核桃房官方 11 项权重计算${pf.weakest ? `；当前最大短板：<b>${esc(pf.weakest.label)}</b>（尚差 ${pf.weakest.remain.toFixed(1)}%）` : "；恭喜达成 100% 完美！"}`
    : "按齐先生核桃房官方 11 项权重计算（导入 PC 存档 XML 后可自动补全出货/尖塔/黄金时钟/刷怪/挚友等 7 项）。";
  const rows = pf.items.map((it) => {
    const earnedTxt = it.earned.toFixed(1).replace(/\.0$/, "");
    const statusTxt = it.done >= it.total ? "已满" : `${it.done}/${it.total}`;
    const btn = it.jump
      ? `<button type="button" class="dash-jump-btn" data-dash-jump="${esc(it.jump)}">查看</button>`
      : "";
    return `
      <div class="perf-row${it.done >= it.total ? " is-done" : ""}">
        <span class="perf-name">${esc(it.label)}<small class="muted">（权重 ${it.weight}%）</small></span>
        <span class="perf-val">${esc(statusTxt)} · <b>${earnedTxt}%</b></span>
        ${btn}
      </div>`;
  }).join("");
  return `
    <div class="perf-box">
      <div class="perf-head">
        <span class="perf-score">总完美度 <b>${pf.totalPct.toFixed(1)}%</b></span>
        <div class="dash-bar"><div class="dash-bar-fill" style="width:${barPct}%"></div></div>
      </div>
      <p class="progress-note">${hint}</p>
      <div class="perf-grid">${rows}</div>
    </div>`;
}

function saveAdvisorData() {
  const sv = readPerfectionMeta();
  const pf = perfectionTrackerData();
  const wlSub = readChecklist().wallet || {};
  const missingStardrops = WALLET_ITEMS.filter((w) => w.cat === "星之果实" && wlSub[w.id] !== true);
  const donated = museumDonatedCount();
  const nextMuseum = MUSEUM_REWARDS.find((r) => donated < r.need) || null;
  const nearDone = pf.items.filter((x) => x.ratio >= 0.6 && x.done < x.total).sort((a, b) => b.ratio - a.ratio).slice(0, 2);

  const curSeason = (sv && sv.season) || state.dashSeason || "春";
  const curDay = (sv && sv.day) ? Number(sv.day) : 1;
  const remainDays = Math.max(0, SEASON_DAYS - curDay);
  const opts = currentCropOpts();
  const plantableCrops = CROPS.filter((c) => Array.isArray(c.season) && c.season.includes(curSeason))
    .map((c) => ({ crop: c, calc: cropCalc(c, opts) }))
    .filter((x) => x.calc.growth > 0 && x.calc.growth <= remainDays)
    .sort((a, b) => b.calc.profit - a.calc.profit)
    .slice(0, 4);

  const missingFish = FISH.filter((f) => !isChecked("fishing", f.id));
  const missingCooking = COOKING.filter((c) => !isChecked("cooking", c.id));
  const unmaxedFriends = (sv && Array.isArray(sv.unmaxedFriends)) ? sv.unmaxedFriends : [];

  return {
    hasSave: !!sv,
    year: sv ? sv.year : 0,
    season: curSeason,
    day: curDay,
    remainDays,
    missingStardrops,
    nextMuseum,
    donated,
    nearDone,
    weakest: pf.weakest,
    plantableCrops,
    missingFish,
    missingCooking,
    unmaxedFriends,
  };
}

function buildSaveAdvisorHtml() {
  const adv = saveAdvisorData();
  const lines = [];
  if (adv.missingStardrops.length) {
    lines.push(`<div class="dash-item"><span class="badge gold">星之果实缺口</span><span class="dash-sub">还差 <b>${adv.missingStardrops.length}</b> 颗：${adv.missingStardrops.slice(0, 4).map((s) => esc(s.name.replace("星之果实 · ", ""))).join("、")}${adv.missingStardrops.length > 4 ? "…" : ""}</span><button type="button" class="dash-jump-btn" data-dash-jump="stardrops-tab">查看</button></div>`);
  } else {
    lines.push(`<div class="dash-item"><span class="badge green">星之果实</span><span class="dash-sub">全部 7 颗星之果实已集齐！</span></div>`);
  }
  if (adv.nextMuseum) {
    lines.push(`<div class="dash-item"><span class="badge brown">博物馆里程碑</span><span class="dash-sub">当前 ${adv.donated}/95 件，再捐 <b>${adv.nextMuseum.need - adv.donated}</b> 件可领：${esc(adv.nextMuseum.reward)}</span><button type="button" class="dash-jump-btn" data-dash-jump="artifacts">前往</button></div>`);
  }
  if (adv.unmaxedFriends.length) {
    const fChips = adv.unmaxedFriends.slice(0, 5).map((u) =>
      `<span class="chip chip-link" data-goto-module="npc" data-goto-id="${esc(u.id)}" role="button" tabindex="0">${esc(u.name)} ${u.hearts}/${u.needHearts}心</span>`
    ).join(" ");
    lines.push(`<div class="dash-item"><span class="badge blue">临近满心村民</span><span class="dash-sub">${fChips}</span></div>`);
  }
  if (adv.missingFish.length && adv.missingFish.length < FISH.length) {
    const fishChips = adv.missingFish.slice(0, 5).map((f) =>
      `<span class="chip chip-link" data-goto-module="fishing" data-goto-id="${esc(f.id)}" role="button" tabindex="0">${esc(f.name)}</span>`
    ).join(" ");
    lines.push(`<div class="dash-item"><span class="badge blue">未钓之鱼（余 ${adv.missingFish.length}）</span><span class="dash-sub">${fishChips}</span></div>`);
  }
  if (adv.missingCooking.length && adv.missingCooking.length < COOKING.length) {
    const cookChips = adv.missingCooking.slice(0, 5).map((c) =>
      `<span class="chip chip-link" data-goto-module="cooking" data-goto-id="${esc(c.id)}" role="button" tabindex="0">${esc(c.name)}</span>`
    ).join(" ");
    lines.push(`<div class="dash-item"><span class="badge brown">未做料理（余 ${adv.missingCooking.length}）</span><span class="dash-sub">${cookChips}</span></div>`);
  }
  if (adv.nearDone.length) {
    lines.push(`<div class="dash-item"><span class="badge blue">临门一脚</span><span class="dash-sub">${adv.nearDone.map((x) => `${esc(x.label)}（${x.done}/${x.total}）`).join("、")} 即将满格</span></div>`);
  }
  if (adv.hasSave && adv.day > 0) {
    const cropTxt = adv.plantableCrops.length
      ? adv.plantableCrops.map((x) => `<span class="chip chip-link" data-goto-module="crops" data-goto-id="${esc(x.crop.id)}" role="button" tabindex="0">${esc(x.crop.name)}</span>`).join(" ")
      : "本季剩余天数已不足以种熟常规作物，建议囤下季种子或下矿/钓鱼";
    lines.push(`<div class="dash-item"><span class="badge green">第 ${adv.year || 1} 年${esc(adv.season)} ${adv.day} 日（余 ${adv.remainDays} 天）</span><span class="dash-sub">还来得及种熟的高收益作物：${cropTxt}</span></div>`);
  }
  return `<div class="dash-list">${lines.join("")}</div>`;
}

function buildProgressDashboardHtml() {
  const ov = progressOverviewData();
  const rowsHtml = ov.rows.map((r) => {
    const pct = r.total > 0 ? Math.round((r.done / r.total) * 100) : 0;
    return `
      <div class="dash-prog-row">
        <div class="dash-prog-top">
          <span class="dash-prog-name">${esc(r.label)}</span>
          <span class="dash-prog-num">${r.done} / ${r.total} ${esc(r.unit)}（${pct}%）</span>
          <button type="button" class="dash-jump-btn" data-dash-jump="${esc(r.id)}">前往查看</button>
        </div>
        <div class="dash-bar"><div class="dash-bar-fill" style="width:${pct}%"></div></div>
        ${r.note ? `<div class="dash-prog-note">${esc(r.note)}</div>` : ""}
      </div>`;
  }).join("");

  return detailHead(
    itemIconHtml("perfection", "我的进度", GENERIC_ICON),
    "我的全站进度",
    "社区中心、博物馆与图鉴进度自动存于本机，支持 PC 存档 XML 一键导入与 JSON 跨设备备份"
  ) +
  detailSection("1.6 齐先生完美度追踪仪（Perfection）", buildPerfectionTrackerHtml()) +
  detailSection("本档体检与下一步行动建议", buildSaveAdvisorHtml()) +
  detailSection("9 大收集系统总览", `<div class="dash-prog-list">${rowsHtml}</div>`) +
  detailSection("导入 PC 存档（XML 一键同步）", `<div id="dashSaveImport"></div>`) +
  detailSection("我的技能职业（全局联动算价）", profControlsHtml()) +
  detailSection("跨设备备份 / 恢复（含待办与职业）", `<div id="dashProgressIo"></div>`);
}
function openProgressDashboard() {
  activePanelKind = "progress";
  const content = openPanelModal(buildProgressDashboardHtml());
  if (!content) return;
  const saveHost = content.querySelector("#dashSaveImport");
  if (saveHost) {
    saveHost.appendChild(saveXmlImporterNode(() => refreshAllAfterSaveImport(openProgressDashboard)));
  }
  const ioHost = content.querySelector("#dashProgressIo");
  if (ioHost) {
    const acts = progressActions(() => refreshAllAfterSaveImport(openProgressDashboard), { allowReset: true });
    ioHost.appendChild(acts.buttons);
    ioHost.appendChild(acts.panel);
  }
}

/* ============================================================
 * 本季行动清单仪表盘（聚合收集包 / 钓鱼 / 生日 / 节日 / 作物收益）
 * ============================================================ */
function npcBirthDayNum(b) {
  const m = String(b || "").match(/\d+/);
  return m ? Number(m[0]) : 99;
}
function fishMatchesWeather(fish, weather) {
  if (weather === "全部") return true;
  const w = String(fish.weather || "");
  if (weather === "雨天") return w.includes("雨") || w.includes("不限") || w.includes("任意");
  if (weather === "晴天") return w.includes("晴") || w.includes("不限") || w.includes("任意");
  return true;
}
function seasonDashboardData(season, weather) {
  const s = SEASONS.indexOf(season) >= 0 ? season : "春";
  const w = weather || "全部";
  const bProg = readBundleProgress();

  /* 1. 本季未捐的收集包物品（仅列出与该季节相关的未完成槽位） */
  const bundleTodos = [];
  const seenKey = new Set();
  for (let i = 0; i < BUNDLES.length; i++) {
    const b = BUNDLES[i];
    if (isBundleDone(b)) continue;
    const checked = new Set(slotIndexList(bProg[b.id]));
    const items = b.items || [];
    for (let j = 0; j < items.length; j++) {
      if (checked.has(j)) continue;
      const nm = items[j].name;
      const hit = NAME_INDEX.get(nm);
      if (!hit) continue;
      const sec = SECTION[hit.module];
      const obj = sec && sec.data ? sec.data.find((x) => x.id === hit.id) : null;
      if (!obj || !Array.isArray(obj.season) || !obj.season.includes(s)) continue;
      const isSeasonalOnly = obj.season.length < 4;
      if (!isSeasonalOnly) continue;
      const key = b.id + "::" + nm;
      if (seenKey.has(key)) continue;
      seenKey.add(key);
      bundleTodos.push({ name: nm, bundleId: b.id, bundleName: b.name, room: b.room, module: hit.module, id: hit.id });
    }
  }

  /* 2. 当季可钓之鱼（雨天时把「仅雨天」排在前面） */
  const fish = FISH.filter((f) => Array.isArray(f.season) && f.season.includes(s) && fishMatchesWeather(f, w))
    .slice()
    .sort((a, b) => {
      if (w === "雨天") {
        const ar = String(a.weather || "").includes("雨") && !String(a.weather || "").includes("不限") ? 1 : 0;
        const br = String(b.weather || "").includes("雨") && !String(b.weather || "").includes("不限") ? 1 : 0;
        if (br !== ar) return br - ar;
      }
      return (isChecked("fishing", a.id) ? 1 : 0) - (isChecked("fishing", b.id) ? 1 : 0);
    });

  /* 3. 当季 NPC 生日（按日期升序） */
  const birthdays = NPCS.filter((n) => String(n.birthday || "").startsWith(s))
    .slice()
    .sort((a, b) => npcBirthDayNum(a.birthday) - npcBirthDayNum(b.birthday));

  /* 4. 当季节日（按日期升序） */
  const festivals = FESTIVALS.filter((f) => f.season === s)
    .slice()
    .sort((a, b) => (a.day || 0) - (b.day || 0));

  /* 5. 当季高收益作物 Top 5（复用当前作物计算器口径） */
  const opts = currentCropOpts();
  const topCrops = CROPS.filter((c) => Array.isArray(c.season) && c.season.includes(s))
    .map((c) => ({ crop: c, calc: cropCalc(c, opts) }))
    .sort((a, b) => b.calc.profit - a.calc.profit)
    .slice(0, 5);

  return { season: s, weather: w, bundleTodos: bundleTodos, fish: fish, birthdays: birthdays, festivals: festivals, topCrops: topCrops };
}
function buildSeasonDashboardHtml(season, weather) {
  const d = seasonDashboardData(season, weather);
  const seasonBtns = SEASONS.map((s) =>
    `<button type="button" class="filter-chip${s === d.season ? " is-active" : ""}" data-dash-season="${s}">${s}季</button>`
  ).join("");
  const weatherBtns = ["全部", "晴天", "雨天"].map((w) =>
    `<button type="button" class="filter-chip${w === d.weather ? " is-active" : ""}" data-dash-weather="${w}">${w === "全部" ? "全部天气" : w}</button>`
  ).join("");

  const bundleHtml = d.bundleTodos.length
    ? `<div class="dash-list">${d.bundleTodos.map((it) => `
        <div class="dash-item">
          ${linkChip(it.name)}
          <span class="dash-sub">属于 <span class="chip chip-link" data-goto-module="bundles" data-goto-id="${esc(it.bundleId)}" role="button" tabindex="0">${esc(it.bundleName)}</span>（${esc(it.room)}）</span>
        </div>`).join("")}</div>`
    : `<p class="muted">${d.season}季限定收集包物品已全部完成。</p>`;

  const fishHtml = d.fish.length
    ? `<div class="dash-list">${d.fish.slice(0, 14).map((f) => {
        const done = isChecked("fishing", f.id);
        const rainOnly = String(f.weather || "").includes("雨") && !String(f.weather || "").includes("不限");
        return `
        <div class="dash-item${done ? " is-done" : ""}">
          <span class="chip chip-link" data-goto-module="fishing" data-goto-id="${esc(f.id)}" role="button" tabindex="0">${esc(f.name)}</span>
          ${rainOnly ? '<span class="badge blue">仅雨天</span>' : ""}
          ${done ? '<span class="badge green">已钓</span>' : ""}
          <span class="dash-sub">${esc(f.location)} · ${esc(f.time)} · ${esc(f.weather)}</span>
        </div>`;
      }).join("")}${d.fish.length > 14 ? `<p class="muted">共 ${d.fish.length} 种，已展示前 14 种（未钓优先），可前往钓鱼模块看完整列表。</p>` : ""}</div>`
    : `<p class="muted">该条件下暂无可钓鱼类。</p>`;

  const bdayHtml = d.birthdays.length
    ? `<div class="dash-list">${d.birthdays.map((n) => `
        <div class="dash-item">
          <span class="dash-date">${esc(n.birthday)}</span>
          <span class="chip chip-link" data-goto-module="npc" data-goto-id="${esc(n.id)}" role="button" tabindex="0">${esc(n.name)}</span>
          <span class="dash-sub">最爱：${(n.loves || []).slice(0, 3).map(linkChip).join(" ")}</span>
        </div>`).join("")}</div>`
    : `<p class="muted">本季暂无村民生日。</p>`;

  const festHtml = d.festivals.length
    ? `<div class="dash-list">${d.festivals.map((f) => `
        <div class="dash-item">
          <span class="dash-date">${esc(f.season)} ${f.day}</span>
          <span class="chip chip-link" data-goto-module="festivals" data-goto-id="${esc(f.id)}" role="button" tabindex="0">${esc(f.name)}</span>
          <span class="dash-sub">${esc(f.location)} · ${esc(f.time)}</span>
        </div>`).join("")}</div>`
    : `<p class="muted">本季暂无节日。</p>`;

  const cropHtml = d.topCrops.length
    ? `<div class="dash-list">${d.topCrops.map((x) => `
        <div class="dash-item">
          <span class="chip chip-link" data-goto-module="crops" data-goto-id="${esc(x.crop.id)}" role="button" tabindex="0">${esc(x.crop.name)}</span>
          <span class="dash-sub"><b class="gold-text">${fmt1(x.calc.profit)}</b> 金/天 · 成熟 ${x.calc.growth} 天${x.crop.regrow > 0 ? "（可复收）" : ""}</span>
        </div>`).join("")}</div>`
    : `<p class="muted">本季暂无作物。</p>`;

  const y1List = YEAR1_ROADMAP[d.season] || [];
  const y1Html = y1List.length
    ? `<div class="dash-list">${y1List.map((r) => `
        <div class="dash-item">
          <span class="dash-date">${esc(r.day)}</span>
          <b>${esc(r.goal)}</b>
          <span class="dash-sub">${esc(r.tip)}</span>
        </div>`).join("")}</div>`
    : "";

  const seasonSprite = { 春: "parsnip", 夏: "melon", 秋: "pumpkin", 冬: "powder-melon" }[d.season] || "parsnip";
  return detailHead(
    itemIconHtml(seasonSprite, `${d.season}季行动清单`, GENERIC_ICON),
    `${d.season}季行动清单`,
    "联动本机收集包与钓鱼进度，点击任意条目可直接跳至详情"
  ) +
  `<div class="dash-controls"><div class="filter-row">${seasonBtns}</div><div class="filter-row">${weatherBtns}</div></div>` +
  (y1Html ? detailSection(`第 1 年开荒关键节点（${d.season}季）`, y1Html) : "") +
  detailSection(`本季限定待捐收集包（${d.bundleTodos.length}）`, bundleHtml) +
  detailSection(`当季可钓之鱼（${d.fish.length}）`, fishHtml) +
  detailSection(`当季高收益作物 Top ${d.topCrops.length}`, cropHtml) +
  detailSection(`当季 NPC 生日（${d.birthdays.length}）`, bdayHtml) +
  detailSection(`当季节日（${d.festivals.length}）`, festHtml);
}
const DASH_SEASON_KEY = "xlg.dashSeason.v1";
const DASH_WEATHER_KEY = "xlg.dashWeather.v1";
function restoreDashPrefs() {
  const s = readSetting(DASH_SEASON_KEY);
  if (s && SEASONS.indexOf(s) >= 0) state.dashSeason = s;
  const w = readSetting(DASH_WEATHER_KEY);
  if (w && (w === "全部" || w === "晴天" || w === "雨天")) state.dashWeather = w;
  const cs = readSetting(CAL_SEASON_KEY);
  if (cs && SEASONS.indexOf(cs) >= 0) state.calSeason = cs;
}
function openSeasonDashboard() {
  openPanelModal(buildSeasonDashboardHtml(state.dashSeason, state.dashWeather));
}

/* ============================================================
 * 反向送礼助手（通用好礼排行 + 多 NPC 共同最爱交集）
 * ============================================================ */
function giftHelperData(selectedIds) {
  const sel = Array.isArray(selectedIds) ? selectedIds.filter(Boolean) : [];
  const selSet = new Set(sel);
  const byGift = new Map();
  for (let i = 0; i < NPCS.length; i++) {
    const n = NPCS[i];
    const loves = n.loves || [];
    for (let j = 0; j < loves.length; j++) {
      const g = loves[j];
      if (!byGift.has(g)) byGift.set(g, []);
      byGift.get(g).push(n);
    }
  }

  if (!sel.length) {
    const popular = [...byGift.entries()]
      .map(([name, npcs]) => ({ name: name, count: npcs.length, npcs: npcs }))
      .sort((a, b) => (b.count - a.count) || a.name.localeCompare(b.name, "zh"))
      .slice(0, 15);
    return { mode: "popular", selected: [], common: [], partial: [], popular: popular };
  }

  const chosen = NPCS.filter((n) => selSet.has(n.id));
  const hitList = [];
  for (const [name, npcs] of byGift.entries()) {
    const matched = npcs.filter((n) => selSet.has(n.id));
    if (matched.length > 0) hitList.push({ name: name, count: matched.length, npcs: matched });
  }
  hitList.sort((a, b) => (b.count - a.count) || a.name.localeCompare(b.name, "zh"));
  const common = hitList.filter((x) => x.count === chosen.length);
  const partial = hitList.slice(0, 12);
  return { mode: "target", selected: chosen, common: common, partial: partial, popular: [] };
}
function buildGiftHelperHtml(selectedIds) {
  const d = giftHelperData(selectedIds);
  const selSet = new Set(d.selected.map((n) => n.id));
  const npcChips = NPCS.map((n) =>
    `<button type="button" class="filter-chip${selSet.has(n.id) ? " is-active" : ""}" data-gift-npc="${esc(n.id)}">${esc(n.name)}</button>`
  ).join("");
  const clearBtn = d.selected.length
    ? `<button type="button" class="dash-jump-btn" data-gift-clear="1">清空已选（${d.selected.length} 人）</button>`
    : "";

  let resultHtml = "";
  if (d.mode === "popular") {
    resultHtml = detailSection(`最受欢迎通用好礼 Top ${d.popular.length}`,
      `<div class="dash-list">${d.popular.map((g) => `
        <div class="dash-item">
          ${linkChip(g.name)}
          <span class="badge green">${g.count} 人最爱</span>
          <span class="dash-sub">${g.npcs.map((n) => `<span class="chip chip-link" data-goto-module="npc" data-goto-id="${esc(n.id)}" role="button" tabindex="0">${esc(n.name)}</span>`).join(" ")}</span>
        </div>`).join("")}</div>`);
  } else {
    const commonHtml = d.common.length
      ? `<div class="dash-list">${d.common.map((g) => `
          <div class="dash-item">
            ${linkChip(g.name)}
            <span class="badge green">全部 ${g.count} 人最爱</span>
          </div>`).join("")}</div>`
      : `<p class="muted">所选 ${d.selected.length} 位村民没有完全重合的最爱礼物，下方按覆盖人数推荐。</p>`;
    const partialHtml = d.partial.length
      ? `<div class="dash-list">${d.partial.map((g) => `
          <div class="dash-item">
            ${linkChip(g.name)}
            <span class="badge brown">覆盖 ${g.count} / ${d.selected.length} 人</span>
            <span class="dash-sub">${g.npcs.map((n) => esc(n.name)).join("、")}</span>
          </div>`).join("")}</div>`
      : "";
    resultHtml = detailSection(`共同最爱礼物（${d.common.length}）`, commonHtml) +
      (!d.common.length && partialHtml ? detailSection("按覆盖人数推荐", partialHtml) : "");
  }

  const uniHtml = `
    <div class="chip-list">${UNIVERSAL_GIFTS.loves.map(linkChip).join("")}</div>
    <div class="dash-list" style="margin-top:8px">${UNIVERSAL_GIFTS.exceptions.map((ex) => `
      <div class="dash-item">
        <span class="badge red">避雷例外</span>
        <span class="chip chip-link" data-goto-module="npc" data-goto-id="${esc(ex.npcId)}" role="button" tabindex="0">${esc(ex.npc)}</span>
        <span class="dash-sub neg-text">${esc(ex.note)}</span>
      </div>`).join("")}</div>
    <p class="muted" style="margin-top:6px">通用讨厌避雷：${esc(UNIVERSAL_GIFTS.universalHates)}</p>`;

  return detailHead(
    itemIconHtml("diamond", "送礼助手", GENERIC_ICON),
    "反向送礼助手",
    "不选人时查看全村最通用好礼；勾选多位村民自动筛选共同最爱礼物"
  ) +
  detailSection("全员通用最爱 & 关键避雷例外", uniHtml) +
  detailSection("选择目标村民（可多选）", `<div class="gift-npc-bar">${clearBtn}</div><div class="filter-row gift-npc-grid">${npcChips}</div>`) +
  resultHtml;
}
function openGiftHelper() {
  openPanelModal(buildGiftHelperHtml(state.giftNpcs));
}

/* ============================================================
 * 个人待办 / 收藏夹（Pin）+ 所需材料自动汇总
 * ============================================================ */
const PIN_KEY = "xlg.pins.v1";
function readPins() {
  try {
    const raw = localStorage.getItem(PIN_KEY);
    const arr = raw ? JSON.parse(raw) : null;
    if (!Array.isArray(arr)) return [];
    return arr.filter((x) => x && typeof x.mod === "string" && typeof x.id === "string" && SECTION[x.mod])
      .map((x) => ({ mod: x.mod, id: x.id, qty: Math.max(1, Math.min(999, Math.round(Number(x.qty) || 1))) }));
  } catch (err) { return []; }
}
function writePins(arr) {
  try { localStorage.setItem(PIN_KEY, JSON.stringify(arr)); } catch (err) { /* 忽略 */ }
  updatePinBadge();
}
function isPinned(mod, id) {
  return readPins().some((x) => x.mod === mod && x.id === id);
}
function togglePin(mod, id) {
  if (!SECTION[mod] || !id) return false;
  const list = readPins();
  const idx = list.findIndex((x) => x.mod === mod && x.id === id);
  if (idx >= 0) list.splice(idx, 1);
  else list.push({ mod, id, qty: 1 });
  writePins(list);
  return idx < 0;
}
function setPinQty(mod, id, delta) {
  const list = readPins();
  const hit = list.find((x) => x.mod === mod && x.id === id);
  if (!hit) return false;
  hit.qty = Math.max(1, Math.min(999, hit.qty + delta));
  writePins(list);
  return true;
}
function clearPins() {
  writePins([]);
}
function updatePinBadge() {
  const btn = $("#openPins");
  if (!btn) return;
  const n = readPins().length;
  btn.textContent = n > 0 ? `待办 (${n})` : "待办";
}
function resolvePinItem(pin) {
  const sec = SECTION[pin.mod];
  if (!sec || !Array.isArray(sec.data)) return null;
  const obj = sec.data.find((x) => x.id === pin.id);
  return obj ? { sec, obj } : null;
}
function aggregatePinMaterials(pins) {
  const matMap = new Map();
  let totalGold = 0;
  const addMat = (name, qty) => {
    if (!name || !(qty > 0)) return;
    matMap.set(name, (matMap.get(name) || 0) + qty);
  };
  (pins || []).forEach((pin) => {
    const res = resolvePinItem(pin);
    if (!res) return;
    const it = res.obj;
    const q = pin.qty || 1;
    if (pin.mod === "crafting" || pin.mod === "cooking") {
      (it.ingredients || []).forEach((ing) => addMat(ing.name, (Number(ing.qty) || 1) * q));
    } else if (pin.mod === "buildings") {
      const mats = (it.materials && it.materials.length)
        ? it.materials
        : (it.tiers && it.tiers[0] && it.tiers[0].materials ? it.tiers[0].materials : []);
      mats.forEach((m) => addMat(m.name, (Number(m.qty) || 1) * q));
      const cost = Number(it.cost) || (it.tiers && it.tiers[0] && Number(it.tiers[0].cost)) || 0;
      if (cost > 0) totalGold += cost * q;
    } else if (pin.mod === "artisan") {
      (it.mats || []).forEach((nm) => addMat(nm, q));
    }
  });
  const materials = [...matMap.entries()]
    .map(([name, qty]) => ({ name, qty }))
    .sort((a, b) => (b.qty - a.qty) || a.name.localeCompare(b.name, "zh"));
  return { totalGold, materials };
}
let pinCopyNotice = "";
function pinsToPlainText() {
  const pins = readPins();
  const memo = readMemo().trim();
  if (!pins.length && !memo) return "";
  const lines = ["【星露谷物语 · 本档待办清单】"];
  if (pins.length) {
    const agg = aggregatePinMaterials(pins);
    lines.push("目标：");
    pins.forEach((p) => {
      const res = resolvePinItem(p);
      if (res) lines.push(`- ${res.obj.name} ×${p.qty}（${res.sec.label}）`);
    });
    if (agg.totalGold > 0 || agg.materials.length) {
      lines.push("", "汇总所需材料与金币：");
      if (agg.totalGold > 0) lines.push(`- 金币：${agg.totalGold.toLocaleString("zh-CN")} 金`);
      agg.materials.forEach((m) => lines.push(`- ${m.name} ×${m.qty}`));
    }
  }
  if (memo) lines.push("", "本档备忘录：", memo);
  return lines.join("\n");
}
function buildPinsModalHtml() {
  const pins = readPins();
  const agg = aggregatePinMaterials(pins);
  const listHtml = pins.length
    ? `<div class="dash-list">${pins.map((p) => {
        const res = resolvePinItem(p);
        if (!res) return "";
        return `
          <div class="dash-item pin-row">
            <span class="badge brown">${esc(res.sec.label)}</span>
            <span class="chip chip-link" data-goto-module="${esc(p.mod)}" data-goto-id="${esc(p.id)}" role="button" tabindex="0">${esc(res.obj.name)}</span>
            <span class="pin-stepper">
              <button type="button" class="pin-step-btn" data-pin-step="-1" data-pin-mod="${esc(p.mod)}" data-pin-id="${esc(p.id)}" aria-label="减少数量">−</button>
              <span class="pin-qty">×${p.qty}</span>
              <button type="button" class="pin-step-btn" data-pin-step="1" data-pin-mod="${esc(p.mod)}" data-pin-id="${esc(p.id)}" aria-label="增加数量">+</button>
              <button type="button" class="dash-jump-btn" data-pin-remove="1" data-pin-mod="${esc(p.mod)}" data-pin-id="${esc(p.id)}">移除</button>
            </span>
          </div>`;
      }).join("")}</div>` +
      `<div class="pin-footer control-row"><button type="button" class="progress-btn" data-pin-copy="1">复制清单文本</button><button type="button" class="progress-btn progress-btn-danger" data-pin-clear="1">清空全部待办</button>${pinCopyNotice ? `<span class="progress-status">${esc(pinCopyNotice)}</span>` : ""}</div>`
    : `<p class="muted">还没有加入任何本档待办。打开任意作物、打造配方、建筑、料理或物品的详情弹窗，点击顶部的「加入本档待办」即可收藏到这里，并自动汇总所需材料。</p>`;

  const matHtml = (agg.materials.length || agg.totalGold > 0)
    ? (agg.totalGold > 0 ? `<p>预计建筑金币总计：<b class="gold-text">${agg.totalGold.toLocaleString("zh-CN")} 金</b></p>` : "") +
      (agg.materials.length
        ? `<div class="chip-list">${agg.materials.map((m) =>
            NAME_INDEX.has(m.name)
              ? `<span class="chip chip-link" data-goto-module="${esc(NAME_INDEX.get(m.name).module)}" data-goto-id="${esc(NAME_INDEX.get(m.name).id)}" role="button" tabindex="0">${esc(m.name)} ×${m.qty}</span>`
              : `<span class="chip">${esc(m.name)} ×${m.qty}</span>`
          ).join("")}</div>`
        : "")
    : `<p class="muted">加入「打造 / 建筑 / 料理 / 工匠制品」类目标后，这里会自动按数量乘算并汇总全部所需材料。</p>`;

  const memoHtml = `<textarea id="farmMemoInput" class="progress-text memo-box" rows="4" placeholder="记录本档自由备忘：如明天去铁匠铺取金斧头、周五找科罗布斯买铱洒水器…（输入即自动保存，并随 JSON 备份带走）">${esc(readMemo())}</textarea>`;

  return detailHead(
    itemIconHtml("chest", "本档待办清单", GENERIC_ICON),
    "本档待办 / 目标清单",
    "收藏本档正在攒的物品、配方与建筑，调整数量即可自动汇总全部所需材料"
  ) +
  detailSection(`已收藏目标（${pins.length}）`, listHtml) +
  detailSection("汇总所需材料与金币", matHtml) +
  detailSection("本档自由备忘录（自动保存）", memoHtml);
}
function openPinsModal() {
  const content = openPanelModal(buildPinsModalHtml());
  const ta = content && content.querySelector("#farmMemoInput");
  if (ta) ta.addEventListener("input", () => writeMemo(ta.value));
}

/* ============================================================
 * 全出货（Full Shipment）逐项速查弹窗（联动 PC 存档 <basicShipped>）
 * ============================================================ */
function buildShippingModalHtml(cat, todoOnly) {
  const curCat = cat || "全部";
  const onlyTodo = !!todoOnly;
  const sub = readChecklist().shipping || {};
  const doneTotal = SHIPPING_ITEMS.filter((s) => sub[s.sid] === true).length;
  const cats = ["全部", "农作物", "采集与树木", "动物与工匠", "矿物与资源"];
  const list = SHIPPING_ITEMS.filter((s) => {
    const okCat = curCat === "全部" || s.cat === curCat;
    const okTodo = !onlyTodo || sub[s.sid] !== true;
    return okCat && okTodo;
  });
  const catBtns = cats.map((c) =>
    `<button type="button" class="filter-chip${curCat === c ? " is-active" : ""}" data-ship-cat="${esc(c)}">${esc(c)}</button>`
  ).join("");
  const todoBtn = `<button type="button" class="filter-chip${onlyTodo ? " is-active" : ""}" data-ship-todo="1">${onlyTodo ? "显示全部" : `只看未出货（${SHIPPING_ITEMS.length - doneTotal}）`}</button>`;
  const rowsHtml = list.length
    ? `<div class="perf-grid">${list.map((s) => {
        const on = sub[s.sid] === true;
        return `
          <div class="perf-row${on ? " is-done" : ""}">
            <button type="button" class="pin-step-btn" data-ship-toggle="${esc(s.sid)}" aria-pressed="${on ? "true" : "false"}">${on ? "✔" : ""}</button>
            <span class="perf-name">${NAME_INDEX.has(s.name) ? linkChip(s.name) : esc(s.name)}</span>
            <span class="badge brown">${esc(s.cat)}</span>
          </div>`;
      }).join("")}</div>`
    : `<p class="muted">当前筛选下全部出货项均已完成！</p>`;
  return detailHead(
    itemIconHtml("parsnip", "全出货清单", GENERIC_ICON),
    `全出货速查（${doneTotal} / ${SHIPPING_ITEMS.length}）`,
    "完美度占比 15%；导入 PC 存档 XML 自动逐项同步 <basicShipped>，一键标出还差哪些物品未出货"
  ) +
  `<div class="dash-controls"><div class="filter-row">${catBtns}</div><div class="filter-row">${todoBtn}<button type="button" class="dash-jump-btn" data-back-progress="1">返回我的进度</button></div></div>` +
  detailSection(`出货清单（显示 ${list.length} 项）`, rowsHtml);
}
function openShippingModal() {
  openPanelModal(buildShippingModalHtml(state.shippingCat, state.shippingTodo));
}

/* ============================================================
 * 批量种地采购计算器（种子花费 / 洒水器 / 稻草人 / 季节净利）
 * ============================================================ */
const SPRINKLER_SPECS = [
  { key: "none",     label: "手浇（无洒水器）",         tiles: 0,  id: "" },
  { key: "basic",    label: "普通洒水器（4 格/个）",    tiles: 4,  id: "sprinkler" },
  { key: "quality",  label: "优质洒水器（8 格/个）",    tiles: 8,  id: "quality-sprinkler" },
  { key: "iridium",  label: "铱洒水器（24 格/个）",     tiles: 24, id: "iridium-sprinkler" },
  { key: "pressure", label: "压力喷头铱洒水器（48 格）", tiles: 48, id: "iridium-sprinkler" },
];
function batchCropCalc(cropId, tiles, sprinklerKey, cropOpts) {
  const c = CROPS.find((x) => x.id === cropId) || CROPS[0];
  const n = Math.max(1, Math.min(9999, Math.round(Number(tiles) || 1)));
  const spec = SPRINKLER_SPECS.find((s) => s.key === sprinklerKey) || SPRINKLER_SPECS[3];
  const opts = cropOpts || currentCropOpts();
  const calc = cropCalc(c, opts);
  const isRegrow = c.regrow > 0;
  const rounds = isRegrow ? 1 : (calc.growth > 0 ? Math.max(1, Math.floor(SEASON_DAYS / calc.growth)) : 1);
  const seedPerRound = n * c.seed;
  const totalSeedCost = seedPerRound * rounds;
  const totalYield = isRegrow ? n * calc.harvests : n * rounds;
  const grossRevenue = totalYield * calc.unitSell;
  const netProfit = grossRevenue - totalSeedCost;
  const roiPct = totalSeedCost > 0 ? Math.round((netProfit / totalSeedCost) * 100) : null;
  const sprinklerCount = spec.tiles > 0 ? Math.ceil(n / spec.tiles) : 0;
  const isGreenhouse = n === 116;
  const scarecrowCount = isGreenhouse ? 0 : Math.ceil(n / 180);
  return {
    crop: c, tiles: n, spec, opts, calc, isRegrow, rounds,
    seedPerRound, totalSeedCost, totalYield, grossRevenue, netProfit, roiPct,
    sprinklerCount, scarecrowCount, isGreenhouse,
  };
}
function buildBatchCropSectionHtml() {
  const b = batchCropCalc(state.batchCropId, state.batchTiles, state.batchSprinkler);
  const cropOptions = CROPS.map((c) =>
    `<option value="${esc(c.id)}"${c.id === b.crop.id ? " selected" : ""}>${esc(c.name)}（${esc(seasonLabel(c.season))} · 种子 ${c.seed}g）</option>`
  ).join("");
  const sprOptions = SPRINKLER_SPECS.map((s) =>
    `<option value="${esc(s.key)}"${s.key === b.spec.key ? " selected" : ""}>${esc(s.label)}</option>`
  ).join("");
  const presetBtns = [24, 48, 96, 116, 240, 480].map((v) =>
    `<button type="button" class="filter-chip${b.tiles === v ? " is-active" : ""}" data-batch-tiles="${v}">${v === 116 ? "116（温室）" : v + " 格"}</button>`
  ).join("");
  const sprChip = b.spec.id
    ? ` <span class="chip chip-link" data-goto-module="crafting" data-goto-id="${esc(b.spec.id)}" role="button" tabindex="0">查看配方</span>`
    : "";
  const kv = [
    ["单轮种子花费", b.seedPerRound.toLocaleString("zh-CN") + " 金"],
    [b.isRegrow ? "全季种子总花费（复收只买 1 次）" : `全季 ${b.rounds} 轮累计种子费`, b.totalSeedCost.toLocaleString("zh-CN") + " 金"],
    ["预计 28 天总产出", b.totalYield.toLocaleString("zh-CN") + " 个"],
    ["预计总毛收入", b.grossRevenue.toLocaleString("zh-CN") + " 金"],
    ["预计 28 天总净利", raw(`<b class="${b.netProfit < 0 ? "neg-text" : "gold-text"}">${b.netProfit.toLocaleString("zh-CN")} 金</b>`)],
    ["投入产出比（ROI）", b.roiPct !== null ? (b.roiPct + "%") : "—"],
    ["所需洒水器", raw(`<b>${b.sprinklerCount}</b> 个${sprChip}`)],
    ["估算稻草人", b.isGreenhouse ? "0 个（温室内无需稻草人）" : `${b.scarecrowCount} 个（按每 180 格 1 个估算）`],
  ];
  return `
    <div class="batch-form">
      <div class="batch-row">
        <label class="batch-field"><span>选择作物</span><select id="batchCropSel" class="sort-select">${cropOptions}</select></label>
        <label class="batch-field"><span>种植格数</span><input id="batchTilesInput" type="number" min="1" max="9999" value="${b.tiles}" class="batch-input" /></label>
        <label class="batch-field"><span>洒水器规格</span><select id="batchSprSel" class="sort-select">${sprOptions}</select></label>
      </div>
      <div class="filter-row">${presetBtns}</div>
    </div>
    ${kvGrid(kv)}
    <p class="muted" style="margin-top:8px">当前已同步农作物工具栏的职业/肥料/加工口径（单价 ${b.calc.unitSell} 金 · 成熟 ${b.calc.growth} 天）；点击 <span class="chip chip-link" data-goto-module="crops" data-goto-id="${esc(b.crop.id)}" role="button" tabindex="0">${esc(b.crop.name)}</span> 可查看完整详情并加入待办。</p>`;
}

/* ============================================================
 * 高阶收益对比工具（温室 116 格年收益 & 畜牧日收益排行 & 批量采购）
 * ============================================================ */
function profitCompareData() {
  const art = state.artisanProf ? 1.4 : 1;
  const ran = state.profRancher ? 1.2 : 1;
  const YEAR_DAYS = 112;
  const GH_TILES = 116;

  const greenhouse = [
    { name: "上古水果", mod: "crops", id: "ancient-fruit", proc: "小桶酿酒", harvests: 16, unit: Math.round(550 * 3 * art), seed: 0, note: "每 7 天收 1 次，免补种，综合最省心" },
    { name: "杨桃",     mod: "crops", id: "starfruit",     proc: "小桶酿酒（无肥）", harvests: 8.6, unit: Math.round(750 * 3 * art), seed: 400, note: "配顶级生长激素可达 12 收/年（需每次补种）" },
    { name: "啤酒花",   mod: "crops", id: "hops",          proc: "小桶淡啤酒", harvests: 112, unit: Math.round(300 * art), seed: 0, note: "理论年产值极高，但每天手摘+走位极肝" },
    { name: "上古水果", mod: "crops", id: "ancient-fruit", proc: "烘干机果干", harvests: 16, unit: Math.round(((550 * 7.5 + 25) / 5) * art), seed: 0, note: "单果折算值较低但仅需少量烘干机，适合轻度加工" },
    { name: "菠萝",     mod: "crops", id: "pineapple",     proc: "小桶酿酒", harvests: 16, unit: Math.round(300 * 3 * art), seed: 0, note: "上古水果量产前的优质平替，每 7 天收 1 次" },
    { name: "草莓",     mod: "crops", id: "strawberry",    proc: "罐头瓶果酱", harvests: 28, unit: Math.round((120 * 2 + 50) * art), seed: 0, note: "每 4 天一收，前期温室过渡好选择" },
    { name: "宝石甜莓", mod: "crops", id: "sweet-gem-berry", proc: "直接出售", harvests: 4.66, unit: 3000, seed: 1000, note: "不可加工且不吃农耕人加成，仅作收藏/前期爆发" },
  ].map((x) => {
    const perPlantYear = Math.round(x.harvests * (x.unit - x.seed));
    return Object.assign({}, x, {
      perPlantYear,
      perDay: Math.round((perPlantYear / YEAR_DAYS) * 10) / 10,
      ghYear: perPlantYear * GH_TILES,
    });
  }).sort((a, b) => b.ghYear - a.ghYear);

  const livestock = [
    { name: "猪",     mod: "animals", id: "pig",      proc: "松露油（工匠流）",     days: 84,  perDay: Math.round(3 * 1065 * art), note: "按日均 3 颗松露计；冬季与雨天不出栏（年约 84 天）" },
    { name: "猪",     mod: "animals", id: "pig",      proc: "铱星松露直卖（植物学家）", days: 84, perDay: 3 * 1250, note: "点采集 10 级植物学家免加工直卖，不点工匠时胜过松露油" },
    { name: "金鸡",   mod: "animals", id: "golden-chicken", proc: "3 瓶金星蛋黄酱", days: 112, perDay: Math.round(3 * 285 * art), note: "100% 完美解锁，全年 112 天稳定高产、占地仅鸡舍" },
    { name: "鸵鸟",   mod: "animals", id: "ostrich",  proc: "10 瓶金星蛋黄酱",      days: 112, perDay: Math.round((10 * 285 * art) / 7), note: "每 7 天产 1 蛋，加工继承品质，省时省力" },
    { name: "绵羊",   mod: "animals", id: "sheep",    proc: "织布机布料（均 1.25 块）", days: 112, perDay: Math.round((1.25 * 470 * art) / 3), note: "牧羊人职业可缩短产毛间隔至 1–2 天，收益翻倍" },
    { name: "奶牛",   mod: "animals", id: "cow",      proc: "大壶牛奶 → 金星奶酪",  days: 112, perDay: Math.round(345 * art), note: "全年 112 天日产，且金星奶酪是骷髅洞穴顶级补给" },
    { name: "山羊",   mod: "animals", id: "goat",     proc: "大瓶羊奶 → 金星羊奶酪", days: 112, perDay: Math.round((600 * art) / 2), note: "每 2 天产 1 次，进木桶陈酿铱星羊奶酪收益更高" },
    { name: "鸭",     mod: "animals", id: "duck",     proc: "鸭蛋黄酱（含鸭毛）",   days: 112, perDay: Math.round((375 * art) / 2), note: "每 2 天产蛋或鸭毛，可下水游泳" },
    { name: "恐龙",   mod: "animals", id: "dinosaur", proc: "恐龙蛋黄酱",           days: 112, perDay: Math.round((800 * art) / 7), note: "1.6 读《珍宝鉴赏指南》后铱星恐龙蛋直卖可达 " + Math.round(700 * 3 * ran) + " 金" },
  ].map((x) => Object.assign({}, x, {
    barnYear: x.perDay * x.days * 12,
  })).sort((a, b) => b.barnYear - a.barnYear);

  return {
    artisanOn: !!state.artisanProf,
    rancherOn: !!state.profRancher,
    greenhouse,
    livestock,
  };
}

function buildProfitCompareHtml(tab) {
  const cur = tab === "livestock" ? "livestock" : (tab === "batch" ? "batch" : "greenhouse");
  const d = profitCompareData();
  const profBadge = d.artisanOn ? "已启用工匠 +40%" : "当前未启用工匠（可在「我的进度」开启全局职业联动）";
  const tabsHtml = `
    <div class="filter-row">
      <button type="button" class="filter-chip${cur === "greenhouse" ? " is-active" : ""}" data-profit-tab="greenhouse">温室 116 格年收益</button>
      <button type="button" class="filter-chip${cur === "livestock" ? " is-active" : ""}" data-profit-tab="livestock">畜牧日收益排行</button>
      <button type="button" class="filter-chip${cur === "batch" ? " is-active" : ""}" data-profit-tab="batch">批量采购计算器</button>
    </div>`;

  const bodyHtml = cur === "batch"
    ? buildBatchCropSectionHtml()
    : (cur === "greenhouse"
      ? `<div class="dash-list">${d.greenhouse.map((x, idx) => `
          <div class="dash-item">
            <span class="badge ${idx < 2 ? "green" : "brown"}">#${idx + 1}</span>
            <span class="chip chip-link" data-goto-module="${x.mod}" data-goto-id="${x.id}" role="button" tabindex="0">${esc(x.name)}</span>
            <span class="badge blue">${esc(x.proc)}</span>
            <span class="dash-sub">单株 <b class="gold-text">${x.perPlantYear.toLocaleString("zh-CN")}</b> 金/年 · 116 格 <b class="gold-text">${(x.ghYear / 10000).toFixed(1)} 万金/年</b>（${esc(x.note)}）</span>
          </div>`).join("")}</div>`
      : `<div class="dash-list">${d.livestock.map((x, idx) => `
          <div class="dash-item">
            <span class="badge ${idx < 2 ? "green" : "brown"}">#${idx + 1}</span>
            <span class="chip chip-link" data-goto-module="${x.mod}" data-goto-id="${x.id}" role="button" tabindex="0">${esc(x.name)}</span>
            <span class="badge blue">${esc(x.proc)}</span>
            <span class="dash-sub">单只 <b class="gold-text">${x.perDay}</b> 金/天 · 满编 12 只 <b class="gold-text">${(x.barnYear / 10000).toFixed(1)} 万金/年</b>（${esc(x.note)}）</span>
          </div>`).join("")}</div>`);

  const secTitle = cur === "batch"
    ? "批量种地采购计算器（种子 / 洒水器 / 稻草人 / 净利）"
    : (cur === "greenhouse" ? "温室 116 格全年（112 天）收益排行" : "畜牧单只日均 & 满编 12 只年收益排行");

  return detailHead(
    itemIconHtml("keg", "高阶收益与采购计算", GENERIC_ICON),
    "高阶收益与采购计算器",
    profBadge
  ) +
  `<div class="dash-controls">${tabsHtml}</div>` +
  detailSection(secTitle, bodyHtml);
}

function openProfitCompareModal(tab) {
  const content = openPanelModal(buildProfitCompareHtml(tab));
  if (!content || tab !== "batch") return;
  const cropSel = content.querySelector("#batchCropSel");
  const tilesInp = content.querySelector("#batchTilesInput");
  const sprSel = content.querySelector("#batchSprSel");
  if (cropSel) cropSel.addEventListener("change", () => { state.batchCropId = cropSel.value; openProfitCompareModal("batch"); });
  if (sprSel) sprSel.addEventListener("change", () => { state.batchSprinkler = sprSel.value; openProfitCompareModal("batch"); });
  if (tilesInp) tilesInp.addEventListener("change", () => {
    state.batchTiles = Math.max(1, Math.min(9999, Math.round(Number(tilesInp.value) || 1)));
    openProfitCompareModal("batch");
  });
}

/* ============================================================
 * 四季氛围微动效（春樱 / 夏萤 / 秋枫 / 冬雪，纯 CSS 粒子）
 * ============================================================ */
const FX_KEY = "xlg.fx.v1";
function applySeasonFx(enabled, season, userExplicit) {
  state.seasonFx = !!enabled;
  if (season && SEASONS.indexOf(season) >= 0) {
    state.calSeason = season;
    writeSetting(CAL_SEASON_KEY, season);
  }
  writeSetting(FX_KEY, state.seasonFx ? "on" : "off");
  const el = $("#seasonFx");
  if (el) {
    el.hidden = !state.seasonFx;
    el.dataset.season = state.calSeason || state.dashSeason || "春";
    if (userExplicit && state.seasonFx) el.dataset.fxUser = "on";
    else if (!state.seasonFx) delete el.dataset.fxUser;
  }
}
function restoreSeasonFx() {
  const saved = readSetting(FX_KEY);
  applySeasonFx(saved !== "off", state.calSeason || state.dashSeason || "春", saved === "on");
}

/* ============================================================
 * 双物品 PK 对比浮条与对比弹窗
 * ============================================================ */
const COMPARE_MODS = new Set(["crops", "weapons", "rings", "animals", "products", "fishing", "artisan", "cooking", "tools", "buildings"]);
function isCompared(mod, id) {
  return state.compare.some((x) => x.mod === mod && x.id === id);
}
function toggleCompare(mod, id) {
  if (!COMPARE_MODS.has(mod) || !SECTION[mod]) return false;
  const idx = state.compare.findIndex((x) => x.mod === mod && x.id === id);
  if (idx >= 0) {
    state.compare.splice(idx, 1);
  } else {
    if (state.compare.length && state.compare[0].mod !== mod) state.compare = [];
    if (state.compare.length >= 2) state.compare = [state.compare[1], { mod, id }];
    else state.compare.push({ mod, id });
  }
  renderCompareTray();
  return true;
}
function clearCompare() {
  state.compare = [];
  renderCompareTray();
}
function resolveCompareItem(entry) {
  const sec = entry && SECTION[entry.mod];
  const obj = sec && Array.isArray(sec.data) ? sec.data.find((x) => x.id === entry.id) : null;
  return obj ? { mod: entry.mod, id: entry.id, sec, obj } : null;
}
function extractCompareMetrics(mod, it) {
  if (mod === "crops") {
    const calc = cropCalc(it, currentCropOpts());
    return [
      { label: "种子价", text: it.seed + " 金", num: it.seed, higher: false },
      { label: "成熟天数", text: calc.growth + " 天", num: calc.growth, higher: false },
      { label: "单次售价", text: calc.unitSell + " 金", num: calc.unitSell, higher: true },
      { label: "28 天收获", text: calc.harvests + " 次", num: calc.harvests, higher: true },
      { label: "每日净收益", text: fmt1(calc.profit) + " 金/天", num: calc.profit, higher: true },
      { label: "季节总净利", text: (calc.harvests * calc.unitSell - it.seed) + " 金", num: calc.harvests * calc.unitSell - it.seed, higher: true },
      { label: "季节", text: seasonLabel(it.season), num: null },
    ];
  }
  if (mod === "weapons") {
    const avg = it.min != null && it.max != null ? (it.min + it.max) / 2 : null;
    const crit = it.crit != null ? Math.round(it.crit * 1000) / 10 : null;
    return [
      { label: "类型", text: it.type || "—", num: null },
      { label: "伤害区间", text: it.min != null ? `${it.min}–${it.max}` : "—", num: avg, higher: true },
      { label: "暴击率", text: crit != null ? crit + "%" : "—", num: crit, higher: true },
      { label: "等级", text: it.level != null ? "Lv." + it.level : "—", num: it.level != null ? it.level : null, higher: true },
      { label: "售价", text: it.sell ? it.sell + " 金" : "—", num: it.sell || null, higher: true },
      { label: "附加属性", text: (it.stats || []).join("、") || "—", num: null },
    ];
  }
  if (mod === "fishing") {
    const fc = fishSellCalc(it);
    return [
      { label: "售价", text: fc.sell + " 金", num: fc.sell, higher: true },
      { label: "钓鱼难度", text: String(it.difficulty || 0), num: it.difficulty || 0, higher: true },
      { label: "水域", text: it.location, num: null },
      { label: "季节", text: seasonLabel(it.season), num: null },
      { label: "时间", text: it.time, num: null },
      { label: "天气", text: it.weather, num: null },
    ];
  }
  if (mod === "cooking") {
    return [
      { label: "售价", text: it.sell + " 金", num: it.sell, higher: true },
      { label: "回复体力", text: String(it.edibility || 0), num: it.edibility || 0, higher: true },
      { label: "原料种数", text: (it.ingredients || []).length + " 种", num: (it.ingredients || []).length, higher: false },
      { label: "增益效果", text: (it.buffs || []).join(" / ") || "无", num: (it.buffs || []).length, higher: true },
    ];
  }
  if (mod === "animals") {
    return [
      { label: "购买价", text: it.price ? it.price + " 金" : "不可购买", num: it.price || null, higher: false },
      { label: "类型", text: it.type || "—", num: null },
      { label: "所需建筑", text: it.building || "—", num: null },
      { label: "产出", text: (it.products || []).join("、") || "—", num: (it.products || []).length, higher: true },
    ];
  }
  if (mod === "tools" || mod === "buildings") {
    const chain = (it.tiers && it.tiers.length > 1) ? sumTiersCostAndMats(it.tiers) : null;
    const cost = chain ? chain.totalCost : (Number(it.cost) || null);
    return [
      { label: chain ? "全链总金币" : "造价", text: cost ? cost.toLocaleString("zh-CN") + " 金" : "—", num: cost, higher: false },
      { label: "分类", text: it.cat || it.type || "—", num: null },
      { label: "占地 / 档位", text: it.size || (it.tiers ? it.tiers.length + " 档" : "—"), num: null },
      { label: "说明", text: it.note || it.desc || it.effect || "—", num: null },
    ];
  }
  const sellNum = typeof it.sell === "number" ? it.sell : null;
  return [
    { label: "售价", text: sellNum != null ? sellNum + " 金" : String(it.sell || "—"), num: sellNum, higher: true },
    { label: "分类 / 机器", text: (it.machines && it.machines.join("、")) || it.type || it.kind || "—", num: null },
    { label: "效果 / 备注", text: it.effect || it.note || it.desc || it.use || "—", num: null },
  ];
}
function buildCompareModalHtml() {
  const items = state.compare.map(resolveCompareItem).filter(Boolean);
  if (items.length < 2) {
    return detailHead(itemIconHtml("galaxy-sword", "双物品对比", GENERIC_ICON), "双物品 PK 对比", "请选择 2 个同类条目进行参数对比") +
      `<p class="muted" style="margin-top:12px">打开任意农作物、武器、鱼类、料理、动物、工匠制品、工具或建筑的详情弹窗，点击「+ 加入对比」选满 2 项即可并排 PK。</p>`;
  }
  const [a, b] = items;
  const ma = extractCompareMetrics(a.mod, a.obj);
  const mb = extractCompareMetrics(b.mod, b.obj);
  const rows = ma.map((ra, i) => {
    const rb = mb[i] || { text: "—", num: null };
    let clsA = "", clsB = "";
    if (typeof ra.num === "number" && typeof rb.num === "number" && ra.num !== rb.num) {
      const aWin = ra.higher ? ra.num > rb.num : ra.num < rb.num;
      clsA = aWin ? "cmp-win" : "";
      clsB = aWin ? "" : "cmp-win";
    }
    return `
      <tr>
        <th scope="row">${esc(ra.label)}</th>
        <td class="${clsA}">${esc(ra.text)}</td>
        <td class="${clsB}">${esc(rb.text)}</td>
      </tr>`;
  }).join("");
  return detailHead(
    itemIconHtml(a.obj.id, a.obj.name, GENERIC_ICON),
    `${a.obj.name} vs ${b.obj.name}`,
    `${a.sec.label} · 绿字表示该项占优`
  ) + `
    <div class="compare-table-wrap">
      <table class="compare-table">
        <thead>
          <tr>
            <th>维度</th>
            <th><span class="chip chip-link" data-goto-module="${esc(a.mod)}" data-goto-id="${esc(a.id)}" role="button" tabindex="0">${chipMiniIconHtml(a.mod, a.id)}${esc(a.obj.name)}</span></th>
            <th><span class="chip chip-link" data-goto-module="${esc(b.mod)}" data-goto-id="${esc(b.id)}" role="button" tabindex="0">${chipMiniIconHtml(b.mod, b.id)}${esc(b.obj.name)}</span></th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
    <div class="control-row" style="margin-top:12px">
      <button type="button" class="progress-btn progress-btn-danger" data-cmp-clear="1">清空对比槽</button>
    </div>`;
}
function openCompareModal() {
  activePanelKind = "compare";
  openPanelModal(buildCompareModalHtml());
}
function renderCompareTray() {
  const tray = $("#compareTray");
  if (!tray) return;
  const items = state.compare.map(resolveCompareItem).filter(Boolean);
  if (!items.length) {
    tray.hidden = true;
    tray.innerHTML = "";
    return;
  }
  const names = items.map((x) => `<span class="cmp-pill">${chipMiniIconHtml(x.mod, x.id)}${esc(x.obj.name)}</span>`).join(`<span class="cmp-vs">VS</span>`);
  tray.innerHTML = `
    <div class="cmp-tray-inner">
      <span class="cmp-tray-label">对比槽（${items.length}/2）</span>
      <div class="cmp-tray-items">${names}</div>
      <div class="cmp-tray-actions">
        ${items.length >= 2
          ? `<button type="button" class="progress-btn" data-cmp-open="1">展开 PK</button>`
          : `<span class="muted cmp-hint">再选 1 项同类条目</span>`}
        <button type="button" class="dash-jump-btn" data-cmp-clear="1">清空</button>
      </div>
    </div>`;
  tray.hidden = false;
}

function openDetail(moduleId, id) {
  const renderer = DETAIL_RENDERERS[moduleId];
  if (!renderer) return;
  let html = null;
  try { html = renderer(id); } catch (err) { html = null; }
  if (!html) return;
  const content = $("#modalContent");
  const modal = $("#modal");
  if (!content || !modal) return;
  activeDetailCtx = { moduleId, id };
  recordRecent(moduleId, id);
  const pinned = isPinned(moduleId, id);
  const canCmp = COMPARE_MODS.has(moduleId);
  const cmped = canCmp && isCompared(moduleId, id);
  const cmpBtn = canCmp
    ? `<button type="button" class="pin-toggle-btn${cmped ? " is-done" : ""}" data-cmp-toggle="1" data-cmp-mod="${esc(moduleId)}" data-cmp-id="${esc(id)}">${cmped ? "已在对比（" + state.compare.length + "/2）" : "+ 加入对比"}</button>`
    : "";
  const pinBar = `<div class="detail-pin-bar">` +
    `<button type="button" class="pin-toggle-btn${pinned ? " is-done" : ""}" data-pin-toggle="1" data-pin-mod="${esc(moduleId)}" data-pin-id="${esc(id)}" aria-pressed="${pinned ? "true" : "false"}">${pinned ? "已在待办（点击移出）" : "+ 加入本档待办"}</button>` +
    cmpBtn +
    `<button type="button" class="dash-jump-btn" data-open-pins="1">查看待办清单（${readPins().length}）</button>` +
    `</div>`;
  const prevIt = detailNeighbor(moduleId, id, -1);
  const nextIt = detailNeighbor(moduleId, id, 1);
  const navBar = (prevIt && nextIt)
    ? `<div class="detail-nav-bar">` +
      `<button type="button" class="dash-jump-btn" data-detail-nav="-1">← ${esc(prevIt.name)}</button>` +
      `<span class="muted detail-nav-hint">键盘 ← / → 或左右滑动切换</span>` +
      `<button type="button" class="dash-jump-btn" data-detail-nav="1">${esc(nextIt.name)} →</button>` +
      `</div>`
    : "";
  content.innerHTML = pinBar + html + navBar;
  modal.hidden = false;
  document.body.style.overflow = "hidden";
  if (document.activeElement) lastFocused = document.activeElement;
  const btn = $("#modalClose");
  if (btn && typeof btn.focus === "function") btn.focus();
}
function closeModal() {
  activeDetailCtx = null;
  const modal = $("#modal");
  if (modal) modal.hidden = true;
  document.body.style.overflow = "";
  if (lastFocused && typeof lastFocused.focus === "function") lastFocused.focus();
  lastFocused = null;
}

/* NPC 的心事件：**数据只有一份**（EVENTS），NPC 详情与事件模块各自从它渲染。
 * 这不是「同名两处」（R53）——R53 说的是同一件东西被录进两个数组、以后各改一半；
 * 这里是一个数据源、两个入口，与「收集包 ↔ 物品」「NPC 礼物 ↔ 物品」是同一套双向打通。
 * 玩家查某个村民时最想看到的就是这段，所以它该出现在 NPC 详情里；
 * 而「游戏里都有哪些心事件」这个用法仍然由事件模块承担。 */
function heartEventSection(npcName) {
  const list = EVENTS.filter((e) => e.type === "心事件" && e.npc === npcName);
  if (!list.length) return "";
  list.sort((a, b) => a.hearts - b.hearts);
  const rows = list.map((e) => `
      <div class="heart-row" data-goto-module="events" data-goto-id="${esc(e.id)}" role="button" tabindex="0">
        <span class="heart-lv">${e.hearts} 心${e.group ? "·群体" : ""}${e.after ? "·婚后" : ""}</span>
        <span class="heart-trigger">${esc(e.trigger || e.desc.slice(0, 44))}</span>
      </div>`).join("");
  return detailSection("心事件（" + list.length + "）",
    `<div class="heart-list">${rows}</div>` +
    `<p class="muted">点开任一事件可看完整说明与对话选项的好感度变化。</p>`);
}

/* ============================================================
 * 初始化
 * ============================================================ */
document.addEventListener("DOMContentLoaded", () => {
  restoreTheme();
  restoreProfs();
  restoreDashPrefs();
  restoreViewMode();
  restoreSeasonFx();
  buildNav();
  buildSections();
  /* 首屏按需懒渲染：只写入 33 个模块的计数，实际卡片待首次切换模块时再渲染，大幅削减首屏 DOM */
  REGISTRY.forEach((s) => updateModuleCount(s));
  /* 先按 URL 落地（支持直接打开 #模块/条目 的分享链接），无 hash 时回落到上次访问的模块 */
  switchModule(defaultModuleId());
  restoreRoute();
  initGlobalSearch();

  /* 窗口变窄会让当前模块的导航按钮滑出可视区（导航是横向滚动的单行），拉回视野 */
  window.addEventListener("resize", () => {
    const active = $(".nav-item.is-active");
    if (active) ensureNavVisible(active);
  });

  /* 右下角一键返回顶部悬浮按钮 */
  const btt = $("#backToTop");
  if (btt) {
    const syncBtt = () => { btt.hidden = (window.scrollY || 0) < 400; };
    window.addEventListener("scroll", syncBtt, { passive: true });
    btt.addEventListener("click", () => {
      if (typeof window.scrollTo === "function") window.scrollTo({ top: 0, behavior: "smooth" });
    });
    syncBtt();
  }

  /* 卡片 → 详情弹窗（事件委托，新渲染的卡片无需重新绑定） */
  const page = $("#page");
  /* 打开某张卡片：连同 URL 一起更新，使「点开的那一条」可分享、可前进后退 */
  function openCard(card) {
    const sec = card.closest(".module");
    if (!sec) return;
    openDetail(sec.dataset.module, card.dataset.id);
    setRouteHash(sec.dataset.module, card.dataset.id, "push");
  }
  page.addEventListener("click", (e) => {
    const ghBtn = e.target.closest("[data-gh-mode]");
    if (ghBtn) {
      if (e.stopPropagation) e.stopPropagation();
      state.layoutGhMode = ghBtn.dataset.ghMode === "pressure4" ? "pressure4" : "iridium6";
      renderFarmMaps();
      return;
    }
    /* 图鉴进度勾选按钮优先于卡片点击，避免勾选时顺手弹出详情 */
    const chk = e.target.closest("[data-check-cat]");
    if (chk) {
      if (e.stopPropagation) e.stopPropagation();
      const cat = chk.dataset.checkCat;
      if (toggleChecked(cat, chk.dataset.checkId)) {
        if (SECTION[cat]) SECTION[cat].render();
        else if (cat === "slayer") renderCombat();
        else if (cat === "wallet") renderAchievements();
      }
      return;
    }
    /* 收集包的捐赠勾选框优先于卡片点击处理，否则勾选会顺手弹出详情 */
    const box = e.target.closest("[data-bundle]");
    if (box) {
      if (e.stopPropagation) e.stopPropagation();
      const b = BUNDLES.find((x) => x.id === box.dataset.bundle) || REMIXED_BUNDLES.find((x) => x.id === box.dataset.bundle);
      if (b && toggleBundleSlot(b, Number(box.dataset.slot))) renderBundles();
      return;
    }
    /* 卡片上的可跳转 chip（如 NPC 卡片里的礼物）优先于整卡点击，
     * 否则点礼物会变成打开该 NPC 自己的详情 */
    const chip = e.target.closest("[data-goto-id]");
    if (chip) {
      if (e.stopPropagation) e.stopPropagation();
      openDetail(chip.dataset.gotoModule, chip.dataset.gotoId);
      setRouteHash(chip.dataset.gotoModule, chip.dataset.gotoId, "push");
      return;
    }
    const card = e.target.closest("[data-id]");
    if (card) openCard(card);
  });
  page.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    const chip = e.target.closest("[data-goto-id]");
    if (chip) {
      if (e.preventDefault) e.preventDefault();
      openDetail(chip.dataset.gotoModule, chip.dataset.gotoId);
      setRouteHash(chip.dataset.gotoModule, chip.dataset.gotoId, "push");
      return;
    }
    const card = e.target.closest("[data-id]");
    if (!card || !card.classList.contains("clickable")) return;
    e.preventDefault();
    openCard(card);
  });

  /* 顶部工具按钮：本季行动清单 + 送礼助手 + 我的进度 + 待办 + 设置 */
  const seasonBtn = $("#openSeasonDash");
  if (seasonBtn) seasonBtn.addEventListener("click", openSeasonDashboard);
  const giftBtn = $("#openGiftHelper");
  if (giftBtn) giftBtn.addEventListener("click", openGiftHelper);
  const progBtn = $("#openProgressDash");
  if (progBtn) progBtn.addEventListener("click", openProgressDashboard);
  const pinsBtn = $("#openPins");
  if (pinsBtn) pinsBtn.addEventListener("click", openPinsModal);
  updatePinBadge();
  const settingsBtn = $("#openSettings");
  if (settingsBtn) settingsBtn.addEventListener("click", openSettingsModal);

  /* 弹窗内：设置切换 + 仪表盘切换 + 全局职业开关 + 详情勾选 + 送礼助手 + 收集包勾选 + 交叉跳转 */
  const content = $("#modalContent");
  content.addEventListener("click", (e) => {
    const st = e.target.closest("[data-set-theme]");
    if (st) {
      const next = st.dataset.setTheme === "dark" ? "dark" : "light";
      applyTheme(next);
      writeSetting(THEME_KEY, next);
      openSettingsModal();
      return;
    }
    const pt = e.target.closest("[data-prof-toggle]");
    if (pt) {
      const k = pt.dataset.profToggle;
      if (k === "tiller") state.cropProf = state.cropProf === "tiller" ? (state.artisanProf ? "artisan" : "none") : "tiller";
      else if (k === "rancher") state.profRancher = !state.profRancher;
      else if (k === "artisan") {
        state.artisanProf = !state.artisanProf;
        if (state.artisanProf) state.cropProf = "artisan";
        else if (state.cropProf === "artisan") state.cropProf = "none";
      } else if (k === "blacksmith") state.profBlacksmith = !state.profBlacksmith;
      else if (k === "gemologist") state.profGemologist = !state.profGemologist;
      else if (k === "tapper") state.artisanTapper = !state.artisanTapper;
      saveProfsFromState();
      rerenderPricedModules();
      if (activePanelKind === "settings") openSettingsModal();
      else openProgressDashboard();
      return;
    }
    const pf = e.target.closest("[data-prof-fish]");
    if (pf) {
      state.artisanFishProf = pf.dataset.profFish;
      saveProfsFromState();
      rerenderPricedModules();
      if (activePanelKind === "settings") openSettingsModal();
      else openProgressDashboard();
      return;
    }
    const ds = e.target.closest("[data-dash-season]");
    if (ds) {
      state.dashSeason = ds.dataset.dashSeason;
      writeSetting(DASH_SEASON_KEY, state.dashSeason);
      openSeasonDashboard();
      return;
    }
    const dw = e.target.closest("[data-dash-weather]");
    if (dw) {
      state.dashWeather = dw.dataset.dashWeather;
      writeSetting(DASH_WEATHER_KEY, state.dashWeather);
      openSeasonDashboard();
      return;
    }
    const gn = e.target.closest("[data-gift-npc]");
    if (gn) {
      const id = gn.dataset.giftNpc;
      const idx = state.giftNpcs.indexOf(id);
      if (idx >= 0) state.giftNpcs.splice(idx, 1);
      else state.giftNpcs.push(id);
      openGiftHelper();
      return;
    }
    if (e.target.closest("[data-gift-clear]")) {
      state.giftNpcs = [];
      openGiftHelper();
      return;
    }
    const ptTab = e.target.closest("[data-profit-tab]");
    if (ptTab) {
      openProfitCompareModal(ptTab.dataset.profitTab);
      return;
    }
    const btTiles = e.target.closest("[data-batch-tiles]");
    if (btTiles) {
      state.batchTiles = Number(btTiles.dataset.batchTiles) || 96;
      openProfitCompareModal("batch");
      return;
    }
    const pinTog = e.target.closest("[data-pin-toggle]");
    if (pinTog) {
      togglePin(pinTog.dataset.pinMod, pinTog.dataset.pinId);
      openDetail(pinTog.dataset.pinMod, pinTog.dataset.pinId);
      return;
    }
    if (e.target.closest("[data-open-pins]")) {
      openPinsModal();
      return;
    }
    const fxBtn = e.target.closest("[data-set-fx]");
    if (fxBtn) {
      applySeasonFx(fxBtn.dataset.setFx !== "off", null, true);
      openSettingsModal();
      return;
    }
    const fxSea = e.target.closest("[data-fx-season]");
    if (fxSea) {
      applySeasonFx(true, fxSea.dataset.fxSeason, true);
      openSettingsModal();
      return;
    }
    const ghBtn = e.target.closest("[data-gh-mode]");
    if (ghBtn) {
      state.layoutGhMode = ghBtn.dataset.ghMode === "pressure4" ? "pressure4" : "iridium6";
      if (activeDetailCtx) openDetail(activeDetailCtx.moduleId, activeDetailCtx.id);
      return;
    }
    const cmpTog = e.target.closest("[data-cmp-toggle]");
    if (cmpTog) {
      toggleCompare(cmpTog.dataset.cmpMod, cmpTog.dataset.cmpId);
      if (state.compare.length >= 2) openCompareModal();
      else openDetail(cmpTog.dataset.cmpMod, cmpTog.dataset.cmpId);
      return;
    }
    if (e.target.closest("[data-cmp-clear]")) {
      clearCompare();
      if (activePanelKind === "compare") closeModal();
      return;
    }
    const dnav = e.target.closest("[data-detail-nav]");
    if (dnav && activeDetailCtx) {
      const nb = detailNeighbor(activeDetailCtx.moduleId, activeDetailCtx.id, Number(dnav.dataset.detailNav) || 0);
      if (nb) {
        openDetail(activeDetailCtx.moduleId, nb.id);
        setRouteHash(activeDetailCtx.moduleId, nb.id, "replace");
      }
      return;
    }
    const pinStep = e.target.closest("[data-pin-step]");
    if (pinStep) {
      setPinQty(pinStep.dataset.pinMod, pinStep.dataset.pinId, Number(pinStep.dataset.pinStep) || 0);
      openPinsModal();
      return;
    }
    const pinRem = e.target.closest("[data-pin-remove]");
    if (pinRem) {
      togglePin(pinRem.dataset.pinMod, pinRem.dataset.pinId);
      openPinsModal();
      return;
    }
    if (e.target.closest("[data-pin-copy]")) {
      const txt = pinsToPlainText();
      if (txt && typeof navigator !== "undefined" && navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
        navigator.clipboard.writeText(txt).then(() => {
          pinCopyNotice = "已复制待办与材料清单文本，可直接发给好友";
          openPinsModal();
        }, () => {
          pinCopyNotice = "剪贴板权限受限，复制失败";
          openPinsModal();
        });
      } else {
        pinCopyNotice = "当前环境不支持一键复制";
        openPinsModal();
      }
      return;
    }
    if (e.target.closest("[data-pin-clear]")) {
      pinCopyNotice = "";
      clearPins();
      openPinsModal();
      return;
    }
    const dchk = e.target.closest("[data-detail-check-cat]");
    if (dchk) {
      const cat = dchk.dataset.detailCheckCat;
      const id = dchk.dataset.detailCheckId;
      if (toggleChecked(cat, id) && SECTION[cat]) {
        SECTION[cat].render();
        openDetail(cat, id);
      }
      return;
    }
    const dj = e.target.closest("[data-dash-jump]");
    if (dj) {
      const mod = dj.dataset.dashJump;
      if (mod === "shipping-modal") { openShippingModal(); return; }
      if (mod === "stardrops-tab") {
        state.achTab = "stardrops";
        closeModal();
        switchModule("achievements");
        renderAchievements();
        writeSetting(LAST_MODULE_KEY, "achievements");
        setRouteHash("achievements", null, "push");
        return;
      }
      closeModal();
      if (SECTION[mod]) {
        switchModule(mod);
        writeSetting(LAST_MODULE_KEY, mod);
        setRouteHash(mod, null, "push");
      }
      return;
    }
    const sc = e.target.closest("[data-ship-cat]");
    if (sc) { state.shippingCat = sc.dataset.shipCat; openShippingModal(); return; }
    if (e.target.closest("[data-ship-todo]")) { state.shippingTodo = !state.shippingTodo; openShippingModal(); return; }
    const stog = e.target.closest("[data-ship-toggle]");
    if (stog) { toggleChecked("shipping", stog.dataset.shipToggle); openShippingModal(); return; }
    if (e.target.closest("[data-back-progress]")) { openProgressDashboard(); return; }
    /* 弹窗里的勾选改的是同一份进度，因此要连带刷新背后的模块卡片 */
    const box = e.target.closest("[data-bundle-detail]");
    if (box) {
      const b = BUNDLES.find((x) => x.id === box.dataset.bundleDetail) || REMIXED_BUNDLES.find((x) => x.id === box.dataset.bundleDetail);
      if (b && toggleBundleSlot(b, Number(box.dataset.slot))) {
        renderBundles();
        openDetail("bundles", b.id);
        setRouteHash("bundles", b.id, "push");
      }
      return;
    }
    const link = e.target.closest("[data-goto-id]");
    if (!link) return;
    /* 交叉跳转可能跨模块（掉落物 → 采矿等），走 gotoItem 一并重置筛选与 URL */
    gotoItem(link.dataset.gotoModule, link.dataset.gotoId);
    openDetail(link.dataset.gotoModule, link.dataset.gotoId);
  });

  /* 弹窗内可跳转 chip 键盘可达（Enter / Space） */
  content.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    const link = e.target.closest("[data-goto-id]");
    if (!link) return;
    if (e.preventDefault) e.preventDefault();
    gotoItem(link.dataset.gotoModule, link.dataset.gotoId);
    openDetail(link.dataset.gotoModule, link.dataset.gotoId);
  });

  $("#modalClose").addEventListener("click", closeModal);
  $("#modal").addEventListener("click", (e) => { if (e.target === $("#modal")) closeModal(); });

  /* 双物品对比浮条交互 */
  const cmpTray = $("#compareTray");
  if (cmpTray) {
    cmpTray.addEventListener("click", (e) => {
      if (e.target.closest("[data-cmp-open]")) { openCompareModal(); return; }
      if (e.target.closest("[data-cmp-clear]")) { clearCompare(); return; }
    });
  }

  /* 移动端详情弹窗左右滑动手势切上一条 / 下一条 */
  const modalBox = $(".modal");
  if (modalBox) {
    let touchX = 0, touchY = 0;
    modalBox.addEventListener("touchstart", (e) => {
      const t = e.touches && e.touches[0];
      if (!t) return;
      touchX = t.clientX;
      touchY = t.clientY;
    }, { passive: true });
    modalBox.addEventListener("touchend", (e) => {
      if (!activeDetailCtx) return;
      const t = e.changedTouches && e.changedTouches[0];
      if (!t) return;
      const dx = t.clientX - touchX;
      const dy = t.clientY - touchY;
      if (Math.abs(dx) > 56 && Math.abs(dx) > Math.abs(dy) * 1.5) {
        const nb = detailNeighbor(activeDetailCtx.moduleId, activeDetailCtx.id, dx < 0 ? 1 : -1);
        if (nb) {
          openDetail(activeDetailCtx.moduleId, nb.id);
          setRouteHash(activeDetailCtx.moduleId, nb.id, "replace");
        }
      }
    }, { passive: true });
  }

  /* 移动端底部拇指快捷 Dock */
  const dock = $("#mobileDock");
  if (dock) {
    dock.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-dock]");
      if (!btn) return;
      const act = btn.dataset.dock;
      if (act === "search") {
        if (typeof window.scrollTo === "function") window.scrollTo({ top: 0, behavior: "smooth" });
        const inp = $("#globalSearch");
        if (inp && typeof inp.focus === "function") inp.focus();
      } else if (act === "season") openSeasonDashboard();
      else if (act === "pins") openPinsModal();
      else if (act === "progress") openProgressDashboard();
      else if (act === "settings") openSettingsModal();
    });
  }
  document.addEventListener("keydown", (e) => {
    const modal = $("#modal");
    if (!modal || modal.hidden) return;
    if (e.key === "Escape") { closeModal(); return; }
    if ((e.key === "ArrowLeft" || e.key === "ArrowRight") && activeDetailCtx) {
      const ae = document.activeElement;
      const tag = ae && ae.tagName ? String(ae.tagName).toUpperCase() : "";
      if (tag !== "INPUT" && tag !== "TEXTAREA" && tag !== "SELECT") {
        const nb = detailNeighbor(activeDetailCtx.moduleId, activeDetailCtx.id, e.key === "ArrowLeft" ? -1 : 1);
        if (nb) {
          if (e.preventDefault) e.preventDefault();
          openDetail(activeDetailCtx.moduleId, nb.id);
          setRouteHash(activeDetailCtx.moduleId, nb.id, "replace");
        }
        return;
      }
    }
    /* 焦点陷阱：弹窗打开时 Tab / Shift+Tab 仅在弹窗内部循环，不逃逸到背后页面 */
    if (e.key === "Tab" && typeof modal.querySelectorAll === "function") {
      const focusables = Array.from(modal.querySelectorAll(
        'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      )).filter((el) => !el.hidden);
      if (!focusables.length) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        if (e.preventDefault) e.preventDefault();
        if (typeof last.focus === "function") last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        if (e.preventDefault) e.preventDefault();
        if (typeof first.focus === "function") first.focus();
      }
    }
  });

  /* 浏览器前进 / 后退，或用户手改 hash：按新地址重新落地。
   * routerGuard 置位期间忽略——那是我们自己写 hash，避免重复跳转。 */
  window.addEventListener("hashchange", () => {
    if (routerGuard) return;
    const route = parseHash(currentHash());
    const moduleId = route.module || defaultModuleId();
    if (!SECTION[moduleId]) return;
    /* 换了模块才重置筛选；同模块内切换条目应保留用户当前的筛选条件 */
    if (moduleId !== currentModuleId()) resetModuleFilter(moduleId);
    switchModule(moduleId);
    writeSetting(LAST_MODULE_KEY, moduleId);
    if (route.item) openDetail(moduleId, route.item);
    else closeModal();
  });
});
