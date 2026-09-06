# -*- coding: utf-8 -*-
"""第三批(60 天 / 120 条)选经清单。

⚠️ 编号（2026-08-30 工程侧定，取代我早先的方案）：
   本批 day = 61–120，id = m_061–m_120 / e_061–e_120，规则 id = m_/e_ + day 三位补零。
   工程侧集成时把第二批(day 1-60) + 本批(day 61-120)拼成 240 条一个文件，
   coverageDays = max(day) = 120，老用户拿到 120 天不重复轮回。已实测 240 天模拟零查空。

来源：dailyverses.net 主题页 30 个（见 tasks 里的 pool.json），共 335 条候选，
   已逐条排除「线上批 ∪ 第二批」的 206 个已用经节（区间展开后比对，Psalm/Psalms 归一）。

选取原则：
  - 只用单节（区间一律取其中最能独立成立的一节，原区间记在 range_origin）
  - 早间 = 盼望/光/力量/勇气/信心/喜乐/智慧/引导/工作/呼召
  - 晚间 = 安息/平安/安慰/赦免/交托/同在/爱/关系/家庭/恩典/怜悯/谦卑/医治
  - 书卷均衡；避开需长上下文才不被误读、或单节读起来像定罪的经文
"""

# (book, chapter, verse, slug, segment, 来源主题, 原始区间[如有])
VERSES = [
    # ══════════ 早间 60 条 ══════════
    # ── 盼望 6 ──
    ("Hebrews",       10, "23", "hebrews",        "morning", "hope",        None),
    ("Psalms",        31, "24", "psalms",         "morning", "hope",        None),
    ("Lamentations",   3, "24", "lamentations",   "morning", "hope",        None),
    ("Romans",         8, "25", "romans",         "morning", "hope",        None),
    ("Proverbs",      13, "12", "proverbs",       "morning", "hope",        None),
    ("Romans",         5, "5",  "romans",         "morning", "hope",        None),
    # ── 力量 6 ──
    ("Psalms",        28, "7",  "psalms",         "morning", "strength",    None),
    ("2 Corinthians", 12, "10", "ii-corinthians", "morning", "strength",    None),
    ("Isaiah",        40, "28", "isaiah",         "morning", "strength",    None),
    ("Habakkuk",       3, "19", "habakkuk",       "morning", "strength",    None),
    ("Psalms",        18, "2",  "psalms",         "morning", "strength",    "18:1-2"),
    ("Zechariah",      4, "6",  "zechariah",      "morning", "strength",    None),
    # ── 勇气 4 ──
    ("Psalms",        27, "14", "psalms",         "morning", "courage",     None),
    ("Mark",           6, "50", "mark",           "morning", "courage",     "6:49-50"),
    ("Hebrews",       13, "6",  "hebrews",        "morning", "courage",     None),
    ("Romans",         8, "31", "romans",         "morning", "courage",     None),
    # ── 信心 5 ──
    ("Hebrews",       11, "6",  "hebrews",        "morning", "faith",       None),
    ("1 John",         5, "4",  "i-john",         "morning", "faith",       None),
    ("James",          1, "3",  "james",          "morning", "faith",       None),
    ("Hebrews",       11, "11", "hebrews",        "morning", "faith",       None),   # 撒拉；女性视角
    ("Luke",           1, "45", "luke",           "morning", "faith",       None),   # 以利沙伯对马利亚
    # ── 光 6 ──
    ("Isaiah",        60, "1",  "isaiah",         "morning", "light",       None),
    ("John",           8, "12", "john",           "morning", "light",       None),
    ("Genesis",        1, "3",  "genesis",        "morning", "light",       None),
    ("Psalms",       119, "130","psalms",         "morning", "light",       None),
    ("Ephesians",      5, "8",  "ephesians",      "morning", "light",       None),
    ("Malachi",        4, "2",  "malachi",        "morning", "light",       None),
    # ── 喜乐 6 ──
    ("Psalms",        16, "11", "psalms",         "morning", "joy",         None),
    ("Philippians",    4, "4",  "philippians",    "morning", "joy",         None),
    ("Psalms",       118, "24", "psalms",         "morning", "joy",         None),
    ("John",          15, "11", "john",           "morning", "joy",         None),
    ("Proverbs",      17, "22", "proverbs",       "morning", "joy",         None),
    ("Habakkuk",       3, "18", "habakkuk",       "morning", "joy",         "3:17-18"),
    # ── 智慧 6 ──
    ("James",          1, "5",  "james",          "morning", "wisdom",      None),
    ("James",          3, "17", "james",          "morning", "wisdom",      None),
    ("Proverbs",       4, "7",  "proverbs",       "morning", "wisdom",      None),
    ("Isaiah",        55, "8",  "isaiah",         "morning", "wisdom",      None),
    ("Colossians",     4, "6",  "colossians",     "morning", "wisdom",      "4:5-6"),
    ("James",          3, "13", "james",          "morning", "wisdom",      None),
    # ── 引导 / 信靠 6 ──
    ("Psalms",        32, "8",  "psalms",         "morning", "guidance",    None),
    ("Psalms",        37, "5",  "psalms",         "morning", "guidance",    "37:5-6"),
    ("1 Chronicles",  16, "11", "i-chronicles",   "morning", "guidance",    None),
    ("Proverbs",      16, "20", "proverbs",       "morning", "trust",       None),
    ("Psalms",        25, "5",  "psalms",         "morning", "guidance",    None),
    ("Psalms",       121, "2",  "psalms",         "morning", "guidance",    "121:1-2"),
    # ── 工作 / 呼召 7 ──
    ("Colossians",     3, "17", "colossians",     "morning", "work",        None),
    ("Galatians",      6, "9",  "galatians",      "morning", "perseverance",None),
    ("Hebrews",        6, "10", "hebrews",        "morning", "work",        None),
    ("Ephesians",      2, "10", "ephesians",      "morning", "purpose",     None),
    ("2 Timothy",      1, "9",  "ii-timothy",     "morning", "calling",     None),
    ("Psalms",        90, "17", "psalms",         "morning", "work",        None),
    ("Acts",          20, "24", "acts",           "morning", "purpose",     None),
    # ── 供应 / 看顾 4 ──
    ("Matthew",        6, "26", "matthew",        "morning", "provision",   None),
    ("2 Corinthians",  9, "8",  "ii-corinthians", "morning", "provision",   None),
    ("1 Corinthians", 10, "13", "i-corinthians",  "morning", "faithfulness",None),
    ("Jeremiah",      32, "17", "jeremiah",       "morning", "faith",       None),
    # ── 赞美 / 身份 4 ──
    ("Psalms",       103, "1",  "psalms",         "morning", "praise",      None),
    ("1 Peter",        2, "9",  "i-peter",        "morning", "identity",    None),
    ("Isaiah",        61, "10", "isaiah",         "morning", "identity",    None),
    ("Ephesians",      1, "18", "ephesians",      "morning", "hope",        None),

    # ══════════ 晚间 60 条 ══════════
    # ── 安息 6 ──
    ("Matthew",       11, "29", "matthew",        "evening", "rest",        "11:29-30"),
    ("Hebrews",        4, "9",  "hebrews",        "evening", "rest",        "4:9-10"),
    ("Psalms",        62, "1",  "psalms",         "evening", "rest",        None),
    ("Matthew",        6, "6",  "matthew",        "evening", "prayer",      None),
    ("Jeremiah",      31, "25", "jeremiah",       "evening", "rest",        None),
    ("Psalms",        37, "7",  "psalms",         "evening", "rest",        None),
    # ── 平安 4 ──
    ("Psalms",        29, "11", "psalms",         "evening", "peace",       None),
    ("Philippians",    4, "7",  "philippians",    "evening", "peace",       None),
    ("Ephesians",      4, "3",  "ephesians",      "evening", "peace",       None),
    ("James",          3, "18", "james",          "evening", "peace",       None),
    # ── 身份 / 怎么看自己 2（女性视角，见 CARE_NOTES）──
    ("Proverbs",      31, "30", "proverbs",       "evening", "identity",    None),   # 艳丽是虚假的
    ("Song of Songs",  4, "7",  "song-of-solomon","evening", "identity",    None),   # 你全然美丽
    # ── 安慰 7 ──
    ("Matthew",        5, "4",  "matthew",        "evening", "comfort",     None),
    ("Psalms",        34, "18", "psalms",         "evening", "comfort",     "34:17-18"),
    ("Psalms",        94, "19", "psalms",         "evening", "comfort",     None),
    ("John",          14, "18", "john",           "evening", "comfort",     None),
    ("Isaiah",        51, "12", "isaiah",         "evening", "comfort",     None),
    ("Revelation",     7, "17", "revelation-of-john", "evening", "comfort", "7:16-17"),
    ("2 Corinthians",  1, "5",  "ii-corinthians", "evening", "comfort",     None),
    # ── 赦免 / 怜悯 7 ──
    ("Colossians",     3, "13", "colossians",     "evening", "forgiveness", None),
    ("Psalms",        86, "5",  "psalms",         "evening", "forgiveness", None),
    ("Matthew",        6, "12", "matthew",        "evening", "forgiveness", None),
    ("Ephesians",      1, "7",  "ephesians",      "evening", "forgiveness", None),
    ("Micah",          7, "19", "micah",          "evening", "forgiveness", None),
    ("Psalms",       103, "8",  "psalms",         "evening", "mercy",       None),
    ("Matthew",       18, "22", "matthew",        "evening", "forgiveness", "18:21-22"),
    # ── 爱 6 ──
    ("Isaiah",        49, "15", "isaiah",         "evening", "love",        "49:15-16"),  # 母亲意象
    ("1 John",         4, "18", "i-john",         "evening", "love",        None),
    ("Isaiah",        43, "4",  "isaiah",         "evening", "love",        None),
    ("1 Peter",        4, "8",  "i-peter",        "evening", "love",        None),
    ("Zephaniah",      3, "17", "zephaniah",      "evening", "love",        None),
    ("1 John",         4, "7",  "i-john",         "evening", "love",        None),
    # ── 同在 5 ──
    ("Psalms",       145, "18", "psalms",         "evening", "presence",    None),
    ("Hebrews",       13, "5",  "hebrews",        "evening", "presence",    None),
    ("Nahum",          1, "7",  "nahum",          "evening", "presence",    None),
    ("Isaiah",        46, "4",  "isaiah",         "evening", "presence",    None),   # 直到你年老
    ("Psalms",        27, "4",  "psalms",         "evening", "presence",    None),
    # ── 恩典 4 ──
    ("2 Corinthians", 12, "9",  "ii-corinthians", "evening", "grace",       None),
    ("Ephesians",      2, "4",  "ephesians",      "evening", "grace",       "2:4-5"),
    ("Isaiah",        30, "18", "isaiah",         "evening", "grace",       None),
    ("Titus",          3, "5",  "titus",          "evening", "grace",       None),
    # ── 关系 / 家庭 8 ──
    ("Proverbs",      17, "6",  "proverbs",       "evening", "family",      None),
    ("Proverbs",       27, "10", "proverbs",       "evening", "friendship",  None),   # 原传4:9,让位给第二批e_060的传4:10
    ("Proverbs",      27, "17", "proverbs",       "evening", "friendship",  None),
    ("Proverbs",      18, "24", "proverbs",       "evening", "friendship",  None),
    ("Romans",        12, "15", "romans",         "evening", "relationships",None),
    ("Psalms",        68, "6",  "psalms",         "evening", "family",      None),
    ("Hebrews",       10, "24", "hebrews",        "evening", "relationships","10:24-25"),
    ("Deuteronomy",    6, "7",  "deuteronomy",    "evening", "family",      "6:6-7"),   # 6:6 已用于第二批
    # ── 谦卑 4 ──
    ("Philippians",    2, "3",  "philippians",    "evening", "humility",    None),
    ("1 Peter",        5, "6",  "i-peter",        "evening", "humility",    None),
    ("Micah",          6, "8",  "micah",          "evening", "humility",    None),
    ("Colossians",     3, "12", "colossians",     "evening", "humility",    None),
    # ── 交托 / 忧虑 5 ──
    ("Psalms",        55, "22", "psalms",         "evening", "letting go",  None),
    ("Matthew",        6, "34", "matthew",        "evening", "letting go",  None),
    ("Proverbs",      12, "25", "proverbs",       "evening", "worry",       None),
    ("Luke",          12, "7",  "luke",           "evening", "worth",       "12:6-7"),
    ("Job",            1, "21", "job",            "evening", "grief",       "1:20-21"),  # ⚠ 见下方备注
    # ── 医治 / 夜里的盼望 2 ──
    ("Psalms",        30, "5",  "psalms",         "evening", "healing",     None),
    ("Psalms",       107, "20", "psalms",         "evening", "healing",     None),
]

# 写作时要特别当心的条目
CARE_NOTES = {
    "Job 1:21": "约伯失去一切之后所说。这条不能写成「失去也要感恩」的说教——那会伤到正在失去的人。"
                "落点放在「他在废墟里仍然开得了口」，不评价读者的反应。§3「不制造罪疚」在这条上最容易踩。",
    "Matthew 18:22": "「七十个七次」离开 18:21 彼得的提问就不完整，context_note 第一句必须补上问题。"
                     "另外不要写成「你必须无限次原谅」——那是给受伤的人加担子。",
    "Deuteronomy 6:7": "第二批已用 6:6，本条只取 6:7。经文本身是「殷勤教训你的儿女」，"
                       "但读者未必有孩子——写作时把「传下去」放宽到任何她在带的人。",
    "Hebrews 11:11": "撒拉。女性视角难得，但不要写成「不孕最终会得着」——那对正在经历的人是残忍的。"
                     "落点在「她把应许的可信度押在应许者身上」。",
    "Song of Songs 4:7": "「你全然美丽，毫无瑕疵」。原文是情诗，灵修上转用为神怎么看她——"
                         "这个转用要写清楚，不能含糊成暧昧。对身材焦虑这一域极有力，但不要变成外貌肯定，"
                         "落点在「被看的方式」而不是「你其实很好看」。",
    "Proverbs 31:30": "不要写成才德妇人的达标清单——箴 31 在女性读者里最常被用来自我审判。"
                      "这一节恰好是反过来的：它在拆掉「靠美貌与讨喜换取价值」这件事。写成松一口气，不是又一项要求。",
    "Luke 1:45": "以利沙伯对马利亚说的。落点在「她信了」被一个女人看见并说出来——女性之间的确认。"
                 "不要写成「信了就会成就」的因果交换。",
    "Isaiah 49:15": "母亲意象，对这个 app 极贴。但要留一句给没有做母亲、或与母亲关系破裂的读者。",
}

if __name__ == "__main__":
    from collections import Counter
    m = [v for v in VERSES if v[4] == "morning"]
    e = [v for v in VERSES if v[4] == "evening"]
    refs = [f"{v[0]} {v[1]}:{v[2]}" for v in VERSES]
    print(f"总计 {len(VERSES)} 条   morning {len(m)} / evening {len(e)}")
    print(f"批内重复: {[r for r, c in Counter(refs).items() if c > 1] or '无'}")
    print(f"书卷 {len(set(v[0] for v in VERSES))} 种")
    print(f"区间取单节 {sum(1 for v in VERSES if v[6])} 条")
    print("\n各卷条数(≥4):")
    for b, c in Counter(v[0] for v in VERSES).most_common():
        if c >= 4:
            print(f"  {b:<16} {c}")
