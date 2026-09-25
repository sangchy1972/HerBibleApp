# 交接：祷告日志 + 神的信实（已蒙应允）

> 2026-09-24 ｜ 内容侧（灵修/释经）出稿，交工程实施
> 代码核对基于当前 `src/`：`NotesContext.tsx`、`progressMerge.ts`、`cloudBackup.ts`、`ProfileScreen.tsx`、
> `PrayerFlow.tsx`、`MoodCheckInSheet.tsx`、`AchievementsContext.tsx`、`adFrequency.ts`、`storageBudget.ts`、`promptSurface.ts`。
> 行号会漂移，下文尽量用函数名/变量名定位。

---

## 0. 三十秒版本

- 她可以把一件事**带到神面前**（写一条祷告），之后把它标记为**神回应了**（附一句「神怎么回应的」和日期），或者**交在神手里**。
- 数据放**新 key `prayers:v1`**，不塞进 `notes:v1`（理由见 §2.1）。数据形状、合并函数、卡片样式都复用笔记系统。
- 新增一个「我的祷告」页（三个分段），Profile 加一张「神的信实」卡，祷告流程和心情经文各加一个入口。
- **一期没有新的原生依赖**。
- 有 6 条牧养约束是硬规则，违反按 bug 处理（§1）。云备份有 3 个必须知道的坑（§5）。
- 正面心情也有入口，写下的是一条**感恩**，直接归入「神回应了」（§4.5 ②）。
- 业主已拍板的 4 件事见 §12：Amen 后插屏照常；不做应用锁；正面心情给入口；「交托了」的英文用 **In His hands**。

---

## 1. 牧养约束（违反即 bug）

这个功能最大的风险不在技术，而在它会不会让她觉得「神没理我」或「是我信心不够」。下面几条请当成验收标准：

1. **永远不出现「未应允」这一类的词。** 默认状态叫「在祷告」。中英文禁用词见 §9.3，QA 要全局搜一遍。
2. **不给没回应的祷告计数。** 任何地方都不显示「你有 12 条祷告还没被应允」「3/15」这类数字。
   Profile 卡片也不显示「神回应了你 N 次」——应允不是分数。
3. **不做徽章、不进连续打卡、不进周回顾统计。** 不要在 72 枚徽章里加「应允 10 次」之类的，
   也不要让写祷告算进笔记数量徽章（用独立 key 可以自动避开，见 §2.1）。
4. **「交托了」和「神回应了」同样郑重。** 视觉上不能让「交托」看起来像失败、归档或删除。不要用灰色、划线或折叠。
5. **推送通知、桌面小组件、锁屏上永远不出现祷告的内容。** 一期也不做任何祷告相关的推送（§4.6 的回访只在 app 内）。
6. **「一年前的今天」只能回顾已经回应的祷告**（二期功能）。仍在祷告和交托了的，一律不推回顾：
   她为妈妈的病祷告过，妈妈后来走了，这时候跳出一张回顾卡就是二次伤害。

文案上，功劳归给神的信实，不归给她祷告得好：写「神听见了 / 神回应了」，不写「你的祷告成功了」。

---

## 2. 数据

### 2.1 为什么是新 key `prayers:v1`，而不是 `notes:v1` 里加 `kind: 'prayer'`

最初的想法是往 `notes:v1` 加一种 kind。核对代码后发现这样会漏到三个地方：

| 位置 | 现在的写法 | 如果祷告进了 `notes:v1` |
| --- | --- | --- |
| `ProfileScreen.tsx` → `verseNotes` | `notes.filter(n => n.kind !== 'reflection')` | **祷告会出现在「笔记」列表里**。旧版本 app 同样会显示出来，而旧版本没法再改 |
| `AchievementsContext.tsx` → `notesCount: notes.length` | 所有 notes 都计数 | 写祷告会触发 `note.count15` 这类笔记徽章，违反 §1.3 |
| `AchievementsContext.tsx` → `noteAddedToday` | 任何 note 都算 | 写祷告会点亮三连徽章的「笔记」那一格 |

第一条最严重：用户在新手机上写了私密的祷告，登录旧版本的另一台设备恢复备份后，祷告内容会出现在「笔记」里。

用独立 key，以上三处一行都不用改，**合并函数照样复用**：`unionByIdNewestEdit()` 本来就是泛型的。

### 2.2 类型

新建 `src/state/PrayersContext.tsx`：

```ts
export type PrayerStatus = 'praying' | 'answered' | 'entrusted';
export type AnswerKind   = 'as_asked' | 'differently' | 'changed_me';
export type PrayerSource = 'journal' | 'prayer_flow' | 'mood';

export interface PrayerEntry {
  id: string;              // 见 §2.3，不要用 String(Date.now())
  text: string;            // 祷告正文；删除后清空为 ''
  savedAt: string;         // ISO，写下的时间，永不改变
  editedAt?: string;       // ISO，任何修改都要更新它（含状态变更、回访、删除）——合并靠它，见 §2.3
  status: PrayerStatus;
  type?: 'request' | 'thanks'; // 缺省 = 'request'（祈求）。'thanks' = 正面心情写下的感恩，见 §4.5 ②
  forWhom?: string;        // 为谁祷告，可空，≤40 字
  verseRef?: string;       // 她抓住的应许（沿用 Note 的两个字段名）
  verseText?: string;
  source: PrayerSource;
  resolvedAt?: string;     // 'YYYY-MM-DD'，本地日期；status 为 answered / entrusted 时必填，她可以改
  answerKind?: AnswerKind; // 仅 answered
  answerNote?: string;     // 「神怎么回应的」那一句 / 交托时想对神说的话，可空，≤500 字
  checkIns?: string[];     // 每次回访点「继续祷告」的 ISO 时间，用于 §4.6 计算下一次回访
  deletedAt?: string;      // 墓碑，见 §2.3
}
```

存储：`AsyncStorage['prayers:v1'] = JSON.stringify(PrayerEntry[])`，**普通数组**（`unionByIdNewestEdit` 按数组处理）。

### 2.3 五条写入规则

1. **每一次修改都要更新 `editedAt = new Date().toISOString()`。** 包括标记应允、交托、重新祷告、回访点「继续」、删除。
   `unionByIdNewestEdit` 用 `editedAt ?? savedAt` 判断同一个 id 哪边更新；平局时保留本地。
   只改 `status` 而不更新 `editedAt`，恢复备份时应允状态就会被旧副本盖掉。
   （`NotesContext.editNote` 只在改正文时才更新 `editedAt`，这里不要照抄。）

2. **删除 = 写墓碑，不是从数组里移除。**
   ```ts
   { ...entry, text: '', answerNote: '', forWhom: '', verseText: '',
     deletedAt: now, editedAt: now }
   ```
   UI 一律 `filter(p => !p.deletedAt)`。墓碑不清理（每条约 150 字节）。
   理由：并集合并没有墓碑的话，删掉的条目会从另一边的副本里被加回来。`notes:v1` 现在就有这个问题（见 §5.4），
   祷告不能有：她删掉一条关于某个人的祷告，它又冒出来，是很严重的事。清空正文也顺带保护了隐私。

3. **id 要防碰撞：** `` `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}` ``。
   现在笔记用的 `String(Date.now())`，在两台设备同一毫秒写入的概率很低，但 id 一撞，其中一条就会被合并吃掉。

4. **写盘用 `setItemCritical('prayers:v1', …)`**（`services/storageBudget.ts`），不要用 `AsyncStorage.setItem(...).catch(() => {})`。
   Android 的 AsyncStorage 有 50 MB 上限，写满时静默失败，下次冷启动她写的祷告就没了。`setItemCritical` 会先腾出缓存空间再重试，
   上报的错误里只有 key 名，不带内容。

5. **用函数式 `setState(prev => …)`。** `NotesContext` 的 `persist` 闭包读的是渲染时的 `notes`，
   连续两次快速修改（例如标记应允后立刻编辑）会丢掉前一次。新 Context 不要照抄。

### 2.4 Context API

```ts
interface PrayersState {
  prayers: PrayerEntry[];                        // 已过滤墓碑
  addPrayer(input: { text: string; forWhom?: string; verse?: { ref: string; text: string }; source: PrayerSource; type?: 'request' | 'thanks' }): PrayerEntry | null;
  // type === 'thanks' 时直接写成 status: 'answered'、resolvedAt: 今天、answerKind 留空
  editPrayer(id: string, patch: { text?: string; forWhom?: string }): void;
  resolvePrayer(id: string, r: { status: 'answered' | 'entrusted'; date: string; answerKind?: AnswerKind; note?: string }): void;
  reopenPrayer(id: string): void;                // → praying，清空 resolvedAt / answerKind / answerNote
  checkIn(id: string): void;                     // 回访点「继续祷告」：push 到 checkIns
  removePrayer(id: string): void;                // 写墓碑
}
```

Provider 挂在 App.tsx 里 `NotesProvider` 旁边，**必须在 `setAppRemountHandler` 会重挂的那棵树里面**。
云恢复后靠重挂整棵 provider 树来重新读盘，挂在树外就会拿着恢复前的旧数据，再写回去把恢复的内容覆盖掉。

---

## 3. 改动清单

| 文件 | 新/改 | 做什么 |
| --- | --- | --- |
| `src/state/PrayersContext.tsx` | 新 | §2 全部 |
| `src/services/progressMerge.ts` | 改 | `MERGERS` 里加一行 `'prayers:v1': unionByIdNewestEdit(),`，放在 `'notes:v1'` 下面 |
| `src/services/cloudBackup.ts` | 改（建议同版） | 上传时保留云端未知 key，见 §5.2 |
| App.tsx | 改 | 挂 `PrayersProvider`（见 §2.4 的位置要求） |
| `src/navigation/types.ts` / `RootNavigator.tsx` | 改 | 新路由 `PrayerJournal: { segment?: 'praying' \| 'answered' \| 'entrusted' } \| undefined`，动画同 `Reflections` |
| `src/screens/PrayerJournalScreen.tsx` | 新 | 「我的祷告」页，§4.2 |
| `src/components/prayer/PrayerComposeSheet.tsx` | 新 | 写祷告，§4.1。三个入口共用 |
| `src/components/prayer/PrayerDetailSheet.tsx` | 新 | 详情 + 操作，§4.3。布局参照 `NoteDetailSheet` |
| `src/components/prayer/PrayerResolveSheet.tsx` | 新 | 「神回应了」/「交托」两种模式，§4.3 |
| `src/components/profile/FaithfulnessCard.tsx` | 新 | Profile「神的信实」卡，§4.4 |
| `src/screens/ProfileScreen.tsx` | 改 | 在「我的笔记」一节下面插入 `FaithfulnessCard` |
| `src/screens/PrayerFlow.tsx` | 改 | Closing Prayer 页 Amen 上方加入口，§4.5 |
| `src/components/MoodCheckInSheet.tsx` | 改 | 负面心情的经文卡加入口，§4.5 |
| `src/services/adFrequency.ts` | 改 | `EXCLUDED` 加 `'PrayerJournal'` |
| `src/i18n/sourceCatalog.ts` / `strings.ts` | 改 | §9 |
| `docs/analytics-events.md` | 改 | §7 |
| `src/services/__tests__/progressMerge.prayers.test.ts` | 新 | §10.1 |

**不改：** `NotesContext.tsx`、`AchievementsContext.tsx`、`achievementsEvaluator.ts`、`weeklyRecap.ts`、`journeyLog.ts`、`WidgetSync.tsx`、任何 notifee 提醒。

---

## 4. 页面与交互

### 4.1 写祷告（`PrayerComposeSheet`）

底部 sheet，样式同 `VerseNoteSheet`。

- **正文**：多行，必填，≤2000 字。占位文案「想求神什么？不用写得很完整，他知道你的意思。」
- **为谁祷告**：单行，可不填，≤40 字。
- **我抓住的应许**：从心情经文或经文页进来时预填经文卡片（ref + 正文），右上角 × 可以去掉；从日志页进来时不显示。
- **保存按钮**：「记下这个祷告」。正文为空时禁用（不要像 `addNote` 那样静默丢弃）。
- 保存后关闭 sheet，弹 toast「记下了。神听见了。」，复用 `SavedToast`。
- **感恩模式**（`type: 'thanks'`，只从正面心情进来）：标题「为这件事感谢神」，占位「今天有什么想感谢神的？写一句就好。」，
  **不显示「为谁祷告」**，按钮「献上感谢」，toast「记下了。各样美善的恩赐都是从上头来的。」（呼应雅 1:17）。
  保存后状态直接是 `answered`，`resolvedAt` 为今天。
- sheet 组件内部调用 `useSheetSurface(visible)`（`state/promptSurface.ts`），让根部的 nudge 不会盖在它上面。
- 键盘抬升沿用 `PrayerFlow` 反思 sheet 的做法。

### 4.2 我的祷告（`PrayerJournalScreen`）

- 标题「我的祷告」，顶部三个分段：**在祷告 · 神回应了 · 交托了**。默认「在祷告」，路由参数可以指定。
- 右上角或底部浮动按钮：「＋ 带一件事到神面前」→ 撰写 sheet（`source: 'journal'`）。
- **分段标题旁不显示数量。**
- 卡片样式复用 `ReflectionsScreen` 的 `card` / `versePreview` / `body`：
  - 在祷告：`{date} 开始` · `为 {forWhom}`（有才显示）· 正文 · 抓住的应许
  - 神回应了：`{resolvedAt} 神回应了` · 回应方式小标签 · **`answerNote` 放在最显眼的位置，用 Merriweather 衬线**（与祷告流程深页一致）· 下面小字是原祷告正文
  - 神回应了里的**感恩条目**（`type === 'thanks'`）：标签换成 `感恩 · {date}`，不显示回应方式，正文用 Merriweather 衬线放在最显眼的位置
  - 交托了：`{resolvedAt} 交托` · 正文 · `answerNote`（有才显示）
- 排序：在祷告按 `savedAt` 倒序；另外两个分段按 `resolvedAt` 倒序，同一天再按 `editedAt` 倒序。
- 空状态（三种各不相同，文案见 §9）：图标 + 一句话 + **该分段对应的经文全文**（§9.4）。
- 页面底部固定一行小字（只写一次）：「你的祷告是私密的：只保存在这台手机和你的账户备份里，不会公开。」
- 「在祷告」分段顶部可以出现**一张**回访卡（§4.6）。
- 点卡片 → `PrayerDetailSheet`。
- 这个页面不放搜索（一期），不放广告位。

### 4.3 详情与状态变更

`PrayerDetailSheet` 显示全文，底部按钮随状态变化：

| 当前状态 | 按钮 |
| --- | --- |
| 在祷告 | **神回应了**（主按钮）· **交在神手里** · 编辑 · 删除 |
| 神回应了 | 编辑回应 · 重新为它祷告 · 删除 |
| 交托了 | 重新为它祷告 · 编辑 · 删除 |
| 感恩（`type: 'thanks'`） | 编辑 · 删除（**没有**「重新为它祷告」，感恩不是一件待回应的事） |

**`PrayerResolveSheet` —「神回应了」模式**

- 标题「神怎么回应的？」
- 三个单选胶囊：**如我所求 / 以另一种方式 / 他改变了我的心**。默认不选；不选也可以保存（`answerKind` 留空）。
- 多行输入：「写一句就好，将来你会想回来读它。」可不填，≤500 字。
- 日期：「哪一天」，默认今天，可以往前选，**不能晚于今天，也不能早于 `savedAt`**。
  项目里目前**没有日期选择组件**（`TimePickerSheet` 是纯 JS 的时间滚轮，没有引入 `@react-native-community/datetimepicker`）。
  一期请照 `TimePickerSheet` 的写法做一个纯 JS 的年/月/日滚轮，**不要为此引入原生依赖**，否则一期就需要发新包。
  大多数人会直接用默认的「今天」，所以做成「今天 ▾」点开再选即可。
- 按钮「记下来」→ toast「记下了。到如今，神都帮助你。」
- 保存后关闭 sheet，切到「神回应了」分段并滚到这一条。

**`PrayerResolveSheet` —「交托」模式**

- 标题「把它交在神手里」
- 说明文字（必须显示，这是整个状态的意义所在）：「交托不是放弃，是不再一个人扛着。你随时可以再把它带到神面前。」
- 多行输入（可不填）：「关于这件事，想对神说什么吗？」
- 日期同上。按钮「交托」→ toast「现在它在神手里了。」

**重新为它祷告**：`reopenPrayer`，无需确认，toast「它回到了你的祷告里。」

**删除**：二次确认「删除这个祷告？删除后无法恢复。」→ `removePrayer`（写墓碑）。

### 4.4 Profile「神的信实」卡（`FaithfulnessCard`）

插在 Profile「我的笔记」一节（5 个 `NotesTile`）的下面，自成一节。

- 节标题「神的信实」，副标题是经文出处「撒母耳记上 7:12」（书名走现有的本地化书名）。
- **有已回应的祷告时**：显示**最近一条**（按 `resolvedAt`，感恩条目也算在内）的 `answerNote`（没有就显示原祷告正文，截 3 行）+ 日期。点卡片进 `PrayerJournal`，segment 为 `answered`。
- **没有时**：「神回应你祷告的时候，把它记下来。将来你会想回来看看。」+ 按钮「我的祷告」进日志页。
- **不显示任何数字**（§1.2）。
- 只有「在祷告」的条目时，卡片仍然显示空状态文案，不要写「你有 N 条正在等候」。

### 4.5 入口

**① 祷告流程（`PrayerFlow.tsx`，Closing Prayer 页）**

在 `amenBtn` **上方**加一个文字链「✎ 加上我自己的祷告」，颜色跟随早晚（`ROSE` / `LAV`）。
点击打开 `PrayerComposeSheet`，`source: 'prayer_flow'`，**不预填经文**（这一页的经文属于每日灵修，不是她自己选的应许）。
保存后停在这一页，由她自己点 Amen。
**Amen 之后的 `prayer_end` 插屏照常弹**（业主已定），写没写祷告都不影响，`maybeShowInterstitial('prayer_end')` 那段不要动。

注意事项：
- 文字链与 Amen 之间至少留 24 dp，避免误触。`handleAmen` 已有 `AUTO_FLIP_TAP_GUARD_MS` 防误触，不要绕过。
- sheet 打开期间如果旁白播完：Closing Prayer 是最后一步，`handleNarrationFinish` 只会 `setListenOn(false)`，不会翻页，所以不需要接 `pendingAdvanceRef` 那套暂停逻辑。
  但如果将来 Closing Prayer 后面又加了步骤，要把这个 sheet 也纳入 `showNoteSheetRef` 的判断。

**② 心情经文（`MoodCheckInSheet.tsx`）**

九种心情都有入口，位置相同：经文卡的 `deeperBtn`（「读更多关于…」）下面加一个文字链，**预填这张心情经文卡作为「我抓住的应许」**。

| 心情 | 文字链 | 打开 |
| --- | --- | --- |
| `angry / weak / anxious / fearful / sad` | 「把它写成一句祷告」 | `PrayerComposeSheet`，`source: 'mood'`，`type: 'request'` |
| `faithful / calm / happy / blessed` | 「为这件事感谢神」 | `PrayerComposeSheet` 感恩模式，`source: 'mood'`，`type: 'thanks'`（§4.1） |

感恩条目保存后直接进「神回应了」分段，也会出现在 Profile「神的信实」卡上。
牧养上的理由：正面心情时记下的感恩，本身就是一块「以便以谢」的石头；等她难过的时候回来翻，看到的是神做过的事。
**感恩不参与回访**（状态本来就是 answered，`checkInDue` 自然返回 false）。

**③ 日志页自身**：§4.2 的「＋」按钮。

### 4.6 回访（一期只在 app 内，只在日志页）

一条祷告在「在祷告」状态待久了，温和地问一次她还在不在为它祷告。**不问「神应允了吗」。**

```ts
const DAY = 86_400_000;
function checkInDue(p: PrayerEntry, now = Date.now()): boolean {
  if (p.status !== 'praying' || p.deletedAt) return false;
  const n = p.checkIns?.length ?? 0;
  const anchor = Date.parse(n ? p.checkIns![n - 1] : p.savedAt);
  const wait = n === 0 ? 30 : n === 1 ? 60 : 180;   // 30 天、再 60 天（≈第 90 天）、之后每半年
  return now - anchor >= wait * DAY;
}
```

- 日志页「在祷告」分段顶部**最多显示一张**回访卡：取到期条目里 `savedAt` 最早的那一条。
- 卡片：祷告正文（截 2 行）+ 「这件事，你还在为它祷告吗？」+ 模糊时长（§9 `checkIn.since.*`，**不写具体天数**：
  满 30 天「一个多月」、满 90 天「三个多月」、满 180 天「半年多」、满 365 天「一年多」）+ 三个按钮：
  - **继续祷告** → `checkIn(id)`，卡片淡出
  - **神回应了** → `PrayerResolveSheet`（回应模式）
  - **交给神** → `PrayerResolveSheet`（交托模式）
- 卡片右上角有 ×：关闭只影响本次打开，不记录。
- **一期不接 nudge 协调器、不发推送。** 二期接法见 §11。

---

## 5. 云备份：三件事必须知道

### 5.1 现在的模型：「每个安装、每个账号只合并一次」，之后是整包覆盖

读 `cloudBackup.ts` 可以确认：

- `restoreAndMerge` **只在「这台设备第一次以这个 uid 登录」时跑一次**（`RESTORED_UID_KEY`）。
- 之后每次进后台，`backupNow` 都把**本地整包** `setDoc` 到 `users/{uid}.payload`，**不读云端、不合并**。

也就是说，两台设备同时在用时并不是「同步」，而是**谁最后上传谁赢**。这是所有 key 共有的现状，不是这个功能引入的。
它对祷告的影响：

- 文案里**不能写「多设备同步」**，只能写「备份在你的账户里」（§9 的隐私说明已按这个口径写）。
- 合并函数只在新手机或重装后第一次登录时起作用。§2.3 的 `editedAt` 与墓碑规则就是为这个时刻准备的。

### 5.2 旧版本会把 `prayers:v1` 从云端抹掉（建议同版修）

旧版本的 `BACKUP_KEYS` 里没有 `prayers:v1`。用户如果有第二台设备还是旧版本，它一上传，就会用一份**不含 `prayers:v1` 的整包**覆盖云端，
云端的祷告就没了（新版设备本地还在，下次它上传时会补回去；但如果在这之前她换了手机，就真的丢了）。

**已经发出去的旧版本改不了。** 但可以让从这一版开始，以后新增的 key 都不再有这个问题。建议同版改 `backupNow`：

```ts
// backupNow 里，setDoc 之前
let remotePayload: Snapshot = {};
try {
  const d: any = await withTimeout(fsMod.getDoc(userDoc(currentUid)), 20000);
  const exists = typeof d.exists === 'function' ? d.exists() : !!d.exists;
  if (exists) remotePayload = JSON.parse(d.data()?.payload ?? '{}');
} catch { /* 读失败：按原逻辑整包上传，不要因此放弃这次备份 */ }
const known = new Set(BACKUP_KEYS);
const carried: Snapshot = {};
for (const [k, v] of Object.entries(remotePayload)) if (!known.has(k)) carried[k] = v;
const payload = JSON.stringify({ ...carried, ...snap });   // 本地已知 key 仍以本地为准
```

代价是每次上传多一次 Firestore 读（上传本身有 60 秒节流）。**只保留「本版不认识的 key」**，本版认识的 key 行为完全不变，所以不会引发 §5.4 的复活问题。

### 5.3 Firestore 单文档 1 MiB 上限

整个备份是一个文档里的一个字符串字段。祷告按每条约 0.5 KB 估算，一千条是 0.5 MB，再加上笔记、心情、quiz 等其他 key，
几年后可能碰到上限，而碰到时 `setDoc` 会**静默失败**（`backupNow` 吞掉了异常）。祷告不能设条数上限（不能删她的见证），所以建议：

- 在 `backupNow` 里记一次 payload 字节数，超过 700 KB 时 `recordError` 一次（每次会话一次）。
- 真碰到时的方案（拆成多个文档，或把 `prayers:v1` 放进子集合）留到那时再做，现在只需要报警。

### 5.4 旁注：`notes:v1` 现有的删除复活问题

`notes:v1` 用并集合并但没有墓碑。在新设备首次登录那一刻，本地删掉的笔记如果还在云端，就会被加回来（反过来也一样）。
影响面小（只在首次合并那一刻），不在本次范围内，记在这里备查。**祷告已经用 §2.3 的墓碑避开了。**
注意：**不要**为了解决 §5.1 就对所有 key 改成「上传前读—合并—写」：没有墓碑的 key（notes、bookmarks、savedVerses）会在每次上传时复活已删除的条目。

---

## 6. 隐私

祷告是整个 app 里最私密的数据：不孕、婚姻、债务、原生家庭、为别人的病代祷，都可能写在里面。

- **埋点、Crashlytics、`recordError` 一律不带正文**，包括 `text`、`answerNote`、`forWhom`、`verseText`。§7 的参数表是全部允许上报的内容。
- **不要在 `console.log` 里打印条目**（release 包里的日志也能被抓到）。
- 云端：备份文档 `users/{uid}` 由邮件系统的 Worker 读取（`progressMerge.ts` 里 `email:profile:v1` 的注释提到过）。
  请确认 Worker **只解析它需要的 key，且不记录 payload**。
- Google Play Data Safety / App Store 隐私标签：笔记已经在备份，「用户生成内容」应该已经申报过，请核对一遍，确认它覆盖了这类内容。
- 账号删除走的是现有的 `deleteCloudBackup()`，已经覆盖，不用改。
- 广告：`PrayerJournal` 加进 `adFrequency.ts` 的 `EXCLUDED`，进出日志页都不计数、不打断。

---

## 7. 埋点（写进 `docs/analytics-events.md`，新开一节「3d. 祷告日志」）

| 事件 | 参数 | 何时 |
| --- | --- | --- |
| `prayer_add` | `source`（journal / prayer_flow / mood）、`type`（request / thanks）、`mood`（仅 source=mood 时，9 种心情 id）、`has_verse`（0/1）、`has_for_whom`（0/1） | 保存一条新祷告或感恩 |
| `prayer_resolve` | `status`（answered / entrusted）、`answer_kind`（as_asked / differently / changed_me / none）、`has_note`（0/1）、`days_open`（整数，resolvedAt − savedAt） | 标记回应或交托 |
| `prayer_reopen` | `from`（answered / entrusted） | 重新为它祷告 |
| `prayer_delete` | `status` | 删除 |
| `prayer_checkin` | `choice`（continue / answered / entrusted / dismiss）、`round`（checkIns 长度，0 起） | 回访卡上的操作 |
| `prayer_journal_open` | `from`（profile / flow / mood / deeplink） | 进入日志页 |

**不上报任何文本字段。** `days_open` 只用来看「祷告通常持续多久」，不做任何面向用户的展示。

---

## 8. 不要做的事

- 不要在任何地方写「未应允 / 还没应允 / 等待应允」，英文不要写 Unanswered / Pending / Open。
- 不要显示「在祷告」的数量，不要显示「应允率」。
- 不要为这个功能加徽章、连续打卡、周回顾统计、分享卡片。
- 不要把祷告内容放进推送、小组件、Spotlight / 系统搜索索引。
- 不要把「交托了」放进「归档」「已完成」这类名称下面，也不要用灰色或划线样式。
- 不要在回访里写「神应允你了吗？」。
- 不要把祷告塞进 `notes:v1`（§2.1）。
- 不做应用锁（Face ID / 指纹解锁），业主已定。

---

## 9. 文案

### 9.1 走现有翻译流程

按 `strings.ts` 文件头的流程：把下面的英文条目（含 `context`）加进 `sourceCatalog.ts`，跑翻译 agent 出其余 6 种语言。
`context` 字段里已经写明了容易翻错的地方。**zh-Hans 请直接用 §9.2 的定稿，不要机翻回来。**
其余语言翻完后发内容侧过目一遍：「交托」「神的信实」这几个词在各语言里有惯用的灵修说法，需要对一下。

```ts
// ─── Prayer journal ─────────────────────────────────────────────────────
'prayerJournal.title':              { en: 'My Prayers', context: 'Screen title — the private list of prayer requests she has written.' },
'prayerJournal.seg.praying':        { en: 'Still praying', context: 'Segment tab: prayers she is still bringing to God. NEVER translate as "unanswered" or "pending".' },
'prayerJournal.seg.answered':       { en: 'God answered', context: 'Segment tab: prayers God has answered (in any way, not only as asked).' },
'prayerJournal.seg.entrusted':      { en: 'In His hands', context: 'Segment tab (owner-approved wording): prayers she has placed in God\'s hands and stopped carrying herself. Translate the IMAGE "in His hands", not a status word. Must NOT read as "given up", "archived" or "closed".' },
'prayerJournal.add':                { en: 'Bring something to God', context: 'Button that opens the sheet to write a new prayer request.' },
'prayerJournal.empty.praying':      { en: 'Whatever is on your heart, big or small, you can bring it to Him here.', context: 'Empty state, Still praying tab.' },
'prayerJournal.empty.answered':     { en: "When God answers, write it down here. One day you'll want to come back and see what He has done.", context: 'Empty state, God answered tab.' },
'prayerJournal.empty.entrusted':    { en: "Some things we don't have to carry to the end ourselves. What you leave in God's hands will be kept here.", context: 'Empty state, In His hands tab.' },
'prayerJournal.privacy':            { en: 'Your prayers are private. They are kept on this phone and in your account backup, and are never made public.', context: 'Small footer line on the prayer list. Must not promise "nobody can ever see them" — only that they are not public.' },
'prayerJournal.forWhom':            { en: 'For {name}', context: 'Card label: who the prayer is for. {name} is what she typed.' },
'prayerJournal.startedOn':          { en: 'Since {date}', context: 'Card label: the date she started praying about this.' },
'prayerJournal.answeredOn':         { en: 'God answered · {date}', context: 'Card label on an answered prayer.' },
'prayerJournal.entrustedOn':        { en: 'In His hands · {date}', context: 'Card label on a prayer placed in God\'s hands. Same wording as the segment tab.' },
'prayerJournal.thanksOn':           { en: 'Thanks · {date}', context: 'Card label on a thanksgiving entry (written from a positive mood).' },

'prayerCompose.title':              { en: 'Bring it to God', context: 'Sheet title for writing a prayer request.' },
'prayerCompose.placeholder':        { en: "What do you want to ask God for? It doesn't have to be polished. He knows what you mean.", context: 'Placeholder in the prayer text box. Warm, not formal.' },
'prayerCompose.forWhom':            { en: 'Who are you praying for? (optional)', context: 'Placeholder, optional one-line field.' },
'prayerCompose.verse':              { en: "The promise I'm holding on to", context: 'Label above a verse attached to the prayer.' },
'prayerCompose.save':               { en: 'Save this prayer', context: 'Primary button.' },
'prayerCompose.toast':              { en: 'Saved. He has heard you.', context: 'Toast after saving a new prayer.' },

'prayerDetail.answered':            { en: 'God answered', context: 'Button: mark this prayer as answered by God.' },
'prayerDetail.entrust':             { en: "Leave it in His hands", context: 'Button: entrust this prayer to God and stop carrying it. Not "give up".' },
'prayerDetail.reopen':              { en: "I'm praying about this again", context: 'Button: move an answered/entrusted prayer back to Still praying.' },
'prayerDetail.reopen.toast':        { en: "It's back in your prayers.", context: 'Toast after reopening.' },
'prayerDetail.edit':                { en: 'Edit', context: 'Button.' },
'prayerDetail.editAnswer':          { en: 'Edit what God did', context: 'Button on an answered prayer: edit the answer note / date.' },
'prayerDetail.delete':              { en: 'Delete', context: 'Button.' },
'prayerDetail.delete.title':        { en: 'Delete this prayer?', context: 'Confirm dialog title.' },
'prayerDetail.delete.body':         { en: "It can't be recovered once deleted.", context: 'Confirm dialog body.' },

'prayerResolve.answered.title':     { en: 'How did God answer?', context: 'Sheet title when marking a prayer answered.' },
'prayerResolve.kind.asAsked':       { en: 'As I asked', context: 'Choice chip: God gave what she asked for.' },
'prayerResolve.kind.differently':   { en: 'In a different way', context: 'Choice chip: God answered, but not the way she asked (cf. 2 Cor 12:9).' },
'prayerResolve.kind.changedMe':     { en: 'He changed my heart', context: 'Choice chip: the answer was a change in her, not in the situation.' },
'prayerResolve.answered.note':      { en: "Just a line is enough. Someday you'll want to read it again.", context: 'Placeholder: what God did.' },
'prayerResolve.date':               { en: 'When', context: 'Date field label.' },
'prayerResolve.answered.save':      { en: 'Remember this', context: 'Primary button when marking answered.' },
'prayerResolve.answered.toast':     { en: 'Written down. He has helped you this far.', context: 'Toast. Echoes 1 Samuel 7:12 ("Hitherto hath the LORD helped us") without quoting it.' },
'prayerResolve.entrust.title':      { en: "Leave it in God's hands", context: 'Sheet title when entrusting a prayer.' },
'prayerResolve.entrust.body':       { en: "Placing it in His hands isn't giving up. It means you don't carry it alone anymore. You can bring it to Him again anytime.", context: 'Explanatory text in the entrust sheet. Always shown.' },
'prayerResolve.entrust.note':       { en: 'Anything you want to tell Him about it? (optional)', context: 'Placeholder.' },
'prayerResolve.entrust.save':       { en: 'Place it in His hands', context: 'Primary button.' },
'prayerResolve.entrust.toast':      { en: "It's in His hands now.", context: 'Toast.' },

'prayerCheckIn.title':              { en: 'Are you still praying about this?', context: 'Gentle check-in on an old prayer. NOT "Has God answered yet?".' },
'prayerCheckIn.since.month':        { en: "You've brought this to God for over a month. He has heard you every time.", context: 'Fuzzy duration, 30+ days. Do not add an exact number.' },
'prayerCheckIn.since.quarter':      { en: "You've brought this to God for over three months. He has heard you every time.", context: 'Fuzzy duration, 90+ days.' },
'prayerCheckIn.since.halfYear':     { en: "You've brought this to God for over half a year. He has heard you every time.", context: 'Fuzzy duration, 180+ days.' },
'prayerCheckIn.since.year':         { en: "You've brought this to God for over a year. He has heard you every time.", context: 'Fuzzy duration, 365+ days.' },
'prayerCheckIn.continue':           { en: 'Keep praying', context: 'Button.' },
'prayerCheckIn.answered':           { en: 'God answered', context: 'Button.' },
'prayerCheckIn.entrust':            { en: 'Leave it in His hands', context: 'Button. Same wording as prayerDetail.entrust.' },

'profile.faithfulness.title':       { en: "God's Faithfulness", context: 'Profile section title: prayers God has answered.' },
'profile.faithfulness.empty':       { en: "When God answers a prayer, write it down. One day you'll want to come back and see.", context: 'Profile card empty state.' },
'profile.faithfulness.open':        { en: 'My Prayers', context: 'Button to the prayer list.' },

'prayerThanks.title':               { en: 'Thank God for this', context: 'Sheet title when writing a thanksgiving (from a positive mood).' },
'prayerThanks.placeholder':         { en: 'What do you want to thank God for today? Just a line is enough.', context: 'Placeholder in the thanksgiving text box.' },
'prayerThanks.save':                { en: 'Give thanks', context: 'Primary button in the thanksgiving sheet.' },
'prayerThanks.toast':               { en: 'Saved. Every good gift is from above.', context: 'Toast after saving a thanksgiving. Echoes James 1:17 without quoting a specific translation.' },

'prayerFlow.addMyPrayer':           { en: 'Add my own prayer', context: 'Text link above the Amen button in the daily prayer flow.' },
'moodVerse.turnIntoPrayer':         { en: 'Turn this into a prayer', context: 'Text link under the mood verse, for angry/weak/anxious/fearful/sad.' },
'moodVerse.giveThanks':             { en: 'Thank God for this', context: 'Text link under the mood verse, for faithful/calm/happy/blessed. Opens the thanksgiving sheet.' },
```

### 9.2 简体中文定稿

| key | zh-Hans |
| --- | --- |
| prayerJournal.title | 我的祷告 |
| prayerJournal.seg.praying | 在祷告 |
| prayerJournal.seg.answered | 神回应了 |
| prayerJournal.seg.entrusted | 交托了 |
| prayerJournal.add | 带一件事到神面前 |
| prayerJournal.empty.praying | 心里挂着的事，大的小的，都可以在这里带到神面前。 |
| prayerJournal.empty.answered | 神回应你的时候，记在这里。将来你会想回来看看他做过的事。 |
| prayerJournal.empty.entrusted | 有些事不必自己扛到底。你交在神手里的，会留在这里。 |
| prayerJournal.privacy | 你的祷告是私密的：只保存在这台手机和你的账户备份里，不会公开。 |
| prayerJournal.forWhom | 为 {name} |
| prayerJournal.startedOn | {date} 开始 |
| prayerJournal.answeredOn | 神回应了 · {date} |
| prayerJournal.entrustedOn | 交托 · {date} |
| prayerJournal.thanksOn | 感恩 · {date} |
| prayerCompose.title | 带到神面前 |
| prayerCompose.placeholder | 想求神什么？不用写得很完整，他知道你的意思。 |
| prayerCompose.forWhom | 为谁祷告？（可不填） |
| prayerCompose.verse | 我抓住的应许 |
| prayerCompose.save | 记下这个祷告 |
| prayerCompose.toast | 记下了。神听见了。 |
| prayerDetail.answered | 神回应了 |
| prayerDetail.entrust | 交在神手里 |
| prayerDetail.reopen | 重新为它祷告 |
| prayerDetail.reopen.toast | 它回到了你的祷告里。 |
| prayerDetail.edit | 编辑 |
| prayerDetail.editAnswer | 编辑神的回应 |
| prayerDetail.delete | 删除 |
| prayerDetail.delete.title | 删除这个祷告？ |
| prayerDetail.delete.body | 删除后无法恢复。 |
| prayerResolve.answered.title | 神怎么回应的？ |
| prayerResolve.kind.asAsked | 如我所求 |
| prayerResolve.kind.differently | 以另一种方式 |
| prayerResolve.kind.changedMe | 他改变了我的心 |
| prayerResolve.answered.note | 写一句就好，将来你会想回来读它。 |
| prayerResolve.date | 哪一天 |
| prayerResolve.answered.save | 记下来 |
| prayerResolve.answered.toast | 记下了。到如今，神都帮助你。 |
| prayerResolve.entrust.title | 把它交在神手里 |
| prayerResolve.entrust.body | 交托不是放弃，是不再一个人扛着。你随时可以再把它带到神面前。 |
| prayerResolve.entrust.note | 关于这件事，想对神说什么吗？（可不填） |
| prayerResolve.entrust.save | 交托 |
| prayerResolve.entrust.toast | 现在它在神手里了。 |
| prayerCheckIn.title | 这件事，你还在为它祷告吗？ |
| prayerCheckIn.since.month | 你为它祷告一个多月了。每一次，神都听见了。 |
| prayerCheckIn.since.quarter | 你为它祷告三个多月了。每一次，神都听见了。 |
| prayerCheckIn.since.halfYear | 你为它祷告半年多了。每一次，神都听见了。 |
| prayerCheckIn.since.year | 你为它祷告一年多了。每一次，神都听见了。 |
| prayerCheckIn.continue | 继续祷告 |
| prayerCheckIn.answered | 神回应了 |
| prayerCheckIn.entrust | 交给神 |
| profile.faithfulness.title | 神的信实 |
| profile.faithfulness.empty | 神回应你祷告的时候，把它记下来。将来你会想回来看看。 |
| profile.faithfulness.open | 我的祷告 |
| prayerThanks.title | 为这件事感谢神 |
| prayerThanks.placeholder | 今天有什么想感谢神的？写一句就好。 |
| prayerThanks.save | 献上感谢 |
| prayerThanks.toast | 记下了。各样美善的恩赐都是从上头来的。 |
| prayerFlow.addMyPrayer | 加上我自己的祷告 |
| moodVerse.turnIntoPrayer | 把它写成一句祷告 |
| moodVerse.giveThanks | 为这件事感谢神 |

zh-Hant 由 zh-Hans 转换即可（与 Daily Verse 同一套 OpenCC `s2t` + 字形修正）。

### 9.3 禁用词（QA 全局搜索用）

| 语言 | 不许出现 |
| --- | --- |
| zh | 未应允、没有应允、还没应允、等待应允、未完成、失败、成功、信心不够、归档 |
| en | unanswered, pending, open prayers, failed, success, archive, not yet answered |
| es | sin respuesta, pendiente, archivad |
| pt | sem resposta, pendente, arquivad |
| fr | sans réponse, en attente, archiv |
| de | unbeantwortet, ausstehend, archiv |

### 9.4 经文（只给坐标，正文走现有的按版本取经文逻辑，与心情经文、Topics 同一套）

| 用在哪 | 坐标 | 为什么 |
| --- | --- | --- |
| 「在祷告」空状态 | `luke 18:1` | 「人应当常常祷告，不可灰心」 |
| 「神回应了」空状态 + Profile 卡副标题 | `1 samuel 7:12` | 以便以谢：「到如今耶和华都帮助我们」 |
| 「交托了」空状态 | `1 peter 5:7` | 「将一切的忧虑卸给神，因为他顾念你们」 |
| 撰写 sheet 底部（可选） | `philippians 4:6` | 「凡事借着祷告、祈求和感谢，将你们所要的告诉神」 |

四节在七个语种里都没有编号位移（不是诗篇题记，也不是玛拉基书这类分章不同的卷）。

---

## 10. 测试

### 10.1 单元测试（`progressMerge.prayers.test.ts`）

1. 两边各有不同 id → 并集，按 `savedAt` 倒序。
2. 同一 id，云端 `status: 'answered'` 且 `editedAt` 更新 → 合并后是 answered。
3. 同一 id，本地是墓碑且 `editedAt` 更新 → 合并后仍是墓碑（**不复活**）。
4. 同一 id，云端是墓碑、本地是更新的编辑 → 本地胜（接受：她在另一台设备删除之后又在这台编辑过）。
5. 同一 id、`editedAt` 相同 → 保留本地。
6. 一边 JSON 损坏 → 取另一边，不抛错。
7. 一边不是数组 → 当空数组处理。
8. `type: 'thanks'` 的条目：`addPrayer` 后 status 为 answered、resolvedAt 为今天；合并规则与祈求条目完全相同。
9. `checkInDue`：0 次回访满 30 天到期；1 次回访后满 60 天到期；之后满 180 天到期；非 praying 或已删除永不到期。

### 10.2 手测

- [ ] 三个入口都能写、都能保存；空正文时保存按钮不可用。
- [ ] 5 种负面心情显示「把它写成一句祷告」，4 种正面心情显示「为这件事感谢神」；经文正确预填，可以去掉。
- [ ] 感恩：保存后直接出现在「神回应了」分段，标签是「感恩」；详情里没有「重新为它祷告」；Profile 卡能显示它；永远不出现回访卡。
- [ ] Amen 之后 `prayer_end` 插屏照常出现（写过祷告的那一次也一样）。
- [ ] 祷告流程：写完停在 Closing Prayer 页，点 Amen 正常结束；快速连点文字链和 Amen 不误触。
- [ ] 标记「神回应了」：日期不能晚于今天、不能早于开始日期；保存后跳到「神回应了」分段。
- [ ] 交托 → 重新为它祷告 → 再标记回应：状态、日期、回应字段都正确。
- [ ] 删除：列表消失；重启后仍消失；**登出再登录（触发恢复合并）后仍消失**。
- [ ] 标记回应后登出、清数据、重装、登录：回应状态、日期、那一句话都在。
- [ ] 旧版本设备登录同一账号：旧版本的「笔记」列表里**不出现任何祷告**。
- [ ] 升级到这一版后，笔记数量徽章、三连徽章的触发**不受写祷告影响**。
- [ ] Profile 卡：无回应时显示空状态；有回应时显示最近一条；**任何地方都没有数字**。
- [ ] 回访：把设备时间调到 31 天后 → 日志页出现一张回访卡；「继续祷告」后消失；再调 61 天后再出现一次。
- [ ] 进出日志页 3 次以上不触发插屏广告。
- [ ] 七种语言走一遍，按 §9.3 搜禁用词，零命中。
- [ ] 系统字体放大到最大：卡片、sheet、回访卡不截断按钮。
- [ ] 用 GA4 DebugView 检查 §7 的事件：**任何事件里都没有祷告正文**。

---

## 11. 二期（本次不做，列出来避免一期把路堵死）

1. **回访 nudge**：`NudgeId` 加 `'prayerCheckIn'`，优先级低于 `moodCheckIn`，走预算（不 `ignoresBudget`），只在 `'prayer'` 标签页，7 天内最多一次。卡片内容同 §4.6。
2. **「一年前的今天」**：只针对 `status === 'answered'` 且 `resolvedAt` 满一年同月同日的条目，在日志页或首页显示一张回顾卡。**不发推送。**
3. **Profile 时间线**：`journey:v1` 加 `kind: 'testimony'`，只记一行「你记下了一次神的回应」，**不带正文**。
   `mergeJourney` 已经不校验 kind，旧版本会通过 `isEntry()` 自动隐藏，不需要改合并函数。
4. **每日经文页入口**：「为这节经文祷告」，预填经文。
5. **祷告的「上传前合并」**：只对 `prayers:v1`（它有墓碑）在 `backupNow` 里做读—合并—写，并通知 `PrayersProvider` 从盘上重读。
   要处理 `cloudBackup.ts` 注释里提到的「旧写入者」问题，工作量不小，先不做。

---

## 12. 业主已拍板（2026-09-24）

| 事项 | 决定 | 落在文档哪里 |
| --- | --- | --- |
| 写过自己祷告的那一次，Amen 后的 `prayer_end` 插屏 | **照常弹**，不做特殊处理 | §4.5 ① |
| 应用锁（Face ID / 指纹解锁） | **不做**，二期也不做 | §8 |
| 正面心情（faithful / calm / happy / blessed）的入口 | **给**，写下的是感恩，直接进「神回应了」 | §2.2、§4.1、§4.5 ② |
| 「交托了」的英文 | **In His hands**，全部英文文案统一用这个意象 | §9.1 |
