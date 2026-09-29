jest.mock('expo-audio', () => ({ setAudioModeAsync: jest.fn(() => Promise.resolve()) }));

import { setAudioModeAsync } from 'expo-audio';
import { registerAdAudio, pausedByAdCount, __resetAdAudioForTest } from '../adAudio';
import { applyMixAudioMode, applyNarrationAudioMode } from '../audioSession';
import { setInterstitialVisible } from '../interstitialVisibility';

// Microtasks only — the fake timers would swallow a setImmediate.
const flush = () => Promise.resolve().then(() => Promise.resolve()).then(() => Promise.resolve());

describe('adAudio — the app pauses its sound for an interstitial', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    __resetAdAudioForTest();
    setInterstitialVisible(false);
    (setAudioModeAsync as jest.Mock).mockClear();
  });
  afterEach(() => { setInterstitialVisible(false); jest.useRealTimers(); });

  it('pauses every registrant when the ad opens and resumes only the ones that were playing', () => {
    const playing = { pause: jest.fn(() => true), resume: jest.fn() };
    const idle = { pause: jest.fn(() => false), resume: jest.fn() };
    registerAdAudio(playing);
    registerAdAudio(idle);

    setInterstitialVisible(true, 'test');
    expect(playing.pause).toHaveBeenCalledTimes(1);
    expect(idle.pause).toHaveBeenCalledTimes(1);
    expect(pausedByAdCount()).toBe(1);

    setInterstitialVisible(false);
    expect(playing.resume).toHaveBeenCalledTimes(1);
    expect(idle.resume).not.toHaveBeenCalled();
    expect(pausedByAdCount()).toBe(0);
  });

  it('a registrant that unmounts under the ad is not resumed', () => {
    const reg = { pause: jest.fn(() => true), resume: jest.fn() };
    const off = registerAdAudio(reg);
    setInterstitialVisible(true, 'test');
    off();
    setInterstitialVisible(false);
    expect(reg.resume).not.toHaveBeenCalled();
  });

  it('a throwing pauser (released player) never breaks the others', () => {
    const broken = { pause: () => { throw new Error('released'); }, resume: jest.fn() };
    const fine = { pause: jest.fn(() => true), resume: jest.fn() };
    registerAdAudio(broken);
    registerAdAudio(fine);
    setInterstitialVisible(true, 'test');
    setInterstitialVisible(false);
    expect(fine.resume).toHaveBeenCalledTimes(1);
    expect(broken.resume).not.toHaveBeenCalled();
  });

  it('the 45 s stuck watchdog still resumes what the ad paused', () => {
    const reg = { pause: jest.fn(() => true), resume: jest.fn() };
    registerAdAudio(reg);
    setInterstitialVisible(true, 'test');
    jest.advanceTimersByTime(45_000);
    expect(reg.resume).toHaveBeenCalledTimes(1);
  });
});

describe('audioSession — no mode write lands while an ad is up', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    __resetAdAudioForTest();
    setInterstitialVisible(false);
    (setAudioModeAsync as jest.Mock).mockClear();
  });
  afterEach(() => { setInterstitialVisible(false); jest.useRealTimers(); });

  it('writes immediately when no ad is up', async () => {
    await applyNarrationAudioMode();
    expect(setAudioModeAsync).toHaveBeenCalledWith(expect.objectContaining({ interruptionMode: 'doNotMix' }));
  });

  it('defers the write to the close and resolves the caller after it', async () => {
    setInterstitialVisible(true, 'test');
    let settled = false;
    const p = applyMixAudioMode().then(() => { settled = true; });
    await flush();
    expect(setAudioModeAsync).not.toHaveBeenCalled();
    expect(settled).toBe(false);

    setInterstitialVisible(false);
    await p;
    expect(setAudioModeAsync).toHaveBeenCalledTimes(1);
    expect(setAudioModeAsync).toHaveBeenCalledWith(expect.objectContaining({ interruptionMode: 'mixWithOthers' }));
    expect(settled).toBe(true);
  });

  it('the resume path of a registrant may write the mode: the flag is already down when it runs', () => {
    const reg = {
      pause: () => true,
      resume: jest.fn(() => { void applyMixAudioMode(); }),
    };
    registerAdAudio(reg);
    setInterstitialVisible(true, 'test');
    setInterstitialVisible(false);
    expect(reg.resume).toHaveBeenCalledTimes(1);
    expect(setAudioModeAsync).toHaveBeenCalledTimes(1);
  });
});
