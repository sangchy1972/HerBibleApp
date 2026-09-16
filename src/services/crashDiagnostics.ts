// Stamps context onto a fatal JS error BEFORE React Native reports it.
//
// Installed once at startup (index.ts). Wraps RN's global error handler: for
// the errors whose stack cannot name the culprit — React's update-depth guard
// is the one we have shipped — it writes Crashlytics custom keys (which land
// on the very crash report that follows, because the key write and the fatal
// report queue on the same native-modules thread in order) and then hands the
// error to the original handler untouched. Diagnostics never swallow, delay
// or rethrow; every line is guarded.

import { renderStormSummary } from './renderStorm';
import { stampCrashKey, recordError } from './firebase';

type GlobalHandler = (error: unknown, isFatal?: boolean) => void;

interface ErrorUtilsLike {
  getGlobalHandler?: () => GlobalHandler | undefined;
  setGlobalHandler?: (handler: GlobalHandler) => void;
}

const UPDATE_DEPTH = 'Maximum update depth exceeded';

let installed = false;

// ── JS-fatal recovery (owner 2026-09-16: "no more of this") ─────────────────
// A JS error that escapes every try/catch (an event handler, a timer, a
// commit-time loop like the update-depth one) reaches RN's global handler as
// FATAL, and RN's default handler kills the process — a crash on Play's
// scoreboard and a dead app in her hand, for a state a fresh mount would have
// recovered from. Now the handler records the error to Crashlytics (non-fatal,
// full stack, key `js_fatal_recovered`) and asks App to remount its tree
// (`setFatalRecovery`), and only lets the default handler crash the process
// when recovery cannot work: in __DEV__ (the red box is the point there),
// when no recovery is registered, when two recoveries already ran inside a
// minute (a boot loop must fail loudly, not spin), or when the remounted tree
// does not report back within the watchdog (`ackRecovery` from a component
// inside the keyed tree) — React itself may be wedged, and a frozen app is
// worse than an honest crash.
const RECOVERY_BUDGET = 2;
const RECOVERY_WINDOW_MS = 60_000;
const RECOVERY_ACK_MS = 4_000;
let recover: (() => void) | null = null;
let recoveries: number[] = [];
let pendingAck: (() => void) | null = null;

export function setFatalRecovery(fn: (() => void) | null): void { recover = fn; }

/** Called by a component inside the remounted tree once it renders. */
export function ackRecovery(): void {
  if (pendingAck) { const f = pendingAck; pendingAck = null; f(); }
}

// jest sets __DEV__ = true globally (services/ads.ts reads it at module
// scope), so the tests pin the gate explicitly through the seam below.
let devOverride: boolean | null = null;
function isDev(): boolean {
  if (devOverride !== null) return devOverride;
  return typeof __DEV__ !== 'undefined' && !!__DEV__;
}
/** Test seam: pretend to be (or not be) a dev build. */
export function setDevOverrideForTests(v: boolean | null): void { devOverride = v; }

/** May this fatal be recovered right now? (budget: 2 per minute) */
export function canRecover(now: number = Date.now()): boolean {
  if (!recover || isDev()) return false;
  recoveries = recoveries.filter(t => now - t < RECOVERY_WINDOW_MS);
  return recoveries.length < RECOVERY_BUDGET;
}

function tryRecover(error: unknown, previous: GlobalHandler | undefined, now: number): boolean {
  if (!canRecover(now)) return false;
  recoveries.push(now);
  const message = String((error as { message?: unknown } | null)?.message ?? error ?? '').slice(0, 140);
  try { stampCrashKey('js_fatal_recovered', message); } catch { /* diagnostics never block */ }
  try { recordError(error, 'js_fatal_recovered'); } catch { /* same */ }
  // The watchdog: if nothing inside the new tree renders, React is wedged and
  // the original fatal goes to the default handler after all.
  const watchdog = setTimeout(() => { pendingAck = null; if (previous) previous(error, true); }, RECOVERY_ACK_MS);
  pendingAck = () => clearTimeout(watchdog);
  try { recover!(); } catch { clearTimeout(watchdog); pendingAck = null; return false; }
  return true;
}

export function describeForCrash(error: unknown): Array<[string, string]> {
  const message = String((error as { message?: unknown } | null)?.message ?? error ?? '');
  if (message.includes(UPDATE_DEPTH)) {
    return [['render_storm_3s', renderStormSummary()]];
  }
  return [];
}

export function installCrashDiagnostics(errorUtils?: ErrorUtilsLike): void {
  if (installed) return;
  const utils = errorUtils ?? ((globalThis as { ErrorUtils?: ErrorUtilsLike }).ErrorUtils);
  if (!utils?.getGlobalHandler || !utils.setGlobalHandler) return;
  const previous = utils.getGlobalHandler();
  installed = true;
  utils.setGlobalHandler((error, isFatal) => {
    try {
      for (const [key, value] of describeForCrash(error)) stampCrashKey(key, value);
    } catch { /* diagnostics must never mask the original error */ }
    if (isFatal && tryRecover(error, previous, Date.now())) return;
    if (previous) previous(error, isFatal);
  });
}

/** Test seam. */
export function resetCrashDiagnosticsForTests(): void {
  installed = false;
  recover = null;
  recoveries = [];
  devOverride = null;
  if (pendingAck) { pendingAck(); pendingAck = null; }
}
