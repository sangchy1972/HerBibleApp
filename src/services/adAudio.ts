import { useEffect, useRef } from 'react';
import { onInterstitialVisibility } from './interstitialVisibility';

// The app's sound steps aside for an interstitial (owner 2026-09-29: "ads
// freeze halfway on iOS" / "the ad plays muted while the narration reads").
//
// Two players in one process share ONE AVAudioSession on iOS. The Google
// Mobile Ads SDK manages that session during a video ad (GADAudioVideoManager:
// Ambient while its videos are muted, SoloAmbient once one is unmuted), and
// expo-audio re-configures it on every mode write and every play/pause of
// ours (setCategory + setActive). Until now the chapter narration and the
// prayer music kept playing UNDER the ad, so the session was rewritten out
// from under the ad's own player whenever a clip ended, a chapter advanced or
// a mode flip landed — and the ad's video stalled. On Android the interstitial
// is its own Activity; the chapter narration is meant to keep playing in the
// background (lock-screen listening), so it kept playing under the ad too.
//
// Every screen that owns a player registers a pause/resume pair. When the
// shared visible flag rises the pausers run (each says whether it actually
// paused something); when it drops, only those resume. The audio MODE is
// never written while an ad is up either — services/audioSession defers.

interface AdAudioReg {
  /** Pause your sound; return true if something was playing (it will be resumed). */
  pause: () => boolean;
  resume: () => void;
}

const regs = new Set<AdAudioReg>();
const pausedByAd = new Set<AdAudioReg>();
let installed = false;

function install(): void {
  if (installed) return;
  installed = true;
  onInterstitialVisibility((up) => {
    if (up) {
      for (const r of regs) {
        try { if (r.pause()) pausedByAd.add(r); } catch { /* a released player is nothing to pause */ }
      }
    } else {
      const toResume = [...pausedByAd];
      pausedByAd.clear();
      for (const r of toResume) {
        try { r.resume(); } catch { /* released meanwhile — nothing to resume */ }
      }
    }
  });
}

/** Register a player's pause/resume pair; returns the unregister. */
export function registerAdAudio(reg: AdAudioReg): () => void {
  install();
  regs.add(reg);
  return () => { regs.delete(reg); pausedByAd.delete(reg); };
}

/** The hook form for screens — the latest closures always win, one
 *  registration for the component's lifetime. */
export function useAdAudioPause(pause: () => boolean, resume: () => void): void {
  const latest = useRef({ pause, resume });
  latest.current = { pause, resume };
  useEffect(
    () => registerAdAudio({ pause: () => latest.current.pause(), resume: () => latest.current.resume() }),
    [],
  );
}

/** How many registrations were paused by the ad that is up (tests / diagnostics). */
export function pausedByAdCount(): number { return pausedByAd.size; }

export function __resetAdAudioForTest(): void {
  regs.clear();
  pausedByAd.clear();
}
