// Regression tests for the photo-first silky launch splash (Dec 19, 2026):
// - Opens straight onto the scenic photo (with native SplashScreen cross-fade)
//   whenever the local/bundled image decodes within PHOTO_READY_GRACE_MS.
// - Falls back to the pink brand flow ONLY when the image isn't ready in time
//   or fails to decode.
// - Preserves resume bail-out ordering (REPLAY_AD_DELAY_MS > REPLAY_BAIL_BEAT_MS).
import fs from 'fs';
import path from 'path';

const ROOT = path.resolve(__dirname, '..');
const readText = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

describe('Photo-first silky LoadingOverlay & SplashScreen hand-off', () => {
  it('LoadingOverlay mounts ImageBackground immediately with fadeDuration=0 and skips pink stage when onLoad fires in time', () => {
    const src = readText('src/components/LoadingOverlay.tsx');
    expect(src).toContain('peekCachedRotationSync()');
    expect(src).toContain('PHOTO_READY_GRACE_MS');
    expect(src).toContain('fadeDuration={0}');
    expect(src).toContain('onLoad={handlePhotoLoad}');
    expect(src).toContain('onError={handlePhotoError}');
    // Photo layer stays mounted whenever !imgBroken (not gated on phase==='content')
    expect(src).toContain('const showPhotoLayer = !imgBroken;');
    // Instant photo mode sets phase='content' & signals native splash ready without BRAND_MIN_MS wait
    expect(src).toContain("setVisualMode('photo');");
    expect(src).toContain("setPhase('content');");
    expect(src).toContain('signalVisualReady();');
    // Pink fallback still exists for slow/broken image cases
    expect(src).toContain("setVisualMode('pink');");
    expect(src).toContain('if (visualMode !== \'pink\') return;');
  });

  it('LoadingOverlay guarantees resume ad delay stays strictly after notification bail-out beat', () => {
    const src = readText('src/components/LoadingOverlay.tsx');
    expect(src).toContain('const REPLAY_AD_DELAY_MS = Math.max(RISE_MS, REPLAY_BAIL_BEAT_MS + 120);');
    expect(src).toContain('resume ? REPLAY_AD_DELAY_MS : LAUNCH_AD_DELAY_MS');
  });

  it('App.tsx wires expo-splash-screen fade hand-off with bounded cold-start safety caps', () => {
    const app = readText('App.tsx');
    expect(app).toContain("import * as SplashScreen from 'expo-splash-screen'");
    expect(app).toContain('SplashScreen.setOptions({ duration: 240, fade: true })');
    expect(app).toContain('SplashScreen.preventAutoHideAsync()');
    expect(app).toContain('SplashScreen.hideAsync()');
    expect(app).toContain('onVisualReady={hideNativeSplash}');
    expect(app).toContain('setTimeout(hideNativeSplash, 220)');
    expect(app).toContain('setTimeout(hideNativeSplash, 1800)');
  });

  it('loadingCache.peekCachedRotationSync reads .next-rot synchronously and preserves it in pruneExcept', () => {
    const cacheSrc = readText('src/services/loadingCache.ts');
    expect(cacheSrc).toContain('export function peekCachedRotationSync()');
    expect(cacheSrc).toContain("const NEXT_ROT_FILE = '.next-rot'");
    expect(cacheSrc).toContain('pruneExcept(new Set([cur, next, NEXT_ROT_FILE]))');
    expect(cacheSrc).toContain('writeNextRotMarker(n + 1)');
  });
});
