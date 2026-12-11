// Two Android build & startup optimizations applied during `expo prebuild`:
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
// 2. Switch release builds from `proguard-android.txt` to
//    `proguard-android-optimize.txt` in `android/app/build.gradle` (Google Play
//    Console Vitals startup/frame optimization recommendation).
const { withAndroidManifest, withAppBuildGradle } = require('expo/config-plugins');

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

function withProguardOptimize(config) {
  return withAppBuildGradle(config, (cfg) => {
    if (typeof cfg.modResults?.contents === 'string') {
      cfg.modResults.contents = cfg.modResults.contents.replace(
        /getDefaultProguardFile\(\s*(['"])proguard-android\.txt\1\s*\)/g,
        'getDefaultProguardFile("proguard-android-optimize.txt")',
      );
    }
    return cfg;
  });
}

module.exports = function withAndroidPerfAndFixes(config) {
  config = withStripDummyFacebookProvider(config);
  config = withProguardOptimize(config);
  return config;
};
