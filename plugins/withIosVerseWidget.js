const fs = require('fs');
const path = require('path');
const { withEntitlementsPlist, withXcodeProject } = require('@expo/config-plugins');

// Adds the iOS Home Screen & Lock Screen WidgetKit extension
// (`HerBibleVerseWidget`) during `expo prebuild` (CNG / EAS Build).
//
// Responsibilities:
//   1. Adds `group.com.holy.bible.kjv.audio.prayer` to the main app entitlements.
//   2. Copies `widgets/ios/HerBibleVerseWidget.swift` into
//      `ios/HerBibleVerseWidget/` along with its Info.plist and entitlements.
//   3. Registers the `app_extension` target in the Xcode project (idempotently),
//      links WidgetKit + SwiftUI, and sets matching version/team/deployment info.

const WIDGET_NAME = 'HerBibleVerseWidget';
const APP_GROUP = 'group.com.holy.bible.kjv.audio.prayer';
const WIDGET_BUNDLE_ID = 'com.holy.bible.kjv.audio.prayer.VerseWidget';
const DEPLOYMENT_TARGET = '16.0';

function widgetInfoPlist(version, buildNumber) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleDevelopmentRegion</key>
  <string>$(DEVELOPMENT_LANGUAGE)</string>
  <key>CFBundleDisplayName</key>
  <string>Her Bible</string>
  <key>CFBundleExecutable</key>
  <string>$(EXECUTABLE_NAME)</string>
  <key>CFBundleIdentifier</key>
  <string>$(PRODUCT_BUNDLE_IDENTIFIER)</string>
  <key>CFBundleInfoDictionaryVersion</key>
  <string>6.0</string>
  <key>CFBundleName</key>
  <string>$(PRODUCT_NAME)</string>
  <key>CFBundlePackageType</key>
  <string>$(PRODUCT_BUNDLE_PACKAGE_TYPE)</string>
  <key>CFBundleShortVersionString</key>
  <string>$(MARKETING_VERSION)</string>
  <key>CFBundleVersion</key>
  <string>$(CURRENT_PROJECT_VERSION)</string>
  <key>NSExtension</key>
  <dict>
    <key>NSExtensionPointIdentifier</key>
    <string>com.apple.widgetkit-extension</string>
  </dict>
</dict>
</plist>
`;
}

function widgetEntitlementsPlist() {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>com.apple.security.application-groups</key>
  <array>
    <string>${APP_GROUP}</string>
  </array>
</dict>
</plist>
`;
}

function withAppGroupEntitlement(config) {
  return withEntitlementsPlist(config, (cfg) => {
    const groups = cfg.modResults['com.apple.security.application-groups'] || [];
    if (!groups.includes(APP_GROUP)) groups.push(APP_GROUP);
    cfg.modResults['com.apple.security.application-groups'] = groups;
    return cfg;
  });
}

function withWidgetXcodeTarget(config) {
  return withXcodeProject(config, (cfg) => {
    const projectRoot = cfg.modRequest.projectRoot;
    const iosRoot = cfg.modRequest.platformProjectRoot;
    const widgetDir = path.join(iosRoot, WIDGET_NAME);
    const swiftSrc = path.join(projectRoot, 'widgets', 'ios', `${WIDGET_NAME}.swift`);

    if (!fs.existsSync(swiftSrc)) {
      console.warn(`[withIosVerseWidget] Missing ${swiftSrc} — skipped.`);
      return cfg;
    }

    fs.mkdirSync(widgetDir, { recursive: true });
    fs.copyFileSync(swiftSrc, path.join(widgetDir, `${WIDGET_NAME}.swift`));
    fs.writeFileSync(
      path.join(widgetDir, 'Info.plist'),
      widgetInfoPlist(cfg.version || '1.0.0', cfg.ios?.buildNumber || '1'),
      'utf8',
    );
    fs.writeFileSync(
      path.join(widgetDir, `${WIDGET_NAME}.entitlements`),
      widgetEntitlementsPlist(),
      'utf8',
    );

    const xcodeProject = cfg.modResults;
    const marketingVersion = cfg.version || '1.0.0';
    const buildVersion = cfg.ios?.buildNumber || '1';

    // Idempotency: if the extension target already exists, refresh files and
    // sync MARKETING_VERSION / CURRENT_PROJECT_VERSION without duplicating PBX entries.
    const existingTarget = xcodeProject.pbxTargetByName(WIDGET_NAME);
    if (existingTarget) {
      const configs = xcodeProject.pbxXCBuildConfigurationSection();
      for (const entry of Object.values(configs)) {
        if (
          typeof entry === 'object' &&
          entry?.buildSettings &&
          String(entry.buildSettings.PRODUCT_BUNDLE_IDENTIFIER || '').replace(/"/g, '') === WIDGET_BUNDLE_ID
        ) {
          entry.buildSettings.MARKETING_VERSION = `"${marketingVersion}"`;
          entry.buildSettings.CURRENT_PROJECT_VERSION = `"${buildVersion}"`;
        }
      }
      return cfg;
    }

    // node-xcode's addTarget() calls addTargetDependency() internally, which
    // silently no-ops when PBXTargetDependency / PBXContainerItemProxy don't
    // exist yet (true for every single-target fresh Expo prebuild). Without
    // that dependency Xcode never builds the .appex before Copy Files runs.
    const objects = xcodeProject.hash.project.objects;
    if (!objects.PBXTargetDependency) objects.PBXTargetDependency = {};
    if (!objects.PBXContainerItemProxy) objects.PBXContainerItemProxy = {};

    const target = xcodeProject.addTarget(
      WIDGET_NAME,
      'app_extension',
      WIDGET_NAME,
      WIDGET_BUNDLE_ID,
    );

    const group = xcodeProject.addPbxGroup(
      [`${WIDGET_NAME}.swift`],
      WIDGET_NAME,
      WIDGET_NAME,
    );
    const mainGroupId = xcodeProject.getFirstProject().firstProject.mainGroup;
    xcodeProject.addToPbxGroup(group.uuid, mainGroupId);

    xcodeProject.addBuildPhase(
      [`${WIDGET_NAME}.swift`],
      'PBXSourcesBuildPhase',
      'Sources',
      target.uuid,
    );
    xcodeProject.addBuildPhase(
      [],
      'PBXResourcesBuildPhase',
      'Resources',
      target.uuid,
    );
    xcodeProject.addBuildPhase(
      ['WidgetKit.framework', 'SwiftUI.framework'],
      'PBXFrameworksBuildPhase',
      'Frameworks',
      target.uuid,
    );

    const configs = xcodeProject.pbxXCBuildConfigurationSection();
    const targetConfigListId = target.pbxNativeTarget.buildConfigurationList;
    const configList = xcodeProject.pbxXCConfigurationList()[targetConfigListId];
    const targetConfigIds = new Set(
      (configList?.buildConfigurations || []).map((c) => c.value),
    );

    // Mirror DEVELOPMENT_TEAM from the main app target if present.
    let mainDevTeam;
    const mainTarget = xcodeProject.getFirstTarget()?.firstTarget;
    if (mainTarget?.buildConfigurationList) {
      const mainList = xcodeProject.pbxXCConfigurationList()[mainTarget.buildConfigurationList];
      for (const ref of mainList?.buildConfigurations || []) {
        const team = configs[ref.value]?.buildSettings?.DEVELOPMENT_TEAM;
        if (team) { mainDevTeam = team; break; }
      }
    }

    for (const [id, entry] of Object.entries(configs)) {
      if (!targetConfigIds.has(id) || typeof entry !== 'object' || !entry.buildSettings) continue;
      Object.assign(entry.buildSettings, {
        PRODUCT_BUNDLE_IDENTIFIER: `"${WIDGET_BUNDLE_ID}"`,
        INFOPLIST_FILE: `"${WIDGET_NAME}/Info.plist"`,
        CODE_SIGN_ENTITLEMENTS: `"${WIDGET_NAME}/${WIDGET_NAME}.entitlements"`,
        MARKETING_VERSION: `"${marketingVersion}"`,
        CURRENT_PROJECT_VERSION: `"${buildVersion}"`,
        IPHONEOS_DEPLOYMENT_TARGET: DEPLOYMENT_TARGET,
        SWIFT_VERSION: '5.0',
        TARGETED_DEVICE_FAMILY: '"1,2"',
        APPLICATION_EXTENSION_API_ONLY: 'YES',
        GENERATE_INFOPLIST_FILE: 'NO',
        SKIP_INSTALL: 'YES',
        LD_RUNPATH_SEARCH_PATHS: '"$(inherited) @executable_path/Frameworks @executable_path/../../Frameworks"',
        ...(mainDevTeam ? { DEVELOPMENT_TEAM: mainDevTeam } : {}),
      });
    }

    return cfg;
  });
}

module.exports = function withIosVerseWidget(config) {
  config = withAppGroupEntitlement(config);
  config = withWidgetXcodeTarget(config);
  return config;
};
