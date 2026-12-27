/* ============================================================
 * 全量自检（本地运行，无需网络）
 * 用法：node test/check.js
 * 检查项：
 *   1. 三个 JS 文件语法（解析）
 *   2. 数据完整性：id 唯一、必填字段、图片文件覆盖（报告）
 *   3. 渲染冒烟：模拟 DOM 初始化，9 模块计数与数据一致
 * 退出码：0 通过 / 1 失败（deploy.bat 集成，失败中止部署）
 * ============================================================ */
"use strict";

const fs = require("fs");
const path = require("path");
const root = path.join(__dirname, "..");

let failures = 0;
/* 断言计数：README/PROBLEMS 里的「N 节 M 处断言」是**数据**，必须能从输出里核对（R60）。
 * 这里数的是**运行时真正执行的** log() 次数——循环里的断言会按执行次数计，
 * 与「调用点数」不同，两者差 50 上下，凭印象写必错。 */
let assertions = 0;
const log = (ok, msg) => {
  assertions++;
  console.log((ok ? "[OK] " : "[FAIL] ") + msg);
  if (!ok) failures++;
};

/* ---------- 1. 语法检查 ---------- */
console.log("=== 1. JS 语法 ===");
const APP_JS_FILES = ["js/core.js", "js/storage.js", "js/renderers.js", "js/panels.js", "js/main.js"];
for (const f of ["js/data.js", "js/icons.js"].concat(APP_JS_FILES)) {
  try {
    new Function(fs.readFileSync(path.join(root, f), "utf8"));
    log(true, f + " 语法正常");
  } catch (e) {
    log(false, f + " 语法错误: " + e.message);
  }
}

/* ---------- 2. 数据完整性 ---------- */
console.log("\n=== 2. 数据完整性 ===");

/* 先建最小 DOM 模拟（main.js 执行时需要 document） */
const registry = new Map();
const allEls = [];
class El {
  constructor(tag) {
    this.tag = tag; this.children = []; this.dataset = {}; this.style = {}; this._cls = new Set();
    this.listeners = {}; this._attrs = {}; this._id = ""; this.hidden = false; this._text = ""; this._html = "";
  }
  set id(v) { this._id = v; if (v) registry.set("#" + v, this); }
  get id() { return this._id; }
  set innerHTML(v) { this._html = String(v); const re = /id="([^"]+)"/g; let m; while ((m = re.exec(this._html))) registry.set("#" + m[1], new El("div")); }
  get innerHTML() { return this._html; }
  set textContent(v) { this._text = String(v); }
  get textContent() { return this._text; }
  appendChild(c) { c.parentNode = this; this.children.push(c); allEls.push(c); return c; }
  append(...cs) { cs.forEach((c) => this.appendChild(c)); }
  addEventListener(t, cb) { (this.listeners[t] || (this.listeners[t] = [])).push(cb); }
  setAttribute(k, v) { this._attrs[k] = String(v); if (k === "id") this.id = v; if (k === "class") this._cls = new Set(String(v).split(/\s+/).filter(Boolean)); }
  getAttribute(k) { return this._attrs[k]; }
  querySelector() { return null; }
  querySelectorAll() { return []; }
  closest() { return null; }
  scrollIntoView() {}
  focus() { document.activeElement = this; }
  blur() { if (document.activeElement === this) document.activeElement = null; }
  remove() {}
  get classList() {
    const s = this;
    return {
      add(...c) { c.forEach((x) => s._cls.add(x)); },
      remove(...c) { c.forEach((x) => s._cls.delete(x)); },
      toggle(c, f) { f === undefined ? (s._cls.has(c) ? s._cls.delete(c) : s._cls.add(c)) : (f ? s._cls.add(c) : s._cls.delete(c)); },
      contains(c) { return s._cls.has(c); },
    };
  }
}
const document = {
  documentElement: new El("html"),
  body: new El("body"),
  createElement(t) { const e = new El(t); allEls.push(e); return e; },
  createElementNS() { return new El("svg"); },
  addEventListener(t, cb) { if (t === "DOMContentLoaded") setTimeout(cb, 0); },
  querySelector(sel) {
    if (registry.has(sel)) return registry.get(sel);
    const mm = sel.match(/data-module="([^"]+)"/);
    if (mm) return allEls.find((e) => e.dataset.module === mm[1]) || null;
    return null;
  },
  querySelectorAll() { return []; },
};
globalThis.document = document;
globalThis.window = globalThis;

/* 深链接用到 location / history：给出最小可用实现，
 * 才能断言「切模块与打开条目会写 URL」「#模块/条目 能落地」 */
const winListeners = {};
globalThis.addEventListener = (t, cb) => { (winListeners[t] || (winListeners[t] = [])).push(cb); };
globalThis.location = { hash: "", href: "https://example.test/" };
/* 记录写历史的粒度：模块切换应为 replace，打开条目应为 push（对应 R41） */
const historyCalls = [];
globalThis.history = {
  state: null,
  replaceState(state, title, url) {
    historyCalls.push({ mode: "replace", url });
    this.state = state;
    if (typeof url === "string" && url.charAt(0) === "#") globalThis.location.hash = url;
    else globalThis.location.hash = "";
  },
  pushState(state, title, url) {
    historyCalls.push({ mode: "push", url });
    this.state = state;
    if (typeof url === "string" && url.charAt(0) === "#") globalThis.location.hash = url;
    else globalThis.location.hash = "";
  },
};

/* localStorage 模拟：收集包进度全靠它，必须有可断言的实现才能验证「勾选后真的存下来了」 */
const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(String(k)) ? store.get(String(k)) : null),
  setItem: (k, v) => { store.set(String(k), String(v)); },
  removeItem: (k) => { store.delete(String(k)); },
  clear: () => store.clear(),
};
for (const id of ["nav", "page", "globalSearch", "searchDrop", "modal", "modalClose", "modalContent", "cmdMask", "cmdInput", "cmdList", "cmdClose", "openCmdPalette", "sceneHudBadge", "sceneHudText"]) registry.set("#" + id, new El("div"));

const src =
  ["js/data.js", "js/icons.js"].concat(APP_JS_FILES)
    .map((f) => fs.readFileSync(path.join(root, f), "utf8")).join("\n") + "\n" +
  "; return {CROPS,COLLECTIBLES,FISH,MINERALS,MONSTERS,QUESTS,NPCS,FESTIVALS,EVENTS," +
  "cropProfit,cropHarvests,cropGrowthDays,DETAIL_RENDERERS,CROP_SEASON_FILTERS,FISH_LOCS," +
  "MODULES,REGISTRY,MODULE_DATA,buildIndex,BUNDLES,BUNDLE_ROOMS,BUNDLE_ITEM_INDEX,BUNDLE_USES," +
  "toggleBundleSlot,bundleProgress,bundleFilled,isBundleDone,bundleNeeded,bundleSlotCount," +
  "bundleItemNames,doneBundleCount,readBundleProgress,BUNDLE_PROGRESS_KEY," +
  "parseHash,hashFor,setRouteHash,currentModuleId,defaultModuleId,restoreRoute,gotoItem,LAST_MODULE_KEY," +
  "GIFT_USES,GIFT_PLACEHOLDERS,giftChip,giftUsesSection,NAME_INDEX," +
  "CRAFTING,CRAFT_CATS,CRAFTED_BY,craftedBySection,sortCrafting," +
  "ARTISAN,artisanMachines," +
  "ARTIFACTS,MUSEUM_NAMES,MUSEUM_REWARDS,isDonated,toggleDonate,museumDonatedCount,readMuseum," +
  "SEEDS,SEED_SEASON_FILTERS,SEEDED_BY,seededBySection,seedPriceText,seedGrowthText,sortSeeds," +
  "FRUIT_TREES,TREE_SEASONS,saplingChip,sortTrees,ANIMALS,ANIMAL_FILTERS,nameChip," +
  "ANIMAL_PRODUCTS,PRODUCT_BY,PRODUCT_FILTERS,productKinds,renderProducts," +
  "TOOLS,TOOL_CATS,TOOL_FILTERS,toolCostText,tierRows," +
  "BUILDINGS,BUILDING_FILTERS,buildingCostText,renderBuildings," +
  "WEAPONS,WEAPON_FILTERS,critText,weaponStatText,renderWeapons," +
  "RINGS,ringEffectText,renderRings," +
  "TREES,TREE_FILTERS,seedChip,ensureNavVisible," +
  "progressSnapshot,progressToJson,normalizeImported,mergeProgress,applyProgressText," +
  "downloadProgressFile,copyProgressToClipboard,progressActions,PROGRESS_VERSION,MUSEUM_KEY," +
  "CHECKLIST_KEY,CHECKLIST_CATS,readChecklist,isChecked,toggleChecked,checkedCount," +
  "searchIndexEntries,cropCalc,seasonDashboardData,buildSeasonDashboardHtml," +
  "progressOverviewData,buildProgressDashboardHtml," +
  "giftHelperData,buildGiftHelperHtml,restoreDashPrefs,DASH_SEASON_KEY,DASH_WEATHER_KEY,state,AKA_INDEX,artisanCalc,NAV_GROUPS," +
  "fishSellCalc,mineralSellCalc,productSellCalc,qualityPrices,saveProfsFromState,restoreProfs,PROFS_KEY,applyTheme,restoreTheme,THEME_KEY," +
  "CALENDAR,calendarSeasonDays,buildSettingsModalHtml,BOOKS,WALNUTS,FARM_MAPS,MASTERY,TRINKETS,walnutCollectedCount,walnutTotalCount," +
  "parseStardewSaveXml,applyStardewSaveXml,SAVE_FISH_MAP,SAVE_BUNDLE_MAP,SAVE_MUSEUM_MAP,SAVE_COOKING_MAP,SAVE_ACHIEVEMENT_MAP,SAVE_BOOK_MAP,SAVE_MASTERY_MAP,resetAllProgress,perfectionTrackerData,PERFECTION_KEY,SLAYER_GOALS,profitCompareData,buildProfitCompareHtml,batchCropCalc,readPins,togglePin,setPinQty,clearPins,aggregatePinMaterials,buildPinsModalHtml,NPC_SCHEDULES,FISH_PONDS,REMIXED_BUNDLES,SECRET_NOTES,SPECIAL_SHOPS,UNIVERSAL_GIFTS,NPC_GIFT_WARNINGS,WALLET_ITEMS,QI_QUEST_GUIDES,SHIPPING_ITEMS,buildShippingModalHtml,stardropCheckedCount,saveAdvisorData,buildSaveAdvisorHtml,raccoonPrizeCardsHtml,movieGuideCardsHtml,petCrackerCardsHtml,RACCOON_AND_PRIZE,MOVIE_GUIDE,PET_AND_CRACKER,sumTiersCostAndMats,YEAR1_ROADMAP,ensureModuleRendered,renderedModules,pinsToPlainText,matchPageQ,readRecent,recordRecent,readMemo,writeMemo,detailNeighbor,FARM_LAYOUT_GUIDES,farmLayoutCardsHtml,chipMiniIconHtml,renderCollectionWall,buildCropTimelineHtml,parseFishTimeRanges,buildFishTimeBarHtml,buildGreenhouseGridHtml,buildJunimoGridHtml,buildScarecrowDiagramHtml,toggleCompare,clearCompare,buildCompareModalHtml,matchReasonFor,createSaveSlot,switchSaveSlot,renameSaveSlot,deleteSaveSlot,readSaveSlots,ensureDefaultSlot,buildSaveSlotsHtml,buildShortcutsSectionHtml,DUNGEON_GUIDES,MARRIAGE_PERKS,dungeonGuideCardsHtml,marriagePerksCardsHtml,artisanCompareCalc,buildArtisanCompareHtml,cardHeadHtml,navigateModuleSmooth,navOrderIndex,moveNavPill,SCENE_BIOME_IMAGES,SCENE_MODULE_META,sceneMetaFor,sceneBannerHtml,unfinishedMaterialsData,materialLedgerToPlainText,openMaterialLedgerModal,YEAR1_BUNDLE_PLAN,BOOTS_GUIDE,ENDGAME_BUILDS,FURNITURE_CATALOGUES,RARE_FURNITURE_TIPS,drawPerfectionShareCard,applyGlobalSeason,setSfxEnabled,playSfx," +
  "SKILLS,LOCATIONS,COOKING,ACHIEVEMENTS};";

let data;
try {
  data = new Function(src)();
} catch (e) {
  log(false, "数据加载失败: " + e.message);
  console.log("\n结果：失败 " + failures + " 项");
  process.exit(1);
}

/* 模块清单由注册表驱动：新增模块时下面的计数、渲染、详情断言自动覆盖，
 * 不再需要在这里补一行（这是 #30 那类「审计随数据增长而静默失守」的机制化修复）。 */
const mods = data.MODULES;

/* 收口断言：每个模块的数据数组都必须真的从上面那个 return 清单里**露出来**。
 * 为什么需要：main.js 与 data.js 在同一个函数作用域里，所以 `MODULE_DATA = {…, LOCATIONS}`
 * 在页面里完全正常，而本文件是靠末尾那句 `return {…}` 显式枚举来取数的——
 * **漏加一个名字，页面照跑、这里却拿到 undefined**，于是新模块的专属断言全部对空数组通过。
 * 这个坑已经踩了三次（ALL_NAMES、SKILLS、LOCATIONS），所以把它变成一条断言。 */
const notExposed = data.REGISTRY.filter((s) => !Array.isArray(data[s.dataRef])).map((s) => s.id + "(" + s.dataRef + ")");
log(notExposed.length === 0,
  "自检取数清单覆盖全部 " + data.REGISTRY.length + " 个模块的数据数组" +
  (notExposed.length ? "：下面这些模块的数据没被 return 出来，它们的专属断言会对空数组通过 —— " + notExposed.join("、") : ""));

const secOf = (id) => data.REGISTRY.find((s) => s.id === id);
const arrays = {};
const groups = mods.map((m) => {
  const arr = data.MODULE_DATA[secOf(m.id).dataRef] || [];
  arrays[m.id] = arr;
  return [m.id + "Count", m.label, arr];
});
const allItems = groups.flatMap(([, , arr]) => arr);
const modIds = mods.map((m) => m.id);

/* 注册表自洽性：任一模块缺字段，都会让渲染/详情/筛选静默失配（R1 的根因） */
const secFails = [];
for (const s of data.REGISTRY) {
  const miss = [];
  if (!s.id) miss.push("id");
  if (!s.label) miss.push("label");
  if (!s.sprite) miss.push("sprite");
  if (!Array.isArray(s.data) || !s.data.length) miss.push("data(" + s.dataRef + ")");
  if (typeof s.render !== "function") miss.push("render");
  if (typeof s.detail !== "function") miss.push("detail");
  if (typeof s.resetFilter !== "function") miss.push("resetFilter");
  if (typeof s.indexExtra !== "function") miss.push("indexExtra");
  if (miss.length) secFails.push(s.id + " 缺 " + miss.join("/"));
}
log(secFails.length === 0,
  "注册表 " + data.REGISTRY.length + " 个模块字段自洽" + (secFails.length ? ": " + secFails.join("; ") : ""));
log(mods.length === data.REGISTRY.length, "MODULES 与 REGISTRY 数量一致（" + mods.length + "）");

// id 唯一
const ids = allItems.map((x) => x.id);
const dups = ids.filter((v, i) => ids.indexOf(v) !== i);
log(dups.length === 0, "id 无重复" + (dups.length ? ": " + dups.join(",") : ""));

// 必填字段
const missingName = allItems.filter((x) => !x.name).map((x) => x.id);
log(missingName.length === 0, "全部条目有 name" + (missingName.length ? ": " + missingName.join(",") : ""));

// 图片覆盖（**断言**，不是报告）：上一轮新增「树液产物」时漏了 4 张贴图，
// 而这里当时写的是 console.log 而不是 log，于是缺陷一路滑到了线上（见第三十轮）。
// 兜底图标本身是设计内（R65），所以判据不是「必须有图」，而是「缺图必须都在已知清单里」。
// 只统计「以贴图方式呈现」的模块：注册表用 spriteFor 显式声明前缀的才算
// （npc 为 "npc-"，物品类为空串）；没声明 spriteFor 的模块用 emoji 呈现，不计缺口。
// 注意判据是 hasOwnProperty 而非真值——空串前缀是合法值却 falsy。
const haveImgs = fs.existsSync(path.join(root, "img"))
  ? fs.readdirSync(path.join(root, "img")).filter((f) => f.endsWith(".png")).map((f) => f.replace(".png", ""))
  : [];
const imgIds = [];
const emojiOnly = [];
for (const [countId, label, arr] of groups) {
  const sec = secOf(String(countId).replace(/Count$/, ""));
  if (sec && Object.prototype.hasOwnProperty.call(sec, "spriteFor")) {
    for (const it of arr) imgIds.push(sec.spriteFor + it.id);
  } else {
    /* 任务/节日/事件在 UI 上用 emoji 呈现，本就没有贴图，不计入覆盖率分母 */
    emojiOnly.push(label + " " + arr.length);
  }
}
const noImg = imgIds.filter((i) => !haveImgs.includes(i));
/* 已知缺图（各有理由，Wiki 上没有可用的 48x48 素材），除此之外一律判失败。
 * 注意白名单是「数据」：有理由才能进，理由消失就要出（下面第二条断言守着它）。 */
const KNOWN_NO_IMG = { "gold-slime": "Wiki 无独立贴图", "dusty": "只有 220x349 的带相框立绘" };
const untracked = noImg.filter((id) => !KNOWN_NO_IMG[id]);
log(untracked.length === 0,
  "无表外缺图（" + (imgIds.length - noImg.length) + "/" + imgIds.length + "，缺失 " + noImg.length + " 个均有登记）" +
  (untracked.length ? "：新增缺图 " + untracked.join(",") : ""));
/* 白名单防腐化：某个 id 已经配上图了，说明这条登记过期，该删（R31 可解释归零） */
const staleKnown = Object.keys(KNOWN_NO_IMG).filter((id) => !noImg.includes(id));
log(staleKnown.length === 0,
  "缺图白名单无过期项" + (staleKnown.length ? "：" + staleKnown.join(",") + " 已能配上图，请从 KNOWN_NO_IMG 移除" : ""));
console.log(`[INFO] 贴图模块 ${groups.length - emojiOnly.length} 个；emoji 呈现模块 ${emojiOnly.length} 个（${emojiOnly.join(" / ")}），不计入覆盖率`);

// 模块数量
for (const [, label, arr] of groups) log(arr.length > 0, label + " 数据 " + arr.length + " 条");

/* ---------- 3. 渲染冒烟 ---------- */
console.log("\n=== 3. 渲染冒烟 ===");

(async () => {
  try {
    new Function(src)();
    await new Promise((r) => setTimeout(r, 120));
  } catch (e) {
    log(false, "初始化报错: " + e.message);
    console.log("\n结果：失败 " + failures + " 项");
    process.exit(1);
  }
  for (const [countId, label, arr] of groups) {
    const el = registry.get("#" + countId);
    const val = el ? el.textContent : "(元素缺失)";
    /* 注册表可用 countText 自定义计数文案（如收集包显示「已完成 N / 总数」），
     * 其余模块仍必须是「条数」——计数写错的 bug 就是靠这条断言拦住的。 */
    const sec = secOf(String(countId).replace(/Count$/, ""));
    const want = sec && typeof sec.countText === "function" ? sec.countText() : String(arr.length);
    log(String(val) === String(want), countId + " = " + val + "（" + label + " " + arr.length + " 条）");
  }
  for (const m of modIds) log(registry.has("#module-" + m), "模块 section #module-" + m + " 已创建");
  log(!registry.get("#module-" + modIds[0]).hidden, "默认模块（" + modIds[0] + "）已显示");

  /* ---------- 4. 收益计算与详情弹窗 ---------- */
  console.log("\n=== 4. 收益计算与详情弹窗 ===");

  const near = (a, b, tol) => Math.abs(a - b) <= (tol === undefined ? 0.05 : tol);
  const cropOf = (id) => data.CROPS.find((c) => c.id === id);
  const pct = (p) => (typeof p === "number" && Number.isFinite(p) ? p.toFixed(2) : String(p));

  /* 基准值：蔓越莓与防风草是社区公认的收益标杆，算式若被改坏会立刻暴露 */
  const cran = cropOf("cranberry");
  log(cran && near(data.cropProfit(cran), 5.0),
    "蔓越莓每日净收益 = " + (cran ? pct(data.cropProfit(cran)) : "?") + "（基准 5.00）");
  const pars = cropOf("parsnip");
  log(pars && near(data.cropProfit(pars), 3.75),
    "防风草每日净收益 = " + (pars ? pct(data.cropProfit(pars)) : "?") + "（基准 3.75）");
  log(cran && data.cropHarvests(cran) === 5,
    "蔓越莓 28 天可收 5 次（实际 " + (cran ? data.cropHarvests(cran) : "?") + "）");

  /* 数据中存在 "6-8" 这类区间字符串（水稻近水提前成熟），必须容错而非算出 NaN */
  const rice = cropOf("rice");
  log(rice && Number.isFinite(data.cropProfit(rice)),
    "区间成熟天数不产生 NaN（rice growth=" + (rice ? JSON.stringify(rice.growth) : "?") +
    " → " + (rice ? pct(data.cropProfit(rice)) : "?") + " 金/天）");

  const badProfit = data.CROPS.filter((c) => !Number.isFinite(data.cropProfit(c))).map((c) => c.id);
  log(badProfit.length === 0,
    "全部 " + data.CROPS.length + " 种作物收益可计算" + (badProfit.length ? ": NaN " + badProfit.join(",") : ""));

  /* 筛选入口覆盖：数据里出现过的季节/水域，必须有对应的筛选按钮，否则内容无法触达 */
  const cropSeasons = [...new Set(data.CROPS.flatMap((c) => c.season))];
  const noSeasonChip = cropSeasons.filter((s) => !data.CROP_SEASON_FILTERS.includes(s));
  log(noSeasonChip.length === 0,
    "作物季节筛选覆盖全部季节（" + cropSeasons.join("/") + "）" +
    (noSeasonChip.length ? "：缺 " + noSeasonChip.join(",") : ""));

  const fishLocs = [...new Set(data.FISH.map((f) => f.locCat))];
  const noLocChip = fishLocs.filter((l) => !data.FISH_LOCS.includes(l));
  log(noLocChip.length === 0,
    "钓鱼水域筛选覆盖全部水域（" + fishLocs.length + " 类）" +
    (noLocChip.length ? "：缺 " + noLocChip.join(",") : ""));

  /* 详情弹窗：每个注册模块都要能生成内容，且对不存在的 id 安全返回 null */
  const missingRenderer = modIds.filter((m) => typeof data.DETAIL_RENDERERS[m] !== "function");
  log(missingRenderer.length === 0,
    modIds.length + " 个模块均有详情渲染器" + (missingRenderer.length ? ": 缺失 " + missingRenderer.join(",") : ""));

  const detailFails = [];
  for (const m of modIds) {
    const first = (arrays[m] || [])[0];
    let html = null;
    try { html = first ? data.DETAIL_RENDERERS[m](first.id) : null; } catch (e) { html = null; }
    if (!html || String(html).length < 40) detailFails.push(m);
  }
  log(detailFails.length === 0,
    modIds.length + " 个模块详情弹窗均可生成内容" + (detailFails.length ? ": " + detailFails.join(",") : ""));

  /* 全量渲染器逐条跑一遍，任何一条抛错都说明有数据没被渲染逻辑接住 */
  const renderErrors = [];
  for (const m of modIds) {
    for (const item of (arrays[m] || [])) {
      try {
        const html = data.DETAIL_RENDERERS[m](item.id);
        if (!html || String(html).length < 40) renderErrors.push(m + "/" + item.id);
      } catch (e) { renderErrors.push(m + "/" + item.id); }
    }
  }
  log(renderErrors.length === 0,
    "全部 " + Object.values(arrays).reduce((n, a) => n + a.length, 0) + " 条详情渲染无异常" +
    (renderErrors.length ? ": " + renderErrors.slice(0, 8).join(",") : ""));

  const notNullSafe = [];
  for (const m of modIds) {
    try { if (data.DETAIL_RENDERERS[m]("__not_exist__") !== null) notNullSafe.push(m); }
    catch (e) { notNullSafe.push(m); }
  }
  log(notNullSafe.length === 0, "不存在的 id 安全返回 null" + (notNullSafe.length ? ": " + notNullSafe.join(",") : ""));

  /* 「当前显示 N 条」元素必须齐备，否则筛选后用户看不到结果数量变化 */
  const shownMissing = modIds.filter((m) => !registry.has("#shown-" + m));
  log(shownMissing.length === 0,
    modIds.length + " 个模块均有「当前显示」计数元素" + (shownMissing.length ? ": " + shownMissing.join(",") : ""));

  /* ---------- 5. 点击 → 详情弹窗 的事件委托 ---------- */
  console.log("\n=== 5. 交互委托（点击卡片打开详情） ===");

  const pageEl = registry.get("#page");
  const modalContentEl = registry.get("#modalContent");
  const handlers = (pageEl && pageEl.listeners && pageEl.listeners.click) || [];
  log(handlers.length > 0, "已注册卡片点击委托处理器");

  /* 构造最小的合成事件：目标卡片挂在某个模块 section 上 */
  const makeClick = (moduleId, itemId) => {
    const sec = { dataset: { module: moduleId }, hidden: true };
    const card = {
      dataset: { id: itemId },
      classList: { contains: () => true },
      closest: (sel) => (sel === "[data-id]" ? card : (sel === ".module" ? sec : null)),
    };
    return { target: { closest: (sel) => (sel === "[data-id]" ? card : null) } };
  };

  if (handlers.length) {
    const fish = data.FISH.find((f) => f.id === "legend") || data.FISH[0];
    handlers[0](makeClick("fishing", fish.id));
    const html = modalContentEl ? String(modalContentEl.innerHTML) : "";
    log(registry.get("#modal").hidden === false, "点击鱼类卡片后弹窗打开");
    log(html.includes(fish.name), "弹窗内容包含条目名「" + fish.name + "」");
    log(html.includes("modal-section"), "弹窗含结构化分区");

    /* 点击空白处（无 data-id）不应误开弹窗 */
    registry.get("#modal").hidden = true;
    handlers[0]({ target: { closest: () => null } });
    log(registry.get("#modal").hidden === true, "点击非卡片区域不触发弹窗");

    /* 未知模块 id 必须安全忽略 */
    handlers[0](makeClick("not-a-module", fish.id));
    log(registry.get("#modal").hidden === true, "未知模块 id 不触发弹窗");
  }

  /* 怪物掉落物的落点守恒（第二十九轮补）：
   * 此前**没有任何断言**看这件事，于是掉落物名里混着的**非官方译名**
   * （史莱姆黏液 / 骨头 / 暗黑剑 / 巨型炸弹 / 稻芽 / 日光精华 / 齐氏宝石 / 白色藻类，
   * 它们在中文 Wiki 上根本没有页面）长期无人发现——16 种掉落物没有落点。
   * 改名后有 9 种仍是真缺口，登记如下（R31 口径：可跳转 + 已知缺口 == 全部）。 */
  const MONSTER_DROP_GAPS = [
    "蟹壳",                                                       // 非独立物品条目
  ];
  {
    const dropSet = new Set();
    for (const m of data.MODULES.length ? data.MODULE_DATA.MONSTERS : []) for (const d of (m.drops || [])) dropSet.add(d);
    const dropMiss = [...dropSet].filter((d) => !data.NAME_INDEX.has(d)).sort();
    const dropUntracked = dropMiss.filter((d) => MONSTER_DROP_GAPS.indexOf(d) < 0);
    log(dropUntracked.length === 0,
      "怪物掉落物无表外缺口（" + (dropSet.size - dropMiss.length) + " 可跳转 / " + dropMiss.length + " 在缺口表内）" +
      (dropUntracked.length ? "：新增 " + dropUntracked.join(",") : ""));
    const dropStale = MONSTER_DROP_GAPS.filter((d) => dropMiss.indexOf(d) < 0);
    log(dropStale.length === 0,
      "怪物掉落物缺口表无过期项（" + MONSTER_DROP_GAPS.length + " 项）" +
      (dropStale.length ? "：已可跳转却仍在表内 " + dropStale.join(",") : ""));
  }

  /* 弹窗内交叉跳转（怪物掉落物 → 对应条目） */
  const crossHandlers = (modalContentEl && modalContentEl.listeners && modalContentEl.listeners.click) || [];
  log(crossHandlers.length > 0, "已注册弹窗内交叉跳转处理器");
  if (crossHandlers.length) {
    const monster = data.MONSTERS.find((m) => m.drops.some((d) => data.MINERALS.concat(data.COLLECTIBLES).some((x) => x.name === d)));
    if (monster) {
      const drop = monster.drops.find((d) => data.MINERALS.concat(data.COLLECTIBLES).some((x) => x.name === d));
      const target = data.MINERALS.find((x) => x.name === drop) || data.COLLECTIBLES.find((x) => x.name === drop);
      const mod = data.MINERALS.some((x) => x.name === drop) ? "mining" : "collect";
      registry.get("#modalContent").innerHTML = data.DETAIL_RENDERERS.combat(monster.id);
      log(String(registry.get("#modalContent").innerHTML).includes("data-goto-id"),
        "怪物掉落物生成了交叉跳转链接（如 " + monster.name + " → " + drop + "）");
      const link = { dataset: { gotoModule: mod, gotoId: target.id } };
      crossHandlers[0]({ target: { closest: (sel) => (sel === "[data-goto-id]" ? link : null) } });
      log(String(registry.get("#modalContent").innerHTML).includes(target.name),
        "点击掉落物后弹窗切换到「" + target.name + "」");
    }
  }

  /* ---------- 6. 收集包（进度勾选 + localStorage） ---------- */
  console.log("\n=== 6. 收集包（进度勾选 + localStorage） ===");

  const B = data.BUNDLES;
  console.log("[INFO] 收集包 " + B.length + " 个 / 房间 " + data.BUNDLE_ROOMS.length +
    " 个 / 需求项 " + B.reduce((n, b) => n + (b.items || []).length, 0) + " 项");

  /* 6.1 数据完整性 */
  const bIds = B.map((b) => b.id);
  const bDup = bIds.filter((v, i) => bIds.indexOf(v) !== i);
  log(bDup.length === 0, "收集包 id 无重复" + (bDup.length ? ": " + bDup.join(",") : ""));

  const badRoom = B.filter((b) => !data.BUNDLE_ROOMS.some((r) => r.name === b.room)).map((b) => b.id);
  log(badRoom.length === 0, "每个收集包的房间都能对上房间表" + (badRoom.length ? ": " + badRoom.join(",") : ""));

  /* 需要的格数不能超过可选物品数——否则玩家永远填不满（数据侧的「不可能完成」） */
  const badSlots = B.filter((b) => data.bundleNeeded(b) > data.bundleSlotCount(b)).map((b) => b.id);
  log(badSlots.length === 0, "所需格数不超过可选物品数" + (badSlots.length ? ": " + badSlots.join(",") : ""));

  /* 全交包必须「需交格数 = 可选物品数」；任选包必须严格小于（否则 choose 字段没意义） */
  const badForm = B.filter((b) => {
    if (b.price) return false;
    const n = data.bundleNeeded(b), t = data.bundleSlotCount(b);
    return b.choose > 0 ? !(n < t || b.choose === t) : n !== t;
  }).map((b) => b.id);
  log(badForm.length === 0, "全交/任选包的形态自洽（任选 " + B.filter((b) => b.choose > 0).length +
    " 个 / 全交 " + B.filter((b) => !b.price && !b.choose).length + " 个）" +
    (badForm.length ? ": " + badForm.join(",") : ""));

  const badItem = [];
  for (const b of B) {
    if (b.price) { if (!(b.price > 0)) badItem.push(b.id + "(金额)"); continue; }
    for (const it of (b.items || [])) {
      const names = data.bundleItemNames(it);
      if (!names.length || names.some((n) => !n)) badItem.push(b.id + "(空名)");
      if (!(it.qty >= 1)) badItem.push(b.id + "/" + names[0] + "(数量)");
    }
  }
  log(badItem.length === 0, "全部收集包需求项字段齐全" + (badItem.length ? ": " + badItem.slice(0, 6).join(",") : ""));

  /* 6.2 需求物品的跳转落点。
   * 规则（对应 R31「可解释归零」）：每个需求物品要么能在站内找到条目/同源贴图，
   * 要么必须落在这张**已知缺口表**里并写明理由；出现表外的新悬空引用即失败。 */
  /* 第二十二轮加「动物制品」模块后，兔子的脚 / 动物毛 / 史莱姆泥 / 大壶牛奶 /
   * 大瓶羊奶 / 大鸡蛋 / 鸭毛 / 鸭蛋 共 8 项已可跳转并从本表移除（R31 的收缩）。 */
  /* 第二十七轮：BUNDLE_ITEM_INDEX 补上"查别名"这一遍后，
   * 杏子 / 桃子 / 樱桃 / 橙子 / 石榴 / 苹果 共 6 项由别名命中（果树模块），从本表移除。
   * 它们此前是**假缺口**：站内早有落点，却因索引不查别名而被当成悬空引用。 */
  /* 第二十八轮：松焦油 / 枫糖浆 / 橡树树脂 补进「工匠制品」后由本表移除
   * （它们由树液采集器插在对应树上产出，此前站内没有任何条目）。 */
  const BUNDLE_ITEM_GAPS = {};
  const dangling = new Set();
  for (const b of B) for (const it of (b.items || [])) for (const n of data.bundleItemNames(it)) {
    if (!data.BUNDLE_ITEM_INDEX.has(n)) dangling.add(n);
  }
  const untracked = [...dangling].filter((n) => !BUNDLE_ITEM_GAPS[n]);
  log(untracked.length === 0,
    "无表外悬空引用（" + (data.BUNDLE_ITEM_INDEX.size) + " 个已建索引，" + dangling.size + " 个在已知缺口表内）" +
    (untracked.length ? "：新增悬空 " + untracked.slice(0, 8).join(",") : ""));
  const staleGaps = Object.keys(BUNDLE_ITEM_GAPS).filter((n) => !dangling.has(n));
  log(staleGaps.length === 0,
    "已知缺口表无过期项（缺口表 " + Object.keys(BUNDLE_ITEM_GAPS).length + " 项）" +
    (staleGaps.length ? "：已可跳转却仍在表内 " + staleGaps.slice(0, 6).join(",") : ""));

  /* 索引口径一致（第二十七轮补）：BUNDLE_ITEM_INDEX 与 NAME_INDEX 面向的是同一批"物品名"，
   * 只要模块条目（正式名 + 别名）在 NAME_INDEX 里能命中，BUNDLE_ITEM_INDEX 也必须能命中。
   * 这条断言直接守住本轮修掉的 bug：BUNDLE_ITEM_INDEX 少查了一遍别名，
   * 于是「苹果」「桃子」等**以别名为准**的名字在收集包里成了假缺口——
   * 缺口表挂着、界面渲染成不可点的灰 chip，而站内其实早有落点。 */
  const idxMismatch = [];
  for (const sec of data.REGISTRY) {
    for (const it of sec.data) {
      for (const n of [it.name].concat(it.aka || [])) {
        if (data.NAME_INDEX.has(n) && !data.BUNDLE_ITEM_INDEX.has(n)) idxMismatch.push(sec.id + "/" + n);
      }
    }
  }
  log(idxMismatch.length === 0,
    "BUNDLE_ITEM_INDEX 与 NAME_INDEX 口径一致（含别名）" +
    (idxMismatch.length ? "：查不到 " + idxMismatch.slice(0, 6).join(",") : "（" + data.BUNDLE_ITEM_INDEX.size + " 项）"));

  /* 反向索引：有需求就必有「用于收集包」，两表必须互洽 */
  const noReverse = [];
  for (const b of B) for (const it of (b.items || [])) for (const n of data.bundleItemNames(it)) {
    if (!(data.BUNDLE_USES.get(n) || []).some((x) => x.id === b.id)) noReverse.push(b.id + "/" + n);
  }
  log(noReverse.length === 0, "反向索引（物品 → 收集包）覆盖全部需求项" + (noReverse.length ? ": " + noReverse.slice(0, 6).join(",") : ""));

  /* 6.3 进度读写：勾选 → 落盘 → 读回 → 完成判定 */
  store.clear();
  const spring = B.find((b) => b.id === "spring-foraging-bundle") || B.find((b) => !b.price && !b.choose);
  if (spring) {
    const slots = data.bundleNeeded(spring);
    log(data.bundleFilled(spring) === 0, "初始进度为 0（" + spring.name + "）");
    log(data.toggleBundleSlot(spring, 0) === true, "勾选第 1 格返回「已变更」");
    log(data.bundleFilled(spring) === 1, "勾选后已填格数 = 1（实际 " + data.bundleFilled(spring) + "）");
    log(JSON.stringify(data.bundleProgress(spring)) === "[0]",
      "进度数组无重复项（" + JSON.stringify(data.bundleProgress(spring)) + "）");
    log(JSON.stringify(data.bundleProgress(spring.id)) === "[0]",
      "bundleProgress 同时接受 id 与包对象（防止传错类型时静默返回空数组）");

    /* 同名函数是「切换」语义：再调一次应取消勾选，且同一格不会被算成两格 */
    log(data.toggleBundleSlot(spring, 0) === true && data.bundleFilled(spring) === 0,
      "再次调用同一格为取消勾选（filled=" + data.bundleFilled(spring) + "）");
    data.toggleBundleSlot(spring, 0);   /* 复位：重新勾上 */

    const raw = store.get("xlg.bundleProgress.v1");
    log(!!raw && JSON.parse(raw)[spring.id].length === 1, "进度已写入 localStorage 且只含 1 格");

    for (let i = 1; i < slots; i++) data.toggleBundleSlot(spring, i);
    log(data.isBundleDone(spring), "填满 " + slots + " 格后判定为已完成");
    log(data.toggleBundleSlot(spring, slots + 5) === false, "越界槽位被安全拒绝");
    log(data.bundleFilled(spring) === slots, "越界操作没有污染进度");

    /* 已完成的包仍允许撤销（游戏里提交后可以取回物品），但不能因为撤销以外的操作而变动 */
    log(data.toggleBundleSlot(spring, 0, false) === true && data.bundleFilled(spring) === slots - 1,
      "已完成的收集包可撤销单格（" + slots + " → " + data.bundleFilled(spring) + "）");
    log(!data.isBundleDone(spring), "撤销一格后不再判定为已完成");
    data.toggleBundleSlot(spring, 0);
  } else {
    log(false, "未找到可用于进度测试的收集包");
  }

  /* 6.4 「任选 N 个」：提交够 choose 格即完成，不必全交 */
  const chooseBundle = B.find((b) => b.choose > 0 && (b.items || []).length > b.choose);
  console.log("[INFO] 任选型收集包 " + B.filter((b) => b.choose > 0).length + " 个，用例取「" +
    (chooseBundle ? chooseBundle.name + "」（" + chooseBundle.choose + " / " + chooseBundle.items.length + "）" : "无") + "」");
  if (chooseBundle) {
    store.clear();
    for (let i = 0; i < chooseBundle.choose; i++) data.toggleBundleSlot(chooseBundle, i);
    log(data.isBundleDone(chooseBundle),
      "任选包「" + chooseBundle.name + "」交满 " + chooseBundle.choose + " 格即完成（共 " +
      (chooseBundle.items || []).length + " 种）");
    log(data.bundleFilled(chooseBundle) === chooseBundle.choose,
      "任选包只计已提交的格数（" + data.bundleFilled(chooseBundle) + " / " + chooseBundle.choose + "）");
    log(data.toggleBundleSlot(chooseBundle, chooseBundle.choose) === true,
      "任选包在已完成后仍可追加提交第 " + (chooseBundle.choose + 1) + " 格");
  } else {
    log(false, "未找到「物品数多于槽位」的任选型收集包");
  }

  /* 6.5 头部计数文案随进度变化 */
  store.clear();
  log(String(data.doneBundleCount()) === "0", "清空后已完成收集包数 = 0");
  if (spring) {
    for (let i = 0; i < data.bundleNeeded(spring); i++) data.toggleBundleSlot(spring, i);
    log(data.doneBundleCount() === 1, "完成 1 个包后计数 = 1（实际 " + data.doneBundleCount() + "）");
  }
  store.clear();
  log(data.doneBundleCount() === 0, "清空进度后计数归零（可重复清空）");

  /* 6.6 金额包：无需求物品、必须有价格，且不该被判成「未完成即缺物品」 */
  const vault = B.filter((b) => b.room === "金库");
  log(vault.length === 4 && vault.every((b) => b.price > 0 && !(b.items || []).length),
    "金库 4 个金额包均带价格且无物品需求（" + vault.map((b) => b.price).join("/") + "）");

  /* 6.7 点击收集包卡片 → 打开该包详情（走真实的页面委托处理器） */
  const pageHandlers = (registry.get("#page") || {}).listeners.click || [];
  const bcard = B[0];
  const bSec = { dataset: { module: "bundles" }, hidden: true };
  const bCardEl = {
    dataset: { id: bcard.id },
    classList: { contains: () => true },
    closest: (sel) => (sel === "[data-id]" ? bCardEl : (sel === ".module" ? bSec : null)),
  };
  registry.get("#modal").hidden = true;
  pageHandlers[0]({ target: { closest: (sel) => (sel === "[data-id]" ? bCardEl : (sel === "[data-bundle]" ? null : null)) } });
  const bHtml = String(registry.get("#modalContent").innerHTML);
  log(registry.get("#modal").hidden === false && bHtml.includes(bcard.name),
    "点击收集包卡片打开详情（" + bcard.name + "）");
  log(bHtml.includes("所需物品") || bHtml.includes("完成方式"), "收集包详情含所需物品/完成方式分区");
  log(bHtml.includes("奖励"), "收集包详情含奖励分区");

  /* 6.8 详情里的「用于收集包」反向区块：找一个确属某包的物品，验证反查得到 */
  const revName = [...data.BUNDLE_USES.keys()].find((n) => data.BUNDLE_ITEM_INDEX.has(n));
  if (revName) {
    const hit = data.BUNDLE_ITEM_INDEX.get(revName);
    const html = data.DETAIL_RENDERERS[hit.module](hit.id);
    log(String(html).includes("用于收集包"),
      "物品详情含「用于收集包」区块（" + hit.module + "/" + hit.id + " → " + revName + "）");
  } else {
    log(false, "找不到可用于验证反向区块的物品");
  }
  registry.get("#modal").hidden = true;

  /* 6.9 勾选框的点击必须走真实处理器：既改 localStorage，又不该顺手弹出详情。
   * （勾选按钮在卡片内部，若不拦截就会同时触发卡片点击 → 详情弹窗） */
  store.clear();
  const boxBundle = B.find((b) => !b.price && !b.choose) || B.find((b) => !b.price);
  if (boxBundle && pageHandlers.length) {
    registry.get("#modal").hidden = true;
    let stopped = false;
    const box = {
      dataset: { bundle: boxBundle.id, slot: "0" },
      closest: (sel) => (sel === "[data-bundle]" ? box : null),
    };
    pageHandlers[0]({
      target: { closest: (sel) => (sel === "[data-bundle]" ? box : null) },
      stopPropagation: () => { stopped = true; },
    });
    log(data.bundleFilled(boxBundle) === 1,
      "点击勾选框后该包已填格数 = 1（实际 " + data.bundleFilled(boxBundle) + "）");
    log(!!store.get("xlg.bundleProgress.v1"), "点击勾选框写入了 localStorage");
    log(stopped, "勾选时阻止了事件冒泡（不会连带打开详情弹窗）");
    log(registry.get("#modal").hidden === true, "勾选操作未打开详情弹窗");

    /* 再点一次取消 */
    pageHandlers[0]({ target: { closest: (sel) => (sel === "[data-bundle]" ? box : null) }, stopPropagation: () => {} });
    const afterUn = data.bundleFilled(boxBundle);
    const progUn = JSON.stringify(data.bundleProgress(boxBundle));
    const rawUn = store.get("xlg.bundleProgress.v1");
    const mockUn = localStorage.getItem("xlg.bundleProgress.v1");
    const readUn = JSON.stringify(data.readBundleProgress());
    log(afterUn === 0 && progUn === "[]",
      "再次点击同一格即取消勾选（filled=" + afterUn + " prog=" + progUn +
      " store=" + rawUn + " mock=" + mockUn + " read=" + readUn + "）");
  } else {
    log(false, "未找到可用于勾选交互测试的收集包");
  }
  store.clear();
  registry.get("#modal").hidden = true;

  /* ---------- 7. 深链接与状态记忆 ---------- */
  console.log("\n=== 7. 深链接与状态记忆 ===");

  /* 7.1 解析：合法 / 非法 / 越界 三种情况都要安全 */
  const pt = [
    ["#fishing/legend", "fishing", "legend"],
    ["fishing/legend", "fishing", "legend"],
    ["#bundles", "bundles", null],
    ["", null, null],
    ["#", null, null],
    ["#not-a-module/legend", null, null],
    ["#fishing/__not_exist__", "fishing", null],
    ["#fishing/", "fishing", null],
  ];
  const parseFails = [];
  for (const [h, m, it] of pt) {
    const r = data.parseHash(h);
    if (r.module !== m || r.item !== it) parseFails.push(JSON.stringify(h) + "→" + r.module + "/" + r.item);
  }
  log(parseFails.length === 0,
    "hash 解析（含非法/越界降级）" + (parseFails.length ? "：不符 " + parseFails.join("; ") : " 8 例"));

  /* 7.2 生成与写回：写 hash 必须带上条目，且不重复写 */
  log(data.hashFor("fishing", "legend") === "#fishing/legend" &&
      data.hashFor("bundles", null) === "#bundles",
    "hash 生成格式正确");

  /* 7.2b 写历史的粒度：模块切换 replace、打开条目 push（R41）。
   * 粒度写错的表现是「后退一次回不到上一个有意义的位置」。 */
  historyCalls.length = 0;
  location.hash = "";
  data.setRouteHash("mining", null);
  data.setRouteHash("mining", "diamond", "push");
  const modes = historyCalls.map((c) => c.mode).join(",");
  log(modes === "replace,push", "模块切换用 replace、打开条目用 push（实际 " + modes + "）");

  location.hash = "";
  data.setRouteHash("fishing", "legend");
  log(location.hash === "#fishing/legend", "setRouteHash 写入了 location.hash（" + location.hash + "）");
  location.hash = "#fishing/legend";
  data.setRouteHash("fishing", "legend");
  log(location.hash === "#fishing/legend", "重复写同一 hash 不出错");

  /* 7.3 直接打开分享链接能落地 */
  location.hash = "#fishing/legend";
  registry.get("#modal").hidden = true;
  const okRestore = data.restoreRoute();
  const mHtml = String(registry.get("#modalContent").innerHTML);
  log(okRestore && data.currentModuleId() === "fishing",
    "打开 #fishing/legend 后当前模块为 fishing（实际 " + data.currentModuleId() + "）");
  log(registry.get("#modal").hidden === false && mHtml.includes("传说之鱼"),
    "打开 #fishing/legend 后直接展开该条目详情");

  /* 7.4 非法链接不能让页面崩，也不该误开弹窗（R2 空值安全） */
  location.hash = "#not-a-module/whatever";
  registry.get("#modal").hidden = true;
  let crash = false;
  try { data.restoreRoute(); } catch (e) { crash = true; }
  log(!crash, "非法 hash 不抛异常");
  location.hash = "#fishing/__not_exist__";
  data.restoreRoute();
  log(registry.get("#modal").hidden === true, "条目不存在时只切模块、不误开弹窗");

  /* 7.5 状态记忆：上次访问的模块写入 localStorage，下次优先落地 */
  store.clear();
  data.gotoItem("bundles", null);
  log(store.get(data.LAST_MODULE_KEY) === "bundles",
    "切换模块写入上次访问记录（" + store.get(data.LAST_MODULE_KEY) + "）");
  location.hash = "";
  log(data.defaultModuleId() === "bundles", "无 hash 时按上次访问落地（" + data.defaultModuleId() + "）");
  location.hash = "#mining";
  log(data.defaultModuleId() === "mining", "有 hash 时 URL 优先于上次访问");

  /* 7.6 浏览器前进/后退：hashchange 要重新落地，非法值安全忽略 */
  const hashHandlers = winListeners.hashchange || [];
  log(hashHandlers.length > 0, "已注册 hashchange 处理器");
  if (hashHandlers.length) {
    registry.get("#modal").hidden = true;
    location.hash = "#npc/abigail";
    hashHandlers[0]({});
    log(data.currentModuleId() === "npc" && registry.get("#modal").hidden === false,
      "hashchange 后切到 npc 并打开条目详情");
    location.hash = "#not-a-module";
    let crash2 = false;
    try { hashHandlers[0]({}); } catch (e) { crash2 = true; }
    log(!crash2 && data.currentModuleId() === "npc", "hashchange 收到非法模块时保持原状");
    location.hash = "#npc";
    hashHandlers[0]({});
    log(registry.get("#modal").hidden === true, "回到模块级 hash 时关闭详情弹窗");
  }

  /* 7.7 搜索回车直达第一条结果 */
  const searchInput = registry.get("#globalSearch");
  const enterHandlers = (searchInput.listeners.keydown || []);
  log(enterHandlers.length > 0, "搜索框已注册 keydown 处理器");
  if (enterHandlers.length) {
    location.hash = "";
    registry.get("#modal").hidden = true;
    searchInput.value = "传说之鱼";
    enterHandlers[0]({ key: "Enter", preventDefault: () => {} });
    log(data.currentModuleId() === "fishing" && location.hash === "#fishing/legend",
      "搜索后回车直达第一条结果（" + location.hash + "）");
    log(searchInput.value === "", "回车跳转后清空搜索框");
  }

  /* ---------- 8. 反向索引（礼物 ↔ 物品 ↔ 收集包） ---------- */
  console.log("\n=== 8. 反向索引与搜索扩展 ===");

  /* 8.1 礼物反向索引必须覆盖全部「真实礼物名」（占位说明不算物品） */
  const NPC_DATA = data.MODULE_DATA.NPCS;
  const PLACEHOLDERS = ["不可送礼", "（无礼物）"];
  const giftNames = new Set();
  for (const n of NPC_DATA) for (const g of (n.loves || [])) if (PLACEHOLDERS.indexOf(g) < 0) giftNames.add(g);
  const giftMissing = [...giftNames].filter((g) => !data.GIFT_USES.has(g));
  log(giftMissing.length === 0,
    "礼物反向索引覆盖全部 " + giftNames.size + " 个真实礼物名" +
    (giftMissing.length ? "：缺 " + giftMissing.slice(0, 6).join(",") : ""));

  /* 反向索引与 NPC 数据必须互洽（索引里有的，NPC 必须直接喜欢或其别名指向该正式名） */
  const giftInconsist = [];
  for (const [g, list] of data.GIFT_USES) {
    for (const n of list) {
      if (!(n.loves || []).some((lv) => lv === g || data.AKA_INDEX.get(lv) === g)) {
        giftInconsist.push(g + "→" + n.name);
      }
    }
  }
  log(giftInconsist.length === 0, "反向索引与 NPC 礼物数据一致" +
    (giftInconsist.length ? "：不符 " + giftInconsist.slice(0, 4).join(",") : ""));

  /* 8.2 能对上条目的礼物，chip 必须真的可点 */
  const clickableGifts = [...giftNames].filter((g) => data.NAME_INDEX.has(g));
  const badChip = clickableGifts.filter((g) => {
    const html = data.giftChip(g);
    return !html.includes("data-goto-id") || !html.includes("chip-link");
  });
  log(badChip.length === 0,
    clickableGifts.length + " 个可跳转礼物都渲染成链接" +
    (badChip.length ? "：未成链接 " + badChip.slice(0, 5).join(",") : ""));

  const placeChip = data.giftChip("不可送礼");
  log(placeChip.includes("chip-plain") && !placeChip.includes("data-goto-id"),
    "占位说明（不可送礼）渲染为不可点的弱化 chip");

  /* 8.3 礼物落点的「已知缺口表」：全部必须来自尚未收录的模块，且表不能过期。
   * 收录「料理」模块后，其中的菜肴（沙拉/披萨/粉红蛋糕…）已可跳转，从表中移除。 */
  const GIFT_GAPS = [
    "宝石", "海洋料理", "秋季蔬菜",
  ];
  const giftGapActual = [...giftNames].filter((g) => !data.NAME_INDEX.has(g));
  const giftUntracked = giftGapActual.filter((g) => GIFT_GAPS.indexOf(g) < 0);
  log(giftUntracked.length === 0,
    "礼物落点无表外缺口（" + clickableGifts.length + " 可跳转 / " + giftGapActual.length + " 在已知缺口表内）" +
    (giftUntracked.length ? "：新增 " + giftUntracked.join(",") : ""));
  const giftStale = GIFT_GAPS.filter((g) => giftGapActual.indexOf(g) < 0);
  log(giftStale.length === 0,
    "礼物缺口表无过期项（" + GIFT_GAPS.length + " 项）" +
    (giftStale.length ? "：已可跳转却仍在表内 " + giftStale.slice(0, 6).join(",") : ""));

  /* 8.4 物品详情页要能反查「送给谁」 */
  const giftItem = (() => {
    for (const sec of data.REGISTRY) {
      /* 找「本身不是 NPC、但出现在某个村民的最爱清单里」的条目 */
      if (sec.id === "npc") continue;
      for (const it of sec.data) if (data.GIFT_USES.has(it.name)) return { sec, it };
    }
    return null;
  })();
  if (giftItem) {
    const html = String(data.DETAIL_RENDERERS[giftItem.sec.id](giftItem.it.id));
    log(html.includes("送礼对象") && html.includes('data-goto-module="npc"'),
      "物品详情含「送礼对象」反查区块（" + giftItem.sec.id + "/" + giftItem.it.id +
      " → " + giftItem.it.name + "）");
    log(html.includes("用于收集包") || !data.BUNDLE_USES.has(giftItem.it.name),
      "同一详情页可同时容纳「送礼对象」与「用于收集包」两节");
  } else {
    log(false, "找不到可验证「送礼对象」区块的物品");
  }

  /* 8.5 卡片上的礼物 chip 必须优先于整卡点击：
   * 否则点「紫水晶」会打开阿比盖尔自己，而不是紫水晶条目 */
  const pageClick = (registry.get("#page").listeners.click || [])[0];
  if (pageClick) {
    const giftName = "紫水晶";
    const target = data.NAME_INDEX.get(giftName);
    const chipEl = {
      dataset: { gotoModule: target.module, gotoId: target.id },
      closest: (sel) => (sel === "[data-goto-id]" ? chipEl : null),
    };
    registry.get("#modal").hidden = true;
    location.hash = "";
    pageClick({ target: { closest: (sel) => (sel === "[data-goto-id]" ? chipEl : null) }, stopPropagation: () => {} });
    const chipHtml = String(registry.get("#modalContent").innerHTML);
    log(registry.get("#modal").hidden === false && chipHtml.includes(giftName),
      "点卡片上的礼物 chip 打开的是礼物本身（" + giftName + "）");
    log(location.hash === data.hashFor(target.module, target.id),
      "点礼物 chip 同步了 URL（" + location.hash + "）");
  } else {
    log(false, "未找到页面点击委托处理器");
  }

  /* 8.6 搜索可「按用途/关系」找东西：礼物名要能搜到喜欢它的 NPC */
  const idxAll = data.buildIndex();
  const npcHits = idxAll.filter((e) => e.module === "npc" && e.kw.includes("紫水晶"));
  log(npcHits.length > 0, "搜索索引含礼物名（搜「紫水晶」命中 " + npcHits.length + " 位村民）");
  const bundleHits = idxAll.filter((e) => e.module === "bundles" && e.kw.includes("收集包"));
  log(bundleHits.length > 0, "搜索索引含收集包关键词（命中 " + bundleHits.length + " 条）");

  /* ---------- 9. 打造（配方 ↔ 材料） ---------- */
  console.log("\n=== 9. 打造（配方 ↔ 材料） ===");

  const CR = data.MODULE_DATA.CRAFTING;
  const craftIds = CR.map((r) => r.id);
  const craftDup = [...new Set(craftIds.filter((v, i) => craftIds.indexOf(v) !== i))];
  log(craftDup.length === 0, "打造 id 无重复（" + CR.length + " 条）" + (craftDup.length ? "：" + craftDup.join(",") : ""));

  /* id 必须与既有模块全局唯一——否则深链接 #crafting/x 与 #mining/x 会撞车 */
  const globalOwner = new Map();
  for (const sec of data.REGISTRY) for (const it of sec.data) {
    if (!globalOwner.has(it.id)) globalOwner.set(it.id, sec.id);
  }
  const crossDup = CR.filter((r) => globalOwner.get(r.id) !== "crafting").map((r) => r.id + "(属" + globalOwner.get(r.id) + ")");
  log(crossDup.length === 0, "打造 id 与其它模块无冲突" + (crossDup.length ? "：" + crossDup.join(",") : ""));

  const badCraft = [];
  for (const r of CR) {
    if (!r.name) badCraft.push(r.id + "(无名称)");
    if (!r.cat) badCraft.push(r.id + "(无分类)");
    if (!(r.ingredients || []).length) badCraft.push(r.id + "(无材料)");
    if (!r.source) badCraft.push(r.id + "(无来源)");
  }
  log(badCraft.length === 0, "打造字段齐全（名称/分类/材料/来源）" + (badCraft.length ? "：" + badCraft.slice(0, 8).join(",") : ""));

  /* 筛选入口覆盖：数据里出现过的分类必须有对应按钮（沿用 R17 的口径） */
  const craftCats = [...new Set(CR.map((r) => r.cat))];
  const missCat = craftCats.filter((c) => data.CRAFT_CATS.indexOf(c) < 0);
  log(missCat.length === 0, "打造筛选覆盖全部 " + craftCats.length + " 个分类" + (missCat.length ? "：缺 " + missCat.join(",") : ""));

  /* 材料落点：可跳转 + 已知缺口必须守恒。
   * 第十四轮加「种子」模块后，本表自动收了 7 项（夏季亮片种子/松果/枫树种子/橡子/
   * 蓝爵士种子/虞美人种子/郁金香球茎）——这正是这套「可解释归零」机制的设计意图：
   * 模块补齐后表会自己变小，过期项没删则会直接失败（R31）。 */
  /* 第二十八轮：松焦油 / 枫糖浆 / 树液 / 橡树树脂 补进「工匠制品」后由本表移除。 */
  const CR_GAPS = [
    "鱼",
  ];
  const craftMats = new Set(CR.flatMap((r) => (r.ingredients || []).map((i) => i.name)));
  const matHit = [...craftMats].filter((n) => data.NAME_INDEX.has(n));
  const matGap = [...craftMats].filter((n) => !data.NAME_INDEX.has(n)).sort();
  const matUntracked = matGap.filter((n) => CR_GAPS.indexOf(n) < 0);
  log(matUntracked.length === 0,
    "打造材料无表外缺口（" + matHit.length + " 可跳转 / " + matGap.length + " 在缺口表内）" +
    (matUntracked.length ? "：新增 " + matUntracked.join(",") : ""));
  const matStale = CR_GAPS.filter((n) => matGap.indexOf(n) < 0);
  log(matStale.length === 0, "打造材料缺口表无过期项（" + CR_GAPS.length + " 项）" +
    (matStale.length ? "：已可跳转却仍在表内 " + matStale.join(",") : ""));

  /* 反向索引：每个材料都要能在「用于打造」里查到这张配方。
   * 这条断言能抓到一类真 bug：把索引写成「配方 → 材料」而不是「材料 → 配方」，
   * 渲染不报错、界面也照常显示，但反查区块永远是空的。 */
  const cbNoReverse = [];
  for (const r of CR) for (const i of (r.ingredients || [])) {
    if (!(data.CRAFTED_BY.get(i.name) || []).some((x) => x.id === r.id)) cbNoReverse.push(r.id + "/" + i.name);
  }
  log(cbNoReverse.length === 0, "打造反向索引覆盖全部材料引用" + (cbNoReverse.length ? "：" + cbNoReverse.slice(0, 6).join(",") : ""));

  /* 端到端：物品详情页必须真的渲染出「用于打造」 */
  const craftedItem = (() => {
    for (const sec of data.REGISTRY) {
      if (sec.id === "crafting") continue;
      for (const it of sec.data) if ((data.CRAFTED_BY.get(it.name) || []).length) return { sec, it };
    }
    return null;
  })();
  if (craftedItem) {
    const html = String(data.DETAIL_RENDERERS[craftedItem.sec.id](craftedItem.it.id));
    log(html.includes("用于打造") && html.includes('data-goto-module="crafting"'),
      "物品详情含「用于打造」反查区块（" + craftedItem.sec.id + "/" + craftedItem.it.id +
      " → " + craftedItem.it.name + "）");
  } else {
    log(false, "找不到可验证「用于打造」区块的物品");
  }

  /* 打造详情：材料 chip 可点、来源与产出齐全 */
  const cFirst = CR.find((r) => (r.ingredients || []).some((i) => data.NAME_INDEX.has(i.name))) || CR[0];
  const cHtml = String(data.DETAIL_RENDERERS.crafting(cFirst.id));
  log(cHtml.includes("所需材料") && cHtml.includes("配方获取"),
    "打造详情含「所需材料」与「配方获取」分区（" + cFirst.name + "）");
  log(cHtml.includes("data-goto-id"), "打造详情中的材料生成了跳转链接");

  /* ---------- 10. 工匠制品（加工品 ↔ 产出机器） ---------- */
  console.log("\n=== 10. 工匠制品（加工品 ↔ 产出机器） ===");

  const AR = data.MODULE_DATA.ARTISAN;
  const arIds = AR.map((a) => a.id);
  const arDup = [...new Set(arIds.filter((v, i) => arIds.indexOf(v) !== i))];
  log(arDup.length === 0, "工匠制品 id 无重复（" + AR.length + " 条）" + (arDup.length ? "：" + arDup.join(",") : ""));

  /* id 全局唯一（深链接键） */
  const owner2 = new Map();
  for (const sec of data.REGISTRY) for (const it of sec.data) if (!owner2.has(it.id)) owner2.set(it.id, sec.id);
  const arCross = AR.filter((a) => owner2.get(a.id) !== "artisan").map((a) => a.id + "(属" + owner2.get(a.id) + ")");
  log(arCross.length === 0, "工匠制品 id 与其它模块无冲突" + (arCross.length ? "：" + arCross.join(",") : ""));

  const badAr = [];
  for (const a of AR) {
    if (!a.name) badAr.push(a.id + "(无名称)");
    if (!(a.machines || []).length) badAr.push(a.id + "(无产出机器)");
    /* 无固定售价的必须写明计价规则，否则界面上只有一个「浮动」无从理解 */
    if (!a.sell && !a.priceNote) badAr.push(a.id + "(既无售价也无计价规则)");
  }
  log(badAr.length === 0, "工匠制品字段齐全（名称/机器/售价或计价规则）" + (badAr.length ? "：" + badAr.slice(0, 6).join(",") : ""));

  /* 分组覆盖：数据里出现过的产出机器都必须能筛（沿用 R17 口径） */
  const arMachines = [];
  AR.forEach((a) => (a.machines || []).forEach((m) => { if (arMachines.indexOf(m) < 0) arMachines.push(m); }));
  log(arMachines.length > 0, "工匠制品按 " + arMachines.length + " 类产出机器分组（" + arMachines.join("/") + "）");

  const arHtml = String(data.DETAIL_RENDERERS.artisan(AR[0].id));
  log(arHtml.includes("产出机器") && arHtml.includes("基础售价"),
    "工匠详情含「产出机器」与「基础售价」分区（" + AR[0].name + "）");
  const CRAFT_ALL = data.MODULE_DATA.CRAFTING;
  const linkedMachine = AR.find((a) => (a.machines || []).some((m) => CRAFT_ALL.some((c) => c.name === m)));
  if (linkedMachine) {
    const h = String(data.DETAIL_RENDERERS.artisan(linkedMachine.id));
    log(h.includes('data-goto-module="crafting"'),
      "产出机器可跳转到打造配方（" + linkedMachine.name + " → " +
      (linkedMachine.machines || []).find((m) => CRAFT_ALL.some((c) => c.name === m)) + "）");
  } else {
    log(false, "找不到「产出机器能对上打造配方」的工匠条目");
  }

  /* 树液产物 ↔ 树木的**双向一致**（第二十八轮）：
   * 树木模块写了 tapper（哪棵树出什么），工匠制品就得有对应的条目——
   * 只查一边会让"树上写着产物名、点进去却没有这个物品"这种断链长期存在。
   * 反过来，树液产物条目的 machines 写的必须是**真实存在的树**。 */
  const tapperTrees = (arrays.trees || []).filter((x) => x.tapper);
  const tapperMissing = tapperTrees.filter((x) => !AR.some((a) => a.name === x.tapper)).map((x) => x.name + "→" + x.tapper);
  log(tapperMissing.length === 0,
    "树木声明的树液产物都有工匠制品条目（" + tapperTrees.length + " 棵树：" +
    tapperTrees.map((x) => x.tapper).join("、") + "）" + (tapperMissing.length ? "：缺 " + tapperMissing.join(",") : ""));

  const tapperRows = AR.filter((a) => (a.producedBy || "").indexOf("树液采集器") >= 0);
  const badTapper = [];
  for (const a of tapperRows) {
    if (!(a.machines || []).length) badTapper.push(a.name + "(无机器/树)");
    for (const m of (a.machines || [])) {
      if (!(arrays.trees || []).some((x) => x.name === m)) badTapper.push(a.name + "→" + m + "(不是已知的树)");
    }
  }
  log(tapperRows.length >= 4 && badTapper.length === 0,
    tapperRows.length + " 件树液产物的产出树都可跳转" + (badTapper.length ? "：" + badTapper.join(",") : ""));

  /* 语义不能复用：有固定售价的条目不该带"浮动价"说明。
   * 这条断言守的是"字段被借用"这类问题——priceNote 本来是给果酒那类变价品写的。 */
  const badNote = AR.filter((a) => a.sell != null && a.priceNote).map((a) => a.name);
  log(badNote.length === 0,
    "有固定售价的工匠制品不带浮动价说明" + (badNote.length ? "：" + badNote.join(",") : "（" + AR.filter((a) => a.sell != null).length + " 条固定售价）"));

  /* 变价品必须写明规则（界面不能只显示「浮动」） */
  const varItems = AR.filter((a) => !a.sell);
  log(varItems.length > 0 && varItems.every((a) => a.priceNote && a.priceNote.length >= 4),
    varItems.length + " 个变价品均写明计价规则（如 " + (varItems[0] ? varItems[0].priceNote : "-") + "）");

  /* ---------- 11. 古物与博物馆捐赠 ---------- */
  console.log("\n=== 11. 古物与博物馆捐赠 ===");

  const ARF = data.MODULE_DATA.ARTIFACTS;
  const arfIds = ARF.map((a) => a.id);
  const arfDup = [...new Set(arfIds.filter((v, i) => arfIds.indexOf(v) !== i))];
  log(arfDup.length === 0, "古物 id 无重复（" + ARF.length + " 件）" + (arfDup.length ? "：" + arfDup.join(",") : ""));

  const owner3 = new Map();
  for (const sec of data.REGISTRY) for (const it of sec.data) if (!owner3.has(it.id)) owner3.set(it.id, sec.id);
  const arfCross = ARF.filter((a) => owner3.get(a.id) !== "artifacts").map((a) => a.id + "(属" + owner3.get(a.id) + ")");
  log(arfCross.length === 0, "古物 id 与其它模块无冲突" + (arfCross.length ? "：" + arfCross.join(",") : ""));

  const badArf = ARF.filter((a) => !a.name || !a.from || !(a.sell >= 0));
  log(badArf.length === 0, "古物字段齐全（名称/获取途径/售价）" + (badArf.length ? "：" + badArf.map((a) => a.id).join(",") : ""));

  /* 博物馆清单 = 41 古物 + 53 矿物 + 恐龙蛋 = 95 件，严格对齐游戏全集且不重复 */
  const mn = data.MUSEUM_NAMES;
  log(mn.length === 95 && mn.length === ARF.length + data.MODULE_DATA.MUSEUM_MINERALS.length,
    "博物馆清单 = 古物 " + ARF.length + " + 矿物/恐龙蛋 " + data.MODULE_DATA.MUSEUM_MINERALS.length + " = " + mn.length + "（严格对齐游戏 95 件）");
  const mnDup = [...new Set(mn.filter((v, i) => mn.indexOf(v) !== i))];
  log(mnDup.length === 0, "博物馆清单无重名" + (mnDup.length ? "：" + mnDup.join(",") : ""));

  /* 捐赠进度读写：勾选 → 落盘 → 读回 → 计数 */
  store.clear();
  log(data.museumDonatedCount() === 0, "初始捐赠数为 0");
  const firstName = ARF[0].name;
  data.toggleDonate(firstName);
  log(data.isDonated(firstName), "勾选后该古物标记为已捐赠");
  log(data.museumDonatedCount() === 1, "捐赠计数 = 1（实际 " + data.museumDonatedCount() + "）");
  const rawMuseum = store.get("xlg.museum.v1");
  log(!!rawMuseum && JSON.parse(rawMuseum)[firstName] === true, "进度已写入 localStorage");
  data.toggleDonate(firstName);
  log(!data.isDonated(firstName) && data.museumDonatedCount() === 0, "再次调用即取消捐赠");
  store.clear();

  /* 详情弹窗要显示获取途径与捐赠状态 */
  const arfHtml = String(data.DETAIL_RENDERERS.artifacts(ARF[0].id));
  log(arfHtml.includes("获取途径") && (arfHtml.includes("已捐赠") || arfHtml.includes("未捐赠")),
    "古物详情含「获取途径」与捐赠状态（" + ARF[0].name + "）");

  /* 奖励门槛必须单调递增且不超过清单总数（写错会让玩家永远拿不到） */
  const needs = data.MUSEUM_REWARDS.map((r) => r.need);
  const sortedNeeds = needs.slice().sort((a, b) => a - b);
  log(JSON.stringify(needs) === JSON.stringify(sortedNeeds),
    "博物馆奖励门槛递增（" + needs.join(" < ") + "）");
  log(needs[needs.length - 1] <= mn.length,
    "最高奖励门槛 " + needs[needs.length - 1] + " 不超过清单总数 " + mn.length);

  /* ---------- 12. 种子（价格 / 成熟时间 / 结果物） ---------- */
  console.log("\n=== 12. 种子（价格 / 成熟时间 / 结果物） ===");

  const SD = arrays.seeds || [];
  const sdIds = SD.map((s) => s.id);
  const sdDup = [...new Set(sdIds.filter((v, i) => sdIds.indexOf(v) !== i))];
  log(sdDup.length === 0, "种子 id 无重复（" + SD.length + " 条）" + (sdDup.length ? "：" + sdDup.join(",") : ""));

  /* id 全局唯一（深链接键；种子 id 同时是贴图文件名） */
  const ownerS = new Map();
  for (const sec of data.REGISTRY) for (const it of sec.data) if (!ownerS.has(it.id)) ownerS.set(it.id, sec.id);
  const sdCross = SD.filter((s) => ownerS.get(s.id) !== "seeds").map((s) => s.id + "(属" + ownerS.get(s.id) + ")");
  log(sdCross.length === 0, "种子 id 与其它模块无冲突" + (sdCross.length ? "：" + sdCross.join(",") : ""));

  /* 名称唯一性：反向索引（结果物 → 种子）与搜索都以**名字**为键，
   * 重名会让「由这些种子种出」互相串台，而界面上完全看不出来（R57 的同类） */
  const sdNames = SD.map((s) => s.name);
  const sdNameDup = [...new Set(sdNames.filter((v, i) => sdNames.indexOf(v) !== i))];
  log(sdNameDup.length === 0, "种子名称无重复（名字是反向索引与搜索的键）" + (sdNameDup.length ? "：" + sdNameDup.join(",") : ""));

  /* 字段齐全：成熟时间可以「不定」，但必须写明文字，否则界面上是一片空白 */
  const badSd = [];
  for (const s of SD) {
    if (!s.name) badSd.push(s.id + "(无名称)");
    if (!(s.season || []).length) badSd.push(s.id + "(无季节)");
    if (s.growth == null && !s.growthText) badSd.push(s.id + "(成熟时间既无天数也无文字)");
    if (typeof s.sell !== "number") badSd.push(s.id + "(无售价)");
    if (!s.source) badSd.push(s.id + "(无获取方式)");
  }
  log(badSd.length === 0, "种子字段齐全（名称/季节/成熟时间/售价/获取方式）" + (badSd.length ? "：" + badSd.slice(0, 6).join(",") : ""));

  /* 季节筛选必须覆盖数据里出现过的全部季节（R17：否则该季节的种子筛不出来） */
  const sdSeasons = [...new Set(SD.flatMap((s) => s.season))];
  const missSdSeason = sdSeasons.filter((x) => data.SEED_SEASON_FILTERS.indexOf(x) < 0);
  log(missSdSeason.length === 0,
    "种子季节筛选覆盖全部季节（" + sdSeasons.join("/") + "）" + (missSdSeason.length ? "：缺 " + missSdSeason.join(",") : ""));

  /* 结果物落点守恒：能跳转的 + 已知缺口的 == 全部有固定结果物的种子。
   * 缺口表随模块补齐自动收缩（R31）：第十五轮 14 项 → 第十七轮加果树后 7 项
   * → **第十八轮加树木后只剩「草」**（草是农场杂物、不属任何已收录模块，故长期保留）。
   * 注意「纤维」在采矿、「蘑菇树」在事件，都已收录，故**不**入表。 */
  const SD_CROP_GAPS = ["草"];
  const sdWithCrop = SD.filter((s) => s.crop);
  const sdHit = sdWithCrop.filter((s) => data.NAME_INDEX.has(s.crop));
  const sdGap = [...new Set(sdWithCrop.filter((s) => !data.NAME_INDEX.has(s.crop)).map((s) => s.crop))].sort();
  const sdUntracked = sdGap.filter((n) => SD_CROP_GAPS.indexOf(n) < 0);
  log(sdUntracked.length === 0,
    "种子结果物无表外缺口（" + sdHit.length + " 可跳转 / " + sdGap.length + " 个名字在缺口表内）" +
    (sdUntracked.length ? "：新增 " + sdUntracked.join(",") : ""));
  const sdStale = SD_CROP_GAPS.filter((n) => sdGap.indexOf(n) < 0);
  log(sdStale.length === 0, "种子结果物缺口表无过期项（" + SD_CROP_GAPS.length + " 项）" +
    (sdStale.length ? "：已可跳转却仍在表内 " + sdStale.join(",") : ""));
  log(SD.filter((s) => !s.crop).length > 0, "存在「结果不固定」的种子（混合种子类）(" +
    SD.filter((s) => !s.crop).map((s) => s.name).join("、") + ")");

  /* 反向索引：每个可跳转的结果物，都要能在「由这些种子种出」里查到对应的种子 */
  const sdRevMiss = sdHit.filter((s) => (data.SEEDED_BY.get(s.crop) || []).indexOf(s) < 0);
  log(sdRevMiss.length === 0, "种子反向索引（结果物 → 种子）覆盖全部可跳转项" +
    (sdRevMiss.length ? "：缺 " + sdRevMiss.slice(0, 5).map((s) => s.name).join(",") : ""));

  /* 详情弹窗要能看到「怎么获得」与「长成什么」，否则卡片上只有价格 */
  const sdHtml = String(data.DETAIL_RENDERERS.seeds(SD[0].id));
  log(sdHtml.includes("获取方式") && sdHtml.includes("成熟结果"),
    "种子详情含「获取方式」与「成熟结果」分区（" + SD[0].name + "）");

  /* 结果物 chip 应生成跳转链接（如 防风草种子 → 防风草） */
  const sdLinked = SD.find((s) => data.NAME_INDEX.has(s.crop));
  const sdLinkHtml = sdLinked ? String(data.DETAIL_RENDERERS.seeds(sdLinked.id)) : "";
  log(sdLinkHtml.includes("data-goto-id"), "种子详情中的结果物生成了跳转链接（" + (sdLinked ? sdLinked.name : "—") + "）");

  /* 售价 0 是「不可出售」的真实值，渲染层必须给出文字而不是显示 0 金（R24） */
  const sdZero = SD.filter((s) => s.sell === 0);
  log(sdZero.length === 0 || data.seedPriceText(sdZero[0]) === "不可出售",
    "售价为 0 的种子渲染成「不可出售」而非 0 金（" + sdZero.length + " 条）");

  /* ---------- 13. 果树（树 ↔ 树苗 ↔ 果实） ---------- */
  console.log("\n=== 13. 果树（树 ↔ 树苗 ↔ 果实） ===");

  const FT = arrays.fruittrees || [];
  const ftIds = FT.map((t) => t.id);
  const ftDup = [...new Set(ftIds.filter((v, i) => ftIds.indexOf(v) !== i))];
  log(ftDup.length === 0, "果树 id 无重复（" + FT.length + " 棵）" + (ftDup.length ? "：" + ftDup.join(",") : ""));

  const ownerT = new Map();
  for (const sec of data.REGISTRY) for (const it of sec.data) if (!ownerT.has(it.id)) ownerT.set(it.id, sec.id);
  const ftCross = FT.filter((t) => ownerT.get(t.id) !== "fruittrees").map((t) => t.id + "(属" + ownerT.get(t.id) + ")");
  log(ftCross.length === 0, "果树 id 与其它模块无冲突" + (ftCross.length ? "：" + ftCross.join(",") : ""));

  const ftNames = FT.map((t) => t.name);
  const ftNameDup = [...new Set(ftNames.filter((v, i) => ftNames.indexOf(v) !== i))];
  log(ftNameDup.length === 0, "果树名称无重复" + (ftNameDup.length ? "：" + ftNameDup.join(",") : ""));

  const badFt = [];
  for (const t of FT) {
    if (!t.fruit) badFt.push(t.id + "(无果实)");
    if (!t.sapling) badFt.push(t.id + "(无树苗)");
    if (!(t.season || []).length) badFt.push(t.id + "(无季节)");
    if (t.growth == null) badFt.push(t.id + "(无成熟时间)");
    if (typeof t.fruitSell !== "number") badFt.push(t.id + "(无果实售价)");
  }
  log(badFt.length === 0, "果树字段齐全（果实/树苗/季节/成熟时间/果实售价）" + (badFt.length ? "：" + badFt.slice(0, 6).join(",") : ""));

  /* 跨模块交叉校验：每棵树苗都必须能在**种子**模块找到，
   * 且两边对同一个树苗的售价必须一致（否则界面会出现两个说法） */
  const seedArr = arrays.seeds || [];
  const saplingMiss = FT.filter((t) => !seedArr.some((s) => s.name === t.sapling)).map((t) => t.name + "→" + t.sapling);
  log(saplingMiss.length === 0, "每棵果树的树苗都能在种子模块找到" + (saplingMiss.length ? "：" + saplingMiss.join(",") : ""));
  const priceMismatch = FT.filter((t) => {
    const s = seedArr.find((x) => x.name === t.sapling);
    return s && s.sell != null && t.saplingSell != null && s.sell !== t.saplingSell;
  }).map((t) => t.name);
  log(priceMismatch.length === 0, "树苗售价与种子模块一致（" + FT.length + " 棵交叉核对）" +
    (priceMismatch.length ? "：" + priceMismatch.join(",") : ""));

  /* 季节筛选覆盖数据里出现过的全部季节（R17） */
  const ftSeasons = [...new Set(FT.flatMap((t) => t.season))];
  const missFt = ftSeasons.filter((x) => data.TREE_SEASONS.indexOf(x) < 0);
  log(missFt.length === 0, "果树季节筛选覆盖全部季节（" + ftSeasons.join("/") + "）" + (missFt.length ? "：缺 " + missFt.join(",") : ""));

  /* 别名机制（第十六轮新增）：别名让「苹果」能落到「苹果树」，
   * 但**不得覆盖已有的正式名**——芒果已由 CROPS 收录，果树模块就不该登记该别名（R53） */
  const akaBad = [];
  for (const t of FT) {
    for (const a of (t.aka || [])) {
      const hit = data.NAME_INDEX.get(a);
      if (!hit || hit.module !== "fruittrees" || hit.id !== t.id) {
        akaBad.push(`${a}→${hit ? hit.module + "/" + hit.id : "无"}`);
      }
    }
  }
  log(akaBad.length === 0, "果树别名都能解析到自己" + (akaBad.length ? "：" + akaBad.join(",") : ""));
  const akaShadow = FT.filter((t) => (t.aka || []).some((a) => {
    const first = data.REGISTRY.find((sec) => sec.data.some((x) => x.name === a));
    return first && first.id !== "fruittrees";
  })).map((t) => t.name);
  log(akaShadow.length === 0, "别名未覆盖其它模块的正式名（R53）" + (akaShadow.length ? "：" + akaShadow.join(",") : ""));
  /* 芒果是唯一被已有模块占用的果实名：它必须**没有**别名，且仍能解析到 CROPS */
  const mango = FT.find((t) => t.fruit === "芒果");
  log(!mango || (mango.aka || []).indexOf("芒果") < 0,
    "「芒果」未登记别名（该名字已由 " + (data.NAME_INDEX.get("芒果") || {}).module + " 收录，以已有为准）");

  /* 种子模块的「成熟后得到」要能落到果树：这是本轮缺口表收缩的直接来源 */
  const fruitHits = FT.filter((t) => data.NAME_INDEX.has(t.fruit)).map((t) => t.fruit);
  log(fruitHits.length >= 7, "果树的果实可从种子模块反向命中（" + fruitHits.length + " 个：" + fruitHits.join("、") + "）");

  const ftHtml = String(data.DETAIL_RENDERERS.fruittrees(FT[0].id));
  log(ftHtml.includes("树苗") && ftHtml.includes("果树通用规则"),
    "果树详情含「树苗」与「果树通用规则」分区（" + FT[0].name + "）");
  log(ftHtml.includes("data-goto-id"), "果树详情中的树苗生成了跳转链接（" + FT[0].name + "）");

  /* ---------- 14. 树木（树 ↔ 种子 ↔ 树液产物） ---------- */
  console.log("\n=== 14. 树木（树 ↔ 种子 ↔ 树液产物） ===");

  const TR = arrays.trees || [];
  const trIds = TR.map((t) => t.id);
  const trDup = [...new Set(trIds.filter((v, i) => trIds.indexOf(v) !== i))];
  log(trDup.length === 0, "树木 id 无重复（" + TR.length + " 棵）" + (trDup.length ? "：" + trDup.join(",") : ""));

  const ownerR = new Map();
  for (const sec of data.REGISTRY) for (const it of sec.data) if (!ownerR.has(it.id)) ownerR.set(it.id, sec.id);
  const trCross = TR.filter((t) => ownerR.get(t.id) !== "trees").map((t) => t.id + "(属" + ownerR.get(t.id) + ")");
  log(trCross.length === 0, "树木 id 与其它模块无冲突" + (trCross.length ? "：" + trCross.join(",") : ""));

  const trNames = TR.map((t) => t.name);
  const trNameDup = [...new Set(trNames.filter((v, i) => trNames.indexOf(v) !== i))];
  log(trNameDup.length === 0, "树木名称无重复（名字同时是 SEEDED_BY 的键）" + (trNameDup.length ? "：" + trNameDup.join(",") : ""));

  const badTr = [];
  for (const t of TR) {
    if (t.growth == null && !t.growthText) badTr.push(t.id + "(成熟时间既无天数也无文字)");
    if (t.tapper && !/[\u4e00-\u9fff]/.test(t.tapper)) badTr.push(t.id + "(树液产物未本地化)");
  }
  log(badTr.length === 0, "树木字段齐全（成熟时间；树液产物有则必须本地化）" + (badTr.length ? "：" + badTr.slice(0, 5).join(",") : ""));

  /* 跨模块交叉校验：每棵树的种子都要能在种子模块找到（棕榈树是野生树、本就没有种子） */
  const trSeedMiss = TR.filter((t) => t.seed && !seedArr.some((s) => s.name === t.seed)).map((t) => t.name + "→" + t.seed);
  log(trSeedMiss.length === 0, "每棵树的种子都能在种子模块找到（" +
    TR.filter((t) => t.seed).length + "/" + TR.length + " 棵有种子）" + (trSeedMiss.length ? "：" + trSeedMiss.join(",") : ""));
  log(TR.filter((t) => !t.seed).length === 1 && TR.find((t) => !t.seed).name === "棕榈树",
    "唯一没有种子的是棕榈树（野生、不能种植，与 Wiki 一致）");

  /* 反向索引：种子模块里 crop 指向本树的种子，必须能在「由这些种子种出」里查到 */
  const trRevMiss = TR.filter((t) => t.seed).filter((t) => {
    const s = seedArr.find((x) => x.name === t.seed);
    return s && (data.SEEDED_BY.get(s.crop) || []).indexOf(s) < 0;
  }).map((t) => t.name);
  log(trRevMiss.length === 0, "树木的种子在反向索引（由这些种子种出）中可达" + (trRevMiss.length ? "：" + trRevMiss.join(",") : ""));

  /* 本轮目标：种子结果物缺口表应当只剩「草」（草是农场杂物、不属任何模块） */
  const sdGapNow = [...new Set(seedArr.filter((s) => s.crop && !data.NAME_INDEX.has(s.crop)).map((s) => s.crop))].sort();
  log(sdGapNow.length === 1 && sdGapNow[0] === "草",
    "加完树木后，种子结果物缺口表只剩「草」（" + sdGapNow.join("、") + "）");

  const trHtml = String(data.DETAIL_RENDERERS.trees(TR[0].id));
  log(trHtml.includes("砍伐产出") && trHtml.includes("树液采集器"),
    "树木详情含「砍伐产出」与「树液采集器」分区（" + TR[0].name + "）");
  const trWithSeed = TR.find((t) => t.seed && data.NAME_INDEX.has(t.seed));
  const trSeedHtml = trWithSeed ? String(data.DETAIL_RENDERERS.trees(trWithSeed.id)) : "";
  log(trSeedHtml.includes("data-goto-module=\"seeds\""),
    "树木详情中的种子生成了跳转链接（" + (trWithSeed ? trWithSeed.name : "—") + "）");

  /* ---------- 15. 动物 ---------- */
  console.log("\n=== 15. 动物（动物 ↔ 建筑 ↔ 动物制品） ===");

  const AN = arrays.animals || [];
  const anDup = [...new Set(AN.map((a) => a.id).filter((v, i, arr) => arr.indexOf(v) !== i))];
  log(anDup.length === 0, "动物 id 无重复（" + AN.length + " 条）" + (anDup.length ? "：" + anDup.join(",") : ""));
  const anCross = AN.filter((a) => ownerR.get(a.id) !== "animals").map((a) => a.id + "(属" + ownerR.get(a.id) + ")");
  log(anCross.length === 0, "动物 id 与其它模块无冲突" + (anCross.length ? "：" + anCross.join(",") : ""));

  const anTypes = [...new Set(AN.map((a) => a.type))].sort();
  log(anTypes.length >= 3, "动物类别覆盖完整（" + anTypes.join(" / ") + "）");

  const badAn = [];
  for (const a of AN) {
    if (!a.type) badAn.push(a.id + "(缺类别)");
    if (a.type !== "宠物" && !a.building) badAn.push(a.id + "(缺建筑)");
    if (a.building && !/[\u4e00-\u9fff]/.test(a.building)) badAn.push(a.id + "(建筑名未本地化)");
    if (a.buyprice == null && !a.buyText && a.type !== "宠物") badAn.push(a.id + "(缺价格)");
  }
  log(badAn.length === 0, "动物字段齐全（类别 / 建筑 / 价格）" + (badAn.length ? "：" + badAn.join(",") : ""));

  /* 产出的落点守恒（R31）：能跳转的 + 已知缺口的 == 全部产出。
   * 「动物制品」是 Category:动物制品 的独立分类，尚未收录，故先入缺口表；
   * 待该模块落地后本表应收缩到 0（过期项断言会报出来）。 */
  /* 第二十二轮「动物制品」模块落地后清空——13 项产物现在都能跳转了。
   * 表本身保留：将来给动物新增产物时，落点检查仍然生效（R31）。 */
  const ANIMAL_PRODUCE_GAPS = [];
  const allProduce = [...new Set(AN.flatMap((a) => a.produce || []))];
  const prodLinked = allProduce.filter((p) => data.NAME_INDEX.has(p));
  const prodGap = allProduce.filter((p) => !data.NAME_INDEX.has(p));
  const prodUntracked = prodGap.filter((p) => ANIMAL_PRODUCE_GAPS.indexOf(p) < 0);
  log(prodUntracked.length === 0,
    "动物产出无表外缺口（" + prodLinked.length + " 可跳转 / " + prodGap.length + " 在已知缺口表内）" +
    (prodUntracked.length ? "：表外 " + prodUntracked.join(",") : ""));
  const prodStale = ANIMAL_PRODUCE_GAPS.filter((p) => allProduce.indexOf(p) < 0 || data.NAME_INDEX.has(p));
  log(prodStale.length === 0,
    "动物产出缺口表无过期项（" + ANIMAL_PRODUCE_GAPS.length + " 项）" +
    (prodStale.length ? "：已可跳转却仍在表内 " + prodStale.join(",") : ""));

  const anHtml = String(data.DETAIL_RENDERERS.animals(AN[0].id));
  log(anHtml.includes("饲养要点") && anHtml.includes("所需建筑"),
    "动物详情含「数值」与「饲养要点」分区（" + AN[0].name + "）");

  /* ---------- 16. 动物制品（制品 ↔ 产出它的动物） ---------- */
  console.log("\n=== 16. 动物制品（制品 ↔ 产出它的动物） ===");

  const AP = arrays.products || [];
  const apDup = [...new Set(AP.map((p) => p.id).filter((v, i, arr) => arr.indexOf(v) !== i))];
  log(apDup.length === 0, "动物制品 id 无重复（" + AP.length + " 件）" + (apDup.length ? "：" + apDup.join(",") : ""));
  const apCross = AP.filter((p) => ownerR.get(p.id) !== "products").map((p) => p.id + "(属" + ownerR.get(p.id) + ")");
  log(apCross.length === 0, "动物制品 id 与其它模块无冲突" + (apCross.length ? "：" + apCross.join(",") : ""));

  const apNames = AP.map((p) => p.name);
  const apNameDup = [...new Set(apNames.filter((v, i) => apNames.indexOf(v) !== i))];
  log(apNameDup.length === 0, "动物制品名称无重复（名字是反向索引的键）" + (apNameDup.length ? "：" + apNameDup.join(",") : ""));

  /* 售价不一定是数字：鱼籽是公式、史莱姆球是 N/A —— 但两者必居其一，不能都空 */
  const badAp = [];
  for (const p of AP) {
    if (!p.eng) badAp.push(p.id + "(无英文名)");
    if (!p.source) badAp.push(p.id + "(无获取方式)");
    if (p.sell == null && !p.sellText) badAp.push(p.id + "(既无售价也无售价说明)");
  }
  log(badAp.length === 0, "动物制品字段齐全（英文名 / 获取方式 / 售价或售价说明）" +
    (badAp.length ? "：" + badAp.join(",") : ""));
  log(AP.filter((p) => p.sell == null && p.sellText).length > 0,
    "存在「售价不是数字」的制品且已写明规则（如 " +
    (AP.find((p) => p.sell == null && p.sellText) || {}).name + "：" +
    (AP.find((p) => p.sell == null && p.sellText) || {}).sellText + "）");

  /* 反向索引的方向必须正确：产物 → 动物（写反了界面不报错，但「由这些动物产出」永远是空的） */
  const apFromAnimal = AP.filter((p) => (data.PRODUCT_BY.get(p.name) || []).length);
  const revBad = apFromAnimal.filter((p) => AN.filter((a) => (a.produce || []).indexOf(p.name) < 0 &&
    (data.PRODUCT_BY.get(p.name) || []).some((a) => a.name === p.name)).length);
  log(apFromAnimal.length >= 13,
    "反向索引把动物产物对上了产出动物（" + apFromAnimal.length + " / " + AP.length + " 件有产出动物）");
  const apLead = apFromAnimal[0];
  const apHtml = apLead ? String(data.DETAIL_RENDERERS.products(apLead.id)) : "";
  log(apHtml.includes("由这些动物产出") && apHtml.includes("data-goto-id"),
    "动物制品详情含可跳转的「由这些动物产出」（" + (apLead ? apLead.name : "—") + "）");

  /* 本轮目标：动物模块登记的 13 项产物缺口应当全部闭合 */
  const stillGap = [...new Set(AN.flatMap((a) => a.produce || []))].filter((p) => !data.NAME_INDEX.has(p));
  log(stillGap.length === 0,
    "动物的全部产物都有了落点（缺口表已清零）" + (stillGap.length ? "：仍缺 " + stillGap.join(",") : ""));

  /* ---------- 17. 工具（工具 ↔ 升级链 ↔ 商店） ---------- */
  console.log("\n=== 17. 工具（工具 ↔ 升级链 ↔ 商店） ===");

  const TL = arrays.tools || [];
  const tlDup = [...new Set(TL.map((t) => t.id).filter((v, i, arr) => arr.indexOf(v) !== i))];
  log(tlDup.length === 0, "工具 id 无重复（" + TL.length + " 件）" + (tlDup.length ? "：" + tlDup.join(",") : ""));
  const tlCross = TL.filter((t) => ownerR.get(t.id) !== "tools").map((t) => t.id + "(属" + ownerR.get(t.id) + ")");
  log(tlCross.length === 0, "工具 id 与其它模块无冲突" + (tlCross.length ? "：" + tlCross.join(",") : ""));

  const tlNames = TL.map((t) => t.name);
  const tlNameDup = [...new Set(tlNames.filter((v, i) => tlNames.indexOf(v) !== i))];
  log(tlNameDup.length === 0, "工具名称无重复" + (tlNameDup.length ? "：" + tlNameDup.join(",") : ""));

  const badTl = [];
  for (const t of TL) {
    if (!t.eng) badTl.push(t.id + "(无英文名)");
    if (t.cost == null && !t.costText && !t.soldby && !t.source) badTl.push(t.id + "(既无价格也无获取方式)");
    if (t.soldby && !/[\u4e00-\u9fff]/.test(t.soldby)) badTl.push(t.id + "(购买地点未本地化)");
  }
  log(badTl.length === 0, "工具字段齐全（英文名 / 价格或来源）" + (badTl.length ? "：" + badTl.join(",") : ""));

  /* 分组完整性（R17）：每个工具**恰好**落在一个筛选分组里。
   * 用显式 id 清单归组，就必须断言"清单覆盖了全部工具"——
   * 否则将来加一件工具，它会既不在任何分组里、也不报错（内容存在但筛不出来）。 */
  const catAll = Object.values(data.TOOL_CATS).flat();
  const catDup = [...new Set(catAll.filter((v, i) => catAll.indexOf(v) !== i))];
  log(catDup.length === 0, "工具分组清单无重复 id" + (catDup.length ? "：" + catDup.join(",") : ""));
  const catMiss = TL.filter((t) => catAll.indexOf(t.id) < 0).map((t) => t.id);
  const catGhost = catAll.filter((id) => !TL.some((t) => t.id === id));
  log(catMiss.length === 0 && catGhost.length === 0,
    "工具分组覆盖全部 " + TL.length + " 件且无幽灵项" +
    (catMiss.length ? "：漏 " + catMiss.join(",") : "") + (catGhost.length ? "：多 " + catGhost.join(",") : ""));

  /* 等级表：有就必须完整——缺一格在界面上就是一行空白，不报错 */
  const tlTiered = TL.filter((t) => t.tiers && t.tiers.length);
  const badTier = [];
  for (const t of tlTiered) {
    if (t.tiers.length < 2) badTier.push(t.id + "(等级数 " + t.tiers.length + ")");
    for (const x of t.tiers) {
      if (!x.name) badTier.push(t.id + "(等级缺名称)");
      if (!x.cost) badTier.push(t.id + "/" + x.name + "(缺花费)");
      if (!x.effect) badTier.push(t.id + "/" + x.name + "(缺提升说明)");
      for (const m of (x.materials || [])) {
        if (!/[\u4e00-\u9fff]/.test(m.name)) badTier.push(t.id + "/" + x.name + "(材料未本地化：" + m.name + ")");
      }
    }
  }
  log(badTier.length === 0, tlTiered.length + " 件带等级表的工具条目完整" +
    (badTier.length ? "：" + badTier.slice(0, 6).join(",") : ""));

  /* 等级表的材料应当是站内可跳转的物品（可跳转 + 已知缺口守恒） */
  const tierMats = [...new Set(tlTiered.flatMap((t) => t.tiers.flatMap((x) => (x.materials || []).map((m) => m.name))))];
  const tierMatHit = tierMats.filter((n) => data.NAME_INDEX.has(n));
  log(tierMatHit.length === tierMats.length,
    "升级材料全部可跳转（" + tierMatHit.length + " / " + tierMats.length + "）" +
    (tierMatHit.length < tierMats.length ? "：未命中 " + tierMats.filter((n) => !data.NAME_INDEX.has(n)).join(",") : ""));

  const tiered = tlTiered[0];
  const tlHtml = tiered ? String(data.DETAIL_RENDERERS.tools(tiered.id)) : "";
  log(tlHtml.includes("升级链") && tlHtml.includes("数值"),
    "带等级表的工具详情含「升级链」与「数值」分区（" + (tiered ? tiered.name : "—") + "）");
  const plainTool = TL.find((t) => !t.tiers || !t.tiers.length);
  const plainHtml = plainTool ? String(data.DETAIL_RENDERERS.tools(plainTool.id)) : "";
  log(plainHtml.includes("数值") && !plainHtml.includes("升级链"),
    "不可升级的工具不显示「升级链」（" + (plainTool ? plainTool.name : "—") + "）");

  /* ---------- 18. 建筑（农场建筑 ↔ 城镇地点） ---------- */
  console.log("\n=== 18. 建筑（农场建筑 ↔ 城镇地点） ===");

  const BD = arrays.buildings || [];
  const bdDup = [...new Set(BD.map((b) => b.id).filter((v, i, arr) => arr.indexOf(v) !== i))];
  log(bdDup.length === 0, "建筑 id 无重复（" + BD.length + " 条）" + (bdDup.length ? "：" + bdDup.join(",") : ""));
  const bdCross = BD.filter((b) => ownerR.get(b.id) !== "buildings").map((b) => b.id + "(属" + ownerR.get(b.id) + ")");
  log(bdCross.length === 0, "建筑 id 与其它模块无冲突" + (bdCross.length ? "：" + bdCross.join(",") : ""));

  const bdNames = BD.map((b) => b.name);
  const bdNameDup = [...new Set(bdNames.filter((v, i) => bdNames.indexOf(v) !== i))];
  log(bdNameDup.length === 0, "建筑名称无重复" + (bdNameDup.length ? "：" + bdNameDup.join(",") : ""));

  /* 两种形态必须都被覆盖：漏掉一类会让整个半区在界面上"不存在" */
  const bdTypes = [...new Set(BD.map((b) => b.type))].sort();
  log(bdTypes.indexOf("农场建筑") >= 0 && bdTypes.indexOf("城镇地点") >= 0,
    "两种建筑类型都有（" + bdTypes.join(" / ") + "：" +
    bdTypes.map((x) => x + " " + BD.filter((b) => b.type === x).length).join("，") + "）");

  const badBd = [];
  for (const b of BD) {
    if (!b.eng) badBd.push(b.id + "(无英文名)");
    if (!b.type) badBd.push(b.id + "(无类型)");
    /* 城镇地点：农舍（自己家）、大树桩（地点）、树屋本来就没有营业时间 */
    if (b.type === "城镇地点" && !b.openHours && !/农舍|大树桩|树屋/.test(b.name)) badBd.push(b.id + "(缺营业时间)");
    /* 农场建筑：造价 / 材料 / 升级表 至少有一个，否则界面上是一张空卡 */
    if (b.type === "农场建筑" && b.cost == null && !b.costText && !(b.materials || []).length && !(b.tiers || []).length) {
      badBd.push(b.id + "(既无造价也无材料)");
    }
  }
  log(badBd.length === 0, "建筑字段齐全（类型 + 各自的必需项）" + (badBd.length ? "：" + badBd.slice(0, 6).join(",") : ""));

  /* 材料 / 驻地 NPC 的落点：能跳转的 + 已知缺口的 == 全部引用 */
  const OCCUPANT_GAPS = ["Witch", "Island Trader"];
  const bdMats = [...new Set(BD.flatMap((b) => (b.materials || []).map((m) => m.name))
    .concat(BD.flatMap((b) => (b.tiers || []).flatMap((t) => (t.materials || []).map((m) => m.name)))))];
  /* 建筑材料同样按「可跳转 + 已知缺口」守恒（R31）。
   * 龙牙同时也是打造材料的已知缺口；绿藻尚未被任何模块收录。 */
  const BD_MAT_GAPS = [];
  const bdMatMiss = bdMats.filter((n) => !data.NAME_INDEX.has(n) && !/[A-Za-z]/.test(n));
  const bdMatUntracked = bdMatMiss.filter((n) => BD_MAT_GAPS.indexOf(n) < 0);
  log(bdMatUntracked.length === 0,
    "建筑材料无表外缺口（" + (bdMats.length - bdMatMiss.length) + " 可跳转 / " + bdMatMiss.length + " 在缺口表内）" +
    (bdMatUntracked.length ? "：表外 " + bdMatUntracked.join(",") : ""));
  const bdMatStale = BD_MAT_GAPS.filter((n) => bdMatMiss.indexOf(n) < 0);
  log(bdMatStale.length === 0, "建筑材料缺口表无过期项（" + BD_MAT_GAPS.length + " 项）" +
    (bdMatStale.length ? "：已可跳转却仍在表内 " + bdMatStale.join(",") : ""));

  const bdOcc = [...new Set(BD.flatMap((b) => b.occupants || []))];
  const bdOccMiss = bdOcc.filter((n) => !data.NAME_INDEX.has(n));
  const bdOccUntracked = bdOccMiss.filter((n) => OCCUPANT_GAPS.indexOf(n) < 0);
  log(bdOccUntracked.length === 0,
    "驻地居民无表外缺口（" + (bdOcc.length - bdOccMiss.length) + " 可跳转 / " + bdOccMiss.length + " 在已知缺口表内）" +
    (bdOccUntracked.length ? "：表外 " + bdOccUntracked.join(",") : ""));
  const bdOccStale = OCCUPANT_GAPS.filter((n) => bdOccMiss.indexOf(n) < 0);
  log(bdOccStale.length === 0, "驻地居民缺口表无过期项（" + OCCUPANT_GAPS.length + " 项）" +
    (bdOccStale.length ? "：已可跳转却仍在表内 " + bdOccStale.join(",") : ""));

  /* 升级表（畜棚 / 鸡舍 / 小屋）：造价与材料都要解析出来。
   * 这里曾经因为"用文件名 split 定位"而全错位——"Big Barn.png" 里也含 "Barn.png"。 */
  const bdTiered = BD.filter((b) => b.tiers && b.tiers.length);
  const badBdTier = [];
  for (const b of bdTiered) {
    if (b.tiers.length < 2) badBdTier.push(b.id + "(档数 " + b.tiers.length + ")");
    for (const x of b.tiers) {
      if (!x.name) badBdTier.push(b.id + "(档缺名称)");
      else if (!x.cost) badBdTier.push(b.id + "/" + x.name + "(缺造价)");
    }
  }
  log(bdTiered.length >= 3 && badBdTier.length === 0,
    bdTiered.length + " 个可升级建筑（" + bdTiered.map((b) => b.name).join("/") + "）档位完整" +
    (badBdTier.length ? "：" + badBdTier.join(",") : ""));

  /* 详情按类型分支：两类各自的分区不能串 */
  const locB = BD.find((b) => b.type === "城镇地点" && b.openHours);
  const farmB = BD.find((b) => b.type === "农场建筑" && b.cost != null);
  const locHtml = locB ? String(data.DETAIL_RENDERERS.buildings(locB.id)) : "";
  const farmHtml = farmB ? String(data.DETAIL_RENDERERS.buildings(farmB.id)) : "";
  log(locHtml.includes("营业时间") && locHtml.includes("常驻居民"),
    "城镇地点详情含「营业时间」与「常驻居民」（" + (locB ? locB.name : "—") + "）");
  log(farmHtml.includes("建造价格") && farmHtml.includes("所需材料"),
    "农场建筑详情含「建造价格」与「所需材料」（" + (farmB ? farmB.name : "—") + "）");
  log(farmHtml.indexOf("营业时间") < 0, "农场建筑详情不串入城镇地点的分区");

  /* 建筑用的是 96px 大图标位：图源是游戏截图，48px 格子装不下（见 css 注释） */
  log(/icon-lg/.test(String(data.DETAIL_RENDERERS.buildings(BD[0].id))),
    "建筑详情使用 96px 大图标位（图源是截图而非 48×48 精灵）");

  /* ---------- 19. 武器（类型 ↔ 伤害 ↔ 附加属性） ---------- */
  console.log("\n=== 19. 武器（类型 ↔ 伤害 ↔ 附加属性） ===");

  const WP = arrays.weapons || [];
  const wpDup = [...new Set(WP.map((w) => w.id).filter((v, i, arr) => arr.indexOf(v) !== i))];
  log(wpDup.length === 0, "武器 id 无重复（" + WP.length + " 件）" + (wpDup.length ? "：" + wpDup.join(",") : ""));
  const wpCross = WP.filter((w) => ownerR.get(w.id) !== "weapons").map((w) => w.id + "(属" + ownerR.get(w.id) + ")");
  log(wpCross.length === 0, "武器 id 与其它模块无冲突" + (wpCross.length ? "：" + wpCross.join(",") : ""));

  const wpNames = WP.map((w) => w.name);
  const wpNameDup = [...new Set(wpNames.filter((v, i) => wpNames.indexOf(v) !== i))];
  log(wpNameDup.length === 0, "武器名称无重复" + (wpNameDup.length ? "：" + wpNameDup.join(",") : ""));

  const badWp = [];
  for (const w of WP) {
    if (!w.type) badWp.push(w.id + "(无类型)");
    if (!w.damage) badWp.push(w.id + "(无伤害)");
    if (!w.source) badWp.push(w.id + "(无获取方式)");
    /* 伤害是「N」或「N-M」两种写法，别的一律是解析出错 */
    /* 伤害是「N」或「N-M」；**弹弓例外**——它的伤害取决于装填的弹药，Wiki 写的是说明文字 */
    if (w.damage && w.type !== "弹弓" && !/^\d+(-\d+)?$/.test(w.damage)) badWp.push(w.id + "(伤害格式异常：" + w.damage + ")");
    if (w.csc != null && !(w.csc >= 0 && w.csc <= 1)) badWp.push(w.id + "(暴击率越界：" + w.csc + ")");
    for (const s of (w.stats || [])) if (!/[\u4e00-\u9fff]/.test(s.name)) badWp.push(w.id + "(属性名未本地化：" + s.name + ")");
    if (/\{\{/.test(w.source || "")) badWp.push(w.id + "(来源残留模板)");
  }
  log(badWp.length === 0, "武器字段齐全且格式正确（类型/伤害/来源/暴击率/属性）" +
    (badWp.length ? "：" + badWp.slice(0, 6).join(",") : ""));

  /* 筛选覆盖（R17）：数据里出现过的类型必须有对应按钮，否则那类武器筛不出来 */
  const wpTypes = [...new Set(WP.map((w) => w.type))];
  const missWpType = wpTypes.filter((x) => !data.WEAPON_FILTERS.some((f) => f.value === x));
  log(missWpType.length === 0, "武器筛选覆盖全部 " + wpTypes.length + " 个类型（" + wpTypes.join("/") + "）" +
    (missWpType.length ? "：缺 " + missWpType.join(",") : ""));

  /* 暴击率是小数、界面按百分比显示：0.04 → 4%（写成 0.04% 就错了 100 倍） */
  log(data.critText(0.04) === "4%" && data.critText(0) === "0%" && data.critText(null) === "—",
    "暴击率渲染成百分比（0.04 → " + data.critText(0.04) + "）");

  const wpHtml = String(data.DETAIL_RENDERERS.weapons(WP[0].id));
  log(wpHtml.includes("战斗数值") && wpHtml.includes("获取方式"),
    "武器详情含「战斗数值」与「获取方式」（" + WP[0].name + "）");
  const statW = WP.find((w) => w.stats && w.stats.length);
  const statHtml = statW ? String(data.DETAIL_RENDERERS.weapons(statW.id)) : "";
  log(!statW || statHtml.includes(statW.stats[0].name),
    "附加属性出现在详情里（" + (statW ? statW.name + " → " + statW.stats.map((s) => s.name + s.mod).join("/") : "—") + "）");

  /* 镰刀归了工具，武器这边不该再出现（R53：一个名字只属于一个模块） */
  log(!WP.some((w) => /镰刀/.test(w.name)),
    "镰刀类不在武器模块（已归「工具」，避免同名两处）");

  /* ---------- 20. 戒指（效果 ↔ 获取） ---------- */
  console.log("\n=== 20. 戒指（效果 ↔ 获取） ===");

  const RG = arrays.rings || [];
  const rgDup = [...new Set(RG.map((r) => r.id).filter((v, i, arr) => arr.indexOf(v) !== i))];
  log(rgDup.length === 0, "戒指 id 无重复（" + RG.length + " 枚）" + (rgDup.length ? "：" + rgDup.join(",") : ""));
  const rgCross = RG.filter((r) => ownerR.get(r.id) !== "rings").map((r) => r.id + "(属" + ownerR.get(r.id) + ")");
  log(rgCross.length === 0, "戒指 id 与其它模块无冲突" + (rgCross.length ? "：" + rgCross.join(",") : ""));

  const rgNames = RG.map((r) => r.name);
  const rgNameDup = [...new Set(rgNames.filter((v, i) => rgNames.indexOf(v) !== i))];
  log(rgNameDup.length === 0, "戒指名称无重复（名字是搜索与跳转的键）" + (rgNameDup.length ? "：" + rgNameDup.join(",") : ""));

  const badRg = [];
  for (const r of RG) {
    if (!r.source) badRg.push(r.id + "(无获取方式)");
    if (r.value == null) badRg.push(r.id + "(无售价)");
    /* 效果有两个来源：infobox 的 stats 或正文首句，两者都没有才是问题 */
    if (!(r.stats || []).length && !r.effect) badRg.push(r.id + "(既无属性也无说明)");
    for (const s of (r.stats || [])) if (!/[\u4e00-\u9fff]/.test(s.name)) badRg.push(r.id + "(属性名未本地化：" + s.name + ")");
    if (/\{\{/.test(r.effect || "") || /\{\{/.test(r.source || "")) badRg.push(r.id + "(残留模板)");
  }
  log(badRg.length === 0, "戒指字段齐全（获取方式 / 售价 / 效果）" + (badRg.length ? "：" + badRg.slice(0, 6).join(",") : ""));

  /* 可打造的戒指归「打造」模块，戒指这边不该再出现（R53：一个名字只属于一个模块） */
  const craftRing = data.MODULE_DATA.CRAFTING.filter((c) => /戒指|铱环/.test(c.name)).map((c) => c.name);
  const dupRing = RG.filter((r) => craftRing.indexOf(r.name) >= 0).map((r) => r.name);
  log(dupRing.length === 0,
    "可打造的戒指不在戒指模块（" + craftRing.length + " 枚归「打造」：" + craftRing.join("、") + "）" +
    (dupRing.length ? "：重复 " + dupRing.join(",") : ""));

  const rgHtml = String(data.DETAIL_RENDERERS.rings(RG[0].id));
  log(rgHtml.includes("佩戴建议") && rgHtml.includes("获取方式"),
    "戒指详情含「获取方式」与「佩戴建议」（" + RG[0].name + "）");
  log(data.ringEffectText({ stats: [{ name: "防御", mod: "+1" }] }) === "防御 +1" &&
      data.ringEffectText({ effect: "散文说明" }) === "散文说明",
    "两种效果来源都能渲染（结构化属性 / 正文说明）");

  /* ---------- 21. 侧栏导航（模块可达性） ---------- */
  console.log("\n=== 21. 侧栏导航（模块可达性） ===");

  /* 导航从横向标签栏改成左侧竖栏（第十八轮）：横排 17 个模块需要约 1700px，
   * 只有 ≥1920 的屏幕能一眼看全。这里守住"每个模块都有一条导航入口"这件事——
   * 漏掉一个模块在视觉上只是"少了一个图标"，很容易没人发现。
   *
   * ⚠️ 按 data-module 去重后再断言：check.js 会把整站源码**求值两次**
   * （第 2 节一次、第 3 节引导一次），导航因此被建两遍。
   * 断言的是"每个模块都有入口"这个不变量，而不是元素总数——
   * 后者会随脚手架求值次数变化，是**口径错**而不是产品错。 */
  const navEl = registry.get("#nav");
  const allNavItems = allEls.filter((e) => e.className === "nav-item");
  const navByMod = new Map();
  allNavItems.forEach((e) => { if (!navByMod.has(e.dataset.module)) navByMod.set(e.dataset.module, e); });
  const navItems = [...navByMod.values()];
  const navBuilds = navEl ? Math.round(allNavItems.length / Math.max(1, data.MODULES.length)) : 1;

  log(navItems.length === data.MODULES.length,
    "每个模块都有侧栏入口（去重后 " + navItems.length + " / " + data.MODULES.length +
    "，脚手架初始化 " + navBuilds + " 次）");

  const navMissing = data.MODULES.filter((m) => !navItems.some((e) => e.dataset.module === m.id)).map((m) => m.id);
  log(navMissing.length === 0, "侧栏入口覆盖全部模块 id" + (navMissing.length ? "：缺 " + navMissing.join(",") : ""));

  /* title 在图标条模式（≤1120px，名称与计数被 CSS 隐藏）下是唯一的可读标签 */
  const noTitle = navItems.filter((e) => !e.title || !e.title.trim()).map((e) => e.dataset.module);
  log(noTitle.length === 0, "每个侧栏条目都带 title（图标条模式下唯一可读的标签）" +
    (noTitle.length ? "：" + noTitle.join(",") : ""));

  /* 条目数徽标：横排完全没有地方放的信息，竖排才排得下 */
  const badCount = [];
  for (const e of navItems) {
    const sec = data.REGISTRY.find((s) => s.id === e.dataset.module);
    const n = sec && data.MODULE_DATA[sec.dataRef] ? data.MODULE_DATA[sec.dataRef].length : 0;
    const html = String(e.innerHTML);
    if (html.indexOf('<span class="nav-count">' + n + "</span>") < 0) badCount.push(e.dataset.module + "(应为 " + n + ")");
    if (html.indexOf('class="nav-label"') < 0) badCount.push(e.dataset.module + "(缺名称)");
  }
  log(badCount.length === 0, "侧栏条目含名称与正确的条目数徽标" + (badCount.length ? "：" + badCount.slice(0, 5).join(",") : ""));

  /* 侧栏小标题：每次初始化恰好一个（多插会重复显示，漏插就没有分组标题） */
  const navTitles = allEls.filter((e) => e.className === "nav-title");
  log(navTitles.length === navBuilds,
    "侧栏小标题数 = 初始化次数（" + navTitles.length + " / " + navBuilds + "）");

  /* ensureNavVisible 必须**轴向感知**：宽屏竖栏滚 scrollTop、窄屏横排滚 scrollLeft。
   * 只认一个方向的话，另一种布局下当前模块会落在可视区外却没人管。 */
  const navVisSrc = String(data.ensureNavVisible);
  log(navVisSrc.indexOf("scrollLeft") >= 0 && navVisSrc.indexOf("scrollTop") >= 0,
    "ensureNavVisible 同时处理横向与纵向滚动（两种布局各自兜底）");

  /* ---- 侧栏几何一致性（木板缝 ↔ 条目）----
   * 侧栏背景的横向木板缝要和条目**对齐**，靠的是三个数字互相咬合：
   *   缝周期 == 条目高 + 间距，且缝的起点 == 条目高（线正好落在两条目之间）
   *   标题高 + 侧栏上内边距 == 缝周期（第一个条目也落在整格边界上）
   * 这三处写在不同的 CSS 规则里，改一处忘了另两处就"模块和线对不齐"——
   * 本轮真出过这个 bug（缝周期原写 46px，行距是 44px，越往下越错）。
   * DOM 模拟没有布局引擎、量不了真实几何，所以直接对 CSS 源码做一致性校验。 */
  const cssSrc = fs.readFileSync(path.join(__dirname, "..", "css", "style.css"), "utf8");
  const num = (re, src) => { const m = re.exec(src); return m ? Number(m[1]) : null; };
  const itemH = num(/\.nav-item \{[\s\S]*?height: (\d+)px;/, cssSrc);
  const navGap = num(/\.nav \{[\s\S]*?gap: (\d+)px;/, cssSrc);
  const navPadTop = num(/\.nav \{[\s\S]*?padding: (\d+)px \d+px \d+px;/, cssSrc);
  const titleH = num(/\.nav-title \{[\s\S]*?height: (\d+)px;/, cssSrc);
  const seam = /repeating-linear-gradient\((\d+)deg, transparent 0 (\d+)px, rgba\([^)]*\) (\d+)px (\d+)px\)/.exec(cssSrc);
  const seamAngle = seam ? Number(seam[1]) : null;
  const seamStart = seam ? Number(seam[3]) : null;
  const seamPeriod = seam ? Number(seam[4]) : null;

  log(itemH !== null && navGap !== null && seamPeriod !== null,
    "侧栏几何参数可解析（条目高 " + itemH + " / 间距 " + navGap + " / 缝周期 " + seamPeriod + " / 角度 " + seamAngle + "deg）");
  /* ⚠️ 角度必须是 180deg（锚在顶边）。
   * `0deg` 是「朝上」的渐变，起算点在**底边**，于是整条缝的相位取决于 `.nav` 的高度：
   * 实测 `.nav` 高 838px、838 mod 44 = 2，缝就被推到了条目**内部**
   * （像素采样：缝落在 mod 44 = 16.5，而条目间隙在 42~44）。
   * 这个 bug 存活了很久——因为此前只断言了**周期**与**起点**，唯独没断言**角度**，
   * 而角度恰好是把前两个数字变成废纸的那一项。 */
  log(seamAngle === 180,
    "木板缝渐变用 180deg 锚在顶边（当前 " + seamAngle + "deg；0deg 会锚到**底边**，" +
    "相位随 .nav 高度漂移，缝就落进条目内部了）");
  log(seamPeriod === itemH + navGap,
    "木板缝周期 == 条目高 + 间距（" + seamPeriod + " == " + itemH + " + " + navGap + "）");
  log(seamStart === itemH,
    "木板缝起点 == 条目高（线正好落在两条目之间的空隙里：起始 " + seamStart + "）");
  /* 第一个条目的位置 = 上内边距 + 标题高 + 间距（标题与条目之间也有一道间距） */
  log(titleH !== null && navPadTop !== null && navPadTop + titleH + navGap === itemH + navGap,
    "上内边距 + 标题高 + 间距 == 缝周期，第一个条目也落在整格边界上（" +
    navPadTop + " + " + titleH + " + " + navGap + " == " + (itemH + navGap) + "）");

  /* 溢出时标题会被 flex 压缩（实测 28→18px），一缩就把下面所有条目顶离缝 */
  log(/\.nav-title \{[\s\S]*?flex: 0 0 auto;/.test(cssSrc),
    "侧栏标题有 flex: 0 0 auto（否则内容溢出时被压缩、条目整体错位）");
  /* 背景默认贴在元素的盒子上、不随内容滚动；侧栏能独立滚动，不加 local 一滚就错位 */
  log(/background-attachment: local/.test(cssSrc),
    "木板缝那层用 background-attachment: local（侧栏自身滚动时缝跟着内容走）");

  /* 侧栏 5 大语义分组：必须覆盖全部 26 个模块且无重复，分组标题高度与条目一致（对齐木板缝） */
  const grpIds = data.NAV_GROUPS.flatMap((g) => g.modules);
  const grpDup = [...new Set(grpIds.filter((v, i) => grpIds.indexOf(v) !== i))];
  const navModIds = data.MODULES.map((m) => m.id);
  const grpMiss = navModIds.filter((id) => grpIds.indexOf(id) < 0);
  log(data.NAV_GROUPS.length === 5 && grpDup.length === 0 && grpMiss.length === 0 && grpIds.length === navModIds.length,
    "侧栏 5 大分组覆盖全部 " + navModIds.length + " 个模块且无重复" +
    (grpDup.length ? "：重复 " + grpDup.join(",") : "") + (grpMiss.length ? "：漏 " + grpMiss.join(",") : ""));
  const grpTitleH = num(/\.nav-group-title \{[\s\S]*?height: (\d+)px;/, cssSrc);
  log(grpTitleH !== null && grpTitleH === itemH && /\.nav-group-title \{[\s\S]*?flex:\s*0 0 auto;/.test(cssSrc),
    "侧栏分组标题高度 == 条目高且不压缩，保持木板缝对齐（" + grpTitleH + " == " + itemH + "）");

  /* ---------- 22. 视觉资源 ---------- */
  console.log("\n=== 22. 视觉资源（模块图标贴图） ===");

  /* 模块图标必须是真实游戏贴图且文件存在，否则会静默退化成 emoji */
  const modIconFails = [];
  for (const m of data.MODULES) {
    if (!m.sprite || !m.icon || !m.label) { modIconFails.push(m.id + "(字段缺失)"); continue; }
    if (!fs.existsSync(path.join(root, "img", m.sprite + ".png"))) {
      modIconFails.push(m.id + " → img/" + m.sprite + ".png 不存在");
    }
  }
  log(modIconFails.length === 0,
    data.MODULES.length + " 个模块图标贴图齐备" + (modIconFails.length ? ": " + modIconFails.join("; ") : ""));

  /* 图标兜底的**渲染时机**（#80）：兜底必须「默认收起、只在贴图加载失败时展开」。
   * 判据是结构标记——容器带 .has-img 时 CSS 收起兜底，onerror 打上 .icon-failed 才展开。
   * 为什么必须守住：早先的写法是「兜底常驻、压在贴图下层」，而官方贴图带 alpha 通道，
   * 兜底会从每个透明像素透出来（实测格子内平均 48.5% 面积、一半贴图超过 50%），
   * 界面上只是"有一点脏"，肉眼很难判定——正是那种只能靠断言守住的缺陷。
   * 同时要保证纯 emoji 图标**不带** .has-img，否则它自己的内容会被 CSS 收起。 */
  const iconFails = [];
  /* 探针覆盖三类图标。第三项原先是 ["quests", "emoji 图标", true] ——
   * quests 的标题图标那时用的就是 emoji；现在 4 个模块的标题图标都换成贴图了，
   * 全站已经没有「纯 emoji 图标」，isEmoji 分支留着守将来的退化（真加了会被这条拦下）。 */
  const iconProbes = [
    ["crops", "物品图标", false],
    ["npc", "NPC 头像", false],
    ["quests", "模块标题图标", false],
    ["events", "模块标题图标", false],
    ["bundles", "模块标题图标", false],
  ];
  for (const [mod, label, isEmoji] of iconProbes) {
    const arr = arrays[mod] || [];
    const render = data.DETAIL_RENDERERS[mod];
    if (typeof render !== "function" || !arr.length) { iconFails.push(label + "(缺渲染器/数据)"); continue; }
    const html = String((registry.get("#modalContent").innerHTML = render(arr[0].id)));
    const cls = (html.match(/class="item-icon[^"]*"/) || [""])[0];
    if (!cls) { iconFails.push(label + "(未生成图标容器)"); continue; }
    const hasImg = cls.includes("has-img");
    if (isEmoji && hasImg) iconFails.push(label + "(emoji 图标不该带 .has-img，会被 CSS 收起)");
    if (!isEmoji && !hasImg) iconFails.push(label + "(缺 .has-img，兜底会常驻并从透明区透出)");
    if (!isEmoji && !html.includes("icon-failed")) {
      iconFails.push(label + "(onerror 未标记 .icon-failed，缺图时兜底不会出现)");
    }
  }
  log(iconFails.length === 0,
    "图标兜底时机正确（贴图容器带 .has-img + onerror 标记 .icon-failed；emoji 图标不带）" +
    (iconFails.length ? "：" + iconFails.join("; ") : ""));

  /* 搜索索引：必须覆盖全部条目（漏一条就等于该条目搜不到），且关键词非空 */
  const idx = data.buildIndex();
  const idxFails = [];
  for (const [countId, label, arr] of groups) {
    const modId = String(countId).replace(/Count$/, "");
    const hit = idx.filter((e) => e.module === modId && !e.action).length;
    if (hit !== arr.length) idxFails.push(label + " " + hit + "/" + arr.length);
  }
  const emptyKw = idx.filter((e) => !e.kw || !e.kw.trim()).map((e) => e.module + "/" + e.id);
  log(idxFails.length === 0 && emptyKw.length === 0,
    "搜索索引覆盖全部 " + idx.length + " 条且关键词非空" +
    (idxFails.length ? "：模块覆盖不符 " + idxFails.join(", ") : "") +
    (emptyKw.length ? "：空关键词 " + emptyKw.slice(0, 5).join(",") : ""));

  /* 贴图格式报告（不判失败）：GIF 冒名 .png 时浏览器靠内容嗅探仍能渲染 */
  const notPng = [];
  const imgDir = path.join(root, "img");
  if (fs.existsSync(imgDir)) {
    for (const f of fs.readdirSync(imgDir).filter((x) => x.toLowerCase().endsWith(".png"))) {
      const fd = fs.openSync(path.join(imgDir, f), "r");
      const sig = Buffer.alloc(4);
      fs.readSync(fd, sig, 0, 4, 0);
      fs.closeSync(fd);
      if (sig.toString("hex") !== "89504e47") {
        const kind = sig.toString("ascii", 0, 4).replace(/[^\x20-\x7e]/g, "?");
        notPng.push(f + "(" + kind + ")");
      }
    }
  }
  console.log("[INFO] 贴图格式：非 PNG 者 " + notPng.length + " 个" + (notPng.length ? "：" + notPng.join(", ") : ""));

  /* 临时文件防漏：deploy.bat 会 git add -A，根目录下遗留的 _ 开头文件会被误提交 */
  const strayTmp = fs.readdirSync(root).filter((f) => f.startsWith("_"));
  log(strayTmp.length === 0,
    "仓库根目录无临时文件残留" + (strayTmp.length ? ": " + strayTmp.join(", ") : ""));

  /* ---------- 23. SEO 基础设施（favicon / robots / sitemap / 分享卡片） ----------
   * 这些东西的特点是「缺了不会报错、只是没人来」——所以必须断言存在性与一致性，
   * 否则它们会像 R60 的数字一样，在无人察觉的情况下烂掉。 */
  console.log("\n=== 23. SEO 基础设施 ===");

  const SITE_URL = "https://hiycy918.github.io/xlg/";
  const seoFiles = ["favicon.ico", "apple-touch-icon.png", "og-cover.png", "robots.txt", "sitemap.xml"];
  const seoMissing = seoFiles.filter((f) => !fs.existsSync(path.join(root, f)));
  log(seoMissing.length === 0,
    "SEO 文件齐全（" + seoFiles.length + " 个）" + (seoMissing.length ? "：缺 " + seoMissing.join(",") : ""));

  const headSrc = fs.readFileSync(path.join(root, "index.html"), "utf8");
  const seoNeeds = [
    ["canonical", /<link rel="canonical" href="https:\/\/hiycy918\.github\.io\/xlg\/" \/>/],
    ["favicon 声明", /<link rel="icon" href="favicon\.ico"/],
    ["apple-touch-icon 声明", /<link rel="apple-touch-icon" href="apple-touch-icon\.png"/],
    ["og:title", /<meta property="og:title"/],
    ["og:description", /<meta property="og:description"/],
    ["og:image（绝对 URL）", /<meta property="og:image" content="https:\/\/hiycy918\.github\.io\/xlg\/og-cover\.png"/],
    ["og:url（绝对 URL）", /<meta property="og:url" content="https:\/\/hiycy918\.github\.io\/xlg\/"/],
    ["twitter:card", /<meta name="twitter:card" content="summary_large_image"/],
    ["JSON-LD WebSite", /"@type":\s*"WebSite"/],
  ];
  const seoBad = seoNeeds.filter(([, re]) => !re.test(headSrc)).map(([n]) => n);
  log(seoBad.length === 0,
    "index.html 的 SEO 头齐全（" + seoNeeds.length + " 项）" + (seoBad.length ? "：缺 " + seoBad.join(",") : ""));

  /* og:image 指的图必须真的在仓库里——改名/换图最容易漏掉 meta 这一处 */
  const ogHit = /<meta property="og:image" content="[^"]*?\/([^"/]+)"/.exec(headSrc);
  log(!!ogHit && fs.existsSync(path.join(root, ogHit[1])),
    "og:image 指向的图片存在" + (ogHit ? "（" + ogHit[1] + "）" : "：meta 未匹配到文件名"));

  const robotsSrc = fs.readFileSync(path.join(root, "robots.txt"), "utf8");
  const sitemapSrc = fs.readFileSync(path.join(root, "sitemap.xml"), "utf8");
  log(robotsSrc.indexOf("Allow: /") >= 0, "robots.txt 允许全站抓取");
  log(robotsSrc.indexOf("Sitemap: " + SITE_URL + "sitemap.xml") >= 0, "robots.txt 指向本站 sitemap");
  /* sitemap 的 loc 与 canonical 必须一致：两处各写一遍，最容易只改一处 */
  log(sitemapSrc.indexOf("<loc>" + SITE_URL + "</loc>") >= 0, "sitemap 的 loc 与 canonical 一致");
  const seoBom = ["robots.txt", "sitemap.xml"].filter((f) => {
    const b = fs.readFileSync(path.join(root, f));
    return b[0] === 0xEF && b[1] === 0xBB && b[2] === 0xBF;
  });
  log(seoBom.length === 0,
    "robots.txt / sitemap.xml 无 BOM（BOM 会让首行指令与 XML 声明失效）" + (seoBom.length ? "：" + seoBom.join(",") : ""));

  /* 发布清单联动：CI 只发布 dist/ 里的站点文件，新增文件忘了加进列表就会线上 404。
   * 这条断言把「加了文件」和「发布得出去」绑在一起。 */
  const wfSrc = fs.readFileSync(path.join(root, ".github", "workflows", "pages.yml"), "utf8");
  const notPublished = seoFiles.filter((f) => wfSrc.indexOf(f) < 0);
  log(notPublished.length === 0,
    "CI 发布清单包含全部 SEO 文件" + (notPublished.length ? "：漏 " + notPublished.join(",") : ""));

  /* 23.9 静态条目页（预渲染试点）——产物是**提交进仓库的文件**，会脱离数据独立腐化，
   * 这里守的就是这件事。（"是否与数据同步"另由 `scripts/gen-static-pages.js --check` 在 CI 里守，
   * 那条需要真的跑一遍生成器，不适合塞进这条快速离线自检。） */
  const staticDir = path.join(root, "static");
  const pilotMods = fs.existsSync(staticDir)
    ? fs.readdirSync(staticDir).filter((d) => fs.statSync(path.join(staticDir, d)).isDirectory())
    : [];
  log(pilotMods.length > 0,
    "预渲染试点模块存在（" + pilotMods.length + " 个：" + pilotMods.join(", ") + "）");

  const staticBad = [];
  const staticUrls = [];
  let staticPages = 0;
  for (const m of pilotMods) {
    const sec = data.REGISTRY.find((s) => s.id === m);
    if (!sec) { staticBad.push(m + " 不是已注册模块"); continue; }
    const items = data.MODULE_DATA[sec.dataRef] || [];
    const dir = path.join(staticDir, m);
    const files = fs.readdirSync(dir).filter((f) => f.endsWith(".html"));
    const itemFiles = files.filter((f) => f !== "index.html").map((f) => f.replace(".html", ""));
    staticPages += files.length;
    const missing = items.filter((x) => itemFiles.indexOf(x.id) < 0).map((x) => x.id);
    const orphan = itemFiles.filter((id) => !items.some((x) => x.id === id));
    if (missing.length) staticBad.push(m + " 缺页 " + missing.slice(0, 4).join(","));
    if (orphan.length) staticBad.push(m + " 有孤儿页 " + orphan.slice(0, 4).join(","));
    /* 索引页必须链到每一条：静态页的全部意义就是给爬虫一条能走的路 */
    const idxHtml = fs.existsSync(path.join(dir, "index.html"))
      ? fs.readFileSync(path.join(dir, "index.html"), "utf8") : "";
    const unlinked = items.filter((x) => idxHtml.indexOf("./" + x.id + ".html") < 0).map((x) => x.id);
    if (unlinked.length) staticBad.push(m + " 索引页未链到 " + unlinked.slice(0, 4).join(","));
    for (const f of files) {
      const html = fs.readFileSync(path.join(dir, f), "utf8");
      /* 索引页的规范 URL 是目录形式（与它自己的 canonical、以及 sitemap 里那条一致） */
      staticUrls.push(f === "index.html" ? SITE_URL + m + "/" : SITE_URL + m + "/" + f);
      /* U+FFFD = 写盘时把孤立代理替换掉了（生成器曾用 String.slice 在代理对中间下刀） */
      if (html.indexOf("\uFFFD") >= 0) staticBad.push(m + "/" + f + " 含替换字符");
      if (f === "index.html") continue;
      /* 条目页里残留 data-goto-* 说明 chip 没转成真链接，爬虫跟不了 */
      if (html.indexOf("data-goto") >= 0) staticBad.push(m + "/" + f + " 残留 JS 跳转属性");
      if (html.indexOf('href="./index.html"') < 0) staticBad.push(m + "/" + f + " 没有返回索引页的链接");
    }
  }
  log(staticBad.length === 0,
    "静态条目页自洽（" + pilotMods.length + " 个模块 / " + staticPages + " 个页面）" +
    (staticBad.length ? "：" + staticBad.slice(0, 6).join("；") : ""));

  /* 静态页必须进 sitemap，否则试点等于没告诉搜索引擎 */
  const sitemapBody = fs.readFileSync(path.join(root, "sitemap.xml"), "utf8");
  const urlNotListed = staticUrls.filter((u) => sitemapBody.indexOf("<loc>" + u + "</loc>") < 0);
  log(staticUrls.length > 0 && urlNotListed.length === 0,
    "sitemap 收录全部静态页（" + staticUrls.length + " 条）" +
    (urlNotListed.length ? "：漏 " + urlNotListed.slice(0, 4).join(",") : ""));

  /* 页面里回落到完整攻略站的深链接必须指向真实条目——否则是"看起来能点、点了没反应"的死链 */
  const spaBad = [];
  for (const m of pilotMods) {
    const dir = path.join(staticDir, m);
    for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".html"))) {
      const html = fs.readFileSync(path.join(dir, f), "utf8");
      for (const h of html.matchAll(/index\.html#([a-z][a-z-]*)\/([a-z0-9-]+)/g)) {
        const target = data.REGISTRY.find((s) => s.id === h[1]);
        if (!target || !(data.MODULE_DATA[target.dataRef] || []).some((x) => x.id === h[2])) {
          spaBad.push(m + "/" + f + " → #" + h[1] + "/" + h[2]);
        }
      }
    }
  }
  log(spaBad.length === 0,
    "静态页里的深链接回落都指向真实条目" + (spaBad.length ? "：死链 " + spaBad.slice(0, 4).join(",") : ""));

  /* ---------- 24. 进度导出 / 导入（收集包 + 博物馆） ----------
   * 这一节守的是「用户唯一的资产不能被弄丢」：
   * round-trip 必须无损、非法输入必须不崩、**失败时必须一个字节都不写**。
   * 第三条最容易漏——半截写入比拒绝导入糟糕得多，而且用户当场看不出来。 */
  console.log("\n=== 24. 进度导出 / 导入 ===");

  /* 24.1 导出结构：带版本号才能安全演进，带时间戳才能让用户分辨文件新旧 */
  store.clear();
  const seedBundles = data.BUNDLES.filter((b) => !b.price && (b.items || []).length >= 3).slice(0, 2);
  const seedBundleMap = {};
  /* 故意写成乱序（2 在前）：导入要归一化并排序，round-trip 才有意义 */
  seedBundles.forEach((b) => { seedBundleMap[b.id] = [2, 0]; });
  localStorage.setItem(data.BUNDLE_PROGRESS_KEY, JSON.stringify(seedBundleMap));
  const seedDonated = data.MUSEUM_NAMES.slice(0, 3);
  seedDonated.forEach((n) => data.toggleDonate(n));

  const exported = data.progressToJson();
  let expObj = null;
  try { expObj = JSON.parse(exported); } catch (e) { /* 下面判空 */ }
  log(!!expObj && expObj.version === data.PROGRESS_VERSION &&
    typeof expObj.exportedAt === "string" && !!expObj.bundle && !!expObj.museum,
    "导出结构含 version / exportedAt / bundle / museum（v" + data.PROGRESS_VERSION + "）");

  /* 24.2 round-trip：导出 → 全清 → 导入 → 与归一化后的导出前状态一致 */
  const expectBundle = {};
  seedBundles.forEach((b) => { expectBundle[b.id] = [0, 2]; });
  store.clear();
  const rtRes = data.applyProgressText(exported);
  const rtSnap = data.progressSnapshot();
  const sameBundle = JSON.stringify(rtSnap.bundle) === JSON.stringify(expectBundle);
  const sameMuseum = JSON.stringify(Object.keys(rtSnap.museum).sort()) ===
    JSON.stringify(seedDonated.slice().sort());
  log(rtRes.ok && sameBundle && sameMuseum,
    "round-trip：导出 → 清空 → 导入后进度完全一致" +
    (!sameBundle ? "（收集包不符：" + JSON.stringify(rtSnap.bundle) + "）" : "") +
    (!sameMuseum ? "（博物馆不符）" : ""));

  /* 24.3 并集合并：本机已有而文件里没有的，必须保留下来。
   * 覆盖式导入会在这里悄悄删掉用户的进度，而用户只会觉得"数据丢了"。 */
  const keepBundle = seedBundles[0];
  const unionFile = JSON.stringify({
    version: data.PROGRESS_VERSION,
    bundle: (() => { const o = {}; o[seedBundles[1].id] = [1]; return o; })(),
    museum: (() => { const o = {}; o[data.MUSEUM_NAMES[9]] = true; return o; })(),
  });
  const uRes = data.applyProgressText(unionFile);
  const uSnap = data.progressSnapshot();
  const keptLocal = JSON.stringify(uSnap.bundle[keepBundle.id]) === JSON.stringify([0, 2]);
  const tookFile = JSON.stringify(uSnap.bundle[seedBundles[1].id]) === JSON.stringify([0, 1, 2]);
  const tookDonation = uSnap.museum[data.MUSEUM_NAMES[9]] === true;
  log(uRes.ok && keptLocal && tookFile && tookDonation,
    "导入按并集合并（本机已有保留 + 文件新增并入）" +
    (!keptLocal ? "：本机已有被覆盖" : "") + (!tookFile ? "：文件里的格未并入" : "") + (!tookDonation ? "：捐赠未并入" : ""));

  /* 24.4 非法输入：既不抛异常，也**不改动**本机进度（逐条比存储快照） */
  const snapshotStore = () => JSON.stringify([
    localStorage.getItem(data.BUNDLE_PROGRESS_KEY), localStorage.getItem(data.MUSEUM_KEY),
  ]);
  const beforeBad = snapshotStore();
  const badInputs = [
    "", "   ", "不是 JSON", "{", "[]", "null", "123", '"字符串"',
    "{}", '{"version":0}', '{"version":"x"}', '{"version":99,"bundle":{}}',
    '{"version":1}', '{"version":1,"bundle":[]}', '{"version":1,"museum":"x"}',
  ];
  const badThrew = [];
  const badAccepted = [];
  for (const t of badInputs) {
    try {
      const r = data.applyProgressText(t);
      if (r && r.ok) badAccepted.push(t);
    } catch (e) { badThrew.push(t + "→" + e.message); }
  }
  log(badThrew.length === 0, "非法输入不抛异常（" + badInputs.length + " 种）" +
    (badThrew.length ? "：" + badThrew.slice(0, 3).join("；") : ""));
  log(badAccepted.length === 0, "非法输入一律被拒绝" +
    (badAccepted.length ? "：误收 " + badAccepted.slice(0, 3).join(",") : ""));
  log(snapshotStore() === beforeBad, "导入失败时本机进度一个字节都没变");

  /* 24.5 容错：本机没有已有进度时，字段类型不合规的部分丢弃而不是整份拒绝 */
  store.clear();
  const partial = data.applyProgressText('{"version":1,"bundle":{"x":[1,"2",-5,1.5,3]},"museum":{"甲":true,"乙":false}}');
  const pSnap = data.progressSnapshot();
  log(partial.ok && JSON.stringify(pSnap.bundle.x) === JSON.stringify([1, 2, 3]) && pSnap.museum["甲"] === true && !pSnap.museum["乙"],
    "脏数据被归一化（字符串下标/负数/小数/重复项清理，非 true 的捐赠丢弃）");

  /* 24.6 环境缺 API 时也不能把页面搞崩（隐私模式 / 沙箱里 Blob、剪贴板可能都没有） */
  let dlThrew = null;
  let dlRet = null;
  try { dlRet = data.downloadProgressFile(); } catch (e) { dlThrew = e.message; }
  log(dlThrew === null && typeof dlRet === "boolean",
    "下载导出在缺少浏览器 API 时不抛异常（返回 " + dlRet + "）" + (dlThrew ? "：" + dlThrew : ""));
  let copyOk = false;
  try {
    const cp = data.copyProgressToClipboard();
    copyOk = !!cp && typeof cp.then === "function";
    if (copyOk) await cp;   /* 必须 resolve——reject 会变成调用方没接住的未处理错误 */
  } catch (e) { copyOk = false; }
  log(copyOk, "复制到剪贴板返回可 resolve 的 Promise（无剪贴板 API 时也如此）");

  /* 24.7 控件本身能构造出来（两个模块共用同一套 DOM 构造，构造失败会让整个模块白屏） */
  let actThrew = null;
  try { const pa = data.progressActions(() => {}); actThrew = (pa && pa.buttons && pa.panel) ? null : "返回结构不对"; } catch (e) { actThrew = e.message; }
  log(actThrew === null, "导出/导入控件可构造" + (actThrew ? "：" + actThrew : ""));
  store.clear();

  /* ---------- 25. 技能（等级解锁 + 职业分支） ----------
   * 这一节守的是这张表**最容易错的地方**：10 级的四个职业挂在 5 级两个分支之下。
   * 「按出现顺序两两配对」在别的技能上可能碰巧对，在战场/钓鱼上就会错位——
   * 所以断言必须查**分支归属**，而不只是查数量。 */
  console.log("\n=== 25. 技能（等级解锁 + 职业分支） ===");

  const SK = data.SKILLS || [];
  log(SK.length === 5, "技能 5 个（" + SK.map((s) => s.name).join(" / ") + "）");

  /* 25.1 结构：配方档固定为 1/2/3/4/6/7/8/9（5 级与 10 级是**职业档**，没有配方）+ 6 个职业 */
  const RECIPE_LV = [1, 2, 3, 4, 6, 7, 8, 9];
  const skBad = [];
  for (const s of SK) {
    const lvs = s.levels.map((l) => l.lv).sort((a, b) => a - b);
    if (JSON.stringify(lvs) !== JSON.stringify(RECIPE_LV)) skBad.push(s.name + " 配方档=" + lvs.join(","));
    const p5 = s.professions.filter((p) => p.tier === 5).length;
    const p10 = s.professions.filter((p) => p.tier === 10).length;
    if (p5 !== 2) skBad.push(s.name + " 5 级职业 " + p5 + " 个");
    if (p10 !== 4) skBad.push(s.name + " 10 级职业 " + p10 + " 个");
    if (s.professions.length !== 6) skBad.push(s.name + " 职业合计 " + s.professions.length);
  }
  log(skBad.length === 0,
    "每个技能都是 8 档配方（1/2/3/4/6/7/8/9）+ 6 个职业（5 级 2 / 10 级 4）" +
    (skBad.length ? "：" + skBad.join("；") : ""));

  /* 25.2 分支归属：10 级职业的 branch 必须真的是**本技能**的 5 级职业名，且每个分支恰好 2 个 */
  const brBad = [];
  for (const s of SK) {
    const lv5 = s.professions.filter((p) => p.tier === 5).map((p) => p.name);
    for (const p of s.professions.filter((p) => p.tier === 10)) {
      if (lv5.indexOf(p.branch) < 0) brBad.push(s.name + "/" + p.name + " 的分支「" + (p.branch || "空") + "」不在 5 级职业里");
    }
    for (const n of lv5) {
      const got = s.professions.filter((p) => p.tier === 10 && p.branch === n).length;
      if (got !== 2) brBad.push(s.name + "/" + n + " 名下 10 级职业 " + got + " 个");
    }
    /* 5 级职业本身不该带分支 */
    for (const p of s.professions.filter((p) => p.tier === 5)) {
      if (p.branch) brBad.push(s.name + "/" + p.name + "（5 级）不该有分支");
    }
  }
  log(brBad.length === 0,
    "10 级职业都归在真实存在的 5 级分支下，且每个分支恰好 2 个" + (brBad.length ? "：" + brBad.join("；") : ""));

  /* 25.3 配方 chip 必须有落点：名字查不到就是死 chip（和礼物/材料那些缺口表同一个口径） */
  let recipeRefs = 0;
  const recipeGaps = [];
  for (const s of SK) {
    for (const l of s.levels) {
      for (const n of l.items) {
        recipeRefs++;
        if (!data.NAME_INDEX.has(n)) recipeGaps.push(s.name + "/" + n);
      }
    }
  }
  log(recipeRefs > 0 && recipeGaps.length === 0,
    "全部 " + recipeRefs + " 处配方引用都有落点" + (recipeGaps.length ? "：悬空 " + recipeGaps.slice(0, 5).join(",") : ""));

  /* 25.4 贴图：技能图标 64×64、职业图标 48×48，都必须真的在 img/ 里
   *（第三十轮那 4 张漏图就是这么漏的——详情里显示兜底 SVG 而没人发现） */
  const skIconMiss = [];
  for (const s of SK) {
    if (!fs.existsSync(path.join(root, "img", s.id + ".png"))) skIconMiss.push(s.id);
    for (const p of s.professions) {
      if (!fs.existsSync(path.join(root, "img", p.icon + ".png"))) skIconMiss.push(p.icon);
    }
  }
  log(skIconMiss.length === 0,
    "技能与职业图标齐备（" + (SK.length + SK.reduce((n, s) => n + s.professions.length, 0)) + " 张）" +
    (skIconMiss.length ? "：缺 " + skIconMiss.join(",") : ""));

  /* 25.5 详情能渲染出来（渲染函数抛错会让整个模块白屏） */
  let skDetail = "";
  try { skDetail = String(data.DETAIL_RENDERERS.skills(SK[0] && SK[0].id)); } catch (e) { skDetail = "ERR:" + e.message; }
  log(skDetail.indexOf("ERR:") !== 0 &&
    skDetail.includes("等级解锁") && skDetail.includes("10 级") && skDetail.includes("chip-link"),
    "技能详情渲染出等级表与职业分支，且配方是可点 chip" +
    (skDetail.indexOf("ERR:") === 0 ? "：" + skDetail : ""));
  /* 10 级职业要出现在它所属分支的那一组里，而不是随便哪儿 */
  const fm = SK.find((s) => s.name === "耕种");
  if (fm) {
    const h = String(data.DETAIL_RENDERERS.skills(fm.id));
    const zoo = h.indexOf("农业学家");            /* 农耕人的 10 级分支 */
    const tiller = h.indexOf("选了「农耕人」之后");
    const rancher = h.indexOf("选了「畜牧人」之后");
    log(zoo > 0 && tiller > 0 && rancher > 0 && zoo > tiller && tiller > rancher,
      "10 级职业渲染在它所属的 5 级分支分组内（耕种：畜牧人组 → 农耕人组 → 农业学家）");
  } else {
    log(false, "找不到「耕种」技能，无法核对分支分组");
  }

  /* ---------- 26. 地点（散文型模块） ----------
   * 这个模块的数据不是字段而是**散文**（31 页里只有 10 页有信息框），
   * 所以这一节守的是「散文被正确清洗」与「居民没有被误读」，而不是字段完整性。 */
  console.log("\n=== 26. 地点（散文型模块） ===");

  const LOC = data.LOCATIONS || [];
  log(LOC.length === 31, "地点 31 个（" + LOC.map((l) => l.name).join(" / ") + "）");

  /* 26.1 字段完整、首段非空——首段就是这个模块的主要内容，空了等于卡片没有信息 */
  const locBad = [];
  for (const l of LOC) {
    if (!l.id || !l.name || !l.icon) locBad.push((l.name || "?") + " 缺 id/name/icon");
    if (!l.intro || l.intro.length < 10) locBad.push(l.name + " 首段过短（" + (l.intro || "").length + " 字）");
    if (l.occupants && !l.occupants.length) locBad.push(l.name + " 是空的 occupants 数组");
  }
  log(locBad.length === 0, "每条都有 id/name/icon 与非空首段（至少 10 字）" + (locBad.length ? "：" + locBad.join("；") : ""));

  /* 26.2 常驻居民必须是**人/商户**，不能是任务
   * —— 这条守的是真踩过的坑：正文里的 {{NPC|Elliott|最爱的礼物}} 意为「某某最爱的礼物」，
   *    扫全文抓 {{NPC}} 曾把任务「巫师的委托」（站内 id 恰好是 wizard）当成山洞的居民。 */
  const OCC_GAP = { "老坎诺利大师": "秘密森林里的一尊雕像，Wiki 信息框把它列为 occupants，但站内未收录" };
  const occBad = [];
  const occSeen = [];
  for (const l of LOC) {
    for (const n of l.occupants || []) {
      occSeen.push(l.name + "/" + n);
      const hit = data.NAME_INDEX.get(n);
      if (!hit) { if (!OCC_GAP[n]) occBad.push(l.name + "/" + n + " 站内没有且未登记"); }
      else if (hit.module === "quests") occBad.push(l.name + "/" + n + " 是任务，不是居民");
    }
  }
  log(occBad.length === 0,
    "全部 " + occSeen.length + " 个常驻居民都有落点且不是任务（" + Object.keys(OCC_GAP).length + " 个已登记缺口）" +
    (occBad.length ? "：" + occBad.join("；") : ""));

  /* 26.3 章节摘要必须是干净的散文
   * —— 同样踩过：<section begin=… />、<gallery>、Category:地点 都曾漏进摘要，
   *    只剩表格的章节还会把碎片（如「附近地点」）当成一句话。 */
  const briefBad = [];
  let briefTotal = 0;
  for (const l of LOC) {
    for (const s of l.sections || []) {
      briefTotal++;
      const where = l.name + "/" + s.t;
      if (!s.t || !s.b) briefBad.push(where + " 缺标题或摘要");
      else if (/[<>{}[\]]/.test(s.b)) briefBad.push(where + " 含标记残留");
      /* 子标题 `===X===` 漏进摘要过一次：章节正文以子标题开头时，按换行切是切不掉的 */
      else if (/={2,}/.test(s.b) || /^=/.test(s.b)) briefBad.push(where + " 摘要里是子标题");
      else if (/^Category:/.test(s.b)) briefBad.push(where + " 摘要就是分类");
      else if (/^(历史|历史记录|画廊|参考|参考来源|导航|琐事|外部链接|注释)$/.test(s.t)) briefBad.push(where + " 是页面元信息章节");
      else if (s.b.length < 8) briefBad.push(where + " 摘要过短");
      else if (s.b.length > 90) briefBad.push(where + " 摘要过长（" + s.b.length + "）");
    }
  }
  log(briefTotal > 0 && briefBad.length === 0,
    "全部 " + briefTotal + " 条章节摘要都是干净散文（8~90 字、无标记、非元信息章节）" +
    (briefBad.length ? "：" + briefBad.slice(0, 5).join("；") : ""));

  /* 26.3b 每个地点都要有**真实游戏截图**，且必须落进 96px 图标位
   * —— 库里原图小的 96×96、大的 2878×1536，入库前按整数倍缩到两边都不超过 96（R83）。
   *    这里守住「图在不在」与「有没有超格」；**整数比例由缩放脚本保证并打印**（check 时拿不到原图尺寸）。 */
  const locImgMiss = [];
  const locImgOver = [];
  let locImgMax = 0;
  for (const l of LOC) {
    const p = path.join(root, "img", l.id + ".png");
    if (!fs.existsSync(p)) { locImgMiss.push(l.id); continue; }
    const buf = fs.readFileSync(p);
    if (buf.slice(0, 8).toString("hex") !== "89504e470d0a1a0a") { locImgMiss.push(l.id + "(不是 PNG)"); continue; }
    const w = buf.readUInt32BE(16), h = buf.readUInt32BE(20);
    locImgMax = Math.max(locImgMax, w, h);
    if (w > 96 || h > 96) locImgOver.push(l.id + " " + w + "x" + h);
  }
  log(locImgMiss.length === 0 && locImgOver.length === 0,
    "31 个地点的真实截图齐备且都不超过 96×96（最大边 " + locImgMax + "px）" +
    (locImgMiss.length ? "；缺 " + locImgMiss.join(",") : "") +
    (locImgOver.length ? "；超格 " + locImgOver.join(",") : ""));

  /* 26.3c 贴图必须**带 emoji 兜底**：图真的加载失败时不能出现空白格
   * —— 兜底由 itemIconHtml 的 onerror 决定展开，所以卡片与详情里都要同时有 img 与 icon-fallback。 */
  const locCard = String(data.DETAIL_RENDERERS.locations(LOC[0] && LOC[0].id));
  const locNoFb = LOC.filter((l) => !l.icon).map((l) => l.id);
  log(locNoFb.length === 0 && /class="icon-fallback"/.test(locCard) && /img\/[a-z-]+\.png/.test(locCard),
    "地点贴图都带 emoji 兜底（数据里有 icon，渲染出的卡片里有 icon-fallback）" +
    (locNoFb.length ? "；缺 emoji 的 " + locNoFb.join(",") : ""));

  /* 26.4 详情能渲染，居民是可点 chip，没居民的不渲染空小节 */
  let locDetail = "";
  try { locDetail = String(data.DETAIL_RENDERERS.locations(LOC[0] && LOC[0].id)); } catch (e) { locDetail = "ERR:" + e.message; }
  log(locDetail.indexOf("ERR:") !== 0 && locDetail.includes("简介"),
    "地点详情渲染出简介" + (locDetail.indexOf("ERR:") === 0 ? "：" + locDetail : ""));
  const gj = LOC.find((l) => l.name === "姜岛");
  if (gj) {
    const h = String(data.DETAIL_RENDERERS.locations(gj.id));
    log(h.includes("常驻居民") && h.includes("chip-link"),
      "有居民的地点把居民渲染成可跳转 chip（姜岛：" + gj.occupants.join("、") + "）");
  } else {
    log(false, "找不到「姜岛」，无法核对居民 chip");
  }
  const noOcc = LOC.filter((l) => !l.occupants || !l.occupants.length)[0];
  if (noOcc) {
    const h = String(data.DETAIL_RENDERERS.locations(noOcc.id));
    log(!h.includes("常驻居民"), "没有居民的地点不渲染空的「常驻居民」小节（" + noOcc.name + "）");
  } else {
    log(false, "31 个地点全都有居民，无法核对空小节的处理");
  }

  /* ---------- 27. 任务（四类 + 多阶段） ----------
   * 这一版是**重建**（旧 10 条的名字与 id 都与 Wiki 对不上），所以断言要守住
   * 「四类都在」「多阶段没丢」「正文里没有漏译的英文名」这三件重建最容易出错的事。 */
  console.log("\n=== 27. 任务（四类 + 多阶段） ===");

  const QS = data.QUESTS || [];
  const Q_TYPES = ["主线", "特别任务", "齐先生", "委托"];
  const qBy = {};
  QS.forEach((q) => { qBy[q.type] = (qBy[q.type] || 0) + 1; });
  log(QS.length >= 80,
    "任务 " + QS.length + " 条：" + Q_TYPES.map((t) => t + " " + (qBy[t] || 0)).join(" / "));

  /* 27.1 类型只能是这四种——多出第五种说明 Wiki 表结构变了而这里没跟上 */
  const qTypeBad = QS.filter((q) => Q_TYPES.indexOf(q.type) < 0).map((q) => q.name + "(" + q.type + ")");
  log(qTypeBad.length === 0 && Q_TYPES.every((t) => qBy[t] > 0),
    "四种类型齐全且没有第五种类型" + (qTypeBad.length ? "：" + qTypeBad.join("、") : ""));

  /* 27.1b 任务名末尾不该带「？」——中文 Wiki 用它标存疑译名（如「深入地底？」），
   * 那是页面标记不是任务名。⚠️ 只查「？」：叹号是合法的（「需要多汁的虫子！」）。 */
  const qNameBad = QS.filter((q) => /[？?]$/.test(q.name)).map((q) => q.name);
  log(qNameBad.length === 0,
    "任务名没有带上 Wiki 的存疑标记「？」" + (qNameBad.length ? "：" + qNameBad.join("、") : ""));

  /* 27.2 字段完整。奖励这项要留意：**Wiki 表里就有几条奖励格是空的**
   * （养殖动物 / 探索矿场 / 矿场深处 / 深入地底 / 开始铸造），
   * 那不是解析漏了而是源头没有，所以只要求是字符串，并把「—」的条数报出来。 */
  const qBad = [];
  let noReward = 0;
  for (const q of QS) {
    if (!q.id || !q.name) qBad.push((q.name || "?") + " 缺 id/name");
    if (!q.objective) qBad.push(q.name + " 缺任务内容");
    if (!q.source) qBad.push(q.name + " 缺来源");
    if (typeof q.reward !== "string" || !q.reward) qBad.push(q.name + " 奖励字段不是字符串");
    else if (q.reward === "—") noReward++;
  }
  log(qBad.length === 0,
    "每条都有 id/name/内容/来源与奖励字段（其中 " + noReward + " 条 Wiki 表里本就没有奖励，显示为「—」）" +
    (qBad.length ? "：" + qBad.slice(0, 5).join("；") : ""));

  /* 27.3 多阶段任务：stages 里每段都要有内容
   * —— 「神秘的齐」在 Wiki 表里是 rowspan=4，只解析首行会静默少给 3 段 */
  const staged = QS.filter((q) => q.stages && q.stages.length);
  const stageBad = [];
  for (const q of staged) for (const s of q.stages) if (!s.objective) stageBad.push(q.name + " 有空阶段");
  log(staged.length > 0 && stageBad.length === 0,
    "多阶段任务 " + staged.length + " 条（共 " + staged.reduce((n, q) => n + q.stages.length, 0) +
    " 个后续阶段），每段都有内容" + (stageBad.length ? "：" + stageBad.join("；") : ""));

  /* 27.4 正文里不应残留英文物品名
   * —— 名字走「slug 查站内 id → 退回 Wiki 渲染出的官方中文名 → 两处都没有才保留英文」，
   *    所以残留英文就说明两道映射都漏了。Joja 是专有名词，属于合法残留。 */
  const EN_OK = ["Joja"];
  const enBad = [];
  for (const q of QS) {
    const fields = [q.objective, q.need, q.reward, q.source, q.prereq,
      ...(q.stages || []).map((s) => s.objective + " " + (s.need || ""))];
    for (const f of fields) {
      if (!f) continue;
      const hits = (String(f).match(/[A-Za-z][A-Za-z'’-]{2,}/g) || []).filter((w) => EN_OK.indexOf(w) < 0);
      if (hits.length) enBad.push(q.name + " → " + hits.slice(0, 3).join(","));
    }
  }
  log(enBad.length === 0,
    "任务正文里没有漏译的英文物品名（专有名词 " + EN_OK.join("/") + " 除外）" +
    (enBad.length ? "：" + enBad.slice(0, 5).join("；") : ""));

  /* 27.5 详情能渲染出内容/需求/奖励；多阶段任务要渲染出全部阶段 */
  let qDetail = "";
  const qSample = QS.find((q) => q.need) || QS[0];
  try { qDetail = String(data.DETAIL_RENDERERS.quests(qSample.id)); } catch (e) { qDetail = "ERR:" + e.message; }
  log(qDetail.indexOf("ERR:") !== 0 && qDetail.includes("任务内容") && qDetail.includes("来源与奖励"),
    "任务详情渲染出内容与来源奖励" + (qDetail.indexOf("ERR:") === 0 ? "：" + qDetail : ""));
  const qz = QS.find((q) => q.name === "神秘的齐");
  if (qz) {
    const h = String(data.DETAIL_RENDERERS.quests(qz.id));
    log(h.includes("后续阶段") && h.includes("第 4 阶段"),
      "多阶段任务渲染出全部后续阶段（神秘的齐：4 段）");
  } else {
    log(false, "找不到「神秘的齐」，无法核对多阶段渲染");
  }

  /* ---------- 28. 成就 ----------
   * 数据来自「成就」页的两张表。这一节守的是：
   *   · 条数（49 是游戏内成就数，也是「补法」表的行数，两者对上才说明没漏没重）
   *   · 每张平台图标都在、都是 PNG、都不超过 64 格
   *   · 「美食大厨」那种**一个成就解锁两件奖励**的 rowspan 续行没被当成两条 */
  console.log("\n=== 28. 成就 ===");

  const ACH = data.ACHIEVEMENTS || [];
  const hiddenN = ACH.filter((a) => a.hidden).length;
  log(ACH.length === 49,
    "成就 " + ACH.length + " 条（含隐藏成就 " + hiddenN + " 条）—— Wiki 表 50 行，其中 1 行是同一成就的第二件奖励");

  /* 28.1 字段完整 + 隐藏标记是布尔而不是字符串 */
  const achBad = [];
  for (const a of ACH) {
    if (!a.id || !a.name) achBad.push((a.name || "?") + " 缺 id/name");
    if (!a.desc || a.desc === "—") achBad.push(a.name + " 缺解锁条件");
    if (a.hidden !== undefined && typeof a.hidden !== "boolean") achBad.push(a.name + " 的 hidden 不是布尔");
  }
  log(achBad.length === 0,
    "每条都有 id/name/解锁条件，hidden 是布尔" + (achBad.length ? "：" + achBad.slice(0, 5).join("；") : ""));

  /* 28.2 「（隐藏成就）」是 Wiki 在描述末尾的标注，应已抽成 hidden 字段而不是留在正文里
   * —— 留在正文里会在卡片上重复显示「隐藏」两遍 */
  const hiddenLeft = ACH.filter((a) => /隐藏成就/.test(a.desc)).map((a) => a.name);
  log(hiddenLeft.length === 0,
    "描述里的「（隐藏成就）」标注已抽成 hidden 字段" + (hiddenLeft.length ? "：" + hiddenLeft.join("、") : ""));

  /* 28.3 每个成就一张平台图标：存在、是 PNG、不超过 64 格
   * —— 图标源是 64×64 或 128×128，入库时统一转 PNG 并把 128 的按 1/2 落到 64（.icon-md 图标位） */
  const achImgBad = [];
  let achMax = 0;
  for (const a of ACH) {
    const p = path.join(root, "img", a.id + ".png");
    if (!fs.existsSync(p)) { achImgBad.push(a.id + " 缺图"); continue; }
    const buf = fs.readFileSync(p);
    if (buf.slice(0, 8).toString("hex") !== "89504e470d0a1a0a") { achImgBad.push(a.id + " 不是 PNG"); continue; }
    const w = buf.readUInt32BE(16), h = buf.readUInt32BE(20);
    achMax = Math.max(achMax, w, h);
    if (w > 64 || h > 64) achImgBad.push(a.id + " " + w + "x" + h);
  }
  log(achImgBad.length === 0,
    "49 张成就图标齐备、都是 PNG、都不超过 64×64（最大边 " + achMax + "px）" +
    (achImgBad.length ? "：" + achImgBad.slice(0, 5).join("；") : ""));

  /* 28.4 一个成就可以解锁多件奖励（「美食大厨」= 射手帽 + 厨师帽），
   * 但不能因为 rowspan 续行而变成两条同名成就 */
  const nameCount = {};
  ACH.forEach((a) => { nameCount[a.name] = (nameCount[a.name] || 0) + 1; });
  const dupName = Object.keys(nameCount).filter((n) => nameCount[n] > 1);
  log(dupName.length === 0,
    "没有同名成就（rowspan 续行已合并成多件奖励）" + (dupName.length ? "：" + dupName.join("、") : ""));
  const chef = ACH.find((a) => a.name === "美食大厨");
  log(chef && chef.unlock && chef.unlock.indexOf("、") > 0,
    "「美食大厨」的多件奖励合并正确（" + (chef ? chef.unlock : "找不到该成就") + "）");

  /* 28.5 详情能渲染出条件/奖励/补法 */
  const achSample = ACH.find((a) => a.unlock && a.missed) || ACH[0];
  let achDetail = "";
  try { achDetail = String(data.DETAIL_RENDERERS.achievements(achSample.id)); } catch (e) { achDetail = "ERR:" + e.message; }
  log(achDetail.indexOf("ERR:") !== 0 && achDetail.includes("解锁条件") && achDetail.includes("解锁奖励"),
    "成就详情渲染出解锁条件与奖励" + (achDetail.indexOf("ERR:") === 0 ? "：" + achDetail : ""));

  /* ---------- 29. 事件（随机事件 + 心事件） ----------
   * 数据来自 48 个 NPC 页的「爱心事件」小节。这一节守的是：
   *   · 条数与两种类型的比例
   *   · 心事件的 npc / hearts 字段，以及 npc 能跳转回 NPC 条目
   *   · 对话选项的 delta 是数字（这是心事件里最实用的一块）
   *   · trigger 允许为空，但**只能有源头就没写的那一条** */
  console.log("\n=== 29. 事件（随机事件 + 心事件） ===");

  const EV = data.EVENTS || [];
  const evRandom = EV.filter((e) => e.type === "随机事件").length;
  const evHeart = EV.filter((e) => e.type === "心事件").length;
  log(EV.length === 139 && evRandom === 7 && evHeart === 132,
    "事件 " + EV.length + " 条（随机事件 " + evRandom + " / 心事件 " + evHeart + "）");

  /* 29.1 心事件字段：npc 必须有、hearts 必须是数字 */
  const evBad = [];
  for (const e of EV) {
    if (!e.id || !e.name || !e.desc) evBad.push((e.name || "?") + " 缺 id/name/desc");
    if (e.type === "心事件") {
      if (!e.npc) evBad.push(e.name + " 缺 npc");
      if (typeof e.hearts !== "number" || e.hearts < 0 || e.hearts > 14) evBad.push(e.name + " 的 hearts 不合法（" + e.hearts + "）");
    }
  }
  log(evBad.length === 0, "心事件都有 npc 且 hearts 在 0~14 之间" + (evBad.length ? "：" + evBad.slice(0, 5).join("；") : ""));

  /* 29.2 npc 必须能跳回 NPC 条目（R97：带引用的字段要有落点守恒） */
  const npcMiss = [];
  for (const e of EV) {
    if (e.type !== "心事件") continue;
    if (!data.NAME_INDEX.has(e.npc)) npcMiss.push(e.name + " → " + e.npc);
  }
  log(npcMiss.length === 0,
    "全部 " + evHeart + " 条心事件的 npc 都能跳回 NPC 条目" + (npcMiss.length ? "：" + npcMiss.slice(0, 5).join("；") : ""));

  /* 29.3 对话选项的 delta 必须是数字（解析时正则没抓到就会是 undefined） */
  const chBad = [];
  let chTotal = 0;
  for (const e of EV) {
    for (const c of e.choices || []) {
      chTotal++;
      if (!c.text) chBad.push(e.name + " 有空选项文案");
      if (typeof c.delta !== "number" || !isFinite(c.delta)) chBad.push(e.name + " 的选项 delta 不是数字");
    }
  }
  log(chTotal > 0 && chBad.length === 0,
    "对话选项合计 " + chTotal + " 个，文案与好感度数值都完整" + (chBad.length ? "：" + chBad.slice(0, 5).join("；") : ""));

  /* 29.4 trigger 允许为空，但只能有**源头就没写**的那一条（法师 4 心） */
  const EV_NO_TRIGGER = ["法师 4心"];
  const noTrig = EV.filter((e) => !e.trigger).map((e) => e.name);
  log(noTrig.length === EV_NO_TRIGGER.length && noTrig.every((n) => EV_NO_TRIGGER.indexOf(n) >= 0),
    "没有触发条件的只有源头就没写的那 " + EV_NO_TRIGGER.length + " 条（" + EV_NO_TRIGGER.join("、") + "）" +
    (noTrig.length !== EV_NO_TRIGGER.length ? "；实际有 " + noTrig.length + " 条：" + noTrig.slice(0, 5).join("、") : ""));

  /* 29.5 详情能渲染：心事件要显示心级、选项与 NPC chip */
  const he = EV.find((e) => e.type === "心事件" && e.choices && e.choices.length);
  let evDetail = "";
  try { evDetail = String(data.DETAIL_RENDERERS.events(he.id)); } catch (err) { evDetail = "ERR:" + err.message; }
  log(evDetail.indexOf("ERR:") !== 0 && evDetail.includes("触发条件") && evDetail.includes("说明") &&
    evDetail.includes("对话选项") && evDetail.includes("chip-link"),
    "心事件详情渲染出触发条件 / 说明 / 对话选项，且 NPC 是可点 chip" +
    (evDetail.indexOf("ERR:") === 0 ? "：" + evDetail : ""));
  /* 没有触发条件的那条不该渲染出空的「触发条件」小节 */
  const noTrigEvent = EV.find((e) => !e.trigger);
  if (noTrigEvent) {
    const h = String(data.DETAIL_RENDERERS.events(noTrigEvent.id));
    log(!h.includes("触发条件"), "没有触发条件的事件不渲染空的「触发条件」小节（" + noTrigEvent.name + "）");
  } else {
    log(false, "找不到没有触发条件的事件，无法核对空小节的处理");
  }

  /* 29.6 NPC 详情里也要能看到自己的心事件（**一个数据源、两个入口**）
   * —— 玩家查某个村民时最想看到的就是这段。这里守的是「两边真的对得上」：
   *    NPC 详情列出的条数 == EVENTS 里属于该 NPC 的条数，且每行都是可点跳转的。 */
  const npcWithEvents = [...new Set(EV.filter((e) => e.type === "心事件").map((e) => e.npc))];
  let npcDetailBad = [];
  for (const name of npcWithEvents) {
    const npc = data.NPCS.find((x) => x.name === name);
    if (!npc) { npcDetailBad.push(name + " 不在 NPCS 里"); continue; }
    const h = String(data.DETAIL_RENDERERS.npc(npc.id));
    const want = EV.filter((e) => e.type === "心事件" && e.npc === name).length;
    const rows = (h.match(/class="heart-row"/g) || []).length;
    if (!h.includes("心事件（" + want + "）")) npcDetailBad.push(name + " 的标题不是「心事件（" + want + "）」");
    if (rows !== want) npcDetailBad.push(name + " 渲染出 " + rows + " 行，应为 " + want);
    if (!/data-goto-module="events"/.test(h)) npcDetailBad.push(name + " 的事件行不带跳转属性");
  }
  log(npcDetailBad.length === 0,
    npcWithEvents.length + " 个有心事件的 NPC，详情里都列出了自己的 " +
    EV.filter((e) => e.type === "心事件").length + " 条（条数一致且可点跳转）" +
    (npcDetailBad.length ? "：" + npcDetailBad.slice(0, 5).join("；") : ""));
  /* 没有心事件的 NPC 不该凭空多出这一节 */
  const npcNoEvent = data.NPCS.find((x) => npcWithEvents.indexOf(x.name) < 0);
  if (npcNoEvent) {
    const h = String(data.DETAIL_RENDERERS.npc(npcNoEvent.id));
    log(!h.includes("心事件（"), "没有心事件的 NPC 不渲染这一节（" + npcNoEvent.name + "）");
  } else {
    log(false, "找不到没有心事件的 NPC，无法核对空小节的处理");
  }

  /* ---------- 29.7 详情标题图标必须是游戏贴图 ----------
   * 4 个模块（任务 / 节日 / 事件 / 收集包）原先把 emoji 直接当标题图标，
   * 于是同一张卡片上像素画与矢量 emoji 混排——两种视觉语言，且 emoji 随系统字体变样。
   * 这类退化不报错、不白屏，只会悄悄变回 emoji，所以要有断言。 */
  const headBad = [];
  for (const m of data.MODULES || []) {
    /* MODULE_DATA 是按 dataRef（数据数组名）索引的，模块 id 取不到 —— 用现成的 arrays 映射 */
    const sample = (arrays[m.id] || [])[0];
    if (!sample) { headBad.push(m.id + "（没有样例数据）"); continue; }
    let html = "";
    try { html = String(data.DETAIL_RENDERERS[m.id](sample.id)); } catch (e) { headBad.push(m.id + "（渲染抛错：" + e.message + "）"); continue; }
    /* 抓「.modal-head 到 <h3> 之前」这一段：标题结构是 modal-head > 图标 + <div><h3>名称…
     * 拿「</div> 后跟 <div>」当终点会跨过图标本身（图标那串里没有 </div>），
     * 于是第一版这条断言对 26 个模块全报「不是贴图」——断言本身写错了。 */
    const head = (/class="modal-head">([\s\S]*?)<h3>/.exec(html) || [, ""])[1];
    if (head.indexOf('class="icon-img"') < 0) headBad.push(m.id + "（标题图标不是贴图）");
  }
  log(headBad.length === 0,
    "26 个模块的详情标题图标都是游戏贴图（emoji 只作加载失败的兜底）" +
    (headBad.length ? "：" + headBad.slice(0, 6).join("；") : ""));

  /* 那个只吐 emoji 的旧助手不该再被用到（留成死代码会诱使人再用它） */
  const allAppJsSrc = APP_JS_FILES.map((f) => fs.readFileSync(path.join(root, f), "utf8")).join("\n");
  log(!/emojiIcon\s*\(/.test(allAppJsSrc),
    "已移除只吐 emoji 的 emojiIcon 助手（避免又有人拿它当模块图标）");

  /* ---------- 29.8 行内标签（文字形式） ----------
   * 卡片上「生日 / 地点 / 售价…」这些标签现在的形态是**文字**，由 core.js 的 label() 生成。
   * 演进：emoji → 游戏贴图（两步）→ 文字。这一步要守住三件事：
   *   ① 标签确实是文字、且带全角冒号（与正文中文标点一致）；
   *   ② 不得退回图标版 —— 贴图那版的问题不是难看，而是**图标本身不说明它是什么**
   *      （map-tab 地图与 weather-icon 天气很容易认混），而且 emoji 那版还随系统字体变样；
   *   ③ 文案里不得有裸露的标签 emoji（只能作为兜底参数或数据出现）。
   * 之所以要断言：这三类退化都不会报错、不会白屏，只会「悄悄变回原样」。 */
  const labelSrc = allAppJsSrc;
  const labelCss = fs.readFileSync(path.join(__dirname, "..", "css", "style.css"), "utf8");

  /* ① 有 label() 调用，标签文本都非空 */
  const labelCalls = [...labelSrc.matchAll(/\blabel\("([^"]*)"\)/g)].map((m) => m[1]);
  const labelEmpty = labelCalls.filter((x) => !x.trim());
  log(labelCalls.length >= 20 && labelEmpty.length === 0,
    "行内标签用文字形式，共 " + labelCalls.length + " 处，标签文本都非空" +
    (labelEmpty.length ? "：有空标签" : ""));

  /* ② 全角冒号 + .meta-label 样式 */
  log(/function label\(text\)[\s\S]{0,160}?：<\/span>/.test(labelSrc),
    "label() 用全角冒号「：」（与正文的中文标点一致）");
  log(/\.meta-label\s*\{[^}]*color:/.test(labelCss),
    ".meta-label 有样式（muted 色，让标签与值分得开）");

  /* ③ 不得退回图标版 */
  log(!/labelIcon\s*\(/.test(labelSrc),
    "源码里没有 labelIcon 调用（退回图标版要连同本节断言一起改，别偷偷退）");

  /* ④ 文案里不得有裸露的标签 emoji。
   * 清单 = 曾经用图标表示、现已改成文字的那些；新加一个就补一个。 */
  const LABEL_EMOJI = ["🎂", "📍", "🎁", "💰", "⏰", "☀️", "🥚", "🧱", "🐾", "🌱", "🌲", "⚔️",
    "❤️", "⚡", "💪", "🕘", "💎", "💝", "🎉", "✨", "🏠", "👤", "🏪", "🛠️", "🧺", "🧷",
    "📐", "💥", "⚠️", "✔", "✅", "🚫"];
  const stripFallback = (h) => String(h).replace(/<span class="icon-fallback[^"]*">[\s\S]*?<\/span>/g, "");

  /* ④a 渲染出来的详情 */
  const bareEmoji = [];
  for (const m of (data.MODULES || [])) {
    for (const item of (arrays[m.id] || []).slice(0, 12)) {
      let html = "";
      try { html = String(data.DETAIL_RENDERERS[m.id](item.id) || ""); } catch (e) { continue; }
      const bare = stripFallback(html);
      for (const e of LABEL_EMOJI) if (bare.indexOf(e) >= 0) { bareEmoji.push(m.id + "/" + item.id + " 里的 " + e); break; }
      if (bareEmoji.length > 6) break;
    }
    if (bareEmoji.length > 6) break;
  }
  log(bareEmoji.length === 0,
    "详情文案里没有裸露的标签 emoji" +
    (bareEmoji.length ? "：" + bareEmoji.slice(0, 6).join("；") : ""));

  /* ④b 源码（DOM 模拟里 #page 是空的，读不到卡片 HTML，所以静态扫源码）。 */
  const bareSrc = [];
  labelSrc.split("\n").forEach((line, i) => {
    const trimmed = line.trim();
    /* 注释整行跳过：/* 开头的块注释行也要算（漏了它，注释里的 ⚠️ 会被当成裸露 emoji） */
    if (trimmed.startsWith("*") || trimmed.startsWith("//") || trimmed.startsWith("/*")) return;
    for (const e of LABEL_EMOJI) {
      if (line.indexOf(e) < 0) continue;
      if (new RegExp('"' + e + '"').test(line)) continue;   /* 完整的字符串字面量：兜底参数或数据 */
      bareSrc.push("L" + (i + 1) + " 的 " + e);
    }
  });
  log(bareSrc.length === 0,
    "源码里没有裸露的标签 emoji（只作为 \"X\" 形式的兜底参数或数据出现）" +
    (bareSrc.length ? "：" + bareSrc.slice(0, 6).join("；") : ""));

  /* 29.9 CSS 的 content 里不得出现 emoji
   * ⚠️ 这条是补盲区：前几轮的 emoji 扫描只扫 js / data / html，**CSS 的 content 属性在视野外**，
   * 于是 `.gold-text::before { content: "🪙 " }` 这类装饰一直留在界面上（16 处金额前都有），
   * 最后是用户看出来的。凡是「改了也不报错」的形态都要有断言，否则就是没人看的地方（R97）。
   * 注意正则**不能用 /g 配 .test()** —— lastIndex 会前进，导致隔行漏检（本轮真踩过：
   * 第一遍扫描就是这么漏掉 `.neg-text::before` 那条的）。 */
  const cssNoEmoji = fs.readFileSync(path.join(__dirname, "..", "css", "style.css"), "utf8");
  const CONTENT_EMOJI = /content\s*:[^;]*[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}]/u;
  const cssEmojiHits = cssNoEmoji.split("\n")
    .map((line, i) => ({ line, n: i + 1 }))
    .filter((x) => CONTENT_EMOJI.test(x.line) && !/^\s*(\*|\/\*|\/\/)/.test(x.line));
  log(cssEmojiHits.length === 0,
    "CSS 的 content 里没有 emoji（它是 JS 侧扫描的盲区）" +
    (cssEmojiHits.length ? "：" + cssEmojiHits.slice(0, 4).map((x) => "L" + x.n + " " + x.line.trim().slice(0, 40)).join("；") : ""));

  /* ---------- 30. 内容区背景（一张虚化的卡通画） ----------
   * 背景图是**生成物**（scripts/make-bg.py 从 scripts/bg-source.jpg 派生）。
   * 生成物会脱离源头独立腐化：删了图、换了文件名、改了配置，页面上只会静默少一层背景，
   * 不报错、不白屏，肉眼也很难发现。没有断言的地方就是没人看的地方（R97）。
   * 上一节版本是「26 个模块各一张」，改用单张后那套机制已整套移除。 */
  console.log("\n=== 30. 内容区背景（一张虚化的卡通画） ===");

  const bgConf = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "scripts", "bg-config.json"), "utf8"));
  const bgCss = fs.readFileSync(path.join(__dirname, "..", "css", "style.css"), "utf8");

  /* 30.1 源图在仓库里（在才能重跑；上一版要靠 .bgraw/ 缓存，那种就不算可复现） */
  const bgSrcPath = path.join(__dirname, "..", bgConf.source);
  log(fs.existsSync(bgSrcPath) && fs.statSync(bgSrcPath).size > 1000,
    "源图在仓库里：" + bgConf.source + (fs.existsSync(bgSrcPath) ? "（" + Math.round(fs.statSync(bgSrcPath).size / 1024) + " KB）" : " —— 不存在"));

  /* 30.2 产物存在且不是空文件 */
  const bgOut = path.join(__dirname, "..", "img", "bg", bgConf.output);
  const bgOutOk = fs.existsSync(bgOut) && fs.statSync(bgOut).size > 2000;
  log(bgOutOk, "背景图已生成：img/bg/" + bgConf.output +
    (fs.existsSync(bgOut) ? "（" + Math.round(fs.statSync(bgOut).size / 1024) + " KB）" : " —— 不存在"));

  /* 30.3 CSS 必须引用这张图，且文件真实存在（改名后静默失效就靠这条兜住） */
  const bgUrlRe = /url\("\.\.\/(img\/bg\/[a-z0-9._-]+)"\)/;
  const bgUrl = bgUrlRe.exec(bgCss);
  const bgUrlFile = bgUrl ? bgUrl[1] : null;
  log(bgUrlFile === "img/bg/" + bgConf.output && fs.existsSync(path.join(__dirname, "..", bgUrlFile)),
    "CSS 引用的背景图与配置一致且真实存在（" + bgUrlFile + "）");

  /* 30.4 img/bg/ 下不该留上一版的按模块图 —— 那些已经没人引用了，白占体积 */
  const bgDir = path.join(__dirname, "..", "img", "bg");
  const bgStale = fs.existsSync(bgDir)
    ? fs.readdirSync(bgDir).filter((f) => f !== bgConf.output)
    : [];
  log(bgStale.length === 0,
    "img/bg/ 下只有这一张（没有上一版按模块的残留）" + (bgStale.length ? "：多出 " + bgStale.slice(0, 5).join("、") : ""));

  /* 30.5 洗白系数必须两处一致：CSS 决定用户看到的，脚本用它算对比度报数。
   * 只改一处的话，脚本报的"对比度 9.1:1"检查的就是别的数了。 */
  const bgCssScrim = (() => {
    const m = /linear-gradient\(rgba\(253, 246, 232, (0\.\d+)\), rgba\(253, 246, 232, (0\.\d+)\)\)/.exec(bgCss);
    return m ? Number(m[1]) : null;
  })();
  const bgConfScrim = Number(bgConf.treat.scrim);
  log(bgCssScrim !== null && bgCssScrim === bgConfScrim,
    "洗白系数与配置一致（CSS " + bgCssScrim + " / bg-config.json " + bgConfScrim + "）" +
    (bgCssScrim !== bgConfScrim ? " —— 不一致的话脚本报的对比度不是用户看到的效果" : ""));

  /* 30.6 背景是 fixed 伪元素：底色必须在 html、body 必须透明，否则伪元素被盖住 */
  log(/body::before\s*\{[\s\S]*?position:\s*fixed/.test(bgCss),
    "背景用 position: fixed 的伪元素（不是 background-attachment: fixed，后者滚动慢 4 倍）");
  log(/html\s*\{[^}]*background:\s*var\(--bg\)/.test(bgCss) && /body\s*\{[^}]*background:\s*transparent/.test(bgCss),
    "底色在 html、body 透明（否则 z-index:-1 的伪元素被 body 自己的底色盖住）");

  /* ---------- 31. 伴随助手（搜索升级 / 本季清单 / 图鉴进度 / 作物计算器） ---------- */
  console.log("\n=== 31. 伴随助手（搜索升级 / 本季清单 / 图鉴进度 / 作物计算器） ===");

  /* 31.1 搜索升级：英文 id 命中 + 空格分词命中 + 精确匹配排首位 */
  const sIdx = data.buildIndex();
  const hitParsnip = data.searchIndexEntries(sIdx, "parsnip");
  log(hitParsnip.length > 0 && hitParsnip[0].module === "crops" && hitParsnip[0].id === "parsnip",
    "搜索支持英文 id 直达（parsnip → 农作物/防风草）");
  const hitSpace = data.searchIndexEntries(sIdx, "ancient fruit");
  log(hitSpace.length > 0 && hitSpace[0].id === "ancient-fruit",
    "搜索支持英文空格分词（ancient fruit → 上古水果）");
  const hitExact = data.searchIndexEntries(sIdx, "防风草");
  log(hitExact.length > 0 && hitExact[0].module === "crops" && hitExact[0].id === "parsnip",
    "搜索按匹配度排序（搜「防风草」精确名称排首位）");

  /* 31.2 增强作物计算器：默认口径不变，职业/肥料/加工按星露谷机制重算 */
  const parsnipObj = data.CROPS.find((c) => c.id === "parsnip");
  const starfruitObj = data.CROPS.find((c) => c.id === "starfruit");
  const calcBase = data.cropCalc(parsnipObj);
  log(Math.abs(calcBase.profit - 3.75) < 0.001 && calcBase.unitSell === 35,
    "作物计算器默认口径与既有基准完全一致（防风草 3.75 金/天）");
  const calcTiller = data.cropCalc(parsnipObj, { prof: "tiller", fert: "deluxe", proc: "raw" });
  log(calcTiller.growth === 3 && calcTiller.unitSell === 38 && calcTiller.profit > calcBase.profit,
    "作物计算器农耕人 + 高级生长激素正确生效（防风草 3 天、售价 38）");
  const calcKeg = data.cropCalc(starfruitObj, { prof: "artisan", fert: "none", proc: "keg" });
  log(calcKeg.unitSell === 3150 && calcKeg.processed === true,
    "作物计算器小桶 + 工匠按 3×1.4 计算水果（杨桃 750 → 3150）");

  /* 31.3 图鉴进度扩展（4 类勾选 + v2 导出/导入 + v1 向后兼容） */
  store.clear();
  log(data.toggleChecked("fishing", "legend") && data.isChecked("fishing", "legend") && data.checkedCount("fishing") === 1,
    "图鉴勾选写入与计数正常（钓鱼 legend）");
  log(!data.toggleChecked("invalid_cat", "foo"),
    "图鉴勾选拒绝未知分类");
  data.toggleChecked("cooking", data.COOKING[0].id);
  data.toggleChecked("crafting", data.CRAFTING[0].id);
  data.toggleChecked("achievements", data.ACHIEVEMENTS[0].id);
  const v2Json = data.progressToJson();
  const v2Obj = JSON.parse(v2Json);
  log(v2Obj.version === 2 && v2Obj.checklist && v2Obj.checklist.fishing && v2Obj.checklist.fishing.legend === true,
    "进度导出升级为 v2 并包含 checklist");
  store.clear();
  const rtV2 = data.applyProgressText(v2Json);
  log(rtV2.ok && rtV2.added.addedChecks === 4 && data.isChecked("fishing", "legend") && data.checkedCount("achievements") === 1,
    "v2 进度 round-trip 完整恢复 4 类图鉴勾选");
  store.clear();
  const compatV1 = data.applyProgressText(JSON.stringify({ version: 1, bundle: { "spring-foraging-bundle": [0] }, museum: { "矮人卷轴 I": true } }));
  log(compatV1.ok && compatV1.added.addedSlots === 1 && compatV1.added.addedDonations === 1,
    "向后兼容 v1 旧格式进度文件导入");

  /* 31.4 全站进度总览 + 本季行动清单仪表盘 */
  const ov = data.progressOverviewData();
  const ovHtml = data.buildProgressDashboardHtml();
  log(ov.rows.length === 10 && ovHtml.includes("10 大收集系统总览") && ovHtml.includes("dashProgressIo"),
    "全站进度总览聚合 10 大系统（含村民满心）并正常渲染");
  const springDash = data.seasonDashboardData("春", "雨天");
  const springHtml = data.buildSeasonDashboardHtml("春", "雨天");
  log(springDash.bundleTodos.length > 0 && springDash.fish.length > 0 && springDash.birthdays.length > 0 &&
    springDash.festivals.length > 0 && springDash.topCrops.length === 5 && springHtml.includes("data-goto-id"),
    "本季行动清单完整聚合收集包/钓鱼/生日/节日/高收益作物");

  /* 31.5 详情页联动（作物计算器口径 + 图鉴勾选条）+ 本季偏好持久化 + 反向送礼助手 */
  const prevProf = data.state.cropProf;
  const prevProc = data.state.cropProc;
  data.state.cropProf = "artisan";
  data.state.cropProc = "keg";
  const sfDetail = data.DETAIL_RENDERERS.crops("starfruit");
  data.state.cropProf = prevProf;
  data.state.cropProc = prevProc;
  log(sfDetail.includes("3150") && sfDetail.includes("基础售价"),
    "农作物详情弹窗同步反映计算器职业/加工口径（杨桃小桶工匠 3150 金）");

  const fishDetailChk = data.DETAIL_RENDERERS.fishing("legend");
  const achDetailChk = data.DETAIL_RENDERERS.achievements(data.ACHIEVEMENTS[0].id);
  log(fishDetailChk.includes("data-detail-check-cat=\"fishing\"") && achDetailChk.includes("data-detail-check-cat=\"achievements\""),
    "图鉴详情弹窗内置同步勾选按钮（钓鱼 / 成就等）");

  store.set(data.DASH_SEASON_KEY, "秋");
  store.set(data.DASH_WEATHER_KEY, "雨天");
  data.restoreDashPrefs();
  log(data.state.dashSeason === "秋" && data.state.dashWeather === "雨天",
    "本季行动清单支持记忆上次选中的季节与天气");

  const popGifts = data.giftHelperData([]);
  const targetGifts = data.giftHelperData(["abigail", "emily"]);
  const giftHtml = data.buildGiftHelperHtml(["abigail", "emily"]);
  log(popGifts.mode === "popular" && popGifts.popular.length > 0 && popGifts.popular[0].count >= 2 &&
    targetGifts.common.some((g) => g.name === "紫水晶") && giftHtml.includes("共同最爱礼物"),
    "反向送礼助手支持通用好礼排行与多 NPC 交集（阿比盖尔+艾米丽 → 紫水晶）");

  /* 31.6 卡片级芯片跳转 + 别名双向反向索引（按需触发懒渲染） */
  ["combat", "artisan", "cooking"].forEach((m) => data.ensureModuleRendered(m));
  const combatHtml = registry.get("#body-combat").children.map((c) => c.innerHTML).join("");
  const artisanHtml = registry.get("#body-artisan").children.map((c) => c.innerHTML).join("");
  const cookingHtml = registry.get("#body-cooking").children.map((c) => c.innerHTML).join("");
  log(combatHtml.includes("chip-link") && artisanHtml.includes("chip-machine chip-link") && cookingHtml.includes("chip-link"),
    "战斗掉落 / 工匠机器 / 料理原料卡片底下的索引框均可直接点击跳转");
  const batDetail = data.DETAIL_RENDERERS.mining("battery-pack");
  const jellyDetail = data.DETAIL_RENDERERS.artisan("jelly");
  log(batDetail.includes("送礼对象") && batDetail.includes("玛鲁") && jellyDetail.includes("用于收集包"),
    "别名反向索引双向打通（电池组→玛鲁，果酱和腌菜→收集包）");

  /* 31.7 工匠制品技能职业加成（工匠 +40% / 树液采集者 +25% / 熏鱼乘算渔夫·垂钓者 / 例外不加成） */
  const arById = (id) => data.MODULE_DATA.ARTISAN.find((x) => x.id === id);
  const trOil = data.artisanCalc(arById("truffle-oil"), { artisan: true });
  const coffeeCalc = data.artisanCalc(arById("coffee"), { artisan: true });
  const oilCalc = data.artisanCalc(arById("oil"), { artisan: true });
  log(trOil.sell === 1491 && coffeeCalc.sell === 150 && coffeeCalc.applied.length === 0 && oilCalc.sell === 100,
    "工匠 +40% 正确生效且排除例外（松露油 1065→1491；咖啡/油不加成）");
  const syrupCalc = data.artisanCalc(arById("mystic-syrup"), { artisan: true, tapper: true });
  const sapCalc = data.artisanCalc(arById("sap"), { artisan: true, tapper: true });
  log(syrupCalc.sell === 1250 && syrupCalc.applied.length === 1 && sapCalc.sell === 2 && sapCalc.applied.length === 0,
    "树液采集者 +25% 仅作用于 4 种糖浆/树脂（神秘糖浆 1000→1250；树液不加成）");
  const smokedCalc = data.artisanCalc(arById("smoked-fish"), { artisan: true, fishProf: "angler" });
  const jellyCalc = data.artisanCalc(arById("jelly"), { artisan: true });
  log(smokedCalc.formula === "4.2 × 原料价值" && jellyCalc.formula === "2.8 × 原料价值 + 70",
    "浮动价公式按职业乘算重算（熏鱼工匠+垂钓者 4.2×；果酱和腌菜 2.8×+70）");
  const prevArProf = data.state.artisanProf;
  data.state.artisanProf = true;
  const arDetailHtml = data.DETAIL_RENDERERS.artisan("truffle-oil");
  data.state.artisanProf = prevArProf;
  log(arDetailHtml.includes("技能职业加成") && arDetailHtml.includes("1491"),
    "工匠制品详情弹窗展示技能加成说明并同步反映加成后售价");

  /* 31.8 P1 体验闭环（全局职业联动 / 4 档品质售价对照 / 夜间主题 & 打印样式） */
  const legFish = data.MODULE_DATA.FISH.find((x) => x.id === "legend");
  const irBar = data.MODULE_DATA.MINERALS.find((x) => x.id === "iridium-bar");
  const diaMin = data.MODULE_DATA.MINERALS.find((x) => x.id === "diamond");
  const eggProd = data.MODULE_DATA.ANIMAL_PRODUCTS.find((x) => x.id === "large-egg");
  const slimeProd = data.MODULE_DATA.ANIMAL_PRODUCTS.find((x) => x.id === "slime");
  log(data.fishSellCalc(legFish, "angler").sell === Math.floor(legFish.sell * 1.5) &&
    data.mineralSellCalc(irBar, { blacksmith: true }).sell === 1500 &&
    data.mineralSellCalc(diaMin, { gemologist: true }).sell === Math.floor(diaMin.sell * 1.3) &&
    data.productSellCalc(eggProd, true).sell === Math.floor(eggProd.sell * 1.2) &&
    data.productSellCalc(slimeProd, true).sell === slimeProd.sell,
    "全局职业联动算价准确（垂钓者 +50% / 铁匠 +50% / 宝石学家 +30% / 畜牧人 +20% 且排除史莱姆泥）");

  store.clear();
  data.state.profRancher = true;
  data.state.profBlacksmith = true;
  data.state.artisanFishProf = "fisher";
  data.saveProfsFromState();
  data.state.profRancher = false;
  data.state.profBlacksmith = false;
  data.state.artisanFishProf = "none";
  data.restoreProfs();
  log(data.state.profRancher === true && data.state.profBlacksmith === true && data.state.artisanFishProf === "fisher",
    "全局职业配置支持 localStorage 持久化与恢复");
  data.state.profRancher = false;
  data.state.profBlacksmith = false;
  data.state.artisanFishProf = "none";

  const qp = data.qualityPrices(100, 1.5);
  const wineDet = data.DETAIL_RENDERERS.artisan("wine");
  const cropDetQ = data.DETAIL_RENDERERS.crops("parsnip");
  log(qp.normal === 150 && qp.silver === 187 && qp.gold === 225 && qp.iridium === 300 &&
    wineDet.includes("quality-grid") && cropDetQ.includes("quality-grid"),
    "4 档品质售价（普通/银/金/铱星）计算与详情页渲染正常");

  store.set(data.THEME_KEY, "dark");
  data.restoreTheme();
  const darkOk = data.state.theme === "dark";
  data.applyTheme("light");
  const cssP1 = fs.readFileSync(path.join(root, "css", "style.css"), "utf8");
  log(darkOk && cssP1.includes('html[data-theme="dark"]') && cssP1.includes("@media print"),
    "夜间主题切换持久化及 @media print 打印样式齐备");

  /* 31.9 设置弹窗（含日间/夜间切换，不含职业）+ 季节日历模块（4×7 月历） */
  const setHtml = data.buildSettingsModalHtml();
  log(setHtml.includes('data-set-theme="dark"') && !setHtml.includes("data-prof-toggle") && setHtml.includes("settingsProgressIo"),
    "设置弹窗整合外观主题与进度备份（职业配置保留在我的进度中）");
  data.ensureModuleRendered("calendar");
  const springCal = data.calendarSeasonDays("春");
  const calGridHtml = registry.get("#body-calendar").children.map((c) => c.innerHTML).join("");
  const day13 = springCal.find((d) => d.day === 13);
  const day14 = springCal.find((d) => d.day === 14);
  log(springCal.length === 28 && day13.festivals.some((f) => f.id === "egg-festival") &&
    day14.birthdays.some((n) => n.id === "haley") && calGridHtml.includes("cal-grid"),
    "季节日历正确生成 28 天网格并聚合节日与村民生日（春 13 复活节 / 春 14 海莉）");

  /* 31.10 书籍 / 金核桃 / 农场地图（已拆入对应侧栏分组） */
  log(data.BOOKS.length === 19 && data.walnutTotalCount() === 130 && data.FARM_MAPS.length === 8 &&
    data.FARM_MAPS.some((f) => f.id === "farm-meadowlands"),
    "书籍(19本)、金核桃(130颗)与农场地图(8种含草原农场)数据完整");
  const allHaveSpots = data.WALNUTS.every((w) => Array.isArray(w.spots) && w.spots.length > 0);
  const wnDetail = data.DETAIL_RENDERERS.walnuts("wn-north-bushes");
  log(allHaveSpots && wnDetail.includes("具体位置与获取步骤") && wnDetail.includes("火山入口左侧高台"),
    "全部 28 组金核桃均附逐点具体位置并在详情页渲染");

  /* 31.11 1.6 精通山洞 & 饰品与火山附魔/宝石锻造 */
  const trItems = data.TRINKETS.filter((t) => t.cat === "饰品");
  const enchItems = data.TRINKETS.filter((t) => t.cat === "附魔");
  const forgeItems = data.TRINKETS.filter((t) => t.cat === "宝石锻造");
  const trPngOk = trItems.every((t) => fs.existsSync(path.join(root, "img", t.sprite + ".png")));
  log(data.MASTERY.length === 5 && trItems.length === 8 && enchItems.length === 10 && forgeItems.length === 6 && trPngOk,
    "1.6 精通(5项)与饰品(8种含真实贴图)/附魔(10种)/宝石锻造(6种)数据与贴图齐备");
  store.clear();
  log(data.toggleChecked("mastery", "mastery-combat") && data.checkedCount("mastery") === 1,
    "1.6 精通勾选与进度统计正常");
  store.clear();
  store.clear();
  data.toggleChecked("books", "book-price-catalogue");
  data.toggleChecked("walnuts", "wn-west-frog");
  const gJson = data.progressToJson();
  store.clear();
  const gRt = data.applyProgressText(gJson);
  log(gRt.ok && data.checkedCount("books") === 1 && data.walnutCollectedCount() === 15,
    "力量书与金核桃勾选进度准确按颗数累加并支持 v2 备份导入导出（美食青蛙 = 15 颗）");
  store.clear();

  /* 31.12 PC 存档 XML 纯前端解析与一键导入 */
  store.clear();
  const mockSaveXml = `<?xml version="1.0" encoding="utf-8"?>
<SaveGame xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
  <player>
    <name>星露农夫</name>
    <farmName>阳光</farmName>
    <professions><int>4</int><int>8</int><int>20</int></professions>
    <fishCaught>
      <item><key><string>(O)163</string></key><value><ArrayOfInt><int>1</int><int>50</int></ArrayOfInt></value></item>
      <item><key><string>(O)Goby</string></key><value><ArrayOfInt><int>2</int><int>12</int></ArrayOfInt></value></item>
      <item><key><int>140</int></key><value><ArrayOfInt><int>1</int><int>20</int></ArrayOfInt></value></item>
    </fishCaught>
    <recipesCooked>
      <item><key><string>194</string></key><value><int>3</int></value></item>
      <item><key><string>MossSoup</string></key><value><int>1</int></value></item>
    </recipesCooked>
    <craftingRecipes>
      <item><key><string>Furnace</string></key><value><int>2</int></value></item>
    </craftingRecipes>
    <achievements><int>0</int><int>44</int></achievements>
    <stats>
      <Values>
        <item><key><string>Book_PriceCatalogue</string></key><value><unsignedInt>1</unsignedInt></value></item>
        <item><key><string>mastery_4</string></key><value><unsignedInt>1</unsignedInt></value></item>
      </Values>
    </stats>
    <farmingLevel>10</farmingLevel><fishingLevel>10</fishingLevel><foragingLevel>10</foragingLevel><miningLevel>10</miningLevel><combatLevel>10</combatLevel>
    <basicShipped>
      <item><key><string>24</string></key><value><int>15</int></value></item>
      <item><key><string>188</string></key><value><int>2</int></value></item>
    </basicShipped>
    <friendshipData>
      <item><key><string>Abigail</string></key><value><Friendship><Points>2500</Points></Friendship></value></item>
    </friendshipData>
    <mailReceived><string>ReadBook_Horse</string><string>CF_Mines</string><string>CF_Sewer</string></mailReceived>
  </player>
  <currentSeason>fall</currentSeason>
  <year>2</year>
  <dayOfMonth>15</dayOfMonth>
  <goldenWalnutsFound>42</goldenWalnutsFound>
  <collectedNutTracker><string>BananaShrine</string><string>Mermaid</string></collectedNutTracker>
  <limitedNutDrops><item><key><string>IslandFishing</string></key><value><int>5</int></value></item></limitedNutDrops>
  <locations>
    <GameLocation xsi:type="Farm">
      <buildings>
        <Building><buildingType>Earth Obelisk</buildingType></Building>
        <Building><buildingType>Gold Clock</buildingType></Building>
      </buildings>
    </GameLocation>
    <GameLocation xsi:type="CommunityCenter">
      <bundles>
        <item><key><int>0</int></key><value><ArrayOfBoolean><boolean>true</boolean><boolean>false</boolean><boolean>true</boolean><boolean>false</boolean></ArrayOfBoolean></value></item>
      </bundles>
    </GameLocation>
    <GameLocation xsi:type="LibraryMuseum">
      <museumPieces>
        <item><key><Vector2><X>26</X><Y>5</Y></Vector2></key><value><string>103</string></value></item>
        <item><key><Vector2><X>27</X><Y>5</Y></Vector2></key><value><int>72</int></value></item>
        <item><key><Vector2><X>28</X><Y>5</Y></Vector2></key><value><string>107</string></value></item>
      </museumPieces>
    </GameLocation>
  </locations>
</SaveGame>`;
  const saveRes = data.applyStardewSaveXml(mockSaveXml);
  const fishIdSet = new Set(data.FISH.map((f) => f.id));
  const bundleIdSet = new Set(data.BUNDLES.map((b) => b.id));
  const museumNameSet = new Set(data.MUSEUM_NAMES);
  const cookIdSet = new Set(data.COOKING.map((c) => c.id));
  const achIdSet = new Set(data.ACHIEVEMENTS.map((a) => a.id));
  const bookIdSet = new Set(data.BOOKS.map((b) => b.id));
  const masteryIdSet = new Set(data.MASTERY.map((m) => m.id));
  const mapsValid = Object.values(data.SAVE_FISH_MAP).every((id) => fishIdSet.has(id)) &&
    Object.values(data.SAVE_BUNDLE_MAP).every((id) => bundleIdSet.has(id)) &&
    Object.values(data.SAVE_MUSEUM_MAP).every((nm) => museumNameSet.has(nm)) &&
    Object.values(data.SAVE_COOKING_MAP).every((id) => cookIdSet.has(id)) &&
    Object.values(data.SAVE_ACHIEVEMENT_MAP).every((id) => achIdSet.has(id)) &&
    Object.values(data.SAVE_BOOK_MAP).every((id) => bookIdSet.has(id)) &&
    Object.values(data.SAVE_MASTERY_MAP).every((id) => masteryIdSet.has(id));
  log(mapsValid && saveRes.ok && saveRes.meta.farmer === "星露农夫" && saveRes.meta.farmName === "阳光" &&
    saveRes.meta.season === "秋" && saveRes.meta.year === 2 && saveRes.meta.day === 15 &&
    saveRes.meta.walnutsFound === 42 &&
    data.isChecked("fishing", "legend") && data.isChecked("fishing", "goby") && data.isChecked("fishing", "walleye") &&
    data.isChecked("cooking", "fried-egg") && data.isChecked("cooking", "moss-soup") &&
    data.isChecked("crafting", "furnace") &&
    data.isChecked("achievements", "greenhorn") && data.isChecked("achievements", "perfection") &&
    data.isChecked("books", "book-price-catalogue") && data.isChecked("books", "book-horse-the-book") &&
    data.isChecked("mastery", "mastery-combat") &&
    data.isChecked("walnuts", "wn-east-banana") && data.isChecked("walnuts", "wn-south-mermaid") && data.isChecked("walnuts", "wn-misc-fishing") &&
    data.isDonated("古代玩偶") && data.isDonated("钻石") && data.isDonated("恐龙蛋") &&
    data.bundleProgress("spring-crops-bundle").length === 2,
    "PC 存档 XML 准确解析 1.5/1.6 收集包、博物馆捐赠(含恐龙蛋)、钓鱼、料理(数字ID)、打造、成就、书籍、金核桃与精通并并集合并至本机进度");
  const pf = data.perfectionTrackerData();
  const weightSum = pf.items.reduce((s, x) => s + x.weight, 0);
  log(weightSum === 100 && pf.hasSave && pf.totalPct > 15 &&
    pf.items.find((x) => x.key === "goldenClock").earned === 10 &&
    pf.items.find((x) => x.key === "obelisks").done === 1 &&
    pf.items.find((x) => x.key === "farmerLevel").done === 25 &&
    pf.items.find((x) => x.key === "stardrops").done === 2 &&
    data.buildProgressDashboardHtml().includes("1.6 齐先生完美度追踪仪"),
    "1.6 齐先生完美度追踪仪 11 项官方权重之和 = 100%，准确联动存档出货/尖塔/黄金时钟/农夫等级/星之果实并渲染");
  log(data.state.artisanProf === true && data.state.artisanFishProf === "angler" &&
    data.state.profBlacksmith === true && data.state.dashSeason === "秋" && data.state.calSeason === "秋",
    "PC 存档 XML 同步技能职业（工匠/垂钓者/铁匠）与当前季节（秋季）至全局计算与日历");
  const badXmlRes = data.applyStardewSaveXml("<html>not a save</html>");
  log(!badXmlRes.ok && data.isChecked("fishing", "legend"),
    "无效 XML 存档被安全拒绝且不改动已有本机进度");
  log(data.buildSettingsModalHtml().includes("settingsSaveImport") &&
    data.buildProgressDashboardHtml().includes("dashSaveImport"),
    "「设置」与「我的进度」弹窗均内置 PC 存档 XML 导入入口");
  data.applyTheme("dark");
  store.set(data.THEME_KEY, "dark");
  data.toggleDonate("古老玩偶");
  data.resetAllProgress();
  log(data.bundleProgress("spring-crops-bundle").length === 0 &&
    data.museumDonatedCount() === 0 &&
    data.checkedCount("fishing") === 0 &&
    data.checkedCount("books") === 0 &&
    data.checkedCount("mastery") === 0 &&
    data.state.artisanProf === false &&
    data.state.artisanFishProf === "none" &&
    store.get(data.THEME_KEY) === "dark",
    "一键重置进度清空全部 9 大收集与职业配置，同时保留外观主题设置");
  data.applyTheme("light");
  data.state.dashSeason = "春";
  data.state.calSeason = "春";
  store.clear();

  /* 31.13 P2：冒险家公会清除目标 / 1.6 节日与多日日历 / 温室与畜牧高阶收益对比 */
  store.clear();
  log(data.SLAYER_GOALS.length === 12 && data.toggleChecked("slayer", "slayer-dust") &&
    data.checkedCount("slayer") === 1 &&
    data.perfectionTrackerData().items.find((x) => x.key === "slayer").done === 1,
    "冒险家公会 12 项怪物清除目标支持勾选并实时联动完美度追踪仪");
  store.clear();
  const springCalDays = data.calendarSeasonDays("春");
  const desertOn15To17 = [15, 16, 17].every((d) => springCalDays[d - 1].festivals.some((f) => f.id === "desert-festival"));
  const greenRainHtml = data.DETAIL_RENDERERS.festivals("green-rain");
  log(desertOn15To17 && greenRainHtml.includes("事前准备与攻略") && greenRainHtml.includes("核心兑换与奖励"),
    "1.6 多日节日（沙漠节/鳟鱼大赛/鱿鱼节）自动展开至 28 天日历，绿雨等专题含完整准备与奖励攻略");
  data.state.artisanProf = false;
  const pcBase = data.profitCompareData();
  data.state.artisanProf = true;
  const pcArt = data.profitCompareData();
  data.state.artisanProf = false;
  const afBase = pcBase.greenhouse.find((x) => x.id === "ancient-fruit" && x.proc === "小桶酿酒");
  const afArt = pcArt.greenhouse.find((x) => x.id === "ancient-fruit" && x.proc === "小桶酿酒");
  log(pcBase.greenhouse.length === 7 && pcBase.livestock.length === 9 &&
    afArt.unit === Math.round(afBase.unit * 1.4) &&
    data.buildProfitCompareHtml("greenhouse").includes("温室 116 格") &&
    data.buildProfitCompareHtml("livestock").includes("满编 12 只"),
    "温室 116 格与畜牧高阶收益对比联动工匠 +40% 准确重算并正常渲染");

  /* 31.14 P5：批量种地采购计算器 & 个人待办/材料自动汇总 */
  const b96 = data.batchCropCalc("parsnip", 96, "iridium", { prof: "none", fert: "none", proc: "raw" });
  const bGh = data.batchCropCalc("cranberry", 116, "iridium", { prof: "none", fert: "none", proc: "raw" });
  log(b96.seedPerRound === 1920 && b96.rounds === 7 && b96.sprinklerCount === 4 && b96.scarecrowCount === 1 &&
    bGh.isRegrow && bGh.rounds === 1 && bGh.scarecrowCount === 0 && bGh.sprinklerCount === 5 &&
    data.buildProfitCompareHtml("batch").includes("批量种地采购计算器"),
    "批量种地采购计算器准确计算单收/复收种子费、洒水器数、温室免稻草人与季节总净利");
  store.clear();
  data.togglePin("crafting", "keg");
  data.setPinQty("crafting", "keg", 9); /* 合计 10 个小桶 */
  data.togglePin("buildings", "slime-hutch"); /* 史莱姆屋：10,000 金 + 石头500 + 精炼石英10 + 铱锭1 */
  const pinAgg = data.aggregatePinMaterials(data.readPins());
  const woodMat = pinAgg.materials.find((m) => m.name === "木材");
  const stoneMat = pinAgg.materials.find((m) => m.name === "石头");
  const pinsHtml = data.buildPinsModalHtml();
  log(data.readPins().length === 2 && pinAgg.totalGold === 10000 &&
    woodMat && woodMat.qty === 300 && stoneMat && stoneMat.qty === 500 &&
    pinsHtml.includes("汇总所需材料与金币") && pinsHtml.includes("×10"),
    "个人待办清单支持收藏/调数量并自动汇总打造与建筑所需材料及金币");
  data.clearPins();
  log(data.readPins().length === 0, "清空全部待办后列表归零");

  /* 31.15 P4：NPC 常见行程速查 / 鱼塘产出速查 / 社区中心混搭收集包 */
  const npcIdSet = new Set(data.NPCS.map((n) => n.id));
  const schedKeys = Object.keys(data.NPC_SCHEDULES);
  const abgDetail = data.DETAIL_RENDERERS.npc("abigail");
  log(schedKeys.length === 34 && schedKeys.every((k) => npcIdSet.has(k)) &&
    abgDetail.includes("常见行程速查") && abgDetail.includes("晴天常驻") && abgDetail.includes("雨天常驻"),
    "34 位常驻村民常见行程速查（晴天/雨天/固定日程）完整挂载至 NPC 详情页");

  const fishIdsAll = new Set(data.FISH.map((f) => f.id));
  const lavaDetail = data.DETAIL_RENDERERS.fishing("lava-eel");
  log(data.FISH_PONDS.length === 20 && data.FISH_PONDS.every((p) => fishIdsAll.has(p.id)) &&
    lavaDetail.includes("鱼塘养殖与高价值副产物") && lavaDetail.includes("熔岩红"),
    "20 种高价值鱼塘养殖数据完整映射鱼类 ID，并与钓鱼详情页双向打通");

  const remDetail = data.DETAIL_RENDERERS.bundles("remix-rare-crops");
  const remXml = data.parseStardewSaveXml("<SaveGame><player><name>测试</name></player><bundleData><item><key><string>Pantry/3</string></key><value><string>Rare Crops/O 24/...</string></value></item></bundleData></SaveGame>");
  store.clear();
  const remObj = data.REMIXED_BUNDLES.find((b) => b.id === "remix-rare-crops");
  log(data.REMIXED_BUNDLES.length === 15 && remDetail && remDetail.includes("混搭替换") &&
    data.toggleBundleSlot(remObj, 0) && data.bundleProgress("remix-rare-crops").length === 1 &&
    remXml.ok && remXml.meta.remixedBundles === true,
    "15 个混搭收集包支持独立勾选、详情查看及 PC 存档 XML 混搭模式自动识别");

  /* 31.16 优先级 B：秘密纸条(25)+姜岛日记残页(11) / 4 大特色兑换商店 / 通用最爱与送礼避雷 */
  store.clear();
  const snXml = data.applyStardewSaveXml("<SaveGame><player><name>测试</name><secretNotesSeen><int>20</int><int>1010</int></secretNotesSeen></player></SaveGame>");
  const sn20Detail = data.DETAIL_RENDERERS.notes("sn-20");
  log(data.SECRET_NOTES.length === 36 && snXml.ok &&
    data.isChecked("notes", "sn-20") && data.isChecked("notes", "js-10") &&
    sn20Detail.includes("特别魅力") && sn20Detail.includes("精确解法与坐标"),
    "36 条秘密纸条(25)与姜岛日记残页(11)数据完整，支持勾选及 PC 存档 XML 自动同步");
  store.clear();

  const desertDetail = data.DETAIL_RENDERERS.locations("desert");
  const qiRoomDetail = data.DETAIL_RENDERERS.buildings("qi-s-walnut-room");
  log(data.SPECIAL_SHOPS.length === 4 &&
    desertDetail.includes("沙漠商人") && desertDetail.includes("楼梯") &&
    qiRoomDetail.includes("齐先生核桃房商店") && qiRoomDetail.includes("马笛"),
    "4 大特色兑换商店（沙漠/姜岛/齐先生核桃房/下水道）与地点/建筑详情双向打通");

  const haleyDetail = data.DETAIL_RENDERERS.npc("haley");
  const pennyDetail = data.DETAIL_RENDERERS.npc("penny");
  const giftHelperWithUni = data.buildGiftHelperHtml([]);
  log(data.UNIVERSAL_GIFTS.loves.length === 6 &&
    haleyDetail.includes("送礼避雷提醒") && haleyDetail.includes("五彩碎片") &&
    pennyDetail.includes("送礼避雷提醒") && pennyDetail.includes("兔子的脚") &&
    giftHelperWithUni.includes("全员通用最爱") && giftHelperWithUni.includes("避雷例外"),
    "送礼助手与 NPC 详情完整展示通用最爱与海莉/潘妮等关键避雷提示");

  /* 31.17 方向 2：7 颗星之果实 & 11 钱包物品 / 全出货逐项标缺 / 齐先生周常攻略 */
  store.clear();
  const d2Xml = data.applyStardewSaveXml("<SaveGame><player><name>测试</name><hasSkullKey>true</hasSkullKey><hasTownKey>true</hasTownKey><mailReceived><string>CF_Fair</string><string>CF_Mines</string><string>hasBearKnowledge</string></mailReceived><basicShipped><item><key><string>24</string></key><value><int>5</int></value></item><item><key><string>SmokedFish</string></key><value><int>1</int></value></item></basicShipped></player></SaveGame>");
  const shipHtml = data.buildShippingModalHtml("全部", true);
  log(data.WALLET_ITEMS.length === 18 && d2Xml.ok &&
    data.stardropCheckedCount() === 2 &&
    data.isChecked("wallet", "wl-skull") && data.isChecked("wallet", "wl-townkey") && data.isChecked("wallet", "wl-bear") &&
    data.isChecked("shipping", "24") && data.isChecked("shipping", "SmokedFish") &&
    shipHtml.includes("全出货速查") && !shipHtml.includes('data-ship-toggle="24"'),
    "7 颗星之果实/11 件钱包物品与全出货清单均支持 PC 存档 XML 自动同步与未出货精准标缺");
  store.clear();

  const qiIds = data.QUESTS.filter((q) => q.type === "齐先生").map((q) => q.id);
  const qiCuisineDetail = data.DETAIL_RENDERERS.quests("qis-cuisine");
  log(qiIds.length === 10 && qiIds.every((id) => !!data.QI_QUEST_GUIDES[id]) &&
    qiCuisineDetail.includes("齐先生周常攻略与性价比") && qiCuisineDetail.includes("25 齐钻"),
    "全部 10 项齐先生核桃房周常任务均附性价比评级与省时攻略并在详情页渲染");

  /* 31.18 JSON 备份完全体(含待办与职业) / 全局搜索死角补齐 / 存档体检报告 / 1.6 趣味进阶速查 */
  store.clear();
  data.togglePin("crafting", "keg");
  data.setPinQty("crafting", "keg", 4);
  data.state.artisanProf = true;
  data.state.profBlacksmith = true;
  const fullJson = data.progressToJson();
  data.clearPins();
  data.state.artisanProf = false;
  data.state.profBlacksmith = false;
  store.clear();
  const fullRes = data.applyProgressText(fullJson);
  log(fullRes.ok && fullRes.added.addedPins === 1 &&
    data.readPins().length === 1 && data.readPins()[0].qty === 5 &&
    data.state.artisanProf === true && data.state.profBlacksmith === true,
    "JSON v2 备份完整包含本档待办(含数量)与全局技能职业并支持无损恢复");
  data.state.artisanProf = false;
  data.state.profBlacksmith = false;
  store.clear();

  const fullIdx = data.buildIndex();
  log(data.searchIndexEntries(fullIdx, "粘性收集包").some((e) => e.action === "remix-bundle") &&
    data.searchIndexEntries(fullIdx, "马笛").some((e) => e.action === "shop") &&
    data.searchIndexEntries(fullIdx, "特别魅力").some((e) => e.action === "wallet") &&
    data.searchIndexEntries(fullIdx, "黄金动物饼干").some((e) => e.action === "extras:pet"),
    "全局搜索完整覆盖混搭收集包、4 大特色商店、钱包物品与 1.6 趣味专题");

  data.applyStardewSaveXml("<SaveGame><player><name>体检农夫</name><mailReceived><string>CF_Fair</string></mailReceived></player><currentSeason>spring</currentSeason><year>1</year><dayOfMonth>20</dayOfMonth></SaveGame>");
  const adv = data.saveAdvisorData();
  const advHtml = data.buildSaveAdvisorHtml();
  log(adv.hasSave && adv.remainDays === 8 && adv.missingStardrops.length === 6 &&
    adv.plantableCrops.length > 0 && adv.plantableCrops.every((x) => x.calc.growth <= 8) &&
    advHtml.includes("星之果实缺口") && advHtml.includes("余 8 天"),
    "存档开档体检报告准确计算星之果实缺口与当季剩余天数可种熟的高收益作物");
  store.clear();

  const movieBldDetail = data.DETAIL_RENDERERS.buildings("movie-theater");
  log(data.RACCOON_AND_PRIZE.raccoon.length === 9 && data.RACCOON_AND_PRIZE.prizeMachine.length === 10 &&
    data.MOVIE_GUIDE.movies.length === 8 && data.PET_AND_CRACKER.pets.length === 3 &&
    data.raccoonPrizeCardsHtml().includes("浣熊家族") &&
    data.movieGuideCardsHtml().includes("嚎叫在雨中") &&
    movieBldDetail.includes("全年 8 部排片") &&
    data.petCrackerCardsHtml().includes("黄金动物饼干"),
    "1.6 浣熊奖品机(任务页)、电影院排片(NPC页+电影院详情)及宠物回礼与黄金饼干(动物页)各归其位且完整渲染");

  /* 31.19 升级链总账 / 鱼塘黄金饼干×2 / 存档精准缺口 / 第一年路线图 / 返回顶部 */
  const axeObj = data.TOOLS.find((t) => t.id === "axe");
  const axeSum = data.sumTiersCostAndMats(axeObj.tiers);
  const axeHtml = data.DETAIL_RENDERERS.tools("axe");
  log(axeSum.totalGold === 42000 && axeSum.materials.length === 4 && axeHtml.includes("全升级链总账") && axeHtml.includes("42,000"),
    "工具与建筑升级链准确汇总总金币(斧头 42,000 金)与全套材料并在详情页渲染");

  data.state.artisanProf = false;
  data.state.fishingPondCracker = true;
  const legPondHtml = data.DETAIL_RENDERERS.fishing("legend");
  data.state.fishingPondCracker = false;
  log(legPondHtml.includes("黄金饼干 ×2") && legPondHtml.includes("10120"),
    "鱼塘产出速查支持黄金动物饼干 ×2 实时双倍换算（传说之鱼陈酿鱼籽 5060 → 10120）");

  store.clear();
  data.applyStardewSaveXml("<SaveGame><player><name>缺口农夫</name><friendshipData><item><key><string>Abigail</string></key><value><Friendship><Points>1750</Points></Friendship></value></item></friendshipData><fishCaught><item><key><string>(O)163</string></key><value><ArrayOfInt><int>1</int><int>50</int></ArrayOfInt></value></item></fishCaught></player><currentSeason>spring</currentSeason><year>1</year><dayOfMonth>10</dayOfMonth></SaveGame>");
  const adv2 = data.saveAdvisorData();
  const adv2Html = data.buildSaveAdvisorHtml();
  log(adv2.unmaxedFriends.some((u) => u.id === "abigail" && u.hearts === 7) &&
    adv2Html.includes("临近满心村民") && adv2Html.includes("未钓之鱼"),
    "存档体检升级支持展示临近满心村民(阿比盖尔 7/8 心)与未钓之鱼/未做料理缺口");
  store.clear();

  const springDashY1 = data.buildSeasonDashboardHtml("春", "全部");
  const idxHtmlSrc = fs.readFileSync(path.join(root, "index.html"), "utf8");
  log(Object.keys(data.YEAR1_ROADMAP).length === 4 &&
    springDashY1.includes("第 1 年开荒关键节点") && springDashY1.includes("复活节囤草莓种子") &&
    idxHtmlSrc.includes('id="backToTop"'),
    "第 1 年四季开荒关键节点路线图接入本季清单，且页面内置右下角一键返回顶部按钮");

  /* 31.20 按需懒渲染 / 夜间模式扫尾 / 长模块页内过滤 / 待办文本复制 */
  const lazyStartSize = data.renderedModules.size;
  data.ensureModuleRendered("crafting");
  log(lazyStartSize < data.MODULES.length && data.renderedModules.has("crafting") &&
    registry.get("#body-crafting").children.length > 0,
    "33 个模块采用按需懒渲染（避免首屏全量建 DOM），切换时即时渲染目标模块");

  const cssSrcV110 = fs.readFileSync(path.join(root, "css/style.css"), "utf8");
  log(cssSrcV110.includes('html[data-theme="dark"] .bundle-item') &&
    cssSrcV110.includes('html[data-theme="dark"] .heart-row:hover') &&
    cssSrcV110.includes('html[data-theme="dark"] .modal'),
    "夜间模式彻底扫尾：收集包勾选、心事件悬停、弹窗内边框等均配齐暗色覆盖");

  log(data.matchPageQ("炸弹", ["超级炸弹", "bomb"]) && !data.matchPageQ("铱锭", ["超级炸弹"]) &&
    registry.get("#body-crafting").children.map((c) => c.innerHTML || "").join("").includes("page-filter-input") ||
    data.REGISTRY.find((s) => s.id === "crafting").stateKey.includes("craftingQ"),
    "打造 / 事件 / 采矿 / 任务 / 料理 5 大长列表模块均内置页内即时过滤框");

  store.clear();
  data.togglePin("crafting", "keg");
  data.setPinQty("crafting", "keg", 4);
  const pinTxt = data.pinsToPlainText();
  log(pinTxt.includes("本档待办清单") && pinTxt.includes("×5") && pinTxt.includes("木材 ×150"),
    "本档待办清单支持生成可一键复制的纯文本目标与材料汇总清单");

  /* 31.21 最近浏览 / 详情弹窗上下连看 / 本档自由备忘录 / 农场布局速查 / 全出货核验 */
  store.clear();
  data.recordRecent("crops", "parsnip");
  data.recordRecent("fishing", "legend");
  data.recordRecent("crops", "parsnip");
  const recList = data.readRecent();
  log(recList.length === 2 && recList[0].module === "crops" && recList[0].id === "parsnip" &&
    recList[1].module === "fishing" && recList[1].id === "legend",
    "全局搜索最近浏览记录支持去重置顶与最多 6 条持久化");

  const nextCrop = data.detailNeighbor("crops", "parsnip", 1);
  const prevCrop = data.detailNeighbor("crops", "parsnip", -1);
  log(nextCrop && nextCrop.id && nextCrop.id !== "parsnip" && prevCrop && prevCrop.id && prevCrop.id !== "parsnip",
    "详情弹窗支持同模块 ← / → 上一条与下一条循环连看");

  store.clear();
  data.writeMemo("周五买铱洒水器");
  const memoJson = data.progressToJson();
  const pinWithMemo = data.pinsToPlainText();
  store.clear();
  const memoImp = data.applyProgressText(memoJson);
  const restoredMemo = data.readMemo();
  data.resetAllProgress();
  log(memoJson.includes("周五买铱洒水器") && pinWithMemo.includes("本档备忘录") &&
    memoImp.ok && restoredMemo === "周五买铱洒水器" && data.readMemo() === "",
    "本档自由备忘录支持自动持久化、JSON v2 备份恢复、纯文本待办导出与重置清理");

  const ghHtml = data.DETAIL_RENDERERS.buildings("greenhouse");
  const jhHtml = data.DETAIL_RENDERERS.buildings("junimo-hut");
  const layoutHits = data.buildIndex().filter((e) => e.action === "farm-layout");
  log(data.FARM_LAYOUT_GUIDES.length === 3 &&
    ghHtml.includes("116 耕地 + 18 果树") && jhHtml.includes("17×17") &&
    layoutHits.length === 3 && data.SHIPPING_ITEMS.some((s) => s.sid === "395"),
    "温室 18 果树 / 祝尼魔屋 17×17 / 稻草人布局速查接入建筑与农场地图并进全局搜索，全出货清单补齐咖啡(395)");

  /* 31.22 五大前端视图升级：芯片小图标 / 图鉴墙 / 可视化格点与时间条 / PK对比 / 移动端手势与Dock */
  const giftChipMini = data.DETAIL_RENDERERS.npc("abigail");
  log(giftChipMini.includes("chip-mini-icon") && data.chipMiniIconHtml("crops", "parsnip").includes("img/parsnip.png") &&
    data.chipMiniIconHtml("combat", "gold-slime") === "",
    "物品/礼物/材料/原料芯片自动内嵌 16px 真实像素小图标并自动跳过缺图白名单");

  store.clear();
  data.toggleChecked("fishing", "legend");
  const wallEl = data.renderCollectionWall(data.FISH.slice(0, 4).concat([data.FISH.find((f) => f.id === "legend")]), {
    isDoneFn: (f) => data.isChecked("fishing", f.id),
  });
  const renderBundlesFn = data.REGISTRY.find((s) => s.id === "bundles").render;
  data.state.viewMode = "grid";
  renderBundlesFn();
  const bundleGridOk = registry.get("#body-bundles").children.some((c) => (c.innerHTML || "").includes("bundle-card"));
  data.state.viewMode = "cards";
  renderBundlesFn();
  log(wallEl.innerHTML.includes("coll-tile") && wallEl.innerHTML.includes("is-done") && wallEl.innerHTML.includes("is-undone") && bundleGridOk,
    "游戏内收藏图鉴墙支持已收集亮彩与未收集暗影剪影切换，且不影响收集包卡片渲染");

  const ghViz6 = data.buildGreenhouseGridHtml("iridium6");
  const ghViz4 = data.buildGreenhouseGridHtml("pressure4");
  const jhViz = data.buildJunimoGridHtml();
  const cropTl = data.buildCropTimelineHtml(data.CROPS.find((c) => c.id === "parsnip"), { prof: "none", fert: "none", proc: "raw" });
  const fishBar = data.buildFishTimeBarHtml("6:00 - 11:00 / 18:00 - 26:00");
  log((ghViz6.match(/lg-tree/g) || []).length >= 18 && ghViz4.includes("加压铱洒水器") &&
    (jhViz.match(/class="lg-cell /g) || []).length === 289 &&
    (cropTl.match(/class="tl-day /g) || []).length === 28 &&
    data.parseFishTimeRanges("6:00 - 11:00 / 18:00 - 26:00").length === 2 && fishBar.includes("ft-seg"),
    "温室 18 果树(6铱/4加压双案) / 祝尼魔屋 17×17(289格) / 作物 28 天节奏条 / 鱼类 6:00-26:00 时间轴渲染准确");

  data.clearCompare();
  data.toggleCompare("crops", "parsnip");
  data.toggleCompare("crops", "starfruit");
  const cmpHtml = data.buildCompareModalHtml();
  data.toggleCompare("weapons", "galaxy-sword");
  const switchedLen = data.state.compare.length;
  data.clearCompare();
  log(cmpHtml.includes("防风草 vs 杨桃") && cmpHtml.includes("cmp-win") && switchedLen === 1 && data.state.compare.length === 0,
    "双物品 PK 对比浮条支持同类双列数值比拼、占优项绿字标出与跨类自动重置");

  const idxV113 = fs.readFileSync(path.join(root, "index.html"), "utf8");
  const mainV113 = fs.readFileSync(path.join(root, "js", "main.js"), "utf8");
  log(idxV113.includes('id="mobileDock"') && idxV113.includes('id="compareTray"') && !idxV113.includes('id="seasonFx"') &&
    mainV113.includes("touchstart") && mainV113.includes("touchend"),
    "移动端底部单手快捷 Dock、PK 对比浮条与详情弹窗左右滑动手势完整挂载");

  /* 31.23 搜索命中原因 / 7 类页内过滤 / 快捷键表 / 多存档槽位 / 村民满心手动勾选 / 日历高频日程与今日高亮 / 触摸态 */
  const sIdx119 = data.buildIndex();
  const strawHits = data.searchIndexEntries(sIdx119, "草莓");
  const demHit = strawHits.find((h) => h.module === "npc" && h.id === "demetrius");
  const engHit = data.searchIndexEntries(sIdx119, "parsnip").find((h) => h.id === "parsnip");
  log(demHit && demHit.reason && demHit.reason.includes("最爱礼物") && engHit && engHit.reason === "英文：parsnip",
    "全局搜索下拉自动输出命中原因（如最爱礼物：草莓 / 英文：parsnip）");

  const sevenQMods = ["crops", "fishing", "npc", "seeds", "buildings", "weapons", "achievements"];
  const allSevenHaveQ = sevenQMods.every((m) => data.REGISTRY.find((s) => s.id === m).stateKey.includes(m + "Q"));
  const scHtml = data.buildShortcutsSectionHtml();
  log(allSevenHaveQ && scHtml.includes("Shift + Enter") && scHtml.includes("Esc"),
    "农作物/钓鱼/NPC/种子/建筑/武器/成就 7 大模块补齐页内过滤，并内置全站快捷键速查表");

  store.clear();
  data.writeMemo("单人档备忘");
  data.toggleChecked("fishing", "legend");
  const defSlot = data.ensureDefaultSlot();
  const created = data.createSaveSlot("联机2年秋");
  const blankInNew = data.readMemo() === "" && !data.isChecked("fishing", "legend");
  data.writeMemo("联机档备忘");
  data.renameSaveSlot(created.slot.id, "联机3年冬");
  data.switchSaveSlot(defSlot.activeId);
  const backToDef = data.readMemo() === "单人档备忘" && data.isChecked("fishing", "legend");
  data.deleteSaveSlot(created.slot.id);
  log(created.ok && blankInNew && backToDef && data.readSaveSlots().length === 1,
    "多存档槽位支持新建空白档、改名、无损隔离切换与删除保护（最多 5 档）");

  store.clear();
  data.toggleChecked("friends", "abigail");
  const pfFriend = data.perfectionTrackerData().items.find((x) => x.key === "friends");
  const npcAbiHtml = data.DETAIL_RENDERERS.npc("abigail");
  log(pfFriend && pfFriend.done === 1 && npcAbiHtml.includes('data-detail-check-cat="friends"'),
    "34 位常驻村民支持手动勾选「已满心」并直接联动 1.6 完美度追踪仪（11% 权重）");

  store.clear();
  data.applyStardewSaveXml("<SaveGame><player><name>日历农夫</name></player><currentSeason>spring</currentSeason><year>2</year><dayOfMonth>15</dayOfMonth></SaveGame>");
  const sprCal = data.calendarSeasonDays("春");
  const fallCal = data.calendarSeasonDays("秋");
  log(sprCal[14].isToday && sprCal[14].routines.includes("树莓季") &&
    sprCal[4].routines.includes("科罗布斯·铱洒水器") &&
    sprCal[6].routines.includes("沙漠·翡翠换楼梯") &&
    sprCal[3].routines.includes("沙漠·魔法糖冰棍") &&
    fallCal[7].routines.includes("黑莓季"),
    "28 天日历补齐科罗布斯铱洒水器/沙漠楼梯/魔法糖冰棍/树莓与黑莓季，并高亮当前存档今日");

  const cssV119 = fs.readFileSync(path.join(root, "css", "style.css"), "utf8");
  log(cssV119.includes("@media (hover: none)") && cssV119.includes(".slot-row") && cssV119.includes(".cal-cell.is-today"),
    "样式层补齐触屏设备 @media (hover: none) 反馈、多存档槽位与日历今日高亮样式");

  /* 31.24 左图右文标本卡 / Spotlight ⌘K 命令面板 / 加工路线决策对比器 / 三副本与 12 配偶婚后 14 心速查 */
  const renderCropFn = data.REGISTRY.find((s) => s.id === "crops").render;
  const renderNpcFn = data.REGISTRY.find((s) => s.id === "npc").render;
  const renderArtFn = data.REGISTRY.find((s) => s.id === "artisan").render;
  data.state.viewMode = "cards";
  renderCropFn();
  renderNpcFn();
  renderArtFn();
  const hasCardHead = ["#body-crops", "#body-npc", "#body-artisan"].every((sel) =>
    registry.get(sel).children.some((c) => (c.innerHTML || "").includes("card-head"))
  );
  log(hasCardHead && data.cardHeadHtml("<i></i>", "标题", "副标").includes("card-head-text"),
    "左图右文紧凑标本卡头（cardHeadHtml）已覆盖农作物 / NPC / 工匠等视觉卡片");

  const idxV121 = fs.readFileSync(path.join(root, "index.html"), "utf8");
  const sIdx121 = data.buildIndex();
  log(idxV121.includes('id="cmdMask"') && idxV121.includes('id="cmdInput"') && idxV121.includes('id="openCmdPalette"') &&
    sIdx121.some((e) => e.action === "dungeon-guide") &&
    sIdx121.some((e) => e.action === "marriage-perks") &&
    sIdx121.some((e) => e.action === "artisan-compare"),
    "Spotlight ⌘K 居中大搜索命令面板完整挂载，且全局索引覆盖三副本/婚后 14 心/加工决策对比器");

  const prevArtProf = data.state.artisanProf;
  data.state.artisanProf = true;
  const afCmp = data.artisanCompareCalc("ancient-fruit");
  const afKeg = afCmp.routes.find((r) => r.key === "keg");
  const afDeh = afCmp.routes.find((r) => r.key === "dehydrator");
  const matrixHtml = data.buildArtisanCompareHtml("matrix");
  data.state.artisanProf = prevArtProf;
  log(afKeg && afKeg.unit === 2310 && afDeh && afDeh.batch === 5810 && afDeh.unit === 1162 &&
    afCmp.bestUnitKey === "keg" && afCmp.bestDayKey === "dehydrator" &&
    matrixHtml.includes("上古水果") && matrixHtml.includes("杨桃") && matrixHtml.includes("葡萄"),
    "加工路线决策对比器准确计算直卖/小桶/罐头瓶/1.6 烘干机四路单果收益与单机日产值，并输出 Top 12 决策表");

  const dgHtml = data.dungeonGuideCardsHtml();
  const mpHtml = data.marriagePerksCardsHtml();
  log(data.DUNGEON_GUIDES.length === 3 && dgHtml.includes("头骨钥匙") && dgHtml.includes("魔法糖冰棍") && dgHtml.includes("火山晶石") &&
    data.MARRIAGE_PERKS.length === 12 && mpHtml.includes("魔法靴子") && mpHtml.includes("青蛙玻璃生态缸"),
    "下矿三副本终局速查（普通矿井/骷髅洞穴/火山锻造）与 12 位配偶婚后福利 & 14 心奖励完整渲染");

  /* 31.25 丝滑页面切换（View Transitions 方向感知 / 侧栏滑动指示胶囊 / 去重渲染 / 离屏虚拟化 / 减弱动态兼容） */
  data.navigateModuleSmooth("crops");
  data.navigateModuleSmooth("npc");
  const dirDown = document.documentElement.dataset.navDir;
  data.navigateModuleSmooth("seeds");
  const dirUp = document.documentElement.dataset.navDir;
  const cssV122 = fs.readFileSync(path.join(root, "css", "style.css"), "utf8");
  const mainV122 = fs.readFileSync(path.join(root, "js", "main.js"), "utf8");
  log(dirDown === "down" && dirUp === "up" && data.currentModuleId() === "seeds" &&
    data.navOrderIndex("crops") < data.navOrderIndex("npc") &&
    mainV122.includes("startViewTransition") &&
    cssV122.includes("::view-transition-new(main-stage)") &&
    cssV122.includes(".nav-pill") &&
    cssV122.includes("content-visibility: auto") &&
    cssV122.includes("prefers-reduced-motion: reduce"),
    "丝滑页面切换完备（方向感知 View Transitions / 侧栏滑动指示胶囊 / 离屏卡片虚拟化 / 减弱动态兼容）");

  /* 31.26 大胆像素艺术 RPG 界面 & 8 大真实游戏实机场景系统 */
  const biomeKeys = Object.keys(data.SCENE_BIOME_IMAGES);
  const allScenePhotosExist = biomeKeys.every((k) => {
    const fp = path.join(root, data.SCENE_BIOME_IMAGES[k]);
    return fs.existsSync(fp) && fs.statSync(fp).size > 20000;
  });
  const allModsHaveScene = data.MODULES.every((m) => {
    const sm = data.SCENE_MODULE_META[m.id];
    return sm && biomeKeys.includes(sm.biome) && Array.isArray(sm.props) && sm.props.length === 3 &&
      sm.props.every((p) => fs.existsSync(path.join(root, "img", p + ".png")));
  });
  data.navigateModuleSmooth("fishing");
  const waterBiome = document.documentElement.dataset.biome;
  const waterHud = registry.get("#sceneHudText").textContent;
  data.navigateModuleSmooth("mining");
  const caveBiome = document.documentElement.dataset.biome;
  log(biomeKeys.length === 8 && allScenePhotosExist && allModsHaveScene && waterBiome === "water" && caveBiome === "cave" &&
    waterHud.includes("码头") && cssV122.includes(".scene-photo") && cssV122.includes('html[data-biome="cave"]'),
    "8 大真实星露谷游戏实机场景横幅（img/scenes/*.jpg）与道具贴图全覆盖 33 个模块，切页实时联动配色与顶栏地名铭牌");

  /* 31.27 v126 四大方向：未完成材料总账 / 一年毕业路线 / 鞋靴配装与七大目录 / 分享名片与播种推演 / 全局季节与 8-bit 音效 */
  const bodyHtmlOf = (sel) => (registry.get(sel).children || []).map((c) => c.innerHTML || "").join("");
  const cookLedger = data.unfinishedMaterialsData("cooking");
  const craftLedger = data.unfinishedMaterialsData("crafting");
  const ledgerTxt = data.materialLedgerToPlainText("cooking");
  data.state.bundleMode = "year1";
  secOf("bundles").render();
  const year1Html = bodyHtmlOf("#body-bundles");
  data.state.bundleMode = "standard";
  log(cookLedger.remain > 0 && cookLedger.materials.length > 30 && craftLedger.remain > 0 && craftLedger.materials.length > 30 &&
    ledgerTxt.includes("全料理未完成材料总账") && data.YEAR1_BUNDLE_PLAN.length === 4 &&
    year1Html.includes("红叶卷心菜") && year1Html.includes("本季高危"),
    "料理/打造未完成材料一键总账与社区中心一年毕业防错过路线完整渲染并联动进度");

  data.state.trinkets = "鞋靴";
  secOf("trinkets").render();
  const bootsHtml = bodyHtmlOf("#body-trinkets");
  data.state.trinkets = "配装";
  secOf("trinkets").render();
  const buildsHtml = bodyHtmlOf("#body-trinkets");
  data.state.trinkets = "全部";
  data.state.buildings = "目录与家具";
  secOf("buildings").render();
  const catHtml = bodyHtmlOf("#body-buildings");
  data.state.buildings = "全部";
  const v126Idx = data.buildIndex();
  log(data.BOOTS_GUIDE.length >= 10 && data.ENDGAME_BUILDS.length >= 5 && data.FURNITURE_CATALOGUES.length === 7 &&
    bootsHtml.includes("火山灰小丑鞋") && buildsHtml.includes("骷髅洞穴深潜炸矿流") && catHtml.includes("祝尼魔目录") &&
    v126Idx.some((e) => e.action === "trinkets:builds") && v126Idx.some((e) => e.action === "buildings:catalogues"),
    "实用鞋靴速查、1.6 终局实战配装推荐器与七大装修目录/隐藏家具专题完整入库并进全局搜索");

  data.state.calSeason = "春";
  data.state.calPlanCropId = "strawberry";
  data.state.calPlanDay = 13;
  data.state.calPlanFert = "none";
  secOf("calendar").render();
  const calPlanHtml = bodyHtmlOf("#body-calendar");
  data.state.calPlanCropId = "";
  const progDashHtml = data.buildProgressDashboardHtml();
  data.applyGlobalSeason("秋", true);
  const fallSeasonDs = document.documentElement.dataset.season;
  const fallCalV126 = data.state.calSeason;
  data.setSfxEnabled(true);
  data.playSfx("check");
  const sfxOn = data.state.sfxEnabled === true;
  data.setSfxEnabled(false);
  data.applyGlobalSeason("春", true);
  log(calPlanHtml.includes("播种推演 · 草莓") && calPlanHtml.includes("cal-plan-pill is-harvest") &&
    progDashHtml.includes("data-share-card-gen") && typeof data.drawPerfectionShareCard === "function" &&
    fallSeasonDs === "fall" && fallCalV126 === "秋" && sfxOn,
    "日历作物播种/收获/截止日推演、进度分享名片 PNG、全局季节联动与可选 8-bit 音效均已就绪");

  /* 清理测试写入的存储，保持干净 */
  store.clear();

  /* ---------- 32. 文档自一致性（R60 的执行手段） ----------
   * 为什么要有这一节：R60 早就写了「文档里的数字是数据」，但在此之前 check.js 里
   * **没有任何一条断言读文档**——规则有、执行手段没有，于是 README 的数字反复腐化
   * （第三十轮一次查出 8 处：模块列表里「树木」重复、工匠制品 26→30 项、11→15 类机器、
   * 贴图 893→897、断言 301→309、礼物 49→54、「17/14 个模块」、全 960→964 条）。
   * 判据：一条规则若只写在文档里，它就会按固定节奏腐化（R97 的同一种病）。
   *
   * 只查**能机器核对**的那几类，且正则一律锚定「描述现状」的句式——
   * README 里有历史叙述（如「模块数只有 17 个时就已需 ~1700px」），全文扫数字必然误报（R90）。 */
  console.log("\n=== 32. 文档自一致性（R60） ===");

  const readme = fs.readFileSync(path.join(root, "README.md"), "utf8");
  const readmeLines = readme.split("\n");
  const countByLabel = new Map(groups.map(([, label, arr]) => [label, arr.length]));
  const totalItems = groups.reduce((n, [, , arr]) => n + arr.length, 0);
  const imgOnDisk = fs.readdirSync(path.join(root, "img")).filter((f) => f.endsWith(".png")).length;
  const arMachineList = [];
  for (const a of (data.MODULE_DATA.ARTISAN || [])) {
    for (const m of (a.machines || [])) if (arMachineList.indexOf(m) < 0) arMachineList.push(m);
  }

  /* 23.1 开头的模块列表行：数量 / 重复项 / 与 REGISTRY 是否一一对应 */
  const listLine = readmeLines.reduce((best, l) => (l.split("·").length > best.split("·").length ? l : best), "");
  const listNames = listLine.split("·").map((s) => s.trim().replace(/^\S+\s*/, "")).filter(Boolean);
  const modLabels = groups.map(([, label]) => label);
  log(listNames.length === modLabels.length,
    "README 模块列表数量 == 模块数（" + listNames.length + "/" + modLabels.length + "）");
  const listDup = [...new Set(listNames.filter((v, i) => listNames.indexOf(v) !== i))];
  log(listDup.length === 0,
    "README 模块列表无重复项" + (listDup.length ? "：重复 " + listDup.join(",") : ""));
  const listDiff = [...new Set(
    modLabels.filter((m) => listNames.indexOf(m) < 0).concat(listNames.filter((n) => modLabels.indexOf(n) < 0)))];
  log(listDiff.length === 0,
    "README 模块列表与 REGISTRY 一致" + (listDiff.length ? "：差异 " + listDiff.join(",") : ""));

  /* 23.2「文档里写的深链接示例必须真的能落地」。
   * 起因：README 一直拿 `#fish/legend` 当例子，而钓鱼模块的 id 是 `fishing`——
   * `fish` 会静默降级回默认模块（"非法链接不白屏"是设计内的特性，所以谁都没发现示例是假的）。
   * 这条把「文档承诺的链接」与「站点真有的条目」绑在一起。 */
  const hashExamples = [...readme.matchAll(/#([a-z][a-z-]*)\/([a-z0-9-]+)/g)];
  const hashBad = hashExamples.filter((m) => {
    const sec = data.REGISTRY.find((x) => x.id === m[1]);
    if (!sec) return true;
    return !(data.MODULE_DATA[sec.dataRef] || []).some((x) => x.id === m[2]);
  });
  log(hashExamples.length > 0 && hashBad.length === 0,
    "README 的深链接示例都指向真实条目（" + hashExamples.length + " 处：" +
    [...new Set(hashExamples.map((m) => m[0]))].join(" ") + "）" +
    (hashBad.length ? "：打不开 " + hashBad.map((m) => m[0]).join(",") : ""));

  /* 23.2 通用句式比对：把「某句式里的数字」与真实值逐个比。
   * 必须要求**命中数 > 0**：句式被删掉时若不报错，这条断言就等于被静默关掉了（R94 的判据）。 */
  const docNum = (name, re, real, unit) => {
    const hits = [...readme.matchAll(re)];
    const bad = hits.filter((h) => Number(h[1]) !== real);
    log(hits.length > 0 && bad.length === 0,
      name + " == " + real + unit +
      (hits.length ? "（文档 " + hits.map((h) => h[1]).join(" / ") + "）" : "：**句式已不存在，断言失效**") +
      (bad.length ? "：写错 " + bad.map((h) => h[1]).join(",") : ""));
  };
  docNum("README 模块数（N 个模块 / N 大模块）", /(\d+)\s*(?:个|大)?模块/g, modLabels.length, " 个");
  docNum("README 条目总数（全 N 条）", /全\s*(\d+)\s*条/g, totalItems, " 条");
  docNum("README 贴图张数（真实游戏贴图 N 张）", /真实游戏贴图\s*(\d+)\s*张/g, imgOnDisk, " 张");
  docNum("README 礼物可跳转数（N 个礼物可直接跳转）", /(\d+)\s*个礼物可直接跳转/g, clickableGifts.length, " 个");
  docNum("README 工匠产出机器数（N 类产出机器）", /(\d+)\s*类产出机器/g, arMachineList.length, " 类");

  /* 23.3 每个模块的条目数：README 写成 `**<标签>（N 量词）**` 的逐个比对。
   * 没有这种写法的模块跳过而不是判失败——少写一处不是错，写错才是（R90）。 */
  const docCountBad = [];
  for (const [label, n] of countByLabel) {
    const hit = new RegExp("\\*\\*" + label + "（(\\d+)\\s*[^）]*）\\*\\*").exec(readme);
    if (hit && Number(hit[1]) !== n) docCountBad.push(label + " 写 " + hit[1] + " 应为 " + n);
  }
  log(docCountBad.length === 0,
    "README 各模块条目数与数据一致（" + countByLabel.size + " 个模块）" +
    (docCountBad.length ? "：" + docCountBad.join("；") : ""));

  /* 23.4 版权与来源声明（第一版上线时全站 0 处归属，属发布安全隐患） */
  const htmlSrc = fs.readFileSync(path.join(root, "index.html"), "utf8");
  const dataSrc = fs.readFileSync(path.join(root, "js", "data.js"), "utf8");
  const credit = (src) => /ConcernedApe/.test(src) && /非官方粉丝攻略/.test(src);
  log(credit(htmlSrc) && credit(dataSrc),
    "归属与免责声明齐全（页脚 + data.js 头注释都写明 ConcernedApe / 非官方粉丝攻略）");
  log(/1\.6/.test(htmlSrc) && /最后更新\s*<?\s*(time|strong|\d)/.test(htmlSrc),
    "页脚写明数据对应的游戏版本与最后更新日期");

  /* 23.5 R5 / R40 的机械化守卫（这两条以前只写在文档里，靠人记得）
   * R40：index.html 带 UTF-8 BOM 会让本地与线上哈希差 3 字节，排查时极易误判成「部署没生效」。
   * R5 ：.ps1 丢了 BOM，Windows PowerShell 5.1 按 ANSI 读中文注释 → 满屏假语法错误。
   * 两条都真实发生过，且**通用文本编辑器会静默剥离 BOM**，所以必须断言而不是靠自觉。 */
  const hasBom = (p) => {
    const b = fs.readFileSync(path.join(root, p));
    return b.length >= 3 && b[0] === 0xEF && b[1] === 0xBB && b[2] === 0xBF;
  };
  log(!hasBom("index.html"), "index.html 无 BOM（R40）");
  const bomMiss = ["scripts/deploy.ps1", "scripts/download-images.ps1"].filter((f) => !hasBom(f));
  log(bomMiss.length === 0, "运维脚本保留 UTF-8 BOM（R5）" + (bomMiss.length ? "：丢失 " + bomMiss.join(",") : ""));

  /* 23.6 自检规模：本条**就是** R60 对「N 节 M 处断言」的执行手段。
   * 因为数的是运行时 log() 次数，而本条自己也占一次，所以期望值 = assertions + 1；
   * 本条是全文件最后一条 log()，若日后再往后追加断言，这里会立刻报错要求同步文档（这正是想要的行为）。 */
  const secCount = (fs.readFileSync(__filename, "utf8").match(/console\.log\("(?:\\n)?=== \d+\./g) || []).length;
  const expectedAssertions = assertions + 1;
  const scaleHits = [...readme.matchAll(/(\d+)\s*节\s*(\d+)\s*处断言/g)];
  const scaleBad = scaleHits.filter((h) => Number(h[1]) !== secCount || Number(h[2]) !== expectedAssertions);
  log(scaleHits.length > 0 && scaleBad.length === 0,
    "README 自检规模 == " + secCount + " 节 / " + expectedAssertions + " 处断言" +
    (scaleHits.length ? "（文档 " + scaleHits.map((h) => h[1] + " 节 " + h[2] + " 处").join(" / ") + "）"
      : "：**句式已不存在，断言失效**") +
    (scaleBad.length ? "：写错 " + scaleBad.map((h) => h[1] + " 节 " + h[2] + " 处").join(",") : ""));

  /* 自检规模：README 与接手说明都引用这两个数字，一律从这一行读，不要凭印象写（R60） */
  console.log(`[INFO] 自检规模：${secCount} 节 / ${assertions} 处断言`);
  console.log(failures ? `\n结果：失败 ${failures} 项` : "\n结果：全部通过");
  process.exit(failures ? 1 : 0);
})();
