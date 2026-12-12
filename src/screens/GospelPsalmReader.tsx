import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View, Text, ScrollView, TouchableOpacity, StyleSheet, ImageBackground, Image,
  ActivityIndicator, AppState,
  type NativeSyntheticEvent, type NativeScrollEvent, type LayoutChangeEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useIsFocused } from '@react-navigation/native';
import Feather from '@expo/vector-icons/Feather';
import AnimatedIllustration from '../components/shared/AnimatedIllustration';
import * as Clipboard from 'expo-clipboard';
import { useAudioPlayer } from 'expo-audio';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import { safeEntering } from '../utils/safeEntering';
import { ROSE, GOLD, LAV, TXT, TXTSUB, BG, P, FONTS, BTN_RADIUS, CARD_RADIUS, IMAGE_RADIUS } from '../constants/theme';
import {
  AnimatedProgressBar,
  CelebrationConfetti,
  SparkBurst,
  StaggerReveal,
  usePopShake,
} from '../components/shared/CelebrationMotion';
import { gpGospelHeroUrl, gpPsalmHeroUrl } from '../constants/gpHeroImages';
import { useGospelsPsalms, type Slot } from '../state/GospelsPsalmsContext';
import { useAudioMini } from '../state/AudioMiniContext';
import { usePrayerBackgrounds } from '../state/PrayerBackgroundsContext';
import { useTranslation } from '../state/TranslationsContext';
import { useReaderTheme } from '../state/ReaderThemeContext';
import { fetchChapter, type Verse } from '../services/bibleService';
import { localizeBookName } from '../constants/bibleBookNames';
import { useT } from '../i18n/useT';
import { logEvent } from '../services/firebase';
import { markFirstAmenCompleted, maybeShowInterstitial, maybeShowOnboardingInterstitial, showInterstitialAfterNavigation } from '../services/ads';
import type { RootStackScreenProps } from '../navigation/types';
import { GOSPELS_PSALMS_PLAN, type PsalmRef, type GPlanDay } from '../constants/gospelsPsalmsPlan';
import { tallyRender } from '../services/renderStorm';
import { useAdAudioPause } from '../services/adAudio';
import { isInterstitialVisible } from '../services/interstitialVisibility';
import { applyMixAudioMode } from '../services/audioSession';

// Gospel & Psalm reader. Morning shows a Gospel chapter + a Psalm; Evening
// shows the Psalm alone. Layout mirrors the daily-verse reading screen the
// user referenced: hero art (per-chapter piece from gpHeroImages, layered
// over the slot's prayer background as instant placeholder + offline
// fallback) → section title + reference rule → serif body, with
// share / copy actions, a background-music toggle in the header, and an Amen
// button that marks the slot done. All colours/fonts are the app's own.

interface Section {
  caption: string;     // "Gospels of the Day" / "Psalms of the Day"
  reference: string;   // "Matthew 7" / "Psalms 47:2-7"
  body: string;        // joined verse text
}

function rangeText(verses: Verse[], ref?: PsalmRef): string {
  let vs = verses;
  if (ref?.vStart != null && ref?.vEnd != null) {
    vs = verses.filter(v => v.verse >= ref.vStart! && v.verse <= ref.vEnd!);
  }
  return vs.map(v => v.text.trim()).join('\n');
}

// `psalmBook` = the localized name for Psalms (e.g. "诗篇"), so the reference
// line follows the UI language instead of always reading "Psalms".
function psalmReference(ref: PsalmRef, psalmBook: string): string {
  return ref.vStart != null && ref.vEnd != null
    ? `${psalmBook} ${ref.chapter}:${ref.vStart}-${ref.vEnd}`
    : `${psalmBook} ${ref.chapter}`;
}

export default function GospelPsalmReader({ route, navigation }: RootStackScreenProps<'GospelPsalm'>) {
  tallyRender('GospelPsalmReader');
  const { slot } = route.params;
  const insets = useSafeAreaInsets();
  const isFocused = useIsFocused();
  const t = useT();
  const { total, round, markDone, morning: mView, evening: eView, planComplete } = useGospelsPsalms();
  const prayerBg = usePrayerBackgrounds();
  const { current: translation } = useTranslation();
  const { palette: readerTheme } = useReaderTheme();
  const morning = slot === 'morning';
  // Per-slot view — morning and evening advance independently, so THIS
  // reader renders its own slot's current day.
  const sv = morning ? mView : eView;
  const today = sv.today;
  const accent = morning ? ROSE : LAV;

  const [sections, setSections] = useState<Section[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [copied, setCopied] = useState(false);
  const [retry, setRetry] = useState(0);   // bump to re-run the fetch after a failure

  // End any Bible chapter narration still playing before the ambient music
  // starts: the app-wide MIX audio mode lets both play, and a chapter read
  // aloud under the reader's music is never right — PrayerFlow does the same
  // on its mount (review 2026-09-24).
  const { stopNarration } = useAudioMini();
  useEffect(() => {
    stopNarration();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Background music — ambient (NOT the spoken narration). Per user, this must
  // sound DIFFERENT from the Verse-card music (which plays this slot's track),
  // so we deliberately pull the OPPOSITE slot's track. Auto-plays on enter.
  // Memoized so the source object identity is stable — otherwise useAudioPlayer
  // rebuilds the player on every render (stutter / leaked handles).
  const musicSlot = morning ? 'evening' : 'morning';
  const rawAudioSource = prayerBg.audioFor(musicSlot);
  const audioSourceKey = rawAudioSource == null
    ? ''
    : (typeof rawAudioSource === 'number' ? `asset:${rawAudioSource}` : String(rawAudioSource.uri ?? ''));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const audioSource = useMemo(() => rawAudioSource, [audioSourceKey]);
  const player = useAudioPlayer(audioSource ?? null, { keepAudioSessionActive: true });
  const [musicOn, setMusicOn] = useState(true);   // auto-play on enter
  const musicOnRef = useRef(musicOn);
  musicOnRef.current = musicOn;
  const audioSourceRef = useRef(audioSource);
  audioSourceRef.current = audioSource;
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; try { player.pause(); } catch {} };
  }, [player]);
  useEffect(() => {
    if (!audioSource) return;
    let cancelled = false;
    try {
      player.loop = true;
      if (musicOn) {
        let alreadyPlaying = false;
        try { alreadyPlaying = player.playing; } catch { /* ignore */ }
        if (!alreadyPlaying) {
          void applyMixAudioMode().then(() => {
            if (cancelled || !mountedRef.current || !musicOnRef.current || AppState.currentState !== 'active' || !navigation.isFocused() || isInterstitialVisible()) return;
            try { player.play(); } catch {}
          });
        }
      } else {
        player.pause();
      }
    } catch { /* player may be null on unsupported envs */ }
    return () => { cancelled = true; };
  }, [musicOn, audioSource, player, navigation]);
  // Pause on background OR blur; resume on foreground only if still mounted,
  // focused, active, and user still wants music on.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s !== 'active') {
        try { player.pause(); } catch {}
      } else if (mountedRef.current && musicOnRef.current && audioSourceRef.current && navigation.isFocused()) {
        void applyMixAudioMode().then(() => {
          if (!mountedRef.current || !musicOnRef.current || AppState.currentState !== 'active' || !navigation.isFocused() || isInterstitialVisible()) return;
          try { player.play(); } catch {}
        });
      }
    });
    const unsubBlur = navigation.addListener('blur', () => {
      try { player.pause(); } catch {}
    });
    return () => { sub.remove(); unsubBlur(); };
  }, [player, navigation]);
  // And for an interstitial, which on iOS changes no AppState (services/adAudio).
  useAdAudioPause(
    () => { let was = false; try { was = player.playing; } catch {} try { player.pause(); } catch {} return was; },
    () => {
      void applyMixAudioMode().then(() => {
        if (!mountedRef.current || !musicOnRef.current || !audioSourceRef.current || AppState.currentState !== 'active' || !navigation.isFocused() || isInterstitialVisible()) return;
        try { player.play(); } catch {}
      });
    },
  );

  // Fetch the day's scripture. Morning = gospel chapter + morning psalm;
  // evening = evening psalm only. Verse text comes from the corpus CDN
  // (cached by fetchChapter), so a revisit is instant + offline-safe.
  useEffect(() => {
    let cancelled = false;
    setSections(null);
    setFailed(false);
    // A passage swap (the midnight tick moves `today`, the round reset) re-locks
    // Amen: the ScrollView remounts with the new text, but the unlock and the
    // measurements it was derived from belonged to the reading she had already
    // finished — one tap credited the next day unread (review 2026-09-24).
    // Both refs go too, so a short passage re-measures from zero.
    setAtBottom(false);
    scrollLayoutH.current = 0;
    contentH.current = 0;
    (async () => {
      try {
        const psalmBook = localizeBookName(translation.code, 'psalms', 'Psalms');
        const out: Section[] = [];
        if (morning) {
          const g = await fetchChapter(translation.id, translation.source, today.gospel.bookSlug, today.gospel.chapter);
          out.push({
            caption: t('gp.gospelsOfDay'),
            reference: `${localizeBookName(translation.code, today.gospel.bookSlug, today.gospel.bookName)} ${today.gospel.chapter}`,
            body: rangeText(g.verses),
          });
        }
        const pref = morning ? today.morningPsalm : today.eveningPsalm;
        const ps = await fetchChapter(translation.id, translation.source, 'psalms', pref.chapter);
        out.push({
          caption: t('gp.psalmsOfDay'),
          reference: psalmReference(pref, psalmBook),
          body: rangeText(ps.verses, pref),
        });
        if (!cancelled) setSections(out);
      } catch {
        if (!cancelled) setFailed(true);
      }
    })();
    return () => { cancelled = true; };
  }, [morning, today, translation.id, translation.source, retry]);

  // Prefetch caching: warm BOTH today's full set and TOMORROW's into the
  // fetchChapter AsyncStorage cache (fire-and-forget). Per user — so a user
  // who opens the app on a no-signal subway the next day still has that day's
  // Gospel + Psalms available offline. fetchChapter no-ops when already cached.
  const warmDay = useCallback((d?: GPlanDay) => {
    if (!d) return;
    const f = (slug: string, ch: number) =>
      fetchChapter(translation.id, translation.source, slug, ch).catch(() => {});
    f(d.gospel.bookSlug, d.gospel.chapter);
    f('psalms', d.morningPsalm.chapter);
    f('psalms', d.eveningPsalm.chapter);
    // Hero art rides the same warm: RN's native disk cache holds it, so the
    // no-signal-subway day gets its pictures along with its text.
    Image.prefetch(gpGospelHeroUrl(d.gospel)).catch(() => {});
    Image.prefetch(gpPsalmHeroUrl(d.morningPsalm)).catch(() => {});
    Image.prefetch(gpPsalmHeroUrl(d.eveningPsalm)).catch(() => {});
  }, [translation.id, translation.source]);
  useEffect(() => {
    // Warm BOTH slots' current day + their tomorrows — the two slots may sit
    // on different plan days now. fetchChapter dedupes, so overlap costs nil.
    warmDay(mView.today);
    if (mView.day < total) warmDay(GOSPELS_PSALMS_PLAN[mView.day]); // day is 1-based → index = tomorrow
    warmDay(eView.today);
    if (eView.day < total) warmDay(GOSPELS_PSALMS_PLAN[eView.day]);
  }, [mView.today, mView.day, eView.today, eView.day, total, warmDay]);

  const heroImg = useMemo(() => prayerBg.imageFor(slot), [prayerBg, slot]);

  // Per-chapter hero art (owner 2026-09-05). Morning hero = the day's Gospel
  // chapter piece; evening hero = the evening Psalm's. The morning Psalm gets
  // its own piece above its section (that's where the Psalm-18 range art
  // lands, days 29/30). The prayer background stays underneath as instant
  // placeholder + offline fallback; a failed load just leaves it showing.
  const chapterArtUrl = morning ? gpGospelHeroUrl(today.gospel) : gpPsalmHeroUrl(today.eveningPsalm);
  const psalmArtUrl = morning ? gpPsalmHeroUrl(today.morningPsalm) : null;
  const [chapterArtBroken, setChapterArtBroken] = useState(false);
  const [psalmArtBroken, setPsalmArtBroken] = useState(false);
  useEffect(() => { setChapterArtBroken(false); setPsalmArtBroken(false); }, [chapterArtUrl, psalmArtUrl]);

  // Copy the WHOLE reading (all sections) — replaces the old per-section share,
  // which used the verse-card template that truncated the long Gospel+Psalm.
  const onCopyAll = async () => {
    if (!sections) return;
    const text = sections.map(s => `${s.caption}\n${s.reference}\n\n${s.body}`).join('\n\n———\n\n');
    await Clipboard.setStringAsync(text).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  // After Amen, show a celebration overlay (instead of jumping straight back)
  // so the reading clearly registers — and, importantly, it tells the user WHY
  // the "Day N/89" counter doesn't move yet (it advances the next calendar day
  // once both slots are done). Continue there returns home.
  const [showDone, setShowDone] = useState(false);
  const onAmen = () => {
    markDone(slot);
    logEvent('gospel_psalm_complete', { slot, day: sv.day, round });
    setShowDone(true);
    // If this Gospel/Psalm reading is the user's very first Amen ever, unlock
    // the First-Amen ad gate and present the preloaded first-open interstitial
    // over the inline celebration view (matching PrayerFlow.handleAmen).
    if (markFirstAmenCompleted()) {
      setMusicOn(false);
      if (!maybeShowOnboardingInterstitial()) {
        maybeShowInterstitial('gospel_end');
      }
    }
  };

  // Amen stays disabled (grey) until the reader has been scrolled to the end,
  // so the user can only complete after reading the whole passage (per user).
  // Short passages that fit on screen with no scroll enable immediately (see
  // onContentSizeChange) so the button is never permanently stuck.
  const [atBottom, setAtBottom] = useState(false);
  const scrollLayoutH = useRef(0);
  const contentH = useRef(0);
  // If the passage fits on screen (not scrollable) there's nothing to scroll
  // past, so Amen unlocks immediately. We can only know this once BOTH the
  // viewport height (onLayout) and content height (onContentSizeChange) are in,
  // and those two callbacks can fire in either order — so recompute from both.
  const maybeUnlockShort = () => {
    if (scrollLayoutH.current > 0 && contentH.current > 0 && contentH.current <= scrollLayoutH.current + 4) {
      setAtBottom(true);
    }
  };
  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
    if (contentOffset.y + layoutMeasurement.height >= contentSize.height - 28) setAtBottom(true);
  };
  const onScrollLayout = (e: LayoutChangeEvent) => { scrollLayoutH.current = e.nativeEvent.layout.height; maybeUnlockShort(); };
  const onContentSizeChange = (_w: number, h: number) => { contentH.current = h; maybeUnlockShort(); };

  // Juicy one-shot unlock pop when scrolling to the bottom enables Amen.
  const amenPop = usePopShake();
  const [amenSparkKey, setAmenSparkKey] = useState(0);
  const prevAtBottomRef = useRef(false);
  useEffect(() => {
    if (atBottom && !prevAtBottomRef.current) {
      amenPop.triggerPop(1.07);
      setAmenSparkKey(k => k + 1);
    }
    prevAtBottomRef.current = atBottom;
  }, [atBottom, amenPop]);

  return (
    <View style={[styles.root, { backgroundColor: readerTheme.bg }]}>
      {isFocused && <StatusBar style={readerTheme.isDark ? 'light' : 'dark'} />}
      {/* Header */}
      <View style={[styles.header, { paddingTop: insets.top + 6, backgroundColor: readerTheme.bg }]}>
        <TouchableOpacity onPress={() => navigation.goBack()} hitSlop={12} style={styles.headerBtn}>
          <Feather name="chevron-left" size={26} color={readerTheme.txt} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: readerTheme.txt }]} numberOfLines={1}>{t('gp.readerTitle')}</Text>
        <TouchableOpacity onPress={() => setMusicOn(m => !m)} hitSlop={12} style={styles.headerBtn} disabled={!audioSource}>
          <Feather
            name="music"
            size={22}
            color={!audioSource ? readerTheme.dimTxt : musicOn ? accent : readerTheme.txt}
          />
        </TouchableOpacity>
      </View>

      {!sections && !failed && (
        <View style={styles.center}><ActivityIndicator color={accent} /></View>
      )}
      {failed && (
        <View style={styles.center}>
          <Text style={[styles.errText, { color: readerTheme.sub }]}>{t('gp.loadError')}</Text>
          <TouchableOpacity
            onPress={() => { setFailed(false); setSections(null); setRetry(r => r + 1); }}
            activeOpacity={0.85}
            style={[styles.retryBtn, { backgroundColor: accent }]}
          >
            <Text style={styles.retryText}>{t('common.retry')}</Text>
          </TouchableOpacity>
        </View>
      )}

      {sections && (
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingBottom: insets.bottom + 130 }}
          onScroll={onScroll}
          scrollEventThrottle={16}
          onLayout={onScrollLayout}
          onContentSizeChange={onContentSizeChange}
        >
          <ImageBackground source={heroImg} style={styles.hero} resizeMode="cover" onError={() => prayerBg.reportImageFailure(slot)}>
            {!chapterArtBroken && (
              <Image
                source={{ uri: chapterArtUrl }}
                style={StyleSheet.absoluteFill}
                resizeMode="cover"
                onError={() => setChapterArtBroken(true)}
              />
            )}
          </ImageBackground>

          {sections.map((s, i) => (
            <Animated.View key={s.caption} entering={safeEntering(FadeIn.duration(320).delay(i * 80))} style={styles.sectionWrap}>
              {/* Morning's Psalm section carries its own art piece (i === 1 is
                  the Psalm — morning sections are [gospel, psalm]). No
                  placeholder block: a failed load collapses to nothing. */}
              {morning && i === 1 && psalmArtUrl && !psalmArtBroken && (
                <Image
                  source={{ uri: psalmArtUrl }}
                  style={styles.sectionArt}
                  resizeMode="cover"
                  onError={() => setPsalmArtBroken(true)}
                />
              )}
              <Text style={[styles.sectionCaption, { color: readerTheme.txt }]}>{s.caption}</Text>
              <Text style={[styles.refText, { color: readerTheme.sub }]}>{s.reference}</Text>
              {/* Each verse rendered as its own paragraph so we can give a 10px
                  after-gap (per user); Merriweather body, line-height −10%. */}
              {s.body.split('\n').filter(Boolean).map((para, j) => (
                <Text key={j} style={[styles.body, { color: readerTheme.txt }]}>{para}</Text>
              ))}
            </Animated.View>
          ))}

          {/* Single Copy button — copies the entire reading (share removed:
              the verse-card share template truncated the long Gospel+Psalm). */}
          <TouchableOpacity onPress={onCopyAll} activeOpacity={0.8} style={styles.copyAllBtn}>
            <Feather name="copy" size={18} color={accent} />
            <Text style={[styles.copyAllText, { color: accent }]}>{t('common.copy')}</Text>
          </TouchableOpacity>
        </ScrollView>
      )}

      {/* Amen — marks this slot complete. Pinned to the bottom over the scroll.
          Disabled (grey) until the passage is scrolled to the end. */}
      <View style={[styles.amenWrap, { paddingBottom: insets.bottom + 24 }]} pointerEvents="box-none">
        <Animated.View style={[styles.amenPopWrap, amenPop.animatedStyle]}>
          <SparkBurst triggerKey={amenSparkKey} color={accent} secondaryColor={GOLD} size={130} compact style={StyleSheet.absoluteFillObject} />
          <TouchableOpacity
            onPress={atBottom ? onAmen : undefined}
            disabled={!atBottom}
            activeOpacity={0.9}
            style={[styles.amenBtn, atBottom ? { backgroundColor: accent } : styles.amenBtnDisabled]}
          >
            <Text style={[styles.amenText, !atBottom && styles.amenTextDisabled]}>{t('prayerFlow.amen')}</Text>
          </TouchableOpacity>
        </Animated.View>
      </View>

      {copied && (
        <View style={[styles.toast, { bottom: insets.bottom + 90 }]} pointerEvents="none">
          <Text style={styles.toastText}>{t('common.copied')}</Text>
        </View>
      )}

      {showDone && (
        <GPDoneCard
          slot={slot}
          day={sv.day}
          total={total}
          slotComplete={sv.complete}
          planComplete={planComplete}
          nextRound={round + 1}
          accent={accent}
          onContinue={() => {
            // popToTop, NOT goBack: tapping a reminder while a reader is open
            // can stack PrayerFlow→(replace)→a second reader on top of a stale
            // first one — goBack would land on that stale reader instead of
            // home. popToTop always lands on Tabs; in the normal single-reader
            // stack it's identical to goBack.
            navigation.popToTop();
            // Interstitial at this natural break — reading is complete and the
            // user is returning home. Frequency-capped (60s floor) + remove-ads
            // aware inside the service, so it won't double-pop with a just-shown
            // prayer_end ad. AFTER the pop, never before: this reader is a
            // fullScreenModal, and on iOS an ad presented from it was dismissed
            // together with it (services/ads.ts, the presented-controller rule).
            showInterstitialAfterNavigation('gospel_end');
          }}
        />
      )}
    </View>
  );
}

// Completion celebration shown after Amen. Single-slot (morning and evening
// advance independently now, so cross-slot pills would mislead): confirms the
// reading, then one message — round complete / this slot's 89 all done /
// "day N+1 continues tomorrow" — so the pacing never looks "stuck".

function GPDoneCard({
  slot, day, total, slotComplete, planComplete, nextRound, accent, onContinue,
}: {
  slot: Slot; day: number; total: number;
  slotComplete: boolean; planComplete: boolean; nextRound: number;
  accent: string; onContinue: () => void;
}) {
  const t = useT();
  const insets = useSafeAreaInsets();

  const message = planComplete
    ? t('gpDone.roundComplete', { round: nextRound })
    : slotComplete
      ? t(slot === 'morning' ? 'gpDone.morningAllDone' : 'gpDone.eveningAllDone')
      : t('gpDone.nextTomorrow', { next: Math.min(total, day + 1) });

  const pct = Math.min(100, Math.round((day / Math.max(1, total)) * 100));
  const prevPct = Math.max(0, Math.round(((day - 1) / Math.max(1, total)) * 100));
  const isGrand = planComplete || slotComplete;

  return (
    <View style={[styles.doneOverlay, { paddingTop: insets.top + 16, paddingBottom: Math.max(insets.bottom, 16) + 12 }]}>
      <CelebrationConfetti active />
      <ScrollView
        bounces={false}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.doneScrollContent}
        style={{ width: '100%' }}
      >
        <StaggerReveal delay={0} distance={14} scaleFrom={0.78} spring style={styles.checkWrap}>
          <AnimatedIllustration name={isGrand ? 'plan_complete' : 'prayer_hands_star'} size={176} />
        </StaggerReveal>

        <StaggerReveal delay={140} distance={16} spring>
          <Text style={styles.doneTitle}>
            {slot === 'morning' ? t('gpDone.morningTitle') : t('gpDone.eveningTitle')}
          </Text>
        </StaggerReveal>
        <StaggerReveal delay={220} distance={14} style={{ width: '78%', alignItems: 'center' }}>
          <Text style={styles.doneDay}>
            {t('gpDone.dayOf', { day, total })}
          </Text>
          <AnimatedProgressBar
            pct={pct}
            prevPct={prevPct}
            delay={300}
            duration={820}
            color={isGrand ? GOLD : accent}
            height={8}
            shimmer
            style={{ width: '100%', marginTop: 12 }}
          />
        </StaggerReveal>

        <StaggerReveal delay={340} distance={14}>
          <Text style={styles.doneMsg}>
            {message}
          </Text>
        </StaggerReveal>
      </ScrollView>

      <StaggerReveal delay={440} distance={16} style={styles.doneBtnWrap}>
        <TouchableOpacity onPress={onContinue} activeOpacity={0.9} style={[styles.doneBtn, { backgroundColor: accent }]}>
          <Text style={styles.doneBtnText}>{t('common.continue')}</Text>
        </TouchableOpacity>
      </StaggerReveal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#FBF7F6' },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: P, paddingBottom: 8,
  },
  headerBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { flex: 1, textAlign: 'center', marginHorizontal: 8, fontSize: 19, fontWeight: '600', color: TXT, fontFamily: FONTS.loraBold },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  errText: { fontSize: 15, color: TXTSUB, fontFamily: FONTS.lato, letterSpacing: 0.4, textAlign: 'center', paddingHorizontal: 32 },
  retryBtn: { marginTop: 18, height: 44, borderRadius: 22, paddingHorizontal: 28, alignItems: 'center', justifyContent: 'center' },
  retryText: { color: '#fff', fontSize: 15, fontWeight: '700', fontFamily: FONTS.latoBold, letterSpacing: 0.4 },
  hero: { width: '100%', height: 215, backgroundColor: '#EADFE8' },
  sectionWrap: { paddingHorizontal: P + 7, paddingTop: 26 },
  // Morning-Psalm art piece: inset + rounded like the app's cards, 3:2-ish
  // crop of the 1280×853 source. Sits above the section caption.
  sectionArt: { width: '100%', height: 190, borderRadius: IMAGE_RADIUS, marginBottom: 22, backgroundColor: '#EADFE8' },
  sectionCaption: {
    fontSize: 25, fontWeight: '600', color: TXT, fontFamily: FONTS.loraBold,
    textAlign: 'center', marginBottom: 8,
  },
  refText: { fontSize: 15, color: TXTSUB, fontFamily: FONTS.latoBold, fontWeight: '700', letterSpacing: 0.3, textAlign: 'center', marginBottom: 20 },
  body: {
    // Reading serif body — tightened ~10% line-height per docs/design-principles.md.
    fontFamily: FONTS.merriweather,
    fontSize: 17.82,
    lineHeight: 28.5,
    color: TXT,
    marginBottom: 14,
  },
  copyAllBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    alignSelf: 'center', marginTop: 18, paddingVertical: 10, paddingHorizontal: 18,
  },
  copyAllText: { fontSize: 15, fontWeight: '700', fontFamily: FONTS.latoBold, letterSpacing: 0.4 },
  amenWrap: {
    position: 'absolute', left: 0, right: 0, bottom: 0,
    paddingHorizontal: P + 7, alignItems: 'center',
  },
  amenPopWrap: {
    width: '100%',
    alignSelf: 'stretch',
  },
  amenBtn: {
    width: '100%', height: 50.54, borderRadius: BTN_RADIUS, paddingHorizontal: 24,
    alignItems: 'center', justifyContent: 'center',
  },
  // Locked state until the passage is read to the end — flat grey, no shadow.
  amenBtnDisabled: {
    backgroundColor: '#DEDAE3',
  },
  amenText: { color: '#fff', fontSize: 18, fontWeight: '600', letterSpacing: 0.5, fontFamily: FONTS.loraBold },   // '700' makes Android drop Lora for system sans (§1)
  amenTextDisabled: { color: '#A49DAE' },
  toast: {
    position: 'absolute', alignSelf: 'center',
    backgroundColor: 'rgba(30,27,46,0.88)', paddingHorizontal: 18, paddingVertical: 10, borderRadius: 20,
  },
  toastText: { color: '#fff', fontSize: 14, fontFamily: FONTS.latoBold, letterSpacing: 0.4 },

  // Completion celebration overlay — flat warm paper ground (no pastel gradient).
  doneOverlay: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 30,
    backgroundColor: BG,
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 30,
  },
  doneScrollContent: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingBottom: 16,
  },
  // Fixed box for the congrats lottie (the celebration mark itself — the old
  // accent circle + check that stacked on top of it was removed per user).
  // Owns the gap to the title below.
  checkWrap: { width: 260, height: 180, alignItems: 'center', justifyContent: 'center', marginBottom: 16 },
  // +15 % (260×180 → 299×207) per user; centered in the same 260×180 footprint
  // so the title gap below doesn't move — the lottie just overflows evenly.
  congratsLottie: { width: 299, height: 207 },
  doneTitle: {
    fontSize: 26, fontWeight: '600', fontFamily: FONTS.loraBold, color: TXT,
    textAlign: 'center', marginBottom: 8,
  },
  doneDay: {
    fontSize: 14, fontFamily: FONTS.lato, color: TXTSUB, letterSpacing: 0.5,
    textTransform: 'uppercase', marginBottom: 22,
  },
  doneMsg: {
    fontSize: 17.05, fontFamily: FONTS.lato, letterSpacing: 0.4, color: 'rgba(30,27,46,0.72)',   // 15.5 → 17.05 (+10 % per user)
    textAlign: 'center', lineHeight: 25.3, marginBottom: 60, paddingHorizontal: 10,               // marginBottom 30 → 60 (CTA gap +30 px per user)
  },
  doneBtnWrap: { alignSelf: 'stretch', paddingHorizontal: 8 },
  // Matches the app's canonical CTA (ROSE, BTN_RADIUS, sans-serif bold) — the
  // radius was a full 26 pill before; now identical to buttons elsewhere.
  doneBtn: {
    height: 52, borderRadius: BTN_RADIUS, alignItems: 'center', justifyContent: 'center',
  },
  doneBtnText: { color: '#FFFFFF', fontSize: 18, fontWeight: '700', letterSpacing: 0.3, fontFamily: FONTS.sansBold },
});
