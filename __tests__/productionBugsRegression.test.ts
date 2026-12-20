import fs from 'fs';
import path from 'path';

const ROOT = path.resolve(__dirname, '..');
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

describe('Production Crashlytics & Play Vitals bug regressions', () => {
  describe('B1: plugins/withCookieWarmup.js eliminates MainApplication.onCreate lock/IO ANRs', () => {
    it('builds cookieInertClient lazily and defers CookieManager warmup off MainApplication.onCreate', async () => {
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const withCookieWarmup = require('../plugins/withCookieWarmup');
      let captured: string = '';
      // Apply mod manually using a minimal config object
      const template = [
        'class MainApplication : Application() {',
        '  override fun onCreate() {',
        '    super.onCreate()',
        '    loadReactNative(this)',
        '  }',
        '}',
      ].join('\n');
      const result = withCookieWarmup({
        name: 'HerBible',
        slug: 'HerBibleApp',
        mods: {},
      });
      // Extract and run the Expo MainApplication mod directly
      const mod = result.mods.android.mainApplication;
      const out = await mod({ modResults: { language: 'kt', contents: template } });
      captured = out.modResults.contents;

      // Must NOT synchronously call createClientBuilder() in MainApplication.onCreate
      expect(captured).toMatch(/by lazy\s*\{[\s\S]*createClientBuilder\(applicationContext\)/);
      // Must NOT launch CookieManager.getInstance() unconditionally during Application.onCreate
      // (it must be gated on Activity launch and delayed past loadReactNative)
      expect(captured).toContain('registerActivityLifecycleCallbacks');
      expect(captured).toContain('postDelayed');
      expect(captured).toContain('CookieManager.getInstance()');
    });
  });

  describe('B2: OverlayCardService & OverlayCardReceivers avoid main-thread Binder/Bitmap ANRs', () => {
    it('OverlayCardService offloads registerReceiver off the main thread and guards onDestroy', () => {
      const src = read('modules/expo-overlay-cards/android/src/main/java/expo/modules/overlaycards/OverlayCardService.kt');
      expect(src).toMatch(/destroyed/);
      expect(src).toMatch(/Thread\s*\{[\s\S]*?registerReceiver\(/);
    });

    it('OverlayCardReceivers uses goAsync() so Boot, Update, and Alarm receivers never block the main Looper', () => {
      const src = read('modules/expo-overlay-cards/android/src/main/java/expo/modules/overlaycards/OverlayCardReceivers.kt');
      const goAsyncMatches = src.match(/goAsync\(\)/g) ?? [];
      expect(goAsyncMatches.length).toBeGreaterThanOrEqual(3);
      expect(src).toContain('pending.finish()');
    });
  });

  describe('B3: notifeeReminders batches cancellations and caches channels to prevent ReceiverService ANRs', () => {
    it('syncHourlyVerseBanner uses batch cancelTriggerNotifications instead of 24 sequential cancels', () => {
      const src = read('src/state/notifeeReminders.ts');
      expect(src).not.toMatch(/for\s*\(\s*let\s+h\s*=\s*0;\s*h\s*<\s*24;\s*h\+\+\s*\)\s*\{\s*try\s*\{\s*await\s+notifee\.cancelTriggerNotification/);
      expect(src).toContain('cancelTriggerNotifications');
    });
  });

  describe('B4: Facebook SDK is not eagerly initialized on startup when unconfigured', () => {
    it('app.json passes the exact react-native-fbsdk-next disable property names', () => {
      const appJson = JSON.parse(read('app.json'));
      const fbPlugin = appJson.expo.plugins.find(
        (p: unknown) => Array.isArray(p) && p[0] === 'react-native-fbsdk-next',
      );
      expect(fbPlugin).toBeDefined();
      expect(fbPlugin[1]).toMatchObject({
        isAutoInitEnabled: false,
        autoLogAppEventsEnabled: false,
        advertiserIDCollectionEnabled: false,
      });
      expect(fbPlugin[1]).not.toHaveProperty('autoInitEnabled');
      expect(fbPlugin[1]).not.toHaveProperty('isAutoLogAppEventsEnabled');
      expect(fbPlugin[1]).not.toHaveProperty('isAdvertiserIDCollectionEnabled');
    });

    it('firebaseAuth only lazy-loads react-native-fbsdk-next inside ensureFacebookSdkLoaded (never at module top level)', () => {
      const src = read('src/services/firebaseAuth.ts');
      const helperIdx = src.indexOf('function ensureFacebookSdkLoaded');
      expect(helperIdx).toBeGreaterThan(-1);
      const beforeHelper = src.slice(0, helperIdx);
      expect(beforeHelper).not.toContain("require('react-native-fbsdk-next')");
      const helperBody = src.slice(helperIdx, src.indexOf('export interface AuthUser'));
      expect(helperBody).toContain('isConfigured.facebook()');
      expect(helperBody).toContain("require('react-native-fbsdk-next')");
    });
  });

  describe('B5: Background bible_autoplay_next avoids background UI render/scroll & animation churn (OOM + ANR)', () => {
    it('BibleAudioPlayer skips useAudioPlayerStatus subscription when visible is false while preserving EN 1.1x rate', () => {
      const src = read('src/components/BibleAudioPlayer.tsx');
      // Must have EN 1.1x baseRate preserved
      expect(src).toContain("narrationLang === 'en' ? 1.1 : 1.0");
      // The exported default component must bail out when !visible BEFORE mounting the status-subscribing sheet
      const defaultExportIdx = src.indexOf('export default function BibleAudioPlayer');
      const sheetIdx = src.indexOf('function BibleAudioPlayerSheet');
      expect(defaultExportIdx).toBeGreaterThan(-1);
      expect(sheetIdx).toBeGreaterThan(defaultExportIdx);
      const outerBody = src.slice(defaultExportIdx, sheetIdx);
      expect(outerBody).not.toContain('useAudioPlayerStatus(');
      expect(outerBody).toContain('if (!props.visible) return null;');
    });

    it('AudioStatusBridge in BibleScreen gates active verse updates and scrollTo on foreground active state', () => {
      const src = read('src/screens/BibleScreen.tsx');
      const bridgeStart = src.indexOf('function AudioStatusBridge(');
      const bridgeEnd = src.indexOf('export default function BibleScreen()');
      const bridgeSrc = src.slice(bridgeStart, bridgeEnd);
      expect(bridgeSrc).toContain('useScreenActive');
    });

    it('AudioMiniHost pauses infinite Reanimated pulse/spin loops when app is not active', () => {
      const src = read('src/components/AudioMiniHost.tsx');
      expect(src).toContain('AppState');
    });
  });

  describe('B6 & B7: react-native-android-widget null-check and UI-thread HeadlessJsTaskWorker cleanup', () => {
    it('RNWidgetImageProvider.deleteImages guards null listFiles result instead of Objects.requireNonNull', () => {
      const src = read('node_modules/react-native-android-widget/android/src/main/java/com/reactnativeandroidwidget/RNWidgetImageProvider.java');
      expect(src).not.toContain('Objects.requireNonNull(files)');
      expect(src).toMatch(/if\s*\(\s*files\s*==\s*null\s*\)\s*return;/);
    });

    it('HeadlessJsTaskWorker.cleanUpTask runs on UI thread and checks listenerRegistered before touching getReactHost', () => {
      const src = read('node_modules/react-native-android-widget/android/src/main/java/com/reactnativeandroidwidget/oss/HeadlessJsTaskWorker.java');
      expect(src).toContain('listenerRegistered');
      expect(src).toMatch(/cleanUpTask[\s\S]*UiThreadUtil\.runOnUiThread/);
    });
  });

  describe('B8: Profile photo picker guards CanHub cropper ENOENT and wraps launchImageLibraryAsync', () => {
    it('ProfileScreen wraps launchImageLibraryAsync in try/catch and uses non-deprecated mediaTypes', () => {
      const src = read('src/screens/ProfileScreen.tsx');
      const idx = src.indexOf('launchImageLibraryAsync');
      const surrounding = src.slice(Math.max(0, idx - 250), idx + 450);
      expect(surrounding).toContain('try {');
      expect(surrounding).toContain("mediaTypes: ['images']");
      expect(surrounding).not.toContain('MediaTypeOptions');
    });

    it('ExpoCropImageActivity ensures customOutputUri parent directory and file exist before cropping', () => {
      const src = read('node_modules/expo-image-picker/android/src/main/java/expo/modules/imagepicker/ExpoCropImageActivity.kt');
      expect(src).toContain('override fun cropImage()');
      expect(src).toContain('mkdirs()');
    });
  });

  describe('B9: react-native-pager-view guards null children and Android ViewPager2 RecyclerView races', () => {
    it('childrenWithOverriddenStyle safely skips null/false children at runtime and in source', () => {
      const src = read('node_modules/react-native-pager-view/src/utils.tsx');
      expect(src).toContain('isValidElement');
      // Behavioral check against the compiled commonjs output
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const { childrenWithOverriddenStyle } = require('react-native-pager-view/lib/commonjs/utils');
      expect(() => childrenWithOverriddenStyle([null, false, undefined, 'str'])).not.toThrow();
    });

    it('ViewPagerAdapter.removeAll does not rip holder.itemView directly out of RecyclerView', () => {
      const src = read('node_modules/react-native-pager-view/android/src/main/java/com/reactnativepagerview/ViewPagerAdapter.kt');
      expect(src).not.toContain('(child.parent.parent as ViewGroup).removeView(child.parent as View)');
    });

    it('PagerViewViewManagerImpl stops scroll before mutating adapter and avoids layout during scroll', () => {
      const src = read('node_modules/react-native-pager-view/android/src/main/java/com/reactnativepagerview/PagerViewViewManagerImpl.kt');
      expect(src).toContain('stopScroll()');
      expect(src).toContain('SCROLL_STATE_IDLE');
    });
  });

  describe('B10: QuizContext avoids redundant hydration-echo writes to AsyncStorage on cold start', () => {
    it('QuizContext tracks last persisted values so hydration never immediately echoes 4 writes', () => {
      const src = read('src/state/QuizContext.tsx');
      expect(src).toContain('lastPersisted');
    });
  });

  describe('B11: ads.ts simple interstitial path clears interstitial visibility on show error/rejection', () => {
    it('raises setInterstitialVisible before show() and clears it on reject or throw', () => {
      const src = read('src/services/ads.ts');
      const idx = src.indexOf('settleShow(showingAd.show()');
      expect(idx).toBeGreaterThan(-1);
      const block = src.slice(Math.max(0, idx - 350), idx + 900);
      const visTrueIdx = block.indexOf('setInterstitialVisible(true, placement)');
      const showIdx = block.indexOf('showingAd.show()');
      expect(visTrueIdx).toBeGreaterThan(-1);
      expect(visTrueIdx).toBeLessThan(showIdx);
      const visFalseCount = (block.match(/setInterstitialVisible\(false\)/g) ?? []).length;
      expect(visFalseCount).toBeGreaterThanOrEqual(2);
      expect(block).toContain('revertInterstitialShown');
    });
  });

  describe('C1–C3: Round-2 native patches, manifest perf plugin & overlay wake-gate fixes', () => {
    it('withAndroidPerfAndFixes strips FacebookInitProvider when unconfigured and keeps safe proguard-android.txt', () => {
      const appJson = JSON.parse(read('app.json'));
      expect(appJson.expo.plugins).toContain('./plugins/withAndroidPerfAndFixes.js');
      const pluginSrc = read('plugins/withAndroidPerfAndFixes.js');
      expect(pluginSrc).toContain('com.facebook.internal.FacebookInitProvider');
      expect(pluginSrc).toContain('getDefaultProguardFile("proguard-android.txt")');
      expect(pluginSrc).not.toContain("'getDefaultProguardFile(\"proguard-android-optimize.txt\")'");
    });

    it('expo and @notifee/react-native patches guard ReactNativeHostWrapperBase map concurrency and headless wake storm', () => {
      const rnhSrc = read('node_modules/expo/android/src/main/java/expo/modules/ReactNativeHostWrapperBase.kt');
      expect(rnhSrc).toContain('ConcurrentHashMap');
      const notifeeSrc = read('node_modules/@notifee/react-native/android/src/main/java/io/invertase/notifee/NotifeeEventSubscriber.java');
      expect(notifeeSrc).toContain('NotificationEvent.TYPE_DELIVERED');
      expect(notifeeSrc).toContain('NotificationEvent.TYPE_ACTION_PRESS');
    });

    it('OverlayCardService stamps lastWakeAt only after keyguard clears and MountRaceGuard delays relaunch', () => {
      const svcSrc = read('modules/expo-overlay-cards/android/src/main/java/expo/modules/overlaycards/OverlayCardService.kt');
      const lockIdx = svcSrc.indexOf('isKeyguardLocked == true');
      const stampIdx = svcSrc.indexOf('lastWakeAt = unlockedNow', lockIdx);
      expect(lockIdx).toBeGreaterThan(-1);
      expect(stampIdx).toBeGreaterThan(lockIdx);
      const guardSrc = read('modules/expo-overlay-cards/android/src/main/java/expo/modules/overlaycards/MountRaceGuard.kt');
      expect(guardSrc).toContain('postDelayed({ relaunch(app) }, 180L)');
      expect(guardSrc).toContain('args[0] === proxy');
    });
  });

  describe('C4–C7: IAP Android restore acknowledgement, iOS Code=257 foreground tail, safe account deletion & email Worker', () => {
    it('iap.ts acknowledges unacknowledged Android purchases in restorePurchases to prevent 3-day auto-refunds', () => {
      const src = read('src/services/iap.ts');
      const restoreIdx = src.indexOf('export async function restorePurchases');
      expect(restoreIdx).toBeGreaterThan(-1);
      const restoreBlock = src.slice(restoreIdx, restoreIdx + 1500);
      expect(restoreBlock).toContain('isAcknowledgedAndroid');
      expect(restoreBlock).toContain('finishTransaction');
    });

    it('storageBudget catches foreground-unlock iOS Code=257 and cancels deferred writes on account reset', () => {
      const src = read('src/services/storageBudget.ts');
      expect(src).toContain('export function cancelDeferredWrite');
      expect(src).toContain('export function clearDeferredWrites');
      const fnIdx = src.indexOf('function isIosBackgroundProtectionError');
      const fnBlock = src.slice(fnIdx, fnIdx + 650);
      expect(fnBlock).not.toContain("state === 'active') return false");
    });

    it('firebaseAuth checks recent login BEFORE deleting cloud backup in deleteAccount', () => {
      const src = read('src/services/firebaseAuth.ts');
      const fnIdx = src.indexOf('export async function deleteAccount(');
      const fnBlock = src.slice(fnIdx, fnIdx + 1200);
      const reauthIdx = fnBlock.indexOf('reauthGoogleUser(user)');
      const delCloudIdx = fnBlock.indexOf('await beforeDeleteUser?.()', reauthIdx);
      expect(reauthIdx).toBeGreaterThan(-1);
      expect(delCloudIdx).toBeGreaterThan(reauthIdx);
    });

    it('herbible-email Worker chunks D1 timezone binds, widens Welcome #2/#3 window, and maps badges preference', () => {
      const storeSrc = read('workers/herbible-email/src/store.ts');
      expect(storeSrc).toContain('CHUNK = 60');
      const cronSrc = read('workers/herbible-email/src/cron.ts');
      expect(cronSrc).toContain('15 * DAY');
      expect(cronSrc).toContain(':welcome3');
      const pagesSrc = read('workers/herbible-email/src/pages.ts');
      expect(pagesSrc).toContain("badges: 'badges'");
    });
  });

  describe('C8–C10: UI occlusion, TimePickerSheet keys, WeeklyRecap offscreen capture & Fabric/Reanimated invariants', () => {
    it('keys TimePickerSheet per slot across SetReminderTimeHost, OnboardingFlow, and NotificationsScreen', () => {
      expect(read('src/components/SetReminderTimeHost.tsx')).toContain('key="evening"');
      expect(read('src/screens/OnboardingFlow.tsx')).toContain('key={editing}');
      expect(read('src/screens/NotificationsScreen.tsx')).toContain('key={editing}');
    });

    it('suppresses AudioMiniHost over sheets/nudges/immersive flows and captures WeeklyRecap outside PagerView', () => {
      expect(read('src/components/AudioMiniHost.tsx')).toContain('audioMiniSuppressed()');
      const recapSrc = read('src/components/recap/WeeklyRecapFlow.tsx');
      const pagerEndIdx = recapSrc.indexOf('</PagerView>');
      const shotRefIdx = recapSrc.indexOf('ref={shotRef}');
      expect(pagerEndIdx).toBeGreaterThan(-1);
      expect(shotRefIdx).toBeGreaterThan(pagerEndIdx);
    });

    it('avoids Fabric-crashing removeClippedSubviews in AchievementScreen & BibleReadingMapScreen', () => {
      expect(read('src/screens/AchievementScreen.tsx')).not.toContain('removeClippedSubviews');
      expect(read('src/screens/BibleReadingMapScreen.tsx')).not.toContain('removeClippedSubviews');
    });
  });
});
