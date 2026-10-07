# 埋点清单 — 事件、参数、逻辑

从代码里逐条抽出来的，不是设计文档。统计口径：`src/**/*.ts(x)` + `App.tsx` 里所有
`logEvent(` 调用点。

**2026-08-12 实测：76 个固定名事件，102 处调用点，另有 3 个名字来自常量的广告收入事件。**

重新生成这份清单：

```bash
grep -rn "logEvent(" src/ App.tsx | grep -v "export function logEvent" | wc -l
```

---

## 0. 管道

`src/services/firebase.ts` 一共暴露五个口子，全部 **静默失败**（`try/catch` 吞掉）——
埋点永远不该让 App 崩。

| 函数 | 作用 |
| --- | --- |
| `logEvent(name, params?)` | 普通事件 |
| `logScreenView(screen)` | 屏幕浏览 |
| `setUserProps(props)` | 持久用户属性，之后每个事件都会自动带上 |
| `setAnalyticsUser(uid)` | 绑定 Firebase Auth UID；同时写进 Crashlytics |
| `recordError(err, ctx?)` | 非致命错误 → Crashlytics |

`analyticsMod` 是 guarded require，模块不在就整个变 no-op。老的 dev client 不会因此崩。

### screen_view 是集中式的，不是逐屏埋的

`App.tsx:146-152`，挂在 **导航状态变化** 上，用 `getCurrentRoute()?.name` 取最深的活跃
路由。所以加新页面**不需要**补埋点，自动就有。

同一个回调还顺手做两件事：喂 `setPromptRoute`（弹窗的 surface 闸门——只有在四个 tab
页上才允许弹阻断式弹窗）和 `noteNavigation`。

---

## 1. 冷启动 / 引导

| 事件 | 参数 | 逻辑 |
| --- | --- | --- |
| `onboarding_start` / `onboarding_resume` | `app_language`, `flow_version` | 进入引导流：每次安装只记一次 `start`（`onboarding:startLogged:v1`），中途退出再进记 `resume`（2026-10-02 前 `start` 每次重挂载都重发，一周 528 次 / 456 人） |
| `onboarding_step_view` | `step_index`, `step_name`, `flow_version` | 每一步曝光 |
| `onboarding_answer` | `step_name`, `question`, `value`（语言步额外带 `was_default`；话题步带 `value_count`） | 每题作答，4 个变体 |
| `onboarding_notification_result` | `granted`, `source` | 系统通知授权结果 |
| `onboarding_paywall_buy_tap` | `plan`, `flow_version` | 引导内付费点击 |
| `onboarding_complete` | `method`, `flow_version`, `last_step_index`, `notifications_enabled`, `goal`, `age_range`, `bible_level`, `topics`, `topics_count`, `time_commitment` | 完成 |
| `tour_home_start` / `tour_home_step` / `tour_home_skip` / `tour_home_finish` | `step` | 首页新手引导 |

`flow_version` 是关键——改了引导流程一定要 bump 它，否则新旧漏斗混在一起没法比。

---

## 2. 三套「引导层」（guide）

三个独立的 spotlight 引导，事件形状**刻意做成一样的**，所以能用同一套查询比较完成率。

| 引导 | start | step | end |
| --- | --- | --- | --- |
| 圣经阅读器 | `bible_guide_start` | `bible_guide_step {step}` | `bible_guide_end {how, at_step}` |
| 连续天数 | `streak_guide_start {remaining}` | `streak_guide_step {step}` | `streak_guide_end {how, at_step}` |
| 计划发现 | `plan_guide_start {entry}` | `plan_guide_step {step}` | `plan_guide_end {how, at_step}` |
| 祷告日志卡片（单步，2026-09-28） | `prayer_journal_guide_start` | — | `prayer_journal_guide_end {how}` |
| 词典查词（弹窗 + 泡泡，2026-10-02） | `lexicon_guide_attempt`（抢到槽位）→ `lexicon_guide_start {show}`（弹窗真正显示，烧掉三次之一） | `lexicon_guide_step {step:'word'}`（点「带我看看」→ 泡泡） | `lexicon_guide_end {how, at_step}` — 只有发过 `start` 的那次才发 `end`（之前 `end` 多于 `start`，因为未显示就退出的尝试也记了 end）；另有 `lexicon_guide_sheet_hint {show}` / `lexicon_guide_ack` 是查词面板里的第二步 |

祷告日志引导只有一步：`start` 在遮罩真正出现（anchor 测量稳定）时才记，所以没有 `start` 的 `end` 不会出现；
`how` = `open`（点「去看看」）/ `card_tap`（透过高亮孔直接点卡片）/ `got_it` / `left_home` / `timeout`。

`how` 区分「走完」和「中途退出」，`at_step` 说明死在第几步——这两个字段合起来才是
引导的真实漏斗。另有 `bible_guide_books_used`（空参数）标记她真的用了书卷选择器。

---

## 3. 祷告 / 读经 / 计划

| 事件 | 参数 |
| --- | --- |
| `prayer_start` | `slot`, `is_redo`, `is_makeup`, `is_replay` | 祷告流程挂载（2026-10-02，补 §9 缺口）|
| `prayer_page_view` | `page`(verse/context/reflection/prayer), `idx` | 每次翻页；首页 verse 由 `prayer_start` 代表 |
| `prayer_complete` | `slot`(morning/evening), `is_redo`, `is_makeup` |
| `prayer_audio_play` | `slot`, `lang`, `step`, `source` |
| `listen_guide_shown` / `listen_guide_ack` | `reason`, `slot` |
| `gospel_psalm_complete` | `slot`, `day`, `round` |
| `chapter_read` | `book`, `chapter` | 一章首次从未读变已读（`ReadChaptersContext.markRead`）——读经本身的唯一事件（2026-10-02）|
| `bible_audio_play` | `book`, `chapter`, `translation` |
| `plan_start` | `slug`, `day` | 打开一个还没有任何记录的计划的某一天（hydrated 之后判断）|
| `plan_day_complete` | `slug`, `day` |
| `plan_complete` | `slug`, `total` |
| `home_nav_tap` | `target` |

`home_nav_tap` 有个特殊用途，`PrayerScreen.tsx:1052` 有注释：它和 `screen_view` 配对
用来**诊断触摸丢失**——

- `home_nav_tap` 之后有 `screen_view` → 点击和导航都正常
- `home_nav_tap` 之后**没有** `screen_view` → 触摸收到了，导航被吞了

这正是那批「隐形挡板」问题的观测手段。日志故意放在导航之前，DebugView 里读起来是
tap → screen_view。

**2026-10-02 去重**：`story_card_tap` 已删，`story_open {id, n, src}` 的 `src`（home / archive / other）代替它；
`lexicon_open` 现在每次打开面板只记一次，面板内跳相关词或重试记 `lexicon_hop`（之前一个人一周「打开」129 次，其实是跳词）。

---

## 3c. 照片弹窗（补祷告 / 睡前诗篇，2026-09-24）

| 事件 | 参数 | 何时 |
|---|---|---|
| `makeup_prompt_view` | `kind`(morning/evening) `days_ago`(1–3) | 补祷告卡片出现（最近 3 天里恰好只做了一个 prayer 的那天） |
| `makeup_prompt_tap` | `kind` `days_ago` `stage`(ask/confirm) | 点「现在补上」→ PrayerFlow 补那天 |
| `makeup_prompt_dismiss` | `kind` `days_ago` | 第一步点「暂不」（进入二次确认） |
| `makeup_prompt_skip` | `kind` `days_ago` | 二次确认里点「先不补」——该 `ymd:kind` 永不再问 |
| `bedtime_prompt_view` | `chapter` `audio`(0/1) | 睡前诗篇卡片出现（21:00–00:59，每晚一次） |
| `bedtime_prompt_tap` | `chapter` `audio` | 点「现在听/读」 |
| `bedtime_prompt_dismiss` | `chapter` | 点「今晚不用」（连续 3 次 → 休息 14 天） |
| ~~`bedtime_psalm_open`~~ | — | 已删（2026-10-02）：与 `bedtime_prompt_tap` 一一对应（34/30），阅读器的 bedtime 模式不再单独记 |
| `touchpoints_topic` | + `season`(0/1) | 首页 TouchPoints 芯片是否来自她的 onboarding 答案 |

## 3d. 祷告日志（2026-09-24，docs/handoff-prayer-journal.md §7）

**任何事件都不带正文**（text / answerNote / forWhom / verseText 一律不上报）。

| 事件 | 参数 | 何时 |
|---|---|---|
| `prayer_add` | `source`(journal/prayer_flow/mood) `type`(request/thanks) `mood`(仅 source=mood) `has_verse` `has_for_whom` | 保存一条新祷告或感恩 |
| `prayer_resolve` | `status`(answered/entrusted) `answer_kind`(as_asked/differently/changed_me/none) `has_note` `days_open` | 标记回应或交托（详情页） |
| `prayer_reopen` | `from`(answered/entrusted) | 重新为它祷告 |
| `prayer_delete` | `status` | 删除（写墓碑） |
| `prayer_checkin` | `choice`(continue/answered/entrusted/dismiss) `round`(checkIns 长度) | 回访卡上的操作 |
| `prayer_journal_open` | `from`(profile/flow/mood/deeplink/home/guide) | 进入「我的祷告」页；`home` = 首页卡片，`guide` = 引导气泡的「去看看」（2026-09-28） |
| `home_nav_tap` | `target: 'prayer_journal'` | 首页「我的祷告」卡片被点（与其他首页卡片同一事件） |

## 3a. KJV False Friends（两副牌，2026-09-24）

事件 `card_view` / `card_quiz_answered`（2026-10-02 前叫 `quiz_answered`，与圣经 Quiz 撞名）/ `explanation_opened` / `card_completed {total_ms, cards_completed}` / `card_abandoned` / `deck_completed` 全部带 `deck`（`kjv-false-friends` / `kjv-false-friends-2`，两副牌的区分键）、`deck_version`（内容版本，两副共用 "2.0"）、`card_id`、`install_id`。`card_view` 另带 `entry`：`sequence`（顺序进入）| `index`（索引页点开）| `cross_link`（跨牌组链接）| `related`（同牌组相关词）| `review`（复看已完成的卡）。`deck_completed` 按牌组触发。`deep_note_opened` 和 `deck_progress` 已删（2026-10-02）：三者在同一次点击里一起发（88/88/88），牌组累计数现在是 `card_completed.cards_completed`。

## 3b. 心情打卡 / 心情经文

| 事件 | 参数 |
| --- | --- |
| `mood_check_in` | `mood`, `backfill`, `hasNote`, `edit` |
| `mood_verse_view` | `mood`, `verse_id`（如 `anxious-011`，跨语言不变）, `version`（她读的版本 id）, `deck_pos`（本副中的位置索引，跳过死卡后会跳号；兜底为 -1）, `deck_gen`（第几副，0 = 首副 core 优先）, `fallback`（离线时展示的打包经文） |
| `mood_verse_topic_click` | `mood`, `verse_id`, `topic`（Topics 页 id） |
| `mood_verse_pray_tap` | `mood`, `verse_id` | 经文页的「现在祷告」（2026-10-02）：当下该做的祷告还没做时才出现，关掉 sheet 后打开祷告流程 |

冷启动 loading 页广告（2026-09-24）：`launch_ad` `{ ad: shown|skipped }`，与 ≥15 分钟回归的 `resume_replay` 同构。

## 4. Quiz / 奖励

| 事件 | 参数 |
| --- | --- |
| `quiz_set_start` | `set_index`（首页入口额外带 `source: 'home'`） |
| `quiz_question_answered` | `set_index`, `round`, `qid`, `correct`(0/1) | 每答一题（2026-10-02，补 §9 缺口）：在 updater 之外、按当前会话记，key 去重防双击 |
| `quiz_retry_round` | `set_index`, `round` |
| `quiz_set_complete` | `set_index`, `first_pass_wrong`, `perfect` |
| `quiz_draw_earned` | `completed_sets` |
| `card_collect` | `card_id`, `card_theme` |
| `card_open` | `card_id`, `card_theme`, `source` |
| `card_like` | `card_id`, `card_theme`, `source` — **只记「点赞」，取消不发任何事件** |
| `quiz_promo_shown` / `quiz_promo_tap` | `completed_sets` |
| `quiz_bank_fetch` | `ok`, `lang`, `count` 或 `reason`（`bad_payload` / `http_<code>` / 异常名） |
| `quiz_session_dropped_bank_drift` | `set_index` |

两条运维用的：`quiz_bank_fetch` 是**排查 CDN 题库问题的唯一线索**——版本不符导致答题卡
静默消失时，它是唯一会响的东西。`quiz_session_dropped_bank_drift` 记录题库更新把进行中
的一组作废了。

`card_like` 只记正向：取消点赞**不该产生任何信号**。代价是生涯 `card_like` 数会大于
当前被赞的卡数——两个数衡量的是不同的东西，都对。

---

## 5. 账号 / 付费 / 成就

| 事件 | 参数 |
| --- | --- |
| `login` | `method` |
| `sign_up` | `method`, `prompt_source` |
| `login_prompt_shown` | `trigger` |
| `account_delete` | — |
| `iap_purchase` / `iap_pending` / `iap_restore` | `product_id` |
| `iap_error` | `code` |
| `iap_timeout` | `product_id` |
| `iap_unhandled_state` | `product_id`, `state` |
| `iap_entitlement_lapsed` | — |
| `unlock_achievement` | `achievement_id`, `rarity`, `category` |
| `remove_ads_prompt` | `active_days`, `repeat` |
| `paywall_buy_tap` | `plan`, `source`(screen/trial) | RemoveAdsScreen 的购买点击（2026-10-02）；onboarding 内的是 `onboarding_paywall_buy_tap` |

---

## 6. 用 GA4 保留事件名的地方

这几个**故意**用 Google 的标准名，因为 GA4 对它们有内置报表和转化位：

`login` · `sign_up` · `search` · `select_item` · `select_content` · `share` ·
`unlock_achievement` · `ad_impression`

- `search` — `{search_term, content_type:'plan', lang, result_count}`
- `select_item` — `{item_list_name:'plan_search', item_id, search_term, rank, result_count}`
- `select_content` — `{content_type:'plan', item_id}`
- `share` — 四种内容共用一个事件，靠 `content_type` 区分：`verse` / `achievement` /
  `mystery_card`，`method` 区分系统分享面板 / 存相册 / 具体 app

另有三个搜索自定义事件：`plan_search_open {entry}`、`plan_search_no_results
{search_term, query_len, lang}`、`plan_search_suggestion_tap {topic}`。

---

## 7. 广告 —— 最复杂的一块

分两层：**投放诊断**（我们自己看的）和**收入回传**（Google Ads 拿去优化的）。

### 7.1 诊断事件

| 事件 | 参数 | 何时 |
| --- | --- | --- |
| `notification_tap` | `slot`(morning/evening/verse/plan/unknown)，`dest`(morning/evening/makeup_morning/makeup_evening/tabs/none)，Notifee 路径另带 `src`(cold/fg/bg_action/bg_resume) | 用户点了一条通知。`dest` 是路由器（`navigation/notifRoute`）的裁决：固定提醒按**送达日**开那天的祷告（隔天点 = 补做），整点经文横幅按**点击时刻**开当下该做的祷告、已做则回首页（2026-10-01） |
| `ads_route` | `region`, `path` | 决定走哪条广告路径 |
| `ad_loaded` | `path`(simple) | 全球简单路径的插页 **加载成功**（面包屑，非指标）。2026-09-28 的 iOS 全员崩溃发生在 `ads_route preload` 之后 7–10 s、中间无任何日志，从此把加载结果也写进 Crashlytics 日志，下一次报告能看出广告响应是否已到（2026-09-30） |
| `ad_load_failed` | `path`(simple)，`code`，`retry_s`（下一次重试的秒数，2026-10-07 起） | 同上路径的插页 **加载失败**（同一 ERROR 事件在 `showing` 为真时是"呈现被拒"，走 `ad_show_failed`） |
| `ads_init_timeout` | `step` | 初始化超时 |
| `ads_adapters` | `ready`, `total`, `detail` | 中介适配器就绪情况 |
| `ad_request` / `us_ad_request` | `unit`, `kind`(probe/primary/**explore**), `floor`（US 路径带 `unit_idx`, `established`, `win_lo/hi`） | 发起请求。`explore` = 主层上一档的上探请求（v1.1，2026-10-02），每 20 s 一次 |
| `ad_breaker` | `unit`, `kind`, `strikes`；`kind=explore` 另带 `cooldown_min` | 某个单元连续无填充被熔断；上探层不熔断整日，而是冷却 5/15/45/60 分钟后再试 |
| `ad_tier_promote` | `from`, `to`, `floor`, `rate`(%), `n` | 比价晋级：上探档最近 n 次请求填充率 ≥ 50%（n ≥ 4）→ 它成为主层，再往上探一档（v1.1） |
| `ad_day_anchor` | `unit`, `result`(fill/cooldown/promoted/expired) | 新一天的第一次上探锚在**昨日峰值 × 1.5** 对应的档位；这条记录该档位的结局（v1.1，2026-10-02） |
| `ad_show_failed` | `path`(simple/onboarding/us/engine)，US/engine 另带 `placement` 与 `unit_idx`/`unit` | `show()` 之后系统拒绝呈现（iOS 上全屏路由正在收起、Android `onAdFailedToShow`）：广告作废、重新填充，`showing` 与可见标记同时复位（2026-09-28）。这条出现说明某个调用点在页面切换中途请求了展示 |
| `ad_impression_custom` | `format`, `placement`, `unit`, `floor`, `value`, `currency`, `precision`；**安装首广告**改带 `value_omitted: 'first_open_ad'`、无 value | Android 在 paid 回调发（买量侧追踪点）；iOS 在展示时发、无 value |
| `ad_paid` | `value`, `ecpm`, `currency`, `unit_idx`, `precision` | 付费回调 |
| `ad_config_fetch` | `ok`, `v`, `ltv_currencies` 或 `reason` | 远程配置拉取 |

`ad_impression_custom` 和保留名 `ad_impression` **是两个不同的东西**，不要混。
量口径要用 `ad_impression_custom`＋`placement` 维度，不要数点击次数。
**价值口径注意**（业主 2026-08-13）：每个安装首次展示的广告，`ad_impression_custom` 刻意
**不带 value** —— 所以用这个事件求和的收入 ≈ 真实收入 − 全部新装机首广告。对账时保留
事件 `ad_impression` / `Total_Ads_Revenue_001` 才是全量真钱。

### 7.2 收入回传（`src/services/adRevenue.ts`）

事件名来自 `src/constants/adRevenueConfig.ts` 的常量，**Google Ads 按精确字符串匹配，
永远不要「整理」这些名字**：

| 常量 | 实际事件名 | 逻辑 |
| --- | --- | --- |
| `AD_IMPRESSION_EVENT` | `ad_impression` | 每次展示一条，**零收入也发**——展示确实发生了。参数键由 Firebase/Google Ads 固定 |
| `TOTAL_ADS_REVENUE_EVENT` | `Total_Ads_Revenue_001` | 收入按固定 step 切片，攒够一个 step 发一条，余数留在 `carry` 里 |
| `AD_LTV_EVENT_NAME[tier]` | `AdLTV_OneDay_Top50Percent` / `Top30` / `Top20` / `Top10` | 当日累计收入首次越过阈值时触发，**每档每天最多一次** |

三个细节，都是踩过坑写下来的：

1. **货币必须三处一致**——事件标签、step 查表、阈值查表。曾经事件标为 `HKD` 而阈值按
   `''` 查，结果 SDK 返回空币种时所有 AdLTV 档位静默失效。也**绝不能**默认 `USD`，
   那会把数值放大约 7.8 倍。
2. **`ad_revenue_step_overflow`** 是安全阀：配置错误导致 step 过小时，余数会在**之后
   每一次展示**都重新触发上限——那是全用户级别的无界事件洪水。触发时直接清空 `carry`
   并发这条事件留痕。
3. **浮点 epsilon**：`0.1+0.1+0.1 = 0.30000000000000004`，反向也会差一点点。阈值比较
   带 `1e-9` 的松弛，否则当天最后一次展示可能永久丢掉一个档位。

---

## 8. User properties（cohort 维度）

设一次，之后**每个事件**都自动带上。BigQuery 里做分群全靠这些。

| 属性 | 值 | 设置点 |
| --- | --- | --- |
| `app_language` | 界面语言 | `UILanguageContext`，语言变化时 |
| `is_signed_up` | `yes` | `AuthContext`，注册成功 |
| `ads_removed` | `on`/`off` | `ads.ts`，付费去广告的人群 |
| `notif_enabled` | `on`/`off` | 任一提醒开启即 on |
| `does_both_slots` | `yes`/`no` | 早晚祷告都做过 |
| `prayer_streak_bucket` | 分桶 | 连续天数区间 |
| `has_started_plan` | `yes`/`no` | 开过任意读经计划 |
| `prayer_audio_user` | `yes` | 用过祷告音频 |
| `bible_guide_seen` | `yes` | 看过圣经引导 |
| `ob_goal` / `ob_age_range` / `ob_bible_level` / `ob_time_commitment` / `ob_topics_count` / `ob_notifications` | 引导答案 | `OnboardingFlow` 完成时，**只写答过的项** |

Firebase 的硬限制：属性名 ≤24 字符，字符串值 ≤36 字符。

---

## 8b. 稳定性恢复（2026-09-29）

| 事件 / 键 | 参数 | 何时 |
|---|---|---|
| `mount_race_recovered` | `n`（上次启动以来的次数） | Android 原生「挂载竞争守卫」（`modules/expo-overlay-cards/.../MountRaceGuard.kt`）把 Fabric 的 `Unable to find viewState for tag` 致命异常改成了记录 + 重启，JS 在下次启动时读计数上报。它和 `js_fatal_recovered` 一样：数字上升 = 有 bug 要修，不是成功 |
| Crashlytics 键 `mount_race_recovered` / `mount_race_loop` / `mount_race_recovered_prev` | — | 守卫记录的非致命异常带 `mount_race_recovered=1`；10 分钟内第三次改为真崩溃并带 `mount_race_loop=1`；`_prev` 是 JS 启动时写的上次计数。守卫还把 Fabric 的软异常（缺视图的 remove/delete）写进 Crashlytics 日志流，作为下一次致命异常的面包屑 |

## 9. 已知缺口

不是 bug，是当前埋点覆盖不到的问题——想回答这些问题需要先补埋点。

- ~~祷告流内部的流失~~ → `prayer_start` + `prayer_page_view`（2026-10-02）。
- ~~读经计划的 start~~ → `plan_start`（2026-10-02）。
- ~~Quiz 没有单题事件~~ → `quiz_question_answered`（2026-10-02）。
- **`quiz_retry_round` 不带答错了哪几题**，只有 `round`。
- 若干事件参数为空：`account_delete`、`iap_restore`、`iap_entitlement_lapsed`、
  `verse_save`、`tour_home_start/finish`、`bible_guide_books_used`。发生了但没有上下文。
