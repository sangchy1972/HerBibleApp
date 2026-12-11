import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  Image,
  StyleSheet,
  BackHandler,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import Feather from '@expo/vector-icons/Feather';
import {
  BG,
  BTN_RADIUS,
  CARD_RADIUS,
  FONTS,
  GREEN_DONE,
  P,
  ROSE,
  SURFACE_WARM,
  TXT,
  TXTSUB,
  VERDICT_GREEN,
} from '../constants/theme';
import { getTodayGracePrompt } from '../constants/graceWalk';
import {
  countCompletedStages,
  emptyGraceWalkDay,
  loadGraceWalkDay,
  loadGraceWalkKeys,
  markGraceWalkPrayerLit,
  markGraceWalkReleaseDone,
  markGraceWalkSealDone,
  nextActiveStage,
  type GraceWalkDayState,
} from '../services/graceWalkStorage';
import { usePrayer } from '../state/PrayerContext';
import { prayerKindAt } from '../state/prayerClock';
import { useActivity } from '../state/ActivityContext';
import { useUILanguage } from '../state/UILanguageContext';
import { useT } from '../i18n/useT';
import { logEvent } from '../services/firebase';
import { StaggerReveal } from '../components/shared/CelebrationMotion';
import AnimatedIllustration from '../components/shared/AnimatedIllustration';
import ScratchReleaseCard from '../components/grace/ScratchReleaseCard';
import type { RootStackScreenProps } from '../navigation/types';

const ICON_STAGE1 = require('../../assets/clay/game-star.webp');
const ICON_STAGE2 = require('../../assets/clay/game-pen.webp');
const ICON_STAGE3 = require('../../assets/clay/open-bible.webp');
const ICON_STAGE4 = require('../../assets/clay/game-crown.webp');
const ICON_LOCK = require('../../assets/clay/game-lock.webp');
const ICON_KEY = require('../../assets/clay/game-key.webp');

type WalkView = 'map' | 'release' | 'seal';

export default function GraceWalkScreen({ route, navigation }: RootStackScreenProps<'GraceWalk'>) {
  const insets = useSafeAreaInsets();
  const t = useT();
  const { lang } = useUILanguage();
  const { mDone, eDone, currentStreak } = usePrayer();
  const { markToday } = useActivity();

  const fromPrayer = route.params?.from === 'prayer';
  const prompt = useMemo(() => getTodayGracePrompt(lang), [lang]);

  const [view, setView] = useState<WalkView>('map');
  const [dayState, setDayState] = useState<GraceWalkDayState>(() => ({
    ...emptyGraceWalkDay(),
    prayerLit: mDone || eDone || fromPrayer,
  }));
  const [keysCount, setKeysCount] = useState(0);

  // Stage 2 local UI state
  const [revealed, setRevealed] = useState(false);
  const [selectedWords, setSelectedWords] = useState<string[]>([]);
  const [scrubbing, setScrubbing] = useState(false);

  // Refresh every time screen regains focus (e.g. returning from Stage 3 ScriptureMemory)
  useFocusEffect(
    useCallback(() => {
      let alive = true;
      (async () => {
        const [loaded, keys] = await Promise.all([
          loadGraceWalkDay(),
          loadGraceWalkKeys(),
        ]);
        let synced = loaded;
        if ((mDone || eDone || fromPrayer) && !loaded.prayerLit) {
          synced = await markGraceWalkPrayerLit();
        }
        if (!alive) return;
        setDayState(synced);
        setKeysCount(keys);
        if (synced.releaseDone) {
          setRevealed(true);
          setSelectedWords(synced.claimedWords);
        }
      })();
      return () => { alive = false; };
    }, [mDone, eDone, fromPrayer]),
  );

  useEffect(() => {
    logEvent('grace_walk_open', { from: route.params?.from ?? 'direct' });
  }, [route.params?.from]);

  const handleBack = useCallback(() => {
    if (view !== 'map') {
      setView('map');
      return true;
    }
    if (navigation.canGoBack()) {
      navigation.goBack();
    } else {
      navigation.reset({ index: 0, routes: [{ name: 'Tabs' }] });
    }
    return true;
  }, [view, navigation]);

  // Hardware Android back respects sub-views before closing modal — scoped to
  // screen focus so Stage 3 (ScriptureMemory) handles its own Back presses first.
  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener('hardwareBackPress', handleBack);
      return () => sub.remove();
    }, [handleBack]),
  );

  const completedCount = countCompletedStages(dayState);
  const activeStage = nextActiveStage(dayState);

  const openStage1 = () => {
    navigation.replace('PrayerFlow', { kind: prayerKindAt() });
  };

  const openStage2 = () => {
    setRevealed(dayState.releaseDone);
    setSelectedWords(dayState.claimedWords);
    setScrubbing(false);
    setView('release');
  };

  const openStage3 = () => {
    navigation.navigate('ScriptureMemory', {
      source: 'today',
      fromGraceWalk: true,
    });
  };

  const openStage4 = async () => {
    const updated = await markGraceWalkSealDone();
    setDayState(updated);
    markToday();
    logEvent('grace_walk_sealed', {
      completed: countCompletedStages(updated),
      best_score: updated.memoryBestScore,
    });
    setView('seal');
  };

  const toggleWord = (word: string) => {
    setSelectedWords(prev => (
      prev.includes(word)
        ? prev.filter(w => w !== word)
        : prev.length >= 3
          ? [...prev.slice(1), word]
          : [...prev, word]
    ));
  };

  const finishRelease = async () => {
    const chosen = selectedWords.length > 0 ? selectedWords : [prompt.words[0]];
    const updated = await markGraceWalkReleaseDone(chosen);
    setDayState(updated);
    logEvent('grace_walk_release_done', { words_count: chosen.length });
    setView('map');
  };

  const handlePrimaryMapCta = () => {
    if (activeStage === 1) openStage1();
    else if (activeStage === 2) openStage2();
    else if (activeStage === 3) openStage3();
    else if (activeStage === 4) void openStage4();
    else handleBack();
  };

  const primaryCtaLabel = activeStage === 1
    ? t('graceWalk.cta.pray')
    : activeStage === 2
      ? t('graceWalk.cta.release')
      : activeStage === 3
        ? t('graceWalk.cta.memory')
        : activeStage === 4
          ? t('graceWalk.cta.seal')
          : t('graceWalk.cta.allDone');

  const sealUnlocked = dayState.prayerLit && dayState.releaseDone && dayState.memoryDone;

  const stages = [
    {
      num: 1 as const,
      title: t('graceWalk.stage1.title'),
      sub: dayState.prayerLit ? t('graceWalk.stage1.done') : t('graceWalk.stage1.todo'),
      done: dayState.prayerLit,
      active: activeStage === 1,
      icon: ICON_STAGE1,
      locked: false,
      onPress: dayState.prayerLit ? undefined : openStage1,
    },
    {
      num: 2 as const,
      title: t('graceWalk.stage2.title'),
      sub: dayState.releaseDone ? t('graceWalk.stage2.done') : t('graceWalk.stage2.sub'),
      done: dayState.releaseDone,
      active: activeStage === 2,
      icon: ICON_STAGE2,
      locked: false,
      onPress: openStage2,
    },
    {
      num: 3 as const,
      title: t('graceWalk.stage3.title'),
      sub: dayState.memoryDone
        ? t('graceWalk.stage3.done', { n: dayState.memoryBestScore || 80 })
        : t('graceWalk.stage3.sub'),
      done: dayState.memoryDone,
      active: activeStage === 3,
      icon: ICON_STAGE3,
      locked: false,
      onPress: openStage3,
    },
    {
      num: 4 as const,
      title: t('graceWalk.stage4.title'),
      sub: dayState.sealDone ? t('graceWalk.stage4.done') : t('graceWalk.stage4.sub'),
      done: dayState.sealDone,
      active: activeStage === 4,
      icon: sealUnlocked || dayState.sealDone ? ICON_STAGE4 : ICON_LOCK,
      locked: !sealUnlocked && !dayState.sealDone,
      onPress: sealUnlocked || dayState.sealDone
        ? () => { void openStage4(); }
        : handlePrimaryMapCta,
    },
  ];

  return (
    <View style={[styles.root, { paddingTop: insets.top + 8 }]}>
      {/* Clean flat top bar */}
      <View style={styles.header}>
        <TouchableOpacity
          onPress={handleBack}
          style={styles.backBtn}
          hitSlop={10}
          activeOpacity={0.75}
          accessibilityRole="button"
        >
          <Feather name={view === 'map' ? 'x' : 'chevron-left'} size={22} color={TXT} />
        </TouchableOpacity>
        <Text style={styles.headerTitle} numberOfLines={1}>
          {t('graceWalk.title')}
        </Text>
        <View style={styles.keysPill}>
          <Image source={ICON_KEY} style={styles.keyMini} resizeMode="contain" fadeDuration={0} />
          <Text style={styles.keysPillText} numberOfLines={1}>
            {t('graceWalk.keysPill', { n: keysCount })}
          </Text>
        </View>
      </View>

      {/* ── VIEW 1: 4-Stage Left-Spine Path Map ── */}
      {view === 'map' && (
        <View style={styles.flexBody}>
          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 24 }]}
          >
            <StaggerReveal delay={0} distance={12}>
              <View style={styles.heroHeader}>
                <Text style={styles.subtitle}>{t('graceWalk.subtitle')}</Text>
                <View style={styles.progressPill}>
                  <Text style={styles.progressPillText}>
                    {t('graceWalk.progressPill', { n: completedCount })}
                  </Text>
                </View>
              </View>
            </StaggerReveal>

            {/* Vertical Left-Spine Stepping Stones: zero line overlapping text, zero trailing line */}
            <StaggerReveal delay={80} distance={16} style={styles.pathCard}>
              {stages.map((st, idx) => {
                const isLast = idx === stages.length - 1;
                const dotColor = st.done
                  ? GREEN_DONE
                  : st.active
                    ? '#F2B4C5'
                    : '#E2D8D5';

                return (
                  <View key={st.num} style={styles.stepRow}>
                    {/* Left spine: circle + vertical dots strictly between circles */}
                    <View style={styles.railCol}>
                      <View
                        style={[
                          styles.nodeCircle,
                          st.done
                            ? styles.nodeCircleDone
                            : st.active
                              ? styles.nodeCircleActive
                              : styles.nodeCircleIdle,
                        ]}
                      >
                        {st.done ? (
                          <Feather name="check" size={20} color="#FFFFFF" />
                        ) : (
                          <Text
                            style={[
                              styles.nodeNum,
                              st.active ? styles.nodeNumActive : styles.nodeNumIdle,
                            ]}
                          >
                            {st.num}
                          </Text>
                        )}
                      </View>
                      {!isLast && (
                        <View style={styles.dotsCol} pointerEvents="none">
                          <View style={[styles.connectorDot, { backgroundColor: dotColor }]} />
                          <View style={[styles.connectorDot, { backgroundColor: dotColor }]} />
                          <View style={[styles.connectorDot, { backgroundColor: dotColor }]} />
                        </View>
                      )}
                    </View>

                    {/* Right opaque flat stage card */}
                    <TouchableOpacity
                      disabled={!st.onPress}
                      onPress={st.onPress}
                      activeOpacity={0.82}
                      style={[
                        styles.stageCard,
                        !isLast && styles.stageCardGap,
                        st.active
                          ? styles.stageCardActive
                          : st.done
                            ? styles.stageCardDone
                            : styles.stageCardIdle,
                      ]}
                    >
                      <View style={styles.stageCopy}>
                        <Text style={styles.stageTitle} numberOfLines={2}>
                          {st.title}
                        </Text>
                        <Text
                          style={[styles.stageSub, st.done && styles.stageSubDone]}
                          numberOfLines={2}
                        >
                          {st.sub}
                        </Text>
                      </View>
                      <Image
                        source={st.icon}
                        style={[styles.stageIcon, !st.done && !st.active && styles.stageIconMuted]}
                        resizeMode="contain"
                        fadeDuration={0}
                      />
                    </TouchableOpacity>
                  </View>
                );
              })}
            </StaggerReveal>
          </ScrollView>

          <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 16) + 8 }]}>
            <TouchableOpacity
              onPress={handlePrimaryMapCta}
              activeOpacity={0.85}
              style={styles.primaryCta}
              accessibilityRole="button"
            >
              <Text style={styles.primaryCtaText} numberOfLines={1}>
                {primaryCtaLabel}
              </Text>
              <Feather name="arrow-right" size={18} color="#FFFFFF" />
            </TouchableOpacity>
          </View>
        </View>
      )}

      {/* ── VIEW 2: Stage 2 Release and Claim (Scratch-off) ── */}
      {view === 'release' && (
        <View style={styles.flexBody}>
          <ScrollView
            scrollEnabled={!scrubbing}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 24 }]}
          >
            {/* Flat 4-step progress strip */}
            <View style={styles.flatBarTrack}>
              <View style={[styles.flatBarFill, { width: '50%' }]} />
            </View>

            <Text style={styles.kicker}>{t('graceWalk.release.kicker')}</Text>
            <Text style={styles.releaseTitle}>{t('graceWalk.release.title')}</Text>

            <ScratchReleaseCard
              worries={prompt.worries}
              verse={prompt.verse}
              refLabel={prompt.ref}
              promiseLabel={t('graceWalk.release.promiseLabel')}
              foilHeading={t('graceWalk.release.foilHeading')}
              foilHint={t('graceWalk.release.foilHint')}
              clearingLabel={t('graceWalk.release.clearing')}
              revealedLabel={t('graceWalk.release.revealed')}
              tapRevealLabel={t('graceWalk.release.tapReveal')}
              resetLabel={t('graceWalk.release.reset')}
              revealed={revealed}
              onRevealed={() => {
                setRevealed(true);
                setScrubbing(false);
              }}
              onReset={() => {
                setRevealed(false);
                setScrubbing(false);
              }}
              onScrubChange={setScrubbing}
            />

            {/* Claim truth word bank */}
            <View style={styles.claimCard}>
              <Text style={styles.claimPrompt}>{t('graceWalk.release.claimQuestion')}</Text>
              <View style={styles.chipsWrap}>
                {prompt.words.map(word => {
                  const chosen = selectedWords.includes(word);
                  return (
                    <TouchableOpacity
                      key={word}
                      onPress={() => toggleWord(word)}
                      activeOpacity={0.8}
                      style={[styles.claimChip, chosen && styles.claimChipSelected]}
                    >
                      <Text style={[styles.claimChipText, chosen && styles.claimChipTextSelected]}>
                        {word}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          </ScrollView>

          <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 16) + 8 }]}>
            <TouchableOpacity
              disabled={!revealed}
              onPress={() => { void finishRelease(); }}
              activeOpacity={0.85}
              style={[styles.primaryCta, !revealed && styles.primaryCtaDisabled]}
              accessibilityRole="button"
            >
              <Text style={styles.primaryCtaText} numberOfLines={1}>
                {t('graceWalk.release.continue')}
              </Text>
              <Feather name="check" size={18} color="#FFFFFF" />
            </TouchableOpacity>
          </View>
        </View>
      )}

      {/* ── VIEW 3: Stage 4 Blessing Seal Celebration ── */}
      {view === 'seal' && (
        <View style={styles.flexBody}>
          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={[styles.sealScroll, { paddingBottom: insets.bottom + 24 }]}
          >
            <StaggerReveal delay={0} distance={14} scaleFrom={0.9} spring>
              <View style={styles.sealArtWrap}>
                <AnimatedIllustration name="plan_complete" size={152} />
              </View>
            </StaggerReveal>

            <StaggerReveal delay={100} distance={12}>
              <Text style={styles.sealKicker}>{t('graceWalk.seal.kicker')}</Text>
              <Text style={styles.sealTitle}>{t('graceWalk.seal.title')}</Text>
              <Text style={styles.sealSub}>{t('graceWalk.seal.sub')}</Text>
            </StaggerReveal>

            {dayState.claimedWords.length > 0 && (
              <StaggerReveal delay={180} distance={12} style={styles.claimedBanner}>
                <Text style={styles.claimedBannerLabel}>{t('graceWalk.seal.claimedLabel')}</Text>
                <Text style={styles.claimedBannerWords}>
                  {dayState.claimedWords.join(' · ')}
                </Text>
              </StaggerReveal>
            )}

            <StaggerReveal delay={240} distance={12} style={styles.summaryRow}>
              <View style={styles.summaryIconBox}>
                <AnimatedIllustration name="streak_flame" size={48} />
              </View>
              <View style={styles.summaryCopy}>
                <Text style={styles.summaryTitle}>
                  {t('graceWalk.seal.streakTitle', { n: Math.max(1, currentStreak) })}
                </Text>
                <Text style={styles.summarySub}>{t('graceWalk.seal.streakSub')}</Text>
              </View>
            </StaggerReveal>

            <StaggerReveal delay={300} distance={12} style={styles.summaryRow}>
              <View style={styles.summaryIconBox}>
                <Image source={ICON_KEY} style={styles.summaryKey} resizeMode="contain" fadeDuration={0} />
              </View>
              <View style={styles.summaryCopy}>
                <Text style={styles.summaryTitle}>
                  {t('graceWalk.seal.keyTitle', { n: keysCount })}
                </Text>
                <Text style={styles.summarySub}>{t('graceWalk.seal.keySub')}</Text>
              </View>
            </StaggerReveal>
          </ScrollView>

          <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 16) + 8 }]}>
            <TouchableOpacity
              onPress={() => {
                if (navigation.canGoBack()) navigation.goBack();
                else navigation.reset({ index: 0, routes: [{ name: 'Tabs' }] });
              }}
              activeOpacity={0.85}
              style={styles.primaryCta}
              accessibilityRole="button"
            >
              <Text style={styles.primaryCtaText} numberOfLines={1}>
                {t('graceWalk.seal.done')}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: BG,
  },
  flexBody: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: P,
    paddingBottom: 12,
    gap: 10,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    flex: 1,
    fontSize: 18.5,
    fontFamily: FONTS.loraBold,
    fontWeight: '600',
    color: TXT,
    textAlign: 'center',
  },
  keysPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: '#FFFFFF',
  },
  keyMini: {
    width: 20,
    height: 20,
  },
  keysPillText: {
    fontSize: 13,
    fontFamily: FONTS.latoBold,
    fontWeight: '700',
    color: TXT,
  },
  scroll: {
    paddingHorizontal: P,
    paddingTop: 4,
  },
  heroHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 14,
  },
  subtitle: {
    flex: 1,
    fontSize: 15,
    fontFamily: FONTS.lato,
    color: TXTSUB,
    lineHeight: 21,
  },
  progressPill: {
    backgroundColor: '#FCEBF0',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  progressPillText: {
    fontSize: 12.5,
    fontFamily: FONTS.latoBold,
    fontWeight: '700',
    color: ROSE,
  },

  // Vertical left-spine stepping stones (zero line overlap, flat surface contrast)
  pathCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: CARD_RADIUS,
    padding: 16,
  },
  stepRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
  },
  railCol: {
    width: 48,
    alignItems: 'center',
  },
  nodeCircle: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 14,
  },
  nodeCircleDone: {
    backgroundColor: GREEN_DONE,
  },
  nodeCircleActive: {
    backgroundColor: ROSE,
  },
  nodeCircleIdle: {
    backgroundColor: '#EFE8E6',
  },
  nodeNum: {
    fontSize: 16,
    fontFamily: FONTS.latoBold,
    fontWeight: '700',
  },
  nodeNumActive: {
    color: '#FFFFFF',
  },
  nodeNumIdle: {
    color: TXTSUB,
  },
  dotsCol: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8,
  },
  connectorDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
  },
  stageCard: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginLeft: 10,
    borderRadius: CARD_RADIUS,
    paddingHorizontal: 15,
    paddingVertical: 15,
  },
  stageCardGap: {
    marginBottom: 12,
  },
  stageCardActive: {
    backgroundColor: '#FCEBF0',
  },
  stageCardDone: {
    backgroundColor: '#F3FAF3',
  },
  stageCardIdle: {
    backgroundColor: '#F8F3F1',
  },
  stageCopy: {
    flex: 1,
  },
  stageTitle: {
    fontSize: 16.5,
    fontFamily: FONTS.loraBold,
    fontWeight: '600',
    color: TXT,
    lineHeight: 22,
  },
  stageSub: {
    fontSize: 14,
    fontFamily: FONTS.lato,
    color: TXTSUB,
    lineHeight: 20,
    marginTop: 3,
  },
  stageSubDone: {
    color: VERDICT_GREEN,
    fontFamily: FONTS.latoBold,
    fontWeight: '700',
  },
  stageIcon: {
    width: 38,
    height: 38,
  },
  stageIconMuted: {
    opacity: 0.72,
  },

  // Stage 2 Release view
  flatBarTrack: {
    height: 6,
    borderRadius: 3,
    backgroundColor: SURFACE_WARM,
    marginBottom: 18,
    overflow: 'hidden',
  },
  flatBarFill: {
    height: '100%',
    borderRadius: 3,
    backgroundColor: ROSE,
  },
  kicker: {
    fontSize: 12,
    fontFamily: FONTS.latoBold,
    fontWeight: '700',
    color: ROSE,
    letterSpacing: 0.7,
    marginBottom: 6,
  },
  releaseTitle: {
    fontSize: 22,
    lineHeight: 30,
    fontFamily: FONTS.loraBold,
    fontWeight: '600',
    color: TXT,
    marginBottom: 18,
  },
  claimCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: CARD_RADIUS,
    padding: 18,
    marginTop: 18,
  },
  claimPrompt: {
    fontSize: 16.5,
    lineHeight: 23,
    fontFamily: FONTS.loraBold,
    fontWeight: '600',
    color: TXT,
    textAlign: 'left',
    marginBottom: 16,
  },
  chipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 9,
  },
  claimChip: {
    height: 36,
    paddingHorizontal: 14,
    borderRadius: 9,
    backgroundColor: SURFACE_WARM,
    alignItems: 'center',
    justifyContent: 'center',
  },
  claimChipSelected: {
    backgroundColor: '#FCEBF0',
  },
  claimChipText: {
    fontSize: 14.5,
    fontFamily: FONTS.latoBold,
    fontWeight: '700',
    color: TXT,
  },
  claimChipTextSelected: {
    color: ROSE,
  },

  // Stage 4 Blessing Seal view
  sealScroll: {
    paddingHorizontal: P,
    paddingTop: 12,
    alignItems: 'center',
  },
  sealArtWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  sealKicker: {
    fontSize: 12,
    fontFamily: FONTS.latoBold,
    fontWeight: '700',
    color: ROSE,
    letterSpacing: 0.9,
    textAlign: 'center',
    marginBottom: 6,
  },
  sealTitle: {
    fontSize: 25,
    lineHeight: 33,
    fontFamily: FONTS.loraBold,
    fontWeight: '600',
    color: TXT,
    textAlign: 'center',
  },
  sealSub: {
    fontSize: 15,
    lineHeight: 22,
    fontFamily: FONTS.lato,
    color: TXTSUB,
    textAlign: 'center',
    marginTop: 8,
    marginBottom: 20,
    paddingHorizontal: 12,
  },
  claimedBanner: {
    width: '100%',
    backgroundColor: '#FCEBF0',
    borderRadius: CARD_RADIUS,
    paddingVertical: 14,
    paddingHorizontal: 18,
    alignItems: 'center',
    marginBottom: 14,
  },
  claimedBannerLabel: {
    fontSize: 12,
    fontFamily: FONTS.latoBold,
    fontWeight: '700',
    color: ROSE,
    letterSpacing: 0.7,
    marginBottom: 4,
  },
  claimedBannerWords: {
    fontSize: 17,
    fontFamily: FONTS.loraBold,
    fontWeight: '600',
    color: TXT,
    textAlign: 'center',
  },
  summaryRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: '#FFFFFF',
    borderRadius: CARD_RADIUS,
    padding: 15,
    marginBottom: 12,
  },
  summaryIconBox: {
    width: 52,
    height: 52,
    alignItems: 'center',
    justifyContent: 'center',
  },
  summaryKey: {
    width: 46,
    height: 46,
  },
  summaryCopy: {
    flex: 1,
  },
  summaryTitle: {
    fontSize: 16,
    fontFamily: FONTS.loraBold,
    fontWeight: '600',
    color: TXT,
  },
  summarySub: {
    fontSize: 14,
    fontFamily: FONTS.lato,
    color: TXTSUB,
    marginTop: 2,
    lineHeight: 20,
  },

  footer: {
    paddingHorizontal: P,
    paddingTop: 10,
    backgroundColor: BG,
  },
  primaryCta: {
    height: 54,
    borderRadius: BTN_RADIUS,
    backgroundColor: ROSE,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 18,
  },
  primaryCtaDisabled: {
    opacity: 0.42,
  },
  primaryCtaText: {
    fontSize: 16.5,
    fontFamily: FONTS.latoBold,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
