/* ============================================================
 * 星露谷物语 · 攻略站 —— 弹窗面板与伴随工具（js/panels.js）
 * 详情弹窗、设置、完美度与开档体检、本季清单、送礼助手、待办备忘录、全出货、批量采购/收益对比与双物品 PK
 * ============================================================ */
"use strict";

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
  const box = $(".modal");
  if (box && box.classList) box.classList.add("modal-wide");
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
      { id: "npc",          label: "村民满心",       done: checkedCount("friends"),      total: Object.keys(NPC_SCHEDULES).length, unit: "位" },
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
  if (typeof syncActiveSlot === "function") syncActiveSlot();
  ["bundles", "artifacts", "fishing", "cooking", "crafting", "achievements", "books", "walnuts", "mastery", "notes", "combat", "calendar", "npc"].forEach(rerenderIfRendered);
  rerenderPricedModules();
  if (typeof reopenFn === "function") reopenFn();
}

let slotUiNotice = "";
function buildSaveSlotsHtml() {
  const { list, activeId } = ensureDefaultSlot();
  const rows = list.map((s) => {
    const isAct = s.id === activeId;
    const summary = slotSummaryText(s);
    return `
      <div class="slot-row${isAct ? " is-active" : ""}">
        <div class="slot-main">
          <div class="slot-title">
            <b>${esc(s.name)}</b>
            ${isAct ? '<span class="badge green">当前档</span>' : ""}
          </div>
          <div class="muted slot-meta">${esc(summary)}</div>
        </div>
        <div class="slot-ops">
          ${!isAct ? `<button type="button" class="progress-btn" data-slot-switch="${esc(s.id)}">切换</button>` : ""}
          <button type="button" class="dash-jump-btn" data-slot-rename="${esc(s.id)}">改名</button>
          ${list.length > 1 ? `<button type="button" class="dash-jump-btn slot-del-btn" data-slot-del="${esc(s.id)}">删除</button>` : ""}
        </div>
      </div>`;
  }).join("");
  const canAdd = list.length < MAX_SAVE_SLOTS;
  const addBar = canAdd
    ? `<div class="slot-add-row"><input id="newSlotName" type="text" class="page-filter-input" maxlength="24" placeholder="输入新档名称（如：联机 2 年秋）…" /><button type="button" class="progress-btn" data-slot-create="1">+ 新建空白档（${list.length}/${MAX_SAVE_SLOTS}）</button></div>`
    : `<p class="muted">已达上限（${MAX_SAVE_SLOTS}/${MAX_SAVE_SLOTS} 档），可先删除旧档再新建。</p>`;
  return `<div class="slot-list">${rows}</div>${addBar}${slotUiNotice ? `<p class="progress-status" style="margin-top:6px">${esc(slotUiNotice)}</p>` : ""}`;
}

function buildShortcutsSectionHtml() {
  const keys = [
    ["/ 或 Ctrl+K", "快速聚焦全局搜索框"],
    ["↑ / ↓", "在搜索下拉列表上下选择"],
    ["Enter", "定位并高亮目标卡片"],
    ["Shift + Enter", "定位并直接展开详情弹窗"],
    ["← / →", "详情弹窗内切换同模块上一条 / 下一条"],
    ["Esc", "关闭弹窗，或在页面内一键清除「搜索定位」高亮"],
    ["?", "随时打开本快捷键速查表"],
  ];
  return detailSection("键盘快捷键一览",
    `<div class="shortcut-grid">${keys.map(([k, d]) =>
      `<div class="shortcut-row"><kbd class="kbd-key">${esc(k)}</kbd><span>${esc(d)}</span></div>`
    ).join("")}</div>`);
}
function openShortcutsModal() {
  activePanelKind = "shortcuts";
  openPanelModal(
    detailHead(itemIconHtml("time-icon", "快捷键速查", GENERIC_ICON), "键盘快捷键速查", "电脑端高效查攻略按键一览") +
    buildShortcutsSectionHtml()
  );
}

function buildSettingsModalHtml() {
  const isDark = state.theme === "dark";
  const curSeason = state.globalSeason || "春";
  const sfxOn = !!state.sfxEnabled;
  return detailHead(
    itemIconHtml("furnace", "站点设置", GENERIC_ICON),
    "站点设置",
    "外观主题、当前季节、复古音效、多档槽位与进度备份均保存在本机浏览器"
  ) +
  detailSection("外观主题", `
    <div class="filter-row">
      <button type="button" class="filter-chip${!isDark ? " is-active" : ""}" data-set-theme="light">日间 · 暖色羊皮纸</button>
      <button type="button" class="filter-chip${isDark ? " is-active" : ""}" data-set-theme="dark">夜间 · 暖暗木色</button>
    </div>`) +
  detailSection("当前游戏季节（全局联动日历 / 本季清单 / 四季色温）", `
    <div class="filter-row">
      ${SEASONS.map((s) => `<button type="button" class="filter-chip${curSeason === s ? " is-active" : ""}" data-set-season="${s}">${s}季</button>`).join("")}
    </div>`) +
  detailSection("复古 8-bit 像素音效（Web Audio 纯前端合成，默认静音）", `
    <div class="filter-row">
      <button type="button" class="filter-chip${!sfxOn ? " is-active" : ""}" data-set-sfx="0">静音（默认）</button>
      <button type="button" class="filter-chip${sfxOn ? " is-active" : ""}" data-set-sfx="1">开启 8-bit 反馈音</button>
    </div>`) +
  detailSection("多存档槽位（单人 / 联机 / 1.6 新档共存）", buildSaveSlotsHtml()) +
  detailSection("导入 PC 存档（XML 一键同步）", `<div id="settingsSaveImport"></div>`) +
  detailSection("跨设备进度备份 / 恢复", `<div id="settingsProgressIo"></div>`) +
  buildShortcutsSectionHtml();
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
  const friendsDone = Math.min(34, Math.max(checkedCount("friends"), sv ? sv.greatFriends : 0));

  const items = [
    { key: "shipped",      label: "出货收集",     weight: 15, done: shipDone,                 total: SHIPPING_ITEMS.length, fromSave: false, binary: false, jump: "shipping-modal" },
    { key: "obelisks",     label: "农场 4 座尖塔", weight: 4,  done: sv ? sv.obelisks : 0,     total: 4,              fromSave: true,  binary: false, jump: "buildings" },
    { key: "goldenClock",  label: "黄金时钟",     weight: 10, done: sv && sv.goldenClock ? 1 : 0, total: 1,           fromSave: true,  binary: true,  jump: "buildings" },
    { key: "slayer",       label: "怪物清除英雄", weight: 10, done: slayerDone,               total: SLAYER_GOALS.length, fromSave: false, binary: true,  jump: "combat" },
    { key: "friends",      label: "挚友（满心）", weight: 11, done: friendsDone,              total: 34,             fromSave: false, binary: false, jump: "npc" },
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
        <button type="button" class="progress-btn" data-share-card-gen="1">生成分享名片 (PNG)</button>
      </div>
      <div id="shareCardPreview" class="share-card-preview"></div>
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
    "支持多存档槽位切换、手动勾选、PC 存档 XML 一键导入与 JSON 跨设备备份"
  ) +
  detailSection("多存档槽位切换（最多 5 档）", buildSaveSlotsHtml()) +
  detailSection("1.6 齐先生完美度追踪仪（Perfection）", buildPerfectionTrackerHtml()) +
  detailSection("本档体检与下一步行动建议", buildSaveAdvisorHtml()) +
  detailSection("10 大收集系统总览", `<div class="dash-prog-list">${rowsHtml}</div>`) +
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
 * 加工路线决策对比器（直卖 vs 小桶 vs 罐头瓶 vs 1.6 烘干机）
 * ============================================================ */
const ARTISAN_HOT_CROPS = [
  "ancient-fruit", "starfruit", "pineapple", "pumpkin", "melon", "rhubarb",
  "strawberry", "blueberry", "cranberry", "hops", "cauliflower", "grape-crop",
];
function artisanCompareCalc(cropOrId) {
  const c = typeof cropOrId === "string" ? CROPS.find((x) => x.id === cropOrId) : cropOrId;
  const crop = c || CROPS.find((x) => x.id === "ancient-fruit") || CROPS[0];
  const art = state.artisanProf ? 1.4 : 1;
  const tiller = state.cropProf === "tiller" ? 1.1 : 1;
  const isFruit = CROP_FRUIT_IDS.has(crop.id);
  const noProc = CROP_NO_PROC_IDS.has(crop.id);

  const rawUnit = Math.floor(crop.sell * (crop.id === "sweet-gem-berry" ? 1 : tiller));
  const rawRoute = {
    key: "raw",
    label: "直接出售",
    product: "普通直卖" + (tiller > 1 && crop.id !== "sweet-gem-berry" ? "（农耕人 +10%）" : ""),
    available: true,
    unit: rawUnit,
    batch: rawUnit,
    days: 0,
    perDay: null,
    delta: 0,
    note: "无需机器与加工时间，银/金/铱星品质直接按 1.25× / 1.5× / 2× 上浮",
  };

  let kegRoute;
  if (noProc) {
    kegRoute = { key: "keg", label: "小桶", product: "不可放入", available: false, unit: 0, batch: 0, days: 0, perDay: 0, delta: 0, note: "花卉与宝石甜莓不可进入小桶" };
  } else {
    let prod = isFruit ? "果酒" : "果汁";
    let baseUnit = isFruit ? Math.floor(crop.sell * 3) : Math.floor(crop.sell * 2.25);
    let batchBase = baseUnit;
    let days = isFruit ? 7 : 4;
    let note = isFruit ? "耗时 7 天，果酒还可进地窖木桶陈酿至铱星（再翻倍）" : "耗时 4 天，蔬菜默认 2.25×（低于 200 金蔬菜常不如罐头瓶）";
    if (crop.id === "hops") { prod = "淡啤酒"; baseUnit = 300; batchBase = 300; days = 1.5; note = "高倍数特种路线（12× 增值），每 1.5 天收一轮，极吃手工"; }
    else if (crop.id === "wheat") { prod = "啤酒"; baseUnit = 200; batchBase = 200; days = 1.75; note = "约 1.75 天出酒，性价比远高于直接卖小麦"; }
    else if (crop.id === "tea-leaves") { prod = "绿茶"; baseUnit = 100; batchBase = 100; days = 0.25; note = "仅需 3 小时即可出茶，单机周转极快"; }
    else if (crop.id === "coffee-bean") { prod = "咖啡（5 豆）"; baseUnit = 30; batchBase = 150; days = 0.1; note = "每次耗 5 颗豆、2 小时出炉，3 咖啡可合三倍浓缩咖啡"; }
    const batchSell = Math.floor(batchBase * art);
    const unitSell = crop.id === "coffee-bean" ? Math.floor(baseUnit * art) : batchSell;
    kegRoute = {
      key: "keg", label: "小桶", product: prod, available: true,
      unit: unitSell, batch: batchSell, days,
      perDay: Math.round(batchSell / days),
      delta: unitSell - rawUnit, note,
    };
  }

  let jarRoute;
  if (noProc || crop.id === "coffee-bean") {
    jarRoute = { key: "jar", label: "罐头瓶", product: "不可放入", available: false, unit: 0, batch: 0, days: 0, perDay: 0, delta: 0, note: "花卉、宝石甜莓与咖啡豆不可放入罐头瓶" };
  } else {
    const base = crop.sell * 2 + 50;
    const unitSell = Math.floor(base * art);
    const days = 2.5;
    jarRoute = {
      key: "jar", label: "罐头瓶", product: isFruit ? "果酱" : "腌菜", available: true,
      unit: unitSell, batch: unitSell, days,
      perDay: Math.round(unitSell / days),
      delta: unitSell - rawUnit,
      note: "约 2–3 天（4000 分钟）完工，固定 +50 基底让中低价果蔬反超小桶",
    };
  }

  let dehRoute;
  if (isFruit) {
    const isGrape = crop.id === "grape-crop";
    const batchBase = isGrape ? 600 : Math.floor(crop.sell * 7.5 + 25);
    const batchSell = Math.floor(batchBase * art);
    const unitSell = Math.round(batchSell / 5);
    dehRoute = {
      key: "dehydrator", label: "1.6 烘干机",
      product: isGrape ? "葡萄干（5 颗）" : "果干（5 颗）",
      available: true, unit: unitSell, batch: batchSell, days: 1,
      perDay: batchSell, delta: unitSell - rawUnit,
      note: isGrape
        ? "1.6 专属配方：5 颗葡萄 → 葡萄干（放入祝尼魔屋可触发 20% 双倍收获）"
        : "每次投入 5 颗同品质水果、次日出炉；单果略低但单机日吞吐惊人，适合大批量轻肝消化",
    };
  } else {
    dehRoute = {
      key: "dehydrator", label: "1.6 烘干机", product: "不可放入", available: false,
      unit: 0, batch: 0, days: 0, perDay: 0, delta: 0,
      note: "烘干机仅接受水果与可食用蘑菇（每次 5 个）",
    };
  }

  const routes = [rawRoute, kegRoute, jarRoute, dehRoute];
  const procRoutes = routes.filter((r) => r.key !== "raw" && r.available);
  let bestUnitKey = "raw";
  let bestUnitVal = rawRoute.unit;
  let bestUnitPerDay = 0;
  routes.forEach((r) => {
    if (!r.available) return;
    const pd = r.perDay || 0;
    if (r.unit > bestUnitVal || (r.unit === bestUnitVal && pd > bestUnitPerDay)) {
      bestUnitVal = r.unit;
      bestUnitPerDay = pd;
      bestUnitKey = r.key;
    }
  });
  let bestDayKey = "";
  let bestDayVal = -1;
  procRoutes.forEach((r) => { if (r.perDay > bestDayVal) { bestDayVal = r.perDay; bestDayKey = r.key; } });
  return { crop, artisanOn: !!state.artisanProf, tillerOn: tiller > 1, routes, bestUnitKey, bestDayKey };
}

function buildArtisanCompareHtml(tab) {
  const cur = tab === "matrix" ? "matrix" : "single";
  const profBadge = state.artisanProf
    ? "已启用工匠 +40%（与工匠/农作物工具栏实时联动）"
    : "当前未启用工匠 +40%（可在工具栏或「我的进度」开启）";
  const tabsHtml = `
    <div class="filter-row">
      <button type="button" class="filter-chip${cur === "single" ? " is-active" : ""}" data-artcmp-tab="single">单作物 4 路线深度拆解</button>
      <button type="button" class="filter-chip${cur === "matrix" ? " is-active" : ""}" data-artcmp-tab="matrix">热门 12 作物加工决策表</button>
    </div>`;

  let bodyHtml = "";
  if (cur === "single") {
    const res = artisanCompareCalc(state.artisanCmpCropId);
    const cropOpts = CROPS.map((c) =>
      `<option value="${esc(c.id)}"${c.id === res.crop.id ? " selected" : ""}>${esc(c.name)}（基础 ${c.sell} 金）</option>`
    ).join("");
    const cardsHtml = res.routes.map((r) => {
      const isBestUnit = r.key === res.bestUnitKey && r.available;
      const isBestDay = r.key === res.bestDayKey && r.available;
      const tags = (isBestUnit ? `<span class="badge green">单果最赚</span>` : "") +
        (isBestDay ? `<span class="badge blue">单机日产最高</span>` : "");
      if (!r.available) {
        return `
          <div class="artcmp-card is-disabled">
            <div class="artcmp-head"><b>${esc(r.label)}</b><span class="badge">${esc(r.product)}</span></div>
            <div class="artcmp-note muted">${esc(r.note)}</div>
          </div>`;
      }
      const batchLine = r.key === "dehydrator" || (r.key === "keg" && res.crop.id === "coffee-bean")
        ? `整批 5 颗产出 <b>${r.batch.toLocaleString("zh-CN")} 金</b> · 耗时 ${r.days} 天`
        : (r.days > 0 ? `单次耗时 <b>${r.days} 天</b> · 较直卖 ${r.delta >= 0 ? "+" : ""}${r.delta} 金/果` : "即刻变现 · 无机器占用");
      const dayLine = r.perDay != null
        ? `单机日产值 <b class="gold-text">${r.perDay.toLocaleString("zh-CN")} 金/机/天</b>`
        : "零设备门槛";
      return `
        <div class="artcmp-card${isBestUnit ? " is-best" : ""}">
          <div class="artcmp-head"><b>${esc(r.label)}</b><span class="badge brown">${esc(r.product)}</span>${tags}</div>
          <div class="artcmp-num"><b class="gold-text">${r.unit.toLocaleString("zh-CN")} 金</b> <small>/ 单果折算</small></div>
          <div class="artcmp-sub">${batchLine}</div>
          <div class="artcmp-sub">${dayLine}</div>
          <div class="artcmp-note muted">${esc(r.note)}</div>
        </div>`;
    }).join("");
    bodyHtml = `
      <div class="batch-form">
        <div class="batch-row">
          <label class="batch-field"><span>选择农作物</span><select id="artCmpCropSel" class="sort-select">${cropOpts}</select></label>
        </div>
      </div>
      <div class="artcmp-grid">${cardsHtml}</div>
      <p class="muted" style="margin-top:10px">决策速记：<b>缺原料/温室限量</b>时看「单果最赚」（大果优先小桶）；<b>爆仓/缺机器</b>时看「单机日产最高」（1.6 烘干机 1 天消化 5 颗水果）。点此查看 <span class="chip chip-link" data-goto-module="crops" data-goto-id="${esc(res.crop.id)}" role="button" tabindex="0">${esc(res.crop.name)}</span> 完整种植详情。</p>`;
  } else {
    const rows = ARTISAN_HOT_CROPS.map((cid) => {
      const r = artisanCompareCalc(cid);
      const byKey = Object.fromEntries(r.routes.map((x) => [x.key, x]));
      const bestRoute = byKey[r.bestUnitKey];
      const fmtCell = (x, isBest) => !x || !x.available
        ? `<td class="muted">—</td>`
        : `<td class="${isBest ? "cmp-win" : ""}">${x.unit} 金${x.key === "dehydrator" ? `<br><small class="muted">${x.batch}/批</small>` : ""}</td>`;
      return `
        <tr>
          <th scope="row"><span class="chip chip-link" data-goto-module="crops" data-goto-id="${esc(r.crop.id)}" role="button" tabindex="0">${chipMiniIconHtml("crops", r.crop.id)}${esc(r.crop.name)}</span></th>
          ${fmtCell(byKey.raw, r.bestUnitKey === "raw")}
          ${fmtCell(byKey.keg, r.bestUnitKey === "keg")}
          ${fmtCell(byKey.jar, r.bestUnitKey === "jar")}
          ${fmtCell(byKey.dehydrator, r.bestUnitKey === "dehydrator")}
          <td><span class="badge green">${esc(bestRoute ? bestRoute.label : "直卖")}</span></td>
        </tr>`;
    }).join("");
    bodyHtml = `
      <div class="compare-table-wrap">
        <table class="compare-table">
          <thead>
            <tr><th>作物</th><th>直卖</th><th>小桶</th><th>罐头瓶</th><th>烘干机（单果）</th><th>单果推荐</th></tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
      <p class="muted" style="margin-top:8px">绿底表示单果收益最高路线；烘干机每次投入 5 颗同品质水果且仅需 1 天，小字为整批售价。点击作物名可直达详情。</p>`;
  }

  return detailHead(
    itemIconHtml("keg", "加工路线决策对比器", GENERIC_ICON),
    "加工路线决策对比器",
    profBadge
  ) +
  `<div class="dash-controls">${tabsHtml}</div>` +
  detailSection(cur === "single" ? "4 路线单果收益与单机日产值对比" : "12 种热门作物加工收益总览", bodyHtml);
}

function openArtisanCompareModal(tab) {
  if (tab) state.artisanCmpTab = tab;
  activePanelKind = "artisan-compare";
  const content = openPanelModal(buildArtisanCompareHtml(state.artisanCmpTab));
  if (!content) return;
  const sel = content.querySelector("#artCmpCropSel");
  if (sel) {
    sel.addEventListener("change", () => {
      state.artisanCmpCropId = sel.value;
      openArtisanCompareModal("single");
    });
  }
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
  const box = $(".modal");
  if (box && box.classList) box.classList.remove("modal-wide");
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
  playSfx("modal");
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

/* ============================================================
 * 料理 / 打造「未完成材料一键总账」（冲 1.6 完美度囤货神器）
 * ============================================================ */
let ledgerCopyNotice = "";
function unfinishedMaterialsData(kind) {
  const isCraft = kind === "crafting";
  const src = isCraft ? CRAFTING : COOKING;
  const todo = src.filter((x) => !isChecked(kind, x.id));
  const map = new Map();
  let totalUnits = 0;
  for (let i = 0; i < todo.length; i++) {
    const item = todo[i];
    const ings = item.ingredients || [];
    for (let j = 0; j < ings.length; j++) {
      const ing = ings[j];
      const name = ing.name;
      const qty = Number(ing.qty) || 1;
      totalUnits += qty;
      if (!map.has(name)) map.set(name, { name, qty: 0, recipes: [] });
      const rec = map.get(name);
      rec.qty += qty;
      if (rec.recipes.indexOf(item.name) < 0) rec.recipes.push(item.name);
    }
  }
  const materials = Array.from(map.values()).sort((a, b) => (b.qty - a.qty) || a.name.localeCompare(b.name, "zh-CN"));
  return { kind, isCraft, total: src.length, remain: todo.length, done: src.length - todo.length, materials, totalUnits };
}
function materialLedgerToPlainText(kind) {
  const d = unfinishedMaterialsData(kind);
  const title = d.isCraft ? "全打造" : "全料理";
  const lines = [`【星露谷物语 · ${title}未完成材料总账】`, `进度：已完成 ${d.done}/${d.total}，剩余 ${d.remain} 项，共需 ${d.materials.length} 种材料（合计 ${d.totalUnits} 个）`, ""];
  d.materials.forEach((m, i) => {
    lines.push(`${i + 1}. ${m.name} ×${m.qty}（用于：${m.recipes.slice(0, 5).join("、")}${m.recipes.length > 5 ? " 等" + m.recipes.length + "项" : ""}）`);
  });
  return lines.join("\n");
}
function openMaterialLedgerModal(kind) {
  const k = kind === "crafting" ? "crafting" : "cooking";
  activePanelKind = "ledger-" + k;
  const d = unfinishedMaterialsData(k);
  const title = d.isCraft ? "全打造未完成材料总账" : "全料理未完成材料总账";
  const sub = `已联动当前存档勾选进度（已完成 ${d.done}/${d.total}，剩余 ${d.remain} 项）`;
  const switchRow = `<div class="filter-row" style="margin-bottom:10px">` +
    `<button type="button" class="filter-chip${!d.isCraft ? " is-active" : ""}" data-ledger-kind="cooking">料理总账（剩 ${COOKING.length - checkedCount("cooking")} 道）</button>` +
    `<button type="button" class="filter-chip${d.isCraft ? " is-active" : ""}" data-ledger-kind="crafting">打造总账（剩 ${CRAFTING.length - checkedCount("crafting")} 项）</button>` +
    `</div>`;
  const actionRow = d.remain > 0
    ? `<div class="control-row" style="margin-bottom:10px">` +
      `<button type="button" class="progress-btn" data-ledger-copy="${esc(k)}">一键复制材料总清单（纯文本）</button>` +
      `${ledgerCopyNotice ? `<span class="progress-status">${esc(ledgerCopyNotice)}</span>` : `<span class="toolbar-hint">点击材料胶囊可直接跳详情查来源</span>`}` +
      `</div>`
    : "";
  const bodyHtml = d.remain === 0
    ? `<div class="empty-state"><p>恭喜！当前存档的${d.isCraft ? "全部打造配方" : "全部料理食谱"}均已标记完成，无需再囤材料。</p></div>`
    : `<div class="ledger-summary">` +
      `<div class="kv-cell"><span class="kv-k">剩余未完成</span><span class="kv-v"><b>${d.remain}</b> / ${d.total} ${d.isCraft ? "项" : "道"}</span></div>` +
      `<div class="kv-cell"><span class="kv-k">涉及材料种类</span><span class="kv-v"><b>${d.materials.length}</b> 种</span></div>` +
      `<div class="kv-cell"><span class="kv-k">材料总数量</span><span class="kv-v"><b>${d.totalUnits}</b> 个</span></div>` +
      `</div>` +
      `<div class="ledger-list">${d.materials.map((m) => `
        <div class="ledger-row">
          <div class="ledger-mat">${linkChip(m.name)} <b class="ledger-qty">×${m.qty}</b></div>
          <div class="ledger-used muted">用于（${m.recipes.length}）：${esc(m.recipes.slice(0, 6).join("、"))}${m.recipes.length > 6 ? ` 等 ${m.recipes.length} 项` : ""}</div>
        </div>`).join("")}</div>`;
  openPanelModal(
    detailHead(itemIconHtml(d.isCraft ? "furnace" : "pink-cake", title, GENERIC_ICON), title, sub) +
    switchRow + actionRow + bodyHtml,
    true
  );
}

/* ============================================================
 * 纯前端 Canvas 一键生成「我的星露谷进度分享名片」(PNG)
 * ============================================================ */
function drawPerfectionShareCard(canvas) {
  if (!canvas || typeof canvas.getContext !== "function") return false;
  const ctx = canvas.getContext("2d");
  if (!ctx) return false;
  const W = 960, H = 560;
  canvas.width = W;
  canvas.height = H;

  const pf = perfectionTrackerData();
  const dash = progressOverviewData();
  const farmTitle = pf.hasSave
    ? `${pf.farmer || "农夫"} · ${pf.farmName || "星露谷"}农场`
    : "我的星露谷农场 · 进度名片";
  const seasonTxt = (state.globalSeason || "春") + "季";

  /* 1. 雕刻橡木外框 + 暖色羊皮纸内底 */
  ctx.fillStyle = "#5c3518";
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "#8a5228";
  ctx.fillRect(10, 10, W - 20, H - 20);
  ctx.fillStyle = "#d9a24c";
  ctx.fillRect(16, 16, W - 32, H - 32);
  ctx.fillStyle = "#fbf2de";
  ctx.fillRect(22, 22, W - 44, H - 44);

  /* 2. 顶部木质横幅 */
  ctx.fillStyle = "#5e3619";
  ctx.fillRect(36, 36, W - 72, 84);
  ctx.strokeStyle = "#d49b4b";
  ctx.lineWidth = 2;
  ctx.strokeRect(38, 38, W - 76, 80);

  ctx.fillStyle = "#fdf4de";
  ctx.font = 'bold 28px "Microsoft YaHei", "PingFang SC", sans-serif';
  ctx.fillText(farmTitle, 58, 76);
  ctx.fillStyle = "#e6c78d";
  ctx.font = '15px "Microsoft YaHei", "PingFang SC", sans-serif';
  ctx.fillText(`星露谷物语 1.6 完美度进度卡片 · 当前季节：${seasonTxt}`, 58, 103);

  /* 右上角总完美度大徽章 */
  ctx.fillStyle = "#3f220e";
  ctx.fillRect(W - 252, 48, 200, 60);
  ctx.strokeStyle = "#f2c15a";
  ctx.lineWidth = 2;
  ctx.strokeRect(W - 252, 48, 200, 60);
  ctx.fillStyle = "#ffd966";
  ctx.font = 'bold 26px "Microsoft YaHei", "PingFang SC", sans-serif';
  ctx.textAlign = "center";
  ctx.fillText(`完美度 ${pf.totalPct.toFixed(1)}%`, W - 152, 88);
  ctx.textAlign = "left";

  /* 3. 总进度条 */
  const barX = 44, barY = 138, barW = W - 88, barH = 18;
  ctx.fillStyle = "#e5d3b0";
  ctx.fillRect(barX, barY, barW, barH);
  ctx.fillStyle = "#4b8b3b";
  ctx.fillRect(barX, barY, Math.round((barW * Math.min(100, pf.totalPct)) / 100), barH);
  ctx.strokeStyle = "#7a4c25";
  ctx.lineWidth = 2;
  ctx.strokeRect(barX, barY, barW, barH);

  /* 4. 10 大收集系统双列进度条 */
  ctx.fillStyle = "#4a2c14";
  ctx.font = 'bold 17px "Microsoft YaHei", "PingFang SC", sans-serif';
  ctx.fillText("10 大收集系统总览", 44, 186);

  const rows = dash.rows || [];
  const colW = 424;
  rows.forEach((r, idx) => {
    const col = idx < 5 ? 0 : 1;
    const row = idx % 5;
    const x = 44 + col * (colW + 24);
    const y = 204 + row * 56;
    const pct = r.total > 0 ? Math.min(100, Math.round((r.done / r.total) * 100)) : 0;

    ctx.fillStyle = "#f4e6c8";
    ctx.fillRect(x, y, colW, 46);
    ctx.strokeStyle = "#c9a675";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x, y, colW, 46);

    ctx.fillStyle = "#3f2410";
    ctx.font = 'bold 14px "Microsoft YaHei", "PingFang SC", sans-serif';
    ctx.fillText(r.label, x + 12, y + 20);
    ctx.fillStyle = pct >= 100 ? "#2e7d32" : "#7a4c25";
    ctx.textAlign = "right";
    ctx.fillText(`${r.done} / ${r.total} ${r.unit}（${pct}%）`, x + colW - 12, y + 20);
    ctx.textAlign = "left";

    ctx.fillStyle = "#dfcaa0";
    ctx.fillRect(x + 12, y + 28, colW - 24, 10);
    ctx.fillStyle = pct >= 100 ? "#3c8c30" : "#c4842d";
    ctx.fillRect(x + 12, y + 28, Math.round(((colW - 24) * pct) / 100), 10);
  });

  /* 5. 底部核心里程碑与站点落款 */
  ctx.fillStyle = "#6c4829";
  ctx.font = '13px "Microsoft YaHei", "PingFang SC", sans-serif';
  const weakTxt = pf.weakest ? `当前最大短板：${pf.weakest.label}（尚差 ${pf.weakest.remain.toFixed(1)}%）` : "已达成 100% 完美农场！";
  ctx.fillText(weakTxt, 44, H - 40);
  ctx.textAlign = "right";
  ctx.fillStyle = "#8a623c";
  ctx.fillText("星露谷物语 · 攻略站（hiycy918.github.io/xlg）", W - 44, H - 40);
  ctx.textAlign = "left";
  return true;
}

function handleGenerateShareCard(hostEl) {
  if (!hostEl) return;
  let canvas = hostEl.querySelector("canvas.share-card-canvas");
  if (!canvas) {
    hostEl.innerHTML = `<canvas class="share-card-canvas" width="960" height="560"></canvas>` +
      `<div class="share-card-ops"><button type="button" class="progress-btn" data-share-card-dl="1">下载 PNG 图片</button><span class="muted">可右键保存或直接点击下载发给联机好友</span></div>`;
    canvas = hostEl.querySelector("canvas.share-card-canvas");
  }
  const ok = drawPerfectionShareCard(canvas);
  if (!ok) {
    hostEl.innerHTML = `<p class="muted">当前环境不支持 Canvas 绘图导出。</p>`;
  }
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

