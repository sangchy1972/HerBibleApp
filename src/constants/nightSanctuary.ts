// Night Sanctuary — peaceful evening reflection & calming ambient audio.
//
// Ambient tracks are freshly sourced from Mixkit under the Mixkit Sound Effects
// Free License (see docs/audio-licenses.md) and served from Cloudflare R2 at:
//   https://audio.everlandapps.com/night/v2/ambient/<file>.mp3
//
// Offline/fallback safety: Peaceful Piano uses the real 45s bundled piano loop
// `assets/prayer-bg/audio-default.m4a` (instant 0 ms playback, 100% offline-safe),
// while the 4 Premium nature loops download & verify to local cache via
// `services/nightAudioCache.ts` so repeat plays are instant and offline-safe.

export const NIGHT_AUDIO_CDN_BASE = 'https://audio.everlandapps.com/night/v2/ambient';
export const BUNDLED_PIANO_AUDIO = require('../../assets/prayer-bg/audio-default.m4a');

export type NightMoodChoice = 'grateful' | 'heavy';

export interface NightAmbientTrack {
  id: 'peaceful_piano' | 'night_rain' | 'fireplace_glow' | 'calm_stream' | 'soft_wind';
  icon: 'music' | 'cloud-rain' | 'sun' | 'droplet' | 'wind';
  titleKey: string;
  subKey: string;
  premium: boolean;
  /** Remote MP3 URL on R2 (null = bundled asset). */
  remoteUrl: string | null;
  /** Local disk-cache filename for remote MP3 tracks (null = bundled asset). */
  cacheFilename: string | null;
}

export const NIGHT_AMBIENT_TRACKS: readonly NightAmbientTrack[] = [
  {
    id: 'peaceful_piano',
    icon: 'music',
    titleKey: 'nightSanctuary.track.piano.title',
    subKey: 'nightSanctuary.track.piano.sub',
    premium: false,
    remoteUrl: null,
    cacheFilename: null,
  },
  {
    id: 'night_rain',
    icon: 'cloud-rain',
    titleKey: 'nightSanctuary.track.rain.title',
    subKey: 'nightSanctuary.track.rain.sub',
    premium: true,
    remoteUrl: `${NIGHT_AUDIO_CDN_BASE}/night_rain.mp3`,
    cacheFilename: 'night_rain.mp3',
  },
  {
    id: 'fireplace_glow',
    icon: 'sun',
    titleKey: 'nightSanctuary.track.fireplace.title',
    subKey: 'nightSanctuary.track.fireplace.sub',
    premium: true,
    remoteUrl: `${NIGHT_AUDIO_CDN_BASE}/fireplace_glow.mp3`,
    cacheFilename: 'fireplace_glow.mp3',
  },
  {
    id: 'calm_stream',
    icon: 'droplet',
    titleKey: 'nightSanctuary.track.stream.title',
    subKey: 'nightSanctuary.track.stream.sub',
    premium: true,
    remoteUrl: `${NIGHT_AUDIO_CDN_BASE}/calm_stream.mp3`,
    cacheFilename: 'calm_stream.mp3',
  },
  {
    id: 'soft_wind',
    icon: 'wind',
    titleKey: 'nightSanctuary.track.wind.title',
    subKey: 'nightSanctuary.track.wind.sub',
    premium: true,
    remoteUrl: `${NIGHT_AUDIO_CDN_BASE}/soft_wind.mp3`,
    cacheFilename: 'soft_wind.mp3',
  },
];

export const SLEEP_TIMER_OPTIONS = [15, 30, 45, 60] as const;
export type SleepTimerMinutes = typeof SLEEP_TIMER_OPTIONS[number];

export interface NightReflectionPair {
  gratefulRef: string;
  gratefulKey: string;
  heavyRef: string;
  heavyKey: string;
}

export const NIGHT_REFLECTION_PAIRS: readonly NightReflectionPair[] = [
  {
    gratefulRef: 'Psalm 4:8',
    gratefulKey: 'nightSanctuary.verse.grateful1',
    heavyRef: 'Matthew 11:28',
    heavyKey: 'nightSanctuary.verse.heavy1',
  },
  {
    gratefulRef: 'Psalm 118:24',
    gratefulKey: 'nightSanctuary.verse.grateful2',
    heavyRef: 'Psalm 55:22',
    heavyKey: 'nightSanctuary.verse.heavy2',
  },
  {
    gratefulRef: 'Lamentations 3:22-23',
    gratefulKey: 'nightSanctuary.verse.grateful3',
    heavyRef: '1 Peter 5:7',
    heavyKey: 'nightSanctuary.verse.heavy3',
  },
];

export function reflectionPairForDay(dayOfYear: number): NightReflectionPair {
  const idx = ((dayOfYear % NIGHT_REFLECTION_PAIRS.length) + NIGHT_REFLECTION_PAIRS.length) % NIGHT_REFLECTION_PAIRS.length;
  return NIGHT_REFLECTION_PAIRS[idx];
}

/** Computes linear fade-out volume (0..1) during the final `fadeSec` seconds. */
export function sleepFadeVolume(remainingSec: number, fadeSec = 15): number {
  if (remainingSec <= 0) return 0;
  if (remainingSec >= fadeSec) return 1;
  return Math.max(0, Math.min(1, remainingSec / fadeSec));
}
