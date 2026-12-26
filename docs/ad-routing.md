# Her Bible 广告规则与瀑布流实施总规范（v1.10.3 线上实装版）

> **状态**：100% 对照 `v1.10.3`（HEAD `57155a0`）线上源码与 AdMob 后台实时配置逐行核对，最后更新于 **2026-12-20**。  
> **定位**：既是 Her Bible 当前双端广告系统的**唯一事实文档（Single Source of Truth）**，也是**新 App 接入插页广告 + 分区瀑布流 + AdMob OPMC/HMO + 官方 Preloading API + 生命周期频控 + 买量归因**的标准复用蓝图。
>
> **线上实装广告格式**：仅 **Interstitial（插页，双端）** + **App Open（开屏，仅 Android，兜底回退插页）**；当前无 Banner、无激励视频。

---

## 目录

1. [架构总览与双端差异](#1-架构总览与双端差异)
2. [SDK 版本、初始化与 UMP/ATT 隐私时序](#2-sdk-版本初始化与-umpatt-隐私时序)
3. [全量广告单元与 AdMob 后台中介（OPMC + HMO）配置](#3-全量广告单元与-admob-后台中介opmc--hmo配置)
4. [Android 插页请求引擎与三区瀑布流（Spec v1.1）](#4-android-插页请求引擎与三区瀑布流spec-v11)
5. [iOS 插页请求策略（美区 26 层滑窗 + 非美 5 层自适应步降）](#5-ios-插页请求策略美区-26-层滑窗--非美-5-层自适应步降)
6. [AdMob 官方 Preloading API 与 Android App Open 开屏](#6-admob-官方-preloading-api-与-android-app-open-开屏)
7. [展示触发、首日 Amen 闸门与分日频控体系](#7-展示触发首日-amen-闸门与分日频控体系)
8. [收入归因（ILAR）与买量埋点口径](#8-收入归因ilar与买量埋点口径)
9. [新 App 复用实施清单与生产避坑指南](#9-新-app-复用实施清单与生产避坑指南)
10. [核心代码文件索引](#10-核心代码文件索引)

---

## 1. 架构总览与双端差异

广告系统严格解耦为 **四层**，新 App 复用时建议保持完全相同的边界：

```mermaid
flowchart TD
    A["1. 启动与隐私层<br/>App.tsx + ads.ts + att.ts<br/>UMP(GDPR) → ATT(iOS) → mobileAds.initialize()"] --> B["2. 请求与缓存层（按平台/地区分叉）"]
    B --> B1["Android: adEngine.ts (Spec v1.1 三区阶梯)<br/>+ appOpenAd.ts (4档开屏)<br/>+ adPreloader.ts (Next-Gen 官方缓冲池 ≤4)"]
    B --> B2["iOS US: usInterstitial.ts (26层滑窗)<br/>+ onboarding 单元 + adPreloader.ts (缓冲池 ≤3)"]
    B --> B3["iOS 非美: ads.ts (WW 5层自适应步降)<br/>+ onboarding 单元 + adPreloader.ts (缓冲池 ≤3)"]
    C["3. 展示触发与频控层（双端全球统一）<br/>adFrequency.ts + adPacing.ts + 各业务页<br/>首日 Amen 闸门 / 分日冷却 / 17个点位 / 护栏"] --> D["maybeShowInterstitial() / showInterstitialAfterNavigation()"]
    B1 --> D
    B2 --> D
    B3 --> D
    D --> E["4. 收入归因与稳定性层<br/>adRevenue.ts + adValueStore.ts + adAudio.ts + adWatchdog.ts"]
```

### 双端核心差异一览

| 维度 | Android（生产 `v1.10.3`） | iOS（生产 `v1.10.2+`） |
| --- | --- | --- |
| **原生 GMA SDK** | **GMA Next-Gen SDK `1.7.0`**（`androidSdk: "nextgen"`）+ UMP `4.0.0` | **Google-Mobile-Ads-SDK `13.13.0`** + UMP `3.1.0`（最低部署 `iOS 15.1`） |
| **RN 封装库** | `react-native-google-mobile-ads@17.6.1` | `react-native-google-mobile-ads@17.6.1` |
| **地区识别** | 四级降级（Edge IP → `Intl` → `NativeModules` → US 时区）分 **`US` / `T2` / `WW`** | 同源 `deviceRegion()`，分 **`US` / 非美** |
| **主插页引擎** | `adEngine.ts`（Spec v1.1：三区 72 档阶梯 + 上探比价 + 跨日锚点 + 反瀑布流抖动） | **US**：`usInterstitial.ts`（26 层双档滑窗）<br/>**非美**：`ads.ts`（WW 5 层自适应步降） |
| **开屏广告** | **App Open 4 档**（`HB_appopen_001..004`），无填充无缝回退插页 | 无独立 App Open，冷/热启动直接走插页 |
| **官方 Preloading API** | `AppOpenAdPreloader`（2 槽）+ `InterstitialAdPreloader`（2 槽）= **上限 4 槽** | `GADInterstitialAdPreloader`：兜底池（2 槽）+ 首展池（1 槽，首 Amen 后销毁）= **上限 3 槽** |
| **中介适配器** | Liftoff (`7.8.1.0`) + **InMobi (`11.6.0.0`，随 `1.10.4+` 生效)** + Meta (`6.22.1.0`)，排除经典 `play-services-ads` | Liftoff (`7.8.0.0`) + **InMobi (`11.5.0.0`，CocoaPods trunk 最新，随 `1.10.4+` 生效)** + Meta (`6.22.1.0`)，注入 `FBAdSettings` 与 `-ObjC` |
| **AdMob 后台 OPMC/HMO** | 8 个中介组全接 **InMobi Bidding**；`HB_android_safety_layers` 含 12 档 OPMC (`$10–$200`) + 4 Bidding + **HMO: On** | 3 个中介组（`splash_00` / `splash_ww_00` / `newbie`），各含 **AdMob + InMobi Bidding** + 12 档 OPMC (`$10–$200`) + **HMO: On** |
| **DEV 包单元策略** | **插页坚持用 live 单元**（无 test 阶梯等价物，必须注册 AdMob 测试机）；App Open 用 `TestIds.APP_OPEN` | **全走 `TestIds.INTERSTITIAL`**（阶梯/WW 5 层均受 `!__DEV__` 保护） |
| **跳转展示延迟** | `0ms`（Android 插页为独立 Activity） | `InteractionManager.runAfterInteractions` + **`500ms`**（防 UIKit 转场/弹窗关闭误杀广告） |
| **`ad_impression` 归属** | AdMob↔Firebase 已绑定 → **原生自动发**（远程 `manualAdImpression.android = false`） | AdMob↔Firebase 自 2026-09-06 已绑定 → 远程 `manualAdImpression.ios = false`（内置离线兜底默认 `true`） |
| **`ad_impression_custom`** | **在 `PAID` 回调发**（带真实 `value`；首装第 1 条剔除 `value`） | 传统路径在 `OPENED/show` 发（无 `value`）；Preloader 路径在 `PAID` 发（带 `value`） |

### 地区判定规则（`src/services/deviceRegion.ts`）

所有广告路由与 `AdLTV` 国家阈值**共用同一个同步函数 `deviceRegion()`**，采用 **四级优先级降级**：

1. **边缘 IP 国家码（最优先）**：启动时异步请求 `https://email.everlandapps.com/geo`（Cloudflare `CF-IPCountry`，5s 超时），命中后本地缓存 **7 天**（`geo:country:v1` / `geo:country:at:v1`）。
2. **Hermes `Intl.DateTimeFormat().resolvedOptions().locale`**：React Native 新架构（Bridgeless）下唯一可靠的同步本地源（解析 `_US` / `-GB` 后缀）。
3. **传统 `NativeModules`**：iOS `SettingsManager.settings.AppleLocale/AppleLanguages`、Android `I18nManager.localeIdentifier`。
4. **美国时区兜底**：当设备 locale 为裸 `"en"` 无国家后缀时，若 IANA 时区匹配美国本土/阿拉斯加/夏威夷正则，判为 `'US'`；否则返回 `null`（安全降级至 `WW` / 非美，绝不把低价区误判进高价美区）。

---

## 2. SDK 版本、初始化与 UMP/ATT 隐私时序

### 2.1 原生配置（`app.json` & `plugins/withAdMobMediation.js`）

- **Android App ID**：`ca-app-pub-4656643588243987~3632171552`
- **iOS App ID**：`ca-app-pub-4656643588243987~2208738230`
- **Next-Gen 开关**（`app.json`）：
  ```json
  ["react-native-google-mobile-ads", {
    "androidSdk": "nextgen",
    "androidAppId": "ca-app-pub-4656643588243987~3632171552",
    "iosAppId": "ca-app-pub-4656643588243987~2208738230",
    "skAdNetworkItems": ["... 50+ SKAdNetwork IDs ..."]
  }]
  ```
- **Next-Gen 关键适配规则**（`plugins/withAdMobMediation.js`）：
  - Android 开启 `"androidSdk": "nextgen"` 后，第三方中介适配器（Liftoff、Meta 等）仍会传递依赖经典 `play-services-ads` / `play-services-ads-lite`，必须在 `build.gradle` 对每条适配器显式 `exclude`，防止双 SDK 共存冲突。
  - iOS `Podfile` 在 `post_install` 强制将所有 Pod 与 Resource Bundle 的 `IPHONEOS_DEPLOYMENT_TARGET` 夹紧至 `>= 15.1`（满足 RNGMA v17 + Xcode 要求）。
  - **版本耦合红线**：升级 `react-native-google-mobile-ads` 必须同步核对每个中介适配器版本，否则 Android 会在运行时触发静默 `NoClassDefFoundError`，iOS 会在 `pod install` 失败。

### 2.2 冷启动与隐私授权时序（`App.tsx` + `ads.ts`）

#### Android 时序（防冷启动 ANR + 根治非欧盟 NPA 竞态）

1. 首帧与交互稳定（`InteractionManager.runAfterInteractions`）后再触碰广告栈，避开主线程与 `DisplayManagerGlobal` / `WebViewFactory` 锁竞争。
2. **`+900ms`**：提前预热共享单例 `ensureUmpConsentGathered()`（`AdsConsent.requestInfoUpdate()`，单次超时 **`6s`**；若遇 `null-activity` 或瞬断快速拒绝，间隔 **`800ms`** 立即快重试一次；超时不翻倍）。
3. **`+1800ms`**：调用 `initAds()`（老用户与首装统一 `1800ms`）：
   - 依次有界等待：`checkAdDeathOnLaunch()`（1.5s）→ `initAdRevenue` + `hydrateAdRevenueConfig` + `hydrateFirstAmenGate`（2s）→ 首装同步拉远程 `ad-config.json`（3s，非首装后台静默刷新）。
   - **UMP 门禁（防 NPA 暴跌核心）**：
     - 读取 `getConsentInfo()` 与本地残留 `IABTCF_TCString` / `IABTCF_gdprApplies`。
     - 若老用户磁盘已缓存 `canRequestAds === true` **且无残留 TCF 信号**：仅最多等在途 `umpPromise` **`1200ms`** 走快通道。
     - 若新装、未授权或存在 TCF 信号：**完整等待 `umpPromise` 结算**（表单阅读上限 **`90s`**），绝不抢跑在 `ConsentStatus.UNKNOWN` 发广告请求。
     - **脏 TCF 自动清理**：当 Google UMP 服务器明确返回 `status === 'NOT_REQUIRED'` **且** `privacyOptionsRequirementStatus === 'NOT_REQUIRED'`，但设备残留 `IABTCF_*`（例如此前开过欧盟 VPN 或旧机备份迁移），自动调用 `AdsConsent.reset()` 并重刷干净的 `NOT_REQUIRED`，避免非欧盟流量被 AdMob 误降级为 `Personalization disabled`（NPA，eCPM 暴跌 89%–96%）。
   - 若 `canRequestAds !== true`：挂起 `adsHeldForConsent = true`，按 **`[5s, 15s, 30s, 60s]`** 会话内自动重试 + 切回前台重试，一旦授权通过即刻调用 `startAdStack()`。
4. **`startAdStack()`**：
   - `mobileAds().initialize()` 有界等待 **`8000ms`**（避免某个未配置好的中介适配器永久卡死整个广告管线）；上报 `ads_sdk_backend` 与 `ads_adapters`。
   - 并行启动：`hydrateAdValueStore()`（2s）→ `startAdEngine()`（2s）→ `startAppOpenAd()` → `startAdPreloaders()` → 置 `initialized = true`（确保冷启 250ms 轮询不会在引擎就绪前误入兜底分支）。

#### iOS 时序（严格遵循 Apple 审核 5.1.1(iv) & 5.1.2(i)）

1. `InteractionManager.runAfterInteractions` 后在 App 根节点**严格串行**：
   1. **第一步：UMP（GDPR）表单**（信息查询超时 **`15s`**，表单等待 **`90s`**）— 绝不能在用户拒绝 ATT 后再弹 GDPR，否则会被 Apple 5.1.1(iv) 判定为“二次索要追踪权限”。
   2. **第二步：ATT 系统弹窗**（`ensureAttRequested()`，超时 **`30s`**）— 必须在 App 根节点保证触达，不能藏在懒加载分支里（否则被 5.1.2(i) 拒审）。
   3. **第三步：`initAds()` → `startAdStack()`** — 只有 `canRequestAds === true` 才初始化 GMA SDK，保证 SDK 拿到最终 IDFA 状态。
2. Profile 设置页根据 `privacyOptionsRequired()`（即 `privacyOptionsRequirementStatus === 'REQUIRED'`）动态显示欧盟隐私重选入口 `showPrivacyOptionsForm()`。

---

## 3. 全量广告单元与 AdMob 后台中介（OPMC + HMO）配置

Publisher ID 统一为 `ca-app-pub-4656643588243987`。**Android 与 iOS 单元 ID 绝不可混用**，分别隶属各自的平台 App ID。

### 3.1 Android 客户端代码内嵌单元（共 82 个）

| 角色 | 单元名 | 数量 | eCPM 底价（USD） | Unit Suffix（前/后示例或全量） | 代码定义处 |
| --- | --- | --- | --- | --- | --- |
| **新手智能高底价** | `HB_newbie_splash_text_00` | 1 | 动态高底价（代码中记 `-1`，仅图文/富媒体） | `5004598985` | `adLadders.ts` |
| **美区/T2 新手兜底** | `HB_int_splash_0` | 1 | `$0`（无底价，绑定 OPMC 中介组） | `3482477831` | `adLadders.ts` |
| **全球/T2 老用户兜底** | `HB_int_splash_ww_0` | 1 | `$0`（无底价，绑定 OPMC 中介组） | `5238876625` | `adLadders.ts` |
| **新手探测层** | `HB_int_splash_1` (US)<br/>`HB_int_splash_26` (T2)<br/>`HB_int_splash_ww_1` (WW) | 3 | US `$300`<br/>T2 `$100`<br/>WW `$80` | `7490462459`<br/>`9566739108`<br/>`5585139793` | `adLadders.ts` |
| **US 阶梯** | `HB_int_splash_2` … `_25` | 24 | `$40` – `$500`（步长 `$20`） | `8088924338` … `6679088408` | `adLadders.ts` |
| **T2 阶梯**（欧+澳新） | `HB_int_splash_27` … `_50` | 24 | `$15` – `$130`（步长 `$5`） | `4843684014` … `3473981778` | `adLadders.ts` |
| **WW 阶梯**（其余国家） | `HB_int_splash_ww_2` … `_25` | 24 | `$8` – `$54`（步长 `$2`） | `2160900103` … `5203414691` | `adLadders.ts` |
| **开屏 App Open** | `HB_appopen_001` … `_004` | 4 | 高→低 4 档阶梯 | `5401165716` / `4488423772` / `3561365232` / `2775002373` | `appOpenAd.ts` |

### 3.2 iOS 客户端代码内嵌单元（共 32 个）

| 角色 | 单元名 | 数量 | eCPM 底价（USD） | Unit Suffix | 代码定义处 |
| --- | --- | --- | --- | --- | --- |
| **首展新手单元** | `HB_newbie_splash_text_00` | 1 | 智能高底价（仅图文/富媒体） | `7247618944` | `ads.ts` / `adPreloader.ts` |
| **US 无底价兜底** | `HB_ios_splash_00` | 1 | `$0`（无底价，绑定 OPMC 中介组） | `9512513187` | `usInterstitial.ts` / `adPreloader.ts` |
| **US 新手探测** | `HB_ios_splash_01` | 1 | `$300` | `7128278021` | `usInterstitial.ts` |
| **US 阶梯** | `HB_ios_splash_02` … `_25` | 24 | `$40` – `$500`（步长 `$20`） | `9525165051` … `4130256191` | `usInterstitial.ts` |
| **非美 WW 5 层步降** | `HB_ios_splash_ww_04` → `_00` | 5 | 高→低 5 档（`ww_00` 为无底价兜底） | `3302532281` / `1719337978` / `3032419649` / `6644361592` / `8692353122` | `ads.ts` / `adPreloader.ts` |

### 3.3 AdMob 后台中介组、OPMC 瀑布流与 HMO（服务端配置，不写进 App 代码）

> **核心原则**：**OPMC（AdMob Network waterfall [BETA]）瀑布流子单元绝对不需要写入客户端代码！** 客户端永远只请求外部主广告单元（如 `HB_int_splash_0` / `HB_ios_splash_00`），AdMob 后台中介组在服务端把主单元自动路由到 Bidding + 12 档 OPMC 瀑布流 + HMO。线上老版本无需发版即刻生效。

#### Android 后台中介组（共 8 组，全部 78 个插页单元已绑定 InMobi Bidding）
- **InMobi 账号与 Placement**：Account ID `b055a89db5fd4b7aad3e4dce5293ddca`，Android Placement `HB_splash_us_00`（ID `10000747197`，`Google SDK Bidding: On`）
- **阶梯与探测组（6 组）**：`HB_android_27`（`8891324870`，15 单元）、`HB_android_38`（`2099345371`，15 单元）、`HB_android_49`（`6572616248`，15 单元）、`HB_android_50`（`6537694167`，15 单元）、`HB_android_61`（`8636806342`，12 单元）、`HB_android_ceilings`（`5448216216`，3 探测单元）— 均已接入 **InMobi (SDK) Bidding**
- **新手高底价组**：`HB_android_newbies_opt_high`（`8265956943`）→ `HB_newbie_splash_text_00`（`5004598985`），已接入 **InMobi (SDK) Bidding**
- **兜底安全网组**：`HB_android_safety_layers`（ID `2358242258`）→ 绑定 `HB_int_splash_0` + `HB_int_splash_ww_0`
  - **Bidding（4 条）**：`AdMob Network`、`Liftoff Monetize`、`Meta Audience Network`、**`InMobi (SDK)`**
  - **OPMC 瀑布流（12 档 USD 手动全局底价）**：`HB_opmc_200`、`_183`、`_165`、`_148`、`_131`、`_114`、`_96`、`_79`、`_62`、`_45`、`_27`、`_10`（`$200.00` 等距下探至 `$10.00`）
  - **Hybrid mediation optimization (HMO)**：**On**

#### iOS 后台中介组（共 3 组，已实装 OPMC + HMO + InMobi Bidding）
因 AdMob Labs 开启了 `Simplified ad source management`，iOS 采用 **1 单元 1 中介组** 映射（InMobi iOS Placement：`HB_ios_interstitial_bidding`，ID `10000937031`，`Google SDK Bidding: On`）：

| 中介组名称 | Group ID | 绑定外部主单元 | Bidding 竞价源 | OPMC 瀑布流（12 档） | HMO |
| --- | --- | --- | --- | --- | --- |
| `HB_ios_safety_layers` | `2356290583` | `HB_ios_splash_00` (`…/9512513187`) | `AdMob Network` + **`InMobi (SDK)`** Active | `HB_ios_opmc_200` … `_10`（12 档 USD `$200→$10`） | **On** |
| `HB_ios_safety_layers_ww` | `5792497482` | `HB_ios_splash_ww_00` (`…/8692353122`) | `AdMob Network` + **`InMobi (SDK)`** Active | 同上 12 档共享（`$200, $183, $165, $148, $131, $114, $96, $79, $62, $45, $27, $10`） | **On** |
| `HB_ios_newbies_opt_high` | `3573285500` | `HB_newbie_splash_text_00` (`…/7247618944`) | `AdMob Network` + **`InMobi (SDK)`** Active | 同上 12 档共享 | **On** |

> **GDPR 合作伙伴**：已在 AdMob `Privacy & messaging → European regulations → Ad partners` 核验 `InMobi`（GVL ID `333`）处于勾选状态。
> **客户端生效版本**：InMobi 适配器（Android `11.6.0.0` / iOS `11.5.0.0`）与升级后的 Liftoff/Meta 适配器已在 `plugins/withAdMobMediation.js` 开启，并在 `app.json` 补齐 `com.inmobi.**` / `com.google.ads.mediation.inmobi.**` / `com.squareup.picasso.**` R8 Keep 规则，将在下一常规版（`1.10.4+`）双端发版后开始回传竞价填充；`everlandapps.com/app-ads.txt` 已于 2026-12-20 补齐 InMobi DIRECT + 337 条 Reseller 并通过 Vercel 发布生效。

---

## 4. Android 插页请求引擎与三区瀑布流（Spec v1.1）

实现文件：`src/services/adEngine.ts`（运行时状态机）+ `src/services/adLadders.ts`（纯定价/分层函数）+ `src/services/adValueStore.ts`（收入账本）+ `src/services/adTierStats.ts`（会话填充率统计）。

### 4.1 地区分组规则

- **`US`**：`deviceRegion() === 'US'`
- **`T2`**：UN M49 欧洲 52 个国家/地区 + `AU`、`NZ`（共 54 个；刻意不含 TR/CY/GE/AM/AZ/KZ，不确定的国家安全降级到 WW）
- **`WW`**：其余所有国家及 `null`

### 4.2 动态分层计划（`planLayers` — 每秒重算，绝不缓存状态）

引擎以 **`1s` 心跳（`TICK_MS = 1000`）** 常驻运行（仅 App 前台 `active` 时执行）。每次 `pump()` 都根据当前实时 `imps`（已记录 `PAID` 次数）、`dayIndex`（自然日偏移，安装当天为 `0`）、`last3`（最近 3 次单次原始收入）重新判定分层，跨边界无接缝：

| 用户状态 | 触发条件 | 活跃请求层（名称 / 间隔 / 熔断规则） | 安全网（v1.1 全部常驻比价） |
| --- | --- | --- | --- |
| **纯新用户** | `imps < 2` | • `newbie`（5s，无熔断）<br/>• `probe`（20s，3 次真实 no-fill 当日熔断；US `$300` / T2 `$100` / WW `$80`） | `NEW_USER_NET`：US/T2→`splash_0`、WW→`ww_0`（**常驻** 3s） |
| **混合期** | `imps >= 2` 且 `dayIndex <= 2` | • `newbie`（5s）<br/>• `primary`（30s，6 次真实 no-fill 当日熔断）<br/>• `secondary`（3s，主层首发后随机 `3–6s` 启动）<br/>• `explore`（20s，3 次真实 no-fill 进冷却，不当日熔断） | `LADDER_NO_FLOOR`：US→`splash_0`、**T2/WW→`ww_0`**（**v1.1 常驻** 3s，高底价入池时被顶替） |
| **老用户** | `imps >= 2` 且 `dayIndex >= 3` | 同混合期，**移除 `newbie`** | 同混合期（`netAlwaysOn = true`） |

> **关键细节**：
> 1. **T2 安全网新老不对称**是既定策略：纯新用户走 `splash_0`，进入阶梯后走 `ww_0`。
> 2. **无底价安全网优先级**：当低 eCPM 用户的 `secondary`、`extraNoFloor` 和 `net` 映射到同一无底价单元时，`desiredRequests()` 优先登记无延迟的 `extra/net` 再去重，防止安全网被 `secondary` 的 `3–6s` 延迟卡住。

### 4.3 定价公式、上探比价与跨日锚点（v1.1 核心升级）

1. **金额单位铁律（防 1000 倍缩放 Bug）**：
   - `adValueStore` 磁盘与内存中只存**原始单次曝光收入**（如 `0.09`），绝不存 eCPM。
   - 仅在 `adLadders.ts` 比较阶梯底价的边界处临时 `× 1000`。
2. **主层（`pickPrimary`）**：
   - 公式：`targetEcpm = avg(最近 2 次原始收入) × 1000 × 1.3`
   - 选本区阶梯中 `floor >= targetEcpm` 的最低档。
   - 低于本区最低档 → 选本区最低档 + 额外并挂本区无底价安全网（`extraNoFloor`）。
   - 高于本区上限（如 T2 `> $130`、WW `> $54`）→ **跨区借用美区阶梯**（最高封顶 `splash_25` `$500`）。
3. **副层（`pickSecondary`）**：
   - 取最近 1 次收入 `lastEcpm = last × 1000` 所在本区档位（`floor <= lastEcpm` 的最高档）**下移一档**。
   - 触底或低于最低档 → 直接落本区无底价安全网。**副层永不跨区借用。**
   - 当 `primary` 已当日熔断时，`secondary` 解除“等待主层首发”的延迟约束，独立运行。
4. **上探层与动态比价晋升（`pickExplore` + `adTierStats`）**：
   - 始终在 `primary` **上一档**（T2/WW 达上限时跨区借用美区下一档，US 到 `$500` 止步）以 `20s` 节奏探测。
   - **冷却而非熔断**：连续 **`3` 次真实 no-fill** 不当日熔断，而是按阶梯冷却 **`[5, 15, 45, 60]` 分钟**（次日零点清零），保证全天持续有机会向上试探。
   - **比价晋升（Promote）**：`adTierStats` 仅在当前会话内存中为每个单元保留最近 `10` 次真实结果（`TIER_WINDOW = 10`，网络错不计入）。当 `explore` 档位满足 **`样本数 >= 4` 且 `填充率 >= 50%`**，立即晋升为新 `primary`（上报 `ad_tier_promote`），原上探顺延到更高一档；若后续填充率跌落，下次重算自动回退至公式主层，单次幸运填充绝不会拉飞阶梯。
5. **跨日高价锚点（Day-Start Anchor）**：
   - 用户单日 eCPM 普遍前高后低、隔夜回血。零点跨日（`ensureDay()`）后开启 **`30 分钟`（`DAY_START_ANCHOR_MS`）** 窗口：
   - 锚点目标 = `昨日峰值收入(prevDayPeak) × 1000 × 1.5`（`DAY_START_MULT = 1.5`），直接把 `explore` 指向 `>= 锚点` 的档位（`pickExploreAt`）。
   - 锚点在以下任一事件发生时结束并上报 `ad_day_anchor`：成功晋升（`promoted`）、3 次 no-fill 进冷却（`cooldown`）、或超过 30 分钟（`expired`），之后恢复常规“主层上一档”上探。

### 4.4 反瀑布流合规伪装（Anti-Waterfall Jitter）

避免客户端发出机械整齐的 `100 → 80 → 60` 序列被识别为程序化瀑布流而限流：
- **节奏抖动**：所有层的请求间隔施加 **`±25%`** 随机抖动（`GAP_JITTER = 0.25`）。
- **随机发包顺序**：每个 1s tick 内，对所有到期的请求做 **Fisher-Yates 洗牌**后派发。
- **主副错峰随机化**：`secondary` 在每次 `primary` 发出后延迟随机 **`3–6s`**（`3000 + random(0..3000)ms`），而非固定 3s。

### 4.5 双槽缓存、优先级顶替与网络退避

- **缓存深度**：全局 `CACHE_TARGET = 2`，单条超过 **`50 分钟`（`EXPIRY_MS`）** 自动清理（抢在 AdMob 约 1 小时失效前）。
- **展示与保留优先级（`priorityOf`）**：**显式底价降序（`$500 → $8`） > `newbie`（`0.5`） > 无底价安全网（`0`）**。
- **高优顶替 `$0` 槽位（R2 修复）**：即使 2 槽已满，只要池里存在 `$0` 无底价兜底广告，引擎仍放行慢节奏高价层（`probe` / `primary` / `explore`）继续请求；高价回包时自动踢掉最差的 `$0` 槽位，避免快速填充的无底价广告把高价层饿死。只有当 2 槽全为带底价广告时才停止请求，守住高 Show Rate。
- **满槽废弃**：缓存满时标记最低优先级的在途请求为 `abandoned`（RN SDK 无 cancel API，结果回包后若无法顶替则直接丢弃）。
- **错误二分法**：
  - **网络/超时/离线错误**（`network` / `timeout` / `offline`）：指数退避 **`5s → 10s → 20s → 40s → 60s`（`±20%` 抖动）**，**绝不计入熔断，绝不写入 `adTierStats`**（防止过隧道误杀全天高价层）。
  - **真实 No-Fill**：计入熔断（`probe` 3 次 / `primary` 6 次当日熔断，持久化在 `adEngine:day:v1`，同日重启恢复、本地零点清零）及 `adTierStats`。

---

## 5. iOS 插页请求策略（美区 26 层滑窗 + 非美 5 层自适应步降）

iOS 当前保持三路分工（`ads.ts:startAdStack()`）：

### 5.1 首展单元（`HB_newbie_splash_text_00` · `7247618944`）

- **仅在 `!firstAmenUnlocked`（尚未完成首日首次 Amen）时预加载**（R1 修复：老用户不再白刷 0% 展示率的请求）。
- 失败重试间隔 `8s`，最多重试 3 次；展示成功即锁死 `onboardingShown = true` 永不再拉。
- 同时挂载官方 Preloader 池 `hb_int_ios_onboarding`（1 槽）双保险，展示后或首日 Amen 10s 后销毁。

### 5.2 iOS 美区 26 层双档滑窗（`src/services/usInterstitial.ts`）

仅在 `Platform.OS === 'ios' && deviceRegion() === 'US' && !__DEV__` 激活。
- **阶梯结构**：`idx 0` = 无底价安全网（`HB_ios_splash_00`），`idx 1` = `$300` 新手探测（`HB_ios_splash_01`），`idx 2..25` = `$40..$500`（步长 `$20`，`floorOf(idx) = 20 * idx`）。
- **状态机生命周期**（持久化于 `us:ad:state:v1`）：
  - **Phase 0（未建窗）**：同时请求 `unit0` + `unit1`（`unit1` 连续 3 次真实 no-fill 当日封锁）。首个真实 `PAID` 到达后，以 `lo = clamp(⌊eCPM / 20⌋ + 1, 2, 25)` 建立双档窗口 `{ lo, hi = lo + 1 }`（若 `PAID` 未到则在 `CLOSED` 时用已展示档底价兜底建窗）。
  - **跨日启动**：取昨日**前 3 次**曝光均值（而非尾段衰减均值）定位新一日初始窗口；若昨日无曝光回到 Phase 0。
  - **滑窗移动**：
    - `hi` 档填充 → **上爬一档** `{ hi, hi+1 }`（封顶 `25` 时 `hi = null`）。
    - `lo` 与 `hi` 均连续 **`3` 次真实 no-fill** → **下移两档** `{ lo-2, lo-1 }`（若已在底档 `$40` 则冷却 **`8s`** 防死循环）。
    - `hi` 连续 3 次真实 no-fill 且 `lo` 已在缓存中 → **下移一档** `{ lo-1, lo }`。
  - **发包与安全网**：新窗口首个循环 `lo` 先发、`hi` 错峰 **`500ms`**；缓存满 `2` 条（50 分钟过期）停发；缓存空满 **`3s`** 启用 `unit0` 兜底（退避 `3s→6s→10s`）；若处于冷/热启动等待填充窗口（`waitForFillMs > 0`），**立即并行拉 `unit0` 不等 3s**（R4 修复）。
  - **展示排序**：按 `floorOf(idx)` 降序优先展示最高底价槽位；缓存为空时立即尝试官方 Preloader 池 `hb_int_ios_net`（0ms 兜底）。

### 5.3 iOS 非美 5 层自适应步降（`src/services/ads.ts`）

覆盖非美生产用户（以及 DEV 包回退测试单元）：
- **5 档顺序**：`HB_ios_splash_ww_04` → `_03` → `_02` → `_01` → `_00`（`_00` 挂接 OPMC + HMO 中介组）。
- **自适应记忆起点（R4 修复）**：会话内记住上次真正填充的档位 `iosWwLastFilledIdx`，下一轮预加载从 **`Math.max(0, lastFilled - 1)`**（实填档位上一档）起探，不再每条广告都白白重跑 4 层 no-fill。
- **步降与退避**：
  - 真实 no-fill → 档位下移 1 级，间隔 **`1.2s`** 继续请求直至 `ww_00`。
  - 网络错误或全 5 档无填充 → 指数退避 **`10s → 20s → 40s → 60s`（`±15%` 抖动）**；切回前台或新机会到来立即破除等待重拉。
  - 若当前处于冷/热启动等待填充（`pendingSimple` 活跃）→ **直接跳到 `ww_00` 安全网**抢填充，绝不让开屏超时卡死在高底价空转上。

---

## 6. AdMob 官方 Preloading API 与 Android App Open 开屏

### 6.1 官方 Preloading API（`src/services/adPreloader.ts`）

基于 `react-native-google-mobile-ads@17.6.1` 的 `AdPools` + `AdPoolPresets.fullscreen`，直接桥接 Google 原生 `InterstitialAdPreloader` / `AppOpenAdPreloader`（Android Next-Gen）与 `GADInterstitialAdPreloader`（iOS）。

- **能力门禁（核心修复）**：校验 `getAdCapabilities().fullscreenPreloadFormats[format]` 为 **`'supported'`**（Android Next-Gen）或 **`'experimental'`**（iOS / Android Classic）即启用（仅 `'unavailable'` 时降级跳过；曾踩过只认 `'native'` 导致静默关闭的坑）。
- **严格配额控制（全局 `<= 4` 槽，低于 Google 官方 6 槽硬上限）**：

| 平台 | Pool ID | 广告格式 | 绑定单元 | Buffer 深度 | 过期时间 | 生命周期 |
| --- | --- | --- | --- | --- | --- | --- |
| Android | `hb_int_android_net` | Interstitial | `LADDER_NO_FLOOR[region]`（US `splash_0` / T2&WW `ww_0`） | **2** | 50 min | `startAdStack` 常驻 |
| Android | `hb_appopen_top` | App Open | `HB_appopen_001`（DEV 用测试 ID） | **1** | 3.5 h | **首日 Amen 解锁后启动** |
| Android | `hb_appopen_net` | App Open | `HB_appopen_004`（仅生产） | **1** | 3.5 h | **首日 Amen 解锁后启动** |
| iOS | `hb_int_ios_net` | Interstitial | US `HB_ios_splash_00` / 非美 `HB_ios_splash_ww_00` | **2** | 50 min | `startAdStack` 常驻 |
| iOS | `hb_int_ios_onboarding` | Interstitial | `HB_newbie_splash_text_00`（`7247618944`） | **1** | 50 min | 仅首 Amen 前创建，展示后或解锁 10s 后销毁 |

- **展示契约与防收入丢失**：
  - 严格遵守 Google **Poll-at-show-time** 契约：广告留在原生池中自动补货，展示瞬间才 `poll()` 取出并校验 `isStaleByPolicy()`。
  - **防 `PAID` 丢收入**：`poll()` 后立刻绑定 `PAID` 监听，广告 `CLOSED` 后**绝不立即 `ad.destroy()`**——若 `PAID` 尚未到达，延迟 **`15s`（`POST_CLOSE_DESTROY_GRACE_MS`）** 或待 `PAID` 到达后再销毁。
  - **防展示锁死**：内建 **`60s`（`SHOWING_FAILSAFE_MS`）** 自愈超时；去广告内购调用 `stopAllAdPreloaders()` + `AdPools.destroyAll()` 彻底清空原生池。
  - **定位分工**：插页 Preloader 仅充当**高价 JS 阶梯缓存为空时的 0ms 秒出安全网**（绝不抢高价阶梯的风头）；Android App Open Preloader 则作为冷/热启动的**第一优先级**。

### 6.2 Android App Open 展示优先级链（`cold_start` & `app_open`）

当 Android 触发 `cold_start` 或 `app_open`（且已解锁首日 Amen）时，按以下 4 级瀑布顺序毫秒级尝试：

1. **官方 App Open 缓冲池高档**：`hb_appopen_top`（`HB_appopen_001`）
2. **官方 App Open 缓冲池兜底**：`hb_appopen_net`（`HB_appopen_004`）
3. **单发 App Open 4 档步降**（`appOpenAd.ts`）：`HB_appopen_001 → 002 → 003 → 004`（相邻步降 **`400ms`**，确保 4 档在 4s 开屏窗内跑完；全空退避 `45s`；网络错指数退避 `10s→60s`；3.5h 过期；`showingAd` 与 `currentAd` 隔离防 Android `onResume` 早于 `CLOSED` 覆盖实例）
4. **插页引擎兜底**：`adEngine` 高价缓存 → `hb_int_android_net` 官方插页池 → `waitForFillMs` 等待填充。

---

## 7. 展示触发、首日 Amen 闸门与分日频控体系

实现文件：`src/constants/adPacing.ts` + `src/services/adFrequency.ts` + `src/services/ads.ts`。**这一层双端全球统一，不分地区。**

### 7.1 首日 Amen 硬闸门（First-Amen Ad Gate）

- **产品铁律**：新安装用户在 **Onboarding 引导页期间零广告**，在完成**人生第一次 Amen（早/晚祷或 Gospel & Psalm）之前全站零广告**（不弹冷启动、不弹热启动、不弹导航、不累计导航计数）。
- **后台预加载不阻塞**：SDK 初始化与插页预加载仍提前跑好，确保点下首日 Amen 的瞬间广告已经热在缓存里（Android App Open 池除外，为避免 0% 展示率，等到首 Amen 解锁后再开启预加载）。
- **防跨天误判与老用户无感升级**（`ads:firstAmenDone:v1`）：
  - `OnboardingFlow` 结束时调 `markFirstAmenPendingIfUnset()` 落盘 `'0'`，防止新用户没点 Amen 就关掉 App、次日重开被误判为老用户。
  - 老版本升级用户若磁盘已有祷告记录（`prayer:records:v1`）、已看过首展（`adEngine:firstAd:v1`）或前一天已完成引导，自动迁移为已解锁（`'1'`）；云备份恢复出历史祷告记录时（`PrayerContext.tsx`）亦静默解锁。
  - 首次 Amen 触发 `markFirstAmenCompleted()`（单向幂等，仅首跳 `false → true` 返回 `true`）→ 立刻拉起 `maybeShowOnboardingInterstitial()`（绕过间隔、启动冷却时钟；若未就绪回退 `prayer_end`/`gospel_end`）。

### 7.2 分日生命周期频控表（`installDayIndex`：安装当天 = 0）

所有 5 条展示路径统一读取 `adPacing.ts` 中的 `currentMinAdIntervalMs()`（全局唯一冷却时钟 `interstitialVisibility.ts` 同步盖章）：

| 生命周期阶段 | 自然日 `dayIndex` | 全局最小间隔 | `nav`（深页每 N 次） | `nav_churn`（全跳转不折叠） | 热启动最小后台时长 |
| --- | --- | --- | --- | --- | --- |
| **Day 1（安装当天）** | `0`（首日 Amen 后生效） | **`90s`** | 关闭 | 关闭（且不攒计数） | **`60s`** |
| **Day 2（次日）** | `1` | **`60s`** | 关闭 | **`>= 6` 次切换** 且距上次广告 **`>= 60s`** | **`15s`** |
| **Day 3+（第 3 自然日起）** | `>= 2` | **`45s`** | **开启**：每 **`3`** 次非折叠合格跳转 | **`>= 4` 次切换** 且距上次广告 **`>= 45s`** | **`15s`** |

- **`nav` 与 `nav_churn` 协同规则（纯函数 `reduceNavigation`）**：
  - `nav` 会将连续的底部 Tab 间互切（`prayer / bible / plan / profile`）**折叠为 +1**，只抓深页跳转；`nav_churn` **每次切换都 +1、不折叠**，专治纯 Tab 闲逛不进深页的漏变现。
  - 同一次跳转同时满足两条时，**只弹 1 次广告**（`nav_churn` 胜出）且**双计数器同时归零**。
  - 当 `nav` 在静默期外触发时，同步清零 `churnCount`（防止隔 1 跳又因残留计数补弹）；若尚在静默期内则保留 `churnCount` 待冷却一过立即触发。
  - 计数器**仅存进程内存不落盘**，防止昨日 3 跳 + 今日刚打开第 1 跳就秒弹广告。

### 7.3 全量 17 个展示点位清单（`AdPlacement` + `onboarding_first`）

| # | Placement | 触发场景与精确条件 | 调用方式 | 触发源文件 |
| --- | --- | --- | --- | --- |
| 1 | `onboarding_first` | 新用户首次 Amen（绕过冷却，开启冷却时钟，一生一次） | `maybeShowOnboardingInterstitial` | `PrayerFlow.tsx` / `GospelPsalmReader.tsx` |
| 2 | `prayer_end` | 完成早/晚祷点 Amen（非回放；同日重做照常计） | `maybeShowInterstitial` | `PrayerFlow.tsx` |
| 3 | `gospel_end` | Gospel & Psalm 读完庆祝页点 Continue 返回主页 | `showInterstitialAfterNavigation` | `GospelPsalmReader.tsx` |
| 4 | `plan_end` | 阅读计划单日完成 / Her Story 故事读完完成 | `showInterstitialAfterNavigation` | `PlanDayWalk.tsx` / `StoryScreen.tsx` |
| 5 | `chapter_end` | 读完一整章圣经、关闭 `ChapterDoneCelebration` 弹窗时 | `showInterstitialAfterNavigation` | `BibleScreen.tsx` |
| 6 | `story_step` | Bible Stories 幕间前进（Act 1→2、2→3、3→Done）<br/>以及从故事列表/归档切换新故事 | 幕间 `maybeShowInterstitial`<br/>选集 `showInterstitialAfterNavigation` | `BibleStoryScreen.tsx`<br/>`BibleStoriesHubScreen.tsx` / `StoryArchiveScreen.tsx` |
| 7 | `story_end` | Bible Stories 读完第 3 幕（Step 4）退出或点「下一集」 | `showInterstitialAfterNavigation` | `BibleStoryScreen.tsx` |
| 8 | `affirmations_end` | 退出 Daily Affirmations 且本次已浏览 `>= 3` 张卡片（非付费） | `showInterstitialAfterNavigation` | `AffirmationsScreen.tsx` |
| 9 | `quiz_retry` | 测验点「Try those again」（**延时 `400ms`** 防误触；无次/日上限） | `maybeShowInterstitial` | `QuizChallengeScreen.tsx` |
| 10 | `memory_end` | 背经 `ScriptureMemory` 完成全部步骤退出时 | `showInterstitialAfterNavigation` | `ScriptureMemoryScreen.tsx` |
| 11 | `mood_verse` | 心情打卡看完经文点 Continue（**延时 `400ms`**；「延伸阅读」不弹） | `maybeShowInterstitial` | `MoodCheckInSheet.tsx` |
| 12 | `false_friend` | 学完一张词卡点 Next word / Finish deck（复习翻卡不弹） | `showInterstitialAfterNavigation` | `FalseFriendsCardScreen.tsx` |
| 13 | `topic_page` | Topics 每次向前深入（列表→主题、主题→问题、主题→相关主题） | `showInterstitialAfterNavigation` | `TopicsScreen.tsx` / `TopicGuideScreen.tsx` |
| 14 | `nav` | Day 3+ 每 3 次非折叠合格页面跳转 | `showInterstitialAfterNavigation` | `adFrequency.ts` |
| 15 | `nav_churn` | Day 2（`>=6` 跳 + `>=60s`）/ Day 3+（`>=4` 跳 + `>=45s`） | `showInterstitialAfterNavigation` | `adFrequency.ts` |
| 16 | `app_open` | 退后台回前台（Day 1 `>=60s` / Day 2+ `>=15s`，决策延迟 `600ms`，等填充 `5s`）；或 `>=15 min` 恢复启动页经文场景（等填充 `4s`） | `maybeShowInterstitial`（Android 优先 App Open） | `adFrequency.ts` |
| 17 | `cold_start` | 老用户冷启动 `LoadingOverlay` 经文场景（轮询 `adsInitialized()` 每 `250ms`，总等待窗 **`4s`**） | `maybeShowInterstitial`（Android 优先 App Open） | `adFrequency.ts:requestLaunchAd` |

### 7.4 安全白名单与防误杀护栏（合规 & 体验底线）

1. **`EXCLUDED` 导航豁免名单（Play Disruptive Ads 核心边界）**：进出以下流程/工具页绝不计数、绝不插播导航广告：
   - 流程页：`PrayerFlow`, `GospelPsalm`, `MoodDashboard`, `PlanDayWalk`, `PlanVerseRead`, `PlanDayDone`, `Topics`, `TopicGuide`, `TopicQuestion`, `Quiz`, `QuizProgress`, `PuzzleCollection`, `CardCollection`, `ScriptureMemory`, `Story`, `BibleStory`, `FalseFriendsCard`, `FalseFriendsDone`, `PrayerJournal`, `NightSanctuary`, `Affirmations`, `GraceWalk`
   - 工具/付费页：`RemoveAds`, `HelpCenter`, `HelpAnswer`, `AboutUs`, `Policy`, `Notifications`, `AddWidget`
2. **防 Android 关广告连环弹（`bgCausedByAd`）**：Android 插页是独立 Activity，展示即触发 `AppState -> 'background'`、关闭触发 `'active'`。必须在 `'background'` 瞬间盖章 `bgCausedByAd = isInterstitialVisible()`，本次回前台强制豁免 `app_open`，根治“关完 45s 广告秒弹下一条”。
3. **防覆盖通知/悬浮卡/助眠音频/商店评价**：
   - 切回前台延迟 **`600ms`** 再做热启动决策，给通知/深链路由让路；读取待处理 `pendingNotifRoute` 时直接跳过。
   - 桌面悬浮卡片点击进入后 **`15s`（`OVERLAY_ENTRY_GRACE_MS`）** 内跳过热启动广告。
   - `NightSanctuary` 助眠定时器播放中禁止弹热启动全屏广告。
   - 外跳系统设置/分享/商店评价前调用 `suppressNextHotStart()`，豁免 10 分钟内的下一次回前台。
   - 超过 3 分钟的普通恢复封面闪屏（`isResumeSplashUp`）会顺延决策 `1600ms`，不腰斩品牌封面。
4. **iOS UIKit 转场与 Modal 弹窗保护（`ads.ts`）**：
   - `showInterstitialAfterNavigation()` 在 iOS 先等 `InteractionManager.runAfterInteractions` 再等 **`500ms`**，避免在 `fullScreenModal` 关闭动画期间弹广告被 UIKit 一起杀掉。
   - 若当前有 RN `<Modal>` / BottomSheet 打开（`sheetOpen() === true`），iOS 自动将展示机会挂起（`SHEET_DEFER_MS = 8s`），待弹窗关闭后再走 500ms 延迟展示，超 8s 丢弃。
5. **去广告权益与 24h 试用（`isAdFreeNow()`）**：
   - `adsRemoved`（永久 IAP）或 `tempAdFreeUntilMs > Date.now()`（24h 免费体验卡）任一为真即全局免广告；购买永久去广告时立即停掉所有引擎、定时器、Preloader 池。
   - `initAds()` 从磁盘读 `ads:removed:v1` 采用**单向只开不关** + `grantGeneration` 代际锁，防止异步读盘覆盖刚完成的内购授权。
6. **音频冲突自动避让（`adAudio.ts`）**：
   - 任何广告展示前先拉高 `setInterstitialVisible(true)`，自动暂停所有注册的音频播放器（圣经朗读、祷告背景音、故事 BGM），广告关闭后仅恢复被广告暂停的播放器，根治 iOS `AVAudioSession` 抢占导致视频广告卡死静音。
7. **广告崩溃黑匣子（`adWatchdog.ts`）**：
   - 展示广告时通过串行 `ioQueue` 落盘 `ads:interstitialUp:v1` 并打 Crashlytics key `ad_up`，关闭时清除；次日冷启动若发现残留且未退后台、存活 `<= 60s`，上报 `ad_show_died` + 固定文案 Crashlytics Non-Fatal，捕抓 iOS Jetsam 内存强杀。

---

## 8. 收入归因（ILAR）与买量埋点口径

实现文件：`src/services/adRevenue.ts` + `src/constants/adRevenueConfig.ts` + 各展示路径的 `PAID` 监听。

### 8.1 四个核心收入事件分工

| 事件名 | 谁发 / 何时发 | 用途与关键规则 |
| --- | --- | --- |
| **`ad_impression`**（Firebase 保留事件） | 双端 AdMob↔Firebase 均已绑定 → 远程 `ad-config.json` 配置 `{ios: false, android: false}`，由**原生 SDK 自动发**（内置离线兜底为 `{ios: true, android: false}`） | 通过远程 `https://everlandapps.com/ad-config.json`（24h 缓存）动态开关，确保每平台**严格有且仅有一个生产者**，永不双计或漏计。 |
| **`ad_impression_custom`**（买量主事件） | Android 引擎 / App Open / 双端 Preloader：**在 `PAID` 回调发**（带真实 `value`、`currency`、`precision`、`unit`、`placement`）<br/>iOS 传统路径：在 `OPENED/show` 发（无 `value`） | **Android R5 首广告价值剔除**：每个安装**首次展示**的插页，事件照发但**剔除 `value / currency / precision`**，改打 `value_omitted: 'first_open_ad'`（由 `adEngine` 与 `adPreloader` 共享 `adEngine:firstAd:v1` 闸门，展示瞬间烧毁）。目的是避免 Day-0 一次性羊毛流量噪音污染 Google Ads tROAS 出价；`ad_impression` / `Total_Ads_Revenue_001` / `AdLTV` / 阶梯账本全部照记真钱。 |
| **`Total_Ads_Revenue_001`** | `adRevenue.ts` 在 `PAID` 累加跨步长时发 | 微额滚存池：每满一个步长（默认 HKD `0.078` ≈ USD `$0.01`，USD `0.01`）发射一次（单次上限 100 步防配置错误洪水）。**`carry` 跨午夜保留不归零**（只有账号币种变更才清零），防止每日白丢半步真实收入。 |
| **`AdLTV_OneDay_Top{50,30,20,10}Percent`** | `adRevenue.ts` 当日累计 `total` 首次越过阈值时按低→高各发一次 | 远程按 `币种 → 国家ISO → default` 下发；无配置时静默关闭。切后台立即 `flushPersist()` 防止重启重复触发当日档位。 |

### 8.2 必须注意的金额与币种规范化

- **本地化字符串容错（`normalizeValue`）**：部分中介适配器会把金额按设备语言格式化成字符串（如葡/德语 `"1.234,56"` 或 `"0,004"`）。采用**最右侧 `.` 或 `,` 为小数点**规则清洗，避免解析为 `NaN` 丢收入。
- **账号币种一致（`effectiveCurrency`）**：`AdValue.currencyCode` 返回的是 **AdMob 账号结算币种**（Her Bible 当前为 **HKD**），不是用户当地币种！若 SDK 返回空币种绝不能硬写 `'USD'`（会把 HKD 放大 7.8 倍），必须回退到 `cfg.accountCurrency`。
- **监听保活铁律**：所有 `AdEventType.PAID` 监听必须在广告对象**创建（或 `poll()`）瞬间绑定，且永不随 `CLOSED` 卸载**——许多第三方中介适配器在用户关闭广告数秒后才回传 `PAID`。

### 8.3 诊断埋点速查

`ads_sdk_backend`、`ads_adapters`、`ads_route`、`ump_consent`、`ump_stale_tcf_cleared`、`ads_held_for_consent`、`ads_init_timeout`、`ad_request`（仅 probe/primary/explore）、`ad_loaded`、`ad_load_failed`、`ad_show_failed`、`ad_breaker`、`ad_tier_promote`、`ad_day_anchor`、`ad_preloader_ready`、`ad_preloader_create_failed`、`ad_preloader_show`、`ad_preloader_stale_evicted`、`ad_show_died`。

---

## 9. 新 App 复用实施清单与生产避坑指南

如果你正在为新 App 落地插页广告 + 瀑布流，直接按以下 **4 步实施顺序** 与 **10 条血泪避坑清单** 对照验收即可：

### 9.1 新 App 推荐落地顺序（由简到繁，先跑通变现闭环）

1. **阶段 1 — 隐私与基础底座（上线前必做）**
   - 直接采用 `react-native-google-mobile-ads@^17.6.1`，Android 开启 `"androidSdk": "nextgen"`，iOS 最低部署 `>= 15.1`。
   - 接入 `UMP` 并在双端强制 `canRequestAds === true` 后才启动广告栈；iOS 严格 **GDPR → ATT → `mobileAds().initialize()`**；Android 预热 UMP + 清理 `NOT_REQUIRED` 下的残留 `IABTCF_*`。
   - 搭建共享状态模块：`interstitialVisibility.ts`（唯一冷却时钟 + 可见态）+ `adPacing.ts`（分日冷却）+ `adAudio.ts`（音频避让）+ `adWatchdog.ts`（崩溃监控）。
2. **阶段 2 — AdMob 服务端 OPMC + HMO（零发版提 eCPM，性价比最高！）**
   - 在 AdMob 后台为每个平台的兜底无底价单元 & 新手高底价单元建中介组，配置 **Bidding（AdMob + Liftoff + Meta）+ 12 档 OPMC 瀑布流（`$10–$200`）+ 开启 HMO**。
   - **收益**：就算新 App 初期客户端只先接 1 个主单元 + 官方 Preloading API，服务端就已经具备完整的高底价瀑布流 + 混合竞价优化，且零客户端政策风险！
3. **阶段 3 — 生命周期频控与官方 Preloading API**
   - 设定新用户保护闸门（类似 Her Bible 的「首日首个核心动作完成后再弹首条广告」），搭配 **Day 1 宽容（90s、无导航插页）→ Day 2 过渡（60s）→ Day 3+ 激进（45s + 4 次切换）**。
   - 接入 `adPreloader.ts`（全局缓冲槽 `<= 4`，作为 0ms 秒出兜底与 Android App Open 主力）。
4. **阶段 4 — 客户端分区阶梯引擎（放量起量后再上）**
   - 买量起量、DAU 稳定后再按需复制 `adEngine.ts` + `adLadders.ts` + `adValueStore.ts` + `adTierStats.ts`（三区阶梯 + 上探比价 + 跨日锚点 + 反瀑布流抖动）。
   - **务必核对新 App 的 AdMob 账号结算币种**：如果账号是 **HKD** 而客户端阶梯底价写的是 **USD**，必须在 `targetEcpm` 比较前按汇率换算（或统一以账号结算币种建阶梯），否则价格对不齐！

### 9.2 Her Bible 踩过的 10 个真实生产大坑（新 App 必防）

| # | 踩坑现象 | 根因 | 正确做法（已固化在本文规范中） |
| --- | --- | --- | --- |
| **1** | Android 非欧盟出现 ~18% `Personalization disabled`（NPA），美区 eCPM 暴跌 89% | Android 冷启动 UMP 与广告请求并行抢跑，首轮请求带着 `ConsentStatus.UNKNOWN` 发出；以及旧 VPN 残留 `IABTCF_*` | 双端全部等 `canRequestAds === true` 才发首请求；`NOT_REQUIRED` 地区发现残留 TCF 自动 `reset()` 重刷。 |
| **2** | iOS 连续被 Apple `5.1.1(iv)` 与 `5.1.2(i)` 拒审 | 先弹 ATT 再弹 GDPR 表单；或把 ATT 藏在延迟/条件分支里未触达 | iOS App 根节点硬串行：**UMP(15s/90s) → ATT(30s) → `initAds()`**。 |
| **3** | iOS 广告一打开就秒退 / 播放一半被杀掉 | 在 `fullScreenModal` 退场动画或 `<Modal>` 弹窗未关时调用 `show()`，广告挂在被销毁的 ViewController 上 | 退场点位统一走 `showInterstitialAfterNavigation`（`runAfterInteractions + 500ms`）；有弹窗时挂起等弹窗关闭后再弹。 |
| **4** | Android 关完广告立刻连弹第 2、3 条广告 | 插页是独立 Activity，关闭时触发 `AppState 'background' → 'active'` 误触热启动 `app_open` | 在 `'background'` 瞬间记录 `bgCausedByAd = isInterstitialVisible()`，本次回前台跳过 `app_open`。 |
| **5** | 官方 Preloading API 接入后静默 0 生效 | 代码误判 `status === 'native'`，实际 RNGMA v17.5 返回 `'supported'` / `'experimental'` | 能力门禁必须检查 `status === 'supported' \|\| status === 'experimental'`，并上报 `ad_preloader_ready` 监控。 |
| **6** | 第三方中介（Liftoff/Meta）收入漏统计 | 广告 `CLOSED` 时卸载了 `PAID` 监听或立即 `ad.destroy()`，但中介 `PAID` 在关后数秒才到达 | `PAID` 必须在创建/`poll()` 时绑定且永不随 `CLOSED` 解绑；Preloader 延迟 `15s`（或等 `PAID` 到达）再 `destroy()`。 |
| **7** | Android 开启 `proguard-android-optimize.txt` 导致线上大面积崩溃 | R8 激进优化删掉 Expo `Record` 注解及合并 Fresco 类（API 24 崩溃） | Release 坚持用 `proguard-android.txt` + `extraProguardRules` 保护关键反射类；发版前用 `dexdump` 抽查核心类。 |
| **8** | `ad_impression` 双重计数 / Google Ads tROAS 被 Day-0 首展带偏 | AdMob↔Firebase 绑定后客户端又手动发了 `ad_impression`；以及 Day-0 一次性羊毛用户首展噪音大 | `manualAdImpression` 走远程 JSON 按平台单点开关；Android 买量事件 `ad_impression_custom` 首展剔除 `value`。 |
| **9** | 新架构下所有 iOS 美国用户静默掉出美区阶梯 | Bridgeless 下 `NativeModules.SettingsManager` 为 `undefined` | 地区识别采用 **Edge IP → Hermes `Intl` → NativeModules → 时区** 四级兜底，并打 `ads_route` 监控分流占比。 |
| **10** | 自建客户端瀑布流的政策与 Show Rate 风险 | 固定顺序快扫阶梯易被判程序化瀑布流；无底价兜底占满缓存槽饿死高价层；老用户白刷首展单元拉低 Show Rate | 全层 `±25%` 抖动 + 随机发包序 + 高价顶替 `$0` 槽 + 首展单元仅未解锁首 Amen 时预加载；**优先用 AdMob 服务端 OPMC + HMO**。 |

---

## 10. 核心代码文件索引

| 文件 | 职责 |
| --- | --- |
| [`App.tsx`](../App.tsx) | 冷启动 UMP 预热、iOS GDPR→ATT→initAds 串行编排、延迟启动防 ANR |
| [`src/services/ads.ts`](../src/services/ads.ts) | SDK 初始化、UMP 门禁与脏 TCF 清理、首日 Amen 闸门、iOS WW 5 层步降、`maybeShowInterstitial` / `showInterstitialAfterNavigation`、去广告与 24h 试用 |
| [`src/services/adEngine.ts`](../src/services/adEngine.ts) | Android Spec v1.1 请求引擎（双槽缓存、反瀑布流抖动、熔断/冷却、跨日锚点、R5 首展剔除） |
| [`src/services/adLadders.ts`](../src/services/adLadders.ts) | Android 三区 72 档阶梯定义、地区分类、`planLayers`、主/副/上探比价纯函数 |
| [`src/services/adValueStore.ts`](../src/services/adValueStore.ts) | 原始单次收入账本（`last3` / `imps` / `ltv` / `prevDayPeak` 原子写回与晚水合合并） |
| [`src/services/adTierStats.ts`](../src/services/adTierStats.ts) | 会话级单档填充率统计（`TIER_WINDOW = 10`，驱动 `>=4` 次 & `>=50%` 上探晋升） |
| [`src/services/usInterstitial.ts`](../src/services/usInterstitial.ts) | iOS 美区 26 层双档滑窗状态机 |
| [`src/services/adPreloader.ts`](../src/services/adPreloader.ts) | Google 官方 Preloading API 缓冲池管理（全局 `<= 4` 槽、延迟销毁保 `PAID`、60s 锁自愈） |
| [`src/services/appOpenAd.ts`](../src/services/appOpenAd.ts) | Android App Open 4 档开屏控制器（`400ms` 步降、`3.5h` 过期） |
| [`src/constants/adPacing.ts`](../src/constants/adPacing.ts) | 全局唯一分日冷却常量（`90s / 60s / 45s`）与全量 `AdPlacement` 类型定义 |
| [`src/services/adFrequency.ts`](../src/services/adFrequency.ts) | 分日导航频控（`nav` / `nav_churn`）、`EXCLUDED` 白名单、冷/热启动与 15min 回放、防连环广告护栏 |
| [`src/services/interstitialVisibility.ts`](../src/services/interstitialVisibility.ts) | 跨路径共享可见态（45s 兜底）与全局唯一“上次展示时钟” |
| [`src/services/deviceRegion.ts`](../src/services/deviceRegion.ts) | 四级地区识别（Cloudflare Edge IP → Hermes Intl → NativeModules → US 时区） |
| [`src/services/adRevenue.ts`](../src/services/adRevenue.ts) | ILAR 单一收入漏斗（`ad_impression` / `Total_Ads_Revenue_001` / `AdLTV` 4 档 / 字符串与币种规范化） |
| [`src/constants/adRevenueConfig.ts`](../src/constants/adRevenueConfig.ts) | 远程收入配置 Schema 与兜底默认值（HKD 步长、`manualAdImpression` 双端开关） |
| [`src/services/adAudio.ts`](../src/services/adAudio.ts) | 广告弹出时自动暂停/恢复全站音频，防止 iOS `AVAudioSession` 冲突 |
| [`src/services/adWatchdog.ts`](../src/services/adWatchdog.ts) | 广告展示期间进程异常死亡（iOS Jetsam）检测与 Crashlytics 上报 |
| [`plugins/withAdMobMediation.js`](../plugins/withAdMobMediation.js) | Expo CNG 中介适配器插件（Liftoff `7.8.1.0`/`7.8.0.0` + InMobi `11.6.0.0`/`11.5.0.0` + Meta `6.22.1.0`，Android Next-Gen 排除经典库，iOS 夹紧 `>=15.1` + `-ObjC`） |
