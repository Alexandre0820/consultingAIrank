# 周更搜索 SOP（Standard Operating Procedure）

> 本文档固化 AI咨询行动榜 周更信息采集的完整逻辑：渠道矩阵、查询设计、去重规则、核实标准、打分校准、写入纪律与防错清单。
> 所有规则都来自实战教训（每条标注出处案例）。配套文件：`data/sources.json`（渠道与查询矩阵的机器可读版）、`SCORING_MODEL.md`（打分方法）、`DATA_SCHEMA.md`（数据结构）。
> 版本：v1.4 · 2026-12-27 · 维护人：榜单运营（AI 辅助）。v1.1 变更：新增 Step 1b/1c/1d（官方 RSS 直连、官网域内检索、文章页日期批跑）、合作方横向公告处理规则、5 条新漏检记录与 4 条新防错项。v1.2 变更（当日复核）：新增 Step 1e（贸易媒体 AI 专题页回溯）、3 条新漏检记录、2 条新防错项（媒体转载日期回溯、回填后重建立整段历史）。v1.3 变更（2026-12-20）：已发布期次不重述与对比基线取法、公司追踪页每周重新生成、官网被拦截公司的处理口径、官网 insights 列表页可用路径、5 条新漏检记录与 5 条新防错项。v1.4 变更（2026-12-27）：年末重新索引潮的识别、可见日期优先于元数据日期、补录范围与 `backfilled_round` 标记（基线剔除本期补录）、官网新闻室/insights 列表页可用路径扩充（EY 四个新闻室、KPMG 美国/英国、PwC 全球、Oliver Wyman 新路径、凯捷新闻稿归档）、6 条新漏检记录与 4 条新防错项。v1.4 补充（2026-12-27 当日复核）：用户复核意见的落地记录（旧稿不补录、边界条目录入、BCG 链接回补、贝恩去重）与防错清单第 25 条（栏目页链接的条目日期也要重核）。

---

## 0. 三层质量目标

| 目标 | 含义 | 主要保障手段 |
|---|---|---|
| **全面性** | 不漏掉重要信号，不论它发布在哪个渠道 | 五层信源矩阵 + 查询矩阵（按公司梯队 × 专项维度）+ miss log 防再犯 |
| **准确度** | 入榜的每条事件日期准确、来源可核验、分数可解释 | 查重规则 + 日期交叉验证 + 来源分级 + 锚点打分 + 同类校准 |
| **效率** | 单位产出的时间与 token 成本持续下降 | 渠道分级调度（RSS 便宜先跑）、边际产出审计、可复现查询固化 |

---

## 1. 执行顺序（周更 runbook，全流程约 1.5–2.5 小时）

```
Step 0  基线确认（5 分钟）
Step 1  RSS 查询矩阵执行（10 分钟，17 家逐家 + 专项，脚本串行 curl）
Step 1b 官方 RSS 直连 + 官网域内检索（5 分钟，McKinsey/Capgemini 官方 feed；site: 限定 RSS）
Step 1c 候选文章页日期批跑（10 分钟，无头浏览器 4 并发，约 150 条）
Step 2  WebSearch 定向核实与补充（4–6 条，20–30 分钟；一次一条，避免并发限流）
Step 3  查重（5 分钟）
Step 4  核实与日期交叉验证（10–20 分钟）
Step 5  打分（同类校准法，10 分钟）
Step 6  写入与构建（10 分钟，格式纪律见 §5）
Step 7  页面验证（10 分钟，清单见 §6）
Step 8  提交与推送（10 分钟，顺序见 §7）
```

### Step 0 基线确认
- `node -e` 读当前快照的 `meta.updated_at` 与事件总数——**净新增窗口 = (上一快照日, 本期快照日]**；
- 列出仅年份日期的存根事件（`/^\d{4}$/`），存根**不得视为已覆盖**（Deloitte State of AI 教训：存根让查重误判"已覆盖"，漏检五个月）。

### Step 1 RSS 查询矩阵（第一轮，最便宜且最快）
查询矩阵固化在 `data/sources.json → rss_query_matrix`，每条是一个可复现的 Google News RSS URL：

```
https://news.google.com/rss/search?q={QUERY}&hl=en-US&gl=US&ceid=US:en
```

| ID | 查询 | 窗口 | 设计理由 |
|---|---|---|---|
| Q1 | `Bain "AI" when:14d`（MBB/四大逐家替换） | 14d | 大公司逐家扫 |
| Q2 | `"Oliver Wyman" AI when:14d` | 14d | 专业服务单独扫 |
| Q3 | `"Kearney" OR "Roland Berger" AI when:14d` | 14d | 同上，合并以省请求 |
| Q4 | `"FTI Consulting" OR "Alvarez & Marsal" AI when:14d` | 14d | 同上 |
| Q5 | `"L.E.K." OR "Strategy&" OR "Monitor Deloitte" AI when:14d` | 14d | 同上 |
| Q6 | `consulting (acquires OR acquisition) AI when:30d` | 30d | 并购专项（窗口放宽防漏） |
| Q7 | `(appoints OR hires OR joins) AI chief OR partner when:14d` + 公司名 | 14d | 人才专项 |

**查询词设计技巧（全部实战得来）：**
- 公司名必须加引号：`"L.E.K."` 不加引号会命中 Britannica 的动物条目（实际发生）；`Strategy&` 要转义为 `Strategy%26`；
- RSS 一次请求返回 10–70 条且自带日期，**单条成本远低于 WebSearch**——先用 RSS 探测，再用 WebSearch 查证与补漏；
- `when:14d` 覆盖常规周更 + 上期漏检；并购用 30d；
- 2026-11-08 首轮实战：6 条查询约 2 分钟，捕获 16 条事件（其中覆盖薄公司 14 条）；
- 2026-12-05 实战：17 家逐家查询（公司名加引号，EY 附加 `consulting`，Kearney 附加 `consulting`）+ 并购/人才/主题专项共 22 条，窗口内命中 568 条、AI 相关 337 条——主题类查询（`theme_*`）噪音大，仅作兜底，可用 `site:prnewswire.com`、`site:consultancy.uk` 等定向替代。
- 2026-12-20 实战：窗口放宽到 `when:8d`、共 60 条（17 家逐家 × 公司名/site: 双路 + 9 条合作方官网/新闻稿线 + 7 条贸易媒体/财经媒体 + 4 条专项），得 2404 条；先按日期窗口与岗位/股市噪音过滤到约 1000 条，再按来源分层看标题，约 230 条进入 Step 1c 核实，入池 76 条。年末发布量大，`site:` 结果里被重新索引的旧文也多（EY 20 条候选里 9 条是旧文），核实不能省。
- 2026-12-27 实战：`when:8d`、共 55 条（17 家逐家 × 公司名/site: 双路 + 9 家合作方官网 + 8 条贸易媒体/新闻稿线 + 4 条专项），得 1876 条、去重 1684 条、窗口内 1159 条；约 150 条进入核验，入池 42 条（20 条净新增、9/17 家——年末发布明显放缓；22 条为 11-05 至 12-18 的复核补录；其中 2 条为当日复核后按用户意见补入的边界条目）。本周被重新索引的旧稿比例极高：贝恩"新加坡 AI 创新中心"（EDB 页面 2025-11-18）、EY-Parthenon OneEdge（库内 12-02）、施耐德×BCG（库内 11-19）、EY×NVIDIA（库内 12-01）、BCG"AI 烧脑"（3 月）都被当作本周新闻推出来——核验不能省。
- 2026-12-27 当日复核（用户意见落地，只改点名的问题）：①被重新索引的旧稿不补录（早于 11-01 的只进观察池）；②麦肯锡 FT Token Optimizer（媒体来源）保留；③边界条目可录入——KPMG 印度深度科技评论（12-23，58 分）、贝恩《2026 in Charts》（12-22，62 分）；④BCG 栏目页链接用 `bcg.com/search?q=` 站内搜索定位文章页、比对可见日期后回补 9/11（施耐德×BCG 无 BCG 页面，回补 ET Manufacturing 报道；2 条未找到原文）；⑤贝恩重复记录去重。教训见防错清单第 25 条。

### Step 1b 官方 RSS 直连 + 官网域内检索（2026-12-05 新增）
**官方 RSS 直连**：
- `curl https://www.mckinsey.com/rss`（约 50 条，覆盖近 3 周）与 `https://www.capgemini.com/feed/`（10 条）可直接取到**官方 pubDate**——McKinsey 文章页对 curl 与无头浏览器均超时，官方 RSS 是其唯一稳定通道（2026-12-05 一次发现前两期漏检的 4 篇 AI 研究）；
- 其余 15 家的官方 RSS 端点已探测为 404/403（清单见 sources.json `official_rss_feeds`），每季度复测一次。

**官网域内检索（site: 限定的 Google News RSS）**：
- 查询形如 `site:newsroom.accenture.com when:10d`、`site:kpmg.com AI when:10d`、`site:oliverwyman.com (AI OR agentic) -jobs when:14d`——绕开 newsroom 列表页的反爬与 JS 渲染，直接拿到官方发布的索引（2026-12-05：Accenture 新闻室、KPMG、EY、PwC、BCG、Bain、FTI、Oliver Wyman 的官方发布均由此定位）；
- 合作方官网同样处理：`site:anthropic.com (Accenture OR Deloitte OR KPMG …) when:30d`、`site:nvidianews.nvidia.com (…)`——Anthropic《Claude Frontier Academy》一次点名 5 家名单公司，即由此发现；
- **索引日期 ≠ 发布日期**：旧文被重新索引时同样会出现（McKinsey 2024 年的文章在 12-04 被重新索引）——site: 结果只用于发现，日期必须回到官方 RSS 或文章页元数据（JSON-LD `datePublished`）核对；
- 排除招聘噪音：加 `-"Job Details" -jobs`，或在结果里过滤 "Check out this job at"。

### Step 1c 候选文章页日期批跑（2026-12-05 新增）
- 把候选的 Google News 链接交给无头浏览器（Playwright，4 并发）逐条打开，落地页提取 `datePublished` / meta / 可见日期并截取正文——约 150 条候选一轮约 8–10 分钟；正文片段同时用于撰写双语摘要，省去逐条 WebFetch；
- 列表页不显示日期的官网（Oliver Wyman、Roland Berger）：逐篇取文章页内嵌的 `datePublished`（Roland Berger 写在页面内嵌数据里，可见文本为大写月份，正则需忽略大小写）；
- 页面出现多个互相矛盾的日期（Oliver Wyman CPG 文章：元数据 11-13、可见 9-28、URL 目录 oct）→ 不入榜，进观察池；
- 站点可达性：Bain（Cloudflare）对无头浏览器返回挑战页、WebFetch 可读；A&M（Akamai）对包括应用内浏览器在内的所有方式返回 Access Denied——进观察池并在周报中标注"未能直取"，不要写成"无事件"；
- A&M 的替代核实路径：官网全站 403（含 robots.txt、sitemap），Wayback 无存档；视频/播客类内容改查**官方 YouTube 频道**（watch 页内嵌 `uploadDate`，curl 即可取到）——2026-12-05 用此核实《The A&M Edge》首集为 12-01；只有文章页的条目仍进观察池；
- 零收录公司逐家补跑「公司名 RSS（when:Nd）+ site: 官网域」两路并**打印返回条数**：某一路报错（如 SSL EOF）必须重试，报错不等于无结果（2026-12-05 复核：罗兰贝格、L.E.K.、A&M 三家因此差点被判为"本期安静"）。
- **官网 insights 列表页可用路径（2026-12-20）**：L.E.K. `/insights`（翻页后约 26 条）、FTI `/insights`、BCG `/publications`、Roland Berger `/en/insights/publications.html`（日期写在正文里、月份大写，取可见日期）；页面取回后按"URL 不在库内"筛，再逐篇取 `datePublished` 或可见日期。Oliver Wyman 的 `/our-perspective.html`、`/insights.html` 为 404（文章在 `/en/insights/…` 下），Kearney `/insights` 与文章页对无头浏览器超时，Strategy&、Monitor Deloitte 列表页无可核实新稿——这三家只能靠 RSS 双路，下"本期无信号"结论时注明。
- **官网新闻室 / 列表页路径补充（2026-12-27）**：EY 四个新闻室 `ey.com/en_gl|en_us|en_in|en_uk/newsroom`（Playwright 可开，按 `newsroom/2026/12/` 链接筛）、KPMG 美国 `kpmg.com/us/en/media/news.html`、KPMG 英国 `kpmg.com/uk/en/media/press-releases.html`、PwC 全球新闻稿 `pwc.com/gx/en/news-room/press-releases.html`（curl 403、Playwright 可读）、凯捷新闻稿归档 `capgemini.com/news/press-releases/`（回溯到 10 月底，比 10 条的官方 feed 长得多）、埃森哲新闻室根路径 `newsroom.accenture.com/`（`/news/2026/` 为 404）、**Oliver Wyman `oliverwyman.com/en/insights/`（可用，取代上期 404 的两条路径）**；德勤三个 press room、BCG `/publications` 本周返回"库内无新增"，但不等于无发布（德勤的 insights 多为无日期页）。
- **官网全站拦截的公司**：McKinsey 只信官方 RSS——不在 RSS 里的博客/专栏稿（如 New at McKinsey、Tech Forward）进观察池，等下周 RSS 给出权威日期再入池；A&M 文章页对无头浏览器与抓取工具都返回 Access Denied，沿用"Google News 索引日 + partially_verified"入池；Kearney 文章页超时的进观察池。
- **介绍页 ≠ 新事件**：产品/联盟介绍页的 `datePublished` 可能是新日期（KPMG《Digital Gateway Powered by Claude》页 12-17），必须点进页内"Read more"回溯官方新闻稿的日期（实为 5-19）；地区通讯社的二次分发同理（EY《Trust in Agentic AI》安塔拉稿 12-17，官方稿 12-03）。
- **元数据日期与可见日期矛盾**：以页面显示的发布日期为准，并在摘要里注明（EY India《Rogue AI agents》：元数据 12-11、页面 18 Dec 2026）；两处都落在往期窗口且无法判断的，进观察池。CMS 的 `datePublished` / `article:published_time` 常常是建稿或修改时间：2026-12-27 实战里凯捷《What agentic AI could change…》元数据 12-21、可见 Dec 17；BCG X 博客 `published_time` 12-16、可见 Dec 21；EY 印度《AI in accounts receivable》元数据 12-23、可见 22 Dec——**两处都有时取可见日期**。
- **"今天宣布"型页面要找页面日期**：KPMG《Low Code Agentic Apps Partner of the Year》正文写"KPMG today announced"却没有任何日期，只有 Google News 索引日——不进池。

### Step 1e 贸易媒体 AI 专题页回溯（2026-12-05 复核新增）
- 入口用 Consultancy.org 的 **AI 专题页** `https://www.consultancy.org/news/expertise/ai-genai`——它聚合 uk / us / eu / me / asia 各区的 AI 标签稿（一页约 60 条，覆盖近 6–8 周）；不要只扫各区分站首页（只列最新 20–40 条，区域性稿件很快被挤出）；
- 无头浏览器打开后按 17 家名单公司名过滤，再逐条取文章页 `article:published_time`（Consultancy 系站点均稳定给出）；专题页里约七成是已入榜事件的二次报道，先查重；
- **命中后回溯官方原始发布**，日期以官方稿为准（安永×SAINS：Consultancy.asia 稿 12-04，EY 官方新闻稿实为 10-06 → 回填到 10-11 期）；按事件日期回填到对应期；
- **客户/政府侧首发要补查**：埃森哲新闻室无稿的"阿联酋政府 Agentic AI 合作"，首发于阿联酋通讯社 WAM（JS 渲染页，需浏览器打开取日期）——RSS 矩阵对政府/客户侧渠道覆盖弱，合作类事件发现线索后要查客户方官方渠道；
- 不入池：人才任命、非 AI 并购、只带"数字化"字样的行业指数（FII×FTI 预防卫生指数等）。

### Step 2 WebSearch 定向核实与补充
RSS 负责"发现"，WebSearch 负责：
- **查证传闻**（日期、数字、是否真实发生）——如 Accenture "10-28 财报"传闻靠财年日历排除；
- **补综合背景**（一份报告的版本沿革、同源判断）；
- **渠道外触达**（Reuters/FT 的深度报道、厂商生态公告）。
每期 4–6 条为宜，问法带具体日期范围（`October 27-31 2026`）提高命中率。

**并发限制（2026-12-05 教训）**：当前账号下 5 路子代理并行会触发"请求过多/模型繁忙"限流而全部中断，一次并发 2–4 条 WebSearch 也会有一半失败——需要并行的检索最多开 1 路子代理，WebSearch 一次一条，主体发现工作交给脚本化批跑（RSS、Playwright），模型调用只留给判断。

### Step 3 查重
- 用**标题 + summary + title_en 拼接后小写关键词匹配**查重（Python/Node 一次性脚本）；
- 关键词要含：报告名、人名、合作方名、数字特征；
- 三条特殊规则：
  1. **存根不豁免**：仅年份日期的旧条目命中后，要做"补全"而非"跳过"；
  2. **二次传播不入榜**：行业媒体对公司既有发布的转引直接跳过（EY-Parthenon 10-28 转引案例），回溯官方原始发布；
  3. **合作方渠道命中 ≠ 公司已覆盖**：TalentNeuron 公告在合作方渠道首发，新闻室扫不到；
  4. **合作方公告一次点名多家名单公司**（Anthropic Claude Frontier Academy：Accenture、Bain、Capgemini、Deloitte、McKinsey）→ 作为横向可比证据分别计入各公司（同一 URL，公司名写进标题），按事件日期回填到对应期（SCORING_MODEL 3.5 第 4 条）；
  5. **媒体二次报道识别**：同一事件在库（如 KPMG Clara intelligence 11-17）而媒体本周再报（"KPMG plans AI rollout across all US private-company audits in 2027"）→ 不重复入榜。
  6. **标题查重不可靠，补录前必须做 URL 断言**：库内标题可能与页面标题不同（2026-12-27：EY 2026 Work Reimagined 新闻稿在库内的标题是《EY study finds AI is everywhere…》，按"Work Reimagined"查标题为 0 命中，写入脚本的 URL 断言才拦下）；写入前对每条补录做 URL 精确比对 + 特征数字/人名检索（"21,500"、"Vultron"）。

### Step 4 核实与日期交叉验证
- **来源分级**（入榜要求）：官方 newsroom/press release = `official`；合作方官方公告 = `vendor_official`；媒体报道 = `media`（需 confidence 高且至少两家独立报道）；
- **日期验证**：发布日期必须落在声称的窗口内；与公司日历交叉验证（Accenture 财报传闻因"Q1 应 12 月发布"被正确拦截）；
- **同源判断**：一份调查的多个发布节点合并为一条事件（EY-Parthenon 10-01/10-07 案）；
- 无法核实日期 → `watch_only` 入候选池，**宁缺毋滥**。

### Step 5 打分（同类校准法）
打分前**先查库内同类事件的分数带**，再套锚点：

| 事件类型 | 锚点带 | 校准基准例 |
|---|---|---|
| 财报/指引上调（AI 驱动） | 82–84 | Capgemini 7 月 84、10 月 82 |
| 旗舰年度研究/指数 | 76–82 | McKinsey State of AI 86、BCG Applied AI Index 82、Maturity Matrix 80 |
| 数据型合作联盟 | 72–78 | EY×CrowdStrike 78、Kearney×Qloo 72、BCG×TalentNeuron 74 |
| 平台部署/规模化 | 76–78 | KPMG 30 国审计 AI 76、Deloitte 合规工具 78 |
| 人事（按职级） | 60–78 | 全球首任 C-AIO 78、区域 AI 平台负责人 66 |
| 常规专题研究 | 68–74 | 各家 insights 常规篇 |
| 品牌活动/论坛 | 60–62 | Deloitte AI Forum 62、EY AI Week 60 |
| 第三方榜单/评级 | **不计分** | IDC MarketScape 等 |

**防刷水双保险**（用户明确要求）：① 全局位置衰减 1/(1+0.45n)——第 10 条只剩 19% 贡献；② 维度内低强度事件（<50 分）只取前 3 条（待实现）。原则：**发得多只证明活跃，证明不了强**。

### Step 6 写入与构建（格式纪律）
- 轮次文件：`data/events/YYYY-MM-DD.json`，**必须是 `{"meta": {...}, "events": [...]}`**——裸数组会被 `build-data.js` **静默跳过**（2026-11-07 期曾因此漏掉 4 条，教训见 §6）；
- 字段完整性：`company_id/date/type/title/title_en/summary/summary_en/url/source_level/confidence/discovery_channel/verification_status/event_score/dimension_tags` 一个都不能少（builder 会对缺 company_id 报错，其他字段缺了不报错——自己核对）；
- `discovery_channel` 必须留痕（渠道产出率审计的依据）；
- 回填规则（2026-12-20 起）：**已对外发布的期次不重述**——上期截稿后才发布的稿件（含上一快照日当天、海外时区发布的）与历史漏检，一律按真实日期记入**下一期**轮次文件，并在 `method_note` 里分列"净新增"与"复核补录"；需要整体回填历史时另行复核并经确认；
- 补录范围（2026-12-27 起）：只补 **2026-11-01 及以后、有官方日期（官方 RSS pubDate / 页面可见日期 / 官方新闻稿日期）** 的漏检；更早的与只有媒体来源的进观察池。补录条目在轮次文件里打 `"backfilled_round": "<本期快照日>"`（`date <= 上期快照日` 的事件才打），写入脚本用 URL 断言防重复（见 Step 3 第 6 条）。
- 对比基线：若上期截稿后仍有"上一快照日当天"发布的稿件，`previous_updated_at` 取**上一快照日前一天**（2026-12-20 期取 12-13），让这些稿件进入"本周净新增"、且不被算进上期基线；否则取上一快照日；
- 构建顺序：`build-data.js` → `rank.js`（检查榜单）→ **先 commit 数据** → `build-rank-history.js`（读的是 git 已提交快照！）→ **`build-company-pages.js`**（重新生成 17 个公司追踪页 + 目录页 + `static/llms.txt`，否则 /companies/ 与 AI 爬虫读到的是旧快照）→ commit 历史与公司页。

### Step 7 页面验证清单（缺一不可）
1. 本地服务起在项目根（`python3 -m http.server 8901`），访问 `/static/index.html`；
2. **本期每一条新事件，逐条在页面上确认出现**（"Capgemini 上页面 false"的教训——分数变了但事件没进，说明构建层有静默丢弃）；
3. 前三名分数与 `rank.js` 输出逐位一致；
3b. **双语探针**：数据级验证要同时匹配 `title` 与 `title_en`（中文标题的事件用英文关键词探针会误报"缺失"，2026-11-15 期曾虚惊一场）；页面级验证用中文标题（zh 模式）；
3c. **本部 bug 的教训**：起草 30 条、实际只落盘 25 条——写完轮次文件后必须 `json.load` 回读逐条核对，不能只信构建总数；
4. 历史页期数 +1、最新期日期正确（页面把日期渲染成 `11/7` 格式，字符串检查要用页面格式）；
5. 维度页抽查一家公司的雷达变化是否符合预期；
6. 无 JS 错误；
7. **首页升降标记与 `rank.js` 一致**：首页的"较上期升降"是"剔除本周净新增后按相对行动力指数重排"得到的基线；若出现"麦肯锡 ↑2"这类与历史明显矛盾的标记，先查 `buildEventDrivenRankMap` 的排序口径（2026-12-20 修复过一次：基线用饱和曲线分取整，头部公司并列 99.9）；
8. **公司追踪页与 `llms.txt` 的快照日期 = 本期**（`/static/companies/index.html` 的"数据截至"、`static/llms.txt` 首段"截至 … 快照"）；
9. `previous_updated_at` 不是历史期日期时（如 12-13），海报/周报脚本不要用 `periods.indexOf(previous_updated_at)` 取上期名次，直接取上一个历史期。
10. **有补录时，升降标记要与"已发布的上一期榜单"核对**：`rank.js` 与首页 `buildEventDrivenRankMap` 的基线都剔除 `backfilled_round > previous_updated_at` 的事件（2026-12-27 修复前，安永补录 6 条后被算进上期基线，虚显 ↓2）；补录不打标记或标记写错，标记就会与历史页矛盾。

### Step 8 提交与推送
- 四个 commit：数据（round 文件 + intake + config + built JSON）→ 历史（rank-history.json）→ 公司追踪页与 llms.txt（build-company-pages.js 的产物）→ 文档（runbook、sources.json）；
- push 失败重试模式：`git -c http.version=HTTP/1.1 push origin main`，间隔 20–60 秒重试 2–3 次（HTTP2 framing / Empty reply 是已知的瞬时网络问题）；
- 推送成功 = Netlify 自动部署；表单类功能依赖部署时注册。

---

## 2. 渠道分级与调度（详见 data/sources.json）

| 层 | 渠道 | 频次 | 实战价值 |
|---|---|---|---|
| T1 官方一手 | newsroom（17 家）、insights 直取、IR 日历、案例页/careers 基线 | 每周 | 主干；insights 直取修复了全部白皮书漏检 |
| T1 补充 | **官方 RSS 直连**（McKinsey、Capgemini） | 每周 | pubDate 即官方发布日期；McKinsey 的唯一稳定通道（2026-12-05 一次找回 4 篇漏检） |
| T2 合作方生态 | OpenAI/Anthropic/Microsoft/Google/ServiceNow/CrowdStrike 等公告页 | 每周 | TalentNeuron 漏检的修复渠道 |
| T3 贸易媒体与聚合 | **Google News RSS**、**Consultancy.org AI 专题页**（聚合各区，勿只扫分站首页）、PR Newswire/Business Wire、Reuters/FT | 每周 | 人才任命与 M&A 首发地（OW Badman、PwC Priest 线索来源）；RSS 首轮即捕获 6 条；专题页回溯一次找回 2 条历史漏项（12-05 复核） |
| T3 补充 | **官网域内检索**（`site:` 限定 RSS，含 Anthropic/NVIDIA 等合作方官网） | 每周 | 绕开反爬与 JS 渲染的列表页；索引日期需二次核对（2026-12-05） |
| T4 结构化第三方 | 分析师机构、事件日历、政府合同记录 | 月度/事件驱动 | 校准用，不计分 |
| T5 中文本土 | 36氪/晚点/财新、本土公众号 | 样本扩展时激活 | 本土机构样本加入后为主渠道 |

**调度原则**：RSS 先跑（便宜、快、自带日期）→ WebSearch 查证 → 官方页直取核实 → 浏览器兜底（Akamai/Cloudflare 拦截时，BCG/Bain 新闻室实战验证过）。

---

## 3. 负向信号（2026-11-08 决策）

争议/诉讼/质量事故类负向信号**不入池、不计分、不披露**——榜单衡量正向行动力，负面评估留给市场。RSS 遇到此类内容直接忽略（FT 报道 Accenture 论文幻觉一案已按此关闭）。

---

## 4. 效率审计

- **边际产出**：连续 4 周零产出的渠道降级为月度（sources.json review_cadence）；
- **成本结构**：确定性计算零 token（build/rank/history 全脚本化）；token 花在检索、筛选、摘要、核实；
- **下一步自动化**（未做）：RSS 拉取已验证可脚本化（curl 循环 + 正则解析），可设为每周定时任务跑发现、人工只做核实与打分；careers 页岗位数基线比对同样可脚本化。

---

## 5. 漏检记录（miss log，持续追加）

| 日期 | 漏检事件 | 根因 | 修复渠道 |
|---|---|---|---|
| 09-30 | BCG Applied AI Index | 仅扫新闻室 | insights 直取 |
| 10-06 | Deloitte State of AI 美国区发布 | 存根被查重误判已覆盖 | insights 直取 + 存根补全规则 |
| 10-19 | BCG × TalentNeuron 合作 | 公告首发于合作方渠道 | 合作方渠道 + PR wires |
| 10-20 | BCG AI Maturity Matrix | 仅扫新闻室 | insights 直取 |
| 10-01/07 | EY-Parthenon CEO Outlook | 仅扫新闻室 | insights 直取 |
| 10-23/27 | L.E.K. 临床试验 AI、消费者 GEO 调查 | 仅扫新闻室 | RSS 矩阵 |
| 11-01/05 | Deloitte 合规工具、McKinsey 风险职能、BCG 保险蓝图等 6 条 | 仅扫新闻室 | Google News RSS |
| 11-21 | Kearney 能源转型 AI 数据中心研究、L.E.K. 音乐产业 AI 经济学、A&M AI 采纳差距观点（3 条差点判为沉默） | 低覆盖公司只跑了 RSS 矩阵，未按本手册对 Tier-B 公司做 insights 直取 | WebSearch 定向直查 + insights 页直取 |
| 11-12 → 11-27 | Oliver Wyman 11 月 AI insights 共 7 篇（CRO 调查、个人 AI agent 与银行、电信 AI 价值等） | insights 页 JS 渲染且列表不显示日期；RSS 矩阵对 oliverwyman.com 覆盖弱 | 浏览器直取 insights 页 + 逐篇取 JSON-LD datePublished（12-05 回填） |
| 11-16 → 11-24 | McKinsey 4 篇 AI 研究（AI readiness gap、Rewiring GCC、The unit of activation、AI in Asia 保险） | 只用 Google News RSS 矩阵，未接官方 RSS；文章页对浏览器超时 | 官方 RSS 直连 mckinsey.com/rss（12-05 回填） |
| 11-12 | KPMG 将 Anthropic Claude Mythos 用于四大客户安全场景 | 合作方渠道未扫，只有 Consulting.us 二次报道 | 合作方渠道 + 官网域内检索（12-05 回填） |
| 10-02 | Anthropic 启动 Claude Frontier Academy（首批 cohort 含 Accenture、Bain、Capgemini、Deloitte、McKinsey） | 合作方 newsroom 未纳入周扫 | C_partner_channels（anthropic.com/news，12-05 回填） |
| 11-18 → 11-23 | Capgemini×2、L.E.K.《AI Answer is the New Digital Shelf》、PwC India Future AI Experience Lab、KPMG UK 观点 | 官方 RSS / insights 页未逐周直取 | official_rss_feeds + insights 页直取（12-05 回填） |
| 11-27 | 阿联酋政府与埃森哲等 9 家公司建立 Agentic AI 战略伙伴关系 | 埃森哲新闻室无对应稿，首发于阿联酋通讯社（WAM）；RSS 矩阵不覆盖政府/客户侧渠道 | 贸易媒体 AI 专题页 + 客户方官方通讯社回溯（12-05 复核回填） |
| 10-06 | 安永马来西亚与砂拉越 SAINS 签署数字与 AI 转型备忘录 | 发布当周搜索服务故障；贸易媒体只扫分站首页，区域稿被挤出 | 贸易媒体 AI 专题页回溯（12-05 复核回填） |
| 09-23 | PwC 2026 年度公司董事调查 | 发布当周漏检；12-05 轮按 11-30 媒体转载误作当周事件 | 媒体稿入池前回溯官方稿日期（12-05 复核撤回并回填） |
| 11-30 → 12-03 | L.E.K. 定制 AI 工作流情感分析、A&M《The A&M Edge》首集、罗兰贝格智慧城市运营模式报告（3 条差点判为"本期零收录"） | 零收录公司只走了单一通道：RB 的 site: 查询遇 SSL 瞬时错误未重试；A&M 官网全站 403 即搁置 | 公司名 RSS + site: 双路并打印条数；A&M 视频类内容用官方 YouTube 频道 uploadDate 核实（12-05 复核补入） |
| 05-19 | KPMG 与 Anthropic 签署全球联盟并推出 Digital Gateway Powered by Claude（Claude 覆盖 27.6 万人） | 合作方渠道与 KPMG 新闻室当周均未扫到；之后只凭 site: 索引日期判断新旧 | 12-17 新介绍页触发回溯，读官方新闻稿日期后按真实日期补录（12-20 期；Bain、PwC 的同类联盟早已在库，KPMG 一直少这一条） |
| 11-12 | L.E.K.《Five Ways AI Is Already Speeding Up Post-Merger Integration》 | 11-15 期只跑了 RSS 矩阵 | L.E.K. insights 页直取（12-20 补录） |
| 12-08 / 12-11 | 凯捷《Operational excellence in the era of AI》、KPMG 法国 Groupe Hueber 客户案例 | 前者 RSS 日期与文内日期不一致被当作旧稿跳过；后者标题不含 AI 关键词被过滤 | 官方 RSS 全量条目与库内 URL 比对；site: 结果逐条取 datePublished（12-20 补录） |
| 11-28 → 12-14 | 公司追踪页（/companies/）与 static/llms.txt 三期未重新生成，停留在 11-28 快照 | 周更流程缺 `build-company-pages.js` 一步；生成器模板缺 site-nav.js，重新生成会丢双语 logo，于是被跳过 | 生成器模板补回 site-nav.js；Step 6 加入重新生成并提交（12-20 修复） |
| 12-08 → 12-11 | 麦肯锡 5 篇 AI 稿（《The future of marketing》《The next phase of AI infrastructure》、OpenAI 首席经济学家访谈、Trimble CEO 访谈、《The more AI can do, the more purpose matters》） | 12-14 期只从官方 RSS 里挑了一部分，没有把 50 条 feed 与库内 URL 逐条比对 | 官方 feed 全量条目与库内 URL 比对；摘要取自 feed 的 description（12-27 补录） |
| 11-05 / 11-09 / 12-01 | 凯捷：欧委会 AI 办公室联合体（11-05）、Telia Sweden 转型（11-09）、银行 AI 成熟度基准（12-01） | 官方 feed 只有 10 条，没查新闻稿归档页；国别站（nl-nl）的英文稿未被 RSS 矩阵覆盖 | `capgemini.com/news/press-releases/` 归档页直取 + 文章页 datePublished（12-27 补录） |
| 11-11 → 12-09 | 安永 6 条：《How can insurers scale AI when regulations diverge》（11-11）、零售智能体电商（12-01）、数据与模型护城河（12-04）、美国 AI Pulse 第六期（12-08）、电信业 2027 十大风险（12-09）、印度 Techathon 7.0（12-09） | 只靠 site: RSS（国别站重新索引的日期不可用），没有直取 EY 全球/美国/印度新闻室 | Playwright 打开四个新闻室 + 文章页可见日期（12-27 补录） |
| 11-19 → 12-18 | 毕马威美国 3 条：91% 专有数据调查（11-19）、《Realizing AI Value: Governance and Assurance》（12-14）、董事会网络风险文章（12-18） | KPMG 美国新闻列表页未直取；12-14 的调查在 12-20 期截稿后才发现 | `kpmg.com/us/en/media/news.html` 列表页直取（12-27 补录） |
| 11-06 / 12-14 | PwC 两篇：《2026 全球工程与建筑业展望》（11-06）、《Building the Middle East's AI infrastructure advantage》（页面标注 14/12/26，上期进了观察池） | PwC 全球新闻稿页对 curl 返回 403，未用浏览器；中东报告页面没有 datePublished，只有页面上的 Publication 日期 | 新闻稿页改用 Playwright；页面可见的 Publication 日期同样算官方日期（12-27 补录） |
| 12-14 → 12-17 | FTI《The Critical Path to Capacity》（12-16，与 Jones Day 合著）、奥纬《Turning AI experiments…》（播客，不计）与《The next automotive tech opportunity》（12-17） | 奥纬官网列表路径上期才找到（`/en/insights/`）；FTI insights 页当周只看了 AI 关键词标题 | 奥纬新路径 + FTI insights 页每周直取（12-27 补录） |
| 10 月 → 11 月（存量） | 库内约 70 条 10–11 月事件的 URL 只是栏目页（如 `bcg.com/publications`、`bain.com/insights`）；贝恩"东南亚 CEO 指南 + 新加坡 AI 创新中心"重复记录两次（11-04、11-16）；凯捷多模型调查库内记为 11-18、官方新闻稿为 11-12 | 早期轮次写轮次文件时把来源链接写成了栏目页；查重当时只按标题 | 待办：按标题回补正式文章 URL 并去重（需确认后执行，涉及已发布期次） |

每条新漏检：先补数（按窗口归属回填），再追根因（渠道缺口 or 流程缺口），最后更新本文件与 sources.json。

---

## 6. 防错清单（每一条都真实发生过）

1. **裸数组格式**：events 轮次文件写 `{events:[...]}`，写完必跑 build 核对总数（11-07 期曾静默丢 4 条）；
2. **历史重建顺序**：build-rank-history 读 git 已提交快照——先 commit 数据再重建历史；
3. **页面逐条验证**：分数对 ≠ 事件在（构建层可能静默丢弃）；
4. **存根豁免**：仅年份日期的条目命中查重 → 走补全不走跳过；
5. **日历交叉验证**：财报类传闻先对公司财年日历（Accenture Q1 是 12 月报，不是 10 月）；
6. **公司名歧义**：RSS 查询公司名加引号（L.E.K. 会命中动物条目；Strategy& 要转义）；
7. **多账号/多站点**：本地预览（127.0.0.1）与线上（Netlify）行为不同，表单类验证必须在线上做；
8. **限流按账号**：未来登录体系按账号/浏览器限流，不按 IP（Cloudflare 后面 IP 不准）；
9. **索引日期 ≠ 发布日期**：site: 检索和 RSS 的 pubDate 只是线索，入榜日期必须来自官方 RSS 或文章页元数据（McKinsey 2024 年旧文被重新索引，差点当成新事件）；
10. **一份公告的多个发布节点合并为一条**（McKinsey《The AI value gap》12-02 与配套文章 12-04；KPMG CEO 展望的 TMT 版 11-30 与银行版 12-02；Deloitte TMT Predictions 2027 的新闻稿与各章节）；
11. **非名单主体误命中**：公司名出现在文章里不等于事件主体——Roland Berger"Gulf banking"文章实为 Camunda 作者、Monitor"Boards"文章实为 Verdant Data、FTI"GCC"稿件实为 Submer 新闻稿；写入前核对作者/发布方；
12. **"无事件"必须有实证**：下"本期安静"结论前，至少完成官网域内检索 + insights 页直取（Roland Berger 59 篇、L.E.K. 16 篇逐篇取日期）；官网被拦截（A&M）时写"未能直取"，不写"无事件"；
13. **媒体转载 ≠ 新事件**：媒体报道的"调查/报告"先回溯官方原始发布日期——PwC 董事调查的 11-30 媒体稿，官方新闻稿实为 09-23；BCG"AI 认知超载"研究的 12 月报道实为 3 月旧文。官方稿日期在窗口外的一律不进当期（按原日期回填或排除）；
14. **回填后重建立整段历史**：向历史期回填事件后，把该期之后的**所有**快照逐期重建（amend 循环到最新一期），否则 rank-history 会出现"某期有、其后几期无"的断层（12-05 复核修复了 10-11 → 11-07 五期）；
15. **"本期零收录"要有双路证据**：对每家零收录公司至少跑完「公司名 RSS」+「site: 官网域」两路并打印条数；查询报错必须重试，不能当作无结果（12-05 复核：罗兰贝格、L.E.K.、A&M 三家各有 1 条在窗口内）。
16. **已发布期次不重述**：上期截稿后才发布的稿件和历史漏检按真实日期记入下一期，不去改已对外发布的榜单；`previous_updated_at` 在"上期截稿后仍有上一快照日当天稿件"时取上一快照日前一天（12-20 期取 12-13，否则 12-14 当天的 15 条会被算进上期基线，安永会虚显 ↓2）；
17. **介绍页/产品页/二次分发不是新事件**：datePublished 是新日期也要回溯官方新闻稿（KPMG Digital Gateway 介绍页 12-17 → 新闻稿 5-19）；
18. **无日期页面不入池**：案例页、服务页、国别子站转载页没有任何日期的，进观察池（12-20 期约 25 条德勤页面），不要拿首次索引日当发布日期；
19. **公司追踪页与 llms.txt 每周重新生成**：它们是静态 HTML，不随数据自动更新（11-28 → 12-14 三期停在旧快照）；
20. **首页升降标记要单独核对**：与 `rank.js` 或历史页矛盾时先查前端基线排序口径，不要当作数据问题去改数据。
21. **年末/节假日的"重新索引潮"**：12 月第三、四周被重新索引的旧稿比例极高，RSS 日期一律只当线索；贝恩"新加坡 AI 创新中心"的 EDB 页面是 2025-11-18 的，险些当成新事件。
22. **可见日期优先于元数据日期**：两处都有时取页面显示的发布日期（CMS 的 datePublished 常是建稿或修改时间）；"today announced"而没有日期的页面不入池。
23. **补录条目必须打 `backfilled_round`**：否则基线把它们算进上期，补录多的公司虚显下降（安永 ↓2 的假象）；`rank.js` 与首页同口径。
24. **补录范围有下限**：只补 2026-11-01 及以后、有官方日期的漏检；更早的（如 PwC 美国 8 月的 HR 文章、7 月的审计文）进观察池，不在年末一次性追平。
25. **栏目页链接的条目，日期也要重核**：URL 只写到栏目页的早期条目（`bcg.com/publications`、贝恩新闻室栏目页等），日期多半是当轮的索引日而非官方日期——贝恩"东南亚 CEO 指南 + 新加坡 AI 创新中心"按索引日记了两条（11-04、11-16），官方新闻稿实为 2025-11-18。回补时用站内搜索（`bcg.com/search?q=`）定位文章页，再比对可见日期；同一事件的查重不能只看标题是否一致。

---

## 7. 覆盖缺口与下一步（截至 v1.0）

- 17 家中事件数 <10 的：Strategy&、A&M、Roland Berger、Monitor Deloitte——12-05 期已逐家实证：Roland Berger AI 专题页近 30 天无新 AI 出版物，Strategy& 官网无新 AI 文章，A&M 官网被 Akamai 拦截（需换网络环境人工核对），Monitor Deloitte 以 TMT Predictions 等年度旗舰为主；
- 子品牌归属：Deloitte TMT Predictions 计入 Monitor Deloitte；PwC UK 收购 Datasparq 计入 Strategy&——母公司渠道的子品牌内容要按品牌归属入库；
- 存根事件补日期：Quotient 上线日、AI @ Scale 发布日等（顺手工作，周更时遇到就查）；
- careers 页岗位数基线：已设计未执行（月度任务）；
- 本土机构样本：Tier 5 渠道待激活（与覆盖扩展至 50 家的计划绑定）。
