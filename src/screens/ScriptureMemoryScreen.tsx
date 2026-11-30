import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View, Text, ScrollView, TouchableOpacity, StyleSheet, Modal,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Feather from '@expo/vector-icons/Feather';
import LottieView from 'lottie-react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import { safeEntering } from '../utils/safeEntering';
import { useSheetPan, SheetBackdrop } from '../components/shared/sheetPan';
import {
  ROSE, ROSE_WASH, LAV, TXT, TXTSUB, BG, SCREEN_BG, CARD_RADIUS, BTN_RADIUS,
  P, INK_06, INK_10, GREEN_DONE, GREEN_WASH, VERDICT_GREEN, FONTS,
} from '../constants/theme';
import { useDailyVerses } from '../state/DailyVersesContext';
import { useSavedVerses } from '../state/SavedVersesContext';
import { useScriptureMemory } from '../state/ScriptureMemoryContext';
import { useActivity } from '../state/ActivityContext';
import { useUILanguage } from '../state/UILanguageContext';
import { displayRefFor } from '../services/dailyVersesService';
import { localizeReference } from '../services/parseReference';
import { MEMORY_VERSES, memoryVerseForLang, type MemoryThemeId } from '../constants/memoryVerses';
import { buildClozeStep, buildFirstLetterStep } from '../services/scriptureMemory';
import { showInterstitialAfterNavigation } from '../services/ads';
import { useSheetSurface } from '../state/promptSurface';
import { useT } from '../i18n/useT';
import type { RootStackScreenProps } from '../navigation/types';
import { tallyRender } from '../services/renderStorm';

const LOTTIE_CONFETTI = require('../../assets/lottie/confetti.json');

type StepNum = 1 | 2 | 3 | 4; // 4 = completion celebration
type SourceTab = 'today' | 'saved' | 'bank';

interface ActiveVerse {
  id: string;
  ref: string;
  text: string;
  source: SourceTab;
  theme?: MemoryThemeId;
}

function SourcePickerModal({
  onClose,
  todayItem,
  savedItems,
  bankItems,
  currentId,
  isMastered,
  onSelect,
}: {
  onClose: () => void;
  todayItem: ActiveVerse;
  savedItems: ActiveVerse[];
  bankItems: ActiveVerse[];
  currentId: string;
  isMastered: (ref: string) => boolean;
  onSelect: (v: ActiveVerse) => void;
}) {
  useSheetSurface(true);
  const insets = useSafeAreaInsets();
  const t = useT();
  const [tab, setTab] = useState<SourceTab>('bank');
  const pan = useSheetPan(onClose, true);

  const items = tab === 'today' ? [todayItem] : tab === 'saved' ? savedItems : bankItems;

  return (
    <Modal visible transparent animationType="none" onRequestClose={onClose}>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <View style={styles.modalOverlay}>
          <SheetBackdrop onClose={onClose} />
          <GestureDetector gesture={pan.gesture}>
            <Animated.View style={[styles.modalSheet, { paddingBottom: Math.max(insets.bottom, 16) + 12 }, pan.sheetStyle]}>
              <View style={styles.sheetHandle} />
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>{t('memory.picker.title')}</Text>
                <TouchableOpacity onPress={onClose} hitSlop={10}>
                  <Feather name="x" size={22} color={TXT} />
                </TouchableOpacity>
              </View>

              <View style={styles.sourceTabs}>
                {([
                  { id: 'today' as const, label: t('memory.source.today') },
                  { id: 'saved' as const, label: t('memory.source.saved') },
                  { id: 'bank' as const,  label: t('memory.source.library') },
                ]).map(st => {
                  const active = tab === st.id;
                  return (
                    <TouchableOpacity
                      key={st.id}
                      onPress={() => setTab(st.id)}
                      activeOpacity={0.85}
                      style={[styles.sourceTabBtn, active && styles.sourceTabBtnActive]}
                    >
                      <Text style={[styles.sourceTabText, active && styles.sourceTabTextActive]} numberOfLines={1}>
                        {st.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <ScrollView style={styles.pickerScroll} showsVerticalScrollIndicator={false}>
                {items.length === 0 ? (
                  <View style={styles.emptySavedBox}>
                    <Feather name="heart" size={24} color={TXTSUB} />
                    <Text style={styles.emptySavedText}>{t('memory.picker.noSaved')}</Text>
                  </View>
                ) : (
                  items.map(item => {
                    const selected = item.id === currentId;
                    const mastered = isMastered(item.ref);
                    return (
                      <TouchableOpacity
                        key={item.id}
                        onPress={() => { onSelect(item); onClose(); }}
                        activeOpacity={0.8}
                        style={[styles.pickerRow, selected && styles.pickerRowActive]}
                      >
                        <View style={{ flex: 1 }}>
                          <View style={styles.pickerRowHead}>
                            <Text style={styles.pickerRef} numberOfLines={1}>{item.ref}</Text>
                            {item.theme && (
                              <View style={styles.themeChip}>
                                <Text style={styles.themeChipText}>{t(`memory.theme.${item.theme}`)}</Text>
                              </View>
                            )}
                            {mastered && (
                              <Feather name="check-circle" size={15} color={GREEN_DONE} />
                            )}
                          </View>
                          <Text style={styles.pickerSnippet} numberOfLines={2}>{item.text}</Text>
                        </View>
                        {selected && <Feather name="check" size={18} color={ROSE} />}
                      </TouchableOpacity>
                    );
                  })
                )}
              </ScrollView>
            </Animated.View>
          </GestureDetector>
        </View>
      </GestureHandlerRootView>
    </Modal>
  );
}

export default function ScriptureMemoryScreen({ route, navigation }: RootStackScreenProps<'ScriptureMemory'>) {
  tallyRender('ScriptureMemoryScreen');
  const insets = useSafeAreaInsets();
  const t = useT();
  const { lang } = useUILanguage();
  const { getVerse, todayDay } = useDailyVerses();
  const { verses: savedVerses } = useSavedVerses();
  const { streak, masteredCount, milestones, isMastered, recordCompletion } = useScriptureMemory();
  const { markToday } = useActivity();
  const scrollRef = useRef<ScrollView>(null);

  const bankItems = useMemo<ActiveVerse[]>(
    () => MEMORY_VERSES.map(entry => {
      const v = memoryVerseForLang(entry, lang);
      return { id: `bank:${v.id}`, ref: v.ref, text: v.text, source: 'bank', theme: v.theme };
    }),
    [lang],
  );

  const todayItem = useMemo<ActiveVerse>(() => {
    const h = new Date().getHours();
    const seg: 'morning' | 'evening' = (h >= 18 || h < 4) ? 'evening' : 'morning';
    const daily = getVerse(todayDay, seg) ?? getVerse(todayDay, 'morning');
    if (daily && daily.modernText.trim()) {
      const rawRef = displayRefFor(daily, lang);
      const locRef = localizeReference(lang, rawRef);
      return { id: `today:${todayDay}:${seg}`, ref: locRef || rawRef, text: daily.modernText.trim(), source: 'today' };
    }
    return { ...bankItems[0], source: 'today' };
  }, [getVerse, todayDay, lang, bankItems]);

  const savedItems = useMemo<ActiveVerse[]>(
    () => savedVerses
      .filter(s => s.text?.trim())
      .map(s => ({ id: `saved:${s.id}`, ref: s.ref, text: s.text.trim(), source: 'saved' })),
    [savedVerses],
  );

  const [activeVerse, setActiveVerse] = useState<ActiveVerse>(() => {
    if (route.params?.ref && route.params?.text) {
      return {
        id: `param:${route.params.ref}`,
        ref: route.params.ref,
        text: route.params.text,
        source: route.params.source === 'saved' ? 'saved' : route.params.source === 'bank' ? 'bank' : 'today',
      };
    }
    return todayItem;
  });

  const [step, setStep] = useState<StepNum>(1);
  const [pickerOpen, setPickerOpen] = useState(false);

  // ── Step 1: Fill-in-the-blank state ────────────────────────────────────
  const cloze = useMemo(
    () => buildClozeStep(activeVerse.text, `${activeVerse.id}:${activeVerse.ref}`, [], lang),
    [activeVerse.id, activeVerse.ref, activeVerse.text, lang],
  );
  const [filledByBlank, setFilledByBlank] = useState<Record<number, { choiceId: string; label: string }>>({});
  const [wrongChoiceId, setWrongChoiceId] = useState<string | null>(null);
  const wrongTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // ── Step 2: First-letter clues state ───────────────────────────────────
  const firstLetterTokens = useMemo(() => buildFirstLetterStep(activeVerse.text), [activeVerse.text]);
  const [peekedIndices, setPeekedIndices] = useState<Set<number>>(() => new Set());
  const [peekAllStep2, setPeekAllStep2] = useState(false);

  // ── Step 3: Full recall state ──────────────────────────────────────────
  const [revealStep3, setRevealStep3] = useState(false);
  const [completedThisSession, setCompletedThisSession] = useState(false);
  const completedRef = useRef(false);
  const adFiredRef = useRef(false);

  const resetForVerse = useCallback((next: ActiveVerse, markPicked = true) => {
    if (markPicked) userPickedRef.current = true;
    setActiveVerse(next);
    setStep(1);
    setFilledByBlank({});
    setWrongChoiceId(null);
    setPeekedIndices(new Set());
    setPeekAllStep2(false);
    setRevealStep3(false);
  }, []);

  // Sync initial default only while step 1 is completely untouched.
  const userPickedRef = useRef(Boolean(route.params?.ref));
  useEffect(() => {
    if (
      !userPickedRef.current
      && activeVerse.source === 'today'
      && todayItem.id !== activeVerse.id
      && step === 1
      && Object.keys(filledByBlank).length === 0
    ) {
      resetForVerse(todayItem, false);
    }
  }, [todayItem, activeVerse.id, activeVerse.source, step, filledByBlank, resetForVerse]);

  // Honor new route.params when re-navigating to an already-mounted screen.
  const paramRef = route.params?.ref;
  const paramText = route.params?.text;
  const paramSource = route.params?.source;
  useEffect(() => {
    if (!paramRef || !paramText) return;
    const nextId = `param:${paramRef}`;
    if (activeVerse.id === nextId && activeVerse.text === paramText) return;
    resetForVerse({
      id: nextId,
      ref: paramRef,
      text: paramText,
      source: paramSource === 'saved' ? 'saved' : paramSource === 'bank' ? 'bank' : 'today',
    });
  }, [paramRef, paramText, paramSource, activeVerse.id, activeVerse.text, resetForVerse]);

  // Reset scroll to top on every step advance or verse change.
  useEffect(() => {
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  }, [step, activeVerse.id]);

  // Ensure hardware Back / iOS swipe-back also respects the memory_end placement.
  useEffect(() => {
    return navigation.addListener('beforeRemove', () => {
      if (completedRef.current && !adFiredRef.current) {
        adFiredRef.current = true;
        showInterstitialAfterNavigation('memory_end');
      }
    });
  }, [navigation]);

  useEffect(() => () => {
    if (wrongTimerRef.current) clearTimeout(wrongTimerRef.current);
  }, []);

  const nextOpenBlank = useMemo(() => {
    for (let i = 0; i < cloze.answers.length; i++) {
      if (!filledByBlank[i]) return i;
    }
    return null;
  }, [cloze.answers.length, filledByBlank]);

  const usedChoiceIds = useMemo(
    () => new Set(Object.values(filledByBlank).map(v => v.choiceId)),
    [filledByBlank],
  );

  const allBlanksFilled = cloze.answers.length > 0 && nextOpenBlank === null;

  const onTapChoice = (choiceId: string, label: string) => {
    if (nextOpenBlank === null) return;
    const expected = cloze.answers[nextOpenBlank];
    if (label.toLowerCase() === expected.toLowerCase()) {
      setWrongChoiceId(null);
      setFilledByBlank(prev => ({ ...prev, [nextOpenBlank]: { choiceId, label: expected } }));
    } else {
      setWrongChoiceId(choiceId);
      if (wrongTimerRef.current) clearTimeout(wrongTimerRef.current);
      wrongTimerRef.current = setTimeout(() => setWrongChoiceId(null), 700);
    }
  };

  const onClearBlank = (blankId: number) => {
    setFilledByBlank(prev => {
      const next = { ...prev };
      delete next[blankId];
      return next;
    });
  };

  const onCompleteRecall = () => {
    recordCompletion(activeVerse.ref, activeVerse.text);
    markToday();
    completedRef.current = true;
    setCompletedThisSession(true);
    setStep(4);
  };

  const onExit = () => {
    navigation.goBack();
    if ((completedThisSession || completedRef.current) && !adFiredRef.current) {
      adFiredRef.current = true;
      // Natural post-completion placement — obeys global 60s floor & ad-free flag.
      showInterstitialAfterNavigation('memory_end');
    }
  };

  const onPracticeAnother = () => {
    const idx = bankItems.findIndex(b => b.id === activeVerse.id);
    const nextVerse = bankItems[(idx + 1) % bankItems.length];
    resetForVerse(nextVerse);
  };

  const togglePeekToken = (tokenIndex: number) => {
    setPeekedIndices(prev => {
      const next = new Set(prev);
      if (next.has(tokenIndex)) next.delete(tokenIndex);
      else next.add(tokenIndex);
      return next;
    });
  };

  return (
    <View style={[styles.root, { paddingTop: insets.top + 8 }]}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={onExit} style={styles.iconBtn} hitSlop={10}>
          <Feather name="x" size={24} color={TXT} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{t('memory.title')}</Text>
        <TouchableOpacity onPress={() => setPickerOpen(true)} style={styles.switchBtn} activeOpacity={0.8}>
          <Feather name="book-open" size={15} color={ROSE} />
          <Text style={styles.switchBtnText} numberOfLines={1}>{t('memory.changeVerse')}</Text>
        </TouchableOpacity>
      </View>

      {/* 3-Step progress indicator */}
      {step <= 3 && (
        <View style={styles.stepBar}>
          {([1, 2, 3] as const).map(n => {
            const done = step > n;
            const current = step === n;
            return (
              <View key={n} style={styles.stepCol}>
                <View style={[
                  styles.stepTrack,
                  done && styles.stepTrackDone,
                  current && styles.stepTrackActive,
                ]} />
                <Text style={[
                  styles.stepLabel,
                  current && styles.stepLabelActive,
                  done && styles.stepLabelDone,
                ]} numberOfLines={1}>
                  {t(`memory.step${n}.short`)}
                </Text>
              </View>
            );
          })}
        </View>
      )}

      <ScrollView
        ref={scrollRef}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 36 }]}
      >
        {/* Reference + quick stats pill */}
        {step <= 3 && (
          <View style={styles.refBanner}>
            <View style={{ flex: 1 }}>
              <Text style={styles.refKicker}>{t(`memory.step${step}.title`)}</Text>
              <Text style={styles.refTitle}>{activeVerse.ref}</Text>
            </View>
            <View style={styles.streakPill}>
              <Feather name="zap" size={14} color={ROSE} />
              <Text style={styles.streakPillText}>{t('memory.streakDays', { n: streak })}</Text>
            </View>
          </View>
        )}

        {/* ── STEP 1: Fill-in-the-blank ── */}
        {step === 1 && (
          <Animated.View entering={safeEntering(FadeIn.duration(240))}>
            <Text style={styles.instruction}>{t('memory.step1.hint')}</Text>
            <View style={styles.verseCard}>
              <Text style={styles.clozeFlow}>
                {cloze.tokens.map(tok => {
                  if (tok.blankId === null) {
                    return <Text key={tok.index}>{tok.text}</Text>;
                  }
                  const filled = filledByBlank[tok.blankId];
                  const isActive = tok.blankId === nextOpenBlank;
                  return (
                    <Text
                      key={tok.index}
                      onPress={filled ? () => onClearBlank(tok.blankId!) : undefined}
                      style={[
                        styles.blankInline,
                        filled
                          ? styles.blankFilled
                          : isActive
                            ? styles.blankActive
                            : styles.blankPending,
                      ]}
                    >
                      {filled ? ` ${filled.label} ` : '  _____  '}
                    </Text>
                  );
                })}
              </Text>
            </View>

            <View style={styles.choicesWrap}>
              {cloze.choices.map(c => {
                const used = usedChoiceIds.has(c.id);
                const wrong = wrongChoiceId === c.id;
                return (
                  <TouchableOpacity
                    key={c.id}
                    disabled={used || allBlanksFilled}
                    onPress={() => onTapChoice(c.id, c.label)}
                    activeOpacity={0.8}
                    style={[
                      styles.choiceChip,
                      used && styles.choiceChipUsed,
                      wrong && styles.choiceChipWrong,
                    ]}
                  >
                    <Text style={[
                      styles.choiceChipText,
                      used && styles.choiceChipTextUsed,
                      wrong && styles.choiceChipTextWrong,
                    ]}>
                      {c.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <TouchableOpacity
              disabled={!allBlanksFilled}
              onPress={() => setStep(2)}
              activeOpacity={0.85}
              style={[styles.primaryCta, !allBlanksFilled && styles.primaryCtaDisabled]}
            >
              <Text style={styles.primaryCtaText}>{t('memory.step1.next')}</Text>
              <Feather name="arrow-right" size={18} color="#FFFFFF" />
            </TouchableOpacity>
          </Animated.View>
        )}

        {/* ── STEP 2: First-letter / first-char clues ── */}
        {step === 2 && (
          <Animated.View entering={safeEntering(FadeIn.duration(240))}>
            <Text style={styles.instruction}>{t('memory.step2.hint')}</Text>
            <View style={styles.verseCard}>
              <Text style={styles.clozeFlow}>
                {firstLetterTokens.map(tok => {
                  if (!tok.isWord) return <Text key={tok.index}>{tok.text}</Text>;
                  const shown = peekAllStep2 || peekedIndices.has(tok.index);
                  return (
                    <Text
                      key={tok.index}
                      onPress={() => togglePeekToken(tok.index)}
                      style={shown ? styles.peekedWord : styles.clueWord}
                    >
                      {shown ? tok.text : tok.clue}
                    </Text>
                  );
                })}
              </Text>
            </View>

            <TouchableOpacity
              onPress={() => setPeekAllStep2(v => !v)}
              activeOpacity={0.8}
              style={styles.secondaryBtn}
            >
              <Feather name={peekAllStep2 ? 'eye-off' : 'eye'} size={16} color={ROSE} />
              <Text style={styles.secondaryBtnText}>
                {t(peekAllStep2 ? 'memory.hideVerse' : 'memory.peekVerse')}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => setStep(3)}
              activeOpacity={0.85}
              style={styles.primaryCta}
            >
              <Text style={styles.primaryCtaText}>{t('memory.step2.next')}</Text>
              <Feather name="arrow-right" size={18} color="#FFFFFF" />
            </TouchableOpacity>
          </Animated.View>
        )}

        {/* ── STEP 3: Full recall & check-in ── */}
        {step === 3 && (
          <Animated.View entering={safeEntering(FadeIn.duration(240))}>
            <Text style={styles.instruction}>{t('memory.step3.hint')}</Text>
            <View style={[styles.verseCard, styles.recallCard]}>
              <View style={styles.recallBadge}>
                <Feather name="heart" size={20} color={ROSE} />
              </View>
              <Text style={styles.recallRef}>{activeVerse.ref}</Text>
              {revealStep3 ? (
                <Text style={styles.recallText}>{activeVerse.text}</Text>
              ) : (
                <Text style={styles.recallPlaceholder}>{t('memory.step3.prompt')}</Text>
              )}
              <TouchableOpacity
                onPress={() => setRevealStep3(v => !v)}
                activeOpacity={0.8}
                style={styles.checkRecallBtn}
              >
                <Feather name={revealStep3 ? 'eye-off' : 'eye'} size={15} color={LAV} />
                <Text style={styles.checkRecallText}>
                  {t(revealStep3 ? 'memory.hideVerse' : 'memory.step3.check')}
                </Text>
              </TouchableOpacity>
            </View>

            <TouchableOpacity
              onPress={onCompleteRecall}
              activeOpacity={0.85}
              style={styles.primaryCta}
            >
              <Feather name="check-circle" size={18} color="#FFFFFF" />
              <Text style={styles.primaryCtaText}>{t('memory.step3.complete')}</Text>
            </TouchableOpacity>
          </Animated.View>
        )}

        {/* ── STEP 4: Celebration + Streak + Milestones ── */}
        {step === 4 && (
          <Animated.View entering={safeEntering(FadeIn.duration(300))} style={styles.doneWrap}>
            <View style={styles.confettiBox} pointerEvents="none">
              <LottieView
                source={LOTTIE_CONFETTI}
                autoPlay
                loop={false}
                style={StyleSheet.absoluteFillObject}
              />
            </View>

            <View style={styles.doneIcon}>
              <Feather name="award" size={34} color="#FFFFFF" />
            </View>
            <Text style={styles.doneTitle}>{t('memory.done.title')}</Text>
            <Text style={styles.doneSub}>{t('memory.done.sub')}</Text>

            <View style={styles.doneVerseCard}>
              <Text style={styles.doneVerseRef}>{activeVerse.ref}</Text>
              <Text style={styles.doneVerseText}>{activeVerse.text}</Text>
            </View>

            <View style={styles.doneStatsRow}>
              <View style={styles.doneStatBox}>
                <Text style={styles.doneStatNum}>{streak}</Text>
                <Text style={styles.doneStatLabel}>{t('memory.done.streakLabel')}</Text>
              </View>
              <View style={styles.doneStatBox}>
                <Text style={styles.doneStatNum}>{masteredCount}</Text>
                <Text style={styles.doneStatLabel}>{t('memory.done.masteredLabel')}</Text>
              </View>
            </View>

            {/* Memory milestone badges */}
            <View style={styles.milestonesCard}>
              <Text style={styles.milestonesTitle}>{t('memory.milestones.title')}</Text>
              <View style={styles.milestonesRow}>
                {milestones.map(m => (
                  <View key={m.id} style={[styles.milestoneItem, m.achieved && styles.milestoneItemDone]}>
                    <Feather
                      name={m.icon}
                      size={16}
                      color={m.achieved ? ROSE : TXTSUB}
                    />
                    <Text
                      style={[styles.milestoneText, m.achieved && styles.milestoneTextDone]}
                      numberOfLines={1}
                    >
                      {t(m.titleKey)}
                    </Text>
                  </View>
                ))}
              </View>
            </View>

            <TouchableOpacity
              onPress={onPracticeAnother}
              activeOpacity={0.85}
              style={styles.primaryCta}
            >
              <Text style={styles.primaryCtaText}>{t('memory.done.another')}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={onExit}
              activeOpacity={0.8}
              style={styles.doneCloseBtn}
            >
              <Text style={styles.doneCloseText}>{t('memory.done.finish')}</Text>
            </TouchableOpacity>
          </Animated.View>
        )}
      </ScrollView>

      {pickerOpen && (
        <SourcePickerModal
          onClose={() => setPickerOpen(false)}
          todayItem={todayItem}
          savedItems={savedItems}
          bankItems={bankItems}
          currentId={activeVerse.id}
          isMastered={isMastered}
          onSelect={resetForVerse}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: BG },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: P,
    paddingBottom: 10,
    gap: 8,
  },
  iconBtn: { width: 38, height: 38, alignItems: 'flex-start', justifyContent: 'center' },
  headerTitle: {
    flex: 1,
    fontSize: 18,
    fontFamily: FONTS.loraBold,
    fontWeight: '600',
    color: TXT,
    textAlign: 'center',
  },
  switchBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 18,
    backgroundColor: ROSE_WASH,
  },
  switchBtnText: { fontSize: 12.5, fontFamily: FONTS.latoBold, fontWeight: '700', color: ROSE },

  stepBar: { flexDirection: 'row', gap: 8, paddingHorizontal: P, marginBottom: 12 },
  stepCol: { flex: 1, gap: 5 },
  stepTrack: { height: 5, borderRadius: 3, backgroundColor: INK_10 },
  stepTrackActive: { backgroundColor: ROSE },
  stepTrackDone: { backgroundColor: GREEN_DONE },
  stepLabel: { fontSize: 12, fontFamily: FONTS.lato, color: TXTSUB, textAlign: 'center' },
  stepLabelActive: { color: ROSE, fontFamily: FONTS.latoBold, fontWeight: '700' },
  stepLabelDone: { color: VERDICT_GREEN, fontFamily: FONTS.latoBold, fontWeight: '700' },

  scroll: { paddingHorizontal: P, paddingTop: 6 },
  refBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 10,
  },
  refKicker: {
    fontSize: 12,
    fontFamily: FONTS.latoBold,
    fontWeight: '700',
    color: ROSE,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  refTitle: {
    fontSize: 21,
    fontFamily: FONTS.loraBold,
    fontWeight: '600',
    color: TXT,
    marginTop: 2,
  },
  streakPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 16,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: INK_06,
  },
  streakPillText: { fontSize: 12.5, fontFamily: FONTS.latoBold, fontWeight: '700', color: TXT },

  instruction: { fontSize: 14, fontFamily: FONTS.lato, color: TXTSUB, lineHeight: 20, marginBottom: 14 },
  verseCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: CARD_RADIUS,
    padding: 20,
    borderWidth: 1,
    borderColor: INK_06,
    marginBottom: 18,
  },
  clozeFlow: {
    fontSize: 19,
    lineHeight: 33,
    fontFamily: FONTS.merriweather,
    color: TXT,
  },
  blankInline: { fontFamily: FONTS.latoBold, fontWeight: '700', textDecorationLine: 'underline' },
  blankActive: { color: ROSE },
  blankPending: { color: TXTSUB },
  blankFilled: { color: VERDICT_GREEN },

  choicesWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 24,
  },
  choiceChip: {
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: BTN_RADIUS,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: INK_10,
  },
  choiceChipUsed: { backgroundColor: INK_06, borderColor: 'transparent', opacity: 0.45 },
  choiceChipWrong: { backgroundColor: ROSE_WASH, borderColor: ROSE },
  choiceChipText: { fontSize: 15, fontFamily: FONTS.latoBold, fontWeight: '700', color: TXT },
  choiceChipTextUsed: { color: TXTSUB },
  choiceChipTextWrong: { color: ROSE },

  clueWord: { color: LAV, fontFamily: FONTS.latoBold, fontWeight: '700' },
  peekedWord: { color: ROSE },

  secondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    borderRadius: BTN_RADIUS,
    backgroundColor: ROSE_WASH,
    marginBottom: 14,
  },
  secondaryBtnText: { fontSize: 14.5, fontFamily: FONTS.latoBold, fontWeight: '700', color: ROSE },

  recallCard: { alignItems: 'center', paddingVertical: 28 },
  recallBadge: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: ROSE_WASH,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  recallRef: {
    fontSize: 20,
    fontFamily: FONTS.loraBold,
    fontWeight: '600',
    color: TXT,
    marginBottom: 12,
  },
  recallPlaceholder: {
    fontSize: 15,
    fontFamily: FONTS.lato,
    color: TXTSUB,
    textAlign: 'center',
    lineHeight: 22,
    marginBottom: 18,
  },
  recallText: {
    fontSize: 18,
    fontFamily: FONTS.merriweather,
    color: TXT,
    textAlign: 'center',
    lineHeight: 30,
    marginBottom: 18,
  },
  checkRecallBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 18,
    backgroundColor: SCREEN_BG,
  },
  checkRecallText: { fontSize: 13.5, fontFamily: FONTS.latoBold, fontWeight: '700', color: LAV },

  primaryCta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'stretch',
    paddingHorizontal: 16,
    gap: 8,
    height: 54,
    borderRadius: BTN_RADIUS,
    backgroundColor: ROSE,
  },
  primaryCtaDisabled: { opacity: 0.45 },
  primaryCtaText: { color: '#FFFFFF', fontSize: 16, fontFamily: FONTS.latoBold, fontWeight: '700' },

  doneWrap: { alignItems: 'center', paddingTop: 12 },
  confettiBox: {
    position: 'absolute',
    top: -20,
    left: 0,
    right: 0,
    height: 280,
  },
  doneIcon: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: ROSE,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  doneTitle: { fontSize: 24, fontFamily: FONTS.loraBold, fontWeight: '600', color: TXT, textAlign: 'center' },
  doneSub: { fontSize: 14.5, fontFamily: FONTS.lato, color: TXTSUB, textAlign: 'center', marginTop: 6, marginBottom: 18 },
  doneVerseCard: {
    width: '100%',
    backgroundColor: '#FFFFFF',
    borderRadius: CARD_RADIUS,
    padding: 18,
    borderWidth: 1,
    borderColor: INK_06,
    marginBottom: 14,
  },
  doneVerseRef: { fontSize: 14, fontFamily: FONTS.latoBold, fontWeight: '700', color: ROSE, marginBottom: 6 },
  doneVerseText: { fontSize: 16, fontFamily: FONTS.merriweather, color: TXT, lineHeight: 26 },
  doneStatsRow: { flexDirection: 'row', gap: 12, width: '100%', marginBottom: 14 },
  doneStatBox: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: CARD_RADIUS,
    padding: 14,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: INK_06,
  },
  doneStatNum: { fontSize: 24, fontFamily: FONTS.loraBold, fontWeight: '600', color: ROSE },
  doneStatLabel: { fontSize: 12.5, fontFamily: FONTS.lato, color: TXTSUB, marginTop: 2 },

  milestonesCard: {
    width: '100%',
    backgroundColor: '#FFFFFF',
    borderRadius: CARD_RADIUS,
    padding: 14,
    borderWidth: 1,
    borderColor: INK_06,
    marginBottom: 20,
  },
  milestonesTitle: { fontSize: 14, fontFamily: FONTS.latoBold, fontWeight: '700', color: TXT, marginBottom: 10 },
  milestonesRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  milestoneItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 16,
    backgroundColor: SCREEN_BG,
  },
  milestoneItemDone: { backgroundColor: ROSE_WASH },
  milestoneText: { fontSize: 12.5, fontFamily: FONTS.lato, color: TXTSUB },
  milestoneTextDone: { color: ROSE, fontFamily: FONTS.latoBold, fontWeight: '700' },

  doneCloseBtn: { marginTop: 12, paddingVertical: 12, paddingHorizontal: 24 },
  doneCloseText: { fontSize: 15, fontFamily: FONTS.latoBold, fontWeight: '700', color: TXTSUB },

  // Picker modal
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(20,16,28,0.48)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingHorizontal: P,
    paddingTop: 12,
    maxHeight: '82%',
  },
  sheetHandle: {
    width: 44,
    height: 4,
    borderRadius: 2,
    backgroundColor: INK_10,
    alignSelf: 'center',
    marginBottom: 12,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  modalTitle: { fontSize: 18, fontFamily: FONTS.loraBold, fontWeight: '600', color: TXT },
  sourceTabs: { flexDirection: 'row', gap: 8, marginBottom: 14 },
  sourceTabBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: BTN_RADIUS,
    backgroundColor: SCREEN_BG,
    alignItems: 'center',
  },
  sourceTabBtnActive: { backgroundColor: ROSE },
  sourceTabText: { fontSize: 13, fontFamily: FONTS.latoBold, fontWeight: '700', color: TXTSUB },
  sourceTabTextActive: { color: '#FFFFFF' },
  pickerScroll: { maxHeight: 380 },
  emptySavedBox: { alignItems: 'center', paddingVertical: 32, gap: 10 },
  emptySavedText: { fontSize: 14, fontFamily: FONTS.lato, color: TXTSUB, textAlign: 'center' },
  pickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 13,
    borderRadius: BTN_RADIUS,
    backgroundColor: SCREEN_BG,
    marginBottom: 8,
  },
  pickerRowActive: { backgroundColor: ROSE_WASH, borderWidth: 1, borderColor: `${ROSE}40` },
  pickerRowHead: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 },
  pickerRef: { flexShrink: 1, fontSize: 14.5, fontFamily: FONTS.latoBold, fontWeight: '700', color: TXT },
  themeChip: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 8,
    backgroundColor: '#FFFFFF',
  },
  themeChipText: { fontSize: 12, fontFamily: FONTS.lato, color: TXTSUB },
  pickerSnippet: { fontSize: 13, fontFamily: FONTS.lato, color: TXTSUB, lineHeight: 19 },
});
