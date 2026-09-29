import { setAudioModeAsync } from 'expo-audio';
import { isInterstitialVisible, onInterstitialVisibility } from './interstitialVisibility';

// The app's TWO audio-session modes. expo-audio's mode is global and sticky —
// a partial setAudioModeAsync REPLACES the whole mode (unlisted fields fall
// back to defaults, which silently dropped shouldPlayInBackground once) — so
// every caller goes through these two functions and nobody hand-rolls options.
//
// MIX — the app-wide default. The prayer flow runs TWO players at once
// (background music + narration, dev-guide §8b) and a devotional reader
// should let the user's podcast/music continue alongside; mixWithOthers is
// load-bearing for both. shouldPlayInBackground stays true so the flag is
// never stomped for the narration session below (prayer surfaces gate their
// own background behavior with explicit AppState pauses).
//
// NARRATION — the Bible chapter voice-reading session (owner 2026-08-24).
// doNotMix takes real audio focus: starting our narration pauses her music,
// and — the half the owner asked for — another app starting playback takes
// the focus back and expo-audio auto-pauses us (AUDIOFOCUS_LOSS on Android,
// AVAudioSession interruption on iOS). Entered when a listening session
// starts, restored to MIX when it ends (pill X / entering the prayer flow).
// Both return a never-rejecting promise. The narration caller SEQUENCES on
// it: on Android the audio focus is only requested inside play() and the
// request early-returns under MIX, so a mode flip after playback has begun
// must be followed by a compensating play() — and that play() must not run
// until the mode write has actually landed, or it still sees MIX.
//
// NEVER WHILE AN AD IS UP (2026-09-29). On iOS a mode write is a
// setCategory + setActive(true) on the one AVAudioSession the process has,
// and the Google Mobile Ads SDK is managing that same session while its video
// plays — rewriting it under the ad is what stalled the ad's player mid-play.
// A write that arrives during an interstitial waits for the CLOSED flip and
// lands then; the promise the caller sequences on resolves after that, so the
// compensating play() also lands after the ad (services/adAudio has already
// resumed what the ad paused by then).
function whenNoAdIsUp(write: () => Promise<void>): Promise<void> {
  if (!isInterstitialVisible()) return write();
  return new Promise<void>((resolve) => {
    const off = onInterstitialVisibility((up) => {
      if (up) return;
      off();
      write().then(resolve, () => resolve());
    });
  });
}

export function applyMixAudioMode(): Promise<void> {
  return whenNoAdIsUp(() => setAudioModeAsync({
    playsInSilentMode: true,
    interruptionMode: 'mixWithOthers',
    shouldPlayInBackground: true,
  }).catch(() => {}));
}

export function applyNarrationAudioMode(): Promise<void> {
  return whenNoAdIsUp(() => setAudioModeAsync({
    playsInSilentMode: true,
    interruptionMode: 'doNotMix',
    shouldPlayInBackground: true,
  }).catch(() => {}));
}
