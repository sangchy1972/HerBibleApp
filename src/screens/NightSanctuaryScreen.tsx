import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import Feather from '@expo/vector-icons/Feather';
import { useAudioPlayer } from 'expo-audio';
import {
  BUNDLED_PIANO_AUDIO,
  NIGHT_AMBIENT_TRACKS,
  SLEEP_TIMER_OPTIONS,
  reflectionPairForDay,
  sleepFadeVolume,
  type NightAmbientTrack,
  type NightMoodChoice,
  type SleepTimerMinutes,
} from '../constants/nightSanctuary';
import { LAV, ROSE, GOLD, FONTS, CARD_RADIUS, BTN_RADIUS } from '../constants/theme';
import { usePremium } from '../state/PremiumContext';
import { useDisplayScale } from '../state/DisplayScaleContext';
import { useTranslation } from '../state/TranslationsContext';
import { usePrayerBackgrounds } from '../state/PrayerBackgroundsContext';
import { useAdAudioPause } from '../services/adAudio';
import { localizeReference } from '../services/parseReference';
import { logEvent } from '../services/firebase';
import { useT } from '../i18n/useT';
import type { RootStackScreenProps } from '../navigation/types';

// Night Sanctuary (PRD-3):
//   1. Optional 10-second binary evening check-in (Grateful vs Heavy Heart)
//      with a tailored calming Scripture promise.
//   2. Calming Ambient Audio mixer (Peaceful Piano free + 4 Mixkit nature loops
//      for Premium, graceful offline fallback to bundled piano).
//   3. Sleep Timer (15 / 30 / 45 / 60 min) with smooth 15-second linear volume
//      fade-out and `useAdAudioPause` compliance.
//   4. One-tap shortcut into Tonight's Bedtime Psalm reader.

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

export default function NightSanctuaryScreen({ navigation, route }: RootStackScreenProps<'NightSanctuary'>) {
  const insets = useSafeAreaInsets();
  const t = useT();
  const { hasPremium } = usePremium();
  const { fs } = useDisplayScale();
  const { current: translation } = useTranslation();
  const prayerBg = usePrayerBackgrounds();

  const [mood, setMood] = useState<NightMoodChoice | null>(null);
  const [activeTrack, setActiveTrack] = useState<NightAmbientTrack>(NIGHT_AMBIENT_TRACKS[0]);
  const [playing, setPlaying] = useState(false);
  const [timerMin, setTimerMin] = useState<SleepTimerMinutes>(15);
  const [remainingSec, setRemainingSec] = useState<number>(15 * 60);

  useEffect(() => {
    logEvent('night_sanctuary_open', { from: route.params?.from ?? 'home' });
  }, [route.params?.from]);

  const eveningBgAudio = useMemo(() => prayerBg.audioFor('evening'), [prayerBg]);
  const audioSource = useMemo(() => {
    if (!activeTrack.remoteUrl) return eveningBgAudio ?? BUNDLED_PIANO_AUDIO;
    return { uri: activeTrack.remoteUrl };
  }, [activeTrack, eveningBgAudio]);

  const player = useAudioPlayer(audioSource);
  const playingRef = useRef(playing);
  playingRef.current = playing;

  useEffect(() => {
    try { player.loop = true; } catch {}
  }, [player]);

  // Respect global ad audio pause contract (dev-guide §5).
  useAdAudioPause(
    () => {
      const was = playingRef.current;
      if (was) { try { player.pause(); } catch {} }
      return was;
    },
    () => {
      if (playingRef.current) { try { player.play(); } catch {} }
    },
  );

  // Sync play/pause & clean up on unmount.
  useEffect(() => {
    try {
      if (playing) {
        player.volume = sleepFadeVolume(remainingSec);
        player.play();
      } else {
        player.pause();
      }
    } catch { /* degrade cleanly */ }
  }, [playing, player, activeTrack]);

  useEffect(() => () => {
    try { player.pause(); } catch {}
  }, [player]);

  // Sleep timer countdown with 15-second linear fade-out.
  useEffect(() => {
    if (!playing) return undefined;
    const id = setInterval(() => {
      setRemainingSec((prev) => {
        const next = prev - 1;
        try { player.volume = sleepFadeVolume(next); } catch {}
        if (next <= 0) {
          setPlaying(false);
          try { player.pause(); } catch {}
          return timerMin * 60;
        }
        return next;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [playing, player, timerMin]);

  const pair = useMemo(() => reflectionPairForDay(dayOfYearNow()), []);
  const branchRef = mood === 'heavy'
    ? localizeReference(translation.code, pair.heavyRef)
    : localizeReference(translation.code, pair.gratefulRef);
  const branchText = mood === 'heavy' ? t(pair.heavyKey) : t(pair.gratefulKey);

  const selectTrack = (track: NightAmbientTrack) => {
    if (track.premium && !hasPremium) {
      logEvent('night_sanctuary_paywall_tap', { track: track.id });
      navigation.navigate('RemoveAds', { source: 'night' });
      return;
    }
    setActiveTrack(track);
    setRemainingSec(timerMin * 60);
    setPlaying(true);
    logEvent('night_sanctuary_play', { track: track.id, timer_min: timerMin });
  };

  const selectTimer = (m: SleepTimerMinutes) => {
    setTimerMin(m);
    setRemainingSec(m * 60);
    try { player.volume = 1; } catch {}
  };

  return (
    <LinearGradient
      colors={['#161229', '#221B3D', '#18142C']}
      style={[styles.root, { paddingTop: insets.top + 8 }]}
    >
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
              onPress={() => setPlaying(p => !p)}
            >
              <Feather name={playing ? 'pause' : 'play'} size={22} color="#FFFFFF" />
            </TouchableOpacity>
          </View>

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

        {/* Step 3: Tonight's Bedtime Psalm Reader Shortcut */}
        <TouchableOpacity
          style={styles.psalmCard}
          activeOpacity={0.88}
          onPress={() => {
            setPlaying(false);
            navigation.navigate('Tabs', { screen: 'bible', params: { bedtime: true } });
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
