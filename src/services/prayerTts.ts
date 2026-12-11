// Free on-device TTS engine for PrayerFlow (Hybrid Option C fallback).
//
// Runs 100% locally via OS speech synthesis (expo-speech: iOS AVSpeechSynthesizer /
// Android TextToSpeech) at $0 cost, 0 CDN bytes, and full offline availability across
// all 7 supported UI languages. PrayerFlow gives pre-recorded CDN MP3s priority when
// available for a language+verse, and seamlessly falls back to this engine otherwise.
//
// Key reliability invariants:
//   1. Monotonic run-id token guard: calling stop() on expo-speech often fires the
//      previous utterance's onDone/onStopped asynchronously ~30-80ms later. Any stale
//      callback is dropped unconditionally so it can never auto-advance or double-speak.
//   2. Multilingual sentence splitting (EN/ES/PT/DE/FR/ZH-Hans/ZH-Hant) drives both
//      natural inter-sentence breathing pauses AND exact sentence-level follow-along
//      highlight via existing <HighlightedText> + buildSegments().
//   3. Zero-crash posture: every native Speech call is wrapped in try/catch so devices
//      without an installed TTS engine simply degrade gracefully.

import { Platform } from 'react-native';
import * as Speech from 'expo-speech';
import type { SentenceTiming } from './verseHighlight';

export interface TtsVoiceInfo {
  identifier: string;
  name?: string;
  language: string;
  quality?: string;
}

// Gentle, contemplative prayer cadence — calm without dragging.
// (Distinct from pre-recorded MP3 readPlayer's 1.1x setting, which remains untouched.)
export const PRAYER_TTS_RATE_IOS = 0.94;
export const PRAYER_TTS_RATE_ANDROID = 0.95;
export const PRAYER_TTS_BREATH_MS = 240;

const LOCALE_MAP: Record<string, string> = {
  en: 'en-US',
  es: 'es-ES',
  pt: 'pt-BR',
  de: 'de-DE',
  fr: 'fr-FR',
  zh: 'zh-CN',
  'zh-hans': 'zh-CN',
  'zh-cn': 'zh-CN',
  'zh-hant': 'zh-TW',
  'zh-tw': 'zh-TW',
  'zh-hk': 'zh-TW',
};

export function ttsLocaleForUiLang(uiLang: string | null | undefined): string {
  const key = (uiLang ?? 'en').trim().toLowerCase().replace(/_/g, '-');
  if (LOCALE_MAP[key]) return LOCALE_MAP[key];
  const base = key.split('-')[0];
  return LOCALE_MAP[base] ?? 'en-US';
}

// Novelty/robotic iOS voices that should never read a devotional prayer.
const NOVELTY_VOICE_RE =
  /\b(albert|bad news|bahh|bells|boing|bubbles|cellos|deranged|fred|good news|hysterical|jester|junior|organ|pipe organ|ralph|superstar|trinoids|whisper|wobble|zarvox)\b/i;

// Known warm female voice names & Android Google TTS local female voice tokens.
const PREFERRED_FEMALE_TOKENS: Record<string, readonly string[]> = {
  en: ['ava', 'zoe', 'samantha', 'allison', 'nicky', 'karen', 'moira', 'serena', 'martha', 'stephanie', 'x-sfg', 'x-tpf', 'x-iob', 'x-iol'],
  es: ['monica', 'mónica', 'paulina', 'marisol', 'elena', 'lucia', 'lucía', 'sofia', 'sofía', 'x-eea', 'x-sfb', 'x-esd'],
  pt: ['luciana', 'fernanda', 'joana', 'camila', 'vitoria', 'vitória', 'x-pte', 'x-ptd'],
  de: ['anna', 'petra', 'helena', 'marlene', 'vicki', 'x-deg', 'x-deb', 'x-nfh'],
  fr: ['amelie', 'amélie', 'audrey', 'aurelie', 'aurélie', 'marie', 'celine', 'céline', 'x-fra', 'x-frb', 'x-vlf'],
  'zh-cn': ['tingting', 'ting-ting', 'lili', 'shanshan', 'xiaoxiao', 'x-ccc', 'x-cca', 'x-ccd'],
  'zh-tw': ['meijia', 'mei-jia', 'sinji', 'sin-ji', 'hsiaochen', 'x-ctc', 'x-ctd'],
};

function normalizeTag(tag: string): string {
  return tag.trim().toLowerCase().replace(/_/g, '-');
}

function voiceMatchesTarget(voiceLang: string, targetLocale: string): 'exact' | 'family' | null {
  const v = normalizeTag(voiceLang);
  const t = normalizeTag(targetLocale);
  if (!v) return null;
  if (v === t) return 'exact';
  // Keep Simplified vs Traditional Chinese separated so zh-Hant doesn't pick Simplified unless needed.
  if (t === 'zh-tw') {
    if (v.startsWith('zh-tw') || v.startsWith('zh-hk') || v.startsWith('zh-hant') || v.startsWith('cmn-tw')) {
      return 'family';
    }
    return null;
  }
  if (t === 'zh-cn') {
    if (v.startsWith('zh-cn') || v.startsWith('zh-sg') || v.startsWith('zh-hans') || v.startsWith('cmn-cn')) {
      return 'family';
    }
    return null;
  }
  const base = t.split('-')[0];
  if (v === base || v.startsWith(`${base}-`)) return 'family';
  return null;
}

/**
 * Pick the highest-quality, warm local voice available on the device for `uiLang`.
 * Returns null if no matching voice metadata is exposed (expo-speech still falls
 * back to the OS default voice for the requested `language` BCP-47 tag).
 */
export function selectBestTtsVoice(
  voices: readonly TtsVoiceInfo[],
  uiLang: string,
): TtsVoiceInfo | null {
  if (!voices || voices.length === 0) return null;
  const targetLocale = ttsLocaleForUiLang(uiLang);
  const targetNorm = normalizeTag(targetLocale);
  const tokenKey = targetNorm.startsWith('zh-') ? targetNorm : targetNorm.split('-')[0];
  const femaleTokens = PREFERRED_FEMALE_TOKENS[tokenKey] ?? [];

  let best: TtsVoiceInfo | null = null;
  let bestScore = -Infinity;

  for (const voice of voices) {
    if (!voice?.identifier || !voice.language) continue;
    const match = voiceMatchesTarget(voice.language, targetLocale);
    if (!match) continue;

    const id = voice.identifier.toLowerCase();
    const name = (voice.name ?? '').toLowerCase();
    const combined = `${id} ${name}`;
    if (NOVELTY_VOICE_RE.test(combined)) continue;

    let score = match === 'exact' ? 25 : 10;
    const quality = (voice.quality ?? '').toLowerCase();

    if (id.includes('premium')) score += 55;
    else if (quality === 'enhanced' || id.includes('enhanced')) score += 40;
    if (id.includes('siri') || id.includes('neural') || id.includes('wavenet') || id.includes('natural')) {
      score += 35;
    }

    // Prefer offline-ready local voices over network-only voices so prayer narration
    // starts instantaneously and works cleanly without Wi-Fi / cellular.
    if (id.includes('-local') || (!id.includes('network') && !name.includes('network'))) {
      score += 12;
    } else if (id.includes('network')) {
      score -= 10;
    }

    if (femaleTokens.some((tok) => combined.includes(tok))) {
      score += 30;
    }

    if (score > bestScore) {
      bestScore = score;
      best = voice;
    }
  }

  return best;
}

// Common Western abbreviations that carry a trailing period without ending a sentence.
const ABBREV_RE =
  /(?:^|[\s(])(?:mr|mrs|ms|dr|st|jr|sr|prof|rev|vs|etc|cf|eg|ie|e\.g|i\.e|v|vv|ch|ps|gen|ex|exod|lev|num|deut|josh|judg|sam|kgs|chr|neh|est|prov|eccl|isa|jer|lam|ezek|dan|hos|hab|zeph|hag|zech|mal|matt|mk|lk|jn|rom|cor|gal|eph|phil|col|thess|tim|tit|phlm|heb|jas|pet|jude|apoc|mt|mrk|luk|joh)\.$/i;

const HAS_SPOKEN_CONTENT_RE = /[\p{L}\p{N}]/u;

/**
 * Split multi-paragraph devotional copy into ordered sentences across all 7 UI
 * languages (EN/ES/PT/DE/FR/ZH-Hans/ZH-Hant). Preserves verbatim substrings so
 * `<HighlightedText>` / `buildSegments` matches every sentence back onto the
 * rendered text without modifying displayed copy.
 */
export function splitTtsSentences(text: string | null | undefined): string[] {
  if (!text) return [];
  const paragraphs = text
    .split(/\n+/)
    .map((p) => p.trim())
    .filter(Boolean);

  const out: string[] = [];

  for (const para of paragraphs) {
    let start = 0;
    const len = para.length;
    let i = 0;

    while (i < len) {
      const ch = para[i];
      let isEnd = false;

      if (ch === '。' || ch === '！' || ch === '？') {
        isEnd = true;
      } else if (ch === '.' || ch === '!' || ch === '?' || ch === '…') {
        // Consume contiguous punctuation like "..." or "?!"
        let j = i;
        while (j + 1 < len && (para[j + 1] === '.' || para[j + 1] === '!' || para[j + 1] === '?' || para[j + 1] === '…')) {
          j++;
        }
        // Absorb trailing closing quotes / brackets
        let k = j + 1;
        while (k < len && /["'”’»)\]]/.test(para[k])) {
          k++;
        }
        const nextIsBoundary = k >= len || /\s/.test(para[k]);
        const prevIsDigit = i > 0 && /\d/.test(para[i - 1]);
        const nextIsDigit = i + 1 < len && /\d/.test(para[i + 1]);
        const candidate = para.slice(start, j + 1);
        const isDecimal = ch === '.' && prevIsDigit && nextIsDigit;
        const isAbbrev = ch === '.' && j === i && ABBREV_RE.test(candidate);

        if (nextIsBoundary && !isDecimal && !isAbbrev) {
          const piece = para.slice(start, k).trim();
          if (piece && HAS_SPOKEN_CONTENT_RE.test(piece)) {
            out.push(piece);
          }
          i = k;
          while (i < len && /\s/.test(para[i])) i++;
          start = i;
          continue;
        }
        i = j + 1;
        continue;
      }

      if (isEnd) {
        let k = i + 1;
        while (k < len && /[。！？…"'”’」』）】》]/.test(para[k])) {
          k++;
        }
        const piece = para.slice(start, k).trim();
        if (piece && HAS_SPOKEN_CONTENT_RE.test(piece)) {
          out.push(piece);
        }
        i = k;
        while (i < len && /\s/.test(para[i])) i++;
        start = i;
        continue;
      }

      i++;
    }

    if (start < len) {
      const tail = para.slice(start).trim();
      if (tail && HAS_SPOKEN_CONTENT_RE.test(tail)) {
        out.push(tail);
      }
    }
  }

  return out;
}

/**
 * Convert ordered TTS sentences into synthetic `SentenceTiming[]` compatible with
 * `<HighlightedText>`: sentence `i` occupies `[i, i + 0.9]`, so passing
 * `time = activeSentenceIdx + 0.5` lights up the exact sentence being spoken.
 */
export function buildTtsTimings(sentences: readonly string[]): SentenceTiming[] {
  return sentences.map((text, idx) => ({
    text,
    start: idx,
    end: idx + 0.9,
  }));
}

export function ttsHighlightTimeForIndex(sentenceIdx: number): number {
  return sentenceIdx >= 0 ? sentenceIdx + 0.5 : -1;
}

export function isPrayerTtsAvailable(): boolean {
  return typeof Speech?.speak === 'function' && typeof Speech?.stop === 'function';
}

// Per-language voice identifier cache. Never permanently caches an empty voice list
// (Android TextToSpeech can return [] for a few hundred ms right after cold boot).
const voiceCache = new Map<string, string>();

export function clearPrayerTtsVoiceCache(): void {
  voiceCache.clear();
}

async function resolveVoiceIdentifier(uiLang: string): Promise<string | undefined> {
  const key = ttsLocaleForUiLang(uiLang);
  const cached = voiceCache.get(key);
  if (cached) return cached;
  if (typeof Speech?.getAvailableVoicesAsync !== 'function') return undefined;
  try {
    const raw = await Speech.getAvailableVoicesAsync();
    if (!Array.isArray(raw) || raw.length === 0) return undefined;
    const picked = selectBestTtsVoice(raw as TtsVoiceInfo[], uiLang);
    if (picked?.identifier) {
      voiceCache.set(key, picked.identifier);
      return picked.identifier;
    }
  } catch {
    // Graceful fallback to OS default voice for the requested BCP-47 language.
  }
  return undefined;
}

let activeRunId = 0;
let breathTimer: ReturnType<typeof setTimeout> | null = null;

function clearBreathTimer(): void {
  if (breathTimer != null) {
    clearTimeout(breathTimer);
    breathTimer = null;
  }
}

/** Immediately silence any active PrayerFlow TTS run and invalidate stale callbacks. */
export function stopPrayerTts(): void {
  activeRunId += 1;
  clearBreathTimer();
  try {
    void Speech.stop();
  } catch {
    // Native module unavailable or already stopped.
  }
}

export interface SpeakPrayerOptions {
  sentences: readonly string[];
  startIndex?: number;
  uiLang: string;
  breathMs?: number;
  onSentenceChange?: (index: number) => void;
  onComplete?: () => void;
  onError?: () => void;
}

/**
 * Speak `sentences` sequentially from `startIndex` using free on-device OS TTS.
 * Automatically stops any prior run and returns a scoped `cancel()` handle.
 */
export function speakPrayerSentences(opts: SpeakPrayerOptions): () => void {
  stopPrayerTts();
  const myRunId = activeRunId;
  const sentences = opts.sentences;
  const startIdx = Math.max(0, Math.min(opts.startIndex ?? 0, sentences.length));
  const breathMs = opts.breathMs ?? PRAYER_TTS_BREATH_MS;

  if (!isPrayerTtsAvailable() || startIdx >= sentences.length) {
    if (startIdx >= sentences.length) {
      opts.onComplete?.();
    } else {
      opts.onError?.();
    }
    return () => {};
  }

  const language = ttsLocaleForUiLang(opts.uiLang);
  const rate = Platform.OS === 'ios' ? PRAYER_TTS_RATE_IOS : PRAYER_TTS_RATE_ANDROID;

  const speakAt = (idx: number, voice?: string) => {
    if (myRunId !== activeRunId) return;
    if (idx >= sentences.length) {
      opts.onComplete?.();
      return;
    }

    const sentence = sentences[idx];
    let settled = false;
    const advance = () => {
      if (settled || myRunId !== activeRunId) return;
      settled = true;
      const next = idx + 1;
      if (next >= sentences.length) {
        opts.onComplete?.();
        return;
      }
      if (breathMs <= 0) {
        speakAt(next, voice);
      } else {
        clearBreathTimer();
        breathTimer = setTimeout(() => {
          breathTimer = null;
          speakAt(next, voice);
        }, breathMs);
      }
    };

    opts.onSentenceChange?.(idx);
    try {
      Speech.speak(sentence, {
        language,
        ...(voice ? { voice } : {}),
        rate,
        pitch: 1.0,
        onStart: () => {
          if (myRunId !== activeRunId) return;
          opts.onSentenceChange?.(idx);
        },
        onDone: advance,
        onError: () => {
          if (settled || myRunId !== activeRunId) return;
          settled = true;
          opts.onError?.();
        },
      });
    } catch {
      if (myRunId === activeRunId) {
        opts.onError?.();
      }
    }
  };

  void resolveVoiceIdentifier(opts.uiLang).then((voice) => {
    if (myRunId !== activeRunId) return;
    speakAt(startIdx, voice);
  });

  return () => {
    if (myRunId === activeRunId) {
      stopPrayerTts();
    }
  };
}
