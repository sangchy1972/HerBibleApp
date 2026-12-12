import fs from 'fs';
import path from 'path';
import * as Speech from 'expo-speech';
import {
  buildTtsTimings,
  clearPrayerTtsVoiceCache,
  selectBestTtsVoice,
  speakPrayerSentences,
  splitTtsSentences,
  stopPrayerTts,
  ttsHighlightTimeForIndex,
  ttsLocaleForUiLang,
  type TtsVoiceInfo,
} from '../src/services/prayerTts';
import { buildSegments, isSegmentActive } from '../src/services/verseHighlight';

const mockSpeech = Speech as unknown as {
  speak: jest.Mock;
  stop: jest.Mock;
  getAvailableVoicesAsync: jest.Mock;
};

describe('prayerTts — free on-device TTS engine & hybrid PrayerFlow wiring', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    clearPrayerTtsVoiceCache();
    mockSpeech.getAvailableVoicesAsync.mockResolvedValue([]);
  });

  afterEach(() => {
    stopPrayerTts();
    jest.useRealTimers();
  });

  describe('ttsLocaleForUiLang (all 7 app languages)', () => {
    test('maps every supported UI language to its BCP-47 speech locale', () => {
      expect(ttsLocaleForUiLang('en')).toBe('en-US');
      expect(ttsLocaleForUiLang('es')).toBe('es-ES');
      expect(ttsLocaleForUiLang('pt')).toBe('pt-BR');
      expect(ttsLocaleForUiLang('de')).toBe('de-DE');
      expect(ttsLocaleForUiLang('fr')).toBe('fr-FR');
      expect(ttsLocaleForUiLang('zh-Hans')).toBe('zh-CN');
      expect(ttsLocaleForUiLang('zh-Hant')).toBe('zh-TW');
      expect(ttsLocaleForUiLang('zh')).toBe('zh-CN');
      expect(ttsLocaleForUiLang(undefined)).toBe('en-US');
    });
  });

  describe('selectBestTtsVoice', () => {
    const sampleVoices: TtsVoiceInfo[] = [
      { identifier: 'com.apple.speech.synthesis.voice.Zarvox', name: 'Zarvox', language: 'en-US', quality: 'Default' },
      { identifier: 'com.apple.ttsbundle.Samantha-compact', name: 'Samantha', language: 'en-US', quality: 'Default' },
      { identifier: 'com.apple.voice.enhanced.en-US.Ava', name: 'Ava (Enhanced)', language: 'en-US', quality: 'Enhanced' },
      { identifier: 'com.apple.voice.premium.en-US.Zoe', name: 'Zoe (Premium)', language: 'en-US', quality: 'Enhanced' },
      { identifier: 'en-us-x-sfg-network', name: 'English Network', language: 'en-US', quality: 'Default' },
      { identifier: 'com.apple.voice.compact.zh-CN.Tingting', name: 'Tingting', language: 'zh-CN', quality: 'Default' },
      { identifier: 'com.apple.voice.enhanced.zh-TW.Meijia', name: 'Meijia', language: 'zh-TW', quality: 'Enhanced' },
      { identifier: 'com.apple.voice.enhanced.pt-BR.Luciana', name: 'Luciana', language: 'pt-BR', quality: 'Enhanced' },
    ];

    test('prefers premium/enhanced local warm female voices and skips novelty voices', () => {
      const picked = selectBestTtsVoice(sampleVoices, 'en');
      expect(picked?.identifier).toBe('com.apple.voice.premium.en-US.Zoe');
    });

    test('never picks novelty voices even when they are the only match', () => {
      const onlyNovelty: TtsVoiceInfo[] = [
        { identifier: 'com.apple.speech.synthesis.voice.Bubbles', name: 'Bubbles', language: 'en-US', quality: 'Default' },
      ];
      expect(selectBestTtsVoice(onlyNovelty, 'en')).toBeNull();
    });

    test('strictly separates zh-Hans (zh-CN) and zh-Hant (zh-TW)', () => {
      expect(selectBestTtsVoice(sampleVoices, 'zh-Hans')?.identifier).toContain('zh-CN');
      expect(selectBestTtsVoice(sampleVoices, 'zh-Hant')?.identifier).toContain('zh-TW');
    });

    test('selects enhanced local female voice for Portuguese', () => {
      expect(selectBestTtsVoice(sampleVoices, 'pt')?.identifier).toContain('Luciana');
    });
  });

  describe('splitTtsSentences & <HighlightedText> round-trip', () => {
    test('splits English multi-sentence paragraphs while preserving abbreviations and quotes', () => {
      const text =
        'St. Paul reminds us in Ps. 46 to be still. "God is within her; she will not be moved!"\n\nTake a slow breath today. Peace is 100% yours.';
      const sentences = splitTtsSentences(text);
      expect(sentences).toEqual([
        'St. Paul reminds us in Ps. 46 to be still.',
        '"God is within her; she will not be moved!"',
        'Take a slow breath today.',
        'Peace is 100% yours.',
      ]);

      // Verify every split sentence aligns back onto individual paragraphs via buildSegments
      const timings = buildTtsTimings(sentences);
      const para2 = 'Take a slow breath today. Peace is 100% yours.';
      const segs = buildSegments(para2, timings);
      const timed = segs.filter((s) => s.start != null);
      expect(timed).toHaveLength(2);
      expect(isSegmentActive(timed[0], ttsHighlightTimeForIndex(2))).toBe(true);
      expect(isSegmentActive(timed[1], ttsHighlightTimeForIndex(2))).toBe(false);
      expect(isSegmentActive(timed[1], ttsHighlightTimeForIndex(3))).toBe(true);
    });

    test('splits Simplified and Traditional Chinese sentences accurately', () => {
      const zhHans = '神在她当中，她必不动摇。到天一亮，神必帮助她！你今天愿意把重担交给祂吗？';
      expect(splitTtsSentences(zhHans)).toEqual([
        '神在她当中，她必不动摇。',
        '到天一亮，神必帮助她！',
        '你今天愿意把重担交给祂吗？',
      ]);

      const zhHant = '耶穌說：「凡勞苦擔重擔的人，可以到我這裡來。」願平安充滿你的心。';
      expect(splitTtsSentences(zhHant)).toEqual([
        '耶穌說：「凡勞苦擔重擔的人，可以到我這裡來。」',
        '願平安充滿你的心。',
      ]);
    });

    test('handles single-sentence verses cleanly for single-segment highlighting', () => {
      const verse = 'The Lord is my shepherd; I shall not want.';
      const sentences = splitTtsSentences(verse);
      expect(sentences).toEqual([verse]);
      const segs = buildSegments(verse, buildTtsTimings(sentences));
      expect(segs).toHaveLength(1);
      expect(segs[0].start).toBe(0);
      expect(isSegmentActive(segs[0], ttsHighlightTimeForIndex(0))).toBe(true);
    });
  });

  describe('speakPrayerSentences lifecycle & stale-callback guard', () => {
    const flushMicrotasks = async () => {
      await Promise.resolve();
      await Promise.resolve();
    };

    test('speaks sentences sequentially with natural breath pause and completes cleanly', async () => {
      const onSentenceChange = jest.fn();
      const onComplete = jest.fn();

      speakPrayerSentences({
        sentences: ['First sentence.', 'Second sentence.'],
        uiLang: 'en',
        breathMs: 200,
        onSentenceChange,
        onComplete,
      });
      await flushMicrotasks();

      expect(mockSpeech.speak).toHaveBeenCalledTimes(1);
      expect(mockSpeech.speak.mock.calls[0][0]).toBe('First sentence.');
      expect(onSentenceChange).toHaveBeenCalledWith(0);

      // Finish sentence 0 -> waits breathMs before sentence 1
      mockSpeech.speak.mock.calls[0][1].onDone();
      expect(mockSpeech.speak).toHaveBeenCalledTimes(1);
      jest.advanceTimersByTime(200);
      expect(mockSpeech.speak).toHaveBeenCalledTimes(2);
      expect(mockSpeech.speak.mock.calls[1][0]).toBe('Second sentence.');
      expect(onSentenceChange).toHaveBeenCalledWith(1);

      // Finish sentence 1 -> calls onComplete
      mockSpeech.speak.mock.calls[1][1].onDone();
      expect(onComplete).toHaveBeenCalledTimes(1);
    });

    test('ignores stale onDone/onError callbacks fired asynchronously after stopPrayerTts()', async () => {
      const onSentenceChange = jest.fn();
      const onComplete = jest.fn();
      const onError = jest.fn();

      speakPrayerSentences({
        sentences: ['Line one.', 'Line two.'],
        uiLang: 'fr',
        breathMs: 100,
        onSentenceChange,
        onComplete,
        onError,
      });
      await flushMicrotasks();

      const firstOpts = mockSpeech.speak.mock.calls[0][1];
      stopPrayerTts();

      // Simulate native expo-speech delivering a late onDone after stop()
      firstOpts.onDone();
      firstOpts.onError(new Error('late error'));
      jest.advanceTimersByTime(500);

      expect(mockSpeech.speak).toHaveBeenCalledTimes(1);
      expect(onComplete).not.toHaveBeenCalled();
      expect(onError).not.toHaveBeenCalled();
    });

    test('resumes from arbitrary mid-page startIndex', async () => {
      const onSentenceChange = jest.fn();
      speakPrayerSentences({
        sentences: ['S0.', 'S1.', 'S2.'],
        startIndex: 1,
        uiLang: 'es',
        breathMs: 0,
        onSentenceChange,
      });
      await flushMicrotasks();

      expect(mockSpeech.speak).toHaveBeenCalledTimes(1);
      expect(mockSpeech.speak.mock.calls[0][0]).toBe('S1.');
      expect(onSentenceChange).toHaveBeenCalledWith(1);
    });
  });

  describe('PrayerFlow & HighlightedText hybrid invariants', () => {
    const prayerFlowSrc = fs.readFileSync(
      path.resolve(__dirname, '../src/screens/PrayerFlow.tsx'),
      'utf8',
    );
    const hlSrc = fs.readFileSync(
      path.resolve(__dirname, '../src/components/HighlightedText.tsx'),
      'utf8',
    );

    test('keeps CDN MP3 priority + 1.1x English voice invariant intact while wiring TTS fallback (including offline CDN failure)', () => {
      expect(prayerFlowSrc).toContain("readPlayer.setPlaybackRate(1.1, 'high')");
      expect(prayerFlowSrc).toContain('const useCdnNarration = cdnListenOk && !(cdnAudioFailed && ttsEngineAvailable);');
      expect(prayerFlowSrc).toContain('const useTtsNarration = !useCdnNarration && ttsEngineAvailable;');
    });

    test('stops TTS synchronously on Amen, closeFlow, background, blur, ad pause, and unmount', () => {
      const stopCount = (prayerFlowSrc.match(/stopPrayerTts\(\)/g) ?? []).length;
      expect(stopCount).toBeGreaterThanOrEqual(8);
    });

    test('ducks BGM smoothly while narration is active and arms tap-steal guard on TTS auto-advance', () => {
      expect(prayerFlowSrc).toContain('audioPlayer.volume = listenOn ? 0.28 : 0.8');
      expect(prayerFlowSrc).toContain('autoFlipAtRef.current = Date.now()');
    });

    test('HighlightedText highlights single-sentence verses when timed', () => {
      expect(hlSrc).toContain('segs.some(s => s.start != null)');
      expect(hlSrc).not.toContain('segs.length <= 1');
    });
  });
});
