// "Is Bible narration playing right now?" — one process-wide flag, stamped by
// BibleScreen's status bridge (the only narration that outlives its screen and
// keeps playing in the background). Read by services/launchReplay: a return
// after 15 minutes away must not replay the loading screen — nor land an
// interstitial — on top of a listening session she never left (she locked the
// phone, the narration carried on, she unlocked to check the verse).
let playing = false;
// An autoplay crossing: the old chapter has ended and the next is being
// probed / loaded (100 ms – 1.5 s). Still a listening session — a return that
// lands in that gap must not replay the launch screen over it.
let advancing = false;
export function setNarrationPlaying(v: boolean): void { playing = v; }
export function setNarrationAdvancing(v: boolean): void { advancing = v; }
export function isNarrationPlaying(): boolean { return playing || advancing; }
export function __resetNarrationStateForTest(): void { playing = false; advancing = false; }

// Bumped by AudioMiniContext.stopNarration (the pill's X). An autoplay advance
// that was mid-probe when she stopped the session compares generations and
// stands down instead of restarting narration she just ended.
let stopGen = 0;
export function noteNarrationStopped(): void { stopGen += 1; }
export function narrationStopGen(): number { return stopGen; }
