/* ============================================================
 * 星露谷物语 · 攻略站 —— 应用装配与入口（js/main.js）
 * REGISTRY 唯一事实注册表、全站双向反查索引、侧栏导航、深链接路由、全局搜索与 DOMContentLoaded 启动
 * ============================================================ */
"use strict";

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
    id: "crops", stateKey: ["crops", "cropSort", "cropsQ"], spriteFor: "", sprite: "parsnip", icon: "🌾", label: "农作物",
    sub: "各季节作物成熟时间、价格与收益", data: "CROPS", render: renderCrops,
    resetFilter: (s) => { s.crops = "全部"; s.cropSort = "default"; s.cropsQ = ""; },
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
    id: "fishing", stateKey: ["fishingLoc", "fishingSeason", "fishingTodo", "fishingPondOnly", "fishingQ"], spriteFor: "", sprite: "legend", icon: "🎣", label: "钓鱼",
    sub: "鱼类出现的水域、季节与时间", data: "FISH", render: renderFishing,
    resetFilter: (s) => { s.fishingLoc = "全部"; s.fishingSeason = "全部"; s.fishingTodo = false; s.fishingPondOnly = false; s.fishingQ = ""; },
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
    id: "npc", stateKey: ["npc", "npcQ", "npcTodo"], spriteFor: "npc-", sprite: "npc-abigail", icon: "👤", label: "NPC",
    sub: "村民生日、最爱礼物与住址", data: "NPCS", render: renderNpc,
    resetFilter: (s) => { s.npc = "全部"; s.npcQ = ""; s.npcTodo = false; },
    indexExtra: (n) => n.loves.concat([n.birthday, n.location]),
    detail: (n) => detailHead(
      npcIconHtml(n.id, n.name, npcAvatar(NPCS.indexOf(n))),
      n.name,
      `${label("住址")}${esc(n.location)} · ${n.marriageable ? "可结婚" : "不可结婚"}`
    ) +
      (NPC_SCHEDULES[n.id] ? detailCheckBar("friends", n.id, "已满心", "标记满心（计入 1.6 完美度）") : "") +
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
    id: "seeds", stateKey: ["seeds", "seedSort", "seedsQ"], spriteFor: "", sprite: "parsnip-seeds", icon: "🌱", label: "种子",
    sub: "各季节种子的价格、成熟时间与长成的作物", data: "SEEDS", render: renderSeeds,
    resetFilter: (s) => { s.seeds = "全部"; s.seedSort = "default"; s.seedsQ = ""; },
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
    id: "buildings", stateKey: ["buildings", "buildingsQ"], spriteFor: "", sprite: "coop", icon: "🏠", label: "建筑",
    sub: "农场建筑与镇上设施的造价、升级与营业信息", data: "BUILDINGS", render: renderBuildings,
    resetFilter: (s) => { s.buildings = "全部"; s.buildingsQ = ""; },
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
    id: "weapons", stateKey: ["weapons", "weaponsQ"], spriteFor: "", sprite: "galaxy-sword", icon: "⚔️", label: "武器",
    sub: "剑 / 匕首 / 棍棒 / 弹弓的伤害、暴击与附加属性", data: "WEAPONS", render: renderWeapons,
    resetFilter: (s) => { s.weapons = "全部"; s.weaponsQ = ""; },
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
    id: "achievements", stateKey: ["achievementsTodo", "achievementsQ"], spriteFor: "", sprite: "perfection", icon: "🏆", label: "成就",
    sub: "成就的解锁条件、奖励物品，以及错过之后怎么补", data: "ACHIEVEMENTS", render: renderAchievements,
    resetFilter: (s) => { s.achievementsTodo = false; s.achievementsQ = ""; },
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
  /* 丝滑跟随滑动指示胶囊（绝对定位，脱离文档流，不影响木板缝 44px 周期对齐） */
  const pill = document.createElement("div");
  pill.className = "nav-pill";
  pill.setAttribute("aria-hidden", "true");
  nav.appendChild(pill);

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
    b.addEventListener("click", () => navigateModuleSmooth(m.id));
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
    const sm = sceneMetaFor(m.id);
    const sec = document.createElement("section");
    sec.className = "module";
    sec.id = "module-" + m.id;
    sec.dataset.module = m.id;
    sec.dataset.biome = sm.biome;
    sec.hidden = true;
    sec.innerHTML = `
      <div class="module-head biome-${sm.biome}">
        ${sceneBannerHtml(m)}
        <div class="module-head-content">
          <h2>${moduleIconHtml(m)}<span class="h2-label">${esc(m.label)}</span></h2>
          <p class="sub">${m.sub} · 共 <span id="${m.id}Count">0</span>${esc(m.countSuffix === undefined ? " 条" : m.countSuffix)}<span class="shown-count" id="shown-${m.id}"></span></p>
        </div>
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
    let nextL = nav.scrollLeft;
    if (br.left < nr.left + 12) nextL -= (nr.left + 12 - br.left) + 12;
    else if (br.right > nr.right - 12) nextL += (br.right - (nr.right - 12)) + 12;
    if (nextL !== nav.scrollLeft) {
      if (typeof nav.scrollTo === "function") nav.scrollTo({ left: nextL, behavior: "smooth" });
      else nav.scrollLeft = nextL;
    }
  }
  /* 纵向：装在宽屏左侧的那一列 */
  if (typeof nav.scrollHeight === "number" && nav.scrollHeight > nav.clientHeight + 1) {
    let nextT = nav.scrollTop;
    if (br.top < nr.top + 12) nextT -= (nr.top + 12 - br.top) + 12;
    else if (br.bottom > nr.bottom - 12) nextT += (br.bottom - (nr.bottom - 12)) + 12;
    if (nextT !== nav.scrollTop) {
      if (typeof nav.scrollTo === "function") nav.scrollTo({ top: nextT, behavior: "smooth" });
      else nav.scrollTop = nextT;
    }
  }
}

const NAV_VISUAL_ORDER = (() => {
  const list = [];
  NAV_GROUPS.forEach((g) => g.modules.forEach((id) => { if (list.indexOf(id) < 0) list.push(id); }));
  MODULES.forEach((m) => { if (list.indexOf(m.id) < 0) list.push(m.id); });
  return list;
})();
function navOrderIndex(id) {
  const i = NAV_VISUAL_ORDER.indexOf(id);
  return i >= 0 ? i : 0;
}
function prefersReducedMotion() {
  return typeof window !== "undefined" && typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}
function moveNavPill(btn, instant) {
  const nav = $("#nav");
  if (!nav || !btn || typeof btn.offsetTop !== "number" || typeof btn.offsetWidth !== "number") return;
  if (!btn.offsetWidth || !btn.offsetHeight) return;
  const pill = typeof nav.querySelector === "function" ? nav.querySelector(".nav-pill") : null;
  if (!pill) return;
  const firstTime = !nav.classList.contains("has-nav-pill");
  if (instant || firstTime) pill.style.transition = "none";
  pill.style.width = btn.offsetWidth + "px";
  pill.style.height = btn.offsetHeight + "px";
  pill.style.transform = `translate3d(${btn.offsetLeft}px, ${btn.offsetTop}px, 0)`;
  nav.classList.add("has-nav-pill");
  pill.classList.add("is-ready");
  if (instant || firstTime) {
    void pill.offsetWidth;
    if (typeof requestAnimationFrame === "function") requestAnimationFrame(() => { pill.style.transition = ""; });
    else pill.style.transition = "";
  }
}

let activePageTransition = null;
function switchModule(id, opts) {
  const o = opts || {};
  const prevId = currentModuleId();
  const sm = sceneMetaFor(id);
  if (typeof document !== "undefined" && document.documentElement && document.documentElement.dataset) {
    document.documentElement.dataset.biome = sm.biome;
  }
  const hudText = $("#sceneHudText");
  if (hudText) hudText.textContent = sm.place;
  ensureModuleRendered(id);
  MODULES.forEach((m) => {
    const active = m.id === id;
    const sec = $(`#module-${m.id}`);
    if (sec) {
      sec.hidden = !active;
      if (sec.classList) {
        sec.classList.remove("is-entering");
        if (active && !o.viaVT && prevId !== id) {
          void sec.offsetWidth;
          sec.classList.add("is-entering");
        }
      }
    }
    const navBtn = $(`.nav-item[data-module="${m.id}"]`);
    if (navBtn) {
      navBtn.classList.toggle("is-active", active);
      if (active) {
        moveNavPill(navBtn, !!o.instantPill);
        ensureNavVisible(navBtn);
      }
    }
  });
}

/* 丝滑页面切换：
 * 1. 先在目标 section 仍 hidden 时完成首次懒渲染，避免 View Transition 捕获帧卡顿；
 * 2. 现代浏览器走原生 View Transitions API（仅对 .page 舞台做方向感知淡入滑动，顶栏与侧栏纹丝不动）；
 * 3. 快速连点自动跳过上一帧过渡不积压；不支持 API 时优雅回退到三段交错入场动效。 */
function navigateModuleSmooth(id) {
  if (!SECTION[id]) return false;
  const prevId = currentModuleId();
  if (prevId === id) {
    setRouteHash(id, null);
    if (typeof window.scrollTo === "function") {
      window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? "auto" : "smooth" });
    }
    return true;
  }
  const dir = navOrderIndex(id) >= navOrderIndex(prevId) ? "down" : "up";
  playSfx("nav");
  if (typeof document !== "undefined" && document.documentElement && document.documentElement.dataset) {
    document.documentElement.dataset.navDir = dir;
  }
  writeSetting(LAST_MODULE_KEY, id);
  setRouteHash(id, null);
  document.querySelectorAll(".is-highlight").forEach((n) => n.classList.remove("is-highlight"));
  /* 先在隐藏态建好目标模块 DOM，让过渡回调本身 < 1ms */
  ensureModuleRendered(id);

  if (typeof document !== "undefined" && typeof document.startViewTransition === "function" && !prefersReducedMotion()) {
    if (activePageTransition && typeof activePageTransition.skipTransition === "function") {
      try { activePageTransition.skipTransition(); } catch (err) { /* 忽略 */ }
    }
    document.documentElement.classList.add("is-page-vt");
    const t = document.startViewTransition(() => {
      switchModule(id, { viaVT: true });
      if (typeof window.scrollTo === "function") window.scrollTo(0, 0);
    });
    activePageTransition = t;
    if (t && t.finished && typeof t.finished.finally === "function") {
      t.finished.finally(() => {
        if (activePageTransition === t) {
          activePageTransition = null;
          document.documentElement.classList.remove("is-page-vt");
        }
      });
    }
    return true;
  }

  switchModule(id);
  if (typeof window.scrollTo === "function") window.scrollTo(0, 0);
  return true;
}

/* 全局搜索跳转前清空该模块筛选，避免目标条目被当前筛选条件挡住（R18）。
 * 重置逻辑由注册表提供，新增模块自动获得该能力。 */
function resetModuleFilter(moduleId) {
  const sec = SECTION[moduleId];
  if (!sec) return;
  sec.resetFilter(state);
  renderedModules.add(moduleId);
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
function buildMatchHints(item) {
  const hints = [];
  if (!item) return hints;
  if (Array.isArray(item.aka) && item.aka.length) hints.push({ label: "别名", vals: item.aka });
  if (Array.isArray(item.loves) && item.loves.length) hints.push({ label: "最爱礼物", vals: item.loves });
  if (Array.isArray(item.drops) && item.drops.length) hints.push({ label: "掉落物", vals: item.drops });
  if (Array.isArray(item.ingredients) && item.ingredients.length) hints.push({ label: "材料", vals: item.ingredients.map((i) => i.name) });
  if (Array.isArray(item.occupants) && item.occupants.length) hints.push({ label: "居民", vals: item.occupants });
  if (item.room) hints.push({ label: "房间", vals: [item.room] });
  if (item.location) hints.push({ label: "地点", vals: [item.location] });
  if (item.crop) hints.push({ label: "产物", vals: [item.crop] });
  if (item.birthday) hints.push({ label: "生日", vals: [item.birthday] });
  if (item.use) hints.push({ label: "用途", vals: [item.use] });
  if (item.npc) hints.push({ label: "相关NPC", vals: [item.npc] });
  return hints;
}
function matchReasonFor(entry, q) {
  if (!entry || !q || entry.nameLower.includes(q)) return "";
  if (entry.idLower.includes(q) || entry.idSpace.includes(q)) return "英文：" + entry.id;
  const hints = entry.hints || [];
  for (let i = 0; i < hints.length; i++) {
    const h = hints[i];
    const vals = h.vals || [];
    for (let j = 0; j < vals.length; j++) {
      const v = String(vals[j] || "");
      if (v.toLowerCase().includes(q)) {
        const shortV = v.length > 14 ? v.slice(0, 14) + "…" : v;
        return h.label + "：" + shortV;
      }
    }
  }
  return "相关词命中";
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
      hints: [{ label: tagLabel || "专题", vals: (extraTerms || []).filter(Boolean) }],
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
        hints: buildMatchHints(item),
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
  DUNGEON_GUIDES.forEach((g) => {
    pushExtra("combat", g.id, g.name, [g.badge, g.summary].concat(g.chests.flat()).concat(g.tips || []), "dungeon-guide", "三副本速查");
  });
  MARRIAGE_PERKS.forEach((p) => {
    pushExtra("npc", p.id, p.name + " · 婚后福利与 14 心奖励", [p.tag, p.gifts, p.room, p.heart14, "结婚", "配偶", "14心"], "marriage-perks", "婚后福利");
  });
  pushExtra("artisan", "artisan-compare", "加工路线决策对比器（直卖/小桶/罐头瓶/1.6 烘干机）", ["小桶", "罐头瓶", "烘干机", "果干", "葡萄干", "加工对比", "利润"], "artisan-compare", "决策工具");
  pushExtra("cooking", "ledger-cooking", "全料理未完成材料总账（81 道一键汇总）", ["料理材料", "囤货", "材料总账", "全料理", "完美度"], "ledger:cooking", "材料总账");
  pushExtra("crafting", "ledger-crafting", "全打造未完成材料总账（138 项一键汇总）", ["打造材料", "囤货", "材料总账", "全打造", "完美度"], "ledger:crafting", "材料总账");
  pushExtra("bundles", "bundles-year1", "社区中心第一年毕业防错过路线图", ["一年毕业", "第1年", "红叶卷心菜", "防错过", "收集包路线"], "bundles:year1", "一年毕业");
  if (typeof BOOTS_GUIDE !== "undefined") {
    BOOTS_GUIDE.forEach((b, i) => {
      pushExtra("trinkets", "boot-" + i, b.name + "（防+" + b.def + " / 免+" + b.imm + "）", ["鞋靴", "鞋子", "靴子", "缝纫机幻化", b.tier, b.source, b.note], "trinkets:boots", "实用鞋靴");
    });
  }
  if (typeof ENDGAME_BUILDS !== "undefined") {
    ENDGAME_BUILDS.forEach((bd, i) => {
      pushExtra("trinkets", "build-" + i, bd.name, ["配装", "双戒合成", "流派", bd.tag, bd.enchant, bd.trinket, bd.boots, bd.tip].concat(bd.weapon || [], bd.rings || [], bd.buffs || []), "trinkets:builds", "终局配装");
    });
  }
  if (typeof FURNITURE_CATALOGUES !== "undefined") {
    FURNITURE_CATALOGUES.forEach((c, i) => {
      pushExtra("buildings", "cat-" + i, c.name + "（" + c.price + "）", ["目录", "家具目录", "1.6目录", "隐藏家具", c.seller, c.highlights], "buildings:catalogues", "装修目录");
    });
  }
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
  return scored.map((x) => Object.assign({}, x.entry, { reason: matchReasonFor(x.entry, q) }));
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
          ${h.reason ? `<span class="search-reason">${esc(h.reason)}</span>` : `<span class="search-id">${esc(h.id)}</span>`}
          ${!h.action ? `<button type="button" class="search-detail-btn" data-search-detail="1" title="直接展开详情（Shift+Enter）">详情</button>` : ""}
        </div>`).join("");
    }
    drop.hidden = false;
  }

  function pickHit(hit, openNow) {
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
    } else if (act === "dungeon-guide") {
      state.combat = "三副本速查";
      switchModule("combat");
      renderCombat();
    } else if (act === "marriage-perks") {
      state.npc = "婚后福利";
      switchModule("npc");
      renderNpc();
    } else if (act === "artisan-compare") {
      switchModule("artisan");
      openArtisanCompareModal("single");
    } else if (act === "ledger:cooking" || act === "ledger:crafting") {
      const k = act.split(":")[1];
      switchModule(k);
      ledgerCopyNotice = "";
      openMaterialLedgerModal(k);
    } else if (act === "bundles:year1") {
      state.bundleMode = "year1";
      switchModule("bundles");
      renderBundles();
    } else if (act === "trinkets:boots" || act === "trinkets:builds") {
      state.trinkets = act === "trinkets:boots" ? "鞋靴" : "配装";
      switchModule("trinkets");
      renderTrinkets();
    } else if (act === "buildings:catalogues") {
      state.buildings = "目录与家具";
      switchModule("buildings");
      renderBuildings();
    } else {
      gotoItem(hit.module, hit.id);
      if (openNow) {
        openDetail(hit.module, hit.id);
        setRouteHash(hit.module, hit.id, "push");
      }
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
    /* 回车直达当前高亮结果（Shift+Enter 直接展开详情弹窗） */
    if (e.key === "Enter") {
      const hits = curHits.length ? curHits : searchHits(input.value);
      const hit = hits[activeIdx] || hits[0];
      if (!hit) return;
      if (e.preventDefault) e.preventDefault();
      pickHit(hit, !!e.shiftKey);
    }
  });

  drop.addEventListener("mousedown", (e) => {
    const item = e.target.closest(".search-item");
    if (!item) return;
    e.preventDefault();
    const openNow = !!e.target.closest("[data-search-detail]");
    pickHit({ module: item.dataset.module, id: item.dataset.id, action: item.dataset.action || "" }, openNow);
  });

  document.addEventListener("click", (e) => {
    if (!e.target.closest(".topbar-search")) drop.hidden = true;
  });

  /* Spotlight ⌘K 居中大搜索命令面板（带 24px 像素缩略图、命中原因与直达详情） */
  const cmdMask = $("#cmdMask");
  const cmdInput = $("#cmdInput");
  const cmdList = $("#cmdList");
  const cmdClose = $("#cmdClose");
  const openCmdBtn = $("#openCmdPalette");
  let cmdHits = [];
  let cmdIdx = 0;

  function cmdSpriteHtml(h) {
    let src = "";
    if (h.action === "artisan-compare") src = "keg";
    else if (h.action === "dungeon-guide") src = "galaxy-sword";
    else if (h.action === "marriage-perks") src = "npc-" + h.id;
    else {
      const sec = SECTION[h.module];
      if (!h.action && sec && Object.prototype.hasOwnProperty.call(sec, "spriteFor") && h.id && !NO_SPRITE_IDS.has(h.id)) {
        src = sec.spriteFor + h.id;
      } else {
        const modMeta = MODULES.find((m) => m.id === h.module);
        if (modMeta && modMeta.sprite) src = modMeta.sprite;
      }
    }
    return src ? `<img class="cmd-sprite" src="img/${esc(src)}.png" alt="" decoding="async" onerror="this.remove()">` : "";
  }

  function renderCmdList(kw) {
    if (!cmdList) return;
    const q = String(kw || "").trim().toLowerCase();
    if (!q) {
      cmdHits = recentHits();
      if (!cmdHits.length) {
        cmdIdx = 0;
        cmdList.innerHTML = `<div class="cmd-empty">输入任意物品、NPC、鱼类、收集包、任务、武器或英文 ID 开始检索（例如：草莓 / 魔法糖冰棍 / 烘干机 / 古物）</div>`;
        return;
      }
      if (cmdIdx >= cmdHits.length) cmdIdx = 0;
      cmdList.innerHTML = `<div class="search-head">最近浏览</div>` + cmdHits.map((h, i) => `
        <div class="cmd-item${i === cmdIdx ? " is-active" : ""}" data-module="${h.module}" data-id="${esc(h.id)}" data-action="" data-idx="${i}">
          ${cmdSpriteHtml(h)}
          <span class="mod-tag">${esc(h.tagLabel)}</span>
          <span class="name">${esc(h.name)}</span>
          <span class="search-id">${esc(h.id)}</span>
          <button type="button" class="search-detail-btn" data-search-detail="1" title="直接展开详情（Shift+Enter）">详情</button>
        </div>`).join("");
      return;
    }
    cmdHits = searchHits(kw).slice(0, 12);
    if (cmdIdx >= cmdHits.length) cmdIdx = 0;
    if (!cmdHits.length) {
      cmdList.innerHTML = `<div class="cmd-empty">没有匹配「${esc(kw)}」的结果</div>`;
      return;
    }
    cmdList.innerHTML = cmdHits.map((h, i) => `
      <div class="cmd-item${i === cmdIdx ? " is-active" : ""}" data-module="${h.module}" data-id="${esc(h.id)}" data-action="${esc(h.action || "")}" data-idx="${i}">
        ${cmdSpriteHtml(h)}
        <span class="mod-tag">${esc(h.tagLabel || MODULE_LABEL[h.module])}</span>
        <span class="name">${highlightMatchHtml(h.name, kw)}</span>
        ${h.reason ? `<span class="search-reason">${esc(h.reason)}</span>` : `<span class="search-id">${esc(h.id)}</span>`}
        ${!h.action ? `<button type="button" class="search-detail-btn" data-search-detail="1" title="直接展开详情（Shift+Enter）">详情</button>` : ""}
      </div>`).join("");
  }

  function closeCmdPalette() {
    if (!cmdMask) return;
    cmdMask.hidden = true;
    cmdHits = [];
    cmdIdx = 0;
  }

  function openCmdPalette(preset) {
    if (!cmdMask || !cmdInput) {
      if (typeof input.focus === "function") input.focus();
      if (typeof input.select === "function") input.select();
      return;
    }
    drop.hidden = true;
    cmdMask.hidden = false;
    cmdIdx = 0;
    if (typeof preset === "string") cmdInput.value = preset;
    renderCmdList(cmdInput.value);
    if (typeof cmdInput.focus === "function") cmdInput.focus();
    if (typeof cmdInput.select === "function") cmdInput.select();
  }
  window.openCmdPalette = openCmdPalette;
  window.closeCmdPalette = closeCmdPalette;

  if (openCmdBtn) openCmdBtn.addEventListener("click", () => openCmdPalette(input.value || ""));
  if (cmdClose) cmdClose.addEventListener("click", closeCmdPalette);
  if (cmdMask) cmdMask.addEventListener("click", (e) => { if (e.target === cmdMask) closeCmdPalette(); });
  if (cmdInput) {
    cmdInput.addEventListener("input", () => { cmdIdx = 0; renderCmdList(cmdInput.value); });
    cmdInput.addEventListener("keydown", (e) => {
      if (e.key === "Escape") { if (e.preventDefault) e.preventDefault(); closeCmdPalette(); return; }
      if (e.key === "ArrowDown") {
        if (!cmdHits.length) cmdHits = searchHits(cmdInput.value).slice(0, 12);
        if (!cmdHits.length) return;
        if (e.preventDefault) e.preventDefault();
        cmdIdx = (cmdIdx + 1) % cmdHits.length;
        renderCmdList(cmdInput.value);
        return;
      }
      if (e.key === "ArrowUp") {
        if (!cmdHits.length) cmdHits = searchHits(cmdInput.value).slice(0, 12);
        if (!cmdHits.length) return;
        if (e.preventDefault) e.preventDefault();
        cmdIdx = (cmdIdx - 1 + cmdHits.length) % cmdHits.length;
        renderCmdList(cmdInput.value);
        return;
      }
      if (e.key === "Enter") {
        const hits = cmdHits.length ? cmdHits : searchHits(cmdInput.value);
        const hit = hits[cmdIdx] || hits[0];
        if (!hit) return;
        if (e.preventDefault) e.preventDefault();
        closeCmdPalette();
        cmdInput.value = "";
        pickHit(hit, !!e.shiftKey);
      }
    });
  }
  if (cmdList) {
    cmdList.addEventListener("mousedown", (e) => {
      const item = e.target.closest(".cmd-item");
      if (!item) return;
      e.preventDefault();
      const openNow = !!e.target.closest("[data-search-detail]");
      closeCmdPalette();
      if (cmdInput) cmdInput.value = "";
      pickHit({ module: item.dataset.module, id: item.dataset.id, action: item.dataset.action || "" }, openNow);
    });
  }

  /* 全局快捷键：按 / 或 Ctrl+K / Cmd+K 唤起 Spotlight 命令搜索面板 */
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
    if (cmdMask && !cmdMask.hidden && isCmdK) { closeCmdPalette(); return; }
    openCmdPalette();
  });
}


/* ============================================================
 * 初始化
 * ============================================================ */
document.addEventListener("DOMContentLoaded", () => {
  restoreTheme();
  restoreProfs();
  restoreDashPrefs();
  restoreGlobalSeason();
  restoreSfx();
  restoreViewMode();
  buildNav();
  buildSections();
  /* 首屏按需懒渲染：只写入 33 个模块的计数，实际卡片待首次切换模块时再渲染，大幅削减首屏 DOM */
  REGISTRY.forEach((s) => updateModuleCount(s));
  /* 先按 URL 落地（支持直接打开 #模块/条目 的分享链接），无 hash 时回落到上次访问的模块 */
  switchModule(defaultModuleId());
  restoreRoute();
  initGlobalSearch();

  /* 窗口变窄会让当前模块的导航按钮滑出可视区（导航是横向滚动的单行），拉回视野并同步指示胶囊 */
  window.addEventListener("resize", () => {
    const active = $(".nav-item.is-active");
    if (active) {
      moveNavPill(active, true);
      ensureNavVisible(active);
    }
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
        playSfx("check");
        if (SECTION[cat]) SECTION[cat].render();
        else if (cat === "slayer") renderCombat();
        else if (cat === "wallet") renderAchievements();
        else if (cat === "friends") renderNpc();
      }
      return;
    }
    /* 收集包的捐赠勾选框优先于卡片点击处理，否则勾选会顺手弹出详情 */
    const box = e.target.closest("[data-bundle]");
    if (box) {
      if (e.stopPropagation) e.stopPropagation();
      const b = BUNDLES.find((x) => x.id === box.dataset.bundle) || REMIXED_BUNDLES.find((x) => x.id === box.dataset.bundle);
      if (b && toggleBundleSlot(b, Number(box.dataset.slot))) { playSfx("check"); renderBundles(); }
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
  const globalSeasonBtn = $("#globalSeasonBtn");
  if (globalSeasonBtn) {
    globalSeasonBtn.addEventListener("click", () => {
      const idx = SEASONS.indexOf(state.globalSeason || "春");
      const next = SEASONS[(idx + 1) % SEASONS.length];
      applyGlobalSeason(next, true);
      playSfx("click");
    });
  }

  /* 弹窗内：设置切换 + 仪表盘切换 + 全局职业开关 + 详情勾选 + 送礼助手 + 收集包勾选 + 交叉跳转 */
  const content = $("#modalContent");
  content.addEventListener("click", (e) => {
    const st = e.target.closest("[data-set-theme]");
    if (st) {
      const next = st.dataset.setTheme === "dark" ? "dark" : "light";
      applyTheme(next);
      writeSetting(THEME_KEY, next);
      playSfx("click");
      openSettingsModal();
      return;
    }
    const ss = e.target.closest("[data-set-season]");
    if (ss) {
      applyGlobalSeason(ss.dataset.setSeason, true);
      playSfx("click");
      openSettingsModal();
      return;
    }
    const sfxBtn = e.target.closest("[data-set-sfx]");
    if (sfxBtn) {
      const on = sfxBtn.dataset.setSfx === "1";
      setSfxEnabled(on);
      if (on) playSfx("check");
      openSettingsModal();
      return;
    }
    const lk = e.target.closest("[data-ledger-kind]");
    if (lk) {
      ledgerCopyNotice = "";
      openMaterialLedgerModal(lk.dataset.ledgerKind);
      return;
    }
    const lc = e.target.closest("[data-ledger-copy]");
    if (lc) {
      const txt = materialLedgerToPlainText(lc.dataset.ledgerCopy);
      if (txt && typeof navigator !== "undefined" && navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
        navigator.clipboard.writeText(txt).then(() => {
          ledgerCopyNotice = "已复制未完成材料总清单！";
          openMaterialLedgerModal(lc.dataset.ledgerCopy);
        }, () => {
          ledgerCopyNotice = "剪贴板权限受限，复制失败";
          openMaterialLedgerModal(lc.dataset.ledgerCopy);
        });
      } else {
        ledgerCopyNotice = "当前环境不支持一键复制";
        openMaterialLedgerModal(lc.dataset.ledgerCopy);
      }
      return;
    }
    if (e.target.closest("[data-share-card-gen]")) {
      playSfx("check");
      handleGenerateShareCard(content.querySelector("#shareCardPreview"));
      return;
    }
    if (e.target.closest("[data-share-card-dl]")) {
      const cv = content.querySelector("canvas.share-card-canvas");
      if (cv && typeof cv.toDataURL === "function") {
        const a = document.createElement("a");
        a.href = cv.toDataURL("image/png");
        a.download = "stardew-progress-card.png";
        document.body.appendChild(a);
        a.click();
        a.remove();
      }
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
    const acTab = e.target.closest("[data-artcmp-tab]");
    if (acTab) {
      openArtisanCompareModal(acTab.dataset.artcmpTab);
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
    const slotSw = e.target.closest("[data-slot-switch]");
    if (slotSw) {
      const res = switchSaveSlot(slotSw.dataset.slotSwitch);
      slotUiNotice = res.ok ? `已切换至「${res.slot ? res.slot.name : "目标存档"}」` : (res.reason || "切换失败");
      refreshAllAfterSaveImport(activePanelKind === "settings" ? openSettingsModal : openProgressDashboard);
      return;
    }
    if (e.target.closest("[data-slot-create]")) {
      const nameEl = content.querySelector("#newSlotName");
      const res = createSaveSlot(nameEl ? nameEl.value : "");
      slotUiNotice = res.ok ? `已新建空白档「${res.slot.name}」并切换过去` : (res.reason || "新建失败");
      refreshAllAfterSaveImport(activePanelKind === "settings" ? openSettingsModal : openProgressDashboard);
      return;
    }
    const slotRen = e.target.closest("[data-slot-rename]");
    if (slotRen) {
      const sid = slotRen.dataset.slotRename;
      const curSlot = readSaveSlots().find((x) => x.id === sid);
      const nextName = typeof window.prompt === "function" ? window.prompt("输入新的存档名称（最多 24 字）：", curSlot ? curSlot.name : "") : "";
      if (nextName && renameSaveSlot(sid, nextName)) {
        slotUiNotice = `已更名为「${nextName.trim().slice(0, 24)}」`;
        if (activePanelKind === "settings") openSettingsModal();
        else openProgressDashboard();
      }
      return;
    }
    const slotDel = e.target.closest("[data-slot-del]");
    if (slotDel) {
      const res = deleteSaveSlot(slotDel.dataset.slotDel);
      slotUiNotice = res.ok ? "已删除该存档槽位" : (res.reason || "删除失败");
      refreshAllAfterSaveImport(activePanelKind === "settings" ? openSettingsModal : openProgressDashboard);
      return;
    }
    const dchk = e.target.closest("[data-detail-check-cat]");
    if (dchk) {
      const cat = dchk.dataset.detailCheckCat;
      const id = dchk.dataset.detailCheckId;
      if (toggleChecked(cat, id)) {
        if (SECTION[cat]) {
          SECTION[cat].render();
          openDetail(cat, id);
        } else if (cat === "friends") {
          renderNpc();
          openDetail("npc", id);
        }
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
        navigateModuleSmooth(mod);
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
        if (typeof window.openCmdPalette === "function") window.openCmdPalette("");
        else {
          if (typeof window.scrollTo === "function") window.scrollTo({ top: 0, behavior: "smooth" });
          const inp = $("#globalSearch");
          if (inp && typeof inp.focus === "function") inp.focus();
        }
      } else if (act === "season") openSeasonDashboard();
      else if (act === "pins") openPinsModal();
      else if (act === "progress") openProgressDashboard();
      else if (act === "settings") openSettingsModal();
    });
  }
  document.addEventListener("keydown", (e) => {
    const cmdM = $("#cmdMask");
    if (cmdM && !cmdM.hidden) {
      if (e.key === "Escape" && typeof window.closeCmdPalette === "function") window.closeCmdPalette();
      return;
    }
    const modal = $("#modal");
    if (!modal || modal.hidden) {
      if (e.key === "Escape") {
        document.querySelectorAll(".is-highlight").forEach((n) => n.classList.remove("is-highlight"));
        return;
      }
      if (e.key === "?" && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const ae = document.activeElement;
        const tag = ae && ae.tagName ? String(ae.tagName).toUpperCase() : "";
        if (tag !== "INPUT" && tag !== "TEXTAREA" && tag !== "SELECT") {
          if (e.preventDefault) e.preventDefault();
          openShortcutsModal();
        }
      }
      return;
    }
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

