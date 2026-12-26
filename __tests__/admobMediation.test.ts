// Guards the invariants in plugins/withAdMobMediation.js that actually cause
// production incidents. None of this is style — every rule here maps to a real
// failure mode we've either hit or verified in the vendor docs.
// eslint-disable-next-line @typescript-eslint/no-var-requires
const {
  ADAPTERS,
  isAndroidNextGenEnabled,
  formatAndroidDependency,
  IOS_MIN_DEPLOYMENT_TARGET,
} = require('../plugins/withAdMobMediation.js');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const appJson = require('../app.json');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const rngmaPkg = require('../node_modules/react-native-google-mobile-ads/package.json');

type Adapter = {
  key: string; label: string; enabled: boolean;
  androidDep: string; androidMavenRepos?: string[];
  iosPod: string; iosPodVersion: string; iosNeedsObjCLinkerFlag?: boolean;
  skAdNetworkIds?: string[];
};
const adapters: Adapter[] = ADAPTERS;

describe('AdMob mediation adapter table', () => {
  it('has no duplicate keys', () => {
    const keys = adapters.map(a => a.key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it.each(adapters.map(a => [a.key, a] as const))('%s: both platforms are filled in', (_k, a) => {
    expect(a.androidDep).toMatch(/^com\.google\.ads\.mediation:[a-z]+:[\d.]+$/);
    expect(a.iosPod).toMatch(/^GoogleMobileAdsMediation[A-Za-z]+$/);
    expect(a.iosPodVersion).toBeTruthy();
  });

  // A floating version (7.7.+ / ~> 7.7) is how you end up with a build that
  // works today and NoClassDefFoundErrors next month when the vendor ships an
  // adapter built against a newer GMA than the one react-native-google-mobile-ads
  // pins. Everything must be an exact pin.
  it.each(adapters.map(a => [a.key, a] as const))('%s: versions are exactly pinned', (_k, a) => {
    const androidVersion = a.androidDep.split(':')[2];
    expect(androidVersion).toMatch(/^\d+(\.\d+)*$/);
    expect(a.iosPodVersion).toMatch(/^\d+(\.\d+)*$/);
  });

  // Pangle's SDK is not on Maven Central. Enabling it without ByteDance's repo
  // is an unresolvable Gradle dependency.
  it('pangle carries its ByteDance maven repo', () => {
    const pangle = adapters.find(a => a.key === 'pangle')!;
    expect(pangle.androidMavenRepos).toEqual(
      expect.arrayContaining([expect.stringContaining('artifact.bytedance.com')]),
    );
  });

  // Only InMobi needs -ObjC; if that ever changes, the Podfile post_install hook
  // in the plugin has to be revisited.
  it('only InMobi asks for the -ObjC linker flag', () => {
    const objc = adapters.filter(a => a.iosNeedsObjCLinkerFlag).map(a => a.key);
    expect(objc).toEqual(['inmobi']);
  });

  it('every adapter declares its SKAdNetwork ids', () => {
    for (const a of adapters) {
      expect(Array.isArray(a.skAdNetworkIds)).toBe(true);
      for (const id of a.skAdNetworkIds!) expect(id).toMatch(/^[a-z0-9]+\.skadnetwork$/);
    }
  });

  // Tripwire: turning a network on ships a new ad SDK into the binary, so it has
  // to be a deliberate, reviewed change — not something that slips in. Updating
  // this list IS the review step; don't relax the assertion to make it pass.
  //
  // meta joined 2026-07-26 (bidding-only interstitial; iOS advertiser-tracking
  // flag wired in plugins/withMetaAdvertiserTracking.js).
  // inmobi joined 2026-12-20 (bidding interstitial; 11.6.0.0 for Next-Gen 1.7.0
  // and iOS GMA 13.13.0, plus R8 keep rules in app.json).
  it('exactly liftoff, inmobi, and meta are enabled', () => {
    expect(adapters.filter(a => a.enabled).map(a => a.key)).toEqual(['liftoff', 'inmobi', 'meta']);
  });

  it('enabled adapters ship verified Next-Gen 1.7.0 & CocoaPods trunk pins with R8 keep rules', () => {
    const liftoff = adapters.find(a => a.key === 'liftoff')!;
    expect(liftoff.androidDep).toBe('com.google.ads.mediation:vungle:7.8.1.0');
    expect(liftoff.iosPodVersion).toBe('7.8.0.0');

    const meta = adapters.find(a => a.key === 'meta')!;
    expect(meta.androidDep).toBe('com.google.ads.mediation:facebook:6.22.1.0');
    expect(meta.iosPodVersion).toBe('6.22.1.0');

    const inmobi = adapters.find(a => a.key === 'inmobi')!;
    expect(inmobi.androidDep).toBe('com.google.ads.mediation:inmobi:11.6.0.0');
    expect(inmobi.iosPod).toBe('GoogleMobileAdsMediationInMobi');
    expect(inmobi.iosPodVersion).toBe('11.5.0.0');
    const buildProps = appJson.expo.plugins.find((p: any) => Array.isArray(p) && p[0] === 'expo-build-properties');
    expect(buildProps[1].android.extraProguardRules).toContain('-keep class com.inmobi.** { *; }');
    expect(buildProps[1].android.extraProguardRules).toContain('-keep class com.google.ads.mediation.inmobi.** { *; }');
  });

  // Meta is bidding-only for interstitial and this app renders interstitials
  // only, so its iOS prerequisite is load-bearing: without the advertiser-
  // tracking flag Meta still fills, just non-personalised at a lower eCPM.
  it('meta ships both platforms with pinned versions', () => {
    const meta = adapters.find(a => a.key === 'meta')!;
    expect(meta.androidDep).toMatch(/^com\.google\.ads\.mediation:facebook:\d/);
    expect(meta.iosPod).toBe('GoogleMobileAdsMediationFacebook');
    expect(meta.iosPodVersion).toMatch(/^\d+\.\d+/);
  });

  it('enables Android GMA Next-Gen SDK and meets v17.5.0 dual-platform baselines in app.json', () => {
    const plugins: any[] = appJson.expo.plugins;
    const rngma = plugins.find(p => Array.isArray(p) && p[0] === 'react-native-google-mobile-ads');
    expect(rngma).toBeDefined();
    expect(rngma[1].androidSdk).toBe('nextgen');
    expect(isAndroidNextGenEnabled(appJson.expo)).toBe(true);

    const buildProps = plugins.find(p => Array.isArray(p) && p[0] === 'expo-build-properties');
    expect(buildProps).toBeDefined();
    expect(buildProps[1].android.minSdkVersion).toBeGreaterThanOrEqual(24);
    expect(parseFloat(buildProps[1].ios.deploymentTarget)).toBeGreaterThanOrEqual(15.1);
    expect(parseFloat(IOS_MIN_DEPLOYMENT_TARGET)).toBeGreaterThanOrEqual(15.1);

    // Core SDK pins from installed react-native-google-mobile-ads@17.5.0
    expect(rngmaPkg.sdkVersions.android.googleMobileAdsNextGen).toBeTruthy();
    expect(rngmaPkg.sdkVersions.ios.googleMobileAds).toMatch(/^13\.\d+/);
  });

  it('excludes classic play-services-ads artifacts from enabled Android adapters under Next-Gen', () => {
    for (const adapter of adapters.filter(a => a.enabled)) {
      const gradleBlock = formatAndroidDependency(adapter, true);
      expect(gradleBlock).toContain(adapter.androidDep);
      expect(gradleBlock).toContain("exclude group: 'com.google.android.gms', module: 'play-services-ads'");
      expect(gradleBlock).toContain("exclude group: 'com.google.android.gms', module: 'play-services-ads-lite'");
    }
  });

  it('ships the RN 0.81.5 Android compatibility patch for react-native-google-mobile-ads', () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const fs = require('fs');
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const path = require('path');
    const patchPath = path.join(
      __dirname,
      '..',
      'patches',
      `react-native-google-mobile-ads+${rngmaPkg.version}.patch`,
    );
    expect(fs.existsSync(patchPath)).toBe(true);
    const body = fs.readFileSync(patchPath, 'utf8');
    expect(body).toContain('getEventDispatcherForReactTag');
    expect(body).toContain('?: "unknown"');
  });
});
