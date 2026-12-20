/* ============================================================
 * 星露谷物语 · 攻略站 —— 模块渲染与可视化组件（js/renderers.js）
 * 33 个模块的卡片/列表渲染函数、温室与祝尼魔格点图、作物 28 天节奏条、鱼类时间轴
 * ============================================================ */
"use strict";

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
    CROPS.filter((c) =>
      (state.crops === "全部" || c.season.includes(state.crops)) &&
      matchPageQ(state.cropsQ, [c.name, c.id, c.note].concat(c.season || []))
    ),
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
  toolbar.appendChild(controlRow(pageFilterInput("cropsQ", "本页过滤作物名 / 备注…", renderCrops)));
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
        ${cardHeadHtml(itemIconHtml(c.id, c.name, CROP_ICONS[c.id] || GENERIC_ICON), esc(c.name), seasonBadges(c.season))}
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
      ${cardHeadHtml(itemIconHtml(c.id, c.name, COLLECT_ICONS[c.id] || GENERIC_ICON), esc(c.name), seasonBadges(c.season))}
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
        const okQ = matchPageQ(state.fishingQ, [f.name, f.id, f.location, f.weather, f.time, f.use]);
        return okLoc && okSea && okTodo && okQ;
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
      controlRow(pageFilterInput("fishingQ", "本页过滤鱼名 / 水域 / 天气 / 用途…", renderFishing)),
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
        ${cardHeadHtml(itemIconHtml(f.id, f.name, typeof FISH_ICON !== "undefined" ? FISH_ICON : GENERIC_ICON), esc(f.name), `<span class="badge blue">容量 ${p.cap} 条</span> <span class="badge brown">繁殖 ${esc(p.breed)}</span>${p.water !== "标准" ? ` <span class="badge green">${esc(p.water)}水</span>` : ""}`)}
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
      ${cardHeadHtml(itemIconHtml(f.id, f.name, typeof FISH_ICON !== "undefined" ? FISH_ICON : GENERIC_ICON), esc(f.name), `<span class="badge brown">${esc(f.location)}</span> ${seasonBadges(f.season)}`)}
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
      ${cardHeadHtml(itemIconHtml(m.id, m.name, MINERAL_ICON), esc(m.name), `<span class="badge brown">${esc(m.type)}</span>`)}
      <div class="meta">${label("出没")}${esc(m.level)}</div>
      <div class="foot">售价 <span class="gold-text">${mc.sell}</span>${mc.badge ? ` <span class="badge green">${esc(mc.badge)}</span>` : ""}<br><span class="muted">${esc(m.use)}</span></div>
    </div>`;
  }).join("") || emptyState("没有符合条件的矿物");
  body.appendChild(grid);
}

/* ---- 战斗 ---- */
const COMBAT_LOCS = ["全部", "矿井", "沙漠矿洞", "姜岛", "其他"];
const MAIN_LOCS = ["矿井", "沙漠矿洞", "姜岛"];
function dungeonGuideCardsHtml() {
  return `<div class="list">${DUNGEON_GUIDES.map((g) => `
    <div class="card">
      <h3>${esc(g.name)} <span class="badge green">${esc(g.badge)}</span></h3>
      <p class="desc">${esc(g.summary)}</p>
      <div class="dash-list" style="margin-top:8px">${g.chests.map(([k, v]) => `
        <div class="dash-item"><span class="badge brown">${esc(k)}</span><span class="dash-sub">${esc(v)}</span></div>`).join("")}</div>
      <ul class="spot-list" style="margin:10px 0 0;padding-left:18px">${g.tips.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>
    </div>`).join("")}</div>`;
}
function renderCombat() {
  const body = $("#body-combat");
  body.innerHTML = "";
  const isSlayer = state.combat === "公会目标";
  const isDungeon = state.combat === "三副本速查";
  const slayerDone = checkedCount("slayer");
  const list = (isSlayer || isDungeon) ? [] : MONSTERS.filter((m) => {
    if (state.combat === "全部") return true;
    if (state.combat === "其他") return !MAIN_LOCS.some((l) => m.location.includes(l));
    return m.location.includes(state.combat);
  });
  const total = updateModuleCount(SECTION.combat);
  setShown("combat", isSlayer ? SLAYER_GOALS.length : (isDungeon ? DUNGEON_GUIDES.length : list.length), total);

  const toolbar = document.createElement("div");
  toolbar.className = "toolbar";
  const locChips = COMBAT_LOCS.map((l) => ({ value: l, label: l }));
  locChips.push({ value: "公会目标", label: `公会清除目标（${slayerDone}/${SLAYER_GOALS.length}）` });
  locChips.push({ value: "三副本速查", label: "三副本终局速查（矿井/骷髅/火山）" });
  toolbar.appendChild(chipBar(
    locChips,
    state.combat,
    (v) => { state.combat = v; renderCombat(); }
  ));
  body.appendChild(toolbar);

  if (isDungeon) {
    const wrap = document.createElement("div");
    wrap.innerHTML = dungeonGuideCardsHtml();
    body.appendChild(wrap);
    return;
  }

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
      ${cardHeadHtml(itemIconHtml(m.id, m.name, MONSTER_ICON), esc(m.name), `<span class="badge red">${esc(m.type)}</span>`)}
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

function marriagePerksCardsHtml() {
  return `<div class="grid">${MARRIAGE_PERKS.map((p) => {
    const idx = NPCS.findIndex((x) => x.id === p.id);
    return `
      <div class="card clickable npc-card" data-id="${esc(p.id)}" role="button" tabindex="0">
        ${cardHeadHtml(npcIconHtml(p.id, p.name, npcAvatar(idx >= 0 ? idx : 0)), esc(p.name), `<span class="badge green">${esc(p.tag)}</span>`)}
        <div class="meta">${label("清晨赠礼")}${esc(p.gifts)}</div>
        <div class="meta">${label("婚房特色")}${esc(p.room)}</div>
        <div class="foot"><b class="gold-text">14 心专属：</b><span class="muted">${esc(p.heart14)}</span></div>
      </div>`;
  }).join("")}</div>`;
}
function renderNpc() {
  const body = $("#body-npc");
  body.innerHTML = "";
  const isMovie = state.npc === "电影院喜好";
  const isMarriage = state.npc === "婚后福利";
  const list = (isMovie || isMarriage) ? [] : NPCS.filter((n) => {
    const okMar = state.npc === "全部" || (state.npc === "可婚" ? n.marriageable : !n.marriageable);
    const okTodo = !state.npcTodo || (!!NPC_SCHEDULES[n.id] && !isChecked("friends", n.id));
    const okQ = matchPageQ(state.npcQ, [n.name, n.id, n.location, n.birthday].concat(n.loves || []));
    return okMar && okTodo && okQ;
  });
  const total = updateModuleCount(SECTION.npc);
  setShown("npc", isMovie ? MOVIE_GUIDE.movies.length : (isMarriage ? MARRIAGE_PERKS.length : list.length), total);

  const friendTotal = Object.keys(NPC_SCHEDULES).length;
  const friendDone = checkedCount("friends");

  const toolbar = document.createElement("div");
  toolbar.className = "toolbar";
  toolbar.appendChild(chipBar(
    [
      { value: "全部", label: "全部" },
      { value: "可婚", label: "可结婚" },
      { value: "不可婚", label: "不可结婚" },
      { value: "婚后福利", label: `婚后福利 & 14 心（${MARRIAGE_PERKS.length}）` },
      { value: "电影院喜好", label: "电影院喜好（8 部）" },
    ],
    state.npc,
    (v) => { state.npc = v; renderNpc(); }
  ));
  if (!isMovie && !isMarriage) {
    toolbar.appendChild(controlRow(pageFilterInput("npcQ", "本页过滤村民名 / 生日 / 住址 / 最爱礼物…", renderNpc)));
    toolbar.appendChild(chipBar(
      [
        { value: false, label: `全部村民（已满心 ${friendDone}/${friendTotal}）` },
        { value: true,  label: `只看未满心（${Math.max(0, friendTotal - friendDone)}）` },
      ],
      !!state.npcTodo,
      (v) => { state.npcTodo = v; renderNpc(); }
    ));
  }
  body.appendChild(toolbar);

  if (isMarriage) {
    const wrap = document.createElement("div");
    wrap.innerHTML = marriagePerksCardsHtml();
    body.appendChild(wrap);
    return;
  }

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
    const trackable = !!NPC_SCHEDULES[n.id];
    const done = trackable && isChecked("friends", n.id);
    return `
      <div class="card clickable npc-card${done ? " is-checked" : ""}" data-id="${esc(n.id)}" role="button" tabindex="0">
        ${trackable ? checkBtnHtml("friends", n.id, done, "已满心", "标记满心") : ""}
        ${cardHeadHtml(npcIconHtml(n.id, n.name, npcAvatar(idx)), esc(n.name), `<p class="loc" style="margin:0">${label("住址")}${esc(n.location)}</p>`)}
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
  const sv = typeof readPerfectionMeta === "function" ? readPerfectionMeta() : null;
  const days = [];
  for (let d = 1; d <= 28; d++) {
    const wd = (d - 1) % 7;
    const routines = [];
    if (wd === 4 || wd === 6) routines.push("旅行货车");
    if (wd === 4) routines.push("科罗布斯·铱洒水器");
    if (wd === 6) {
      routines.push("酱料女皇");
      routines.push("沙漠·翡翠换楼梯");
    } else if (wd === 2) {
      routines.push("酱料重播");
    } else if (wd === 3) {
      routines.push("沙漠·魔法糖冰棍");
    }
    if (s === "春" && d >= 15 && d <= 18) routines.push("树莓季");
    if (s === "秋" && d >= 8 && d <= 11) routines.push("黑莓季");
    const isToday = !!(sv && sv.season === s && Number(sv.day) === d);
    days.push({
      day: d,
      weekday: CAL_WEEKDAYS[wd],
      festivals: festByDay.get(d) || [],
      birthdays: bdayByDay.get(d) || [],
      routines: routines,
      isToday: isToday,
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
    (v) => { state.calSeason = v; writeSetting(CAL_SEASON_KEY, v); renderCalendar(); }
  ));
  toolbar.appendChild(chipBar(
    [{ value: true, label: "显示固定日程（货车/酱料/铱洒水器/树莓季等）" }, { value: false, label: "仅看生日与节日" }],
    !!state.calRoutine,
    (v) => { state.calRoutine = v; renderCalendar(); }
  ));
  body.appendChild(toolbar);

  const todayItem = days.find((d) => d.isToday);
  if (todayItem) {
    const upcoming = days.filter((d) => d.day >= todayItem.day && d.day <= Math.min(28, todayItem.day + 7) && (d.festivals.length || d.birthdays.length));
    const upText = upcoming.length
      ? upcoming.map((d) => {
          const items = d.festivals.map((f) => f.name).concat(d.birthdays.map((n) => n.name + "生日"));
          return `${s}${d.day}日（${items.join(" / ")}）`;
        }).join(" · ")
      : "未来 7 天暂无村民生日或节日";
    const banner = document.createElement("div");
    banner.className = "cal-today-banner";
    banner.innerHTML = `<b>当前存档日期：${esc(s)}季 ${todayItem.day} 日（${esc(todayItem.weekday)}）</b> · 未来 7 天预告：${esc(upText)}`;
    body.appendChild(banner);
  }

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
      <div class="cal-cell${it.festivals.length ? " is-fest" : ""}${hasEvent ? " has-event" : ""}${it.isToday ? " is-today" : ""}">
        <div class="cal-day-num">${it.day}${it.isToday ? ' <span class="cal-today-tag">今日</span>' : ""}</div>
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
      ${cardHeadHtml(itemIconHtml(c.id, c.name, GENERIC_ICON), esc(c.name), `<span class="meta">售价 <span class="gold-text">${c.sell}</span> · 体力 ${c.edibility}</span>`)}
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
    SEEDS.filter((s) =>
      (state.seeds === "全部" || s.season.indexOf(state.seeds) >= 0) &&
      matchPageQ(state.seedsQ, [s.name, s.id, s.crop, s.source])
    ),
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
  toolbar.appendChild(controlRow(pageFilterInput("seedsQ", "本页过滤种子名 / 产物 / 商店来源…", renderSeeds)));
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
      ${cardHeadHtml(itemIconHtml(s.id, s.name, GENERIC_ICON), esc(s.name), `<span class="meta">${esc(seasonLabel(s.season))} · ${esc(seedGrowthText(s))}</span>`)}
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
      ${cardHeadHtml(itemIconHtml(t.id, t.fruit, GENERIC_ICON), esc(t.name), `<span class="meta">${esc(seasonLabel(t.season))}结果 · ${t.growth} 天</span>`)}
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
      ${cardHeadHtml(itemIconHtml(t.id, t.name, GENERIC_ICON), esc(t.name), `<span class="meta">成熟 ${esc(t.growth == null ? (t.growthText || "不定") : t.growth + " 天")}</span>`)}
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
      ${cardHeadHtml(itemIconHtml(a.id, a.name, GENERIC_ICON), esc(a.name), `<span class="chip chip-plain">${esc(a.type)}</span>`)}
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
      ${cardHeadHtml(itemIconHtml(p.id, p.name, GENERIC_ICON), esc(p.name), `<span class="meta">${cardSellLine(p)}</span>`)}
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
      ${cardHeadHtml(itemIconHtml(t.id, t.name, GENERIC_ICON), esc(t.name), `<span class="chip chip-plain">${esc(TOOL_CAT_OF.get(t.id) || "其它")}</span>`)}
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
  const list = BUILDINGS.filter((b) =>
    (state.buildings === "全部" || b.type === state.buildings) &&
    matchPageQ(state.buildingsQ, [b.name, b.id, b.type, b.address, b.closed].concat(b.occupants || [], (b.materials || []).map((m) => m.name)))
  );
  const total = updateModuleCount(SECTION.buildings);
  setShown("buildings", list.length, total);

  const toolbar = document.createElement("div");
  toolbar.className = "toolbar";
  toolbar.appendChild(chipBar(BUILDING_FILTERS, state.buildings, (v) => { state.buildings = v; renderBuildings(); }));
  toolbar.appendChild(controlRow(
    pageFilterInput("buildingsQ", "本页过滤建筑名 / 居民 / 材料…", renderBuildings),
    hintNode("农场建筑在木匠的商店建造；城镇地点标出营业时间与常驻居民")
  ));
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
      ${cardHeadHtml(itemIconHtml(b.id, b.name, GENERIC_ICON, "icon-lg"), esc(b.name), `<span class="chip chip-plain">${esc(b.type)}</span>`)}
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
  const list = WEAPONS.filter((w) =>
    (state.weapons === "全部" || w.type === state.weapons) &&
    matchPageQ(state.weaponsQ, [w.name, w.id, w.type, w.source].concat((w.stats || []).map((s) => s.name)))
  );
  const total = updateModuleCount(SECTION.weapons);
  setShown("weapons", list.length, total);

  const toolbar = document.createElement("div");
  toolbar.className = "toolbar";
  toolbar.appendChild(chipBar(WEAPON_FILTERS, state.weapons, (v) => { state.weapons = v; renderWeapons(); }));
  toolbar.appendChild(controlRow(
    pageFilterInput("weaponsQ", "本页过滤武器名 / 类型 / 来源 / 属性…", renderWeapons),
    hintNode("伤害是「最小-最大」区间；暴击率与附加属性决定实战手感，等级越高越强")
  ));
  body.appendChild(toolbar);

  const grid = document.createElement("div");
  grid.className = "grid";
  grid.innerHTML = list.map((w) => `
    <div ${cardAttrs(w.id)}>
      ${cardHeadHtml(itemIconHtml(w.id, w.name, GENERIC_ICON), esc(w.name), `<span class="chip chip-plain">${esc(w.type || "武器")}</span>${w.level != null ? ` <span class="chip chip-plain">Lv ${w.level}</span>` : ""}`)}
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
      ${cardHeadHtml(itemIconHtml(r.id, r.name, GENERIC_ICON), esc(r.name), `<span class="meta">${label("售价")}${r.gprice != null ? r.gprice + " 金" : esc(r.gpriceText || "不可购买")}</span>`)}
      <div class="meta">效果：${esc(ringEffectText(r))}</div>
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
      ${cardHeadHtml(itemIconHtml(c.id, c.name, GENERIC_ICON), esc(c.name) + craftOut(c), `<span class="badge brown">${esc(c.cat)}</span>`)}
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
  const artCmpBtn = document.createElement("button");
  artCmpBtn.type = "button";
  artCmpBtn.className = "progress-btn";
  artCmpBtn.textContent = "加工路线对比器（直卖/小桶/罐头/烘干机）";
  artCmpBtn.addEventListener("click", () => openArtisanCompareModal());
  toolbar.appendChild(controlRow(
    profBar,
    sortSelect(ARTISAN_FISH_PROFS, state.artisanFishProf, (v) => {
      state.artisanFishProf = v;
      saveProfsFromState();
      pendingFocus = "artisanFishProf";
      rerenderPricedModules();
    }, "artisanFishProf"),
    artCmpBtn,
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
      ${cardHeadHtml(itemIconHtml(a.id, a.name, GENERIC_ICON), esc(a.name), `<div class="chip-list">${(a.machines || []).map(machineChip).join("")}</div>`)}
      <div class="foot">
        ${priceHtml}${badgeHtml}
        ${(a.mats || []).length ? `<br><span class="muted">原料：${esc((a.mats || []).join(" / "))}</span>` : ""}
      </div>
    </div>`;
  }).join("") || emptyState("该机器暂无产物");
  body.appendChild(grid);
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
        ${cardHeadHtml(itemIconHtml(a.id, a.name, GENERIC_ICON), esc(a.name), `<button class="bundle-item${on ? " is-done" : ""}" data-donate="${esc(a.name)}" role="checkbox" aria-checked="${on ? "true" : "false"}" title="标记已捐赠"><span class="bundle-box">${on ? "✔" : ""}</span><span class="bundle-item-text">${on ? "已捐赠" : "未捐赠"}</span></button>`)}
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
        ${cardHeadHtml(itemIconHtml(s.id, s.name, GENERIC_ICON, "icon-md"), esc(s.name), `<div class="chip-list">${lv5.map((p) => `<span class="chip chip-machine">${esc(p.name)}</span>`).join("")}</div>`)}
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
        ${cardHeadHtml(itemIconHtml(l.id, l.name, l.icon, "icon-lg"), esc(l.name), l.occupants && l.occupants.length ? `<span class="badge brown">常驻 ${l.occupants.length} 人</span>` : "")}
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
        ${cardHeadHtml(itemIconHtml("book-book-of-mysteries", n.name, GENERIC_ICON), esc(n.name), `<span class="badge ${n.cat === "秘密纸条" ? "brown" : "green"}">${esc(n.cat)}</span>`)}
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
        ${cardHeadHtml(itemIconHtml(b.id, b.name, GENERIC_ICON), esc(b.name), `<span class="badge green">书籍</span> <span class="badge brown">${esc(b.sub)}</span>`)}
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
        ${cardHeadHtml(itemIconHtml("golden-walnut", w.name, GENERIC_ICON), esc(w.name), `<span class="badge brown">${esc(w.region)}</span> <span class="badge gold">${w.qty} 颗</span>`)}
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
      ${cardHeadHtml(itemIconHtml(f.id, f.name, GENERIC_ICON, "icon-lg"), esc(f.name), `<span class="badge blue">农场地图</span> <span class="badge brown">${esc(f.sub)}</span>`)}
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
        ${cardHeadHtml(itemIconHtml(m.iconId, m.name, GENERIC_ICON, "icon-md"), esc(m.name), "")}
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
      ${cardHeadHtml(itemIconHtml(t.sprite, t.name, GENERIC_ICON), esc(t.name), `<span class="badge ${t.cat === "饰品" ? "green" : (t.cat === "附魔" ? "gold" : "blue")}">${esc(t.cat)}</span> <span class="badge brown">${esc(t.target)}</span>`)}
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
  const list = isWalletTab ? [] : ACHIEVEMENTS.filter((a) =>
    (!state.achievementsTodo || !isChecked("achievements", a.id)) &&
    matchPageQ(state.achievementsQ, [a.name, a.id, a.desc, a.unlock, a.missed])
  );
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
    toolbar.appendChild(controlRow(pageFilterInput("achievementsQ", "本页过滤成就名 / 条件 / 奖励…", renderAchievements)));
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
          ${cardHeadHtml(itemIconHtml("perfection", w.name, GENERIC_ICON), esc(w.name), `<span class="badge ${w.cat === "星之果实" ? "gold" : "blue"}">${esc(w.cat)}</span>`)}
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
        ${cardHeadHtml(itemIconHtml(a.id, a.name, "🏆", "icon-md"), esc(a.name), a.hidden ? '<span class="badge gold">隐藏成就</span>' : "")}
        <p class="desc">${esc(a.desc)}</p>
        <div class="foot"><span class="muted">${a.unlock ? "解锁 " + esc(a.unlock) : "无解锁奖励"}</span></div>
      </div>`;
  }).join("") || emptyState("暂无未解锁成就");
  body.appendChild(grid);
}

