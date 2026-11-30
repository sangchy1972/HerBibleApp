# 竞品深度拆解（REA 证据档案）& HerBibleApp 迭代 PRD

> **拆解对象**：`com.bible.holy.bible.for.women`（*Bible For Women - Holy Bible KJV*，开发者 `Bíblia Offline`，实测样本 `v0.9.3` / `versionCode=152`）  
> **方法论**：`morluto/rea` 分层取证框架（严分 **Observed 观测事实 / Inferred 推断 / Unknowns 静态边界**；仅做产品与技术架构分析，不涉及版权文案/素材搬运、密钥提取或防护绕过）  
> **对标基线**：HerBibleApp `v1.7.6` 线上态 + [roadmap-v1.8-p1-spec.md](./roadmap-v1.8-p1-spec.md) 已锁定的 `v1.8.0`（双译本/红字/阅读地图/BSB 音频/经文背诵）与 `v1.8.5–v1.9.0`（AI 圣经伴读与四幕式 Lottie 祷告）  
> **适用平台**：iOS & Android 双端同步发布（遵循 `CLAUDE.md` 与 `docs/dev-guide.md` 既有工程规范）  
> **文档日期**：2026-11-30

---

## 第一部分：竞品 REA 分层证据拆解档案

### 1.1 Layer 1 · 产物身份与包体结构（Observed）

| 维度 | 实测观测证据 |
| --- | --- |
| 包名与版本 | `com.bible.holy.bible.for.women`，`versionName="0.9.3"`，`versionCode=152`，`minSdk=24`，`targetSdk=36`，`compileSdk=36`，AGP `8.10.1` |
| 签名与来源 | Play App Signing（v2 + v3 + SourceStamp 校验通过，Signer `Google Inc.`），采用 Android App Bundle（Split APK）分发 |
| 桌面名称细节 | `application-label` 为带前导不间断空格的 `'  Bible'`（意图抢占桌面/应用抽屉排序，**不建议模仿**） |
| Split 组成（共 24 个包） | `base`（131 MB）+ ABI（`arm64_v8a` 4.5 MB、`armeabi_v7a` 3.7 MB）+ 密度（`mdpi`–`xxxhdpi`、`tvdpi`）+ 语种包（**`config.es.apk` 3.4 MB、`config.pt.apk` 3.3 MB**，其余 en/zh/de/fr/ar/hi/it/ja 等为 64–176 KB） |
| Base 包体积构成（未压缩） | 7 个 DEX 合计 **65.08 MB**；`res/drawable-xxhdpi-v4` **31.02 MB**；`res/raw` **19.76 MB**（含 `bible_db` 10.36 MB、`bible_gw_db` 5.25 MB、`theme_prayer_content.json` 2.30 MB）；`assets/anim` **18.18 MB**（其中 `fruit2/` 9 个 Lottie 就占 12.48 MB）；`assets/quiz3` **10.80 MB**；`assets/audience_network` **5.05 MB**；`assets/pray` **4.57 MB** |
| 语种分层策略 | 深度内容资产（肯定语、情绪灵修、14 天计划、助眠、填字、问答、女性圣经人物、周报、经文壁纸）全部聚焦 **EN / ES / PT 三大主力市场**，并把 `res/raw-es/bible_db`（4.81 MB）与 `res/raw-pt/bible_db`（4.84 MB）利用 Play 语言分包自动按用户系统语言下发 |

### 1.2 Layer 2 · 技术栈、SDK 与商业化工程（Observed）

| 技术域 | 实测组件与包指纹 | 关键观察 |
| --- | --- | --- |
| 应用框架 | 原生 Android（Java/Kotlin + ViewBinding/DataBinding + 少量 Jetpack Compose + Room `2.7.1` + DataStore + WorkManager `2.9.1` + Media3 + Glide WebP + Lottie） | 181 个自有 Activity；历史包袱极重（`quiz`/`quiz2`/`quiz3` 三代并存），呈现典型出海工具矩阵演进特征 |
| 核心基础设施 | `MMKV`（`libmmkv.so`）、`Blankj UtilCode`、`AndroidAutoSize`、`ImmersionBar`、`EventBus`、`Dagger`、`Pairip`（Google Play 完整性保护 `libpairipcore.so`） | 成熟安卓出海团队标配；`largeHeap=true` |
| 可观测性与行为分析 | **Microsoft Clarity**（`com.microsoft.clarity`，7,807 方法）、ByteDance **APMInsight**（`libapminsight*.so`）、Firebase Analytics / Perf / Messaging、**Adjust**（`com.adjust`） | 引入 Clarity 做移动端会话回放/点击热图，排查 UX 卡点能力极强 |
| 订阅与商业化 | Google Play Billing + **Qonversion**（`com.qonversion`）；独立 V5 付费墙链路（`RemoveAdPreActivity` → `RemoveAdLoadingActivity` → `RemoveAdTrialActivity`）+ `PresentNoAdActivity` | 把订阅做成多步仪式感漏斗（含白鸽加载 Lottie 与试用转化页），并疑似存在“赠送/体验免广告”钩子 |
| 广告聚合与竞价 | 自研 `admanager.dynamicfloor`（动态底价）+ 本地分层模板（`bfwa_ad_tier_v2_dynamic`、`ba_inapp_bidup_v1`、`ba_preload_v2`，明确区分 `us` vs `non_us`、`open` vs `inapp`、`load_sort`/`show_sort`/`ecpm`/`delay`）+ **10+ 广告网络/聚合 SDK**（AdMob、Meta Audience Network、Pangle/ByteDance、TradPlus、CloudX、Particles/Prebid、Moloco、InMobi、Unity Ads、IronSource） | 广告变现极其精细，但 10+ 广告 SDK 直接导致 7 个 DEX 臃肿与潜在稳定性负担 |
| 媒体与端外组件 | `BibleMediaSessionService`（Media3 媒体前台服务）、`SleepAudioService`（助眠前台服务）、4×2 桌面小组件（`BibleAppWidgetProvider`）、`SET_WALLPAPER` 经文壁纸、10+ 内置定制通知提示音（`amen`/`hallelujah`/`harp` 等） | 音频按场景拆分为圣经朗读与助眠两大服务；通知声音极具宗教仪式感 |
| 高危/激进保活权限 | `SYSTEM_ALERT_WINDOW`、`USE_FULL_SCREEN_INTENT`、`REQUEST_IGNORE_BATTERY_OPTIMIZATIONS`、`RECEIVE_BOOT_COMPLETED`、`SCHEDULE_EXACT_ALARM`、`AuthenticatorService` + `SyncService` + `StubProvider`（账号同步保活）+ 多个 `OverlayGuide*Activity` | **典型安卓激进端外拉活体系，Google Play 政策与 iOS 生态均不可盲抄** |

### 1.3 Layer 3 · 全产品功能拓扑（Observed：181 Activities × Assets Schema）

按用户日常动线归类为 **7 大功能板块**：

1. **今日核心闭环（`ui.home.v7`）**
   - `ProgressTodayV2Activity`：今日灵修完成度进度条。
   - **每日经文 + 福音与诗篇**（`DailyVerseAndGospelActivity`、`GospelAndPsalmsDetailActivity`）：内置 `gospel_audio` 覆盖 **EN/ES/PT × 早/晚 × 男/女声线**。
   - **每日经文微互动（`assets/verse_question/en.json`，846 题）**：每条每日经文绑定 1 道极轻 3 选 1 钩子题（`hook_text → verse_reference → question_stem → A/B/C`），读完经文顺手交互。
   - **HDYF 情绪灵修（`assets/hdyf/dxd_data_en.json`，250 条）**：`emo → title → intro → verse → interpret → close` + 50 配图。
   - **圣灵九果收集（`HolySpiritFruitOverviewActivity` + `assets/anim/pray/fruit2/`）**：仁爱、喜乐、和平、忍耐、恩慈、良善、信实、温柔、节制 9 个独立 Lottie + `anim_fruit_combine.json` 合成动效。
2. **情绪安抚与碎片消费流（女性高频抓手）**
   - **每日圣经肯定语竖滑流（`AffirmationFeedActivity` + `aff_en.json`）**：177 条带语音朗读的肯定语 + 开场/结尾引导音频及字幕 + 6 首 BGM + 早/晚背景图（类 *I Am* App 竖滑模式）。
   - **经文罐 / 专属经文（`AiVerseJarMainActivity`、`VerseOfYouActivity`、`AiVerseHistoryActivity`）**：把“按情绪抽经文”做成盲盒抽签仪式，留存历史记录。
   - **AI 代写祷告 & 章节 AI 灵修（`WritePrayerActivity` + `assets/anim/aigc/` + `read_ai_devotion.json`）**。
   - **个人祷告清单（`MyPrayersAddStep1/2` + 朗读模式）、灵修日记（`Journal*`）、30 主题 × 1,800 条本地主题祷告库（`theme_prayer_*.json`）**。
3. **晚间与助眠场景（高付费潜力）**
   - **睡前二元情绪分支（`sleep_default_en.json`，14 天）**：`evening_reflection` 问一句极简 Yes/No → 走 `yes_verse` 或 `no_verse` → 接助眠冥想音频+字幕（`audio_url` / `subtitle_url`）。
   - **助眠音频中心（`night_fall_default_en.json` + `NightfallMeditationActivity` + `SleepAudioService`）**：5 个频道——`sleep_story`（睡前故事）、`environment_audio`（环境白噪音如壁炉声）、`pure_music`、`asmr`、`contemplation`（默想），外加 `SabbathMeditationPlayingActivity`（安息日冥想）。
4. **女性垂直内容与多周期计划**
   - **Women in the Bible 人物专栏（`WIBListActivity` / `WIBArticleActivity` + `assets/wib/`）**：24 位圣经女性人物 × 100 篇文章，每位人物有专属头像 + 亮/暗双色徽章。
   - **多粒度读经计划**：`Plan14`（14 天：每日见证+经文+灵修+定制推送）、`ReadingPlan`（周/日级带互动单选提问 `interaction_question` + `interaction_options`）、年度读经计划（`ui.plan.year.*`）+ 独立计划闹钟。
5. **游戏化与长周期留存**
   - **Holy 75（75 天灵修挑战）**：含日历（`Holy75CalendarActivity`）、**断签重连页（`Holy75ReconnectingActivity`）**、结业页（`Holy75FinishActivity`）。
   - **Quiz 3 代 + 拼图 + 填字游戏**：105 关（`quiz_level.json`）、每日 3 关、拼图解锁（`QuizPuzzleMainActivity`）、推送直接带题（`quiz_push.json`，30 题）、10 关填字游戏（`CrossWord*` + 独立音效）。
   - **成就、积分与自定义图标**：`CheckinPoint*`、`AchievementListActivity`、**`AppIconListActivity`（成就解锁替代 App 图标）**、`WeeklyRecapActivity` / `WeeklyReportActivity`（周报复盘）。
6. **圣经阅读器与适老化（45+ 核心女性刚需）**
   - 本地 SQLite 离线经文（`bible_db` 含 `BOOK_CHAPTER` 66 卷，`bible_gw_db` 含 `CHAPTER_CONTENT` 33,292 行）、高亮/书签/笔记/阅读进度打卡、多译本下载。
   - **Giant Mode（超大字模式）**：专门用 `anim_giant_mode_light/dark.webp`（合计 ~8 MB）做引导演示，直击中老年女性视力痛点。
   - **经文壁纸（`VerseWallpaperActivity` + 275 条百字短经文 `bible-verses-en-under-100.json`）**。
7. **通知与轻社区**
   - 早 / 中 / 晚三时段文案（`devotional-reminder-copy-en-es-pt.json`）+ 定制铃声设置（`NotificationSoundSettingActivity`）+ 断签召回文案（`recall.json`）+ 轻社区分享（`CommunityActivity`）。

### 1.4 静态分析边界与未知项（REA Unknowns / Limitations）

- 本次分析为**纯静态取证**，未实机运行、未抓包，因此以下维度保持「未知」，不作臆断：
  1. 服务端下发的真实广告频控、各广告位实测 eCPM 占比及动态底价线上生效参数；
  2. `RemoveAdTrialActivity` 与 `PresentNoAdActivity` 的当前线上定价、试用天数、触发转化率及是否做地区分层；
  3. `WritePrayerActivity` 与 `AiVerseJar` 背后调用的大模型供应商、单次延迟与免费额度策略；
  4. `OverlayWindowActivity` / `PopupRecallPermissionActivity` 在不同 Android 版本与地区的真实开启率及 Play 审核豁免/灰度状态；
  5. 核心留存（D1/D7/D30）中各模块的实际贡献权重（需结合实机体验或 Sensor Tower/Data.ai 行业数据交叉验证）。

---

## 第二部分：产品思维与技术思维对标（学什么 / 不学什么）

### 2.1 竞品 vs HerBibleApp 现状矩阵

| 维度 | `com.bible.holy.bible.for.women` | HerBibleApp（v1.7.6 线上 + v1.8/v1.9 已锁定） | 差距定性 |
| --- | --- | --- | --- |
| **内容深度与专业护城河** | 无原文字典、无 KJV 易混词、无经文背诵、无双译本对照 | **已有** KJV 原文字典（Lexicon）、False Friends、Her Story、Puzzle 名画、v1.8 双译本+红字+阅读地图+经文背诵 | **HerBibleApp 明显领先**（差异化壁垒，继续保持） |
| **零门槛碎片情绪消费** | 177 条带音频竖滑肯定语流（Affirmation Feed）+ 经文抽签罐（Verse Jar） | 仅有步骤式 PrayerFlow + 表单式 MoodCheckIn | **竞品领先（P0 补齐）** |
| **晚间助眠 & 付费价值** | 睡前 Yes/No 情绪分支 + 5 类助眠音频（故事/白噪音/纯音乐/ASMR/默想）+ 安息日冥想 | 已有 `bedtimePsalm.ts`（21:00 卡片 + 15 分钟诗篇定时），缺少助眠内容矩阵与情绪分支 | **竞品领先（P0 升级，强付费抓手）** |
| **45+ 适老化 & 仪式感细节** | 全局 Giant Mode + 10+ 宗教定制通知铃声 + 经文壁纸 + 自定义 App 图标 | 仅阅读器内可调字号；系统默认通知音；无壁纸模板与自定义图标 | **竞品领先（P0 低成本快赢）** |
| **AI 互动体验** | AI 代写祷告 + AI 经文罐 + 章节 AI 灵修 | v1.9 已规划 AI 伴读与四幕 Lottie 祷告（Cloudflare Worker + Gemini Flash） | **打平可反超**（用现有「向神祷告」与 Mood 做 AI 高频入口，不另抄经文罐） |
| **留存游戏化** | 圣灵九果收集 + Holy 75（含断签重连页）+ Quiz 3 代/填字 + 经文微题 + 周报 | 已有 Streak、Achievement、Puzzle 名画、Quiz、WeeklyRecap、missedPrayer | **局部补强**（补“温柔断签重连”与成就解锁激励） |
| **商业化漏斗** | V5 仪式感 Paywall（试用时间轴）+ 限时免广告体验 + Qonversion + 动态底价多路竞价 | Android 新广告引擎 + US 26 层阶梯；iOS 仍在旧路由；Paywall 尚在从“去广告”向“Premium”升级 | **工程与转化有明确提效空间** |
| **工程质量与合规** | 131 MB 臃肿包、3 代代码并存、10+ 广告 SDK、灰产悬浮窗/账号保活 | 轻包体 + R2 按需 CDN + 严格 TS/测试门禁 + 双端合规体系 | **HerBibleApp 显著更健康** |

### 2.2 产品思维：最值得借鉴的 5 个核心洞察

1. **从“任务打卡”转向“零负担情感安抚 + 深仪式感”**：女性用户打开圣经 App 往往不是为了“完成学习作业”，而是缓解焦虑、寻找慰藉。一方面用**竖滑肯定语流（Affirmations）**把碎片消费门槛降到单指一滑；另一方面把我们独有的**「向神祷告（My Prayers）」**补齐流程仪式感与里程碑见证卡（不再另起 Verse Jar）。
2. **用“晚间助眠”给 Premium 造一个真正愿意按年续费的理由**：单纯“去广告”很难撑起高年费续订率；而欧美基督徒女性在睡前听圣经故事、白噪音和冥想是极强的刚需（Calm/Hallow/Abide 核心变现场景）。在现有 `bedtimePsalm.ts` 基础上升级 **Night Sanctuary**，与 v1.8 双译本、v1.9 AI 祷告共同构成 **“去广告 + AI 伴读 + 助眠圣所 + 双译本”** 四合一 Premium 价值主张。
3. **直击 45+ 核心女性的体感细节（小投入、高口碑）**：**全局大字模式（Comfort/Giant Mode）** + **定制宗教提示音（竖琴/轻钟/柔和钢琴）** + **锁屏经文壁纸**，研发周期短，但能直接抬高 App Store / Play 评论区好评率、通知点击率与中老年留存。
4. **“断签不惩罚，温柔重连”（Grace Reconnect）**：女性用户对“连胜清零”容易产生挫败和放弃心理。竞品专设 `Holy75ReconnectingActivity` 做断签心理安抚与一键重连——结合 HerBibleApp 现有的 `missedPrayer.ts`，把断签做成温暖的“恩典重连”而不是冷冰冰的 `Streak: 0`。
5. **Paywall 降焦虑设计**：通过 **Trial Timeline（今天免费 → 续费前提醒 → 正式扣费）** 消除对自动扣费的恐惧，并用 **“打卡/激励解锁 24 小时免广告体验”** 让高潜免费用户先尝到 Premium 甜头再转化。

### 2.3 技术思维：最值得借鉴的 5 个工程实践

1. **引入 Microsoft Clarity 做零成本移动端 UX 诊断**：替代盲猜和堆埋点，直接通过会话回放与热图定位 Onboarding、PrayerFlow、Paywall、底部安全区和 Modal 交互卡点（严格对祷告/日记输入框做 masking 脱敏）。
2. **用 Cloudflare Worker `/geo`（`CF-IPCountry`）替换纯客户端 Locale 地区代理**：解决 [ad-routing.md](./ad-routing.md) 中已暴露的“在美华人/西语用户被误判为非美流量、流失美国阶梯 eCPM”的真实收益损耗。
3. **收口双端广告引擎 + 首开插屏纳入地区阶梯**：把 Android 跑顺的 `adEngine.ts` + `adLadders.ts` 能力同步至 iOS；参考竞品 `local_ad_config` + 远端 JSON 配置，复用现有 `remoteFlags.ts` 的 R2 配置体系实现广告分层热切（无需发版即可调参）。
4. **内容包版本化 + MD5 校验统一管线**：借鉴竞品 `content_package_id + content_revision + audio_md5` 思路，把新增的肯定语音频、助眠音频与 Her Story/Quiz 统一走 R2 + `verifiedDownload.ts`，**死守 HerBibleApp 的轻包体优势（绝不把 100 MB 静态媒体塞进安装包）**。
5. **统一后台音频服务与定时休眠仲裁**：为有声圣经、肯定语朗读、助眠音频建立统一播放会话（支持锁屏/控制中心控制、定时渐弱关闭，并统一挂接 `useAdAudioPause`）。

### 2.4 绝对不抄的 4 条红线（防反模式清单）

| 竞品做法 | 拒绝原因 | HerBibleApp 替代方案 |
| --- | --- | --- |
| `SYSTEM_ALERT_WINDOW` / `OverlayWindowActivity` 桌面强弹窗 | Play 政策与用户差评高危区，且 iOS 完全不可行 | 双端合规桌面 Widget（已具备 Android + iOS WidgetKit）+ 精准通知 |
| `USE_FULL_SCREEN_INTENT` + `AuthenticatorService`/`SyncService` 账号保活 | Android 14+ 与 Google Play 严审，极易触发应用下架或 AdMob 联动风险 | 定制宗教铃声 + 分时段高质量文案 + 锁屏经文壁纸 |
| 131 MB 重包 + 12.5 MB 未压缩 Lottie + 3 代废弃代码并存 | 下载转化率掉队、冷启动慢、维护成本失控 | R2 按需 CDN + 轻量矢量/精简 Lottie（单个 ≤150 KB） |
| 堆砌 10+ 广告聚合/竞价 SDK（7 个 DEX） | 包体暴涨、ANR/崩溃率飙升、调试黑盒 | 聚焦 AdMob Mediation 下 3–4 个高 eCPM 竞价源 + 精准 Geo 动态阶梯 |

> **更新日志（2026-11-30 老板拍板修订）**：
> 1. **移除 Verse Jar**（不学习经文罐），全力深化 HerBibleApp 独有的 **「向神祷告（My Prayers / Bring It to God）」流程仪式感与 Milestone 庆祝卡片**；
> 2. **新增 Phase 0 缺陷修复单**：已完成 **Widget & Achievement 显示不全**的实测根因排查（排除 Worker/R2 故障，锁定 5 处客户端问题）；
> 3. **补全原创/CC0/免版税音频素材采购规范**（通知提示音 + 助眠白噪音，绝不搬运竞品 APK 素材）；
> 4. **补全 Her Bible Premium 完整权益与转化架构规格**。

---

## 第三部分：HerBibleApp 迭代 PRD（Phase 0 修复 + v1.9.x – v2.1.0）

### 3.0 路线图衔接总览（已按老板决策更新）

不打断 [roadmap-v1.8-p1-spec.md](./roadmap-v1.8-p1-spec.md) 已拍板的 `v1.8.0` 与 `v1.8.5–v1.9.0`，调整后的执行波次如下：

| 波次 | 建议版本 | 核心交付项 | 主攻北极星指标 | 预计工期 |
| --- | --- | --- | --- | --- |
| **Phase 0（先修线上体验问题）** | `v1.8.x` 补丁 | **PRD-0** 彻底修复 Widget & Achievement 显示不全的 5 处客户端问题 | 成就墙加载完整率、iOS/Android Widget 触达率 | 0.5–1 天 |
| **Wave 1（快赢 + 祷告仪式 + 基建）** | `v1.9.5` | **PRD-1** 全局舒适大字模式 + 定制宗教通知铃声（免版税新素材）；**PRD-4** **「向神祷告」全流程仪式感 & Milestone 卡片** + 锁屏经文壁纸；**PRD-6a** Clarity 接入 + Cloudflare `/geo` | 45+ 留存、祷告板块完成与分享率、通知 CTR、美国广告 eCPM | 2 周 |
| **Wave 2（留存 + Premium 订阅主引擎）** | `v2.0.0` | **PRD-2** 圣经肯定语竖滑流（Affirmations Feed）；**PRD-3** 晚间助眠圣所（Night Sanctuary，免版税助眠白噪音新素材，升级 `bedtimePsalm.ts`）；**PRD-5** **Her Bible Premium 完整闭环**（统一权益门控 + Paywall 透明试用时间轴 + 24h 体验特权） | D7/D30 留存、晚间时长、Premium 订阅转化率 | 3 周 |
| **Wave 3（长周期留存 + 双端广告对齐）** | `v2.1.0` | **PRD-5b** 温柔断签重连（Grace Reconnect）+ 圣灵九果主题勋章 + 自定义替代 App 图标；**PRD-6b** iOS 广告引擎对齐与远端热切配置 | D30 留存、自然口碑、iOS ARPU | 2 周 |

---

### PRD-0：Widget & Achievement 显示不全根因排查与修复方案（Phase 0）

**优先级**：`P0（立即修复）` · **排查结论**：**非 Cloudflare Worker / R2 CDN 问题**

#### 1. 实测排查证据（2026-11-30）
- **R2 CDN 实测**：对 `https://covers.everlandapps.com/v1/badges/` 全部 72 张 PNG 执行 `HEAD` 实测 → **`72 / 72` 全部返回 `200 image/png`**；`/cdn-cgi/image/width=384,quality=80,format=auto/v1/badges/prayer-first.png` 返回 **`200 image/png`**；`backgrounds/manifest.json` 返回 **`200 application/json`**。
- **Email Worker 核对**：`workers/herbible-email/data/badges.json` 共 72 条，与 `src/constants/achievements.ts` 100% 一致；且 App 端 Achievement 页面与桌面 Widget 均不请求 `herbible-email` Worker。

#### 2. 实际客户端 5 处缺陷与修复项

| # | 现象 | 根因定位 | 修复方案 |
| --- | --- | --- | --- |
| 1 | 成就页很多徽章长期显示默认渐变圆、加载不完 | `src/state/BadgesContext.tsx:50-66` 对 70 枚徽章做**纯串行下载**（每枚先 `HEAD` 再 `GET` = 140 次串行 RTT），且 `startedRef.current = true` 永不重置，网络抖动失败后本会话永不重试 | 改为 **并发池（并发 6）+ 仅对未缓存项执行 + 失败自动允许下次进页重拉**；`badgeImageService.ts` 探测一次 `cfReady` 后直接省去重复失败 `HEAD`，并在单枚下载后即时节流刷新 UI |
| 2 | 成就网格最后一行 2 枚徽章分居左右、中间留空洞 | `src/screens/AchievementScreen.tsx:299-306` 使用 `justifyContent: 'space-between'` + `width: '31%'` | 改用左对齐 `justifyContent: 'flex-start'` + 固定 `columnGap` 或计算精确 3 列槽位宽度，消除尾行中空错觉 |
| 3 | iOS 用户在 Profile 看不到桌面小组件入口 | `src/screens/ProfileScreen.tsx:838` 仍保留旧的 `{Platform.OS === 'android' && (...)}` 判断（v1.7.6 已上线 iOS `HerBibleVerseWidget.swift`） | 放开双端展示 Profile Widget 预览卡片，点击进入 `AddWidgetScreen`（iOS 展示清晰的主屏/锁屏添加步骤） |
| 4 | Android 点击添加 Widget 时背景图丢失/被清空 | `src/screens/AddWidgetScreen.tsx:39-43` 与 `src/components/WidgetInstallHost.tsx:196-200` 调 `syncVerseWidget()` 时漏传 `bg: widgetBgUrlFor(slot)`，覆盖了 `WidgetSync.tsx` 写入的背景 URL | 两处统一传入 `bg: prayerBg.widgetBgUrlFor('morning' | 'evening')`，与 `WidgetSync.tsx` 保持一致 |
| 5 | 新用户在 Profile 看不到 Faith Achievement 入口；iOS 小号 Widget 截断风险 | `ProfileScreen.tsx:750` 在 `earnedCount === 0` 时整块隐藏；`HerBibleVerseWidget.swift` 未支持经文自适应缩排优化 | Profile 在 `earnedCount === 0` 时显示轻量引导入口（点击可预览全部 72 枚待解锁徽章）；优化 iOS `systemSmall` 内边距与 `minimumScaleFactor` 防止长经文截断 |

---

### 3.1 免版税 / CC0 音频素材采购与自制规范（严禁复用竞品素材）

所有新增音频必须满足 **CC0（公有领域）或明确允许商业 App 免署名使用（Pixabay Content License / Mixkit Sound Effects License）**，保留每条素材的来源 URL、作者、许可证截图归档至 `docs/audio-licenses.md`，并经 `ffmpeg` 统一响度标准化（`-16 LUFS` 通知音 / `-20 LUFS` 助眠背景音）、裁剪与淡入淡出后上架：

| 用途 | 目标音轨 | 建议来源与已检索候选 | 交付规格与存储位置 |
| --- | --- | --- | --- |
| **宗教通知铃声**（PRD-1） | 1. 柔和竖琴（`harp_gentle`）<br>2. 清晨清钟（`chime_peace`）<br>3. 温暖钢琴和弦（`piano_amen`） | • Freesound **CC0**：*harp bell* (`PhonosUPF/sounds/495865`)、*Bell Chime Alert* (`plasterbrain/sounds/415951`)、*Notification Sounds and Chimes Pack* (`Qvantor/packs/35327`)<br>• Mixkit Sound Effects（Chimes / Bell 免费商用区）<br>• Pixabay Sound Effects（Harp / Piano Chime） | 1.5–3.0 秒，单文件 ≤40 KB；Android 放 `res/raw/*.mp3`（独立 Notifee Channel），iOS 转 `.caf` 经 Expo Plugin 打入主 Bundle |
| **助眠白噪音与纯音乐**（PRD-3） | 1. 夜雨（`night_rain`）<br>2. 壁炉微光（`fireplace_glow`）<br>3. 静谧溪流（`calm_stream`）<br>4. 夜间微风（`soft_wind`）<br>5. 柔和钢琴/竖琴（`peaceful_piano`、`gentle_harp`） | • **已验证管线**：复用现有 [upload_prayer_audio.sh](../scripts/upload_prayer_audio.sh) 的 **Pixabay Audio** 采购与 R2 托管流程<br>• Freesound **CC0**：`hargissssound` *Rain Loop*、`tsunchoo` *Windy Rain Loop*、*Seamless loops* CC0 自然声包<br>• Mixkit（Rain / Fire / Rivers 免费商用循环） | 90–180 秒无缝循环（首尾 3 秒 crossfade，AAC/MP3 96–128 kbps，单条 ~1–2 MB），**全部托管 R2 `audio.everlandapps.com/night/v1/`**，端侧按需下载 + `verifiedDownload` 缓存，不涨安装包体积 |
| **肯定语/助眠故事人声**（PRD-2 / PRD-3） | EN / ES / PT 首发女声慢读，后续补齐 7 语种 | 与现有每日经文音频管线一致（TTS 精品女声生成或 CC0/自有录音） | 托管 `audio.everlandapps.com/affirmations/v1/` 与 `night/v1/stories/` |

---

### PRD-1：全局舒适大字模式（Comfort / Giant Mode）+ 定制宗教通知铃声

**优先级**：`P0` · **目标版本**：`v1.9.5` · **平台**：iOS & Android

#### 1. 背景与目标
- 目标女性基督徒用户中 45+ 群体比例高；当前仅圣经阅读器支持字号调节，首页、祷告流程、计划正文与弹窗文字偏小，阅读费力。
- 系统默认通知提示音缺乏辨识度，容易被当成普通垃圾推送划掉；竞品通过“阿们/竖琴/柔和铃声”显著提升通知情感联想与点击率。

#### 2. 功能规格
- **A. 全局大字模式（Display Scale）**
  - **入口**：`SettingsScreen` 新增「阅读与显示 → 舒适大字模式（Comfort Text）」开关（两档：`标准 1.0×` / `大字 1.22×`，或三档 `1.0× / 1.15× / 1.28×`），同时在 `OnboardingFlow` 末段或首次打开设置提供轻量提示。
  - **作用范围**：首页卡片标题/经文/正文、PrayerFlow 祷告词与反射页、Plan 阅读正文、Gospel & Psalms、Mood 卡片、Her Story；导航 Tab 栏与顶部标题栏锁定上限防截断。
  - **工程约束**：
    - 接入统一字体缩放通道（与现有 `utils/iosTypeScale.ts` 协同，绝不在各页面散落手写字号）；
    - 遵循 `theme.ts` 的 `MIN_FONT_SIZE = 12` 约束，`__tests__/typeFloor.test.ts` 保持全绿；
    - 适配 iPhone SE（375×667）至 Pro Max：开启大字模式后所有卡片高度自适应换行，禁止固定高度截断按钮或文字，长页全部包在 `ScrollView`。
- **B. 定制宗教通知铃声**
  - **内置音频（4 个原创/CC0 无版权短音，每个 ≤40 KB、时长 1.5–3s）**：
    1. `default`（系统默认）
    2. `harp_gentle`（柔和竖琴）
    3. `chime_peace`（清晨清钟）
    4. `piano_amen`（温暖钢琴和弦）
  - **入口**：`NotificationsScreen` 新增「提醒铃声（Reminder Sound）」底部 Sheet（支持点击即时试听，遵循 `useSheetPan` + `insets.bottom` 规范）。
  - **双端实现**：
    - **Android**：使用现有 Notifee，为每个铃声维护独立 Notification Channel（`reminder_harp_v1` 等，因 Android 8+ Channel 创建后声音不可原地修改），切换铃声时重建调度指向对应 Channel，音频放 `android/app/src/main/res/raw/`。
    - **iOS**：通过 Expo config plugin 打包 `.caf`/`.wav` 至主 Bundle，本地通知调度传入 `sound: '<name>.caf'`。
- **i18n**：全部新增文案写入 `src/i18n/sourceCatalog.ts` 与 7 语种 `src/i18n/strings.ts`（`i18n_audit` 必须 `missing=0`）。

#### 3. 埋点与验收指标
- 埋点：`display_scale_changed { scale, source }`、`notif_sound_preview { sound }`、`notif_sound_selected { sound }`、`notif_open { sound }`。
- 目标：45+ / 开启大字用户占比 ≥15%；开启定制铃声用户的通知打开率较默认铃声提升 ≥10%；0 布局溢出/遮挡回归。

---

### PRD-2：圣经肯定语竖滑卡片流（Daily Bible Affirmations Feed）

**优先级**：`P0` · **目标版本**：`v2.0.0` · **平台**：iOS & Android

#### 1. 背景与目标
- 补齐“零思考、随时可刷 1 分钟”的情绪消费场景，填补 PrayerFlow（偏长流程）与 BibleScreen（偏深度阅读）之间的空白。
- 以极低包体成本（纯 R2 JSON + 按需音频缓存）拉升日均使用时长、单日启动频次、分享传播率与自然广告展示机会。

#### 2. 核心体验与交互流程
- **入口**：首页（`PrayerScreen`）新增「Daily Affirmations（每日恩典肯定语）」卡片（遵循白底 `CARD_RADIUS=14` 无阴影规范，左侧情绪封面 + 今日首句预览 + 播放角标）。
- **主界面（全屏竖滑卡片流 `AffirmationFeedScreen`）**：
  - 全屏竖向分页滑动（`FlatList` / `PagerView` 垂直模式，单页一屏，遵循安全区 `insets`）：
    - 顶部：分类筛选胶囊（全部 / 焦虑安抚 / 自我接纳 / 晨间力量 / 家庭关系 / 晚间平安）+ 静音/BGM 开关；
    - 中部：温暖柔光背景（复用 `PrayerBackgroundsContext`，晨间玫瑰金 `ROSE` / 夜间薰衣草紫 `LAV`）+ 肯定语主句（Lora 衬线体，响应大字模式）+ 支撑经文出处（点击可弹出经文预览或跳转全章）；
    - 底部工具栏：❤️ 收藏到我的肯定语、🔊 朗读本句（按需拉取 R2 短音频）、📤 一键生成图片/锁屏壁纸分享（复用 `ShareVerseSheet`）、🎵 切换背景钢琴音乐。
  - **“每日 5 句微完成”闭环**：连续滑动/朗读 5 张肯定语 → 触发轻量顶部庆祝条（`SavedToast` 风格）并记入今日活跃记录。

#### 3. 内容数据结构与 CDN 架构（保持轻包体）
- 托管至既有 R2 桶 `herbible-verses-7languages`（`verses.everlandapps.com/affirmations/v1/`）：
  - 索引：`index.json`（含 `version`、`categories`、各语种 manifest MD5）
  - 7 语种内容：`aff-<lang>.json`（首发每个语种 120–150 条原创女性基督徒肯定语，每条字段：`{ id, category, text, verseRef, audioPath?, audioMd5? }`）
  - 音频：一期先上线 EN/ES/PT 三大主力市场音频（`audio.everlandapps.com/affirmations/<lang>/<id>.mp3`，单条 4–8 秒、~50 KB），其余语种先文字 + 背景钢琴音乐，后续增量补齐。
  - 首包内置 10 条本地兜底数据，确保零网络可秒开。

#### 4. 商业化与合规规则
- 广告触发：浏览完第 6 张肯定语后切第 7 张时，或点击“完成本组”返回首页时，触发一次自然插页广告（**严格走 `adFrequency.ts` 全局 60s 冷却 + `useAdAudioPause` 暂停音频**；Premium 用户免广告）。
- 音频仲裁：进入后台或弹出广告时自动暂停朗读与 BGM，绝不发生声音重叠。

#### 5. 验收指标
- DAU 渗透率 ≥25%；单次平均滑动张数 ≥6 张；肯定语分享转化率较普通经文提升 ≥20%；包体增量 ≤300 KB。

---

### PRD-3：晚间助眠圣所（Night Sanctuary — 升级 `bedtimePsalm.ts`）

**优先级**：`P0` · **目标版本**：`v2.0.0` · **平台**：iOS & Android

#### 1. 背景与目标
- HerBibleApp 已有 `src/services/bedtimePsalm.ts`（21:00–00:59 展示睡前诗篇卡片 + 15 分钟定时）。
- 竞品通过“睡前二元情绪反思 + 5 类助眠音频（故事/白噪音/纯音乐/ASMR/默想）+ 安息日冥想”占据了女性用户睡前最后 15 分钟，且这是信仰类 App 最强的高客单订阅付费场景。
- 本需求将单薄的“睡前诗篇跳转”升级为完整的 **Night Sanctuary** 模块，成为 **Her Bible Premium 的核心付费支柱之一**。

#### 2. 核心功能设计
- **入口**：
  1. 晚间 20:30–01:00 在首页自动置顶显示「Night Sanctuary（晚间平安圣所）」卡片（沿用 `bedtimePsalm.ts` 夜间判定与 `LAV` 暗紫主题；若连续 3 晚主动跳过则静默 14 天）；
  2. Plan/Explore 页常驻「Sleep & Peace（助眠与静心）」入口，白天亦可进入。
- **Step 1 · 10 秒二元情绪分支（Evening Check-in，可选跳过）**
  - 展示 1 句温柔睡前问候（例如：“今晚你的心感到平静，还是仍带着一丝牵挂？”），仅 2 个大按钮：**「心怀感恩 / 平静」** vs **「有些疲惫 / 牵挂」**。
  - 按选择匹配对应分支的安慰经文 + 1 段 30 秒晚间轻祷告（数据走 R2 `verses.everlandapps.com/night/v1/reflections-<lang>.json`，首发 30 天循环，7 语种）。
- **Step 2 · 助眠音频播放室（`NightSanctuaryScreen`）**
  - **4 个精选频道**（比竞品更克制、更聚焦女性基督徒调性）：
    1. **Bedtime Psalms（睡前诗篇朗读）**：**免费开放**，直接复用现有有声圣经 `CALM_PSALMS` + 柔和背景音混音；
    2. **Bible Sleep Stories（圣经睡前慢读故事）**：**Premium 权益**（免费开放首 2 集试听，每集 10–15 分钟，柔美女声慢读圣经安慰篇章）；
    3. **Peaceful Ambient（静谧氛围与纯音乐）**：1 首免费（柔和钢琴）+ 5 首 **Premium**（夜雨、壁炉微光、溪流、竖琴、轻风）；
    4. **Sabbath Rest（主日/安息日静心默想）**：**Premium 权益**（周日首页自动加权推荐）。
  - **播放体验硬规格**：
    - 支持 **Sleep Timer**：`15 / 30 / 45 / 60 分钟` + 最后 20 秒音量线性淡出（Fade-out），防止骤停惊醒；
    - 强制切入深色低亮护眼界面（复用 v1.7.6 全局 Dark Theme）；
    - 支持锁屏/通知栏播放控制与息屏后台续播（iOS `UIBackgroundModes: ["audio"]` 已配好；Android 复用前台媒体播放服务）；
    - 点击任何 Premium 锁定音频时，弹出带 15 秒片段试听的 `RemoveAdsScreen`（Premium 权益墙）。

#### 3. 验收指标
- 晚间活跃用户（20:30–01:00）进入 Night Sanctuary 比例 ≥30%；
- 由 Night Sanctuary 锁定内容触发的 Premium 试用/订阅转化占全站新增订阅 ≥18%；
- 后台播放崩溃率 <0.05%，广告音频零冲突。

---

### PRD-4：「向神祷告（My Prayers）」全流程仪式感 & Milestone 卡片 + 锁屏经文壁纸

**优先级**：`P0（取代原 Verse Jar，发挥 HerBibleApp 核心情感护城河）` · **目标版本**：`v1.9.5` · **平台**：iOS & Android

#### 1. 现状诊断与设计原则
- **现状痛点**：检查 [PrayerJournalScreen.tsx](../src/screens/PrayerJournalScreen.tsx#L93-L104) 与 [PrayerComposeSheet.tsx](../src/components/prayer/PrayerComposeSheet.tsx#L59-L74) 可见：
  - 写下祷告提交、标记「神已垂听（God Answered）」或「交托在主手中（In His Hands）」后，**仅弹出一条 2.2 秒的灰色 `SavedToast`**，缺少神圣的流程仪式感与情感反馈；
  - `achievementsEvaluator.ts` 中 72 枚徽章全部围绕早晚读经/祷告流，**对个人祷告日记与见证零覆盖**。
- **核心边界（严守既有产品灵魂）**：沿用 `docs/handoff-prayer-journal.md` 的温柔原则——**绝不对“未应允祷告”做冷冰冰的计数或催促**；所有仪式与里程碑均围绕**“交托、守望、感恩、见证”**展开，且 `PrayerJournal` 路由继续留在 `adFrequency` 免插页白名单中（不在私人祷告情感瞬间弹广告）。

#### 2. 三大流程仪式瞬间（Ritual Moments）
复用现有 [CelebrationMotion.tsx](../src/components/shared/CelebrationMotion.tsx)（`StaggerReveal`、`SparkBurst`、`MilestoneRays`）与 `assets/lottie/prayer-hands.json`：

1. **仪式 A · 写下祷告并交托（Lifted Up Ritual）**
   - 触发：`PrayerComposeSheet` 点击「向神倾诉 / 保存」后。
   - 体验：Sheet 柔和收起，浮现 1.8 秒轻盈全屏/半屏「已呈到主前（Lifted to God）」微仪式卡（暖玫瑰金微光渐起 + 轻触觉反馈 `Haptics.notificationAsync(Success)` + 一句随心的安慰应许经文，轻点即收起，不阻断流；若为首次写下祷告，直接衔接 Milestone #1 纪念卡）。
2. **仪式 B · 标记「神已垂听」（God Answered — 见证纪念卡）**
   - 触发：`PrayerResolveSheet` 选择 `answered` 保存后（原逻辑仅切 Tab + 弹灰条）。
   - 体验：弹出 **「神的信实 · 见证卡片（Answered Prayer Celebration）」**（采用 `MilestoneRays` + `SparkBurst` + `StaggerReveal` 三拍仪式入场）：
     - 展示祈祷主题/感恩记录 + **守望天数**（如“持续守望 18 天后蒙垂听”，当天感恩则显示“感恩记念”）；
     - 配以撒母耳记上 7:12（“到如今耶和华都帮助我们”）暖金衬线排版；
     - 底部双 CTA：**「保存 / 分享这份见证」**（复用 `react-native-view-shot`，默认隐去敏感细节或仅导出祝福语+守望天数供选择，保护隐私）+ **「收入信实记录」**。
3. **仪式 C · 标记「交托在主手中」（In His Hands — 平安释然卡）**
   - 触发：`PrayerResolveSheet` 选择 `entrusted` 保存后。
   - 体验：安静的 `LAV` 薰衣草紫柔光渐入 + 彼得前书 5:7 经文（“你们要将一切的忧虑卸给神，因为他顾念你们”）+ 呼吸引导微动效，让用户真正感受到“放下重担”的情绪出口。

#### 3. 「向神祷告」专属 Milestone 卡片体系（6 个核心里程碑）
以**可收藏、可重看、可分享的 Milestone Card** 形式沉淀在 `PrayerJournalScreen` 顶部/「神的信实」纪念墙及 `AchievementScreen`：

| Milestone ID | 触发条件 | 卡片主题与情感价值 |
| --- | --- | --- |
| `journal.firstPrayer` | 写下第 1 篇向神倾诉的祷告 | **First Whisper（初次倾诉）** — 开启私人祷告空间 |
| `journal.prayers5` | 累计写下 5 篇祷告/感恩 | **Heart Poured Out（倾心吐意）** — 养成向神倾诉习惯 |
| `journal.prayers20` | 累计写下 20 篇祷告/感恩 | **Sanctuary Keeper（隐秘处守望者）** — 深度灵修沉淀 |
| `journal.firstAnswered` | 记录第 1 次「神已垂听」见证 | **Ebenezer Stone（以便以谢之石）** — 第一个信实记号 |
| `journal.answered5` | 记录 5 次「神已垂听」/感恩见证 | **Chorus of Praise（感恩颂歌）** — 看见持续的恩典轨迹 |
| `journal.faithfulWait` | 某条祷告守望 ≥14 天后标记应允或交托 | **Patient Faith（忍耐等候）** — 肯定漫长等待中的信心 |

- **交互与工程约束**：
  - 里程碑卡片支持通过 `react-native-view-shot` 导出为 4:5 暖玫瑰金质感纪念图（不泄露私密祷告原文，仅渲染里程碑名、日期、专属经文与品牌落款）；
  - 通过 `NudgeCoordinatorContext` 仲裁弹出，严守 `dev-guide.md §2` 悬浮七条铁律（`pointerEvents="box-none"`、禁止在 `<Modal>` 内直接用 `entering/exiting`、`insets.bottom` 适配）。

#### 4. 锁屏经文壁纸（Verse Wallpaper — 复用 `ShareVerseSheet`）
- 在现有 `ShareVerseSheet` 新增 **「9:19.5 锁屏壁纸」尺寸切页**：
  - 顶部留出 28% 系统时钟安全区，防止被 iOS/Android 锁屏时间遮挡经文；
  - 优选 ≤120 字符短经文，自动适配字体居中排版；
  - **Android**：提供「保存到相册」+「一键设为锁屏/桌面壁纸」（轻量原生 Module 封装 `WallpaperManager`，仅用户主动点击触发）；
  - **iOS**：一键保存高清 PNG 至系统相册 + 极简 1 行设置指引。

---

### PRD-5：Her Bible Premium 完整架构 + 长周期留存闭环

**优先级**：`P0（Premium 架构与 Paywall 随 v2.0.0 完整落地）` / `P1（Grace Reconnect 与替代图标随 v2.1.0）` · **平台**：iOS & Android

#### 1. Her Bible Premium 统一权益架构（单 Entitlement `isPremium`）
沿用现有 3 个双端一致 SKU（`herbible_remove_ads_lifetime` / `herbible_premium_annual` / `herbible_premium_monthly`），在 `src/services/iap.ts` + `src/state/PremiumContext.tsx`（或扩展现有订阅态）上收敛**唯一权限源 `hasPremiumAccess`**（包含正式付费 + 24h 体验特权，且保留既有的终身防降级守卫 `fbfee9f`）：

| 权益模块 | Free 免费用户 | Her Bible Premium 会员 |
| --- | --- | --- |
| **全站广告** | 常规展示（遵守 60s 冷却） | **全站零广告**（冷启动/热启动/流程结束/跳转均免） |
| **双译本对照**（v1.8） | 1 章免费完整预览 | **全本 66 卷无限双译本对照** |
| **AI 圣经伴读与四幕祷告**（v1.9） | 每日 1 次免费 + 1 次广告解锁 | **无限次专属祷告与解经** |
| **晚间助眠圣所**（v2.0） | 睡前诗篇 + 1 首柔和钢琴氛围音 + 2 集故事试听 | **全套助眠故事 + 全部白噪音/自然声 + 安息日冥想** |
| **长周期特权**（v2.1） | 断签需看激励视频或完成祷告重连；默认图标 | **每月 2 次一键恩典重连 + 4 款定制 App 图标** |

#### 2. Paywall 转化漏斗升级（`RemoveAdsScreen` V2 + 场景化拦截）
- **场景化上下文标题**：`RemoveAdsScreen` 接收 `source` 参数（`parallel` / `ai_prayer` / `night_sanctuary` / `profile` / `trial_expired`），首屏高亮展示触发该次拦截的核心权益（如从助眠点进来，第一条突出“解锁全套圣经助眠与安息日冥想”）。
- **新增「试用透明时间轴（Trial Timeline）」**：针对带 7 天免费试用的年付方案，清晰展示 3 节点——`今天：0 元解锁全部权益` → `第 5 天：提醒通知（随时可取消）` → `第 7 天：开启正式订阅`（严格遵守 Apple 3.1.2 与 Google Play Subscriptions 展示规范：续费价格、周期与取消方式清晰可见，且继续复用 `fallbackPricesForRegion` 兜底）。
- **新增「24 小时免广告体验特权（Taste of Premium）」**：
  - 连续打卡满 **7 天**后赠送 1 次 **24 小时全站免广告体验**（本地记录到期时间戳 + 到期温柔回顾卡：“过去 24 小时您享受了安静的灵修时光，升级 Premium 永久保留”），把高活跃免费用户自然导向订阅。

#### 3. 温柔断签重连（Grace Reconnect）+ 圣灵九果主题勋章 + 自定义 App 图标（`v2.1.0`）
- **断签温柔重连页**：升级现有 `missedPrayer.ts` / `StreakScreen`。连续打卡 ≥3 天后断签 1–2 天回来，不再直接展示冷冰冰的 `0`，而是展示温柔的 **「Grace Reconnect（恩典重连）」** Sheet，免费用户可通过完成 1 次今日祷告或看 1 次激励广告重连，Premium 会员每月享有 2 次一键免费重连。
- **圣灵九果主题勋章 + 4 款定制 App 图标**：在 `AchievementScreen` 增设 9 枚矢量圣灵九果勋章；解锁里程碑或开通 Premium 后，可在 `SettingsScreen` 切换 4 款替代图标（经典玫瑰 / 暖白羊皮纸 / 夜间薰衣草 / 金色橄榄枝；iOS `setAlternateIconName` + Android `activity-alias`）。

---

### PRD-6：技术基建与商业化工程底座

**优先级**：`P0 / P1` · **平台**：iOS & Android + Cloudflare Workers

#### 1. 行为可观测性：Microsoft Clarity 集成（`v1.9.5`，P0）
- 集成官方 RN SDK，按采样率（如 20% 会话）录制关键漏斗（`OnboardingFlow`、`RemoveAdsScreen`、`PrayerFlow`、`BibleScreen`、`NightSanctuaryScreen`）。
- **隐私硬红线**：
  - 严格对 `PrayerJournalScreen`、`VerseNoteSheet`、`SignInSheet` 及所有 `TextInput` 添加 Clarity `mask` 标记，**绝不采集用户私人祷告词、笔记和邮箱**；
  - iOS 遵循 ATT 授权状态，仅在合规前提下初始化，或按纯匿名功能诊断模式配置并同步更新 `docs/herbible-privacy.html` 隐私政策。

#### 2. 精准国家分流 + 广告配置远端热切（`v1.9.5` – `v2.0.0`，P0）
- **根治 Locale 误判**：在现有 Cloudflare Worker（如 `workers/herbible-email` 或新建轻量边缘路由）暴露 `/geo` 接口，读取 Cloudflare 内置请求头 `request.cf.country` 返回 `{ country: "US" }`；客户端冷启动异步拉取并持久化缓存 7 天，`deviceRegion()` 优先读服务端 `country`、失败时优雅降级回 `Intl` locale。
- **远端广告配置热切**：复用 `remoteFlags.ts` 的 R2 Fail-Open 模式，新增 `config/ad-tuning.json`（缓存 6h），支持不下发新版即可灰度调整：
  - 阶梯底价开关与超时阈值；
  - 新增场景（Affirmations / Night Sanctuary）的广告间隔参数；
  - Paywall 试用文案/布局 A/B 分流参数。

#### 3. 双端广告引擎对齐 & 首开广告优化（`v2.1.0`，P1）
- 将 Android 已验证的 `adEngine.ts` + `adLadders.ts` + `adValueStore.ts` 抽象至跨平台统一引擎，消除 [ad-routing.md](./ad-routing.md) 中“Android 走新引擎、iOS 仍走旧 `usInterstitial.ts`”的双轨维护成本。
- 评估将 `preloadOnboarding` 纳入美国地区阶梯（在首开加载窗口内先读缓存 `country`），让美国用户的首条曝光也参与高底价竞价与价值发现。

---

### 第四部分：质量门禁、合规核对与成功指标

#### 4.1 工程质量门禁（遵循 `CLAUDE.md` 与 `docs/dev-guide.md`）
- 每次提交必须三项全绿：`npx tsc --noEmit` + `npx jest` + `npx tsx scripts/i18n_audit.mjs`（7 语种 `missing=0`）。
- 所有新增浮层/Sheet 严守 `dev-guide.md §2`「悬浮七条铁律」（`pointerEvents="box-none"`、禁止在 `<Modal>` 内直接挂 `entering/exiting`、必须接入 `useSheetSurface` 与 `insets.bottom` 适配）。
- 所有音频播放场景强制挂接 `useAdAudioPause`，并补写对应单元测试。
- 每次版本坚持 `npm run build:all` 双端同步发版。

#### 4.2 隐私与商店政策合规红线自检
- [ ] **零版权搬运**：肯定语、助眠故事、情绪经文、铃声与插画全部原创或确认 CC0 许可，绝不复用任何竞品素材。
- [ ] **零灰产权限**：不新增 `USE_FULL_SCREEN_INTENT`、`REQUEST_IGNORE_BATTERY_OPTIMIZATIONS`、`AuthenticatorService/SyncService`；桌面壁纸仅用户主动触发设置。
- [ ] **双端隐私一致**：引入 Clarity / 新数据点前同步更新隐私政策与 App Store Privacy Nutrition Labels / Play Data Safety 表单。
- [ ] **订阅透明合规**：Trial Timeline 明确展示自动续费金额、周期与取消方式，通过 Apple 3.1.2 与 Google Play Subscriptions 审核。

#### 4.3 整体上线成功指标（30 天观测窗口）

| 指标维度 | 指标定义 | 目标预期 |
| --- | --- | --- |
| **留存** | D7 留存 / D30 留存 | 相对基线提升 **+3–5 pp**（由大字模式、定制铃声、Affirmations、Night Sanctuary、断签重连共同驱动） |
| **参与度** | 日均使用时长 & 人均每日启动次数 | 日均时长 **+20%以上**；晚间 20:30–01:00 活跃占比 **+25%** |
| **订阅变现** | 新客 7 天 Premium 试用转化率 | 相对当前「纯去广告」基线提升 **+35%–60%** |
| **广告变现** | 美国区 eCPM & iOS 广告 ARPU | 精准 Geo + 双端引擎对齐后提升 **+10%–18%** |
| **稳定性与体量** | Crash-free Users / 安装包增量 | Crash-free **≥99.5%**；全套 Wave 1–3 落地后基础包增量 **≤2.5 MB** |
