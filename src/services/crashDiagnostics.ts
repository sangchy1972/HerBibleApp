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
import { stampCrashKey } from './firebase';

type GlobalHandler = (error: unknown, isFatal?: boolean) => void;

interface ErrorUtilsLike {
  getGlobalHandler?: () => GlobalHandler | undefined;
  setGlobalHandler?: (handler: GlobalHandler) => void;
}

const UPDATE_DEPTH = 'Maximum update depth exceeded';

let installed = false;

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
    if (previous) previous(error, isFatal);
  });
}

/** Test seam. */
export function resetCrashDiagnosticsForTests(): void {
  installed = false;
}
