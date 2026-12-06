import AsyncStorage from '@react-native-async-storage/async-storage';
import { normalizeRefKey } from './scriptureMemory';

export const GRACE_WALK_DAY_PREFIX = 'graceWalk:v1:';
export const GRACE_WALK_KEYS_KEY = 'graceWalkKeys:v1';
export const MEMORY_LEVELS_KEY = 'scriptureMemoryLevels:v1';

export interface GraceWalkDayState {
  ymd: string;
  prayerLit: boolean;
  releaseDone: boolean;
  claimedWords: string[];
  memoryDone: boolean;
  memoryBestScore: number;
  memoryKeyAwarded: boolean;
  sealDone: boolean;
}

export function todayGraceYmd(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function emptyGraceWalkDay(ymd: string = todayGraceYmd()): GraceWalkDayState {
  return {
    ymd,
    prayerLit: false,
    releaseDone: false,
    claimedWords: [],
    memoryDone: false,
    memoryBestScore: 0,
    memoryKeyAwarded: false,
    sealDone: false,
  };
}

/** Pure count of completed Grace Walk stages (0..4). */
export function countCompletedStages(state: GraceWalkDayState): number {
  let n = 0;
  if (state.prayerLit) n++;
  if (state.releaseDone) n++;
  if (state.memoryDone) n++;
  if (state.sealDone) n++;
  return n;
}

/** Pure helper returning the next stage to spotlight on the 4-stage path. */
export function nextActiveStage(state: GraceWalkDayState): 1 | 2 | 3 | 4 | 'done' {
  if (!state.prayerLit) return 1;
  if (!state.releaseDone) return 2;
  if (!state.memoryDone) return 3;
  if (!state.sealDone) return 4;
  return 'done';
}

function parseDayState(raw: string | null, ymd: string): GraceWalkDayState {
  if (!raw) return emptyGraceWalkDay(ymd);
  try {
    const p = JSON.parse(raw) as Partial<GraceWalkDayState>;
    if (!p || typeof p !== 'object') return emptyGraceWalkDay(ymd);
    return {
      ymd,
      prayerLit: p.prayerLit === true,
      releaseDone: p.releaseDone === true,
      claimedWords: Array.isArray(p.claimedWords)
        ? p.claimedWords.filter((w): w is string => typeof w === 'string')
        : [],
      memoryDone: p.memoryDone === true,
      memoryBestScore: Number.isFinite(p.memoryBestScore) ? Math.max(0, Math.min(100, Number(p.memoryBestScore))) : 0,
      memoryKeyAwarded: p.memoryKeyAwarded === true,
      sealDone: p.sealDone === true,
    };
  } catch {
    return emptyGraceWalkDay(ymd);
  }
}

export async function loadGraceWalkDay(ymd: string = todayGraceYmd()): Promise<GraceWalkDayState> {
  try {
    const raw = await AsyncStorage.getItem(`${GRACE_WALK_DAY_PREFIX}${ymd}`);
    return parseDayState(raw, ymd);
  } catch {
    return emptyGraceWalkDay(ymd);
  }
}

export async function saveGraceWalkDay(state: GraceWalkDayState): Promise<void> {
  try {
    await AsyncStorage.setItem(`${GRACE_WALK_DAY_PREFIX}${state.ymd}`, JSON.stringify(state));
  } catch {
    // Non-critical daily progress; never crash UI on storage errors.
  }
}

export async function loadGraceWalkKeys(): Promise<number> {
  try {
    const raw = await AsyncStorage.getItem(GRACE_WALK_KEYS_KEY);
    const n = raw ? Number(raw) : 0;
    return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0;
  } catch {
    return 0;
  }
}

export async function incrementGraceWalkKeys(delta = 1): Promise<number> {
  const cur = await loadGraceWalkKeys();
  const next = Math.max(0, cur + Math.max(0, Math.floor(delta)));
  try {
    await AsyncStorage.setItem(GRACE_WALK_KEYS_KEY, String(next));
  } catch {
    // ignore storage errors
  }
  return next;
}

export async function markGraceWalkPrayerLit(ymd: string = todayGraceYmd()): Promise<GraceWalkDayState> {
  const cur = await loadGraceWalkDay(ymd);
  if (cur.prayerLit) return cur;
  const next: GraceWalkDayState = { ...cur, prayerLit: true };
  await saveGraceWalkDay(next);
  return next;
}

export async function markGraceWalkReleaseDone(
  claimedWords: readonly string[],
  ymd: string = todayGraceYmd(),
): Promise<GraceWalkDayState> {
  const cur = await loadGraceWalkDay(ymd);
  const next: GraceWalkDayState = {
    ...cur,
    releaseDone: true,
    claimedWords: [...claimedWords],
  };
  await saveGraceWalkDay(next);
  return next;
}

export async function markGraceWalkMemoryDone(
  score: number,
  ymd: string = todayGraceYmd(),
): Promise<{ state: GraceWalkDayState; awardedKey: boolean }> {
  const cur = await loadGraceWalkDay(ymd);
  const clamped = Math.max(0, Math.min(100, Math.round(score)));
  const passed = clamped >= 80;
  const shouldAward = passed && !cur.memoryKeyAwarded;
  const next: GraceWalkDayState = {
    ...cur,
    memoryDone: cur.memoryDone || passed,
    memoryBestScore: Math.max(cur.memoryBestScore, clamped),
    memoryKeyAwarded: cur.memoryKeyAwarded || shouldAward,
  };
  await saveGraceWalkDay(next);
  if (shouldAward) {
    await incrementGraceWalkKeys(1);
  }
  return { state: next, awardedKey: shouldAward };
}

export async function markGraceWalkSealDone(ymd: string = todayGraceYmd()): Promise<GraceWalkDayState> {
  const cur = await loadGraceWalkDay(ymd);
  if (cur.sealDone) return cur;
  const next: GraceWalkDayState = { ...cur, sealDone: true };
  await saveGraceWalkDay(next);
  return next;
}

// ── Per-verse unlocked Scripture Memory level (1..4) ─────────────────────────

export async function loadMemoryUnlockedLevels(): Promise<Record<string, number>> {
  try {
    const raw = await AsyncStorage.getItem(MEMORY_LEVELS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return {};
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(parsed)) {
      const n = Number(v);
      if (Number.isFinite(n) && n >= 1 && n <= 4) out[k] = Math.floor(n);
    }
    return out;
  } catch {
    return {};
  }
}

export async function unlockMemoryLevelForRef(
  ref: string,
  level: number,
): Promise<Record<string, number>> {
  const key = normalizeRefKey(ref);
  const clamped = Math.max(1, Math.min(4, Math.floor(level)));
  const cur = await loadMemoryUnlockedLevels();
  const prev = cur[key] ?? 1;
  if (clamped <= prev) return cur;
  const next = { ...cur, [key]: clamped };
  try {
    await AsyncStorage.setItem(MEMORY_LEVELS_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  return next;
}
