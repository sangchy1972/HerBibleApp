// Prayer journal (owner 2026-09-24, docs/handoff-prayer-journal.md): she brings
// something to God, later marks it "God answered" or leaves it "in His hands".
// Everything that can be a pure function lives here — the reducers the
// context applies, the check-in cadence, sorting, sanitising — so the
// context is a thin shell and the rules are testable (prayerJournal.test).
//
// Pastoral rules that are ALSO code rules (handoff §1): there is no
// "unanswered" state anywhere — the default is `praying`; nothing counts
// prayers that are still open; "in His hands" is as final and as honoured as
// "answered" (never grey, struck through or folded away); prayer text never
// reaches analytics, Crashlytics, notifications, the widget or a log line.

export type PrayerStatus = 'praying' | 'answered' | 'entrusted';
export type AnswerKind = 'as_asked' | 'differently' | 'changed_me';
export type PrayerSource = 'journal' | 'prayer_flow' | 'mood';
export type PrayerType = 'request' | 'thanks';

export interface PrayerEntry {
  id: string;
  /** The prayer itself; '' once deleted (tombstone). */
  text: string;
  /** ISO — when she wrote it. Never changes. */
  savedAt: string;
  /** ISO — EVERY change updates it (status, check-in, delete): the cloud merge
   *  keeps the copy with the newest `editedAt ?? savedAt` per id. */
  editedAt?: string;
  status: PrayerStatus;
  /** Missing = 'request'. 'thanks' = a thanksgiving written from a positive
   *  mood: born `answered`, never checked in on. */
  type?: PrayerType;
  forWhom?: string;
  verseRef?: string;
  verseText?: string;
  source: PrayerSource;
  /** Local YYYY-MM-DD; set whenever status is answered / entrusted. */
  resolvedAt?: string;
  answerKind?: AnswerKind;
  answerNote?: string;
  /** ISO stamps of every "Keep praying" on a check-in card. */
  checkIns?: string[];
  /** Tombstone: the entry stays (so a merge cannot resurrect it) with its
   *  text cleared. UI filters these out. */
  deletedAt?: string;
}

export const PRAYERS_KEY = 'prayers:v1';
export const PRAYER_TEXT_MAX = 2000;
export const PRAYER_FOR_WHOM_MAX = 40;
export const PRAYER_NOTE_MAX = 500;

const DAY_MS = 86_400_000;

export const nowIso = (): string => new Date().toISOString();
const pad = (n: number) => String(n).padStart(2, '0');
export function localYmd(d: Date = new Date()): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
/** Local YMD of an ISO stamp — the day she wrote it, in her clock. */
export function ymdOfIso(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : localYmd(d);
}

/** Collision-safe id: two phones writing in the same millisecond used to
 *  produce the same `String(Date.now())` and the merge swallowed one. */
export function newPrayerId(rnd: () => number = Math.random): string {
  return `${Date.now().toString(36)}-${rnd().toString(36).slice(2, 8)}`;
}

export const isVisible = (p: PrayerEntry): boolean => !p.deletedAt;
export const isThanks = (p: PrayerEntry): boolean => p.type === 'thanks';

const clip = (s: string | undefined, max: number): string => (s ?? '').trim().slice(0, max);

// ── Reducers: every one returns a NEW array and stamps `editedAt` ────────────

export interface AddPrayerInput {
  text: string;
  forWhom?: string;
  verse?: { ref: string; text: string } | null;
  source: PrayerSource;
  type?: PrayerType;
}

export function buildPrayer(input: AddPrayerInput, now: Date = new Date(), id: string = newPrayerId()): PrayerEntry | null {
  const text = clip(input.text, PRAYER_TEXT_MAX);
  if (!text) return null;
  const thanks = input.type === 'thanks';
  const entry: PrayerEntry = {
    id,
    text,
    savedAt: now.toISOString(),
    status: thanks ? 'answered' : 'praying',
    source: input.source,
  };
  if (thanks) { entry.type = 'thanks'; entry.resolvedAt = localYmd(now); }
  const forWhom = thanks ? '' : clip(input.forWhom, PRAYER_FOR_WHOM_MAX);
  if (forWhom) entry.forWhom = forWhom;
  if (input.verse?.ref && input.verse.text) { entry.verseRef = input.verse.ref; entry.verseText = input.verse.text; }
  return entry;
}

function touch(list: PrayerEntry[], id: string, fn: (p: PrayerEntry) => PrayerEntry | null, now: string): PrayerEntry[] {
  let changed = false;
  const out = list.map(p => {
    if (p.id !== id || p.deletedAt) return p;
    const next = fn(p);
    if (!next) return p;
    changed = true;
    return { ...next, editedAt: now };
  });
  return changed ? out : list;
}

export function applyEdit(list: PrayerEntry[], id: string, patch: { text?: string; forWhom?: string }, now = nowIso()): PrayerEntry[] {
  return touch(list, id, (p) => {
    const text = patch.text === undefined ? p.text : clip(patch.text, PRAYER_TEXT_MAX);
    if (!text) return null;                          // an empty edit is not a delete
    const forWhom = patch.forWhom === undefined ? p.forWhom : clip(patch.forWhom, PRAYER_FOR_WHOM_MAX);
    const next: PrayerEntry = { ...p, text };
    if (forWhom) next.forWhom = forWhom; else delete next.forWhom;
    return next;
  }, now);
}

export interface ResolveInput {
  status: 'answered' | 'entrusted';
  /** Local YYYY-MM-DD; clamped to [savedAt's day, today]. */
  date: string;
  answerKind?: AnswerKind;
  note?: string;
}

export function clampResolveDate(date: string, savedAtIso: string, today = localYmd()): string {
  const floor = ymdOfIso(savedAtIso) || today;
  if (date < floor) return floor;
  if (date > today) return today;
  return date;
}

export function applyResolve(list: PrayerEntry[], id: string, r: ResolveInput, now = nowIso(), today = localYmd()): PrayerEntry[] {
  return touch(list, id, (p) => {
    const next: PrayerEntry = { ...p, status: r.status, resolvedAt: clampResolveDate(r.date, p.savedAt, today) };
    const note = clip(r.note, PRAYER_NOTE_MAX);
    if (note) next.answerNote = note; else delete next.answerNote;
    if (r.status === 'answered' && r.answerKind) next.answerKind = r.answerKind; else delete next.answerKind;
    return next;
  }, now);
}

export function applyReopen(list: PrayerEntry[], id: string, now = nowIso()): PrayerEntry[] {
  return touch(list, id, (p) => {
    if (isThanks(p)) return null;                    // a thanksgiving is not a thing awaiting an answer
    const next: PrayerEntry = { ...p, status: 'praying' };
    delete next.resolvedAt; delete next.answerKind; delete next.answerNote;
    return next;
  }, now);
}

export function applyCheckIn(list: PrayerEntry[], id: string, now = nowIso()): PrayerEntry[] {
  return touch(list, id, (p) => (p.status === 'praying' ? { ...p, checkIns: [...(p.checkIns ?? []), now] } : null), now);
}

/** Delete = tombstone: text and every personal field cleared, the id kept so
 *  a union merge cannot bring it back from the other copy. */
export function applyRemove(list: PrayerEntry[], id: string, now = nowIso()): PrayerEntry[] {
  return touch(list, id, (p) => ({ ...p, text: '', answerNote: '', forWhom: '', verseText: '', deletedAt: now }), now);
}

// ── Check-ins (handoff §4.6): "are you still praying about this?" ────────────
// 30 days after she wrote it, 60 more after the first "keep praying", then
// every 180. Never for thanksgivings (born answered) or deleted entries.
export function checkInDue(p: PrayerEntry, now = Date.now()): boolean {
  if (p.status !== 'praying' || p.deletedAt) return false;
  const n = p.checkIns?.length ?? 0;
  const anchor = Date.parse(n ? p.checkIns![n - 1] : p.savedAt);
  if (Number.isNaN(anchor)) return false;
  const wait = n === 0 ? 30 : n === 1 ? 60 : 180;
  return now - anchor >= wait * DAY_MS;
}

/** The one card the list may show: the oldest due entry. */
export function nextCheckIn(list: PrayerEntry[], now = Date.now()): PrayerEntry | null {
  const due = list.filter(p => checkInDue(p, now)).sort((a, b) => a.savedAt.localeCompare(b.savedAt));
  return due[0] ?? null;
}

/** Fuzzy "how long" for the card — never an exact day count. */
export type CheckInSince = 'month' | 'quarter' | 'halfYear' | 'year';
export function checkInSince(p: PrayerEntry, now = Date.now()): CheckInSince {
  const days = (now - Date.parse(p.savedAt)) / DAY_MS;
  if (days >= 365) return 'year';
  if (days >= 180) return 'halfYear';
  if (days >= 90) return 'quarter';
  return 'month';
}

// ── Lists ────────────────────────────────────────────────────────────────────
export function bySegment(list: PrayerEntry[], status: PrayerStatus): PrayerEntry[] {
  const visible = list.filter(p => isVisible(p) && p.status === status);
  if (status === 'praying') return visible.sort((a, b) => b.savedAt.localeCompare(a.savedAt));
  return visible.sort((a, b) =>
    (b.resolvedAt ?? '').localeCompare(a.resolvedAt ?? '')
    || String(b.editedAt ?? b.savedAt).localeCompare(String(a.editedAt ?? a.savedAt)));
}

/** The Profile card's entry: the most recently answered one (thanksgivings included). */
export function latestAnswered(list: PrayerEntry[]): PrayerEntry | null {
  return bySegment(list, 'answered')[0] ?? null;
}

/** The home card's entry: the visible prayer she touched most recently —
 *  written, marked answered, placed in His hands, reopened or checked in
 *  (every write stamps editedAt). Never a count. */
export function latestActivity(list: PrayerEntry[]): PrayerEntry | null {
  let best: PrayerEntry | null = null;
  let bestAt = '';
  for (const p of list) {
    if (!isVisible(p)) continue;
    const at = String(p.editedAt ?? p.savedAt);
    if (!best || at.localeCompare(bestAt) > 0) { best = p; bestAt = at; }
  }
  return best;
}

export function daysOpen(p: PrayerEntry, resolvedYmd: string): number {
  const a = Date.parse(ymdOfIso(p.savedAt) + 'T00:00:00Z');
  const b = Date.parse(resolvedYmd + 'T00:00:00Z');
  if (Number.isNaN(a) || Number.isNaN(b)) return 0;
  return Math.max(0, Math.round((b - a) / DAY_MS));
}

// ── Storage shape guard ──────────────────────────────────────────────────────
const STATUSES = new Set<string>(['praying', 'answered', 'entrusted']);
export function sanitizePrayers(raw: unknown): PrayerEntry[] {
  if (!Array.isArray(raw)) return [];
  const out: PrayerEntry[] = [];
  for (const x of raw) {
    if (!x || typeof x !== 'object') continue;
    const p = x as Partial<PrayerEntry>;
    if (typeof p.id !== 'string' || typeof p.savedAt !== 'string') continue;
    const status: PrayerStatus = typeof p.status === 'string' && STATUSES.has(p.status) ? p.status : 'praying';
    const e: PrayerEntry = {
      id: p.id,
      text: typeof p.text === 'string' ? p.text : '',
      savedAt: p.savedAt,
      status,
      source: p.source === 'prayer_flow' || p.source === 'mood' ? p.source : 'journal',
    };
    if (typeof p.editedAt === 'string') e.editedAt = p.editedAt;
    if (p.type === 'thanks') e.type = 'thanks';
    if (typeof p.forWhom === 'string' && p.forWhom) e.forWhom = p.forWhom;
    if (typeof p.verseRef === 'string' && p.verseRef) e.verseRef = p.verseRef;
    if (typeof p.verseText === 'string' && p.verseText) e.verseText = p.verseText;
    if (typeof p.resolvedAt === 'string' && p.resolvedAt) e.resolvedAt = p.resolvedAt;
    if (p.answerKind === 'as_asked' || p.answerKind === 'differently' || p.answerKind === 'changed_me') e.answerKind = p.answerKind;
    if (typeof p.answerNote === 'string' && p.answerNote) e.answerNote = p.answerNote;
    if (Array.isArray(p.checkIns)) e.checkIns = p.checkIns.filter((c): c is string => typeof c === 'string');
    if (typeof p.deletedAt === 'string' && p.deletedAt) e.deletedAt = p.deletedAt;
    out.push(e);
  }
  return out;
}

/** Union by id, newest edit wins — the same rule the cloud merge applies
 *  (progressMerge `unionByIdNewestEdit`), used when a write beat hydration. */
export function unionPrayers(a: PrayerEntry[], b: PrayerEntry[]): PrayerEntry[] {
  const stamp = (p: PrayerEntry) => String(p.editedAt ?? p.savedAt);
  const byId = new Map<string, PrayerEntry>();
  for (const p of [...a, ...b]) {
    const cur = byId.get(p.id);
    if (!cur || stamp(p) > stamp(cur)) byId.set(p.id, p);
  }
  return [...byId.values()];
}
