# Her Bible — 接管路线图 & P1 规格书（v1.7.6 → v1.9.0）

> 决策锁定日期：2026-11-28 · 适用平台：iOS & Android 双端同步发布（每月至少 2 版）

---

## 一、立即待验收与发布（v1.7.6 + Cloudflare D1 根治）

在新会话（仅打开 `/Users/liwencao/HerBibleApp` 工作区）启动后，第一步直接执行：

1. **本地三重门禁验收**：
   ```bash
   npx tsc --noEmit
   npx jest
   node scripts/i18n_audit.mjs
   ```
2. **Cloudflare D1 索引建表 + Email Worker 重新部署**（根治 500 万/天 `rows_read` 告警，记得先 `unset CLOUDFLARE_API_TOKEN`）：
   ```bash
   cd workers/herbible-email
   npx --yes wrangler d1 execute herbible-email --remote --file=schema.sql
   npx --yes wrangler deploy
   ```
3. **提交并推送 D1 + P0 改动**（含 iOS WidgetKit 小组件、全局浅/护眼/深色阅读主题、现代译本音频一键切换、Paywall 地区价格兜底、合规改造后的 `CommentsSheet`）。
4. **双端打包发布 v1.7.6**：
   - `npm run build:all`（带上 iOS 非美区广告重试 `dd075d9`、IAP 错误码透出 `e66a563`、IAP 终身防降级守卫 `fbfee9f` 及全部 P0）。
   - App Store Connect 提审 `1.7.6` 时，务必在 **Marketing URL（营销网址）** 填入 `https://everlandapps.com`（解决 iOS 83% 广告流量 `app-ads.txt` 未授权问题）。
   - 注：因新增了 iOS WidgetKit Extension (`com.holy.bible.kjv.audio.prayer.VerseWidget`) + App Group (`group.com.holy.bible.kjv.audio.prayer`)，EAS Build 首次打包会自动签发 Extension Profile，需留意构建日志中的证书同步。

---

## 二、P1 三大核心版本规划（全部已由老板拍板锁定）

### 版本 A · v1.8.0 — 圣经阅读器进阶 + 经文背诵通知系统（预计 2 周）

#### A1. 圣经阅读器三大升级
1. **双译本对照（Parallel / Compare Versions）**
   - 支持同屏上下逐节对照任意两个译本（如 **BSB + KJV**、**英文 + 简体/繁体中文**、**ES 现代 + RV1909** 等）。
   - **商业化权限**：归 **Premium 会员权益**；免费用户开放 **1 章免费完整预览**（预览结束后温和引导至 `RemoveAdsScreen` 付费墙）。
   - 复用现有 `bibleService.fetchChapter` 双路加载与 `versification.ts` 节号对齐（确保德/法/中文诗篇不错节）。
2. **耶稣红字版（Words of Jesus in Red）**
   - **权限**：**免费开放**，提升欧美新教用户（KJV / BSB）留存与好评。
   - 在 `BibleScreen` 的 `Aa` 面板与 `SettingsScreen` 提供「Red Letter / 耶稣红字」开关；数据通过构建脚本提取标准红字区间表（KJV/BSB 规范坐标），纯端侧渲染无额外网络负担；深色模式下自动提高红字明度保证 WCAG 4.5:1 对比度。
3. **66 卷书整本圣经阅读进度地图（Bible Reading Map）**
   - **权限**：**免费开放**，入口位于圣经书卷抽屉顶部 + Profile 统计卡。
   - 直接消费现有 `ReadChaptersContext`，可视化展示 **全本百分比 / 旧约 39 卷 / 新约 27 卷** 的逐卷进度条与已读章数矩阵，点击任意书卷直达下一未读章。
4. **BSB 官方 CC0 真人音频上 CDN（内容管线并行）**
   - **版权已确认**：Berean Standard Bible 文本与官方真人音频均为 **CC0 1.0 公有领域**（商业免费、零版税，只需保持原文并保留致谢）。
   - 规划将 BSB 官方音频压缩标准化后上传至 `herbible-audio-7languages`（`audio.everlandapps.com/bible_audio_7languages/EN_BSB/`），并在 `editions.ts` 将 `en-bsb` 的 `audio` 翻为 `true`（上传前按规则先向老板汇报桶/路径/总大小）。

#### A2. 经文背诵（Scripture Memory）+ 通知弹窗替代 Quiz
- **核心 3 步 1 分钟流程**（支持每日经文、收藏经文与精选主题金句库）：
  1. **Step 1 · 填空补词**：随机隐藏 25–30% 关键词，轻点候选词气泡补全。
  2. **Step 2 · 首字母线索**：展示首字母骨架，强化记忆提取。
  3. **Step 3 · 完整重现与打卡**：无提示拼出/默念完成 → 触发轻盈 Lottie 庆祝 + 计入连胜与背诵徽章 + 自然插页广告位（遵守全局 60s 下限）。
- **通知与悬浮卡策略（已锁定）**：
  - 将**每日互动通知弹窗 & Android 悬浮卡默认槽位切换为「每日经文背诵」**（降低 Quiz 的考试压力感、拉高点击率）。
  - 在 `NotificationsScreen`（及悬浮卡设置）提供 **「经文背诵 / 圣经问答」自由切换开关**（默认选中经文背诵），Quiz 继续保留在 App 首页/探索入口。

---

### 版本 B · v1.8.5 / v1.9.0 — AI 圣经伴读 & 全屏 Lottie 仪式感祷告生成器（预计 2 周）

#### B1. 后端架构（已锁定）
- **独立 Cloudflare Worker**：`workers/herbible-ai/`（自定义域名如 `ai.everlandapps.com`，保护在 Cloudflare Access Service Token + 频率限流下）。
- **模型**：调用 **Gemini Flash**（成本约 `$0.0003/次`，低延迟、多语言表现极佳，API Key 仅存 Worker Secret，绝不进客户端）。
- **安全与护栏**：
  - 严格的 System Prompt（温暖、鼓励、尊重圣经原文、7 语种跟随 `uiLang`、不冒充神、遇到自伤/严重心理危机提示专业求助热线）。
  - 按设备/用户做日级限流防刷，避免恶意盗刷 API 额度。

#### B2. 商业化与付费墙策略（已锁定）
- **免费用户**：每天 **1 次免费** + 观看 **1 次插页广告解锁当日第 2 次**（遵守全局 60s 间隔与广告音频暂停规则）。
- **Premium 会员（年付 / 月付 / 终身）**：**无限次使用** + 无广告 + 同步升级 `RemoveAdsScreen` 与 `OnboardingFlow` 付费墙文案，从单一「去广告」升级为 **「Her Bible Premium：无限 AI 专属祷告 + 双译本对照 + 全站无广告」**。

#### B3. 四幕全屏 Lottie 仪式感视觉设计
1. **入口布局**：首页「Ask / Pray about this」入口卡片 + 心情经文页直达按钮 + 圣经阅读器选中经文工具栏。
2. **第 1 幕 · 静心倾诉（Quiet Sanctuary）**：全屏柔光呼吸背景（适配浅色玫瑰金 / 夜间深紫星光）、女性高频心境快捷芯片 + 自由倾诉框。
3. **第 2 幕 · 交托等待（Lifting Up）**：点击发送后触发**全屏定制 Lottie 动效**（金色光尘缓缓上升 + 玫瑰光环呼吸绽放 + 呼吸引导语），把 2–4 秒 AI 响应转化为神圣的静默交托体验。
4. **第 3 幕 · 圣言与专属祷告显现（Sacred Reveal）**：Lottie 光晕散开，柔美祷告背景钢琴音乐自动淡入（复用 `PrayerBackgrounds` + `useAdAudioPause`），逐段呈现：① 贴合处境的圣经金句（可点击直跳全章）→ ② 温暖女性视角安慰与解经 → ③ 定制第一人称祷告词。
5. **第 4 幕 · 阿们与封存（Seal with Amen）**：点击「阿们并存入我的祷告」触发**全屏轻盈 Lottie 祝福绽放** + 轻触反馈，自动写入 `PrayersContext`（我的祷告日记），支持一键进入经文卡片工作台生成图片分享。

---

## 三、待老板后续配合的后台事项
1. **Firebase Crashlytics 崩溃拉取**：待您晚上拿到设备登录 Google 后，在单工作区新会话中拉取 Android / iOS 近 7 天崩溃栈并逐条清零。
2. **Gemini API Key**：开工 AI 伴读 Worker 前，由您在 Google AI Studio 获取 Key 并通过 `wrangler secret put GEMINI_API_KEY` 写入。
3. **AdMob 后台**：处理香港 AdSense「Payments issue」提示 + 补齐 Liftoff / Meta 的 iOS 中介单元。
