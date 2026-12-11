// Regression tests for Dec 11, 2026 live Firebase Crashlytics + Google Play
// Vitals fixes AND First-Amen / Bible Stories ad logic fixes.
import fs from 'fs';
import path from 'path';

const ROOT = path.resolve(__dirname, '..');
const readText = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

describe('Dec 11 Crashlytics + Play Vitals root-cause regressions', () => {
  it('Crashlytics 62d5042b: cloudBackup disables Firestore LevelDB disk persistence before any doc op', async () => {
    jest.resetModules();

    const fakeApp = { name: '[DEFAULT]' };
    const fakeDb = { __memoryOnly: true };
    const initializeFirestore = jest.fn(async () => fakeDb);
    const getFirestore = jest.fn(() => fakeDb);
    const doc = jest.fn((_db: unknown, col: string, id: string) => ({ col, id }));
    const getDoc = jest.fn(async () => ({ exists: () => false, data: () => ({}) }));
    const setDoc = jest.fn(async () => {});
    const deleteDoc = jest.fn(async () => {});
    let authCb: ((u: { uid: string } | null) => void) | null = null;

    jest.doMock('react-native', () => ({
      AppState: { addEventListener: () => ({ remove: () => {} }) },
      Platform: { OS: 'ios' },
    }));
    jest.doMock('@react-native-firebase/app', () => ({
      getApp: jest.fn(() => fakeApp),
    }));
    jest.doMock('@react-native-firebase/firestore', () => ({
      initializeFirestore,
      getFirestore,
      doc,
      getDoc,
      setDoc,
      deleteDoc,
      serverTimestamp: () => 'TS',
    }));
    jest.doMock('../src/services/firebase', () => ({
      logEvent: jest.fn(),
      recordError: jest.fn(),
    }));
    jest.doMock('../src/services/firebaseAuth', () => ({
      onAuthChanged: (cb: (u: { uid: string } | null) => void) => {
        authCb = cb;
        return () => {};
      },
    }));

    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const cloudBackup = require('../src/services/cloudBackup') as typeof import('../src/services/cloudBackup');
    cloudBackup.initCloudBackup();
    authCb?.({ uid: 'uid-test-1' });
    await cloudBackup.backupNow(true);

    expect(initializeFirestore).toHaveBeenCalledTimes(1);
    expect(initializeFirestore).toHaveBeenCalledWith(fakeApp, { persistence: false });
    expect(doc).toHaveBeenCalledWith(fakeDb, 'users', 'uid-test-1');
  });

  it('Play ANR 836c6d8e: verifiedDownload inspects only the first 32 bytes via FileHandle (no bytesSync on JS thread)', async () => {
    jest.resetModules();

    let nextBytes = new Uint8Array([0x3c, 0x21, 0x44, 0x4f, 0x43, 0x54, 0x59, 0x50, 0x45]); // "<!DOCTYPE"
    const bytesSync = jest.fn(() => {
      throw new Error('bytesSync must not be called when open() is available');
    });
    const readBytes = jest.fn((n: number) => nextBytes.slice(0, n));
    const close = jest.fn();
    let tempDeleted = false;
    let movedToTarget = false;

    class MockFile {
      uri: string;
      name: string;
      exists = false;
      size = 1024;
      parentDirectory: { exists: boolean; create: () => void } = { exists: true, create: () => {} };
      constructor(parent: unknown, name: string) {
        this.name = name;
        this.uri = `file:///cache/${name}`;
        void parent;
      }
      open() {
        return { readBytes, close };
      }
      bytesSync() {
        return bytesSync();
      }
      delete() {
        tempDeleted = true;
        this.exists = false;
      }
      move(dest: MockFile) {
        movedToTarget = true;
        dest.exists = true;
      }
      static downloadFileAsync = jest.fn(async (_url: string, tmp: MockFile) => {
        tmp.exists = true;
        tmp.size = 1024;
      });
    }

    jest.doMock('expo-file-system', () => ({ File: MockFile }));

    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { downloadIfMissing } = require('../src/services/verifiedDownload') as typeof import('../src/services/verifiedDownload');

    // Case 1: HTML captive-portal error page is rejected using 32-byte header read
    const htmlTarget = new MockFile({}, 'verse.mp3');
    const htmlRes = await downloadIfMissing('https://cdn.example/verse.mp3', htmlTarget as never);
    expect(htmlRes).toBe(false);
    expect(tempDeleted).toBe(true);
    expect(bytesSync).not.toHaveBeenCalled();
    expect(readBytes).toHaveBeenCalledWith(32);
    expect(close).toHaveBeenCalledTimes(1);

    // Case 2: Valid binary MP3 header passes and moves cleanly
    nextBytes = new Uint8Array([0x49, 0x44, 0x33, 0x04, 0x00, 0x00, 0x00, 0x00]); // ID3v2
    const origFetch = global.fetch;
    global.fetch = jest.fn(async () => ({
      headers: new Map([
        ['content-type', 'audio/mpeg'],
        ['content-length', '1024'],
      ]),
    })) as unknown as typeof fetch;
    try {
      const okTarget = new MockFile({}, 'good.mp3');
      const okRes = await downloadIfMissing('https://cdn.example/good.mp3', okTarget as never);
      expect(okRes).toBe(true);
      expect(movedToTarget).toBe(true);
      expect(bytesSync).not.toHaveBeenCalled();
    } finally {
      global.fetch = origFetch;
    }
  });

  it('Play Crash a6242743: OverlayCardService and expo-audio patch enforce Android 15 FGS notification invariants', () => {
    const overlaySvc = readText('modules/expo-overlay-cards/android/src/main/java/expo/modules/overlaycards/OverlayCardService.kt');
    expect(overlaySvc).toContain('NotificationManager.IMPORTANCE_LOW');
    expect(overlaySvc).toContain('overlay_cards_service_v2');
    expect(overlaySvc).toContain('deleteNotificationChannel(LEGACY_CHANNEL_ID)');
    expect(overlaySvc).not.toContain('?: applicationInfo.icon');
    expect(overlaySvc).toContain('?: android.R.drawable.ic_popup_reminder');

    const overlayStore = readText('modules/expo-overlay-cards/android/src/main/java/expo/modules/overlaycards/OverlayCards.kt');
    expect(overlayStore).toContain('if (p.getString(KEY_CONFIG, null) == json) return');

    const expoAudioPatch = readText('patches/expo-audio+1.1.1.patch');
    expect(expoAudioPatch).toContain('if (player == null)');
    expect(expoAudioPatch).toContain('NOTIFICATION_ID = 4201');
    expect(expoAudioPatch).toContain('inSampleSize');
    expect(expoAudioPatch).toContain('createNotificationChannelIfNeeded()');
  });

  it('Ad logic invariants: zero onboarding interstitials, First-Amen unlock on Amen, and Bible Stories act & episode interstitials', () => {
    const onboarding = readText('src/screens/OnboardingFlow.tsx');
    expect(onboarding).not.toContain('maybeShowOnboardingInterstitial');
    expect(onboarding).toContain('markFirstAmenPendingIfUnset');

    const prayerFlow = readText('src/screens/PrayerFlow.tsx');
    expect(prayerFlow).toContain('markFirstAmenCompleted()');
    expect(prayerFlow).toContain('maybeShowOnboardingInterstitial()');

    const bibleStory = readText('src/screens/BibleStoryScreen.tsx');
    expect(bibleStory).toContain("maybeShowInterstitial('story_step')");
    expect(bibleStory).toContain('fireStoryEndAdOnce()');
    expect(bibleStory).not.toContain('should not pop a\n                  // mid-binge interstitial');
  });
});
