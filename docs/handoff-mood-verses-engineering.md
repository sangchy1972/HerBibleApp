# 交接：心情经文库（首页 How are you feeling today）

**要改的：** 以前 `constants/moodContent.ts` 给 9 个心情各配 1 节经文，现在每个心情有 **100 节**。
每次点心情都换一节，同一个心情的 100 节全部看完之前不重复。原来那 9 节还在库里，是各心情的第 001 条。

## 1. 文件

`pd-text-corpus-work/_work/mood-verses/mood-verses.json`（约 150 KB，七语共用一份）

- 这个文件只存**经文坐标**，不存正文。正文照旧从语料库按版本取（和阅读器、Topics 同一套）。
- 可以直接打进 app 包，也可以走 CDN。
- `mood-verses-review.xlsx` 是给业主审阅用的，**不用接**。

## 2. 结构

```jsonc
{
  "v": 1,
  "versions": ["en","en-bsb","zh-Hans","zh-Hant","de","fr","es","es-pddpt","es-bes","pt","pt-blivre"],
  "ui": { "subtitle": { "en": "God’s verse for you", "zh-Hans": "神给你的经文", … } },
  "moods": {
    "anxious": {
      "title":  { "en": "When you feel anxious", "zh-Hans": "当你感到焦虑时", "pt": "Quando você está ansiosa", … },
      "topics": ["worry","peace","trust","rest","prayer","dependence","protection","contentment"],
      "verses": [
        { "id": "anxious-001", "refs": ["philippians 4:6","philippians 4:7"], "topic": "worry", "core": true },
        { "id": "anxious-011", "refs": ["psalms 4:8"], "topic": "protection", "core": true,
          "local": { "de": ["psalms 4:9"], "fr": ["psalms 4:9"] } }
      ]
    }
  },
  "lead": { "zh-Hans": { "psalms 23:1": ["（大卫的诗。）", ""] },
            "es":      { "psalms 23:1": ["Salmo de David. JEHOVÁ", "Jehová"] } }
}
```

| 字段 | 含义 |
|---|---|
| `id` | 全局唯一，跨语言不变，埋点和「看过没」都用它 |
| `refs` | KJV 坐标（1–3 节连续），和 Topics、tags 的坐标是同一套 |
| `local[版本]` | 只有这个版本的编号和 KJV 不同时才会出现（德、法诗篇多一节题记之类），**已经换算好了，直接用** |
| `topic` | 这节经文所属的主题 id，可以跳到 Topics 页 |
| `core` | 每个心情约 20 节，新用户先从这些里抽 |
| `lead[版本][本地坐标]` | 这节经文开头要替换的一段文字（见 3.2） |
| `title` / `ui.subtitle` | 卡片标题文案（七语）。葡、西、法用了阴性形式（ansiosa / anxieuse），是故意的。App 已有文案的话可以不用 |

## 3. 取正文

### 3.1 坐标
```ts
const localRefs = verse.local?.[versionCode] ?? verse.refs;   // versionCode 就是语料目录名：en-bsb、pt-blivre……
```
每节从语料取正文，按顺序用空格连起来。有任何一节取不到，就跳过这一条，抽下一条（正常情况下不会发生，11 个版本全部核对过）。

### 3.2 开头替换（必须做）
和合本、Luther、Segond、RV1909、Bíblia Livre 把诗篇标题直接写在第 1 节正文里，比如「（大卫的诗。）耶和华是我的牧者」「Salmo de Davi: O SENHOR é meu pastor」。有的版本还带希伯来字母小标题（`NUN.`、`Aine.`）。RV1909 每章第一个词全大写（`JEHOVÁ es mi pastor`）。这些都已经逐条算好放在 `lead` 里：

```ts
const fix = data.lead[versionCode]?.[localRef];
if (fix && text.startsWith(fix[0])) text = fix[1] + text.slice(fix[0].length);
```

### 3.3 卡片显示清理（建议做，阅读器里不用动）
在全部 900 条 × 11 个版本上测过，只会去掉下面这些东西：
```ts
s = s.replace(/（(?:或译|或作)[^（）]*）/g, '');                           // 和合本随文小注
s = s.replace(/\s*[（(](?:细拉|細拉|Selá|Sela|Selah)[）)]/g, '');           // 细拉 / Selah
s = s.replace(/\s+(?:Selah|Sela|Selá)\.?(?=\s|$)/g, '');
// 首尾落单的引号（节选时常见：… 不要作声。」 / … be still.”）：左右数量不相等时，删掉落单的那个
// 首字母大写（Almeida 有些节是小写开头：o Senhor pelejará…）
```

### 3.4 引用文字
书卷名用 app 现有的书名表，章节用 `localRefs`，连续的节写成「腓立比书 4:6–7」。

## 4. 抽取逻辑（保证 100 节不重样）

每个心情一副「牌」，存在本机（AsyncStorage key 可以叫 `moodDeck:v1:<mood>`，存 `{order, pos, lastId}`）。

```ts
function newDeck(mood, isFirstDeck, lastId) {
  const vs = data.moods[mood].verses;
  let order = isFirstDeck
    ? [...shuffle(vs.filter(v => v.core)), ...shuffle(vs.filter(v => !v.core))].map(v => v.id)   // 第一副：core 在前
    : shuffle(vs).map(v => v.id);
  if (order[0] === lastId) order.push(order.shift());   // 新一副的第一张不能和上一张相同
  return order;
}
// 每次点这个心情：取 order[pos]，pos++；pos 到头了就重新发一副，isFirstDeck = false
```
- 和日期无关，每点一次换一节。
- 切换语言或版本不影响牌序，因为 id 是跨语言的。
- 库更新后：存着的 id 如果在新库里找不到，就重新发一副。

## 5. 界面建议
- 标题：`moods[m].title[lang]`；副标题：`ui.subtitle[lang]`。
- 经文下面加「延伸阅读 → 〈主题名〉」，跳到 Topics 页的 `verse.topic`。主题名用 Topics 已有的七语名字。
- 可选：卡片底部用 `moods[m].topics` 显示 3–4 个相关主题。

## 6. 替换 moodContent.ts
`getMoodVerse(mood, lang)` 改成 `getNextMoodVerse(mood)`，返回一条 verse 对象，渲染按第 3 节来。原来的 9 节不用单独保留。

## 7. 埋点（按现有 analytics-events 的格式补）
- `mood_verse_view`：`{ mood, verse_id, version, deck_pos }`
- `mood_verse_topic_click`：`{ mood, verse_id, topic }`
- 分享或收藏的话：`mood_verse_share` / `mood_verse_save`

有了 `verse_id` 就能看出哪些经文最受欢迎、哪些总被划走，以后按数据调库。

## 8. 验收
- 每个心情 100 条，`id` 全局唯一，每条 1–3 节连续经文。
- 11 个版本 × 900 条都能取到正文；按 3.2 替换后，没有一条以诗篇标题开头。
- 同一个心情连点 100 次，100 节不重复；第 101 次开始新一副，而且第一张不等于第 100 张。
- 新装机第一次点某个心情，出来的是 `core: true` 的经文。

## 已知数据边界（不影响上线）
- **一节经文最多出现在 4 个心情里。** 同一个心情里 100 节都不一样；不同心情之间可能碰到同一节。
- **挑选和审读过程：** 先按 KJV/BSB 选，再逐条对照 11 个版本审读。凡是某个译本把意思翻反、读起来像责备、编号错位、或者正文有问题的，都换掉了，共 75 处；另外为了去重换了 38 处，因为语料 typo 换了 3 处。前两类的明细见审阅表的「替换记录」页。
- **语料里发现的几处 typo 没有改语料**，涉及的经文已经换掉，这里只作记录：
  - Almeida：以赛亚书 33:2、25:1 开头是「ç Senhor」，应为「Ó Senhor」
  - Luther：约伯记 19:25、约翰福音 14:16 正文里夹着编者注
  - Luther：传道书 5:12（KJV 编号）把「Schlaf」错成「Schaf」
