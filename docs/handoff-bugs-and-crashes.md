# HerBible — Bug / Crash 交接文档（截至 2026-10-08）

给接手的工程师或 AI 看的导航：每一条写**现象 → 根因 → 修法 → 状态 → 怎么验证 → 代码位置**。
更深的证据链在 `docs/dev-guide.md` §12（崩溃分析）和 §13（错误台账），本文只做索引，不重复推导。

## 0. 先知道的背景

- 技术栈：React Native 0.81.5 + Expo SDK 54，Hermes，新架构（Fabric）。Android 目录和 iOS 目录都是 prebuild 产物（gitignore），原生改动只能走 `plugins/with*.js` 或 `modules/` 下的本地 Expo 模块。
- 广告有三条互不相干的路径：**Android** = `services/adEngine.ts`（多单元阶梯引擎，spec v1.1）；**iOS 美区** = `services/usInterstitial.ts`（底价阶梯控制器）；**iOS 非美区** = `services/ads.ts` 里的"简单路径"（单一单元预载）。查 iOS 广告问题先确认用户在哪条路径（`ads_route` 事件的 `path`）。
- 每次导航会往 Crashlytics 写 `last_screen`；广告展示期间有 `ad_up`。RN 内部崩溃没有 App 帧，这两个 key 是唯一的归因线索。
- 门禁：`npx tsc --noEmit`、`npx jest`、`node scripts/i18n_audit.mjs`，红的不提交。

## 1. Android 崩溃 / ANR

| # | 现象 | 根因 | 修法 | 状态 |
|---|---|---|---|---|
| A1 | `RetryableMountingLayerException: Unable to find viewState for tag N`（`SurfaceMountingManager.addViewAt`），30 天 45 用户，几乎全是新用户首页引导期间、低端机 | RN Fabric 渲染器内部竞争：批量挂载指令要插入的子视图的 ViewState 已被删除；reanimated 的 `entering/exiting` 布局动画改写挂载事务，是最大的触发源 | ① 全库禁用 `exiting=`，`entering=` 只能走 `utils/safeEntering`（Android 空操作）；② `patches/react-native-reanimated+4.1.7.patch` 回移上游 #8083 + #9649 守卫 + 空闲快速路径；③ `modules/expo-overlay-cards/.../MountRaceGuard.kt`：Expo 的 `ReactNativeHostHandler` 在宿主销毁前接住**仅这一族**异常，记 Crashlytics 非致命（key `mount_race_recovered`），重启启动 Activity，10 分钟内最多 2 次 | 守卫随 1.7.3+ 出厂；发布后看 `mount_race_recovered` 计数 |
| A2 | 1.7.3 vc51 **每次启动必崩**：`Unable to instantiate application … NullPointerException`（Play 预发布报告发现） | A1 的守卫交接时 `OverlayCardsPackage.createReactNativeHostHandlers` 读了 `context.applicationContext`；Expo 在 `MainApplication.<init>` 里、`attachBaseContext` 之前就构造这些 handler，此时 base context 为 null | 构造函数只存 Context、什么都不碰，所有 Context 调用放回调里（233706a） | vc51 从未 rollout；vc52/vc53 已修。规则：进程启动路径上的原生代码，先本地 release 包 + 模拟器启动回执，再打商店包 |
| A3 | `OverlayCardService$Companion.ensure` → `ForegroundServiceDidNotStartInTimeException`（Android 13，77% 后台） | `ensure()` 对已在运行的服务再次 `startForegroundService()`，而服务没有在每次 start 时 `startForeground()` | 每次 `onStartCommand` 都 `startForeground`；`ensure` 发现服务已运行就跳过（41d04ce） | 已修（1.7.3+） |
| A4 | `IllegalStateException: targetPackageName is null`，`HsdpShimActivity` | Google Play 的 `hsdp` 库（`play-services-ads` 传递依赖）在 `onAttachedToWindow` 校验缺失的 intent extra 并抛出；最新 GMA 仍带同样代码，没有升级出口 | `plugins/withHsdpCrashGuard.js`：`ActivityLifecycleCallbacks` 在 `onActivityCreated` 时对"extra 为空的 shim"直接 `finish()` | 已修（≥ build 36）；升级 hsdp 时重跑 javap 检查 |
| A5 | `OutOfMemoryError` in `RNWidget.drawViewToBitmap`（桌面小组件） | `react-native-android-widget` 用 ARGB_8888 画整棵视图树，`Bitmap.createBitmap` 无保护，入口只 catch `Exception`，OOM 是 `Error` 直接逃逸 | `patches/react-native-android-widget+0.20.3.patch`：OOM 时半分辨率重试，再失败转成受检异常 | 已修（1.4.2+） |
| A6 | `NullPointerException` in `ViewGroup.dispatchVisibilityChanged`（Activity stop 时） | 可见性遍历过程中有子视图被移除——reanimated `NodesManager.onEventDispatch` 对每个 RN 事件同步 `performOperations()`，遍历中触发的 `topSelectionChange` 事件把挂载刷进了遍历 | 补丁里的 NodesManager "绘制阶段策略"：事件路径上不再同步刷挂载 | 已修（≤ 1.6.2 的问题） |
| A7 | JS `Maximum update depth exceeded`，从 RN Animated 的完成回调抛出 | Animated 只是信使；真正的更新风暴（50 次连续提交各带待处理更新）来源未命名，两遍 AST 扫描没找到渲染期 setState | `services/renderStorm.ts` + `services/crashDiagnostics.ts`：下次发生时在崩溃上盖 `render_storm_3s`（最忙组件） | **仍在观察**，看该 key |
| A8 | `useAudioPlayerStatus` 在渲染期读原生 getter，已释放的 player 抛错进边界（`PlayingProbe`） | 原生读取放在了 render 里 | 原生读取进 effect + try/catch | 已修（≤ 1.6.3） |
| A9 | SoLoader "couldn't find DSO: libreactnative.so" | 安装完整性（ABI 分包缺失 / 侧载 / 备份恢复），不是代码 | 无 | 忽略，但别误判为代码问题 |
| A10 | ANR：冷启动锁护航（WebView/Display 全局锁，4 方互等，低端机 >5 s） | 首个 fetch 经 `ForwardingCookieHandler → CookieManager.getInstance` 触发 WebView provider 加载；GMA init、UMP 的 `getDefaultUserAgent`、主线程布局一起等 | `plugins/withCookieWarmup.js`：实现 `CookieJarContainer` 的"无 cookie" jar 注入 OkHttp 工厂（**不能用 `CookieJar.NO_COOKIES`**，Fresco/ExpoFetch 会做未检查强转而崩）；WebView 预热线程；Android 广告 init 延后到交互稳定后 6 s（安装当天豁免） | 已修（1.4.2+）；Play vitals 是 28 天滚动窗口，不会隔夜下降 |
| A11 | ANR：启动时 `initIap()` 在主线程同步构建 `OpenIapModule`，绑定 Play Billing | expo-iap 的原生模块惰性初始化落在主线程 | IAP 初始化延后到启动遮罩消失后 10 s；`InteractionManager.runAfterInteractions` 不保护原生主线程跳转 | 已修（1.2.x+） |
| A12 | ANR：`libhwui setStopped`、worklets 在 armv7 弱机上序列化 | 设备/驱动与 32 位弱机的 reanimated 序列化 | 无可修；记录在案 | 观察 |

## 2. iOS 崩溃 / 广告

| # | 现象 | 根因 | 修法 | 状态 |
|---|---|---|---|---|
| I1 | 2026-09-28 17:56–19:47（PDT）**每个 iOS 用户各崩一次**（20/20），`-[__NSDictionaryM setObject:forKeyedSubscript:]: key cannot be nil`，堆栈只有 CoreFoundation/libobjc/libdispatch | 某个二进制 SDK 在串行队列的 block 里向字典写 nil key；block 自身帧被尾调用抹掉，20 份报告无一帧指向库。专家反汇编**排除了 GMA SDK 本身**（465/466 处为普通调用，唯一尾调用有 nil 检查），Vungle/Meta/UMP/Firebase Analytics/RNGMA/RNFB/notifee 也排除；最可能是广告素材驱动的 Apple 框架（WebKit/JSC/AVFoundation）或 FBSDK。两小时后自愈，AdMob 无配置变更，Android 无异常 | `modules/nil-key-guard/ios/HBNilKeyGuard.m`：ObjC `+load` 在 `main()` 前守住 `__NSDictionaryM` / `__NSCFDictionary` / `NSMutableDictionary` 的 `setObject:forKeyedSubscript:`、`setObject:forKey:`、`removeObjectForKey:`，nil key 跳过写入并记 Crashlytics **非致命**，自定义 key `nil_key_queue` = 派发队列名（下次直接点名 SDK） | 随 1.7.5（build 45）出厂；发布后查 Crashlytics → Non-fatals → `HBNilKeyGuard` 的 `nil_key_queue` |
| I2 | 1.7.0 (39) `NSInternalInconsistencyException` in `UIPageViewController`：祷告流程 Amen 时 pager 在上一次滑动未结束时卸载 | `react-native-pager-view` 6.9.1 在 `unmountChildComponentView:` 里同步 `setViewControllers:` | `patches/react-native-pager-view+6.9.1.patch`：拖拽/减速中跳过重定位、索引越界检查、`@try` 包 UIKit 调用 | 已修；升级时保留补丁直到上游有守卫 |
| I3 | 广告"刚打开就被杀掉"/"播到一半被杀" | iOS 从**最顶层已呈现的控制器**呈现插页。① 从 `fullScreenModal` 屏幕呈现后同一 tick `popToTop()`，连同广告一起 dismiss；② RN `<Modal>` 也是呈现控制器，从它上面呈现的广告随它关闭（分享面板回来自己关掉） | ① 需要离开当前屏的调用点改为 `showInterstitialAfterNavigation`：先导航，`runAfterInteractions` + 500 ms 后再呈现；② `presenterBlockedBySheet`：有 sheet 打开时把展示机会"停靠" 8 s，sheet 关了再呈现，否则放弃（所有 sheet 通过 `useSheetSurface` 登记） | 已修（1.7.3+） |
| I4 | 广告视频播到一半卡住；朗读时广告"默认静音" | 一个进程只有一个 `AVAudioSession`：我们的朗读/祷告音乐在广告底下继续播；expo-audio 在任一暂停/播完后 100 ms `setActive(false)`，每次切音频模式又重写 session，正好打在广告的播放器上。静音是 GMA 自己把 session 设成 Ambient/SoloAmbient（遵守静音拨键），而我们的朗读是 Playback | `services/adAudio.ts`：广告可见标记升起时暂停所有注册的播放器，关闭后只恢复原本在播的；`services/audioSession.ts` 广告期间推迟模式写入。**与 mediation 适配器无关**（Meta 适配器自 07-26 起是 enabled: true，别只看插件表前 80 行） | 已修（1.7.3+） |
| I5 | 页面跳转时黑屏、点不动 | ① 提示协调器在 `onStateChange`（原生转场**开始**）同一 tick 授予 RN Modal，UIKit 拒绝"呈现中再呈现"；② 徽章解锁 Modal 在入场动画前是全黑；③ `show()` 之后被拒绝的呈现以 ERROR 而非 CLOSED 到达 JS，三条广告路径都没复位 `showing`，整天无广告 + 可见标记撒谎 45 s | 协调器 500 ms 路由稳定期（`promptSurface.ROUTE_SETTLE_MS`）；徽章 Modal 外层先铺渐变底；show 后 ERROR 复位三条路径 | 已修（1.7.3+）；"黑屏"本体是否还有 SDK 侧黑广告未证实，若再现请问：平台/build、45 s 后是否自愈、状态栏是否可见 |
| I6 | **非美区 iPhone 一条广告都没有**（希腊，1.7.3+） | 简单路径**一个会话只请求一次**：加载失败的 ERROR 分支把 `loaded=false` 后直接返回，所有重新请求入口（回前台、展示机会）都只在"广告对象不存在"时才预载。首次请求（同意书/ATT 刚结束、网络抖动、无填充）一失败就整个会话哑掉。从 2026-06-04 第一版插页就这样；Android 引擎和美区控制器各有重试 | `services/ads.ts`：同一时间一个请求在飞；失败后 10/20/40/60 s（±15%）退避重试（`simpleLoadRetryDelayMs`，纯函数有测试）；回前台或展示机会时无在飞请求就立刻再问；去广告清掉计时器；`ad_load_failed` 带 `retry_s` | **已提交（dd075d9），不在 build 45，等下一次 iOS 打包** |

## 3. 逻辑类 bug（不崩溃但影响数据/体验）

| # | 现象 | 根因 | 修法 |
|---|---|---|---|
| L1 | 点整点经文横幅进 App 后走的是**晚祷**（下午 15:32），半天就点亮火苗 | 横幅按小时硬编码祷告类别（15:00 后算 night），而 App 自己的"晚上"从 18:00 开始；固定提醒也不区分送达日（iOS 通知中心留着昨晚的） | `state/prayerClock`（全 App 唯一的 18:00 边界）+ `navigation/notifRoute`（纯函数，16 个测试）：经文横幅按**点击时刻**开当下该做的祷告、已做则回首页；固定提醒按**送达日**开那天的祷告，隔天点 = 补做（`makeupYmd`）；Activity 把完成日晚于归属日的祷告标为"补做于 …" |
| L2 | 心情页"You've completed **9** check-ins"数字顶部被切 | 24 px 行的 `lineHeight: 32` 被行内 36 px 数字继承；两端都把固定行高锚在下缘、从上面溢出 | 父级行高 40（≥ 字顶 0.716 em + 下伸 0.274 em）；行内不要单独设 lineHeight |
| L3 | zh-Hans 读者看不到 Listen 按钮和迷你播放器（1.6.4） | 新版本表把 zh-Hans 标成 `audio: false`（没有真人朗读集），而旧 TTS 集一直在 CDN 上 | 按 CDN 实际有无派生并用测试钉住（`__tests__/editions.test.ts`） |
| L4 | Android 时间显示成 UTC（09:14 显示 4:14 PM） | FormatJS DateTimeFormat polyfill 默认 UTC，还替换了 `Date#toLocaleTimeString` | `i18n/nativeTimeZone` 在 polyfill 之前读设备时区并 `__setDefaultTimeZone`；时间格式化一律走 polyfill 后的 Intl |
| L5 | de/fr 诗篇定位差一节 | 把版本（edition）节号当成 `focus` 传给 BibleScreen，它自己还会做规范→版本转换 | `focus` 永远是 KJV 规范节号 |
| L6 | 自选头像下次启动变空 | 持久化了 picker 的**绝对**缓存路径，iOS 清缓存/更新后失效 | 复制到 `Documents/avatar/`，只存文件名，读时重建 URI，加载失败回退到首字母（`services/avatarStore`） |
| L7 | 评分弹窗"Yes"没反应 | 吞掉的 rejection + `markYes()` 先于交接永久静默 + Play `launchReviewFlow` 的解析时机 | 三处分别修（见台账） |
| L8 | 整个提示系统"靠运气"工作 | `setPromptRoute` 只由 `onStateChange` 喂，RN Navigation 首次挂载不触发 | `onReady` 也播种 |
| L9 | 两个新的 nudge host 刚授予就释放了槽位 | effect 依赖写了 `[eligible, coord]`，coord 的值随 activeId 变化 | 依赖只写稳定的东西 |
| L10 | 补祷照片卡在宽屏手机上显得窄 | `PromoCard` 上限 320 | 上限 384，仍 `min(cap, winW − 40)` |

## 4. 怎么观测（下次出事先看这些）

- Crashlytics 自定义 key：`last_screen`（每次导航）、`ad_up`（广告展示中的 placement）、`nil_key_queue`（I1 护盾点名的队列）、`mount_race_recovered` / `mount_race_loop`（A1 守卫）、`notif_schedule_fail`（提醒排程失败）、`render_storm_3s`（A7）。
- 广告漏斗事件（`docs/analytics-events.md` 有全表）：`ump_consent{status,can_request}` → `ads_held_for_consent` → `ads_adapters{total,ready,detail}` → `ads_route{path}` → `ad_request`/`ad_loaded`/`ad_load_failed{code,retry_s}` → `ad_show_failed`/`ad_show_died` → `ad_impression_custom`。Android 阶梯另有 `ad_breaker`、`ad_tier_promote`、`ad_day_anchor`。
- 通知：`notification_tap{slot,dest}`，`dest` 是路由器的裁决（morning/evening/makeup_*/tabs/none）。
- 2026-10-02 的 28 天 GA4 基线：`ads_route` 4,688 用户、`ad_impression_custom` 3,918 用户、`ads_held_for_consent` 20 用户、`ads_init_timeout` 1,244 用户（委内瑞拉/古巴等慢网国家为主）、`iap_restore` 30、`iap_purchase` 32。
- AdMob 控制台后台有一条 **"Payments issue — Action required"**（AdSense 香港账户），详情在内嵌页面，需要账号主人自己点 Fix it。

## 5. 必须守住的规则（从这些事故里来的）

1. `exiting=` 全禁；`entering=` 只走 `safeEntering`。入场动画用 shared value。
2. 进程启动路径上的原生代码（`Package`、`ReactNativeHostHandler`、`Application` 构造期）：先本地 release 包在模拟器启动 + logcat 无 FATAL，再打商店包。Play 预发布报告太晚。
3. iOS 呈现广告：先导航、转场稳定后再呈现；有 sheet 打开时不呈现。
4. 一个进程一个音频会话：广告期间 App 自己的声音必须停；任何新播放器都要注册 `useAdAudioPause`。
5. 任何会失败的请求路径，**每一个错误分支**都要重新请求或排程重试（退避 + 抖动，同一时间一个在飞）。单次请求 = 整个会话的停摆。
6. 一台设备报"完全没有"时，先翻该路径的 ERROR 分支，再去查后台/怪设备。
7. 读配置表要读完整（Meta 适配器那次只 grep 了前 80 行）。
8. 包装脚本的退出码不是构建结论——grep 构建系统自己的 `BUILD FAILED`。
9. 原生读取不进 render；共享 provider 的安全论证要覆盖**所有**消费者（cookie jar 那次）。
10. 不要持久化绝对沙盒路径；`focus` 永远是规范节号；i18n key 的含义是它的上下文不是英文单词。

## 6. 现状与待办（2026-10-08）

- 商店：Play 已发布 1.7.5 (vc53)；iOS 1.7.5 (build 45) 已提审。两者基线提交 `f985e68`，已拆包核实含 I1 护盾、A1/A2/A3 修复、Liftoff/Meta 适配器类、最新 JS。
- 已提交未打包：I6（iOS 非美区加载重试，dd075d9）。**下一次 iOS 打包务必带上。**
- 待观察：I1 的 `nil_key_queue`、A1 的 `mount_race_recovered`、A7 的 `render_storm_3s`、广告阶梯的 `ad_tier_promote`/`ad_day_anchor`。
- 账号主人待办：AdMob 付款问题；Liftoff / Meta 的 **iOS** 单元（后台按平台分建，再配 AdMob iOS mediation group）；I5 的黑屏复现问题三问；`~/HerBibleApp-hotfix-1.6.3` 工作树有 3 个未合并提交 + 1 处未提交改动，是否保留。
- 已知偶发：`__tests__/moodVerses.test.ts` 的随机牌组测试已改成确定性（2026-10-02）；若再见到 jest 偶发失败，先单独重跑再怀疑代码。
