import {
  setNarrationPlaying, setNarrationAdvancing, isNarrationPlaying, noteNarrationStopped, narrationStopGen,
  __resetNarrationStateForTest,
} from '../src/services/narrationState';

// The "is she listening?" flag that vetoes the launch replay: an autoplay
// crossing (old chapter ended, next one probing) is still a listening session.
beforeEach(() => __resetNarrationStateForTest());

it('playing or advancing both read as listening; neither → not', () => {
  expect(isNarrationPlaying()).toBe(false);
  setNarrationPlaying(true); expect(isNarrationPlaying()).toBe(true);
  setNarrationPlaying(false); expect(isNarrationPlaying()).toBe(false);
  setNarrationAdvancing(true); expect(isNarrationPlaying()).toBe(true);
  setNarrationAdvancing(false); expect(isNarrationPlaying()).toBe(false);
});

it('the stop generation only moves on an explicit stop', () => {
  const g = narrationStopGen();
  setNarrationPlaying(false);
  expect(narrationStopGen()).toBe(g);
  noteNarrationStopped();
  expect(narrationStopGen()).toBe(g + 1);
});
