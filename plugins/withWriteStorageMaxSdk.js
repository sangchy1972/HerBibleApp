// WRITE_EXTERNAL_STORAGE, capped at API 32 (owner 2026-09-24).
//
// expo-media-library's saveToLibraryAsync calls requireSystemPermissions()
// (MediaLibraryModule.kt): on Android 10–12 (API 29–32) that means "is
// WRITE_EXTERNAL_STORAGE granted?", and a permission that is not declared can
// never be granted — so since e09bee5 stripped it (blockedPermissions) every
// "Save to gallery" on those versions threw PermissionsException, while
// Android 13+ (where the check is skipped) worked and hid the break. The
// library's own manifest declares the permission without maxSdkVersion; this
// re-declares it with android:maxSdkVersion="32", so Android 13+ devices —
// where it is meaningless anyway — never see it, and Play lists it only for
// the versions that need it. The runtime request lives in
// services/cardShare.ensureGalleryWriteAccess (write-only, API < 33).
// READ_EXTERNAL_STORAGE / READ_MEDIA_* stay blocked: a Bible app has no
// broad-read case under Play's Photo & Video Permissions policy.
const { withAndroidManifest } = require('expo/config-plugins');

const NAME = 'android.permission.WRITE_EXTERNAL_STORAGE';

module.exports = function withWriteStorageMaxSdk(config) {
  return withAndroidManifest(config, (cfg) => {
    const manifest = cfg.modResults.manifest;
    manifest['uses-permission'] = manifest['uses-permission'] ?? [];
    let entry = manifest['uses-permission'].find((p) => p?.$?.['android:name'] === NAME);
    if (!entry) {
      entry = { $: { 'android:name': NAME } };
      manifest['uses-permission'].push(entry);
    }
    entry.$['android:maxSdkVersion'] = '32';
    delete entry.$['tools:node'];
    return cfg;
  });
};
