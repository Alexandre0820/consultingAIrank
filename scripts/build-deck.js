// 生成榜单解读 PPT(Slides HTML,中文 + 英文双版)。
// 用法:node scripts/build-deck.js            → 默认当前快照
//       SNAPSHOT=2026-11-28 node scripts/build-deck.js
// 排名口径与 scripts/rank.js / static/app.js 完全一致(相对行动力指数,raw 排序 + 最新证据平局规则)。
// 输出:research/deck/<snapshot>/deck-data.json + slides.html(中文)+ slides-en.html(英文)
// 图表(雷达/收敛)由 scripts/deck-charts.py 生成到同目录 images/。
const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
const SNAPSHOT = process.env.SNAPSHOT || null;
const CURVE = 70;
const OUT_DIR = path.join(ROOT, "research", "deck", SNAPSHOT || "latest");

function readJson(p) { return JSON.parse(fs.readFileSync(p, "utf8")); }

const d = readJson(path.join(ROOT, "data", "ai-consulting-leaderboard.json"));
const h = readJson(path.join(ROOT, "data", "rank-history.json"));

const ts = (date) => {
  if (!date) return 0;
  if (/^\d{4}-\d{2}-\d{2}$/.test(date)) return Date.parse(`${date}T00:00:00Z`) || 0;
  return Date.parse(date) || 0;
};
const now = ts(d.meta.updated_at) || Date.now();

function eventWeight(e) {
  const rawScore = Number(e.event_score ?? 0);
  const ageDays = Math.max(0, (now - ts(e.date)) / 864e5);
  const rec = ageDays <= 30 ? 1 : ageDays <= 90 ? 0.92 : ageDays <= 180 ? 0.82 : ageDays <= 365 ? 0.72 : 0.58;
  const cf = e.confidence === "high" ? 1 : e.confidence === "medium" ? 0.93 : 0.82;
  const sf = ["official", "official_press_release"].includes(e.source_level) ? 1 : e.source_level === "vendor_official" ? 0.96 : e.source_level === "media" ? 0.9 : 0.86;
  return rawScore * rec * cf * sf;
}

const rows = d.companies.map((c) => {
  const list = (c.events || []).map((e) => ({ e, wt: eventWeight(e) })).filter((r) => r.wt > 0).sort((a, b) => b.wt - a.wt);
  const total = list.reduce((s, r, i) => s + r.wt * (1 / (1 + 0.45 * i)), 0);
  const hist = h.companies.find((x) => x.name === c.name) || h.companies.find((x) => x.cn === c.cn);
  const latestTs = Math.max(...(c.events || []).map((e) => ts(e.date)), 0);
  return {
    id: c.id, name: c.name, cn: c.cn, tier: c.tier, total,
    score: 0,
    latest: String(d.meta.updated_at) === "" ? "" : (c.events || []).slice().sort((a, b) => ts(b.date) - ts(a.date))[0]?.date || "",
    prevRank: hist ? hist.ranks[hist.ranks.length - 2] : null,
    dimScores: c.scores,
    events: list.slice(0, 4).map((r) => ({ date: r.e.date, type: r.e.type, title: r.e.title, title_en: r.e.title_en || "", score: r.e.event_score })),
    _latestTs: latestTs,
  };
});
const max = Math.max(...rows.map((r) => r.total), 0);
rows.forEach((r) => { r.score = Math.round((r.total / max) * 1000) / 10; });
rows.sort((a, b) => b.score - a.score || b._latestTs - a._latestTs || a.name.localeCompare(b.name));
const top10 = rows.slice(0, 10).map((r, i) => {
  const { _latestTs, ...rest } = r;
  return { ...rest, rank: i + 1 };
});

// 收敛数据(与 deck-charts.py 共用)
const churn = { weeks: [], avg: [], movers: [] };
for (let t = 1; t < h.periods.length; t++) {
  const diffs = h.companies.map((c) => Math.abs(c.ranks[t] - c.ranks[t - 1]));
  churn.weeks.push(String(h.periods[t]).slice(5));
  churn.avg.push(Math.round((diffs.reduce((s, x) => s + x, 0) / diffs.length) * 100) / 100);
  churn.movers.push(diffs.filter((x) => x > 0).length);
}

fs.mkdirSync(OUT_DIR, { recursive: true });
const D = {
  updatedAt: d.meta.updated_at,
  previousAt: d.meta.previous_updated_at,
  issue: h.periods.length,
  periods: h.periods.length,
  eventCount: d.companies.reduce((n, c) => n + (c.events || []).length, 0),
  quietFirms: rows.slice(10).map((r) => ({ name: r.name, cn: r.cn })),
  churn,
  top10,
  dimsCn: d.dimensions.map((x) => x.name),
  dimsEn: ["Strategic signal", "Tech partnerships", "Proprietary platforms", "Delivery & production", "M&A / capital", "Industry coverage", "Client value", "Governance & risk", "Thought leadership"],
  radarLabels: {
    cn: ["战略信号", "科技合作", "平台资产", "交付生产", "并购资本", "行业覆盖", "客户价值", "治理风控", "思考力"],
    en: ["Strategy", "Partnerships", "Platforms", "Delivery", "M&A", "Coverage", "Client value", "Governance", "Research"],
  },
};
const churnNow = { first: churn.avg[0], last: churn.avg[churn.avg.length - 1], mf: churn.movers[0], ml: churn.movers[churn.movers.length - 1] };
fs.writeFileSync(path.join(OUT_DIR, "deck-data.json"), JSON.stringify(D, null, 2));

// ———— 双语判断 ————
const JUDGMENTS = {
  bcg: {
    cn: "研究密度与自我实验叠加:「Client Zero」把自己当第一个客户,与 Microsoft 的 Frontier 模式把联盟变成联合交付;近 60 天 19 条信号为全场最高。短板是自有平台资产相对少,高排名依赖联盟深度。",
    en: "Research density plus self-experimentation: 'Client Zero' makes BCG its own first customer, and the Microsoft Frontier model turns the alliance into joint delivery — 19 signals in the last 60 days, the highest on the board. Weakness: relatively few proprietary platform assets; the top rank leans on alliance depth.",
  },
  deloitte: {
    cn: "平台+并购双轮:Converge Front Office 套件家族化,收购 Flipside/Edisyl 补 AI 工程能力,行业展望系列铺满制造/防务/建造。本轮与 McKinsey 同分(96.1),凭最新证据(11-25 CFO 调查)保住第 2。把 AI 产品化成可售卖资产的动作最实;多线并进的聚焦度是下一观察点。",
    en: "Platform plus M&A double engine: the Converge Front Office suite, the Flipside/Edisyl acquisition, and an outlook series spanning manufacturing, A&D and construction. Tied with McKinsey at 96.1 this week and holds #2 on the latest-evidence tiebreak (Nov 25 CFO survey). The most concrete move toward productizing AI; watch focus as the lines multiply.",
  },
  mckinsey: {
    cn: "旗舰研究定调能力第一——全球银行业年度回顾、agentic factory 与 AI 经济学案例系列持续引导客户认知;Cognition 联盟补上 agentic 工程短板。本轮与 Deloitte 同分(96.1),按最新证据时序列第 3;交付类证据密度低于 BCG/Deloitte。",
    en: "First in agenda-setting research — the Global Banking Annual Review, the agentic factory and AI-economics case series keep framing client decisions; the Cognition alliance patches the agentic engineering gap. Tied with Deloitte at 96.1 and ranked #3 on the latest-evidence tiebreak; delivery evidence density sits below BCG/Deloitte.",
  },
  accenture: {
    cn: "联盟最广、客户证明最多:Qantas 大单、AWS token 经济学(最高降 85%)、Microsoft 透明度倡议;近 60 天 7 条联盟+3 条客户证明为前五中唯一。规模化交付与可量化价值证据最强;自有 IP 相对分散在联盟里。本周零新增,仍凭存量证据厚度稳居第 4。",
    en: "The broadest alliance web and the most client proof: the Qantas deal, AWS token economics (up to −85%), Microsoft's transparency initiative — 7 alliances + 3 client proofs in 60 days, unique in the top five. Strongest scale-delivery and measurable-value evidence; proprietary IP is dispersed across alliances. Zero new signals this week yet still #4 on evidence depth.",
  },
  pwc: {
    cn: "垂直场景产品化:Harvey Pillar Two 税务助手覆盖 21 国合规,85,000 人培训是全场最大组织动作;量子安全等前瞻研究持续。把 AI 塞进具体合规场景的路径清晰;平台声量弱于 Deloitte/Accenture。",
    en: "Vertical productization: the Harvey Pillar Two assistant covers 21-country compliance, and the 85,000-person training program is the board's largest organizational move; forward-looking research continues (quantum-era security). A clear path of embedding AI into concrete compliance scenarios; platform noise below Deloitte/Accenture.",
  },
  bain: {
    cn: "研究节奏稳定:工作流重构调查、数据中心繁荣测算、东南亚 AI Innovation Hub 落地;本轮新增 agent 支出治理研究(CFO 视角)。判断:观点先行,平台与客户证明类证据待补——榜单位置目前靠研究密度支撑。",
    en: "Steady research cadence: the workflow-redesign survey, the data-center boom estimate, the Southeast Asia AI Innovation Hub, plus a new CFO-lens study on governing agent spending. Views lead evidence — platform and client-proof signals remain thin; the rank rests on research density.",
  },
  ey: {
    cn: "审计场景最激进:Agentic Cyber Defense Center(×Microsoft)、Assurance FDE 把工程师嵌进审计一线、加拿大 8,000 万加元投入。治理+审计双叙事正在变成产品;本周零新增被 KPMG 反超一位——扩张速度与质量控制的平衡是关键变量。",
    en: "The most aggressive in the audit scenario: the Agentic Cyber Defense Center (with Microsoft), Assurance FDEs embedding engineers on the audit front line, CAD$80M in Canada. The governance + audit narrative is becoming product; zero new signals this week cost one spot to KPMG — the balance between expansion speed and quality control is the variable to watch.",
  },
  kpmg: {
    cn: "行业首例试验者:FTSE 250 全审计 100+ AI agents 并行(FT 报道)、KCi 美国发布、Vultron 网络安全;本轮 Global Tech Report 金融服务章节持续输出。审计工作流 AI 化走在四大最前;强监管场景里『人类担保』机制的可信度决定上限。",
    en: "The industry's first-mover experimenter: 100+ AI agents in a parallel audit of a FTSE 250 company (FT-reported), KCi's US launch, Vultron cybersecurity, plus a continuing Global Tech Report financial-services chapter. Furthest ahead in audit-workflow AI among the Big Four; in a regulated scenario, the credibility of the 'human-assured' mechanism sets the ceiling.",
  },
  lek: {
    cn: "精品研究型选手:GEO 消费者调查、临床试验、音乐产业经济学等垂直 AI 研究稳定输出;无平台/并购动作。证据结构单一——研究一旦断档,排名支撑立即变薄。",
    en: "A boutique research player: steady vertical AI studies (consumer GEO, clinical trials, the economics of music) with no platform or M&A moves. The evidence structure is narrow — if research pauses, the rank support thins immediately.",
  },
  capgemini: {
    cn: "趋势研究强于平台证据:TechnoVision 2027 定调 agentic enterprise,multi-agent 编排调查有数据密度;本轮新增物理 AI 与机器人跨行业研究。工程底盘扎实但自有平台叙事分散。",
    en: "Trend research ahead of platform evidence: TechnoVision 2027 frames the agentic enterprise and the multi-agent orchestration survey carries real data density; a new cross-industry physical-AI and robotics study adds breadth. The engineering base is solid but the proprietary-platform narrative is scattered.",
  },
};

const TYPE_LABELS = {
  cn: { partnership: "科技合作", platform: "平台/工具", service_line: "AI 服务线", investment: "投资/并购", organization: "组织/岗位", governance: "治理/风控", research: "研究/指数", client_proof: "客户证明" },
  en: { partnership: "Partnership", platform: "Platform", service_line: "Service line", investment: "M&A", organization: "Org", governance: "Governance", research: "Research", client_proof: "Client proof" },
};

const L = {
  cn: {
    eyebrow: `AI CONSULTING SIGNAL INDEX · 第 ${h.periods.length} 期`,
    title: "AI咨询行动榜",
    sub: `17 家传统咨询 / 专业服务公司的 AI 动作,${h.periods.length} 周跟踪,${D.eventCount} 条带原始来源的公开证据。
不问谁名气大,只看谁正在把 AI 变成合作、平台、并购、交付与客户价值。`,
    stats: [["17", "家跟踪公司"], [String(h.periods.length), "期周度快照"], [String(D.eventCount), "条公开 AI 信号"], ["9", "个加权评估维度"], [d.meta.updated_at, "数据快照"]],
    whyEyebrow: "WHY · 为什么做", whyTitle: "客户的三个问题,市面给不出答案",
    questions: [["选哪家?", "MBB、四大、埃森哲、精品战略公司都在喊 AI,但谁在真投入、谁在真交付,公开信息散落在几十个渠道里。"], ["怎么选?", "品牌声誉不等于 AI 能力。没有统一维度,比较就只能停留在案例故事和销售话术。"], ["效果如何?", "客户价值证明最稀缺:有量化结果、可核验的案例,比任何叙事都难找。"]],
    answers: [["选哪家 →", "看主榜与公司追踪页:17 家公司每家一页,完整事件时间线,全部带原始来源链接。"], ["怎么选 →", "用九个统一维度做横向比较,而不是比品牌故事;每一维都有 0–5 分锚点定义。"], ["效果如何 →", "客户价值证明单独成维:有量化结果、可核验的案例才计分,叙事不计分。"]],
    stance: '所以我们把<b>「发表的研究、真实的投资、构建的合作网络」</b>都做成证据,映射到九个加权维度,每周跟踪一次——<b>榜单衡量的是正向行动力</b>:争议、诉讼、质量事故等负向信号不入池、不计分。',
    howEyebrow: "HOW · 怎么做", howTitle: "证据层 + 九维模型,每周一评",
    howNote: "九维权重合计 100%。每维 0–5 分人工评估,加权合成为 0–100 分;主榜显示口径为相对行动力指数(当期榜首 = 100)。",
    steps: [["① 五层信源矩阵", "17 家官方新闻室 / 合作方生态 / Google News RSS 与贸易媒体 / 分析师与政府记录 / 中文本土——每周并发扫描。"], ["② 查重与核实", "标题+英文双语关键词查重,二次传播不入榜;每条事件验证日期与来源分级(官方 / 合作方 / 媒体)。"], ["③ 锚点打分", "收购+新能力 84、平台发布 76–78、联盟 72–78、旗舰研究 72、常规研究 66–68——同类校准,防「发得多=分高」。"], ["④ 新鲜度衰减", "证据随时间衰减(30 天外开始打折),排名反映「最近谁在动」,而不是历史声量。"], ["⑤ 全程可核验", D.eventCount + " 条事件全部带原始来源链接与置信度,公司追踪页可逐条点开对证。"]],
    findEyebrow: "FINDING · 关键发现", findTitle: "排名正在收敛:它第一次可以被用于决策",
    convTitle: `每期排名波动(17 家 · ${h.periods.length} 期):证据越厚,排名越稳`,
    big1: [`${churnNow.first.toFixed(2)} → ${churnNow.last.toFixed(2)}`, `平均名次摆动:第 2 期 → 第 ${h.periods.length} 期`],
    big2: [`${churnNow.mf}/17 → ${churnNow.ml}/17`, "发生名次变动的公司数:早期 → 近期"],
    big3: ["BCG", "自 9 月起连续稳居第 1"],
    punch: `早期榜单证据薄,一条大新闻就能 reshuffle;${h.periods.length} 周、${D.eventCount} 条证据之后,排名只随有意义的证据移动——<span style="color:var(--red);">一个每周都在洗牌的榜单没法用于决策,而收敛之后的榜单开始可以。</span>`,
    boardEyebrow: "BOARD · 本期榜单", boardTitle: "Top 10 总览(相对行动力指数,当期榜首 = 100)",
    boardNote: "本窗(11-22 至 11-28)为研究密集周:9 家零新增。指数为研究预览口径,不代表权威排名。",
    th: ["排名", "公司", "指数", "较上期", "最新最强信号"],
    recent: "近期动态(按证据贡献排序)", read: "我们的判断",
    radarTitle: "九维画像 · 均值", radarNote: "人工九维分(2026-08 口径)· 面积=能力均衡度,≠排名(排名看近期动作)",
    gapTitle: "证据缺口 · 我们还没看到什么", gapNote: "公开渠道不是全知的:九个维度中公开事件未直接覆盖的部分。知情者可在页底匿名补充线索,人工核实后计入榜单。",
    covered: "已覆盖", gaps: "缺口",
    endEyebrow: "CAVEATS · 口径与使用", endTitle: "怎么读,以及怎么不该读",
    end1: ["三条诚实声明", "① 这是<b>研究预览,不是权威排名</b>:指数衡量最近公开动作的强弱,不是综合能力或客户口碑。<br/><br/>② 榜单<b>只看公开可核验的动作</b>:沉默 ≠ 没做事,只是本周没有新增可验证信号。<br/><br/>③ <b>负向信号不计分</b>:争议与事故留给市场定价,榜单只衡量正向行动力。"],
    end2: ["三个入口", "<b>主榜</b>:每周更新,谁升谁降、最强信号、沉默名单——30 秒读完。<br/><br/><b>公司追踪页</b>:17 家公司每家一页,完整事件时间线+全部来源链接,适合尽调前的快查。<br/><br/><b>AI 行动力自评</b>:用同款九维模型给你的公司打分,与 17 家样本的中位线逐维对比,并给出最弱两维的补证据清单。"],
    cta: '榜单变化,每周一封:<span style="color:#16418C;">consultingrank.netlify.app</span> · Praxis Advisory',
    foot: `AI咨询行动榜 · 第 ${h.periods.length} 期 · 数据截至 ${d.meta.updated_at}`,
  },
  en: {
    eyebrow: `AI CONSULTING SIGNAL INDEX · ISSUE ${h.periods.length}`,
    title: "AI Consulting Action Ranking",
    sub: `17 traditional consulting and professional services firms, ${h.periods.length} weekly snapshots, ${D.eventCount} public AI signals with linked sources.
Not who sounds biggest — who is turning AI into partnerships, platforms, M&A, delivery and client value.`,
    stats: [["17", "firms tracked"], [String(h.periods.length), "weekly snapshots"], [String(D.eventCount), "public AI signals"], ["9", "weighted dimensions"], [d.meta.updated_at, "data snapshot"]],
    whyEyebrow: "WHY · Why we built this", whyTitle: "Three client questions the market can't answer",
    questions: [["Which firm?", "MBB, the Big Four, Accenture and the boutiques all shout AI — but who is really investing and really delivering is scattered across dozens of channels."], ["How to choose?", "Brand reputation is not AI capability. Without shared dimensions, comparison stays at case stories and sales talk."], ["Does it work?", "Client value proof is the scarcest thing of all: quantified, verifiable cases are harder to find than any narrative."]],
    answers: [["Which firm →", "the board and per-firm tracker pages: a full event timeline per firm, every claim source-linked."], ["How to choose →", "compare on nine shared dimensions instead of brand stories; every dimension has 0–5 anchor definitions."], ["Does it work →", "client value proof is its own scored dimension: quantified, verifiable cases count; narratives don't."]],
    stance: 'So we turned <b>published research, actual investments and built alliances</b> into evidence, mapped onto nine weighted dimensions, refreshed weekly — <b>the board measures forward action</b>: disputes, lawsuits and quality incidents stay out of scope and out of score.',
    howEyebrow: "HOW · How it works", howTitle: "An evidence layer plus a nine-dimension model, scored weekly",
    howNote: "The nine weights sum to 100%. Each dimension is scored 0–5 by human assessment and weighted into a 0–100 score; the board displays a relative action index (period leader = 100).",
    steps: [["① Five-layer source matrix", "17 newsrooms / partner ecosystems / Google News RSS + trade media / analyst & government records / Chinese local sources — swept weekly in parallel."], ["② Dedup & verify", "bilingual keyword dedup; second-hand re-reporting stays out; every event verified for date and source tier (official / vendor / media)."], ["③ Anchor scoring", "acquisition+capability 84, platform launches 76–78, alliances 72–78, flagship research 72, routine research 66–68 — calibrated within category to prevent more press = more score."], ["④ Freshness decay", "evidence ages (discounted after 30 days), so the board reflects who is moving now, not historical volume."], ["⑤ Fully auditable", D.eventCount + " events carry original source links and confidence levels; the company tracker pages open for cross-checking."]],
    findEyebrow: "FINDING · The key finding", findTitle: "The board has converged: for the first time it can support decisions",
    convTitle: `Rank churn per weekly snapshot (17 firms, ${h.periods.length} weeks): thicker evidence, steadier ranks`,
    big1: [`${churnNow.first.toFixed(2)} → ${churnNow.last.toFixed(2)}`, `Average rank swing: week 2 → week ${h.periods.length}`],
    big2: [`${churnNow.mf}/17 → ${churnNow.ml}/17`, "Firms changing position: early → recent"],
    big3: ["BCG", "Holding #1 continuously since September"],
    punch: `Early snapshots were thin — one big story could reshuffle the board. ${h.periods.length} weeks and ${D.eventCount} evidence items later, ranks move only on meaningful evidence — <span style="color:var(--red);">a board that reshuffles every week cannot support decisions; a converged one can.</span>`,
    boardEyebrow: "BOARD · This issue", boardTitle: "Top 10 overview (relative action index, period leader = 100)",
    boardNote: "This window (Nov 22–28) was a research-heavy week: 9 firms added nothing public. The index is a research preview, not an authoritative ranking.",
    th: ["Rank", "Firm", "Index", "vs last", "Latest strongest signal"],
    recent: "Recent moves (ranked by evidence contribution)", read: "Our read",
    radarTitle: "Nine-dimension profile · mean", radarNote: "Human 9-dim scores (2026-08 vintage) · area = balance, not rank (rank tracks recent action)",
    gapTitle: "Evidence gaps · what we haven't seen", gapNote: "Public channels are not omniscient: below are the dimensions with no directly covered public events. Insiders can add clues anonymously at the bottom of this page — verified before anything enters the board.",
    covered: "covered", gaps: "gaps",
    endEyebrow: "CAVEATS · How to read — and how not to", endTitle: "How to read it, and how not to",
    end1: ["Three honest caveats", "① This is a <b>research preview, not an authoritative ranking</b>: the index measures the strength of recent public actions, not overall capability or client口碑 outcomes.<br/><br/>② The board <b>only sees public, verifiable actions</b>: quiet ≠ doing nothing — just no new verifiable signals this week.<br/><br/>③ <b>Negative signals are excluded by design</b>: disputes and incidents are left to market pricing; the board measures forward action."],
    end2: ["Three entries", "<b>The board</b>: updated weekly — who rose, who slipped, the strongest signal, who went quiet — readable in 30 seconds.<br/><br/><b>Per-firm tracker pages</b>: one page per firm with the full event timeline and every source link — built for pre-diligence checks.<br/><br/><b>The AI action self-assessment</b>: score your own organization on the same nine-dimension model, compared dimension by dimension against the 17-firm medians, with a build-evidence checklist for your weakest two."],
    cta: 'The board moves, every week: <span style="color:#16418C;">consultingrank.netlify.app</span> · Praxis Advisory',
    foot: `AI Consulting Action Ranking · Issue ${h.periods.length} · Data as of ${d.meta.updated_at}`,
  },
};

const e = (t = "") => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

function renderSlides(lang, D) {
  const T = L[lang];
  const dimNames = lang === "cn" ? D.dimsCn : D.dimsEn;
  const shortDate = (dt) => String(dt).replaceAll("-", ".");
  const footer = (n) => `<div class="foot"><span>${e(T.foot)}</span><span>Praxis Advisory · ${n} / 16</span></div>`;

  const firmSlide = (f, n) => {
    const delta = f.prevRank - f.rank;
    const arrow = delta > 0 ? (lang === "cn" ? `▲ 较上期上升 ${delta} 位` : `▲ Up ${delta} vs last issue`) : delta < 0 ? (lang === "cn" ? `▼ 较上期下降 ${Math.abs(delta)} 位` : `▼ Down ${Math.abs(delta)} vs last issue`) : (lang === "cn" ? "— 与上期持平" : "— Unchanged");
    const dcls = delta > 0 ? "up" : delta < 0 ? "down" : "flat";
    const evts = f.events.map((ev) => {
      const title = lang === "en" && ev.title_en ? ev.title_en : ev.title;
      return `<div class="evt"><span class="evt-date">${e(shortDate(ev.date).slice(5))}</span><span class="evt-tag">${e(TYPE_LABELS[lang][ev.type] || ev.type)}</span><span class="evt-title">${e(title)}</span><span class="evt-score">${e(String(ev.score))}${lang === "cn" ? " 分" : ""}</span></div>`;
    }).join("");
    const gaps = D.dimsCn.length ? "" : "";
    return `
  <section class="slide firm">
    <div class="top">
      <div class="rankbadge">#${f.rank}</div>
      <div class="who">
        <h2>${lang === "cn" ? e(f.cn) : e(f.name)} <span class="en">${lang === "cn" ? e(f.name) : e(f.cn || "")}</span></h2>
        <p class="tier">${e(f.tier)}</p>
      </div>
      <div class="indexbox"><small>${lang === "cn" ? "相对行动力指数" : "Relative action index"}</small><strong>${f.score.toFixed(1)}</strong><em class="${dcls}">${arrow}</em></div>
    </div>
    <div class="cols">
      <div class="left"><img src="images/radar-${lang}-${f.id}.png" alt="radar"/><p class="radar-note">${e(T.radarNote)}</p></div>
      <div class="right">
        <h3>${e(T.recent)}</h3>
        ${evts}
        <h3>${e(T.read)}</h3>
        <div class="judge">${e(JUDGMENTS[f.id][lang])}</div>
      </div>
    </div>
    ${footer(n)}
  </section>`;
  };

  const overviewRows = D.top10.map((f) => {
    const delta = f.prevRank - f.rank;
    const arrow = delta > 0 ? `▲${delta}` : delta < 0 ? `▼${Math.abs(delta)}` : "—";
    const ev = f.events[0];
    const evTitle = lang === "en" && ev?.title_en ? ev.title_en : (ev?.title || "");
    return `<tr><td class="rk">${f.rank}</td><td class="nm">${lang === "cn" ? e(f.cn) : e(f.name)}<span class="en2">${lang === "cn" ? e(f.name) : e(f.cn || "")}</span></td><td class="sc">${f.score.toFixed(1)}</td><td class="dl ${delta > 0 ? "up" : delta < 0 ? "down" : "flat"}">${arrow}</td><td class="kw">${e(`${String(ev?.date || "").slice(5)} · ${evTitle.slice(0, 34)}`)}</td></tr>`;
  }).join("");

  const dimBars = D.dimsCn.map((cn, i) => {
    const wt = [12.7, 11.8, 12.7, 13.6, 7.3, 9.1, 10.9, 12.7, 9.1][i];
    const label = lang === "cn" ? cn : D.dimsEn[i];
    return `<div class="row"><span>${e(label)}</span><span class="bar"><i style="width:${(wt / 13.64) * 100}%"></i></span><span style="text-align:right;color:var(--muted);font-weight:800;">${wt.toFixed(1)}%</span></div>`;
  }).join("");

  const name = (f) => (lang === "cn" ? f.cn : f.name);
  const second = (f) => (lang === "cn" ? f.name : (f.cn || ""));

  return `<!doctype html><html lang="${lang === "cn" ? "zh-CN" : "en"}"><head><meta charset="utf-8"><title>${e(T.title)} · ${e(T.eyebrow)}</title><style>
@page { size: 1280px 720px; margin: 0; }
* { margin:0; padding:0; box-sizing:border-box; }
:root { --ink:#171411; --muted:#746b5f; --red:#B42318; --paper:#FFF8EC; --line:rgba(23,20,17,.16); --navy:#1B2F52; --gold:#C9A227; }
body { font-family:${lang === "cn" ? '"PingFang SC","Hiragino Sans GB","Microsoft YaHei",sans-serif' : 'Georgia,"Times New Roman",serif'}; color:var(--ink); }
.slide { width:1280px; height:720px; position:relative; overflow:hidden; page-break-after:always;
  background: radial-gradient(900px 500px at -5% -8%, rgba(180,35,24,.10), transparent 60%),
              radial-gradient(760px 480px at 105% 6%, rgba(27,47,82,.08), transparent 55%),
              linear-gradient(150deg,#FFF8EC 0%,#F6ECD9 62%,#F0E0C4 100%); }
.slide::before { content:""; position:absolute; inset:0; opacity:.35; pointer-events:none;
  background-image: radial-gradient(rgba(23,20,17,.09) 1.4px, transparent 1.4px); background-size:30px 30px; }
.foot { position:absolute; left:64px; right:64px; bottom:26px; display:flex; justify-content:space-between;
  font-size:13px; color:var(--muted); font-weight:600; border-top:1px solid var(--line); padding-top:12px; }
.cover { display:flex; flex-direction:column; justify-content:center; padding:0 96px; }
.cover .eyebrow { color:var(--red); letter-spacing:.34em; font-size:15px; font-weight:800; margin-bottom:22px; }
.cover h1 { font-family:${lang === "cn" ? '"Songti SC",serif' : 'Georgia,serif'}; font-size:${lang === "cn" ? "104px" : "92px"}; line-height:1.04; margin-bottom:18px; }
.cover .sub { font-size:21px; color:#3e352d; line-height:1.7; max-width:960px; margin-bottom:34px; white-space:pre-line; }
.cover .strip { display:flex; gap:16px; }
.cover .strip div { border:1px solid var(--line); background:rgba(255,255,255,.55); border-radius:16px; padding:14px 26px; text-align:center; }
.cover .strip strong { display:block; font-size:30px; }
.cover .strip small { color:var(--muted); font-size:12.5px; font-weight:700; }
.head { padding:52px 64px 0; }
.head .eyebrow { color:var(--red); letter-spacing:.3em; font-size:13px; font-weight:800; margin-bottom:10px; }
.head h2 { font-family:${lang === "cn" ? '"Songti SC",serif' : 'Georgia,serif'}; font-size:42px; margin-bottom:6px; }
.body { padding:22px 64px 0; }
.qgrid { display:grid; grid-template-columns:1fr 1fr 1fr; gap:16px; margin:10px 0 20px; }
.qcard { border:1px solid var(--line); background:rgba(255,255,255,.55); border-radius:18px; padding:18px 22px; }
.qcard b { font-size:${lang === "cn" ? "22px" : "20px"}; display:block; margin-bottom:8px; font-family:${lang === "cn" ? '"Songti SC",serif' : 'Georgia,serif'}; }
.qcard p { font-size:13.5px; color:var(--muted); line-height:1.6; }
.stance { border-left:6px solid var(--red); background:rgba(255,255,255,.5); border-radius:0 16px 16px 0; padding:16px 22px; font-size:16px; line-height:1.7; }
.stance b { color:var(--red); }
.mgrid { display:grid; grid-template-columns: 1.05fr 1fr; gap:26px; }
.dimbar { display:grid; gap:9px; }
.dimbar .row { display:grid; grid-template-columns: ${lang === "cn" ? "130px" : "190px"} 1fr 52px; align-items:center; gap:10px; font-size:13px; }
.dimbar .bar { height:13px; border-radius:99px; background:rgba(23,20,17,.08); overflow:hidden; }
.dimbar .bar i { display:block; height:100%; background:linear-gradient(90deg,#B42318,#ff7a00); border-radius:99px; }
.dimnote { font-size:12.5px; color:var(--muted); margin-top:8px; line-height:1.55; }
.flow { display:grid; gap:10px; }
.flow .step { border:1px solid var(--line); background:rgba(255,255,255,.55); border-radius:14px; padding:11px 16px; font-size:13.5px; line-height:1.55; }
.flow .step b { color:var(--navy); }
.conv { display:grid; grid-template-columns: 1.5fr 1fr; gap:26px; align-items:center; }
.conv img { width:100%; border-radius:14px; border:1px solid var(--line); }
.bignums { display:grid; gap:14px; }
.bignums div { border:1px solid var(--line); background:rgba(255,255,255,.55); border-radius:16px; padding:16px 20px; }
.bignums strong { font-size:32px; display:block; }
.bignums small { color:var(--muted); font-size:12.5px; font-weight:700; }
.punch { margin-top:8px; border-left:6px solid var(--red); padding:8px 0 8px 18px; font-size:16.5px; line-height:1.65; font-weight:700; }
table { width:100%; border-collapse:collapse; }
th { text-align:left; font-size:12.5px; color:var(--muted); letter-spacing:.08em; padding:8px 10px; border-bottom:2px solid var(--line); }
td { padding:9px 10px; border-bottom:1px solid var(--line); font-size:15.5px; }
td.rk { font-weight:900; color:var(--red); width:52px; }
td.nm strong { font-size:17px; } td.nm .en2 { color:var(--muted); font-size:12.5px; margin-left:10px; }
td.sc { font-family:ui-monospace,Menlo,monospace; font-weight:800; width:76px; }
td.dl { width:66px; font-weight:900; } td.dl.up { color:var(--red); } td.dl.down { color:#0d7a55; }
td.kw { color:var(--muted); font-size:13.5px; }
.firm .top { display:flex; align-items:center; gap:26px; padding:44px 64px 0; }
.rankbadge { width:96px; height:96px; border-radius:24px; background:var(--ink); color:var(--paper); display:grid; place-items:center; font-size:40px; font-weight:900; font-family:ui-monospace,Menlo,monospace; }
.firm h2 { font-family:${lang === "cn" ? '"Songti SC",serif' : 'Georgia,serif'}; font-size:44px; } .firm h2 .en { color:var(--muted); font-size:22px; margin-left:14px; font-family:ui-sans-serif,system-ui,sans-serif; }
.firm .tier { color:var(--muted); font-size:15px; margin-top:6px; font-weight:700; }
.indexbox { margin-left:auto; text-align:right; border:1px solid var(--line); background:rgba(255,255,255,.55); border-radius:18px; padding:14px 26px; }
.indexbox small { display:block; color:var(--muted); font-size:12px; font-weight:800; letter-spacing:.1em; }
.indexbox strong { font-size:52px; font-family:ui-monospace,Menlo,monospace; }
.indexbox em { display:block; font-style:normal; font-size:14px; font-weight:800; margin-top:2px; }
em.up { color:var(--red); } em.down { color:#0d7a55; } em.flat { color:var(--muted); }
.firm .cols { display:grid; grid-template-columns: 460px 1fr; gap:30px; padding:14px 64px 0; }
.firm .left img { width:100%; max-width:440px; display:block; margin:0 auto; }
.radar-note { text-align:center; color:var(--muted); font-size:12.5px; font-weight:700; margin-top:2px; }
.firm h3 { font-size:15.5px; color:var(--navy); letter-spacing:.12em; margin:11px 0 9px; font-weight:900; text-transform:uppercase; }
.evt { display:grid; grid-template-columns: 52px 84px 1fr 52px; gap:10px; align-items:baseline; padding:7px 0; border-bottom:1px solid var(--line); font-size:13.5px; }
.evt-date { color:var(--muted); font-family:ui-monospace,Menlo,monospace; font-size:11.5px; }
.evt-tag { background:var(--navy); color:#fff; border-radius:99px; padding:2px 10px; font-size:10.5px; font-weight:800; justify-self:start; white-space:nowrap; }
.evt-title { line-height:1.4; }
.evt-score { text-align:right; font-weight:900; color:var(--red); font-family:ui-monospace,Menlo,monospace; }
.judge { border-left:6px solid var(--gold); background:rgba(255,255,255,.5); border-radius:0 14px 14px 0; padding:12px 18px; font-size:14px; line-height:1.72; }
.endgrid { display:grid; grid-template-columns:1fr 1fr; gap:26px; margin-top:8px; }
.endcard { border:1px solid var(--line); background:rgba(255,255,255,.55); border-radius:18px; padding:20px 24px; }
.endcard h3 { font-family:${lang === "cn" ? '"Songti SC",serif' : 'Georgia,serif'}; font-size:20px; margin-bottom:10px; }
.endcard p { font-size:14px; line-height:1.75; color:#3e352d; }
</style></head><body>

<section class="slide cover">
  <p class="eyebrow">${e(T.eyebrow)}</p>
  <h1>${e(T.title)}</h1>
  <p class="sub">${e(T.sub)}</p>
  <div class="strip">${T.stats.map(([v, l]) => `<div><strong>${e(v)}</strong><small>${e(l)}</small></div>`).join("")}</div>
  ${footer(1)}
</section>

<section class="slide">
  <div class="head"><p class="eyebrow">${e(T.whyEyebrow)}</p><h2>${e(T.whyTitle)}</h2></div>
  <div class="body">
    <div class="qgrid">${T.questions.map(([q, b]) => `<div class="qcard"><b>${e(q)}</b><p>${e(b)}</p></div>`).join("")}</div>
    <div class="stance">${T.stance}</div>
    <div class="qgrid" style="margin-top:16px;">${T.answers.map(([q, b]) => `<div class="qcard"><b style="font-size:16px;">${e(q)}</b><p>${e(b)}</p></div>`).join("")}</div>
  </div>
  ${footer(2)}
</section>

<section class="slide">
  <div class="head"><p class="eyebrow">${e(T.howEyebrow)}</p><h2>${e(T.howTitle)}</h2></div>
  <div class="body">
    <div class="mgrid">
      <div class="dimbar">${dimBars}<p class="dimnote">${e(T.howNote)}</p></div>
      <div class="flow">${T.steps.map(([b, t2]) => `<div class="step"><b>${e(b)}</b>:${e(t2)}</div>`).join("")}</div>
    </div>
  </div>
  ${footer(3)}
</section>

<section class="slide">
  <div class="head"><p class="eyebrow">${e(T.findEyebrow)}</p><h2>${e(T.findTitle)}</h2></div>
  <div class="body">
    <div class="conv">
      <img src="images/convergence-${lang}.png" alt="convergence"/>
      <div class="bignums">
        <div><strong>${e(T.big1[0])}</strong><small>${e(T.big1[1])}</small></div>
        <div><strong>${e(T.big2[0])}</strong><small>${e(T.big2[1])}</small></div>
        <div><strong>${e(T.big3[0])}</strong><small>${e(T.big3[1])}</small></div>
      </div>
    </div>
    <p class="punch">${T.punch}</p>
  </div>
  ${footer(4)}
</section>

<section class="slide">
  <div class="head"><p class="eyebrow">${e(T.boardEyebrow)}</p><h2>${e(T.boardTitle)}</h2></div>
  <div class="body">
    <table><thead><tr>${T.th.map((t2) => `<th>${e(t2)}</th>`).join("")}</tr></thead><tbody>${overviewRows}</tbody></table>
    <p style="font-size:13px;color:var(--muted);margin-top:12px;">${e(T.boardNote)}</p>
  </div>
  ${footer(5)}
</section>

${D.top10.map((f, i) => firmSlide(f, 6 + i)).join("")}

<section class="slide">
  <div class="head"><p class="eyebrow">${e(T.endEyebrow)}</p><h2>${e(T.endTitle)}</h2></div>
  <div class="body">
    <div class="endgrid">
      <div class="endcard"><h3>${e(T.end1[0])}</h3><p>${T.end1[1]}</p></div>
      <div class="endcard"><h3>${e(T.end2[0])}</h3><p>${T.end2[1]}</p></div>
    </div>
    <p class="punch" style="margin-top:22px;">${T.cta}</p>
  </div>
  ${footer(16)}
</section>

</body></html>`;
}

fs.writeFileSync(path.join(OUT_DIR, "slides.html"), renderSlides("cn", D));
fs.writeFileSync(path.join(OUT_DIR, "slides-en.html"), renderSlides("en", D));
console.log(`slides 完成(CN + EN)→ ${path.relative(ROOT, OUT_DIR)} | 第 ${D.periods} 期 | 快照 ${D.updatedAt}`);
console.log("Top10:", D.top10.map((f) => `#${f.rank} ${f.name} ${f.score.toFixed(1)}`).join(" / "));
