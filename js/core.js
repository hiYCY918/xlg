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
const GLOBAL_SEASON_KEY = "xlg.globalSeason.v1";
const SFX_KEY = "xlg.sfx.v1";
const SEASON_EN = { 春: "spring", 夏: "summer", 秋: "fall", 冬: "winter" };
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
function applyGlobalSeason(season, syncPanels) {
  const s = SEASONS.indexOf(season) >= 0 ? season : "春";
  state.globalSeason = s;
  if (typeof document !== "undefined" && document.documentElement && document.documentElement.dataset) {
    document.documentElement.dataset.season = SEASON_EN[s] || "spring";
  }
  const btn = $("#globalSeasonBtn");
  if (btn) btn.textContent = s + "季";
  if (syncPanels) {
    state.calSeason = s;
    state.dashSeason = s;
    writeSetting(GLOBAL_SEASON_KEY, s);
    if (typeof CAL_SEASON_KEY !== "undefined") writeSetting(CAL_SEASON_KEY, s);
    if (typeof DASH_SEASON_KEY !== "undefined") writeSetting(DASH_SEASON_KEY, s);
    rerenderIfRendered("calendar");
  }
}
function restoreGlobalSeason() {
  const saved = readSetting(GLOBAL_SEASON_KEY);
  applyGlobalSeason(SEASONS.indexOf(saved) >= 0 ? saved : (state.calSeason || "春"), false);
}

/* 可选 Web Audio 复古 8-bit 像素音效（默认静音，零外部音频资源） */
let sfxAudioCtx = null;
function setSfxEnabled(on) {
  state.sfxEnabled = !!on;
  writeSetting(SFX_KEY, state.sfxEnabled ? "1" : "0");
}
function restoreSfx() {
  state.sfxEnabled = readSetting(SFX_KEY) === "1";
}
function playSfx(kind) {
  if (!state.sfxEnabled) return;
  try {
    const AC = typeof window !== "undefined" && (window.AudioContext || window.webkitAudioContext);
    if (!AC) return;
    if (!sfxAudioCtx) sfxAudioCtx = new AC();
    if (sfxAudioCtx.state === "suspended" && typeof sfxAudioCtx.resume === "function") sfxAudioCtx.resume();
    const now = sfxAudioCtx.currentTime;
    const tone = (freq1, freq2, dur, type, vol, delay) => {
      const osc = sfxAudioCtx.createOscillator();
      const gain = sfxAudioCtx.createGain();
      osc.type = type || "triangle";
      osc.frequency.setValueAtTime(freq1, now + (delay || 0));
      if (freq2 && freq2 !== freq1) osc.frequency.exponentialRampToValueAtTime(freq2, now + (delay || 0) + dur);
      gain.gain.setValueAtTime(vol || 0.05, now + (delay || 0));
      gain.gain.exponentialRampToValueAtTime(0.0008, now + (delay || 0) + dur);
      osc.connect(gain);
      gain.connect(sfxAudioCtx.destination);
      osc.start(now + (delay || 0));
      osc.stop(now + (delay || 0) + dur + 0.01);
    };
    if (kind === "check") { tone(587, 587, 0.06, "triangle", 0.06, 0); tone(880, 880, 0.09, "triangle", 0.06, 0.055); }
    else if (kind === "nav") { tone(240, 175, 0.045, "triangle", 0.045, 0); }
    else if (kind === "modal") { tone(330, 440, 0.06, "triangle", 0.04, 0); }
    else { tone(420, 480, 0.035, "triangle", 0.035, 0); }
  } catch (err) { /* 静默兼容无音频环境 */ }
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
  crops: "全部", cropSort: "default", cropProf: "none", cropFert: "none", cropProc: "raw", cropsQ: "",
  collect: "全部",
  fishingLoc: "全部", fishingSeason: "全部", fishingTodo: false, fishingPondOnly: false, fishingPondCracker: false, fishingQ: "",
  mining: "全部", miningQ: "", combat: "全部",
  npc: "全部", npcQ: "", npcTodo: false,
  quests: "全部", questsQ: "", events: "全部", eventsQ: "",
  bundles: "全部", bundleMode: "standard",
  artifactsTodo: false,
  cooking: "全部", cookSort: "default", cookingTodo: false, cookingQ: "",
  crafting: "全部", craftSort: "default", craftingTodo: false, craftingQ: "",
  achievementsTodo: false, achTab: "all", achievementsQ: "",
  shippingCat: "全部", shippingTodo: false,
  artisan: "全部", artisanProf: false, artisanTapper: false, artisanFishProf: "none",
  profRancher: false, profBlacksmith: false, profGemologist: false,
  theme: "light",
  globalSeason: "春",
  sfxEnabled: false,
  viewMode: "cards",
  layoutGhMode: "iridium6",
  compare: [],
  seeds: "全部", seedSort: "default", seedsQ: "",
  fruittrees: "全部", treeSort: "default",
  trees: "全部",
  animals: "全部",
  products: "全部",
  tools: "全部",
  buildings: "全部", buildingsQ: "",
  weapons: "全部", weaponsQ: "",
  dashSeason: "春", dashWeather: "全部",
  calSeason: "春", calRoutine: true, calPlanCropId: "", calPlanDay: 1, calPlanFert: "none",
  booksTodo: false,
  walnuts: "全部", walnutsTodo: false,
  masteryTodo: false,
  trinkets: "全部",
  notes: "全部", notesTodo: false,
  locationsShopMode: false,
  farmMapsMode: "maps",
  giftNpcs: [],
  batchCropId: "parsnip", batchTiles: 96, batchSprinkler: "iridium",
  artisanCmpCropId: "ancient-fruit", artisanCmpTab: "single",
};

/* 卡片统一带上可点击语义（详情弹窗由 #page 上的事件委托处理） */
function cardAttrs(id, extraClass) {
  return `class="card clickable${extraClass ? " " + extraClass : ""}" data-id="${esc(id)}" role="button" tabindex="0"`;
}
/* 左图右文紧凑标本卡头（图标展台在左，标题与主徽章在右，省去竖排冗余留白） */
function cardHeadHtml(iconHtml, titleHtml, subHtml) {
  return `<div class="card-head">${iconHtml}<div class="card-head-text"><h3>${titleHtml}</h3>${subHtml ? `<div class="card-head-sub">${subHtml}</div>` : ""}</div></div>`;
}

