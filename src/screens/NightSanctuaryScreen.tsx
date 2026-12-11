import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AnimatedIllustration from '../components/shared/AnimatedIllustration';
import { LinearGradient } from 'expo-linear-gradient';
import Feather from '@expo/vector-icons/Feather';
import { useAudioPlayer, type AudioPlayer } from 'expo-audio';
import { useScreenActive } from '../hooks/useScreenActive';
import { isInterstitialVisible } from '../services/interstitialVisibility';
import {
  NIGHT_AMBIENT_TRACKS,
  SLEEP_TIMER_OPTIONS,
  reflectionPairForDay,
  sleepFadeVolume,
  type NightAmbientTrack,
  type NightMoodChoice,
  type SleepTimerMinutes,
} from '../constants/nightSanctuary';
import { LAV, ROSE, GOLD, FONTS, CARD_RADIUS, BTN_RADIUS, IMAGE_RADIUS } from '../constants/theme';
import { bedtimeStoryForDay, bibleStoryCoverUrl } from '../constants/bibleStoriesCatalog';
import { useUILanguage } from '../state/UILanguageContext';
import type { LanguageCode } from '../state/TranslationsContext';
import { usePremium } from '../state/PremiumContext';
import { useDisplayScale } from '../state/DisplayScaleContext';
import { useTranslation } from '../state/TranslationsContext';
import { usePrayerBackgrounds } from '../state/PrayerBackgroundsContext';
import { useAudioMini } from '../state/AudioMiniContext';
import { useGospelsPsalms } from '../state/GospelsPsalmsContext';
import { dayNumber } from '../state/backgroundPick';
import { todayYmd } from '../hooks/useCurrentDayYmd';
import { tonightsPsalm } from '../services/bedtimePsalm';
import { setNightSleepPlaying } from '../services/narrationState';
import { useAdAudioPause } from '../services/adAudio';
import { applyMixAudioMode } from '../services/audioSession';
import {
  cachedNightAudioUri,
  prefetchNightTracks,
  resolveNightTrackSource,
} from '../services/nightAudioCache';
import { localizeReference } from '../services/parseReference';
import { logEvent } from '../services/firebase';
import { useT } from '../i18n/useT';
import type { RootStackScreenProps } from '../navigation/types';

// Night Sanctuary (PRD-3):
//   1. Optional 10-second binary evening check-in (Grateful vs Heavy Heart)
//      with a tailored calming Scripture promise.
//   2. Calming Ambient Audio player (Peaceful Piano free — backed by a real 45s
//      bundled piano loop + cached devotional evening piano — plus 4 verified
//      disk-cached Mixkit nature loops for Premium).
//   3. Single persistent `useAudioPlayer(null, { keepAudioSessionActive: true })`
//      instance + `player.replace()` + `applyMixAudioMode()` so switching tracks
//      never triggers iOS's 100 ms `pause() -> AVAudioSession.setActive(false)`
//      race and always plays through the hardware mute switch.
//   4. Wall-clock Sleep Timer (15 / 30 / 45 / 60 min) with smooth 15-second
//      linear fade-out driven by both foreground timer & native status ticks
//      (so locked Android screens still fade & stop accurately).
//   5. One-tap shortcut into Tonight's Bedtime Psalm reader.

function dayOfYearNow(): number {
  const now = new Date();
  const start = new Date(now.getFullYear(), 0, 0);
  return Math.floor((now.getTime() - start.getTime()) / 86_400_000);
}

function formatMMSS(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

/**
 * Render-null leaf that owns the high-frequency `useAudioPlayerStatus`
 * subscription so `NightSanctuaryScreen` never re-renders on every ~500 ms
 * native audio tick, while still driving wall-clock sleep-timer fade/stop on
 * locked Android phones and belt-and-suspenders loop recovery on iOS.
 */
function NightAudioStatusBridge({
  player,
  onTick,
  onFinished,
}: {
  player: AudioPlayer;
  onTick: () => void;
  onFinished: () => void;
}) {
  const onTickRef = useRef(onTick);
  onTickRef.current = onTick;
  const onFinishedRef = useRef(onFinished);
  onFinishedRef.current = onFinished;
  const finishedEdgeRef = useRef(false);

  useEffect(() => {
    let sub: { remove?: () => void } | undefined;
    try {
      sub = (player as any)?.addListener?.('playbackStatusUpdate', (s: { playing?: boolean; didJustFinish?: boolean } | null) => {
        if (!s) return;
        if (s.playing) onTickRef.current();
        const fin = !!s.didJustFinish;
        if (fin && !finishedEdgeRef.current) {
          finishedEdgeRef.current = true;
          onFinishedRef.current();
        } else if (!fin) {
          finishedEdgeRef.current = false;
        }
      });
    } catch { /* player released */ }
    return () => { try { sub?.remove?.(); } catch {} };
  }, [player]);

  return null;
}

export default function NightSanctuaryScreen({ navigation, route }: RootStackScreenProps<'NightSanctuary'>) {
  const insets = useSafeAreaInsets();
  const screenActive = useScreenActive();
  const screenActiveRef = useRef(screenActive);
  screenActiveRef.current = screenActive;
  const t = useT();
  const { lang: uiLang } = useUILanguage();
  const bedtimeStory = useMemo(() => bedtimeStoryForDay(dayOfYearNow()), []);
  const { hasPremium } = usePremium();
  const { fs } = useDisplayScale();
  const { current: translation } = useTranslation();
  const prayerBg = usePrayerBackgrounds();
  const { stopNarration } = useAudioMini();
  const gp = useGospelsPsalms();

  const [mood, setMood] = useState<NightMoodChoice | null>(null);
  const [activeTrack, setActiveTrack] = useState<NightAmbientTrack>(NIGHT_AMBIENT_TRACKS[0]);
  const [playing, setPlaying] = useState(false);
  const [loadingTrackId, setLoadingTrackId] = useState<NightAmbientTrack['id'] | null>(null);
  const [audioError, setAudioError] = useState(false);
  const [timerMin, setTimerMin] = useState<SleepTimerMinutes>(15);
  const [remainingSec, setRemainingSec] = useState<number>(15 * 60);

  // One persistent player for the screen's entire lifetime (matches BibleScreen).
  // `keepAudioSessionActive: true` prevents iOS from tearing down AVAudioSession
  // during track swaps or pause/resume transitions.
  const player = useAudioPlayer(null, { keepAudioSessionActive: true });

  const eveningBgAudio = useMemo(() => prayerBg.audioFor('evening'), [prayerBg]);
  const eveningBgAudioRef = useRef(eveningBgAudio);
  eveningBgAudioRef.current = eveningBgAudio;

  const mountedRef = useRef(true);
  const reqIdRef = useRef(0);
  const playingRef = useRef(false);
  const loadedTrackIdRef = useRef<string | null>(null);
  const loadedSourceKeyRef = useRef<string | null>(null);
  const deadlineMsRef = useRef<number | null>(null);
  const timerMinRef = useRef<SleepTimerMinutes>(timerMin);
  timerMinRef.current = timerMin;
  const remainingSecRef = useRef<number>(remainingSec);
  remainingSecRef.current = remainingSec;

  useEffect(() => {
    logEvent('night_sanctuary_open', { from: route.params?.from ?? 'home' });
    // Stop any running Bible chapter narration so it never speaks over sleep audio.
    stopNarration();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route.params?.from]);

  // Pre-warm the 4 nature loops into verified local cache when Premium is active
  // so subsequent taps start in 0 ms even offline.
  useEffect(() => {
    if (hasPremium) prefetchNightTracks(NIGHT_AMBIENT_TRACKS);
  }, [hasPremium]);

  // Report sleep-audio playback to the ad/launch-replay gate so hot-start ads
  // and launch replays never ambush a user who unlocked their screen while
  // Night Sanctuary sleep audio is playing.
  useEffect(() => {
    setNightSleepPlaying(playing);
    return () => { setNightSleepPlaying(false); };
  }, [playing]);

  // Hard stop & cancel in-flight loads on unmount.
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      reqIdRef.current += 1;
      playingRef.current = false;
      setNightSleepPlaying(false);
      deadlineMsRef.current = null;
      try { player.pause(); } catch {}
    };
  }, [player]);

  const pausePlayback = useCallback(() => {
    reqIdRef.current += 1;
    setLoadingTrackId(null);
    if (deadlineMsRef.current != null) {
      const left = Math.max(1, Math.ceil((deadlineMsRef.current - Date.now()) / 1000));
      setRemainingSec(left);
      remainingSecRef.current = left;
      deadlineMsRef.current = null;
    }
    playingRef.current = false;
    setPlaying(false);
    try { player.pause(); } catch {}
  }, [player]);

  const stopForSleepTimer = useCallback(() => {
    reqIdRef.current += 1;
    deadlineMsRef.current = null;
    playingRef.current = false;
    setPlaying(false);
    setLoadingTrackId(null);
    const full = timerMinRef.current * 60;
    setRemainingSec(full);
    remainingSecRef.current = full;
    try {
      player.pause();
      player.volume = 1;
    } catch {}
  }, [player]);

  const startTrack = useCallback(
    async (track: NightAmbientTrack, resetTimer: boolean) => {
      const reqId = ++reqIdRef.current;
      setActiveTrack(track);
      setAudioError(false);

      const initialSecs = resetTimer
        ? timerMinRef.current * 60
        : Math.max(1, remainingSecRef.current);
      if (resetTimer) {
        setRemainingSec(initialSecs);
        remainingSecRef.current = initialSecs;
      }

      const needsDownload = Boolean(track.remoteUrl && !cachedNightAudioUri(track.cacheFilename));
      if (needsDownload) {
        setLoadingTrackId(track.id);
      }

      const res = await resolveNightTrackSource(track, eveningBgAudioRef.current);
      if (!mountedRef.current || reqIdRef.current !== reqId) return;
      setLoadingTrackId(null);

      if (!res.ok) {
        playingRef.current = false;
        deadlineMsRef.current = null;
        setPlaying(false);
        setAudioError(true);
        try { player.pause(); } catch {}
        logEvent('night_sanctuary_audio_error', { track: track.id, reason: res.reason });
        return;
      }

      const sourceKey =
        typeof res.source === 'number'
          ? `asset:${res.source}`
          : String(res.source?.uri ?? '');

      stopNarration();
      await applyMixAudioMode();
      if (!mountedRef.current || reqIdRef.current !== reqId || isInterstitialVisible()) return;

      try {
        const needsSwap =
          loadedTrackIdRef.current !== track.id || loadedSourceKeyRef.current !== sourceKey;
        if (needsSwap) {
          // On Android, pause before swap so an ended ExoPlayer clears playWhenReady.
          // On iOS, NEVER pause before replace — replace() swaps natively without
          // triggering AVAudioSession deactivation.
          if (Platform.OS === 'android') {
            try { player.pause(); } catch {}
          }
          player.replace(res.source);
          loadedTrackIdRef.current = track.id;
          loadedSourceKeyRef.current = sourceKey;
        }
        deadlineMsRef.current = Date.now() + initialSecs * 1000;
        player.muted = false;
        player.loop = true;
        player.volume = sleepFadeVolume(initialSecs);
        // Explicit play() after replace() activates the audio session AND
        // registers iOS's AVPlayerItemDidPlayToEndTime observer on the NEW item.
        player.play();
        playingRef.current = true;
        setPlaying(true);
        logEvent('night_sanctuary_play', {
          track: track.id,
          timer_min: timerMinRef.current,
          cached: res.fromCache ? 1 : 0,
        });
      } catch {
        playingRef.current = false;
        deadlineMsRef.current = null;
        setPlaying(false);
        setAudioError(true);
      }
    },
    [player, stopNarration],
  );

  // Respect global ad audio pause contract (dev-guide §5) and restore MIX mode
  // after an interstitial (AdMob SDK leaves iOS AVAudioSession in .ambient).
  useAdAudioPause(
    () => {
      const was = playingRef.current;
      if (was) {
        try { player.pause(); } catch {}
      }
      return was;
    },
    () => {
      if (!playingRef.current) return;
      void applyMixAudioMode().then(() => {
        if (!mountedRef.current || !playingRef.current || isInterstitialVisible()) return;
        try { player.play(); } catch {}
      });
    },
  );

  const syncSleepDeadline = useCallback(() => {
    if (!playingRef.current || deadlineMsRef.current == null) return;
    const leftSec = Math.ceil((deadlineMsRef.current - Date.now()) / 1000);
    if (leftSec <= 0) {
      stopForSleepTimer();
      return;
    }
    const nextVol = sleepFadeVolume(leftSec);
    try {
      if (Math.abs((player.volume ?? 1) - nextVol) > 0.004) {
        player.volume = nextVol;
      }
    } catch {}
    remainingSecRef.current = leftSec;
    // Never trigger React state re-renders while the phone screen is off /
    // backgrounded on the nightstand — eliminates background CPU/thermal drain!
    if (screenActiveRef.current) {
      setRemainingSec(prev => (prev === leftSec ? prev : leftSec));
    }
  }, [player, stopForSleepTimer]);

  // Belt-and-suspenders loop guard: if native loop ever emits didJustFinish
  // while playback is still intended, seek to 0 and resume immediately.
  const onAudioFinished = useCallback(() => {
    if (!playingRef.current) return;
    try {
      void player.seekTo(0);
      player.play();
    } catch {}
  }, [player]);

  // Foreground 1-second countdown display + fade-out tick (paused whenever the
  // screen is inactive/locked; NightAudioStatusBridge handles locked-screen
  // fade & deadline expiry with zero React renders!).
  useEffect(() => {
    if (!playing || !screenActive) return undefined;
    syncSleepDeadline();
    const id = setInterval(syncSleepDeadline, 1000);
    return () => clearInterval(id);
  }, [playing, screenActive, syncSleepDeadline]);

  const pair = useMemo(() => reflectionPairForDay(dayOfYearNow()), []);
  const branchRef = mood === 'heavy'
    ? localizeReference(uiLang, pair.heavyRef)
    : localizeReference(uiLang, pair.gratefulRef);
  const branchText = mood === 'heavy' ? t(pair.heavyKey) : t(pair.gratefulKey);

  const handleTogglePlay = () => {
    if (playing || loadingTrackId) {
      pausePlayback();
    } else {
      void startTrack(activeTrack, false);
    }
  };

  const selectTrack = (track: NightAmbientTrack) => {
    if (track.premium && !hasPremium) {
      pausePlayback();
      logEvent('night_sanctuary_paywall_tap', { track: track.id });
      navigation.navigate('RemoveAds', { source: 'night' });
      return;
    }
    if (activeTrack.id === track.id && playing && !loadingTrackId) {
      pausePlayback();
      return;
    }
    void startTrack(track, activeTrack.id !== track.id);
  };

  const selectTimer = (m: SleepTimerMinutes) => {
    setTimerMin(m);
    timerMinRef.current = m;
    const secs = m * 60;
    setRemainingSec(secs);
    remainingSecRef.current = secs;
    if (playingRef.current) {
      deadlineMsRef.current = Date.now() + secs * 1000;
    }
    try { player.volume = 1; } catch {}
  };

  return (
    <LinearGradient
      colors={['#161229', '#221B3D', '#18142C']}
      style={[styles.root, { paddingTop: insets.top + 8 }]}
    >
      <NightAudioStatusBridge
        player={player}
        onTick={syncSleepDeadline}
        onFinished={onAudioFinished}
      />

      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.headerBtn} hitSlop={10}>
          <Feather name="chevron-left" size={26} color="#FFFFFF" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{t('nightSanctuary.title')}</Text>
        <View style={styles.headerBtn} />
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 36 }]}
      >
        <AnimatedIllustration name="night_moon_lantern" size={118} style={{ alignSelf: 'center', marginBottom: 14 }} />
        {/* Step 1: Gentle Binary Evening Reflection */}
        <View style={styles.card}>
          <Text style={styles.eyebrow}>{t('nightSanctuary.checkin.eyebrow').toUpperCase()}</Text>
          <Text style={[styles.prompt, { fontSize: fs(19, 23) }]}>{t('nightSanctuary.checkin.question')}</Text>
          <View style={styles.moodRow}>
            <TouchableOpacity
              activeOpacity={0.85}
              onPress={() => { setMood('grateful'); logEvent('night_checkin', { choice: 'grateful' }); }}
              style={[styles.moodBtn, mood === 'grateful' && styles.moodBtnActive]}
            >
              <Feather name="heart" size={16} color={mood === 'grateful' ? '#FFFFFF' : '#D8CEF2'} />
              <Text style={[styles.moodText, mood === 'grateful' && styles.moodTextActive]} numberOfLines={2}>
                {t('nightSanctuary.checkin.grateful')}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              activeOpacity={0.85}
              onPress={() => { setMood('heavy'); logEvent('night_checkin', { choice: 'heavy' }); }}
              style={[styles.moodBtn, mood === 'heavy' && styles.moodBtnActive]}
            >
              <Feather name="cloud" size={16} color={mood === 'heavy' ? '#FFFFFF' : '#D8CEF2'} />
              <Text style={[styles.moodText, mood === 'heavy' && styles.moodTextActive]} numberOfLines={2}>
                {t('nightSanctuary.checkin.heavy')}
              </Text>
            </TouchableOpacity>
          </View>

          {mood && (
            <View style={styles.verseBox}>
              <Text style={[styles.verseBody, { fontSize: fs(15.5, 19) }]}>{branchText}</Text>
              <Text style={styles.verseRef}>{branchRef}</Text>
            </View>
          )}
        </View>

        {/* Step 2: Ambient Audio Player + Sleep Timer */}
        <View style={styles.card}>
          <View style={styles.playerHead}>
            <View style={{ flex: 1 }}>
              <Text style={styles.eyebrow}>{t('nightSanctuary.audio.eyebrow').toUpperCase()}</Text>
              <Text style={styles.nowTitle}>{t(activeTrack.titleKey)}</Text>
            </View>
            <TouchableOpacity
              style={styles.playToggle}
              activeOpacity={0.85}
              onPress={handleTogglePlay}
            >
              {loadingTrackId ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Feather name={playing ? 'pause' : 'play'} size={22} color="#FFFFFF" />
              )}
            </TouchableOpacity>
          </View>

          {audioError && (
            <View style={styles.errorBanner}>
              <Feather name="wifi-off" size={15} color="#FFD2DC" />
              <Text style={styles.errorText}>{t('quiz.error.desc')}</Text>
              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => void startTrack(activeTrack, false)}
                style={styles.retryBtn}
              >
                <Text style={styles.retryText}>{t('common.retry')}</Text>
              </TouchableOpacity>
            </View>
          )}

          <View style={styles.timerRow}>
            <View style={styles.timerLabelRow}>
              <Feather name="moon" size={14} color="#C7BCE8" />
              <Text style={styles.timerLabel}>
                {playing
                  ? t('nightSanctuary.timer.remaining', { time: formatMMSS(remainingSec) })
                  : t('nightSanctuary.timer.title')}
              </Text>
            </View>
            <View style={styles.timerPills}>
              {SLEEP_TIMER_OPTIONS.map((m) => {
                const active = timerMin === m;
                return (
                  <TouchableOpacity
                    key={m}
                    onPress={() => selectTimer(m)}
                    style={[styles.timerPill, active && styles.timerPillActive]}
                    activeOpacity={0.8}
                  >
                    <Text style={[styles.timerPillText, active && styles.timerPillTextActive]}>
                      {t('bibleAudio.sleep.min', { n: m })}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          <View style={styles.trackList}>
            {NIGHT_AMBIENT_TRACKS.map((track) => {
              const selected = activeTrack.id === track.id;
              const locked = track.premium && !hasPremium;
              const isLoading = loadingTrackId === track.id;
              return (
                <TouchableOpacity
                  key={track.id}
                  activeOpacity={0.82}
                  onPress={() => selectTrack(track)}
                  style={[styles.trackRow, selected && styles.trackRowSelected]}
                >
                  <View style={[styles.trackIcon, selected && styles.trackIconSelected]}>
                    <Feather name={track.icon} size={18} color={selected ? '#FFFFFF' : '#D2C7EE'} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.trackTitle}>{t(track.titleKey)}</Text>
                    <Text style={styles.trackSub} numberOfLines={1}>{t(track.subKey)}</Text>
                  </View>
                  {locked ? (
                    <View style={styles.premiumChip}>
                      <Feather name="lock" size={12} color={GOLD} />
                      <Text style={styles.premiumChipText}>{t('nightSanctuary.premiumBadge')}</Text>
                    </View>
                  ) : isLoading ? (
                    <ActivityIndicator size="small" color={ROSE} />
                  ) : selected && playing ? (
                    <Feather name="volume-2" size={18} color={ROSE} />
                  ) : (
                    <Feather name="play-circle" size={18} color="#B8ACDA" />
                  )}
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {/* Step 2.5: Concise Bedtime Bible Story (Touchpoint #3 — owner-refined copy) */}
        <TouchableOpacity
          style={styles.bedtimeStoryCard}
          activeOpacity={0.88}
          onPress={() => {
            pausePlayback();
            navigation.navigate('BibleStory', { id: bedtimeStory.id, from: 'night_sanctuary' });
          }}
        >
          <View style={[styles.bedtimeThumbWrap, { backgroundColor: bedtimeStory.accentBg }]}>
            <Image
              source={{ uri: bibleStoryCoverUrl(bedtimeStory.id) }}
              style={styles.bedtimeThumb}
              resizeMode="cover"
            />
          </View>
          <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
            <Text style={styles.bedtimeStoryEyebrow} numberOfLines={1}>
              {t('bibleStories.bedtimeTitle')} · {t('bibleStories.minShort', { n: bedtimeStory.durationMin })}
            </Text>
            <Text style={styles.bedtimeStoryTitle} numberOfLines={1}>
              {bedtimeStory.title[uiLang as LanguageCode] ?? bedtimeStory.title.en}
            </Text>
          </View>
          <Feather name="chevron-right" size={20} color="#D8CEF2" />
        </TouchableOpacity>

        {/* Step 3: Tonight's Bedtime Psalm Reader Shortcut */}
        <TouchableOpacity
          style={styles.psalmCard}
          activeOpacity={0.88}
          onPress={() => {
            pausePlayback();
            const psalm = tonightsPsalm(gp.evening, dayNumber(todayYmd()));
            navigation.reset({
              index: 0,
              routes: [
                {
                  name: 'Tabs',
                  params: {
                    screen: 'bible',
                    params: {
                      focus: {
                        bookSlug: 'psalms',
                        chapter: psalm.chapter,
                        verseStart: psalm.vStart ?? 1,
                        verseEnd: psalm.vEnd ?? 999,
                      },
                      bedtime: true,
                    },
                  },
                },
              ],
            });
          }}
        >
          <View style={styles.psalmIcon}>
            <Feather name="book-open" size={20} color="#FFFFFF" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.psalmTitle}>{t('nightSanctuary.psalm.title')}</Text>
            <Text style={styles.psalmSub}>{t('nightSanctuary.psalm.sub')}</Text>
          </View>
          <Feather name="chevron-right" size={20} color="#D8CEF2" />
        </TouchableOpacity>
      </ScrollView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 17,
    paddingBottom: 10,
  },
  headerBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { fontSize: 20, fontFamily: FONTS.loraBold, fontWeight: '600', color: '#FFFFFF' },
  scroll: { paddingHorizontal: 17, paddingTop: 10, gap: 16 },
  card: {
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderRadius: CARD_RADIUS + 2,
    padding: 18,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.10)',
  },
  eyebrow: {
    fontSize: 12,
    fontFamily: FONTS.latoBold,
    fontWeight: '700',
    letterSpacing: 1.1,
    color: '#C7BCE8',
    marginBottom: 6,
  },
  prompt: {
    fontFamily: FONTS.loraBold,
    fontWeight: '600',
    color: '#FFFFFF',
    lineHeight: 26,
    marginBottom: 14,
  },
  moodRow: { flexDirection: 'row', gap: 10 },
  moodBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    paddingHorizontal: 10,
    borderRadius: BTN_RADIUS,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
  },
  moodBtnActive: {
    backgroundColor: LAV,
    borderColor: '#C9B7F4',
  },
  moodText: { fontSize: 13.5, fontFamily: FONTS.latoBold, fontWeight: '700', color: '#E8E2FA', textAlign: 'center', flexShrink: 1 },
  moodTextActive: { color: '#FFFFFF' },
  verseBox: {
    marginTop: 14,
    padding: 14,
    borderRadius: CARD_RADIUS,
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  verseBody: { fontFamily: FONTS.merriweather, color: '#FFFFFF', lineHeight: 24 },
  verseRef: { marginTop: 8, fontSize: 13, fontFamily: FONTS.latoBold, fontWeight: '700', color: GOLD },
  playerHead: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 14 },
  nowTitle: { fontSize: 20, fontFamily: FONTS.loraBold, fontWeight: '600', color: '#FFFFFF' },
  playToggle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: ROSE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(230,63,105,0.22)',
    borderWidth: 1,
    borderColor: 'rgba(230,63,105,0.45)',
    borderRadius: CARD_RADIUS,
    paddingVertical: 10,
    paddingHorizontal: 12,
    marginBottom: 12,
  },
  errorText: {
    flex: 1,
    fontSize: 12.5,
    fontFamily: FONTS.lato,
    color: '#FFE4EB',
  },
  retryBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: ROSE,
  },
  retryText: {
    fontSize: 12,
    fontFamily: FONTS.latoBold,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  timerRow: { marginBottom: 14, gap: 8 },
  timerLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  timerLabel: { fontSize: 13, fontFamily: FONTS.lato, color: '#D8CEF2' },
  timerPills: { flexDirection: 'row', gap: 8 },
  timerPill: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: BTN_RADIUS,
    backgroundColor: 'rgba(255,255,255,0.08)',
    alignItems: 'center',
  },
  timerPillActive: { backgroundColor: LAV },
  timerPillText: { fontSize: 13, fontFamily: FONTS.latoBold, fontWeight: '700', color: '#D8CEF2' },
  timerPillTextActive: { color: '#FFFFFF' },
  trackList: { gap: 10 },
  trackRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: CARD_RADIUS,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1,
    borderColor: 'transparent',
  },
  trackRowSelected: {
    borderColor: 'rgba(230,63,105,0.65)',
    backgroundColor: 'rgba(230,63,105,0.14)',
  },
  trackIcon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255,255,255,0.10)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  trackIconSelected: { backgroundColor: ROSE },
  trackTitle: { fontSize: 15, fontFamily: FONTS.latoBold, fontWeight: '700', color: '#FFFFFF' },
  trackSub: { fontSize: 12.5, fontFamily: FONTS.lato, color: '#C7BCE8', marginTop: 2 },
  premiumChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(240,182,64,0.16)',
  },
  premiumChipText: { fontSize: 12, fontFamily: FONTS.latoBold, fontWeight: '700', color: GOLD },
  bedtimeStoryCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderRadius: CARD_RADIUS,
    padding: 12,
  },
  bedtimeThumbWrap: {
    width: 64,
    height: 52,
    borderRadius: IMAGE_RADIUS,
    overflow: 'hidden',
    flexShrink: 0,
  },
  bedtimeThumb: { width: '100%', height: '100%' },
  bedtimeStoryEyebrow: {
    fontSize: 14,
    fontFamily: FONTS.latoBold,
    fontWeight: '700',
    color: '#D8CEF2',
  },
  bedtimeStoryTitle: {
    fontSize: 16.5,
    fontFamily: FONTS.loraBold,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  psalmCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: 'rgba(134,107,192,0.28)',
    borderRadius: CARD_RADIUS + 2,
    padding: 16,
    borderWidth: 1,
    borderColor: 'rgba(201,183,244,0.32)',
  },
  psalmIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: LAV,
    alignItems: 'center',
    justifyContent: 'center',
  },
  psalmTitle: { fontSize: 16, fontFamily: FONTS.loraBold, fontWeight: '600', color: '#FFFFFF' },
  psalmSub: { fontSize: 13, fontFamily: FONTS.lato, color: '#DDD5F5', marginTop: 2 },
});
