// Android's AsyncStorage is ONE SQLite database, capped at 50 MB
// (plugins/withAsyncStorageMaxSize.js); iOS has no cap. When it is full every
// setItem rejects — and the app's progress writers (streak, read chapters,
// badges, plan days, quiz) all `.catch(() => {})`, so the failure used to be
// silent: the screen kept its in-memory value and the next cold start rolled
// the streak back to the last write that succeeded, with the cloud backup
// snapshotting the same stale rows (audit 2026-09-18). Two tools, both for
// exactly that:
//
//   • createCacheBudget — an LRU byte ledger for a RE-FETCHABLE cache (the
//     lexicon), so it can never grow past its share of the disk;
//   • setItemCritical — the progress write: on rejection it drops every
//     re-fetchable cache (lexicon, topic pages, commentary chapters), retries
//     once, and records the failure once per session. Visible in Crashlytics
//     and analytics, and self-healing.
import { AppState, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { logEvent, recordError } from './firebase';

/** Key prefixes the app may drop at any moment — every one is a CDN mirror
 *  that the next tap re-fetches. Downloaded Bible editions (`bible:ch:`) are
 *  NOT here: she chose those for offline reading. */
export const RE_FETCHABLE_PREFIXES: readonly string[] = ['lexicon:', 'topics:page:', 'topics:prefetched:', 'bible:commentary:', 'stories:'];

export async function dropReFetchableCaches(): Promise<number> {
  const keys = await AsyncStorage.getAllKeys();
  const doomed = keys.filter(k => RE_FETCHABLE_PREFIXES.some(p => k.startsWith(p)));
  if (doomed.length) await AsyncStorage.multiRemove(doomed);
  return doomed.length;
}

let reported = false;
// iOS background/locked-device Data Protection (NSCocoaErrorDomain Code=257 on
// manifest.json): writing while prewarmed, locked, or during the first ~500ms
// after unlocking (`AppState === 'active'` while iOS finishes unlocking the
// container — 81% of Crashlytics 82258065 events) fails with permission denied,
// not a full disk. Defer those writes with monotonic sequence tracking so
// later deletes/replaces are never overwritten by stale flushes.
interface DeferredEntry {
  value: string;
  seq: number;
  fgRetries: number;
}
const deferredWrites = new Map<string, DeferredEntry>();
const writeSeq = new Map<string, number>();
let deferredSub: { remove?: () => void } | null = null;
let deferredTimer: ReturnType<typeof setTimeout> | null = null;

function nextSeq(key: string): number {
  const n = (writeSeq.get(key) ?? 0) + 1;
  writeSeq.set(key, n);
  return n;
}

export function cancelDeferredWrite(key: string): void {
  nextSeq(key);
  deferredWrites.delete(key);
}

export function clearDeferredWrites(): void {
  for (const key of deferredWrites.keys()) nextSeq(key);
  deferredWrites.clear();
  if (deferredTimer) { clearTimeout(deferredTimer); deferredTimer = null; }
  deferredSub?.remove?.();
  deferredSub = null;
}

function isIosBackgroundProtectionError(e: unknown): boolean {
  if (Platform?.OS !== 'ios') return false;
  const msg = String((e as { message?: unknown } | null)?.message ?? e ?? '');
  return /NSCocoaErrorDomain.*Code=257|Code=257|Operation not permitted|don.?t have permission|couldn.?t be opened/i.test(msg);
}

function flushDeferredNow(): void {
  if (deferredWrites.size === 0) return;
  const entries = [...deferredWrites.entries()];
  deferredWrites.clear();
  if (deferredTimer) { clearTimeout(deferredTimer); deferredTimer = null; }
  deferredSub?.remove?.();
  deferredSub = null;
  for (const [k, entry] of entries) {
    if ((writeSeq.get(k) ?? 0) !== entry.seq) continue;
    void setItemCriticalInternal(k, entry.value, entry.seq, entry.fgRetries + 1);
  }
}

function scheduleDeferredFlush(): void {
  if (!deferredTimer && AppState?.currentState === 'active') {
    deferredTimer = setTimeout(() => {
      deferredTimer = null;
      if (AppState?.currentState === 'active') flushDeferredNow();
    }, 600);
  }
  if (deferredSub || typeof AppState?.addEventListener !== 'function') return;
  deferredSub = AppState.addEventListener('change', (nextState: string) => {
    if (nextState !== 'active' || deferredWrites.size === 0) return;
    flushDeferredNow();
  });
}

async function setItemCriticalInternal(key: string, value: string, seq: number, fgRetries: number): Promise<void> {
  if ((writeSeq.get(key) ?? 0) !== seq) return;
  try {
    await AsyncStorage.setItem(key, value);
    if ((writeSeq.get(key) ?? 0) === seq) deferredWrites.delete(key);
    return;
  } catch (e) {
    if ((writeSeq.get(key) ?? 0) !== seq) return;
    const isActive = AppState?.currentState === 'active';
    if (isIosBackgroundProtectionError(e) && (!isActive || fgRetries < 3)) {
      deferredWrites.set(key, { value, seq, fgRetries });
      scheduleDeferredFlush();
      return;
    }
    let dropped = -1;
    try { dropped = await dropReFetchableCaches(); } catch { /* the retry below still tells us */ }
    if ((writeSeq.get(key) ?? 0) !== seq) return;
    let recovered = false;
    try { await AsyncStorage.setItem(key, value); recovered = true; } catch { /* reported below */ }
    if (!reported) {
      reported = true;
      recordError(e, `storage write failed: ${key} (dropped ${dropped} cache rows, retry ${recovered ? 'ok' : 'failed'})`);
      try { logEvent('storage_write_failed', { key: key.slice(0, 40), dropped, recovered: recovered ? 1 : 0 }); } catch {}
    }
  }
}

/** A write that must not be lost. Never rejects. */
export async function setItemCritical(key: string, value: string): Promise<void> {
  const seq = nextSeq(key);
  await setItemCriticalInternal(key, value, seq, 0);
}

/** Rough on-disk size of a JSON string: mostly ASCII, Hebrew / Greek at 2–3
 *  bytes a glyph. A budget, not an invoice — err on the large side. */
export const approxBytes = (s: string): number => Math.ceil(s.length * 1.25);

export interface CacheBudget {
  /** Called after a row was stored. Evicts the oldest rows past the budget. */
  put(key: string, bytes: number): void;
  /** A cache hit: bump the row's recency. */
  touch(key: string): void;
  /** Wait for the queued ledger work (tests). */
  flush(): Promise<void>;
}

/**
 * An LRU byte ledger over the rows of one cache. Every write and every
 * eviction goes through one serial queue, so concurrent chapter + entry
 * writes cannot race the ledger; the ledger row itself lives under `prefix`
 * so a blanket drop of the cache drops it too. A missing ledger (first run,
 * or the blanket drop) re-seeds from the keys already under the prefix with
 * a flat size estimate, oldest-first — so rows can never escape eviction.
 */
export function createCacheBudget(prefix: string, budgetBytes: number, seedEstimateBytes = 8_000): CacheBudget {
  const ledgerKey = `${prefix}ledger:v1`;
  let entries: Map<string, number> | null = null;      // insertion order = oldest first
  let total = 0;
  let queue: Promise<void> = Promise.resolve();
  const run = (fn: () => Promise<void>) => { queue = queue.then(fn).catch(() => {}); };

  const load = async () => {
    if (entries) return;
    const e = new Map<string, number>();
    let seeded = false;
    try {
      const raw = await AsyncStorage.getItem(ledgerKey);
      const list = raw ? JSON.parse(raw) as unknown : null;
      if (Array.isArray(list)) {
        seeded = true;
        for (const row of list) {
          if (Array.isArray(row) && typeof row[0] === 'string' && typeof row[1] === 'number' && Number.isFinite(row[1])) e.set(row[0], row[1]);
        }
      }
    } catch { /* re-seed below */ }
    if (!seeded) {
      try {
        for (const k of await AsyncStorage.getAllKeys()) if (k.startsWith(prefix) && k !== ledgerKey) e.set(k, seedEstimateBytes);
      } catch { /* start empty; rows written from now on are tracked */ }
    }
    total = 0;
    for (const b of e.values()) total += b;
    entries = e;
  };

  const persist = async () => {
    if (!entries) return;
    try { await AsyncStorage.setItem(ledgerKey, JSON.stringify([...entries])); } catch { /* next put retries */ }
  };

  return {
    put(key, bytes) {
      run(async () => {
        await load();
        const e = entries as Map<string, number>;
        const prev = e.get(key);
        if (prev != null) { total -= prev; e.delete(key); }
        e.set(key, bytes);
        total += bytes;
        const doomed: string[] = [];
        for (const [k, b] of e) {
          if (total <= budgetBytes) break;
          if (k === key) continue;
          doomed.push(k);
          total -= b;
        }
        for (const k of doomed) e.delete(k);
        if (doomed.length) { try { await AsyncStorage.multiRemove(doomed); } catch { /* still untracked from here on */ } }
        await persist();
      });
    },
    touch(key) {
      run(async () => {
        await load();
        const e = entries as Map<string, number>;
        const b = e.get(key);
        if (b == null) return;
        e.delete(key);
        e.set(key, b);             // recency only; the next put persists the order
      });
    },
    flush() { return queue; },
  };
}

export function __resetStorageBudgetForTest(): void {
  reported = false;
  writeSeq.clear();
  clearDeferredWrites();
}
