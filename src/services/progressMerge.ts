// Pure merge logic for cloud backup/restore (no RN imports — unit-testable).
//
// A "snapshot" is a map of AsyncStorage key → raw stored string, restricted to
// the whitelisted keys below. On restore we merge the device's local snapshot
// with the remote one so progress is NEVER lost in either direction:
//   • fresh install (local empty)            → remote wins
//   • same device re-login (remote stale)    → local wins / union
//   • two devices used in parallel           → union of both
//
// Every merger is defensive: a malformed side is ignored in favor of the other,
// so a corrupt cloud payload can never destroy local data.

export type Snapshot = Record<string, string>;

import { mergeEmailProfile, type EmailProfile } from './emailProfile';
import { mergeFalseFriendsProgress } from './falseFriends';
import type { FalseFriendsProgress } from '../constants/falseFriends';
import { mergeMemoryProgress, type MemoryProgressV1 } from './scriptureMemory';

type Merger = (local: string | undefined, remote: string | undefined) => string | undefined;

function parse<T>(raw: string | undefined): T | null {
  if (raw == null) return null;
  try { return JSON.parse(raw) as T; } catch { return null; }
}

// Fall back to whichever side parses when the other is malformed/absent.
// `fn` only runs when BOTH sides parsed.
function jsonMerger<T>(fn: (local: T, remote: T) => T): Merger {
  return (l, r) => {
    const lv = parse<T>(l);
    const rv = parse<T>(r);
    if (lv == null && rv == null) return l ?? r;
    if (lv == null) return r;
    if (rv == null) return l;
    return JSON.stringify(fn(lv, rv));
  };
}

const preferLocal: Merger = (l, r) => l ?? r;
// A value that only means something on THIS device (a file name under this
// install's Documents): keep what is here, never adopt another device's.
const localOnly: Merger = (l) => l;

// One-shot '1' flags — once set anywhere, stays set.
const sticky1: Merger = (l, r) => (l === '1' || r === '1' ? '1' : (l ?? r));

// Earliest of two YYYY-MM-DD strings (install-date anchor → keep the oldest).
const minYmd: Merger = (l, r) => (l && r ? (l < r ? l : r) : (l ?? r));

// Stringified lifetime counters — take the max.
const maxNumeric: Merger = (l, r) => {
  const ln = l != null ? Number(l) : NaN;
  const rn = r != null ? Number(r) : NaN;
  if (Number.isNaN(ln) && Number.isNaN(rn)) return l ?? r;
  if (Number.isNaN(ln)) return r;
  if (Number.isNaN(rn)) return l;
  return String(Math.max(ln, rn));
};

const unionStringArray: Merger = jsonMerger<string[]>((l, r) => {
  const a = Array.isArray(l) ? l : [];
  const b = Array.isArray(r) ? r : [];
  return Array.from(new Set([...a, ...b])).sort();
});

// Notes / reflections: union by id, and on the SAME id the copy edited last
// wins (`editedAt`, else `savedAt`) — a note reworded on her other phone
// reaches this one instead of being shadowed by the stale local copy (audit
// 2026-09-24). Ties keep the local copy. Newest `savedAt` first, like the rest.
function unionByIdNewestEdit(): Merger {
  type Item = { id: string; savedAt?: string; editedAt?: string };
  const stamp = (x: Item) => String(x?.editedAt ?? x?.savedAt ?? '');
  return jsonMerger<Item[]>((l, r) => {
    const a = Array.isArray(l) ? l : [];
    const b = Array.isArray(r) ? r : [];
    const byId = new Map<string, Item>();
    for (const x of [...a, ...b]) {
      if (!x || typeof x.id !== 'string') continue;
      const cur = byId.get(x.id);
      if (!cur || stamp(x) > stamp(cur)) byId.set(x.id, x);
    }
    return [...byId.values()].sort((x, y) => String(y.savedAt ?? '').localeCompare(String(x.savedAt ?? '')));
  });
}

// Saved verses carry `id: String(Date.now())`, so saving the same `ref` on two
// devices produces distinct `id`s that `unionById()` would duplicate. Dedupe by
// normalized `ref` (falling back to `id` when `ref` is absent).
function unionSavedVerses(): Merger {
  type Item = { id?: string; ref?: string; savedAt?: string };
  const keyOf = (x: Item) => {
    const r = typeof x?.ref === 'string' ? x.ref.trim() : '';
    return r ? `ref:${r}` : (typeof x?.id === 'string' ? `id:${x.id}` : '');
  };
  return jsonMerger<Item[]>((l, r) => {
    const a = Array.isArray(l) ? l : [];
    const b = Array.isArray(r) ? r : [];
    const seen = new Set<string>();
    const merged: Item[] = [];
    for (const x of [...a, ...b]) {
      if (!x) continue;
      const k = keyOf(x);
      if (!k || seen.has(k)) continue;
      seen.add(k);
      merged.push(x);
    }
    return merged.sort((x, y) => String(y?.savedAt ?? '').localeCompare(String(x?.savedAt ?? '')));
  });
}
// Arrays of objects with a stable `id` — union by id, newest `savedAt` first.
function unionById(): Merger {
  type Item = { id: string; savedAt?: string };
  return jsonMerger<Item[]>((l, r) => {
    const a = Array.isArray(l) ? l : [];
    const b = Array.isArray(r) ? r : [];
    const seen = new Set(a.map(x => x?.id));
    const merged = [...a, ...b.filter(x => x && !seen.has(x.id))];
    return merged.sort((x, y) => String(y?.savedAt ?? '').localeCompare(String(x?.savedAt ?? '')));
  });
}

// Object maps — union of keys, LOCAL entry wins on conflict.
const unionObjectLocalWins: Merger = jsonMerger<Record<string, unknown>>((l, r) => ({ ...r, ...l }));

// prayer:records:v1 — ymd → { m, e, mAt?, eAt? }. Union days; within a day a
// completion on EITHER side counts (never un-complete), earliest timestamp kept.
type PrayerDay = { m?: boolean; e?: boolean; mAt?: string; eAt?: string };
const minIso = (a?: string, b?: string): string | undefined => {
  if (a && b) return a <= b ? a : b;
  return a ?? b;
};
const mergePrayerRecords: Merger = jsonMerger<Record<string, PrayerDay>>((l, r) => {
  const out: Record<string, PrayerDay> = { ...r };
  for (const [ymd, ld] of Object.entries(l)) {
    const rd = out[ymd];
    out[ymd] = rd
      ? {
          ...rd,
          ...ld,
          m: !!(ld.m || rd.m),
          e: !!(ld.e || rd.e),
          mAt: minIso(ld.mAt, rd.mAt),
          eAt: minIso(ld.eAt, rd.eAt),
        }
      : ld;
  }
  return out;
});

// plan-completion:v1 — slug → { completedDays, firstStartedAt, finishedAt?, lastDayYmd? }.
type PlanRecord = {
  completedDays?: number[]; firstStartedAt?: number; finishedAt?: number; lastDayYmd?: string;
  dayDates?: Record<number, string>;
  completions?: number;
  repeatDays?: number[];
};
const mergePlanRecords: Merger = jsonMerger<Record<string, PlanRecord>>((l, r) => {
  const out: Record<string, PlanRecord> = { ...r };
  for (const [slug, lr] of Object.entries(l)) {
    const rr = out[slug];
    if (!rr) { out[slug] = lr; continue; }
    const days = Array.from(new Set([...(lr.completedDays ?? []), ...(rr.completedDays ?? [])])).sort((a, b) => a - b);
    const starts = [lr.firstStartedAt, rr.firstStartedAt].filter((n): n is number => typeof n === 'number');
    const finishes = [lr.finishedAt, rr.finishedAt].filter((n): n is number => typeof n === 'number');
    const lastDays = [lr.lastDayYmd, rr.lastDayYmd].filter((s): s is string => typeof s === 'string');
    const lComp = lr.completions ?? (lr.finishedAt ? 1 : 0);
    const rComp = rr.completions ?? (rr.finishedAt ? 1 : 0);
    const maxComp = Math.max(lComp, rComp);
    const repeatDays = Array.from(new Set([...(lr.repeatDays ?? []), ...(rr.repeatDays ?? [])])).sort((a, b) => a - b);
    out[slug] = {
      ...rr, ...lr,
      // Per-day completion dates must UNION — the object spread above would
      // otherwise drop whichever device recorded the other days.
      dayDates: { ...(rr.dayDates ?? {}), ...(lr.dayDates ?? {}) },
      completedDays: days,
      firstStartedAt: starts.length ? Math.min(...starts) : undefined,
      finishedAt: finishes.length ? Math.min(...finishes) : undefined,
      lastDayYmd: lastDays.length ? lastDays.sort()[lastDays.length - 1] : undefined,
      ...(maxComp > 0 ? { completions: maxComp } : {}),
      ...(repeatDays.length > 0 ? { repeatDays } : {}),
    };
  }
  return out;
});

// gospels-psalms:progress:v2 — higher round wins wholesale; within the same
// round, morning and evening advance independently so each slot takes its
// further-along side (higher day, then completedYmd present/newer).
type GpSlot = { day?: number; completedYmd?: string | null; lastDoneYmd?: string | null };
type GpProgress = { v?: number; round?: number; morning?: GpSlot; evening?: GpSlot };
function mergeGpSlot(l?: GpSlot, r?: GpSlot): GpSlot | undefined {
  if (!l) return r;
  if (!r) return l;
  const ld = l.day ?? 0;
  const rd = r.day ?? 0;
  const maxLast = [l.lastDoneYmd, r.lastDoneYmd].filter((x): x is string => typeof x === 'string').sort().pop() ?? null;
  if (ld !== rd) {
    const win = ld > rd ? l : r;
    return maxLast && win.lastDoneYmd !== maxLast ? { ...win, lastDoneYmd: maxLast } : win;
  }
  const lc = l.completedYmd ?? null;
  const rc = r.completedYmd ?? null;
  let win = l;
  if (!lc && rc) win = r;
  else if (lc && rc && rc > lc) win = r;
  return maxLast && win.lastDoneYmd !== maxLast ? { ...win, lastDoneYmd: maxLast } : win;
}
const mergeGospelsPsalms: Merger = jsonMerger<GpProgress>((l, r) => {
  const lRound = l.round ?? 0;
  const rRound = r.round ?? 0;
  if (lRound !== rRound) return lRound > rRound ? l : r;
  return {
    ...r,
    ...l,
    morning: mergeGpSlot(l.morning, r.morning),
    evening: mergeGpSlot(l.evening, r.evening),
  };
});

// achievements:v1 — badgeId → { count, firstAwardedAt, lastAwardedAt }.
type Award = { count?: number; firstAwardedAt?: number; lastAwardedAt?: number };
const mergeAchievements: Merger = jsonMerger<Record<string, Award>>((l, r) => {
  const out: Record<string, Award> = { ...r };
  for (const [id, la] of Object.entries(l)) {
    const ra = out[id];
    out[id] = ra
      ? {
          count: Math.max(la.count ?? 0, ra.count ?? 0),
          firstAwardedAt: Math.min(la.firstAwardedAt ?? Infinity, ra.firstAwardedAt ?? Infinity),
          lastAwardedAt: Math.max(la.lastAwardedAt ?? 0, ra.lastAwardedAt ?? 0),
        }
      : la;
  }
  return out;
});

// mood:v2 — { entries: {ymd → entry}, lastShownAt }. Per-day newest edit
// (`Math.max(editedAt, at)`) wins so an added/edited note on another phone
// never gets clobbered by an older local entry; ties prefer non-empty note,
// then local.
type MoodItem = { mood?: unknown; note?: unknown; at?: number; editedAt?: number; verse?: unknown };
type Mood = { entries?: Record<string, MoodItem>; lastShownAt?: number };
const moodStamp = (e?: MoodItem): number => Math.max(e?.editedAt ?? 0, e?.at ?? 0);
const hasNote = (e?: MoodItem): boolean => typeof e?.note === 'string' && e.note.trim().length > 0;
const mergeMood: Merger = jsonMerger<Mood>((l, r) => {
  const entries: Record<string, MoodItem> = { ...(r.entries ?? {}) };
  for (const [ymd, le] of Object.entries(l.entries ?? {})) {
    const re = entries[ymd];
    if (!re) { entries[ymd] = le; continue; }
    const ls = moodStamp(le);
    const rs = moodStamp(re);
    if (ls > rs || (ls === rs && (hasNote(le) || !hasNote(re)))) {
      entries[ymd] = le;
    }
  }
  return {
    entries,
    lastShownAt: Math.max(l.lastShownAt ?? 0, r.lastShownAt ?? 0),
  };
});

// Quiz ladder. Every field is a monotonic lifetime counter, so max-per-field is
// correct and a device that is behind can never drag the user backwards.
//
// `setIndex` is the position in the question stream, NOT a score — taking the
// max means the further-along device wins and she never re-answers a set she
// already cleared. It is deliberately NOT tied to completedSets: they diverge
// if a set is ever skipped, and clamping one to the other would silently
// rewrite her place in the bank.
const mergeQuizProgress = jsonMerger<any>((l, r) => ({
  ...l,
  v: 1,
  bankVersion: Math.max(l?.bankVersion ?? 1, r?.bankVersion ?? 1),
  setIndex: Math.max(l?.setIndex ?? 0, r?.setIndex ?? 0),
  completedSets: Math.max(l?.completedSets ?? 0, r?.completedSets ?? 0),
  perfectSets: Math.max(l?.perfectSets ?? 0, r?.perfectSets ?? 0),
  totalCorrect: Math.max(l?.totalCorrect ?? 0, r?.totalCorrect ?? 0),
  lastCompletedYmd: [l?.lastCompletedYmd, r?.lastCompletedYmd]
    .filter((x): x is string => typeof x === 'string')
    .sort()
    .pop() ?? null,
}));

// Mystery cards. `collected` unions — a card drawn on any device is hers. Union
// rather than "longer array wins" because two devices can hold disjoint sets.
// `pendingDraw` ORs: an unspent draw earned anywhere must survive, since losing
// it silently eats a reward she already worked three sets for.
const mergeCardProgress = jsonMerger<any>((l, r) => {
  const collected = Array.from(new Set([
    ...(Array.isArray(l?.collected) ? l.collected : []),
    ...(Array.isArray(r?.collected) ? r.collected : []),
  ]));
  const lPending = l?.pendingDraw === true ? Math.max(1, Number.isInteger(l?.pendingDraws) ? l.pendingDraws : 1) : 0;
  const rPending = r?.pendingDraw === true ? Math.max(1, Number.isInteger(r?.pendingDraws) ? r.pendingDraws : 1) : 0;
  const pendingCount = Math.max(lPending, rPending);
  return {
    v: 1,
    collected,
    // Never below the collection size, or a restore would report fewer draws
    // than she visibly holds cards.
    drawsTaken: Math.max(l?.drawsTaken ?? 0, r?.drawsTaken ?? 0, collected.length),
    pendingDraw: pendingCount > 0,
    ...(pendingCount >= 2 ? { pendingDraws: pendingCount } : {}),
    // Max, to match the ladder's own merge: the further-along device wins, and
    // the watermark can never rewind and re-grant draws she already took.
    grantedThroughSets: Math.max(l?.grantedThroughSets ?? 0, r?.grantedThroughSets ?? 0),
  };
});

// premium:state:v1 — one-time 24h Taste pass + monthly Grace Reconnect quota.
// Syncing prevents reinstalls/second devices from resetting the one-time pass
// or monthly quota, and carries an active 24h pass across devices.
type PremiumBlob = {
  tasteClaimedAt?: number;
  tasteExpiresAt?: number;
  tasteExpiredPromptDone?: boolean;
  graceMonth?: string;
  graceUsedCount?: number;
};
const mergePremiumState: Merger = jsonMerger<PremiumBlob>((l, r) => {
  const lm = typeof l?.graceMonth === 'string' ? l.graceMonth : '';
  const rm = typeof r?.graceMonth === 'string' ? r.graceMonth : '';
  let graceMonth = lm;
  let graceUsedCount = Number(l?.graceUsedCount) || 0;
  if (rm > lm) {
    graceMonth = rm;
    graceUsedCount = Number(r?.graceUsedCount) || 0;
  } else if (rm === lm) {
    graceUsedCount = Math.max(Number(l?.graceUsedCount) || 0, Number(r?.graceUsedCount) || 0);
  }
  return {
    tasteClaimedAt: Math.max(Number(l?.tasteClaimedAt) || 0, Number(r?.tasteClaimedAt) || 0),
    tasteExpiresAt: Math.max(Number(l?.tasteExpiresAt) || 0, Number(r?.tasteExpiresAt) || 0),
    tasteExpiredPromptDone: !!(l?.tasteExpiredPromptDone || r?.tasteExpiredPromptDone),
    graceMonth,
    graceUsedCount,
  };
});

// Daily quiz history. Union by date, MAX per field — deliberately not sum.
//
// Sum looks more correct for the one case where it matters (two devices used on
// the same day) and corrupts the common case: every ordinary restore replays
// the same day against itself and doubles it. Max can only ever UNDER-count the
// rare two-device day. Choose the failure that is rare and small over the one
// that is routine and wrong.
const mergeQuizHistory = jsonMerger<any>((l, r) => {
  const by = new Map<string, any>();
  for (const d of [...(Array.isArray(l?.days) ? l.days : []), ...(Array.isArray(r?.days) ? r.days : [])]) {
    if (!d || typeof d.ymd !== 'string') continue;
    const prev = by.get(d.ymd);
    by.set(d.ymd, prev ? {
      ymd: d.ymd,
      sets: Math.max(prev.sets ?? 0, d.sets ?? 0),
      questions: Math.max(prev.questions ?? 0, d.questions ?? 0),
      firstPassWrong: Math.max(prev.firstPassWrong ?? 0, d.firstPassWrong ?? 0),
    } : d);
  }
  const days = [...by.values()].sort((a, b) => (a.ymd < b.ymd ? -1 : a.ymd > b.ymd ? 1 : 0));
  return { v: 1, days: days.slice(-180) };   // HISTORY_DAYS
});

// journey:v1 — { v, entries: [{id, kind, at, …}] }. The Profile activity
// timeline. Union by id (an id encodes the milestone itself — badge×count,
// plan slug, puzzle ordinal — so the same milestone recorded on two devices
// collapses to one row), newest `at` first, capped to what the store keeps.
// Both sides are id-filtered symmetrically; `kind`/`at` are deliberately NOT
// validated here — a newer app version may add kinds, and dropping them in the
// merger would delete the newer device's rows. The store's isEntry() hides
// anything the running build can't render.
type JourneyItem = { id?: unknown; at?: unknown };
const mergeJourney: Merger = jsonMerger<{ entries?: JourneyItem[] }>((l, r) => {
  const ok = (x: JourneyItem | null | undefined) => !!x && typeof x.id === 'string';
  const a = (Array.isArray(l?.entries) ? l.entries : []).filter(ok);
  const b = (Array.isArray(r?.entries) ? r.entries : []).filter(ok);
  const seen = new Set(a.map(x => x.id));
  const merged = [...a, ...b.filter(x => !seen.has(x.id))];
  merged.sort((x, y) => (typeof y?.at === 'number' ? y.at : 0) - (typeof x?.at === 'number' ? x.at : 0));
  return { v: 1, entries: merged.slice(0, 100) };   // JOURNEY_CAP
});

// The full backup manifest: every key that goes to the cloud, with its merge
// strategy. Caches, ad/nudge state, attest tokens etc. are deliberately absent.
export const MERGERS: Record<string, Merger> = {
  // Progress
  'prayer:records:v1': mergePrayerRecords,
  'plan-completion:v1': mergePlanRecords,
  'gospels-psalms:progress:v2': mergeGospelsPsalms,
  'notes:v1': unionByIdNewestEdit(),
  // The prayer journal (2026-09-24, docs/handoff-prayer-journal.md): its own
  // key on purpose, same shape rules as notes — every write stamps editedAt,
  // delete is a tombstone (so this union cannot resurrect it), ids are
  // collision-safe. Older builds ignore the key; see cloudBackup's carry rule.
  'prayers:v1': unionByIdNewestEdit(),
  'prayerMilestones:seen:v1': unionStringArray,
  'savedVerses': unionSavedVerses(),
  'highlights:v1': unionObjectLocalWins,
  'bookmarks:v1': unionById(),
  'readChapters:v1': unionStringArray,
  'readChapters:dates:v1': unionStringArray,
  // Weekly-recap chapter counter (ymd → chapters read that day): per-day max,
  // so a second device never zeroes this week's recap after a restore.
  'readChapters:dailyCounts:v1': jsonMerger<Record<string, number>>((l, r) => {
    const out: Record<string, number> = { ...(r ?? {}) };
    for (const [k, v] of Object.entries(l ?? {})) out[k] = Math.max(Number(v) || 0, Number(out[k]) || 0);
    return out;
  }),
  // Activity timeline chapter list (ymd → keys): per-day union, deduped.
  'readChapters:dailyChapters:v1': jsonMerger<Record<string, string[]>>((l, r) => {
    const out: Record<string, string[]> = {};
    for (const src of [r ?? {}, l ?? {}]) {
      for (const [k, v] of Object.entries(src)) {
        if (!Array.isArray(v)) continue;
        out[k] = [...new Set([...(out[k] ?? []), ...v.filter((x): x is string => typeof x === 'string')])];
      }
    }
    return out;
  }),
  'activity:dates': unionStringArray,
  'achievements:v1': mergeAchievements,
  'achievements:schema': preferLocal,
  'achievements:prev-passing-set:v1': unionStringArray,
  // Union, so "seen on any device" wins. The alternative — intersection — would
  // re-announce badges as NEW on every device the user has ever signed into,
  // which is the failure the ribbon exists to avoid. Missing this entry
  // entirely would be worse: a restore would arrive with `earned` full and
  // `seen` absent, and the backfill only runs when the key has NEVER existed,
  // so she'd get a wall of ribbons on a fresh install.
  'achievements:seen:v1': unionStringArray,
  // ⚠️ Added late. The quiz shipped WITHOUT these, which meant a reinstall or a
  // restore silently reset the whole ladder — level back to 1, puzzle tiles
  // gone, and (once cards land) a full card collection sitting next to Level 1.
  // The in-flight session is deliberately still absent: it is disposable by
  // design and restoring a half-answered set onto another device is worse than
  // restarting it.
  'quiz:progress:v1': mergeQuizProgress,
  'quiz:cards:v1': mergeCardProgress,
  // Likes union. An unlike on one device can therefore be resurrected by a
  // restore from another — accepted, the same trade already documented for
  // achievements:seen:v1. The alternative is a timestamp on every heart tap
  // plus a tombstone per unlike, to protect an icon.
  'quiz:card-likes:v1': jsonMerger<any>((l, r) => ({
    v: 1,
    liked: Array.from(new Set([
      ...(Array.isArray(l?.liked) ? l.liked : []),
      ...(Array.isArray(r?.liked) ? r.liked : []),
    ])).sort(),
  })),
  'quiz:dates:v1': mergeQuizHistory,
  'journey:v1': mergeJourney,
  'mood:v2': mergeMood,
  'shares:count': maxNumeric,
  'daily-verses:first-launch-date': minYmd,
  // "Her Story" anchor (dev-guide §11d): a restored device may jump forward in the series — correct.
  'story:start-ymd:v1': minYmd,
  // Bible Stories Season 1 completed episodes (union so story.first & story.season1 stay in sync).
  'bible-stories:completed:v1': unionStringArray,
  // False Friends deck progress (§11e): completion sticky, the earlier answer stands.
  'falseFriends:progress:v1': jsonMerger<FalseFriendsProgress>((l, r) => mergeFalseFriendsProgress(l, r)),
  'falseFriends:deck-done:v1': sticky1,   // the deck's one plan record is already in plan-completion; the latch travels so a restored phone does not fire it again
  'falseFriends:deck-done:v1:kjv-false-friends-2': sticky1,
  // Scripture Memory progress (v1.8.0 A2): union mastered verses + dates, max sessions.
  'scriptureMemory:v1': jsonMerger<MemoryProgressV1>((l, r) => mergeMemoryProgress(l, r)),
  // Grace Walk Golden Keys & 4-Level Scripture Memory unlocks (v1.10.0): never reset on reinstall/restore.
  'graceWalkKeys:v1': maxNumeric,
  'scriptureMemoryLevels:v1': jsonMerger<Record<string, number>>((l, r) => {
    const out: Record<string, number> = {};
    for (const src of [r ?? {}, l ?? {}]) {
      if (!src || typeof src !== 'object') continue;
      for (const [k, raw] of Object.entries(src)) {
        const n = Number(raw);
        if (!Number.isFinite(n) || n < 1 || n > 4) continue;
        out[k] = Math.max(out[k] ?? 1, Math.floor(n));
      }
    }
    return out;
  }),
  'interactiveSlot:mode:v1': preferLocal,
  // Settings & onboarding (device's current choice wins; empty device restores)
  'onboarding:answers:v1': preferLocal,
  'onboarding:done:v1': sticky1,
  'ui:lang:v1': preferLocal,
  'bible:current-translation:v1': preferLocal,
  'bible:edition-by-lang:v1': preferLocal,
  'bible:reader-settings:v1': preferLocal,
  'bible:parallel:v1': preferLocal,
  'bible:autoplay:v1': preferLocal,
  'display:scaleMode:v1': preferLocal,
  'notifications:v1': preferLocal,
  'notif:sound:v1': preferLocal,
  'overlayCards:enabled:v1': preferLocal,
  'premium:state:v1': mergePremiumState,
  'bible:last-read': preferLocal,
  'auth:photo-override': localOnly,       // a Documents file name — meaningless on another device
  'auth:signed-up:v1': sticky1,
  // Email system (1.6.2): device facts prefer this device, the consent record
  // with the newer timestamp wins — the Worker reads this key from the backup.
  'email:profile:v1': jsonMerger<EmailProfile>((l, r) => mergeEmailProfile(l, r) ?? l),
};

export const BACKUP_KEYS = Object.keys(MERGERS);

// Merge two snapshots key-by-key. Returns the merged snapshot plus the list of
// keys whose merged value differs from local — the caller writes exactly those
// (and uses the list to decide whether a UI re-hydration is needed).
export function mergeSnapshots(local: Snapshot, remote: Snapshot): { merged: Snapshot; changedKeys: string[] } {
  const merged: Snapshot = {};
  const changedKeys: string[] = [];
  for (const key of BACKUP_KEYS) {
    const value = MERGERS[key](local[key], remote[key]);
    if (value == null) continue;
    merged[key] = value;
    if (value !== local[key]) changedKeys.push(key);
  }
  return { merged, changedKeys };
}
