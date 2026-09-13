// Render-storm recorder — field diagnostics for React's fatal
// "Maximum update depth exceeded" (Crashlytics 77ff1260, 1.6.2 (37), Android).
//
// React throws that error from whichever state update happens to be the next
// one after fifty consecutive commits each ended with another update already
// queued. The throw site is therefore rarely the culprit — in the 1.6.2 report
// it was RN Animated's native-driver completion callback (a TouchableOpacity
// press fade ending), an innocent bystander. The storm itself has no stack.
//
// So the heaviest screens and every audio leaf call `tallyRender(name)` at the
// top of their render, and the crash handler in crashDiagnostics.ts stamps the
// components that rendered most in the last three seconds onto the crash
// report as a custom key. Next occurrence, the report names the loop.
//
// Cost: one Date.now() and an array push per render of an instrumented
// component. No hooks, no allocation beyond the ring.

const WINDOW_MS = 3000;
const RING = 64;

const rings = new Map<string, number[]>();

export function tallyRender(name: string): void {
  const now = Date.now();
  let ring = rings.get(name);
  if (!ring) { ring = []; rings.set(name, ring); }
  ring.push(now);
  if (ring.length > RING) ring.splice(0, ring.length - RING);
}

/** `Name:count` pairs for components rendered inside the window, busiest first. */
export function renderStormSummary(now: number = Date.now(), top = 6): string {
  const rows: Array<[string, number]> = [];
  rings.forEach((ring, name) => {
    let n = 0;
    for (let i = ring.length - 1; i >= 0 && now - ring[i] <= WINDOW_MS; i--) n++;
    if (n > 0) rows.push([name, n]);
  });
  rows.sort((a, b) => b[1] - a[1]);
  return rows.slice(0, top).map(([name, n]) => `${name}:${n}`).join(' ') || 'none';
}

/** Test seam. */
export function resetRenderTally(): void {
  rings.clear();
}
