/* ============================================================
 * 星露谷物语 · 攻略站 —— 进度存储与存档导入（js/storage.js）
 * 收集包 / 博物馆 / 11 类图鉴勾选、JSON v2 备份恢复、PC 存档 XML 一键解析与重置
 * ============================================================ */
"use strict";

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
const CHECKLIST_CATS = ["fishing", "cooking", "crafting", "achievements", "books", "walnuts", "mastery", "slayer", "notes", "wallet", "shipping", "friends"];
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
  if (cat === "friends") {
    const ids = Object.keys(NPC_SCHEDULES);
    let n = 0;
    for (let i = 0; i < ids.length; i++) if (sub[ids[i]] === true) n++;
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
  const checklist = { fishing: {}, cooking: {}, crafting: {}, achievements: {}, books: {}, walnuts: {}, mastery: {}, slayer: {}, notes: {}, wallet: {}, shipping: {}, friends: {} };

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
    if (hearts >= needHearts) {
      checklist.friends[n.id] = true;
    } else {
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
    if (typeof applyGlobalSeason === "function") applyGlobalSeason(parsed.meta.season, true);
    writeSetting(DASH_SEASON_KEY, parsed.meta.season);
    writeSetting(CAL_SEASON_KEY, parsed.meta.season);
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

/* ============================================================
 * 多存档槽位管理（最多 5 档：单人 / 联机 / 1.6 新档随时切换）
 * 切换时自动保存当前工作态进活跃槽，再完整载入目标槽快照。
 * ============================================================ */
const SLOTS_KEY = "xlg.saveSlots.v1";
const ACTIVE_SLOT_KEY = "xlg.activeSlot.v1";
const MAX_SAVE_SLOTS = 5;

function readSaveSlots() {
  try {
    const raw = localStorage.getItem(SLOTS_KEY);
    const arr = raw ? JSON.parse(raw) : null;
    if (!Array.isArray(arr)) return [];
    return arr.filter((x) => x && typeof x.id === "string" && typeof x.name === "string").slice(0, MAX_SAVE_SLOTS);
  } catch (err) { return []; }
}
function writeSaveSlots(list) {
  try { localStorage.setItem(SLOTS_KEY, JSON.stringify((list || []).slice(0, MAX_SAVE_SLOTS))); } catch (err) { /* 忽略 */ }
}
function getActiveSlotId() {
  return readSetting(ACTIVE_SLOT_KEY) || "";
}
function captureFullSlotData() {
  return {
    snapshot: progressSnapshot(),
    perfection: readPerfectionMeta(),
  };
}
function restoreFullSlotData(data) {
  resetAllProgress();
  if (typeof clearPins === "function") clearPins();
  const snap = data && data.snapshot;
  if (snap && typeof snap === "object") {
    const norm = normalizeImported(snap);
    if (norm.ok) {
      mergeProgress(norm.bundle, norm.museum, norm.checklist, norm.pins, norm.profs, norm.memo);
    }
  }
  writePerfectionMeta((data && data.perfection) || null);
}
function ensureDefaultSlot() {
  let list = readSaveSlots();
  let activeId = getActiveSlotId();
  if (!list.length) {
    const sv = readPerfectionMeta();
    const defName = (sv && sv.farmName) ? (sv.farmName + "农场") : "默认存档";
    const first = { id: "slot-1", name: defName, updatedAt: new Date().toISOString(), data: captureFullSlotData() };
    list = [first];
    activeId = first.id;
    writeSaveSlots(list);
    writeSetting(ACTIVE_SLOT_KEY, activeId);
  } else if (!list.some((x) => x.id === activeId)) {
    activeId = list[0].id;
    writeSetting(ACTIVE_SLOT_KEY, activeId);
  }
  return { list, activeId };
}
function syncActiveSlot() {
  const { list, activeId } = ensureDefaultSlot();
  const cur = list.find((x) => x.id === activeId);
  if (cur) {
    cur.data = captureFullSlotData();
    cur.updatedAt = new Date().toISOString();
    writeSaveSlots(list);
  }
  return { list, activeId };
}
function createSaveSlot(name) {
  const { list } = syncActiveSlot();
  if (list.length >= MAX_SAVE_SLOTS) return { ok: false, reason: "最多保存 " + MAX_SAVE_SLOTS + " 个存档槽位" };
  const cleanName = String(name || "").trim().slice(0, 24) || ("存档 " + (list.length + 1));
  const id = "slot-" + Date.now() + "-" + (list.length + 1);
  resetAllProgress();
  if (typeof clearPins === "function") clearPins();
  const slot = { id, name: cleanName, updatedAt: new Date().toISOString(), data: captureFullSlotData() };
  list.push(slot);
  writeSaveSlots(list);
  writeSetting(ACTIVE_SLOT_KEY, id);
  return { ok: true, slot };
}
function switchSaveSlot(slotId) {
  const { list, activeId } = syncActiveSlot();
  if (slotId === activeId) return { ok: true, changed: false };
  const target = list.find((x) => x.id === slotId);
  if (!target) return { ok: false, reason: "未找到该存档槽位" };
  restoreFullSlotData(target.data);
  writeSetting(ACTIVE_SLOT_KEY, target.id);
  return { ok: true, changed: true, slot: target };
}
function renameSaveSlot(slotId, newName) {
  const clean = String(newName || "").trim().slice(0, 24);
  if (!clean) return false;
  const { list } = ensureDefaultSlot();
  const target = list.find((x) => x.id === slotId);
  if (!target) return false;
  target.name = clean;
  writeSaveSlots(list);
  return true;
}
function deleteSaveSlot(slotId) {
  const { list, activeId } = syncActiveSlot();
  if (list.length <= 1) return { ok: false, reason: "至少保留 1 个存档槽位" };
  const next = list.filter((x) => x.id !== slotId);
  if (next.length === list.length) return { ok: false, reason: "未找到该存档槽位" };
  writeSaveSlots(next);
  if (activeId === slotId) {
    restoreFullSlotData(next[0].data);
    writeSetting(ACTIVE_SLOT_KEY, next[0].id);
  }
  return { ok: true };
}
function slotSummaryText(slot) {
  const snap = slot && slot.data && slot.data.snapshot;
  if (!snap) return "空白存档";
  const bSlots = Object.values(snap.bundle || {}).reduce((s, a) => s + (Array.isArray(a) ? a.length : 0), 0);
  const mus = Object.keys(snap.museum || {}).length;
  const ck = snap.checklist || {};
  const ckSum = Object.values(ck).reduce((s, obj) => s + (obj && typeof obj === "object" ? Object.keys(obj).length : 0), 0);
  const pf = slot.data && slot.data.perfection;
  const datePart = pf && pf.year && pf.season ? `第${pf.year}年${pf.season}${pf.day || ""}日 · ` : "";
  return `${datePart}收集包 ${bSlots} 格 · 博物馆 ${mus} 件 · 图鉴 ${ckSum} 项`;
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

