// Pure Scripture Memory engine (v1.8.0 A2) — zero RN imports, 100% unit-testable.
//
// Supports BOTH space-delimited Latin scripts (EN/ES/PT/DE/FR) and CJK scripts
// (zh-Hans / zh-Hant) across all 3 ~1-minute memorization steps:
//   Step 1: Fill-in-the-blank (25-30% keywords hidden + tappable candidate chips)
//   Step 2: First-letter / first-character clues (tap any word to peek)
//   Step 3: Full recall & check-in + streak / mastery milestones

export interface MemoryToken {
  index: number;
  text: string;
  isWord: boolean;
}

export interface ClozeToken extends MemoryToken {
  blankId: number | null;
}

export interface ClozeChoice {
  id: string;
  label: string;
}

export interface ClozeStepData {
  tokens: ClozeToken[];
  /** Ordered list of expected answer strings, indexed by blankId (0..N-1). */
  answers: string[];
  /** Shuffled tappable candidate word chips (correct answers + distractors). */
  choices: ClozeChoice[];
}

export interface FirstLetterToken extends MemoryToken {
  clue: string;
}

export interface RebuildChunk {
  id: string;
  text: string;
  order: number;
}

export interface RebuildStepData {
  /** Expected sequence of phrase chunks in reading order (0..N-1). */
  expected: RebuildChunk[];
  /** Deterministically shuffled chunks for tapping back into order. */
  shuffled: RebuildChunk[];
}

export const MEMORY_PASS_SCORE = 80;

export interface MasteredVerseRecord {
  ref: string;
  text: string;
  masteredAt: string;
  sessions: number;
}

export interface MemoryProgressV1 {
  v: 1;
  completedDates: string[];
  mastered: Record<string, MasteredVerseRecord>;
  totalSessions: number;
}

export const EMPTY_MEMORY_PROGRESS: MemoryProgressV1 = {
  v: 1,
  completedDates: [],
  mastered: {},
  totalSessions: 0,
};

export interface MemoryMilestone {
  id: string;
  icon: 'award' | 'zap' | 'star' | 'book-open' | 'heart';
  titleKey: string;
  achieved: boolean;
}

const CJK_CHAR_RE = /[\u4e00-\u9fff\u3400-\u4dbf]/;
// Only words starting and ending with a letter/digit (so standalone dashes
// `--` or closing single quotes `’` are kept as punctuation, never words).
const LATIN_WORD_RE = /^[\p{L}\p{N}]+(?:[’'-][\p{L}\p{N}]+)*$/u;
const LATIN_TOKEN_SPLIT_RE = /([\p{L}\p{N}]+(?:[’'-][\p{L}\p{N}]+)*|[^\p{L}\p{N}]+)/gu;
const STOP_WORDS = new Set([
  'the', 'and', 'for', 'that', 'with', 'unto', 'into', 'from', 'they', 'them',
  'this', 'have', 'been', 'will', 'your', 'their', 'upon', 'also', 'shall',
  'that', 'which', 'what', 'when', 'were', 'there', 'here', 'thou', 'thee',
  'thy', 'not', 'but', 'all', 'are', 'his', 'her', 'our', 'you', 'who',
  'los', 'las', 'que', 'por', 'para', 'con', 'del', 'una', 'unos', 'como',
  'mais', 'com', 'por', 'para', 'dos', 'das', 'que', 'uma', 'seu', 'sua',
  'der', 'die', 'das', 'und', 'mit', 'den', 'dem', 'des', 'ein', 'eine', 'nicht',
  'les', 'des', 'que', 'qui', 'pour', 'dans', 'avec', 'une', 'sur', 'pas', 'est',
]);

const FALLBACK_DISTRACTORS_BY_LANG: Record<string, readonly string[]> = {
  en: ['grace', 'peace', 'light', 'heart', 'truth', 'mercy', 'faith', 'hope'],
  'zh-Hans': ['恩典', '平安', '盼望', '慈爱', '信实', '力量', '喜乐', '道路'],
  'zh-Hant': ['恩典', '平安', '盼望', '慈愛', '信實', '力量', '喜樂', '道路'],
  es: ['gracia', 'paz', 'luz', 'corazón', 'verdad', 'misericordia', 'fe', 'esperanza'],
  pt: ['graça', 'paz', 'luz', 'coração', 'verdade', 'misericórdia', 'fé', 'esperança'],
  fr: ['grâce', 'paix', 'lumière', 'cœur', 'vérité', 'bonté', 'foi', 'espérance'],
  de: ['Gnade', 'Frieden', 'Licht', 'Herz', 'Wahrheit', 'Güte', 'Glaube', 'Hoffnung'],
};

function fallbackDistractorsFor(text: string, lang?: string): readonly string[] {
  if (lang && FALLBACK_DISTRACTORS_BY_LANG[lang]) {
    return FALLBACK_DISTRACTORS_BY_LANG[lang];
  }
  return isCjkText(text)
    ? FALLBACK_DISTRACTORS_BY_LANG['zh-Hans']
    : FALLBACK_DISTRACTORS_BY_LANG.en;
}

export function isCjkText(text: string): boolean {
  let cjk = 0;
  for (const ch of text) if (CJK_CHAR_RE.test(ch)) cjk++;
  return cjk >= 4;
}

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function deterministicShuffle<T>(items: readonly T[], seedStr: string): T[] {
  const arr = [...items];
  const rand = mulberry32(hashSeed(seedStr));
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Tokenize a verse into word/phrase tokens + untouched punctuation/spaces.
 * For CJK text, splits runs of hanzi into natural 2-char phrases (or 3-char tail)
 * so blanks and first-character clues feel idiomatic in Chinese.
 */
export function tokenizeVerse(text: string): MemoryToken[] {
  const clean = text.trim();
  if (!clean) return [];

  const tokens: MemoryToken[] = [];
  let idx = 0;

  if (isCjkText(clean)) {
    let run = '';
    const flushRun = () => {
      if (!run) return;
      const chars = Array.from(run);
      let i = 0;
      while (i < chars.length) {
        const rem = chars.length - i;
        const step = rem === 3 ? 3 : rem >= 2 ? 2 : 1;
        tokens.push({ index: idx++, text: chars.slice(i, i + step).join(''), isWord: true });
        i += step;
      }
      run = '';
    };
    for (const ch of clean) {
      if (CJK_CHAR_RE.test(ch)) {
        run += ch;
      } else {
        flushRun();
        tokens.push({ index: idx++, text: ch, isWord: false });
      }
    }
    flushRun();
    return tokens;
  }

  // Space-delimited / Latin scripts.
  for (const m of clean.matchAll(LATIN_TOKEN_SPLIT_RE)) {
    const seg = m[0];
    const isWord = LATIN_WORD_RE.test(seg);
    tokens.push({ index: idx++, text: seg, isWord });
  }
  return tokens;
}

/**
 * Step 1: Hide 25-30% of meaningful keywords and produce ordered blanks +
 * shuffled candidate chips (correct answers + 2-3 distractors).
 */
export function buildClozeStep(
  text: string,
  seed: string,
  extraDistractors: readonly string[] = [],
  lang?: string,
): ClozeStepData {
  const tokens = tokenizeVerse(text);
  const cjk = isCjkText(text);
  const wordTokens = tokens.filter(t => t.isWord);

  if (wordTokens.length === 0) {
    return { tokens: [], answers: [], choices: [] };
  }

  // Prefer meaningful keywords (longer words / non-stopwords in Latin; >= 2 chars in CJK).
  const preferred = wordTokens.filter(t => {
    if (cjk) return Array.from(t.text).length >= 2;
    const low = t.text.toLowerCase();
    return low.length >= 4 && !STOP_WORDS.has(low);
  });
  const pool = preferred.length >= 2 ? preferred : wordTokens;

  // Target ~28% of total words, clamped to [2, 6] (or fewer for ultra-short verses).
  const targetBlanks = Math.max(
    Math.min(2, pool.length),
    Math.min(6, Math.round(wordTokens.length * 0.28)),
  );
  const blankCount = Math.min(targetBlanks, pool.length);

  // Pick distinct-label blanks deterministically so duplicate words don't confuse chips.
  const shuffledPool = deterministicShuffle(pool, `${seed}:blanks`);
  const chosenIndices = new Set<number>();
  const chosenLabels = new Set<string>();
  for (const cand of shuffledPool) {
    if (chosenIndices.size >= blankCount) break;
    const norm = cand.text.toLowerCase();
    if (chosenLabels.has(norm)) continue;
    chosenIndices.add(cand.index);
    chosenLabels.add(norm);
  }
  // If dedup left us short, allow another candidate.
  for (const cand of shuffledPool) {
    if (chosenIndices.size >= blankCount) break;
    chosenIndices.add(cand.index);
  }

  const answers: string[] = [];
  const clozeTokens: ClozeToken[] = tokens.map(t => {
    if (chosenIndices.has(t.index)) {
      const blankId = answers.length;
      answers.push(t.text);
      return { ...t, blankId };
    }
    return { ...t, blankId: null };
  });

  // Distractors: 2-3 plausible non-blank words from the verse + fallback pool.
  const distractorCandidates: string[] = [];
  const seen = new Set(answers.map(a => a.toLowerCase()));
  for (const w of deterministicShuffle(wordTokens, `${seed}:dist`)) {
    if (chosenIndices.has(w.index)) continue;
    const low = w.text.toLowerCase();
    if (seen.has(low)) continue;
    if (!cjk && (low.length < 4 || STOP_WORDS.has(low))) continue;
    seen.add(low);
    distractorCandidates.push(w.text);
    if (distractorCandidates.length >= 3) break;
  }
  const fallbackPool = extraDistractors.length > 0
    ? extraDistractors
    : fallbackDistractorsFor(text, lang);
  for (const fb of deterministicShuffle(fallbackPool, `${seed}:fb`)) {
    if (distractorCandidates.length >= 3) break;
    const low = fb.toLowerCase();
    if (seen.has(low)) continue;
    seen.add(low);
    distractorCandidates.push(fb);
  }

  const rawChoices = [
    ...answers.map((label, i) => ({ id: `a:${i}:${label}`, label })),
    ...distractorCandidates.slice(0, 3).map((label, i) => ({ id: `d:${i}:${label}`, label })),
  ];
  const choices = deterministicShuffle(rawChoices, `${seed}:choices`);

  return { tokens: clozeTokens, answers, choices };
}

/**
 * Step 2: Transform every word/phrase into a first-letter / first-char skeleton
 * (`shepherd` → `s______`, `牧者` → `牧＿`) for active retrieval practice.
 */
export function buildFirstLetterStep(text: string): FirstLetterToken[] {
  const tokens = tokenizeVerse(text);
  const cjk = isCjkText(text);
  return tokens.map(t => {
    if (!t.isWord) return { ...t, clue: t.text };
    const chars = Array.from(t.text);
    if (chars.length <= 1) return { ...t, clue: t.text };
    const hiddenCount = Math.min(6, chars.length - 1);
    const pad = (cjk ? '＿' : '_').repeat(hiddenCount);
    return { ...t, clue: `${chars[0]}${pad}` };
  });
}

/**
 * Level 2: Split a verse into 4–6 natural phrase chunks (supporting both Latin
 * space-delimited scripts and CJK punctuation/clauses) and deterministically
 * shuffle them so the reader can rebuild the verse in order.
 */
export function buildRebuildStep(text: string, seed: string): RebuildStepData {
  const clean = text.trim().replace(/\s+/g, ' ');
  if (!clean) return { expected: [], shuffled: [] };

  let rawParts: string[] = [];

  if (isCjkText(clean)) {
    // Split after CJK clause punctuation while keeping punctuation attached.
    const clauses = clean
      .split(/(?<=[，。；：、！？])/u)
      .map(s => s.trim())
      .filter(Boolean);

    // Subdivide long clauses if we have fewer than 4 chunks.
    const expanded: string[] = [];
    for (const clause of clauses) {
      const chars = Array.from(clause);
      if (clauses.length < 4 && chars.length >= 8) {
        const half = Math.ceil(chars.length / 2);
        expanded.push(chars.slice(0, half).join(''), chars.slice(half).join(''));
      } else {
        expanded.push(clause);
      }
    }

    // If still too few (single unpunctuated clause), break into 3-5 char phrases.
    if (expanded.length < 3) {
      const chars = Array.from(clean);
      const target = Math.max(2, Math.min(5, Math.ceil(chars.length / 4)));
      const per = Math.ceil(chars.length / target);
      rawParts = [];
      for (let i = 0; i < chars.length; i += per) {
        rawParts.push(chars.slice(i, i + per).join(''));
      }
    } else if (expanded.length > 6) {
      // Merge shortest adjacent chunks down to 6.
      rawParts = [...expanded];
      while (rawParts.length > 6) {
        let minIdx = 0;
        let minLen = Infinity;
        for (let i = 0; i < rawParts.length - 1; i++) {
          const sum = rawParts[i].length + rawParts[i + 1].length;
          if (sum < minLen) {
            minLen = sum;
            minIdx = i;
          }
        }
        rawParts.splice(minIdx, 2, `${rawParts[minIdx]}${rawParts[minIdx + 1]}`);
      }
    } else {
      rawParts = expanded;
    }
  } else {
    const words = clean.split(' ').filter(Boolean);
    if (words.length <= 3) {
      rawParts = words;
    } else {
      const targetChunks = words.length <= 8 ? 4 : words.length <= 15 ? 5 : 6;
      const baseSize = Math.floor(words.length / targetChunks);
      let remainder = words.length % targetChunks;
      let cursor = 0;
      for (let c = 0; c < targetChunks && cursor < words.length; c++) {
        const size = baseSize + (remainder > 0 ? 1 : 0);
        if (remainder > 0) remainder--;
        rawParts.push(words.slice(cursor, cursor + size).join(' '));
        cursor += size;
      }
    }
  }

  const expected: RebuildChunk[] = rawParts
    .map(s => s.trim())
    .filter(Boolean)
    .map((chunkText, order) => ({
      id: `rc:${order}:${chunkText}`,
      text: chunkText,
      order,
    }));

  if (expected.length < 2) {
    return { expected, shuffled: [...expected] };
  }

  let shuffled = deterministicShuffle(expected, `${seed}:rebuild`);
  // Guarantee the shuffled chips are never already in solved order.
  if (shuffled.every((c, idx) => c.order === idx)) {
    shuffled = [...shuffled.slice(1), shuffled[0]];
  }
  return { expected, shuffled };
}

/**
 * Pure score percentage (35..100) for Scripture Memory levels.
 * Starts at 100% and applies a gentle per-mistake penalty scaled to level size
 * so passing >= 80% feels lively yet encouraging.
 */
export function computeMemoryScore(totalUnits: number, mistakes: number): number {
  const safeUnits = Math.max(1, Math.floor(totalUnits));
  const safeMistakes = Math.max(0, Math.floor(mistakes));
  const penaltyPerMistake = Math.max(5, Math.min(10, Math.round(35 / safeUnits)));
  return Math.max(35, Math.min(100, 100 - safeMistakes * penaltyPerMistake));
}

/**
 * Build a 1-blank interactive Scripture Memory card for the Android launcher
 * overlay (reuses native `kind: 'quiz'` with 4 tappable word chips → opens
 * `herbible://memory?src=overlay`). Returns `null` if the verse is too short.
 */
export function buildOverlayMemoryCard(
  text: string,
  ref: string,
  seed: string,
  lang?: string,
): { question: string; options: string[] } | null {
  const cloze = buildClozeStep(text, seed, [], lang);
  if (cloze.answers.length === 0) return null;
  const answer = cloze.answers[0];
  const rendered = cloze.tokens
    .map(t => (t.blankId === 0 ? '____' : t.text))
    .join('');

  // Ensure exactly 4 distinct options containing the answer.
  const opts: string[] = [answer];
  const seen = new Set([answer.toLowerCase()]);
  for (const c of cloze.choices) {
    if (opts.length >= 4) break;
    const low = c.label.toLowerCase();
    if (seen.has(low)) continue;
    seen.add(low);
    opts.push(c.label);
  }
  const fb = fallbackDistractorsFor(text, lang);
  for (const w of fb) {
    if (opts.length >= 4) break;
    const low = w.toLowerCase();
    if (seen.has(low)) continue;
    seen.add(low);
    opts.push(w);
  }
  if (opts.length < 2) return null;
  const trimmed = rendered.length > 140 ? `${rendered.slice(0, 137).trimEnd()}…` : rendered;
  return {
    question: `${trimmed}\n— ${ref}`,
    options: deterministicShuffle(opts, `${seed}:overlay`),
  };
}

function localYmdMinusOne(ymd: string): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, (d || 1) - 1);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

/** Consecutive days ending today (or yesterday with 1-day grace). */
export function computeMemoryStreak(completedDates: readonly string[], todayYmd: string): number {
  if (completedDates.length === 0) return 0;
  const set = new Set(completedDates);
  let cur = todayYmd;
  if (!set.has(cur)) cur = localYmdMinusOne(cur);
  let streak = 0;
  while (set.has(cur)) {
    streak++;
    cur = localYmdMinusOne(cur);
  }
  return streak;
}

export function normalizeRefKey(ref: string): string {
  return ref.trim().toLowerCase().replace(/\s+/g, ' ');
}

export function recordMemoryCompletion(
  prev: MemoryProgressV1,
  entry: { ref: string; text: string; todayYmd: string },
): MemoryProgressV1 {
  const key = normalizeRefKey(entry.ref);
  const existing = prev.mastered[key];
  const dates = Array.from(new Set([...prev.completedDates, entry.todayYmd])).sort();
  return {
    v: 1,
    completedDates: dates,
    mastered: {
      ...prev.mastered,
      [key]: {
        ref: entry.ref.trim(),
        text: entry.text.trim(),
        masteredAt: existing?.masteredAt ?? entry.todayYmd,
        sessions: (existing?.sessions ?? 0) + 1,
      },
    },
    totalSessions: prev.totalSessions + 1,
  };
}

export function mergeMemoryProgress(
  local: MemoryProgressV1 | null | undefined,
  remote: MemoryProgressV1 | null | undefined,
): MemoryProgressV1 {
  const l = local ?? EMPTY_MEMORY_PROGRESS;
  const r = remote ?? EMPTY_MEMORY_PROGRESS;
  const completedDates = Array.from(new Set([
    ...(Array.isArray(l.completedDates) ? l.completedDates : []),
    ...(Array.isArray(r.completedDates) ? r.completedDates : []),
  ])).sort();

  const mastered: Record<string, MasteredVerseRecord> = { ...(r.mastered ?? {}) };
  for (const [k, lv] of Object.entries(l.mastered ?? {})) {
    const rv = mastered[k];
    if (!rv) {
      mastered[k] = lv;
    } else {
      mastered[k] = {
        ref: lv.ref || rv.ref,
        text: lv.text || rv.text,
        masteredAt: lv.masteredAt && rv.masteredAt
          ? (lv.masteredAt < rv.masteredAt ? lv.masteredAt : rv.masteredAt)
          : (lv.masteredAt || rv.masteredAt),
        sessions: Math.max(lv.sessions ?? 1, rv.sessions ?? 1),
      };
    }
  }

  return {
    v: 1,
    completedDates,
    mastered,
    totalSessions: Math.max(Number(l.totalSessions) || 0, Number(r.totalSessions) || 0),
  };
}

export function evaluateMemoryMilestones(progress: MemoryProgressV1, todayYmd: string): MemoryMilestone[] {
  const masteredCount = Object.keys(progress.mastered).length;
  const streak = computeMemoryStreak(progress.completedDates, todayYmd);
  return [
    { id: 'first',   icon: 'heart',     titleKey: 'memory.milestone.first',   achieved: masteredCount >= 1 },
    { id: 'streak3', icon: 'zap',       titleKey: 'memory.milestone.streak3', achieved: streak >= 3 },
    { id: 'five',    icon: 'book-open', titleKey: 'memory.milestone.five',    achieved: masteredCount >= 5 },
    { id: 'streak7', icon: 'star',      titleKey: 'memory.milestone.streak7', achieved: streak >= 7 },
    { id: 'twelve',  icon: 'award',     titleKey: 'memory.milestone.twelve',  achieved: masteredCount >= 12 },
  ];
}
