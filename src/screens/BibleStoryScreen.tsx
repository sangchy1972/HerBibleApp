import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  BackHandler,
  Image,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { StatusBar } from 'expo-status-bar';
import { LinearGradient } from 'expo-linear-gradient';
import Feather from '@expo/vector-icons/Feather';
import { useAudioPlayer } from 'expo-audio';
import {
  BG,
  BLACK,
  BTN_RADIUS,
  CARD_RADIUS,
  FONTS,
  GREEN_DONE,
  IMAGE_RADIUS,
  P,
  ROSE,
  SERIF_BODY,
  SURFACE_WARM,
  TXT,
  TXTSUB,
} from '../constants/theme';
import {
  BIBLE_STORIES_CATALOG,
  BIBLE_STORY_SERIES_TITLE,
  bibleStoryCoverUrl,
  getBibleStoryMeta,
  type BibleStoryEpisode,
} from '../constants/bibleStoriesCatalog';
import { useBibleStories } from '../state/BibleStoriesContext';
import { useUILanguage } from '../state/UILanguageContext';
import { useAudioMini } from '../state/AudioMiniContext';
import { useT } from '../i18n/useT';
import type { LanguageCode } from '../state/TranslationsContext';
import type { RootStackScreenProps } from '../navigation/types';
import { resolveStoryBgmSource } from '../services/storyBgmService';
import { applyMixAudioMode } from '../services/audioSession';
import { useAdAudioPause } from '../services/adAudio';
import { isInterstitialVisible } from '../services/interstitialVisibility';
import { maybeShowInterstitial, showInterstitialAfterNavigation } from '../services/ads';
import { logEvent } from '../services/firebase';
import {
  AnimatedProgressBar,
  CelebrationBadgeHero,
  CelebrationConfetti,
  StaggerReveal,
} from '../components/shared/CelebrationMotion';
import BadgeIcon from '../components/BadgeIcon';

const EP01_FALLBACK = require('../../assets/story_ep01_hagar.webp');

// Approved v4 3-Act Immersive Micro-Episode Reader (docs/design-principles.md):
//   step 0: Full-bleed Kodak Portra cover hero + crisp >=14pt metadata + flat CTA
//   step 1..3: Clean warm #FBF7F6 reading canvas (NO repeated banner photo above text)
//              Act 1 Scene -> Act 2 Encounter -> Act 3 Reflection + Key Verse + Short Prayer
//   step 4: Settlement Achievement Ceremony with Lottie confetti + hexagonal brass enamel
//           badge + Season 1 episode progress + Bible chapter jump + Next Episode CTA.
type StepIndex = 0 | 1 | 2 | 3 | 4;

export default function BibleStoryScreen({
  route,
  navigation,
}: RootStackScreenProps<'BibleStory'>) {
  const { id, from } = route.params;
  const insets = useSafeAreaInsets();
  const t = useT();
  const { lang } = useUILanguage();
  const langKey = lang as LanguageCode;
  const { loadEpisode, markCompleted, completedIds, isCompleted } = useBibleStories();
  const { stopNarration } = useAudioMini();

  const meta = useMemo(() => getBibleStoryMeta(id) ?? BIBLE_STORIES_CATALOG[0], [id]);
  const [episode, setEpisode] = useState<BibleStoryEpisode | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [step, setStep] = useState<StepIndex>(0);
  const [coverBroken, setCoverBroken] = useState(false);
  const [bgmOn, setBgmOn] = useState(true);
  const [bgmReady, setBgmReady] = useState(false);
  const scrollRef = useRef<ScrollView>(null);

  const mountedRef = useRef(true);
  const loadReqRef = useRef(0);
  const stepRef = useRef<StepIndex>(0);
  stepRef.current = step;
  const isCompletedRef = useRef(isCompleted);
  isCompletedRef.current = isCompleted;
  const wasCompletedOnEntry = useRef(isCompleted(meta.id));
  const adFiredRef = useRef(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  // Single persistent audio player for the episode's verified CC0 BGM loop.
  const player = useAudioPlayer(null, { keepAudioSessionActive: true });
  const bgmOnRef = useRef(bgmOn);
  bgmOnRef.current = bgmOn;
  const bgmReadyRef = useRef(bgmReady);
  bgmReadyRef.current = bgmReady;

  const pauseBgmSafe = useCallback(() => {
    try { player.pause(); } catch { /* ignore */ }
  }, [player]);

  useAdAudioPause(
    () => {
      const was = bgmOnRef.current && bgmReadyRef.current;
      if (was) pauseBgmSafe();
      return was;
    },
    () => {
      if (!mountedRef.current || !bgmOnRef.current || !bgmReadyRef.current) return;
      if (AppState.currentState !== 'active' || !navigation.isFocused()) return;
      void applyMixAudioMode().then(() => {
        if (!mountedRef.current || !bgmOnRef.current || !bgmReadyRef.current) return;
        if (AppState.currentState !== 'active' || !navigation.isFocused() || isInterstitialVisible()) return;
        try { player.play(); } catch { /* ignore */ }
      });
    },
  );

  // Pause BGM when app backgrounds / screen locks; resume cleanly on return.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') {
        pauseBgmSafe();
      } else if (mountedRef.current && bgmOnRef.current && bgmReadyRef.current && navigation.isFocused()) {
        void applyMixAudioMode().then(() => {
          if (!mountedRef.current || !bgmOnRef.current || !bgmReadyRef.current) return;
          if (AppState.currentState !== 'active' || !navigation.isFocused() || isInterstitialVisible()) return;
          try { player.play(); } catch { /* ignore */ }
        });
      }
    });
    return () => sub.remove();
  }, [navigation, pauseBgmSafe, player]);

  const loadCurrent = useCallback(async () => {
    const reqId = ++loadReqRef.current;
    setLoading(true);
    setFailed(false);
    try {
      const ep = await loadEpisode(meta.id);
      if (!mountedRef.current || loadReqRef.current !== reqId) return;
      setEpisode(ep);
    } catch {
      if (!mountedRef.current || loadReqRef.current !== reqId) return;
      setFailed(true);
    } finally {
      if (mountedRef.current && loadReqRef.current === reqId) {
        setLoading(false);
      }
    }
  }, [loadEpisode, meta.id]);

  // Reset per-episode state ONLY when the episode id / entry / loader changes.
  // `isCompleted` is intentionally read via ref so marking the episode complete
  // on Step 4 NEVER re-triggers this effect or resets step back to 0.
  useEffect(() => {
    setEpisode(null);
    setStep(0);
    setCoverBroken(false);
    adFiredRef.current = false;
    wasCompletedOnEntry.current = isCompletedRef.current(meta.id);
    void loadCurrent();
    try {
      logEvent('bible_story_open', { id: meta.id, from: from ?? 'hub' });
    } catch { /* non-fatal */ }
  }, [meta.id, from, loadCurrent]);

  // Load and start ambient instrumental BGM once the episode opens.
  useEffect(() => {
    let alive = true;
    setBgmReady(false);
    void stopNarration();
    (async () => {
      try {
        await applyMixAudioMode();
        const resolved = await resolveStoryBgmSource(meta.bgmTrackId);
        if (!alive || !mountedRef.current) return;
        if (Platform.OS === 'android') {
          try { player.pause(); } catch { /* ignore */ }
        }
        player.replace({ uri: resolved.uri });
        player.loop = true;
        player.volume = 0.42;
        setBgmReady(true);
        if (bgmOnRef.current && AppState.currentState === 'active' && navigation.isFocused() && !isInterstitialVisible()) {
          player.play();
        }
      } catch {
        // Silent graceful degradation if offline and not cached yet.
      }
    })();
    return () => {
      alive = false;
      pauseBgmSafe();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [meta.bgmTrackId]);

  const toggleBgm = useCallback(() => {
    const next = !bgmOnRef.current;
    bgmOnRef.current = next;
    setBgmOn(next);
    if (next && bgmReadyRef.current) {
      void applyMixAudioMode().then(() => {
        if (!mountedRef.current || !bgmOnRef.current || !bgmReadyRef.current) return;
        if (AppState.currentState !== 'active' || !navigation.isFocused() || isInterstitialVisible()) return;
        try { player.play(); } catch { /* ignore */ }
      });
    } else {
      pauseBgmSafe();
    }
  }, [pauseBgmSafe, player]);

  const goStep = useCallback((next: StepIndex) => {
    const prev = stepRef.current;
    setStep(next);
    scrollRef.current?.scrollTo({ y: 0, animated: false });
    if (next === 4) {
      markCompleted(meta.id);
      try {
        logEvent('bible_story_complete', { id: meta.id });
      } catch { /* non-fatal */ }
    }
    // Natural reading breaks between story acts (Act 1→2, Act 2→3, Act 3→Done).
    // Respects the global 60s floor, First-Amen gate, remove-ads, and pauses/
    // resumes episode BGM cleanly via useAdAudioPause.
    if (next > prev && next >= 2 && next <= 4) {
      maybeShowInterstitial('story_step');
    }
  }, [markCompleted, meta.id]);

  const fireStoryEndAdOnce = useCallback(() => {
    if (adFiredRef.current || stepRef.current !== 4) return;
    adFiredRef.current = true;
    showInterstitialAfterNavigation('story_end');
  }, []);

  // Android hardware back: step back through Acts 3 -> 2 -> 1 -> 0 before
  // dismissing the screen; exit on Step 0 / Step 4 runs `beforeRemove`.
  useFocusEffect(
    useCallback(() => {
      if (Platform.OS !== 'android') return undefined;
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        if (stepRef.current >= 1 && stepRef.current <= 3) {
          goStep((stepRef.current - 1) as StepIndex);
          return true;
        }
        return false;
      });
      return () => sub.remove();
    }, [goStep]),
  );

  // Any removal (header X/back, swipe-down on iOS, hardware Back on Android):
  // always stop BGM cleanly and fire `story_end` once if leaving Step 4.
  useEffect(() => {
    const unsub = navigation.addListener('beforeRemove', () => {
      pauseBgmSafe();
      fireStoryEndAdOnce();
    });
    return unsub;
  }, [fireStoryEndAdOnce, navigation, pauseBgmSafe]);

  const onClose = useCallback(() => {
    pauseBgmSafe();
    navigation.goBack();
  }, [navigation, pauseBgmSafe]);

  // Reset the root stack across the fullScreenModal boundary (PlanDayDone rule)
  // so iOS never presents Tabs as a sheet stacked on top of BibleStory.
  const openInBible = useCallback(() => {
    pauseBgmSafe();
    fireStoryEndAdOnce();
    navigation.reset({
      index: 0,
      routes: [{
        name: 'Tabs',
        params: {
          screen: 'bible',
          params: {
            focus: {
              bookSlug: meta.bookSlug,
              chapter: meta.chapter,
              verseStart: meta.verseStart,
              verseEnd: meta.verseEnd,
            },
          },
        },
      }],
    });
  }, [fireStoryEndAdOnce, meta, navigation, pauseBgmSafe]);

  const openAllStories = useCallback(() => {
    pauseBgmSafe();
    fireStoryEndAdOnce();
    if (from === 'hub') {
      navigation.goBack();
    } else {
      navigation.reset({
        index: 1,
        routes: [{ name: 'Tabs' }, { name: 'BibleStoriesHub' }],
      });
    }
  }, [fireStoryEndAdOnce, from, navigation, pauseBgmSafe]);

  const nextEpisode = useMemo(() => {
    const idx = BIBLE_STORIES_CATALOG.findIndex(e => e.id === meta.id);
    if (idx < 0 || idx + 1 >= BIBLE_STORIES_CATALOG.length) return null;
    return BIBLE_STORIES_CATALOG[idx + 1];
  }, [meta.id]);

  const seriesLabel = BIBLE_STORY_SERIES_TITLE[meta.seriesId][langKey]
    ?? BIBLE_STORY_SERIES_TITLE[meta.seriesId].en;
  const fallbackTitle = meta.title[langKey] ?? meta.title.en;
  const displayTitle = episode?.title || fallbackTitle;
  const completedCountAfter = useMemo(() => {
    const set = new Set(completedIds);
    if (step === 4) set.add(meta.id);
    return set.size;
  }, [completedIds, step, meta.id]);

  // ── STEP 0: Full-Bleed Editorial Cover ────────────────────────────────────
  if (step === 0) {
    return (
      <View style={[styles.coverRoot, { backgroundColor: meta.accentBg }]}>
        <StatusBar style="light" />
        {/* Bundled fallback underneath remote image for Episode 1 so both iOS
            and Android render immediately with zero blank flash offline. */}
        {meta.id === 'ep01-hagar' && (
          <Image source={EP01_FALLBACK} style={StyleSheet.absoluteFillObject} resizeMode="cover" />
        )}
        {!coverBroken && (
          <Image
            source={{ uri: bibleStoryCoverUrl(meta.id) }}
            style={StyleSheet.absoluteFillObject}
            resizeMode="cover"
            onError={() => setCoverBroken(true)}
          />
        )}
        <LinearGradient
          colors={['rgba(16,14,20,0.38)', 'rgba(16,14,20,0.12)', 'rgba(16,14,20,0.88)']}
          locations={[0, 0.42, 1]}
          style={StyleSheet.absoluteFillObject}
          pointerEvents="none"
        />

        {/* Top chrome — clean back + minimal music toggle matching PlanDayWalk */}
        <View style={[styles.coverTopBar, { paddingTop: insets.top + 10 }]}>
          <TouchableOpacity
            onPress={onClose}
            style={styles.coverIconBtn}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel={t('common.back')}
          >
            <Feather name="chevron-left" size={24} color="#FFFFFF" />
          </TouchableOpacity>
          <TouchableOpacity
            onPress={toggleBgm}
            style={styles.coverIconBtn}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel={t('bibleStories.bgmToggle')}
          >
            <Feather name={bgmOn ? 'volume-2' : 'volume-x'} size={20} color="#FFFFFF" />
          </TouchableOpacity>
        </View>

        {/* Bottom editorial headline & crisp flat CTA */}
        <View style={[styles.coverFoot, { paddingBottom: insets.bottom + 26 }]}>
          <Text style={styles.coverMeta}>
            {seriesLabel} · {t('bibleStories.minShort', { n: meta.durationMin })}
          </Text>
          <Text style={styles.coverTitle}>{displayTitle}</Text>
          {episode?.verseRefDisplay ? (
            <Text style={styles.coverRef}>{episode.verseRefDisplay}</Text>
          ) : null}

          {failed ? (
            <TouchableOpacity onPress={loadCurrent} activeOpacity={0.88} style={styles.primaryCta}>
              <Text style={styles.primaryCtaText}>{t('common.retry')}</Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              onPress={() => goStep(1)}
              disabled={loading || !episode}
              activeOpacity={0.88}
              style={[styles.primaryCta, (loading || !episode) && styles.ctaDisabled]}
            >
              {loading ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.primaryCtaText}>{t('bibleStories.startReading')}</Text>
              )}
            </TouchableOpacity>
          )}
        </View>
      </View>
    );
  }

  // ── STEP 4: Settlement Achievement Ceremony ───────────────────────────────
  if (step === 4) {
    const total = BIBLE_STORIES_CATALOG.length;
    const prevCount = wasCompletedOnEntry.current ? completedCountAfter : Math.max(0, completedCountAfter - 1);
    const pct = Math.round((completedCountAfter / total) * 100);
    const prevPct = Math.round((prevCount / total) * 100);

    return (
      <View style={[styles.doneRoot, { paddingTop: insets.top + 10, paddingBottom: insets.bottom + 24 }]}>
        <StatusBar style="dark" />
        <CelebrationConfetti active />

        <View style={styles.doneTopBar}>
          <TouchableOpacity onPress={onClose} style={styles.headerBtn} hitSlop={10} accessibilityRole="button">
            <Feather name="x" size={24} color={TXT} />
          </TouchableOpacity>
        </View>

        <ScrollView
          contentContainerStyle={styles.doneScroll}
          showsVerticalScrollIndicator={false}
        >
          <CelebrationBadgeHero size={136}>
            <BadgeIcon id="story.first" iconKey="book-open" rarity="common" size={102} />
          </CelebrationBadgeHero>

          <StaggerReveal delay={140} distance={14} spring>
            <Text style={styles.doneEyebrow}>{seriesLabel}</Text>
            <Text style={styles.doneTitle}>{t('bibleStories.done.title')}</Text>
            <Text style={styles.doneSub}>{displayTitle}</Text>
          </StaggerReveal>

          <StaggerReveal delay={240} distance={12} style={styles.progressCard}>
            <View style={styles.progressHead}>
              <Text style={styles.progressLabel}>{t('bibleStories.season1')}</Text>
              <Text style={styles.progressCount}>
                {completedCountAfter} / {total}
              </Text>
            </View>
            <AnimatedProgressBar
              pct={pct}
              prevPct={prevPct}
              delay={320}
              duration={820}
              color={ROSE}
              height={7}
              shimmer
            />
            <View style={styles.dotsRow}>
              {BIBLE_STORIES_CATALOG.map(ep => {
                const done = completedIds.includes(ep.id) || ep.id === meta.id;
                const current = ep.id === meta.id;
                return (
                  <View
                    key={ep.id}
                    style={[
                      styles.epDot,
                      done && styles.epDotDone,
                      current && styles.epDotCurrent,
                    ]}
                  >
                    {done ? (
                      <Feather name="check" size={11} color="#FFFFFF" />
                    ) : (
                      <Text style={styles.epDotNum}>{ep.episodeNumber}</Text>
                    )}
                  </View>
                );
              })}
            </View>
          </StaggerReveal>

          <StaggerReveal delay={340} distance={12} style={styles.doneActions}>
            {nextEpisode ? (
              <TouchableOpacity
                onPress={() => {
                  pauseBgmSafe();
                  navigation.replace('BibleStory', { id: nextEpisode.id, from: from ?? 'next' });
                  // Show an interstitial between consecutive episodes (respects
                  // the global 60s floor & First-Amen gate; adFiredRef prevents
                  // double-firing with the beforeRemove listener).
                  fireStoryEndAdOnce();
                }}
                activeOpacity={0.88}
                style={styles.primaryCta}
              >
                <Text style={styles.primaryCtaText} numberOfLines={1}>
                  {t('bibleStories.done.next', {
                    title: nextEpisode.title[langKey] ?? nextEpisode.title.en,
                  })}
                </Text>
              </TouchableOpacity>
            ) : (
              <TouchableOpacity
                onPress={openAllStories}
                activeOpacity={0.88}
                style={styles.primaryCta}
              >
                <Text style={styles.primaryCtaText}>{t('bibleStories.allStories')}</Text>
              </TouchableOpacity>
            )}

            <TouchableOpacity onPress={openInBible} activeOpacity={0.8} style={styles.secondaryBtn}>
              <Feather name="book-open" size={17} color={ROSE} />
              <Text style={styles.secondaryBtnText}>
                {t('bibleStories.readChapter', { ref: episode?.verseRefDisplay || meta.bookSlug })}
              </Text>
            </TouchableOpacity>
          </StaggerReveal>
        </ScrollView>
      </View>
    );
  }

  // ── STEPS 1–3: Clean Editorial Reading Acts (NO awkward banner photo) ─────
  const act = episode?.acts[step - 1];

  return (
    <View style={[styles.readRoot, { paddingTop: insets.top + 8 }]}>
      <StatusBar style="dark" />

      {/* Thin 3-act progress bar */}
      <View style={styles.segRow}>
        {[1, 2, 3].map(n => (
          <View
            key={n}
            style={[styles.seg, n <= step ? styles.segActive : styles.segIdle]}
          />
        ))}
      </View>

      {/* Minimal top header */}
      <View style={styles.readHeader}>
        <TouchableOpacity
          onPress={() => goStep((step - 1) as StepIndex)}
          style={styles.headerBtn}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel={t('common.back')}
        >
          <Feather name="chevron-left" size={24} color={TXT} />
        </TouchableOpacity>
        <Text style={styles.headerRef} numberOfLines={1}>
          {episode?.verseRefDisplay || seriesLabel}
        </Text>
        <TouchableOpacity
          onPress={toggleBgm}
          style={styles.headerBtn}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel={t('bibleStories.bgmToggle')}
        >
          <Feather name={bgmOn ? 'volume-2' : 'volume-x'} size={20} color={bgmOn ? ROSE : TXTSUB} />
        </TouchableOpacity>
      </View>

      <ScrollView
        ref={scrollRef}
        contentContainerStyle={[styles.readScroll, { paddingBottom: insets.bottom + 108 }]}
        showsVerticalScrollIndicator={false}
      >
        {act ? (
          <>
            <Text style={styles.actLabel}>{act.label}</Text>
            <Text style={styles.actHeading}>{act.heading}</Text>
            {(act.paragraphs ?? []).map((p, idx) => (
              <Text key={idx} style={styles.actBody}>
                {p}
              </Text>
            ))}
          </>
        ) : null}

        {/* Act 3 concludes with Key Verse card + crisp 10-second prayer */}
        {step === 3 && episode ? (
          <View style={styles.act3Extras}>
            {episode.keyVerse ? (
              <TouchableOpacity
                onPress={openInBible}
                activeOpacity={0.85}
                style={styles.verseCard}
                accessibilityRole="button"
              >
                <View style={styles.verseHead}>
                  <Text style={styles.verseRef}>{episode.keyVerse.display}</Text>
                  <Text style={styles.verseTrans}>{episode.keyVerse.translation}</Text>
                </View>
                <Text style={styles.verseText}>{episode.keyVerse.text}</Text>
                <View style={styles.verseLinkRow}>
                  <Text style={styles.verseLink}>{t('bibleStories.openInBible')}</Text>
                  <Feather name="chevron-right" size={15} color={ROSE} />
                </View>
              </TouchableOpacity>
            ) : null}

            {episode.prayer ? (
              <View style={styles.prayerBlock}>
                <Text style={styles.prayerHeading}>{episode.prayer.heading}</Text>
                <Text style={styles.prayerBody}>{episode.prayer.body}</Text>
              </View>
            ) : null}
          </View>
        ) : null}
      </ScrollView>

      {/* Crisp flat bottom CTA */}
      <View style={[styles.bottomBar, { paddingBottom: insets.bottom + 18 }]}>
        <TouchableOpacity
          onPress={() => goStep((step + 1) as StepIndex)}
          activeOpacity={0.88}
          style={styles.primaryCta}
        >
          <Text style={styles.primaryCtaText}>
            {step === 3 ? t('prayerFlow.amen') : t('common.continue')}
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  // Cover
  coverRoot: { flex: 1, backgroundColor: BLACK },
  coverTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: P,
  },
  coverIconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(0,0,0,0.34)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  coverFoot: {
    marginTop: 'auto',
    paddingHorizontal: P + 4,
    gap: 10,
  },
  coverMeta: {
    fontSize: 15,
    fontFamily: FONTS.latoBold,
    fontWeight: '700',
    color: 'rgba(255,255,255,0.92)',
    letterSpacing: 0.3,
  },
  coverTitle: {
    fontSize: 30,
    lineHeight: 37,
    fontFamily: FONTS.loraBold,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  coverRef: {
    fontSize: 15,
    fontFamily: FONTS.lato,
    color: 'rgba(255,255,255,0.82)',
    marginBottom: 8,
  },

  // Reading canvas
  readRoot: { flex: 1, backgroundColor: BG },
  segRow: {
    flexDirection: 'row',
    gap: 6,
    paddingHorizontal: P,
    marginBottom: 8,
  },
  seg: { flex: 1, height: 3.5, borderRadius: 2 },
  segActive: { backgroundColor: ROSE },
  segIdle: { backgroundColor: 'rgba(30,27,46,0.12)' },
  readHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: P - 6,
    paddingBottom: 6,
  },
  headerBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  headerRef: {
    flex: 1,
    textAlign: 'center',
    fontSize: 15,
    fontFamily: FONTS.latoBold,
    fontWeight: '700',
    color: TXT,
  },
  readScroll: {
    paddingHorizontal: P + 4,
    paddingTop: 18,
  },
  actLabel: {
    fontSize: 14,
    fontFamily: FONTS.latoBold,
    fontWeight: '700',
    color: ROSE,
    letterSpacing: 0.4,
    marginBottom: 8,
  },
  actHeading: {
    fontSize: 25,
    lineHeight: 33,
    fontFamily: FONTS.loraBold,
    fontWeight: '600',
    color: TXT,
    marginBottom: 20,
  },
  actBody: {
    fontSize: 19,
    lineHeight: 30,
    fontFamily: FONTS.serif,
    fontVariationSettings: SERIF_BODY,
    color: TXT,
    marginBottom: 18,
  },

  // Act 3 extras — zero borders, zero shadows, zero horizontal divider rules
  act3Extras: { marginTop: 8, gap: 18 },
  verseCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: CARD_RADIUS,
    padding: 20,
    gap: 12,
  },
  verseHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  verseRef: {
    fontSize: 14,
    fontFamily: FONTS.latoBold,
    fontWeight: '700',
    color: ROSE,
  },
  verseTrans: {
    fontSize: 14,
    fontFamily: FONTS.lato,
    color: TXTSUB,
  },
  verseText: {
    fontSize: 18.5,
    lineHeight: 29,
    fontFamily: FONTS.merriweather,
    color: TXT,
  },
  verseLinkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    marginTop: 2,
  },
  verseLink: {
    fontSize: 14,
    fontFamily: FONTS.latoBold,
    fontWeight: '700',
    color: ROSE,
  },
  prayerBlock: {
    backgroundColor: SURFACE_WARM,
    borderRadius: CARD_RADIUS,
    padding: 20,
    gap: 8,
  },
  prayerHeading: {
    fontSize: 15,
    fontFamily: FONTS.latoBold,
    fontWeight: '700',
    color: TXT,
  },
  prayerBody: {
    fontSize: 17.5,
    lineHeight: 27,
    fontFamily: FONTS.serif,
    fontVariationSettings: SERIF_BODY,
    color: TXT,
  },

  // Bottom CTA bar
  bottomBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: P + 4,
    paddingTop: 12,
    backgroundColor: BG,
  },
  primaryCta: {
    height: 52,
    borderRadius: BTN_RADIUS,
    backgroundColor: ROSE,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  ctaDisabled: { opacity: 0.6 },
  primaryCtaText: {
    fontSize: 17,
    fontFamily: FONTS.latoBold,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: 0.2,
  },

  // Settlement ceremony
  doneRoot: { flex: 1, backgroundColor: BG },
  doneTopBar: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    paddingHorizontal: P - 6,
  },
  doneScroll: {
    alignItems: 'center',
    paddingHorizontal: P + 4,
    paddingTop: 10,
    paddingBottom: 24,
  },
  doneEyebrow: {
    fontSize: 14,
    fontFamily: FONTS.latoBold,
    fontWeight: '700',
    color: ROSE,
    textAlign: 'center',
    marginBottom: 6,
  },
  doneTitle: {
    fontSize: 27,
    lineHeight: 34,
    fontFamily: FONTS.loraBold,
    fontWeight: '600',
    color: TXT,
    textAlign: 'center',
    marginBottom: 6,
  },
  doneSub: {
    fontSize: 16,
    fontFamily: FONTS.lato,
    color: TXTSUB,
    textAlign: 'center',
    marginBottom: 24,
  },
  progressCard: {
    alignSelf: 'stretch',
    backgroundColor: '#FFFFFF',
    borderRadius: CARD_RADIUS,
    padding: 18,
    gap: 12,
    marginBottom: 24,
  },
  progressHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  progressLabel: {
    fontSize: 15,
    fontFamily: FONTS.latoBold,
    fontWeight: '700',
    color: TXT,
  },
  progressCount: {
    fontSize: 15,
    fontFamily: FONTS.latoBold,
    fontWeight: '700',
    color: ROSE,
    fontVariant: ['tabular-nums'],
  },
  dotsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 4,
  },
  epDot: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: SURFACE_WARM,
    alignItems: 'center',
    justifyContent: 'center',
  },
  epDotDone: { backgroundColor: GREEN_DONE },
  epDotCurrent: { backgroundColor: ROSE },
  epDotNum: {
    fontSize: 12,
    fontFamily: FONTS.latoBold,
    fontWeight: '700',
    color: TXTSUB,
  },
  doneActions: {
    alignSelf: 'stretch',
    gap: 12,
  },
  secondaryBtn: {
    height: 48,
    borderRadius: BTN_RADIUS,
    backgroundColor: '#FFFFFF',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 16,
  },
  secondaryBtnText: {
    fontSize: 15,
    fontFamily: FONTS.latoBold,
    fontWeight: '700',
    color: ROSE,
  },
  thumbRadiusHelper: { borderRadius: IMAGE_RADIUS },
});
