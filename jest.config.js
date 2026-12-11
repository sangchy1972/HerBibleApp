// Lightweight ts-jest setup for PURE-logic unit tests (no React Native
// runtime). We deliberately scope `testMatch` to the __tests__ folder and map
// `react-native` to a tiny stub so modules that only touch PixelRatio/Dimensions
// (e.g. services/cfImage) are testable without the full RN/Expo jest preset.
module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  testMatch: ['**/__tests__/**/*.test.ts'],
  // '/.claude/' — background-task git worktrees are created INSIDE the repo at
  // .claude/worktrees/<name>; without this, every suite runs twice (the copy
  // in the worktree too) and a red edit in a parallel session fails THIS
  // tree's gate. Discovered 2026-08-22 when a run reported exactly 2x suites.
  testPathIgnorePatterns: ['/backup/', '/\\.claude/'],
  // RN injects __DEV__ at build time; services/ads.ts reads it at module scope to
  // pick test vs live ad units. Tests run outside the RN runtime, so define it.
  globals: { __DEV__: true },
  moduleNameMapper: {
    '^react-native$': '<rootDir>/test/reactNativeStub.ts',
    // MoodEmoji imports react-native-svg only for its (never-rendered in tests)
    // SVG faces; the pure exports we test don't need it.
    '^react-native-svg$': '<rootDir>/test/reactNativeSvgStub.ts',
    // expo-file-system ships as untranspiled ESM that jest can't parse, and
    // node_modules aren't transformed. Modules under test transitively import
    // it but never run its filesystem code, so a no-op stub lets the suite load.
    '^expo-file-system$': '<rootDir>/test/expoFileSystemStub.ts',
    '^expo-speech$': '<rootDir>/test/expoSpeechStub.ts',
    // services/adRevenue persists its daily accumulators; an in-memory map is
    // all the tests need and keeps them free of the native module.
    '^@react-native-async-storage/async-storage$': '<rootDir>/test/asyncStorageStub.ts',
    // constants/quizArt & constants/notificationSounds require() bundled assets
    // so offline playback works. Metro turns them into asset ids; node would try
    // to parse binary bytes as JavaScript, so tests get a plain number instead.
    '\\.(jpg|jpeg|png|gif|webp|mp3|m4a|caf|wav)$': '<rootDir>/test/assetStub.js',
  },
  transform: {
    '^.+\\.tsx?$': ['ts-jest', { tsconfig: { strict: false, esModuleInterop: true, jsx: 'react' } }],
  },
};
