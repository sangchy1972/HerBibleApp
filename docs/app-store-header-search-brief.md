# Her Bible — App Store Header & Search Results 素材制作备忘（下版制作，v1.8.0 暂不上）

> 来源：[Apple App Store Asset Best Practices](https://developer.apple.com/app-store/asset-best-practices/)
> 状态：**待制作（下次发版时出 3 个不同方向版本供挑选，v1.8.0 保持空白直接提审）**

---

## 一、为什么 v1.8.0 试做的几版不合格（复盘避坑）

1. **信息过载、元素打架**：把「App 图标 + 眉标 + App 名 + 双行标语 + 3 个功能胶囊 + 四周花朵线稿」全部塞进一张卡片，违背 Apple **“Focus on a single, clear idea（聚焦单一清晰核心）”** 原则。
2. **与系统自带 UI 重复**：App Store 产品页和搜索结果页**本身就会在卡片旁/下方显示 App 图标、名称和副标题**，素材里再放一套“名片式 Logo + 名字 + 标语 + 胶囊”既重复又显杂乱。
3. **手机端视觉层级弱**：在 iPhone 上缩放后，细碎装饰线、小眉标和小胶囊全部变成噪点，看不出 App 真正的使用体验。

---

## 二、Apple 官方 Best Practices 核心要点

### 1. Product Page Header（产品页头图）
- **规格**：`3840 × 1646`（21:9），纯 RGB PNG（无透明通道）；核心安全区居中 `1646 × 661`（`x: 1097–2743, y: 493–1154`）。
- **官方原则**：
  - **只讲一件事（Focus on a single, clear idea）**：不要堆砌卖点和 UI 碎片。
  - **面向首次访问用户定基调（Set the tone for first-time visitors）**：用极简、高辨识度的品牌视觉或节期/核心氛围欢迎用户。
  - **严格按 Apple 官方模板校验**：下载 Apple 页面提供的 Figma / Photoshop / Pixelmator 模板，核对系统渐变遮罩、状态栏与 App 图标叠加位置。

### 2. Search Results（搜索结果卡片）
- **规格**：`3840 × 2560`（3:2，最小 `1920 × 1280`），纯 RGB PNG（无透明通道）；核心安全区居中 `2168 × 1030`（`x: 836–3004, y: 765–1795`）。
- **官方原则**：
  - **一眼看懂 App 是干什么的（State the obvious）**。
  - **展示真实一手体验（Showcase the firsthand experience）**：直接放大展示 App 最打动人的核心界面/内容（如精美每日经文卡或早晚祷页面），而不是做成名片式纯文字横幅。
- **可选方案**：也可用单张 **Universal Asset（16:9，`5244 × 2950` PNG）** 统一覆盖 Header + Search Results，强化品牌一致性。

### 3. 红线与品牌铁律
- 无价格/折扣/“免费”/“#1”等营销词，符合 4+ 分级，无竞品元素，无透明通道。
- **Her Bible 品牌风格**：对齐 `商店图 v4-米白玫瑰`（米白 `#FBF7F6` + 玫红 `#E63F69` / `#DA4376` + 深墨 `#1E1B2E` + Source Serif 4 / Playfair 衬线），**禁止**泛宗教风“发光圣经/光柱/十字架/厚重油画花朵”。

---

## 三、下版计划输出的 3 个极简候选方向

1. **方向 A — 品牌标志极简版（纯色玫红 / 米白高反差）**
   - Header：大面积 Her Bible 招牌粉（或极净米白），画面中**只有 1 个视觉焦点**（干净放大的品牌字标 / Logo 视觉，零眉标、零胶囊、零杂乱边花）。
   - Search Results：放大单张极具情绪感染力的真实每日经文卡（如 Psalm 46:5）+ 至多 3–4 个超大号词。
2. **方向 B — 真实体验直出（Firsthand Experience 路线，最贴合 Apple Search 建议）**
   - 直接把 Her Bible 最美的一张晨祷/经文卡或红字圣经阅读器做局部超清特写（裁掉细碎顶栏/底栏），配 1 句超简洁大标题（≤4 词），手机缩略图里一眼看懂“女性每日读经与祷告”。
3. **方向 C — 氛围水彩 / 节期情绪版（Universal 16:9 通用路线）**
   - 参考 `头图制作规格-灵修邮件.md` 的柔和晨光/水面/云端水彩意境，大面积留白 + 极简单一品牌锚点，天然适配 7 种语言、不与 Apple 系统文字打架。

> 下次制作前先从 `https://developer.apple.com/app-store/asset-best-practices/` 下载 Apple 官方模板对照叠加层，再同时出以上 3 个方向，放进真机/App Store Connect Preview 里横向对比挑选。
