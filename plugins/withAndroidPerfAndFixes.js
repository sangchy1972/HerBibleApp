// Two Android build & startup safeguards applied during `expo prebuild`:
//
// 1. Remove `com.facebook.internal.FacebookInitProvider` from AndroidManifest
//    while `react-native-fbsdk-next` is configured with the placeholder
//    `appID = "0000000000000000"`. Even with `AutoInitEnabled=false`,
//    `facebook-core` merges `FacebookInitProvider` into the manifest, which
//    Android instantiates synchronously on the main thread BEFORE
//    `Application.onCreate()` on every cold launch, alarm, Notifee event, and
//    widget broadcast wake. Removing the provider via `tools:node="remove"`
//    eliminates that zero-value main-thread stall; if a real Facebook App ID
//    is ever configured in `app.json`, this plugin automatically leaves the
//    provider intact.
//
// 2. Enforce `proguard-android.txt` (Expo SDK 54 / RN 0.81 default) rather than
//    `proguard-android-optimize.txt` in `android/app/build.gradle`.
//    Switching to `proguard-android-optimize.txt` in v1.10.1 removed
//    `-dontoptimize` and caused two live production crashes in v1.10.1–1.10.2
//    (verified by disassembling build-60.aab DEX):
//      - Crashlytics f7007cd4 (424 events / 142 users): R8 stripped Expo's
//        `expo.modules.kotlin.records.Field` annotation and compiled
//        `RecordTypeConverter.convertFromReadableMap` into `throw null`
//        (`NullPointerException`), crashing `PrayerFlow`'s `useAudioPlayer`
//        and every JS→Kotlin Expo Record call into `root_boundary`.
//      - Crashlytics e03922fe (11 events, Android 7.0 API 24): R8 horizontal
//        class merging merged Fresco's `ImageMetaData` into a generic `Object`
//        holder and injected `check-cast android.graphics.ColorSpace` inside
//        `EncodedImage.readImageMetaData`, throwing `NoClassDefFoundError` on
//        API 24–25 where `ColorSpace` (API 26+) does not exist.
//    `enableProguardInReleaseBuilds: true` + `enableShrinkResourcesInReleaseBuilds: true`
//    with `proguard-android.txt` still run full R8 code & resource shrinking
//    without those destructive bytecode transforms.
const { withAndroidManifest, withAppBuildGradle, withGradleProperties } = require('expo/config-plugins');

const FB_INIT_PROVIDER = 'com.facebook.internal.FacebookInitProvider';
const DUMMY_FB_APP_ID = '0000000000000000';

function hasRealFacebookAppId(config) {
  const plugins = config?.plugins ?? [];
  for (const entry of plugins) {
    if (Array.isArray(entry) && entry[0] === 'react-native-fbsdk-next') {
      const appId = String(entry[1]?.appID ?? '').trim();
      return Boolean(appId && appId !== DUMMY_FB_APP_ID && !/^0+$/.test(appId));
    }
  }
  return false;
}

function withStripDummyFacebookProvider(config) {
  return withAndroidManifest(config, (cfg) => {
    if (hasRealFacebookAppId(cfg)) return cfg;
    const manifest = cfg.modResults.manifest;
    manifest.$ = manifest.$ ?? {};
    if (!manifest.$['xmlns:tools']) {
      manifest.$['xmlns:tools'] = 'http://schemas.android.com/tools';
    }
    const app = manifest.application?.[0];
    if (!app) return cfg;
    app.provider = app.provider ?? [];
    let existing = app.provider.find((p) => p?.$?.['android:name'] === FB_INIT_PROVIDER);
    if (!existing) {
      existing = { $: { 'android:name': FB_INIT_PROVIDER } };
      app.provider.push(existing);
    }
    existing.$['tools:node'] = 'remove';
    return cfg;
  });
}

function normalizeProguardConfig(contents) {
  if (typeof contents !== 'string') return contents;
  return contents.replace(
    /getDefaultProguardFile\(\s*(['"])proguard-android-optimize\.txt\1\s*\)/g,
    'getDefaultProguardFile("proguard-android.txt")',
  );
}

function withSafeProguardConfig(config) {
  return withAppBuildGradle(config, (cfg) => {
    if (typeof cfg.modResults?.contents === 'string') {
      cfg.modResults.contents = normalizeProguardConfig(cfg.modResults.contents);
    }
    return cfg;
  });
}

// Default Expo `gradle.properties` caps JVM heap at 2 GiB, which triggers
// `R8: java.lang.OutOfMemoryError: Java heap space` on `:app:minifyReleaseWithR8`.
function withGradleHeapSize(config) {
  return withGradleProperties(config, (cfg) => {
    const target = '-Xmx4096m -XX:MaxMetaspaceSize=1024m';
    const existing = cfg.modResults.find((p) => p.type === 'property' && p.key === 'org.gradle.jvmargs');
    if (existing) {
      existing.value = target;
    } else {
      cfg.modResults.push({ type: 'property', key: 'org.gradle.jvmargs', value: target });
    }
    return cfg;
  });
}

function withAndroidPerfAndFixes(config) {
  config = withStripDummyFacebookProvider(config);
  config = withSafeProguardConfig(config);
  config = withGradleHeapSize(config);
  return config;
}

withAndroidPerfAndFixes.normalizeProguardConfig = normalizeProguardConfig;

module.exports = withAndroidPerfAndFixes;
