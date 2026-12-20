// Regression tests for Dec 14–16, 2026 Firebase Crashlytics Android 1.10.1–1.10.2
// R8 optimization incidents verified from build-60.aab DEX disassembly:
//   1. Crashlytics f7007cd4 (424 events / 142 users): `AudioPlayer.constructor`
//      rejected with `NullPointerException` because `proguard-android-optimize.txt`
//      stripped `expo.modules.kotlin.records.Field` and compiled
//      `RecordTypeConverter.convertFromReadableMap` into `throw null`.
//   2. Crashlytics e03922fe (11 events, Android 7.0 API 24): `ImageMetaData.getColorSpace`
//      threw `NoClassDefFoundError: android.graphics.ColorSpace` because R8
//      horizontal class merging merged `ImageMetaData` into an `Object`-typed
//      holder and injected `check-cast android.graphics.ColorSpace` in
//      `EncodedImage.readImageMetaData`.
import fs from 'fs';
import path from 'path';

const ROOT = path.resolve(__dirname, '..');
const readText = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

describe('Dec 15 Android R8 / ProGuard Crashlytics regressions', () => {
  it('withAndroidPerfAndFixes enforces proguard-android.txt and never upgrades to proguard-android-optimize.txt', () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const plugin = require('../plugins/withAndroidPerfAndFixes.js');
    const safeGradle = 'proguardFiles getDefaultProguardFile("proguard-android.txt"), "proguard-rules.pro"';
    const unsafeGradle = "proguardFiles getDefaultProguardFile('proguard-android-optimize.txt'), 'proguard-rules.pro'";

    expect(plugin.normalizeProguardConfig(safeGradle)).toBe(safeGradle);
    expect(plugin.normalizeProguardConfig(unsafeGradle)).toContain('getDefaultProguardFile("proguard-android.txt")');
    expect(plugin.normalizeProguardConfig(unsafeGradle)).not.toContain('proguard-android-optimize.txt');
  });

  it('app.json extraProguardRules explicitly protects Expo Record annotations/converters and Fresco ImageMetaData', () => {
    const appJson = JSON.parse(readText('app.json'));
    const buildPropsEntry = appJson.expo.plugins.find(
      (entry: unknown) => Array.isArray(entry) && entry[0] === 'expo-build-properties',
    );
    expect(buildPropsEntry).toBeDefined();
    const androidProps = buildPropsEntry[1]?.android ?? {};
    expect(androidProps.enableProguardInReleaseBuilds).toBe(true);
    expect(androidProps.enableShrinkResourcesInReleaseBuilds).toBe(true);

    const rules = String(androidProps.extraProguardRules ?? '');
    expect(rules).toContain('-keepattributes RuntimeVisibleAnnotations');
    expect(rules).toContain('-keep @interface expo.modules.kotlin.records.** { *; }');
    expect(rules).toContain('-keep class expo.modules.kotlin.records.** { *; }');
    expect(rules).toContain('-keep class * implements expo.modules.kotlin.records.Record { *; }');
    expect(rules).toContain('-keep class com.facebook.imageutils.ImageMetaData { *; }');
  });

  it('PrayerFlow guards readUris[listenStep] before constructing an AudioSource object', () => {
    const src = readText('src/screens/PrayerFlow.tsx');
    expect(src).toContain('readUris && readUris[listenStep] ? { uri: readUris[listenStep] } : null');
  });
});
