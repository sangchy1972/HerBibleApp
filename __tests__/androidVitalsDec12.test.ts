import fs from 'fs';
import path from 'path';

const read = (rel: string) => fs.readFileSync(path.resolve(__dirname, '..', rel), 'utf8');

describe('Android Vitals ANR & Cold/Warm/Hot Start hardening (Dec 12 Play Console audit)', () => {
  test('App.tsx keeps 1.13MB secondary fonts out of blocking useFonts and loads them post-Frame-1', () => {
    const app = read('App.tsx');
    const blockingMatch = app.match(/const \[fontsLoaded\] = useFonts\(\{[\s\S]*?\}\);/);
    expect(blockingMatch).not.toBeNull();
    const blockingBlock = blockingMatch![0];
    expect(blockingBlock).not.toContain('SourceSerif4Variable-Roman');
    expect(blockingBlock).not.toContain('SourceSerif4Variable-Italic');
    expect(blockingBlock).not.toContain('Inter_400Regular');

    expect(app).toContain('loadFontsAsync({');
    expect(app).toContain("'SourceSerif4Variable-Roman':");
    expect(app).toContain("'SourceSerif4Variable-Italic':");
    expect(app).toContain('Inter_400Regular:');
  });

  test('useScreenActive pauses tab animations while LoadingOverlay covers the screen', () => {
    const src = read('src/hooks/useScreenActive.ts');
    expect(src).toContain('isLaunchOverlayUp');
    expect(src).toContain('onPromptSurfaceChange');
    expect(src).toContain('return focused && appActive && !overlayUp;');
  });

  test('Home / Plan / Profile surfaces avoid standing infinite 60fps Reanimated Fabric loops on Android', () => {
    expect(read('src/screens/PrayerScreen.tsx')).toContain("Platform.OS === 'android' ? 5 : -1");
    expect(read('src/components/home/WeekFireStrip.tsx')).toContain("Platform.OS !== 'android'");
    expect(read('src/components/shared/DayCircle.tsx')).toContain("Platform.OS !== 'android'");
    expect(read('src/components/shared/FireFlame.tsx')).toContain("Platform.OS !== 'android'");
    expect(read('src/components/PlanCover.tsx')).toContain("Platform.OS !== 'android'");
    expect(read('src/components/BadgeIcon.tsx')).toContain("Platform.OS === 'android' ? sweepOnce : withRepeat(sweepOnce, -1, false)");
    expect(read('src/components/shared/CelebrationMotion.tsx')).toContain("clamped >= 100 && Platform.OS !== 'android'");
  });

  test('NotificationsContext defers cold-start and foreground-resume Binder IPC past Frame 1', () => {
    const src = read('src/state/NotificationsContext.tsx');
    const interactionCount = (src.match(/InteractionManager\.runAfterInteractions/g) ?? []).length;
    expect(interactionCount).toBeGreaterThanOrEqual(6);
    expect(src).toContain('initialScheduleDoneRef');
    expect(src).toContain('initialStreakSyncDoneRef');
  });

  test('Quiz, ReadChapters, and FalseFriends batch cold-start storage reads via AsyncStorage.multiGet', () => {
    expect(read('src/state/QuizContext.tsx')).toContain('AsyncStorage.multiGet');
    expect(read('src/state/QuizContext.tsx')).toContain('initialBankLoadRef');
    expect(read('src/state/ReadChaptersContext.tsx')).toContain('AsyncStorage.multiGet');
    expect(read('src/state/FalseFriendsContext.tsx')).toContain('AsyncStorage.multiGet');
  });

  test('Foreground resume handlers stagger non-UI work and PrayerBackgrounds strips retired art-* entries', () => {
    expect(read('src/state/StoriesContext.tsx')).toContain('resumeTask = InteractionManager.runAfterInteractions');
    expect(read('src/components/OverlayCardsSync.tsx')).toContain('resumeTask = InteractionManager.runAfterInteractions');
    const bgSrc = read('src/state/PrayerBackgroundsContext.tsx');
    expect(bgSrc).toContain('stripRetiredCartoons');
    expect(bgSrc).toContain("headers: { 'Cache-Control': 'no-cache', Pragma: 'no-cache' }");
    expect(bgSrc).toContain('MANIFEST_REVALIDATE_MS');
  });

  test('app.json widens Android widget background wake period to 12h to reduce headless MainApplication.onCreate wakes', () => {
    const appJson = JSON.parse(read('app.json'));
    const widgetPlugin = appJson.expo.plugins.find(
      (p: unknown) => Array.isArray(p) && p[0] === 'react-native-android-widget',
    );
    expect(widgetPlugin).toBeTruthy();
    for (const w of widgetPlugin[1].widgets) {
      expect(w.updatePeriodMillis).toBeGreaterThanOrEqual(43200000);
    }
  });
});
