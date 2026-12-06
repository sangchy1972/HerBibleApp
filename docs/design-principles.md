# Her Bible — Global UI & UX Copy Design Principles (De-AI Standard)

> Established 2026-12-05 from direct owner design reviews. Applies to **all** new and refactored surfaces (UI upgrade, Achievement/Settlement screens, Bible Stories, Christmas & seasonal Plans, Home banners, and Ads).

---

## 1. Visual & Layout Rules (Zero AI Flavor)

1. **Photorealistic editorial photography over AI watercolor / ink illustration**:
   - Story covers, Christmas Plan covers, and Home hero banners use authentic, natural-light documentary/editorial photography (35mm film feel, grounded color, real texture). Avoid painterly ink/watercolor backdrops or glossy AI CGI.
2. **Real bundled app fonts only — never introduce new font families**:
   - Headings: `FONTS.loraBold` (`fontWeight: '600'` per Android Lora rule).
   - Body / Scripture / Prayer: `FONTS.serif` (`SourceSerif4Variable-Roman`).
   - UI chrome / buttons / labels: `FONTS.lato` & `FONTS.latoBold` (CJK falls back cleanly to system PingFang / Noto Sans CJK).
3. **Strict type floor & generous legibility**:
   - **Absolute minimum font size on new/refactored reading & card UI: `14pt`** (no 11–12pt ant text on metadata, durations, photo captions, or buttons).
   - Image overlay labels must be bold (`≥15pt`, `700` weight) with crisp contrast over natural shadow or clean dark scrim.
   - Body text `18–19.5pt` with tight, magazine-grade line height (`~1.55–1.60`, ~10% tighter than loose web prose).
   - **No italics** (`fontStyle: 'italic'` avoided across prayers, quotes, and captions).
4. **Flat, clean surfaces — zero borders, zero shadows, zero horizontal rules**:
   - Content cards use pure flat surface contrast (`#FFFFFF` or `#F2EAE8` on `#FBF7F6`, `#1C1924` for dark keepsakes) — **no `borderWidth` outlines, no drop shadows**.
   - Separate paragraphs and sections with clean spacing, **never horizontal divider lines**.
   - Primary CTA buttons (`#E63F69`) are flat, crisp, solid — **no pink/colored glow shadows**.
   - Image corner radius tightened `-30%` to **`10px`** (thumbnails `7px`).
5. **No decorative AI line-art icons or emoji**:
   - Never stick hollow hearts, stars, clocks, tiny ribbons, or decorative sparkles next to headings or metadata. Let bold typography carry hierarchy.
   - Top reading bar follows Her Bible's real `PlanDayWalk` + `GospelPsalmReader` pattern: thin top segmented bar (`3.5px`), bare `<` chevron left, bare `music` icon right (no frosted pill bubbles, no `"Ambient"` text chip).
6. **Physical, tactile Achievement art & real Lottie celebration**:
   - Achievement unlocks use Her Bible's real hexagonal brushed-brass & cloisonné enamel badge craft (`assets/badges/*.png`), never flat pink gradient circles or neon halos.
   - Pair badge unlocks and story/plan completion screens with our real celebratory confetti (`assets/lottie/confetti.json`) + crisp spring landing + animated solid `#E63F69` progress bar for unmistakable ritual and delight (never overlapping text or icons).
7. **No awkward repeated hero thumbnails inside reading pages**:
   - When an opening cover already shows full-bleed photography, the following reading page transitions directly into clean, spacious typography — never repeat the same photo shrunk into a boxed header card.

---

## 2. UX Copy & Localization Rules (Concise & Idiomatic)

1. **App UI is not an essay — cut 50–70% of explanatory words**:
   - Prefer crisp, scannable nouns and numbers over descriptive sentences.
   - Examples:
     - ❌ `今晚的睡前圣经故事 · 夏甲在泉水旁` → ✅ `睡前故事` / `Bedtime Story`
     - ❌ `2 分钟安宁阅读 · 伴柔缓钢琴曲` → ✅ `2 min`
     - ❌ `2 分钟沉浸故事` → ✅ `2 min`
     - ❌ `进入第 1 幕` / `继续 · 第 2 幕` → ✅ `开始阅读` / `继续` (`Read` / `Continue`)
     - ❌ `阿们 · 完成这个故事` → ✅ `阿们` (`Amen`)
     - ❌ `此刻的简短祷告` → ✅ `祷告` (`Prayer`)
2. **Never expose internal product jargon to users**:
   - Don't label screens `"Act I"`, `"3 幕微剧集"`, `"沉浸故事"`, or explain a progress bar with redundant subtext (`"本季还剩 7 个经典故事待开启"`). The progress bar (`1 / 8`) already says it.
3. **Native, warm, modern spoken wording across all 7 languages (`en`, `zh-Hans`, `zh-Hant`, `es`, `pt`, `de`, `fr`)**:
   - Reject literal translationese, archaic bookish wording, and awkward inverted phrasing (e.g., `"逃进书珥的旷野"` → `"逃进旷野"`; `"你的眼泪，祂都看见"` → `"他能看到你所有的眼泪"`; `"承受了最尖锐的冷眼与苦待"` → `"等来的却是无休止的刁难和委屈"`).
   - Keep Bible quotations 100% verbatim to the selected translation, while keeping story narration, reflections, and prayers warm, natural, and effortless to read aloud.
4. **One title per block**:
   - Don't stack kicker + title + subtitle + description on the same card. Title + minimal metric (`2 min`, `1 / 8`, `Genesis 16`) is enough.
