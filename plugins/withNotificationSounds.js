// Expo Config Plugin: bundle Her Bible's custom reminder notification chimes
// into BOTH native builds during prebuild / EAS Build:
//   • Android → android/app/src/main/res/raw/notif_*.mp3
//   • iOS     → Xcode app target Resources (notif_*.caf)
//
// Files live in `assets/sounds/` (all Mixkit Sound Effects Free License — see
// docs/audio-licenses.md). Idempotent and safe when re-run on prebuild.
const fs = require('fs');
const path = require('path');
const { withDangerousMod, withXcodeProject } = require('@expo/config-plugins');

const SOUND_NAMES = [
  'notif_harp_gentle',
  'notif_chime_peace',
  'notif_piano_amen',
];

function withAndroidNotificationSounds(config) {
  return withDangerousMod(config, [
    'android',
    async (mod) => {
      const srcDir = path.join(mod.modRequest.projectRoot, 'assets', 'sounds');
      const rawDir = path.join(mod.modRequest.platformProjectRoot, 'app', 'src', 'main', 'res', 'raw');
      fs.mkdirSync(rawDir, { recursive: true });
      for (const name of SOUND_NAMES) {
        const src = path.join(srcDir, `${name}.mp3`);
        const dst = path.join(rawDir, `${name}.mp3`);
        if (fs.existsSync(src)) {
          fs.copyFileSync(src, dst);
        }
      }
      return mod;
    },
  ]);
}

function withIosNotificationSounds(config) {
  return withXcodeProject(config, (mod) => {
    const projectRoot = mod.modRequest.projectRoot;
    const iosRoot = mod.modRequest.platformProjectRoot;
    const projectName = mod.modRequest.projectName || 'HerBible';
    const srcDir = path.join(projectRoot, 'assets', 'sounds');
    const dstDir = path.join(iosRoot, projectName);
    fs.mkdirSync(dstDir, { recursive: true });

    const xcodeProject = mod.modResults;
    const targetUuid = xcodeProject.getFirstTarget()?.uuid;
    const groupKey = xcodeProject.findPBXGroupKey({ name: projectName }) || xcodeProject.getFirstProject().firstProject.mainGroup;

    for (const name of SOUND_NAMES) {
      const filename = `${name}.caf`;
      const src = path.join(srcDir, filename);
      const dst = path.join(dstDir, filename);
      if (!fs.existsSync(src)) continue;
      fs.copyFileSync(src, dst);
      const relPath = path.join(projectName, filename);
      if (!xcodeProject.hasFile(relPath) && !xcodeProject.hasFile(filename)) {
        xcodeProject.addResourceFile(relPath, { target: targetUuid }, groupKey);
      }
    }
    return mod;
  });
}

module.exports = function withNotificationSounds(config) {
  config = withAndroidNotificationSounds(config);
  config = withIosNotificationSounds(config);
  return config;
};
