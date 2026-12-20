// Regression suite for Dec 20, 2026 Firebase Crashlytics & Google Play Console
// production crash + ANR fixes (auditing live 1.10.1–1.10.3 telemetry):
//   1. Play #1 2f780611 / #6 b4b4ca57 / Crashlytics 85c581ed: Notifee native
//      SIGABRT (`cannot access an invalid/free'd bitmap here!`) in `r$a`.
//   2. Play #5 f173d0b1 / Crashlytics 1ae21884: Notifee `BadParcelableException`
//      in `NotificationModel.c` (`p.a(byte[])` + `f.a(Context)` OS upgrade wipe).
//   3. Play #6 f069dc00 / Crashlytics 87141935: Android 12–13 `SurfaceControl`
//      NPE in `ActivityThread.syncTransferSplashscreenViewTransaction`.
//   4. Crashlytics d8501a9d + Play ANR #5 4cd16fc3: `expo-notifications`
//      double-settled `PromiseImpl` crash & `NotificationsService` broadcast storm.
//   5. Play Crash 38c441ed / Crashlytics 44880a46: `react-native-pager-view`
//      `RecyclerView.recycleViewHolderInternal` attached-view crash.
//   6. Play ANR #10 cbccf474: `expo-audio` `AudioModule.runOnMain` JS-to-Main
//      `runBlocking` stall on void playback commands.
//   7. Play ANR #6 684ff47a / #9 fb2da84f: `react-native-android-widget`
//      `HeadlessJsTaskWorker` unbounded wait & leaked `ReactInstanceEventListener`.
import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFileSync } from 'child_process';

const ROOT = path.resolve(__dirname, '..');
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

describe('Dec 20 Firebase Crashlytics & Google Play Vitals fixes', () => {
  it('withNotifeeMavenRepo injects patched 202108261755 maven repo ahead of stock libs and compiles valid Java 8 overrides', () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const plugin = require('../plugins/withNotifeeMavenRepo.js');
    const sampleGradle = [
      'allprojects {',
      '  repositories {',
      '    google()',
      '    mavenCentral()',
      '  }',
      '}',
    ].join('\n');

    const patchedGradle = plugin.applyNotifeeMavenPatch(sampleGradle);
    const patchedIdx = patchedGradle.indexOf('.notifee-patched-m2');
    const stockIdx = patchedGradle.indexOf('@notifee/react-native/android/libs');
    expect(patchedIdx).toBeGreaterThan(-1);
    expect(stockIdx).toBeGreaterThan(patchedIdx);
    expect(patchedGradle).toContain(`force "app.notifee:core:${plugin.PATCHED_VERSION}"`);
    // Idempotent when applied twice
    expect(plugin.applyNotifeeMavenPatch(patchedGradle)).toBe(patchedGradle);

    // Compile the exact Java overrides against Notifee's stock classes.jar
    const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hb-notifee-dec20-'));
    try {
      const aarPath = path.join(
        ROOT,
        'node_modules/@notifee/react-native/android/libs/app/notifee/core/202108261754/core-202108261754.aar',
      );
      const aarDir = path.join(workDir, 'aar');
      fs.mkdirSync(aarDir, { recursive: true });
      execFileSync('unzip', ['-qo', aarPath, 'classes.jar', '-d', aarDir]);
      const classesJar = path.join(aarDir, 'classes.jar');

      const writeMap = (base: string, files: Record<string, string>) =>
        Object.entries(files).map(([rel, content]) => {
          const full = path.join(base, rel);
          fs.mkdirSync(path.dirname(full), { recursive: true });
          fs.writeFileSync(full, content, 'utf8');
          return full;
        });

      const stubFiles = writeMap(path.join(workDir, 'stubs-src'), plugin.PATCH_SOURCES.stubs);
      const stubOut = path.join(workDir, 'stubs-out');
      fs.mkdirSync(stubOut, { recursive: true });
      execFileSync('javac', ['-source', '8', '-target', '8', '-nowarn', '-d', stubOut, ...stubFiles]);

      const ovrFiles = writeMap(path.join(workDir, 'ovr-src'), plugin.PATCH_SOURCES.overrides);
      const ovrOut = path.join(workDir, 'ovr-out');
      fs.mkdirSync(ovrOut, { recursive: true });
      execFileSync('javac', [
        '-source',
        '8',
        '-target',
        '8',
        '-nowarn',
        '-classpath',
        `${stubOut}${path.delimiter}${classesJar}`,
        '-d',
        ovrOut,
        ...ovrFiles,
      ]);

      expect(fs.existsSync(path.join(ovrOut, 'n/o/t/i/f/e/e/f.class'))).toBe(true);
      expect(fs.existsSync(path.join(ovrOut, 'n/o/t/i/f/e/e/p.class'))).toBe(true);
      expect(fs.existsSync(path.join(ovrOut, 'n/o/t/i/f/e/e/p$a.class'))).toBe(true);
      expect(fs.existsSync(path.join(ovrOut, 'n/o/t/i/f/e/e/r$a.class'))).toBe(true);

      // Verify key safety behaviors in override sources
      expect(plugin.PATCH_SOURCES.overrides['n/o/t/i/f/e/e/r$a.java']).toContain('bitmap.copy(cfg, false)');
      expect(plugin.PATCH_SOURCES.overrides['n/o/t/i/f/e/e/r$a.java']).toContain('Bitmap.createScaledBitmap');
      expect(plugin.PATCH_SOURCES.overrides['n/o/t/i/f/e/e/p.java']).toContain('bundle.isEmpty()');
      expect(plugin.PATCH_SOURCES.overrides['n/o/t/i/f/e/e/p.java']).toContain('sentinel.putInt("type", -1)');
      expect(plugin.PATCH_SOURCES.overrides['n/o/t/i/f/e/e/f.java']).toContain('context.deleteDatabase("notifee_core_database")');
    } finally {
      fs.rmSync(workDir, { recursive: true, force: true });
    }
  });

  it('expo-splash-screen patch skips OnExitAnimationListener on Android 12–13 (API 31–33) and guards SplashScreenView.remove()', () => {
    const patch = read('patches/expo-splash-screen+31.0.13.patch');
    expect(patch).toContain('!options.fade || Build.VERSION.SDK_INT in Build.VERSION_CODES.S..Build.VERSION_CODES.TIRAMISU');
    expect(patch).toContain('(splashScreenView as SplashScreenView).remove()');
    expect(patch).toContain('catch (_: Throwable)');
  });

  it('expo-notifications patch prevents double-settled Promise crashes and bounds NotificationsService broadcast threads', () => {
    const patch = read('patches/expo-notifications+0.32.17.patch');
    expect(patch).toContain('AtomicBoolean(false)');
    expect(patch).toContain('!settled.compareAndSet(false, true)');
    expect(patch).toContain('receiverCache');
    expect(patch).toContain('notificationWorkExecutor');

    const notifCtx = read('src/state/NotificationsContext.tsx');
    expect(notifCtx).toContain("RETIRED_EXPO_IDS_CLEARED_KEY = 'notifications:retiredExpoIdsCleared:v1'");
    expect(notifCtx).toContain('clearRetiredExpoIdsOnce');
  });

  it('react-native-pager-view patch detaches removed child views and disables internal RecyclerView ItemAnimator', () => {
    const patch = read('patches/react-native-pager-view+6.9.1.patch');
    expect(patch).toContain('val child = childrenViews.removeAt(index)');
    expect(patch).toContain('itemAnimator = null');
  });

  it('expo-audio patch avoids blocking mqt_v_js via runBlocking on void playback commands', () => {
    const patch = read('patches/expo-audio+1.1.1.patch');
    expect(patch).toContain('android.os.Looper.myLooper() == android.os.Looper.getMainLooper()');
    expect(patch).toContain('appContext.mainQueue.launch');
  });

  it('react-native-android-widget patch enforces a bounded watchdog timeout and cleans up ReactInstanceEventListener', () => {
    const patch = read('patches/react-native-android-widget+0.20.3.patch');
    expect(patch).toContain('FALLBACK_WATCHDOG_MS');
    expect(patch).toContain('pendingInstanceListener');
    expect(patch).toContain('removeReactInstanceEventListener(orphanInstanceListener)');
  });
});
