import { Platform } from 'react-native';

// The ONLY way an `entering=` layout animation may reach an Animated component
// (2026-09-16, owner: 18 users crashed in a week on
// `RetryableMountingLayerException: Unable to find viewState for tag N` —
// Fabric's addViewAt handed a tag whose view was already gone, and Play
// flagged the app for bad behaviour).
//
// Reanimated implements `entering` on Fabric Android by taking over the mount
// transaction: it inserts the view, immediately re-updates it to opacity 0,
// and then drives the animation from the UI runtime while React may already
// be removing that view (software-mansion/react-native-reanimated#7493 and
// its descendants; our patches/react-native-reanimated+4.1.7.patch carries the
// backportable guards, the last fix — #9660 — is not backportable to 4.1).
// The app's `exiting=` props were removed for the same crash on 2026-09-12;
// this closes the remaining half: on Android the prop is simply not set, so
// nothing registers a layout animation and the proxy's animation paths are
// never entered. iOS keeps its entrances. Visible cost on Android: the
// wrapped view appears instead of fading/sliding in — replace the entrances
// that matter with shared-value fades (components/shared/ContentFadeIn is the
// template) rather than ever passing the prop directly.
export function safeEntering<T>(animation: T): T | undefined {
  return Platform.OS === 'android' ? undefined : animation;
}
