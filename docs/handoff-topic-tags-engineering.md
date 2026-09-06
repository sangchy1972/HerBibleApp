# 交接：Topics 主题标签库 + 主题问答（Topic Guides）

两份数据，一起用。坐标一律 **KJV 1769** 章节编号，其他六个译本靠换算表定位。
全部是 refs-only：不存经文正文（英文那份为方便审稿冗余存了一份），
经文由 app 按坐标从我们已有的 CDN 语料现取。

## 1. 文件在哪

本机：`pd-text-corpus-work/_work/topic-tags/`

```
topics.json                    161 个主题 × 7 语言名称（id 已冻结，恒定不改）
tags/<book_slug>.json     ×66  主题标签边表：每卷每一节 → 主题 id 数组
source-tags/<book_slug>.json ×66  Nave's/Torrey 原始主题 slug（搜索同义映射用）
related-topics.json            主题共现表（推荐位起手建议）
versification-map.json         KJV 坐标 → 其余六译本坐标的换算表
versification-notes.md         换算表怎么来的、哪里对不上
topic_stats.md                 每主题命中数、每卷密度、质检记录

touchpoints/
  topics-en.json               主题问答，英文（60 主题 / 300 问）
  topics-pt|es|zh-Hans|zh-Hant|de|fr.json   同上，六语
  manifest.json                各语言文件的条数、字节数、sha256
```

经文语料仍是现有的那套：`cdn.jsdelivr.net/gh/sangchy1972/pd-text-corpus@<sha>/bibles/<lang>/books/<slug>/chapters/<n>.json`

## 2. tags/ 怎么用

```json
// tags/psalms.json
{ "book": "psalms",
  "verses": { "23:1": ["god","contentment","trust"], "23:2": [], "121:7": ["protection"] } }
```

- 键是 `"章:节"`，**每一节都有键**，值为空数组表示「这节判定为无主题」，不是漏做；
- 每节 0–4 个标签，**按相关度排序，第一个是最贴题的**；主题页排序、卡片主色都可以用这个顺序；
- 全书 31,102 节，8,741 节有标签（28.1%），16,319 条 topic→verse 断言；
- 每个主题保底 ≥25 节，最多 374 节。

**建主题页**：把 66 个文件读一遍，反查成 `topic → [book, "章:节"]` 即可。相邻节（如 121:7 和
121:8 同属 protection）在渲染层合并成一张卡，数据里是分开的单节。

**建索引**：`(book, chapter, verse) → topics[]` 直接可用于阅读器里给经文显示标签 chips。

## 3. source-tags/ 怎么用（搜索同义映射）

```json
// source-tags/ephesians.json
{ "book": "ephesians",
  "verses": { "6:11": ["armor","weapons","satan","christian-warfare", ...] },
  "chapters": { "6": [...] } }
```

Nave's(1896)/Torrey(1897) 的原始主题 slug，原样保留、一个没删，覆盖 30,615 节。
**只用于服务端搜索的同义扩展**，不要显示给用户：用户搜 `weapon`，你在这里命中
`ephesians 6:11`，再回 `tags/ephesians.json` 看这节我们打的是 `equipment`，
于是把搜索结果导向 equipment 主题页。平均每节 6 个标记、最多 20 个，噪声大，含大量人名地名。

## 4. 七译本坐标换算（重要）

标签和问答的坐标都是 KJV 编号。中文两版编号与 KJV 完全一致，**德法西葡有位移**。

```json
// versification-map.json
{ "de": { "psalms": { "46:10": "46:11" }, "joel": { "2:28": "3:1" } },
  "es": { "job": { "40:2": "MISSING" } } }
```

取经文时：

```
localRef = versificationMap[lang]?.[book]?.[kjvRef] ?? kjvRef
if (localRef === "MISSING") 该语言下跳过这一节
```

- 表里**没有**的坐标 = 同号对齐，直接用；中文两版的表是空的；
- 德文 763 处、法文 680 处需要换算（九成是诗篇题记行，希伯来传统把「大卫的诗，交与伶长」
  算作第 1 节）；西/葡各 12–13 处；
- 只有 2 节在西语译本里根本不存在（伯 40:2、40:4），标为 `MISSING`；
- 全部逐条比对过经文正文，细节见 `versification-notes.md`。

## 5. topics-<lang>.json 怎么用

```json
{ "v": 1, "lang": "pt", "count": 60, "questionCount": 300,
  "topics": [{
    "topic": "worry",                       // = topics.json 的 id，跨语言的连接键
    "title": "Preocupação",
    "intro": "…",                           // 主题页顶部那段释义
    "questions": [{
      "id": "worry-q1",                     // 跨语言恒定
      "q": "…",
      "scriptures": [{
        "refs": ["matthew 6:27"],           // KJV 坐标，连接键
        "refs_local": ["matthew 6:27"],     // 该语言的坐标，取正文用这个
        "note": "…"                         // 可选：经文下面那行小字
      }],
      "answer": "…",
      "takeaway": "…"
    }],
    "related": ["trust","fear","peace","rest"]   // 底部推荐位
  }]
}
```

- **`refs_local` 已经替你换算好了**，直接拿去语料取正文，不需要自己再跑换算表；
  `refs` 保留 KJV 坐标，用于跨语言 map 和跳转阅读器时的定位；
- 一个 scripture 块里 `refs` 可能有多节（如 `["luke 10:41","luke 10:42"]`），
  连续节渲染成一段，显示引用是「路加福音 10:41–42」；
- `note` 不是每个块都有：英文里是解释 KJV 古语（`take no thought` = 别焦虑），
  其他语言里是解释该译本自己的难词或**假朋友**（如和合本的「强暴」是暴力、
  Luther 的 `Geiz` 是贪婪不是吝啬、RV1909 的 `flacos` 不是「瘦」）。有就显示，没有就不显示；
- **英文那份多两个字段**：`display`（"Matthew 6:27"，可直接显示）和 `text`（KJV 正文，冗余存的）。
  其他六语没有 `display` —— 请用 app 现有的书卷名表 + `refs_local` 自己拼引用文字，
  这样和阅读器里的叫法一致；
- 60 个主题有问答，另外 101 个主题只有标签库的经文列表，主题页照常能开，只是没有 intro 和问答。

## 6. 验收脚本该查什么

- `tags/` 每卷的键数与该卷 KJV 逐章节数相符（已过，0 error）；
- 所有标签 id ∈ `topics.json`，每节 ≤4 个，无重复（已过）；
- `topics-*.json` 的 `refs` 在 KJV 中存在、`refs_local` 在对应译本中存在（已过）；
- 七个语言文件的 `topic`/`id`/`refs`/`related` 完全一致（已过，这是跨语言切换不串页的前提）；
- 英文的 `text` 与语料逐字一致（已过）。

## 7. 已知边界

- 60 个主题的问答里有十几处引用超出了标签库（例如 safety 用了马太 4:7）。
  规格允许，但主题页的经文列表里不会出现这些节。要完全对齐的话，
  把这些节补进 `tags/` 即可（不影响现有数据）。
- 敏感主题（sadness、sickness、health、temptation、anger、marriage、forgiveness 等）
  的 answer 里写了「找医生 / 找辅导 / 找家暴求助」这类出口，但**没有电话号码**——
  号码需要按地区配置，建议做成一个可替换的组件由 app 注入。
- 主题名称的 7 语言在 `topics.json` 里；161 个主题 id 已冻结，不要改。
