// Remote feature flags — a kill switch that needs no app update (spec §13 of
// the False Friends deck asks for one). One small JSON on the covers domain,
// read at most every 12 h, cached in AsyncStorage, FAIL-OPEN: no file, a 404,
// a parse error or no network all mean "every feature on". The file does not
// exist until the owner needs it: `config/flags.json` → `{ "falseFriends": false }`.
import AsyncStorage from '@react-native-async-storage/async-storage';

export const REMOTE_FLAGS_URL = 'https://covers.everlandapps.com/config/flags.json';
const KEY = 'remoteFlags:v1';
const AT_KEY = 'remoteFlags:at:v1';
const TTL_MS = 12 * 60 * 60_000;
const FETCH_TIMEOUT_MS = 8000;

type Flags = Record<string, boolean>;
let flags: Flags | null = null;
const subs = new Set<() => void>();

export function getRemoteFlag(name: string, fallback = true): boolean {
  const v = flags?.[name];
  return typeof v === 'boolean' ? v : fallback;
}
export function subscribeRemoteFlags(f: () => void): () => void { subs.add(f); return () => { subs.delete(f); }; }
const notify = () => subs.forEach(f => { try { f(); } catch { /* never propagate */ } });

function parse(raw: unknown): Flags | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const out: Flags = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) if (typeof v === 'boolean') out[k] = v;
  return out;
}

/** The stored copy, at once — a switched-off feature must not flash on for 9 s
 *  at every launch while the network refresh waits its turn. Never rejects. */
export async function loadCachedRemoteFlags(): Promise<void> {
  try {
    const cached = parse(JSON.parse((await AsyncStorage.getItem(KEY)) ?? 'null'));
    if (cached) { flags = cached; notify(); }
  } catch { /* fail open */ }
}

/** Refresh from the CDN when the cache is older than TTL. Never rejects. */
export async function hydrateRemoteFlags(now = Date.now()): Promise<void> {
  if (!flags) await loadCachedRemoteFlags();
  try {
    const at = Number(await AsyncStorage.getItem(AT_KEY)) || 0;
    if (now - at < TTL_MS) return;
  } catch { /* fetch anyway */ }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(REMOTE_FLAGS_URL, { signal: ctrl.signal });
    if (res.ok) {
      const next = parse(await res.json());
      if (next) {
        flags = next;
        notify();
        AsyncStorage.setItem(KEY, JSON.stringify(next)).catch(() => {});
      }
    } else if (res.status === 404) {
      flags = {}; notify();
      AsyncStorage.setItem(KEY, '{}').catch(() => {});
    }
    AsyncStorage.setItem(AT_KEY, String(now)).catch(() => {});
  } catch { /* fail open */ } finally { clearTimeout(timer); }
}

export function __resetRemoteFlagsForTest(): void { flags = null; subs.clear(); }
