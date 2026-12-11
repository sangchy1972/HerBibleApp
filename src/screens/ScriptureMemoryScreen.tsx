import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  Image,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  Modal,
  BackHandler,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import Feather from '@expo/vector-icons/Feather';
import LottieView from 'lottie-react-native';
import Animated from 'react-native-reanimated';
import { GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import { useSheetPan, SheetBackdrop } from '../components/shared/sheetPan';
import {
  RollingNumber,
  SparkBurst,
  StaggerReveal,
  usePopShake,
} from '../components/shared/CelebrationMotion';
import ScoreArcKey from '../components/shared/ScoreArcKey';
import {
  ROSE,
  ROSE_WASH,
  GOLD,
  LAV,
  TXT,
  TXTSUB,
  BG,
  SCREEN_BG,
  SURFACE_WARM,
  CARD_RADIUS,
  BTN_RADIUS,
  P,
  INK_10,
  GREEN_DONE,
  VERDICT_GREEN,
  FONTS,
} from '../constants/theme';
import { useDailyVerses } from '../state/DailyVersesContext';
import { useSavedVerses } from '../state/SavedVersesContext';
import { useScriptureMemory } from '../state/ScriptureMemoryContext';
import { useActivity } from '../state/ActivityContext';
import { useUILanguage } from '../state/UILanguageContext';
import { displayRefFor } from '../services/dailyVersesService';
import { localizeReference } from '../services/parseReference';
import { MEMORY_VERSES, memoryVerseForLang, type MemoryThemeId } from '../constants/memoryVerses';
import {
  MEMORY_PASS_SCORE,
  buildClozeStep,
  buildFirstLetterStep,
  buildRebuildStep,
  computeMemoryScore,
  evaluateMemoryMilestones,
  isCjkText,
  normalizeRefKey,
  type ClozeToken,
} from '../services/scriptureMemory';
import {
  loadMemoryUnlockedLevels,
  markGraceWalkMemoryDone,
  unlockMemoryLevelForRef,
} from '../services/graceWalkStorage';
import { showInterstitialAfterNavigation } from '../services/ads';
import { useSheetSurface } from '../state/promptSurface';
import { useT } from '../i18n/useT';
import type { RootStackScreenProps } from '../navigation/types';
import { tallyRender } from '../services/renderStorm';

const LOTTIE_CONFETTI = require('../../assets/lottie/confetti.json');
const CLAY_STAR = require('../../assets/clay/game-star.webp');
const CLAY_PUZZLE = require('../../assets/clay/game-puzzle.webp');
const CLAY_PEN = require('../../assets/clay/game-pen.webp');
const CLAY_CROWN = require('../../assets/clay/game-crown.webp');
const CLAY_LOCK = require('../../assets/clay/game-lock.webp');

type MemoryView = 'hub' | 'level1' | 'level2' | 'level3' | 'level4' | 'levelDone' | 'allDone';
type LevelNum = 1 | 2 | 3 | 4;
type SourceTab = 'today' | 'saved' | 'bank';

interface ActiveVerse {
  id: string;
  ref: string;
  text: string;
  source: SourceTab;
  theme?: MemoryThemeId;
}

const LEVEL_ICONS: Record<LevelNum, ReturnType<typeof require>> = {
  1: CLAY_STAR,
  2: CLAY_PUZZLE,
  3: CLAY_PEN,
  4: CLAY_CROWN,
};

type ClozeFragment =
  | { kind: 'text'; key: string; text: string }
  | { kind: 'blank'; key: string; blankId: number; trailingPunct: string };

const PUNCT_ONLY_RE = /^[.,;:!?'"”’)\]}，。；：、！？》」』]+$/;
const OPENING_PUNCT_RE = /^[“‘"(\[«《「『]+$/;

/**
 * Group ClozeTokens into renderable flex-wrap fragments so each blank is a real
 * rounded pill (`borderRadius: 6`) while trailing punctuation stays attached to
 * its blank/word and never wraps onto an orphan line.
 */
function buildClozeFragments(tokens: readonly ClozeToken[]): ClozeFragment[] {
  const out: ClozeFragment[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (tok.blankId !== null) {
      let trailingPunct = '';
      const next = tokens[i + 1];
      if (next && next.blankId === null && !next.isWord) {
        const trimmed = next.text.trim();
        if (trimmed && PUNCT_ONLY_RE.test(trimmed) && !next.text.startsWith(' ')) {
          trailingPunct = trimmed;
          i++;
        }
      }
      out.push({
        kind: 'blank',
        key: `b:${tok.index}`,
        blankId: tok.blankId,
        trailingPunct,
      });
    } else {
      const trimmed = tok.text.trim();
      if (!trimmed) continue;
      // Attach pure trailing punctuation to the previous text fragment so it never orphans.
      if (PUNCT_ONLY_RE.test(trimmed) && !tok.text.startsWith(' ') && out.length > 0) {
        const prev = out[out.length - 1];
        if (prev.kind === 'text') {
          prev.text += trimmed;
          continue;
        }
      }
      out.push({ kind: 'text', key: `t:${tok.index}`, text: trimmed });
    }
  }
  return out;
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
    <Modal visible transparent animationType="none" onRequestClose={onClose} statusBarTranslucent>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <View style={styles.modalOverlay} pointerEvents="box-none">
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
                  { id: 'bank' as const, label: t('memory.source.library') },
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

  const fromGraceWalk = route.params?.fromGraceWalk === true;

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

  const [view, setView] = useState<MemoryView>(() => (
    route.params?.source === 'overlay' || route.params?.source === 'notif' ? 'level1' : 'hub'
  ));
  const [pickerOpen, setPickerOpen] = useState(false);

  // Persisted unlocked level per verse (1..4)
  const [unlockedMap, setUnlockedMap] = useState<Record<string, number>>({});
  useEffect(() => {
    let alive = true;
    loadMemoryUnlockedLevels().then(map => {
      if (alive) setUnlockedMap(map);
    });
    return () => { alive = false; };
  }, []);

  const verseKey = normalizeRefKey(activeVerse.ref);
  const unlockedLevel = isMastered(activeVerse.ref) ? 4 : Math.max(1, unlockedMap[verseKey] ?? 1);

  // ── Level 1: Fill-in-the-blanks state ──────────────────────────────────
  const cloze = useMemo(
    () => buildClozeStep(activeVerse.text, `${activeVerse.id}:${activeVerse.ref}`, [], lang),
    [activeVerse.id, activeVerse.ref, activeVerse.text, lang],
  );
  const clozeFragments = useMemo(() => buildClozeFragments(cloze.tokens), [cloze.tokens]);
  const [filledByBlank, setFilledByBlank] = useState<Record<number, { choiceId: string; label: string }>>({});
  const [wrongChoiceId, setWrongChoiceId] = useState<string | null>(null);
  const [l1Mistakes, setL1Mistakes] = useState(0);
  const wrongTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // ── Level 2: Rebuild the verse state ───────────────────────────────────
  const rebuild = useMemo(
    () => buildRebuildStep(activeVerse.text, `${activeVerse.id}:${activeVerse.ref}`),
    [activeVerse.id, activeVerse.ref, activeVerse.text],
  );
  const [placedChunkIds, setPlacedChunkIds] = useState<string[]>([]);
  const [wrongChunkId, setWrongChunkId] = useState<string | null>(null);
  const [l2Mistakes, setL2Mistakes] = useState(0);

  // ── Level 3: First-letter / first-char clues state ─────────────────────
  const firstLetterTokens = useMemo(() => buildFirstLetterStep(activeVerse.text), [activeVerse.text]);
  const firstLetterWordCount = useMemo(
    () => firstLetterTokens.filter(tok => tok.isWord).length,
    [firstLetterTokens],
  );
  const [peekedIndices, setPeekedIndices] = useState<Set<number>>(() => new Set());
  const [peekAllStep3, setPeekAllStep3] = useState(false);
  const [l3PeekedEver, setL3PeekedEver] = useState<Set<number>>(() => new Set());
  const [l3PeekAllUsed, setL3PeekAllUsed] = useState(false);

  // ── Level 4: Full recall state ─────────────────────────────────────────
  const [revealLevel4, setRevealLevel4] = useState(false);
  const [l4EverPeeked, setL4EverPeeked] = useState(false);

  // ── Level score result & celebration state ─────────────────────────────
  const [lastLevel, setLastLevel] = useState<LevelNum>(1);
  const [lastScore, setLastScore] = useState(100);
  const [completedThisSession, setCompletedThisSession] = useState(false);
  const [newlyUnlockedIds, setNewlyUnlockedIds] = useState<string[]>([]);
  const [fillBurstKey, setFillBurstKey] = useState(0);

  const cardPop = usePopShake();
  const choicesShake = usePopShake();
  const nextBtnPop = usePopShake();
  const completedRef = useRef(false);
  const completingRef = useRef(false);
  const adFiredRef = useRef(false);

  const resetLevelState = useCallback(() => {
    completingRef.current = false;
    setFilledByBlank({});
    setWrongChoiceId(null);
    setL1Mistakes(0);
    setPlacedChunkIds([]);
    setWrongChunkId(null);
    setL2Mistakes(0);
    setPeekedIndices(new Set());
    setPeekAllStep3(false);
    setL3PeekedEver(new Set());
    setL3PeekAllUsed(false);
    setRevealLevel4(false);
    setL4EverPeeked(false);
  }, []);

  const resetForVerse = useCallback((next: ActiveVerse, markPicked = true) => {
    if (markPicked) userPickedRef.current = true;
    setActiveVerse(next);
    resetLevelState();
    setNewlyUnlockedIds([]);
    setView('hub');
  }, [resetLevelState]);

  const startLevel = useCallback((lvl: LevelNum) => {
    resetLevelState();
    setView(lvl === 1 ? 'level1' : lvl === 2 ? 'level2' : lvl === 3 ? 'level3' : 'level4');
  }, [resetLevelState]);

  // Sync initial default only while untouched.
  const userPickedRef = useRef(Boolean(route.params?.ref));
  useEffect(() => {
    if (
      !userPickedRef.current
      && activeVerse.source === 'today'
      && todayItem.id !== activeVerse.id
      && view === 'hub'
      && Object.keys(filledByBlank).length === 0
    ) {
      resetForVerse(todayItem, false);
    }
  }, [todayItem, activeVerse.id, activeVerse.source, view, filledByBlank, resetForVerse]);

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

  useEffect(() => {
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  }, [view, activeVerse.id]);

  useEffect(() => {
    return navigation.addListener('beforeRemove', () => {
      if (!fromGraceWalk && completedRef.current && !adFiredRef.current) {
        adFiredRef.current = true;
        showInterstitialAfterNavigation('memory_end');
      }
    });
  }, [navigation, fromGraceWalk]);

  useEffect(() => () => {
    if (wrongTimerRef.current) clearTimeout(wrongTimerRef.current);
  }, []);

  const onExit = useCallback(() => {
    navigation.goBack();
    if (!fromGraceWalk && (completedThisSession || completedRef.current) && !adFiredRef.current) {
      adFiredRef.current = true;
      showInterstitialAfterNavigation('memory_end');
    }
  }, [navigation, fromGraceWalk, completedThisSession]);

  const handleHeaderBack = useCallback(() => {
    if (view === 'hub' || view === 'allDone') {
      onExit();
    } else {
      setView('hub');
    }
    return true;
  }, [view, onExit]);

  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener('hardwareBackPress', handleHeaderBack);
      return () => sub.remove();
    }, [handleHeaderBack]),
  );

  // ── Live score calculations per active level ───────────────────────────
  const l1Score = useMemo(
    () => computeMemoryScore(Math.max(1, cloze.answers.length), l1Mistakes),
    [cloze.answers.length, l1Mistakes],
  );
  const l2Score = useMemo(
    () => computeMemoryScore(Math.max(1, rebuild.expected.length), l2Mistakes),
    [rebuild.expected.length, l2Mistakes],
  );
  const l3Mistakes = l3PeekedEver.size + (l3PeekAllUsed ? 3 : 0);
  const l3Score = useMemo(
    () => computeMemoryScore(Math.max(4, Math.min(8, firstLetterWordCount)), l3Mistakes),
    [firstLetterWordCount, l3Mistakes],
  );
  const l4Score = l4EverPeeked ? 85 : 100;

  const activeLiveScore = view === 'level1'
    ? l1Score
    : view === 'level2'
      ? l2Score
      : view === 'level3'
        ? l3Score
        : view === 'level4'
          ? l4Score
          : null;

  // ── Level 1 handlers ───────────────────────────────────────────────────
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

  const prevAllFilledRef = useRef(false);
  useEffect(() => {
    if (allBlanksFilled && !prevAllFilledRef.current) {
      nextBtnPop.triggerPop(1.04);
    }
    prevAllFilledRef.current = allBlanksFilled;
  }, [allBlanksFilled, nextBtnPop]);

  const onTapChoice = (choiceId: string, label: string) => {
    if (nextOpenBlank === null) return;
    const expected = cloze.answers[nextOpenBlank];
    if (label.toLowerCase() === expected.toLowerCase()) {
      setWrongChoiceId(null);
      setFilledByBlank(prev => ({ ...prev, [nextOpenBlank]: { choiceId, label: expected } }));
      cardPop.triggerPop(1.025);
      setFillBurstKey(k => k + 1);
    } else {
      setWrongChoiceId(choiceId);
      setL1Mistakes(m => m + 1);
      choicesShake.triggerShake(8);
      if (wrongTimerRef.current) clearTimeout(wrongTimerRef.current);
      wrongTimerRef.current = setTimeout(() => setWrongChoiceId(null), 900);
    }
  };

  const onClearBlank = (blankId: number) => {
    setFilledByBlank(prev => {
      const next = { ...prev };
      delete next[blankId];
      return next;
    });
  };

  // ── Level 2 handlers ───────────────────────────────────────────────────
  const placedChunks = useMemo(() => {
    const byId = new Map(rebuild.expected.map(c => [c.id, c]));
    return placedChunkIds
      .map(id => byId.get(id))
      .filter((c): c is NonNullable<typeof c> => Boolean(c));
  }, [rebuild.expected, placedChunkIds]);

  const allChunksPlaced = rebuild.expected.length > 0 && placedChunkIds.length >= rebuild.expected.length;
  const verseIsCjk = isCjkText(activeVerse.text);

  const onTapRebuildChunk = (chunkId: string, order: number) => {
    const expectedOrder = placedChunkIds.length;
    if (order === expectedOrder) {
      setWrongChunkId(null);
      setPlacedChunkIds(prev => [...prev, chunkId]);
      cardPop.triggerPop(1.025);
    } else {
      setWrongChunkId(chunkId);
      setL2Mistakes(m => m + 1);
      choicesShake.triggerShake(8);
      if (wrongTimerRef.current) clearTimeout(wrongTimerRef.current);
      wrongTimerRef.current = setTimeout(() => setWrongChunkId(null), 900);
    }
  };

  // ── Level 3 handlers ───────────────────────────────────────────────────
  const togglePeekToken = (tokenIndex: number) => {
    setPeekedIndices(prev => {
      const next = new Set(prev);
      if (next.has(tokenIndex)) {
        next.delete(tokenIndex);
      } else {
        next.add(tokenIndex);
        setL3PeekedEver(ever => {
          if (ever.has(tokenIndex)) return ever;
          const updated = new Set(ever);
          updated.add(tokenIndex);
          return updated;
        });
      }
      return next;
    });
  };

  const togglePeekAllLevel3 = () => {
    setPeekAllStep3(prev => {
      if (!prev) setL3PeekAllUsed(true);
      return !prev;
    });
  };

  // ── Level completion -> ScoreArcKey ────────────────────────────────────
  const finishPracticeLevel = async (lvl: 1 | 2 | 3, score: number) => {
    if (completingRef.current) return;
    completingRef.current = true;
    setLastLevel(lvl);
    setLastScore(score);
    if (score >= MEMORY_PASS_SCORE) {
      const nextLvl = Math.min(4, lvl + 1);
      const updatedMap = await unlockMemoryLevelForRef(activeVerse.ref, nextLvl);
      setUnlockedMap(updatedMap);
      await markGraceWalkMemoryDone(score);
      markToday();
      completedRef.current = true;
      setCompletedThisSession(true);
    }
    setView('levelDone');
  };

  const onCompleteRecall = async () => {
    if (completingRef.current) return;
    completingRef.current = true;
    const score = l4Score;
    setLastLevel(4);
    setLastScore(score);
    const beforeSet = new Set(milestones.filter(m => m.achieved).map(m => m.id));
    const nextProgress = recordCompletion(activeVerse.ref, activeVerse.text);
    const today = new Date();
    const ymd = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    const afterUnlocked = evaluateMemoryMilestones(nextProgress, ymd)
      .filter(m => m.achieved && !beforeSet.has(m.id))
      .map(m => m.id);
    setNewlyUnlockedIds(afterUnlocked);
    const updatedMap = await unlockMemoryLevelForRef(activeVerse.ref, 4);
    setUnlockedMap(updatedMap);
    await markGraceWalkMemoryDone(score);
    markToday();
    completedRef.current = true;
    setCompletedThisSession(true);
    setView('allDone');
  };

  const onPracticeAnother = () => {
    const idx = bankItems.findIndex(b => b.id === activeVerse.id);
    const nextVerse = bankItems[(idx + 1) % bankItems.length];
    resetForVerse(nextVerse);
  };

  const nextPlayableLevel = Math.min(4, unlockedLevel) as LevelNum;
  const passedLast = lastScore >= MEMORY_PASS_SCORE;

  return (
    <View style={[styles.root, { paddingTop: insets.top + 8 }]}>
      {/* Clean flat top bar */}
      <View style={styles.header}>
        <TouchableOpacity onPress={handleHeaderBack} style={styles.iconBtn} hitSlop={10}>
          <Feather name={view === 'hub' || view === 'allDone' ? 'x' : 'chevron-left'} size={22} color={TXT} />
        </TouchableOpacity>
        <Text style={styles.headerTitle} numberOfLines={1}>
          {t('memory.title')}
        </Text>
        {activeLiveScore !== null ? (
          <View style={[styles.liveScorePill, activeLiveScore >= MEMORY_PASS_SCORE ? styles.liveScoreGood : styles.liveScoreLow]}>
            <Text style={[styles.liveScoreText, activeLiveScore >= MEMORY_PASS_SCORE ? styles.liveScoreTextGood : styles.liveScoreTextLow]}>
              {t('memory.liveScore', { n: activeLiveScore })}
            </Text>
          </View>
        ) : (
          <TouchableOpacity onPress={() => setPickerOpen(true)} style={styles.switchBtn} activeOpacity={0.8}>
            <Feather name="book-open" size={14} color={ROSE} />
            <Text style={styles.switchBtnText} numberOfLines={1}>{t('memory.changeVerse')}</Text>
          </TouchableOpacity>
        )}
      </View>

      <ScrollView
        ref={scrollRef}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 36 }]}
      >
        {/* ── VIEW: 4-LEVEL HUB ── */}
        {view === 'hub' && (
          <StaggerReveal key={`hub:${activeVerse.id}`} delay={0} distance={12}>
            <View style={styles.hubHeroCard}>
              <View style={styles.hubTopRow}>
                <Text style={styles.hubKicker}>{t('memory.hub.kicker')}</Text>
                <View style={styles.streakPill}>
                  <Feather name="zap" size={13} color={ROSE} />
                  <Text style={styles.streakPillText}>{t('memory.streakDays', { n: streak })}</Text>
                </View>
              </View>
              <Text style={styles.hubRef}>{activeVerse.ref}</Text>
              <Text style={styles.hubVersePreview} numberOfLines={3}>{activeVerse.text}</Text>
              <Text style={styles.hubSub}>{t('memory.hub.sub')}</Text>
            </View>

            <View style={styles.levelsList}>
              {([1, 2, 3, 4] as const).map(lvl => {
                const unlocked = lvl <= unlockedLevel;
                const cleared = lvl < unlockedLevel || isMastered(activeVerse.ref);
                const isNext = lvl === nextPlayableLevel && !isMastered(activeVerse.ref);
                return (
                  <TouchableOpacity
                    key={lvl}
                    disabled={!unlocked}
                    onPress={() => startLevel(lvl)}
                    activeOpacity={0.84}
                    style={[
                      styles.levelCard,
                      isNext && styles.levelCardNext,
                      !unlocked && styles.levelCardLocked,
                    ]}
                  >
                    <Image
                      source={LEVEL_ICONS[lvl]}
                      style={[styles.levelClayIcon, !unlocked && styles.levelIconDim]}
                      resizeMode="contain"
                      fadeDuration={0}
                    />
                    <View style={styles.levelCopy}>
                      <Text style={styles.levelTitle} numberOfLines={1}>
                        {t(`memory.level${lvl}.title`)}
                      </Text>
                      <Text style={styles.levelSub} numberOfLines={2}>
                        {unlocked
                          ? t(`memory.level${lvl}.sub`)
                          : t('memory.level.locked', { n: lvl - 1 })}
                      </Text>
                    </View>
                    {!unlocked ? (
                      <Image source={CLAY_LOCK} style={styles.lockClayIcon} resizeMode="contain" fadeDuration={0} />
                    ) : cleared ? (
                      <View style={styles.clearedCheck}>
                        <Feather name="check" size={16} color="#FFFFFF" />
                      </View>
                    ) : (
                      <Feather name="chevron-right" size={20} color={ROSE} />
                    )}
                  </TouchableOpacity>
                );
              })}
            </View>

            <TouchableOpacity
              onPress={() => startLevel(nextPlayableLevel)}
              activeOpacity={0.85}
              style={styles.primaryCta}
            >
              <Text style={styles.primaryCtaText}>
                {t('memory.score.nextLevel', { n: nextPlayableLevel })}
              </Text>
              <Feather name="arrow-right" size={18} color="#FFFFFF" />
            </TouchableOpacity>
          </StaggerReveal>
        )}

        {/* ── LEVEL 1: Fill-in-the-Blanks ── */}
        {view === 'level1' && (
          <StaggerReveal key={`l1:${activeVerse.id}`} delay={0} distance={12}>
            <View style={styles.refBanner}>
              <Text style={styles.refKicker}>{t('memory.level1.title')}</Text>
              <Text style={styles.refTitle}>{activeVerse.ref}</Text>
            </View>

            <Animated.View style={[styles.verseCard, cardPop.animatedStyle]}>
              <SparkBurst
                triggerKey={fillBurstKey}
                color={VERDICT_GREEN}
                secondaryColor={GOLD}
                size={140}
                compact
                style={styles.cardBurst}
              />
              <View style={styles.clozeFlowWrap}>
                {clozeFragments.map(frag => {
                  if (frag.kind === 'text') {
                    const needsSpace = !verseIsCjk && !OPENING_PUNCT_RE.test(frag.text);
                    return (
                      <Text key={frag.key} style={styles.clozeWordText}>
                        {frag.text}{needsSpace ? ' ' : ''}
                      </Text>
                    );
                  }
                  const filled = filledByBlank[frag.blankId];
                  const isActive = frag.blankId === nextOpenBlank;
                  return (
                    <View key={frag.key} style={styles.blankCluster}>
                      <TouchableOpacity
                        disabled={!filled}
                        onPress={() => onClearBlank(frag.blankId)}
                        activeOpacity={0.75}
                        style={[
                          styles.blankBox,
                          filled
                            ? styles.blankBoxFilled
                            : isActive
                              ? styles.blankBoxActive
                              : styles.blankBoxPending,
                        ]}
                      >
                        <Text
                          style={[
                            styles.blankBoxText,
                            filled
                              ? styles.blankBoxTextFilled
                              : isActive
                                ? styles.blankBoxTextActive
                                : styles.blankBoxTextPending,
                          ]}
                        >
                          {filled ? filled.label : '_____'}
                        </Text>
                      </TouchableOpacity>
                      {!!frag.trailingPunct && (
                        <Text style={styles.clozeWordText}>{frag.trailingPunct}</Text>
                      )}
                      {!verseIsCjk && <Text style={styles.clozeWordText}> </Text>}
                    </View>
                  );
                })}
              </View>
            </Animated.View>

            {/* Left-aligned larger prompt + generous bottom gap + compact 34px word chips */}
            <View style={styles.bankCard}>
              <Text style={[styles.bankPrompt, wrongChoiceId && styles.bankPromptWrong]}>
                {wrongChoiceId ? t('memory.level1.wrong') : t('memory.level1.prompt')}
              </Text>

              <Animated.View style={[styles.choicesWrap, choicesShake.animatedStyle]}>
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
                      <Text
                        style={[
                          styles.choiceChipText,
                          used && styles.choiceChipTextUsed,
                          wrong && styles.choiceChipTextWrong,
                        ]}
                      >
                        {c.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </Animated.View>
            </View>

            <Animated.View style={nextBtnPop.animatedStyle}>
              <TouchableOpacity
                disabled={!allBlanksFilled}
                onPress={() => { void finishPracticeLevel(1, l1Score); }}
                activeOpacity={0.85}
                style={[styles.primaryCta, !allBlanksFilled && styles.primaryCtaDisabled]}
              >
                <Text style={styles.primaryCtaText}>{t('memory.level1.finish')}</Text>
                <Feather name="arrow-right" size={18} color="#FFFFFF" />
              </TouchableOpacity>
            </Animated.View>
          </StaggerReveal>
        )}

        {/* ── LEVEL 2: Rebuild the Verse ── */}
        {view === 'level2' && (
          <StaggerReveal key={`l2:${activeVerse.id}`} delay={0} distance={12}>
            <View style={styles.refBanner}>
              <Text style={styles.refKicker}>{t('memory.level2.title')}</Text>
              <Text style={styles.refTitle}>{activeVerse.ref}</Text>
            </View>

            <Animated.View style={[styles.verseCard, styles.rebuildCanvas, cardPop.animatedStyle]}>
              {placedChunks.length === 0 ? (
                <Text style={styles.rebuildPlaceholder}>{t('memory.level2.emptySlot')}</Text>
              ) : (
                <View style={styles.rebuildPlacedWrap}>
                  {placedChunks.map(ch => (
                    <View key={ch.id} style={[styles.placedPill, allChunksPlaced && styles.placedPillDone]}>
                      <Text style={[styles.placedPillText, allChunksPlaced && styles.placedPillTextDone]}>
                        {ch.text}
                      </Text>
                    </View>
                  ))}
                </View>
              )}
            </Animated.View>

            <View style={styles.bankCard}>
              <Text style={[styles.bankPrompt, wrongChunkId && styles.bankPromptWrong]}>
                {wrongChunkId ? t('memory.level2.wrong') : t('memory.level2.prompt')}
              </Text>

              <Animated.View style={[styles.choicesWrap, choicesShake.animatedStyle]}>
                {rebuild.shuffled.map(chunk => {
                  const used = placedChunkIds.includes(chunk.id);
                  const wrong = wrongChunkId === chunk.id;
                  return (
                    <TouchableOpacity
                      key={chunk.id}
                      disabled={used || allChunksPlaced}
                      onPress={() => onTapRebuildChunk(chunk.id, chunk.order)}
                      activeOpacity={0.8}
                      style={[
                        styles.phraseChip,
                        used && styles.choiceChipUsed,
                        wrong && styles.choiceChipWrong,
                      ]}
                    >
                      <Text
                        style={[
                          styles.choiceChipText,
                          used && styles.choiceChipTextUsed,
                          wrong && styles.choiceChipTextWrong,
                        ]}
                      >
                        {chunk.text}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </Animated.View>
            </View>

            <TouchableOpacity
              disabled={!allChunksPlaced}
              onPress={() => { void finishPracticeLevel(2, l2Score); }}
              activeOpacity={0.85}
              style={[styles.primaryCta, !allChunksPlaced && styles.primaryCtaDisabled]}
            >
              <Text style={styles.primaryCtaText}>{t('memory.level2.finish')}</Text>
              <Feather name="arrow-right" size={18} color="#FFFFFF" />
            </TouchableOpacity>
          </StaggerReveal>
        )}

        {/* ── LEVEL 3: First-Letter / First-Char Clues ── */}
        {view === 'level3' && (
          <StaggerReveal key={`l3:${activeVerse.id}`} delay={0} distance={12}>
            <View style={styles.refBanner}>
              <Text style={styles.refKicker}>{t('memory.level3.title')}</Text>
              <Text style={styles.refTitle}>{activeVerse.ref}</Text>
            </View>

            <Text style={styles.levelInstruction}>{t('memory.step2.hint')}</Text>

            <View style={styles.verseCard}>
              <Text style={styles.clueVerseText}>
                {firstLetterTokens.map(tok => {
                  if (!tok.isWord) return <Text key={tok.index}>{tok.text}</Text>;
                  const shown = peekAllStep3 || peekedIndices.has(tok.index);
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
              onPress={togglePeekAllLevel3}
              activeOpacity={0.8}
              style={styles.secondaryBtn}
            >
              <Feather name={peekAllStep3 ? 'eye-off' : 'eye'} size={16} color={ROSE} />
              <Text style={styles.secondaryBtnText}>
                {t(peekAllStep3 ? 'memory.hideVerse' : 'memory.peekVerse')}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => { void finishPracticeLevel(3, l3Score); }}
              activeOpacity={0.85}
              style={styles.primaryCta}
            >
              <Text style={styles.primaryCtaText}>{t('memory.level3.finish')}</Text>
              <Feather name="arrow-right" size={18} color="#FFFFFF" />
            </TouchableOpacity>
          </StaggerReveal>
        )}

        {/* ── LEVEL 4: Full Recall ── */}
        {view === 'level4' && (
          <StaggerReveal key={`l4:${activeVerse.id}`} delay={0} distance={12}>
            <View style={styles.refBanner}>
              <Text style={styles.refKicker}>{t('memory.level4.title')}</Text>
              <Text style={styles.refTitle}>{activeVerse.ref}</Text>
            </View>

            <Text style={styles.levelInstruction}>{t('memory.step3.hint')}</Text>

            <View style={[styles.verseCard, styles.recallCard]}>
              <Image source={CLAY_CROWN} style={styles.recallCrown} resizeMode="contain" fadeDuration={0} />
              <Text style={styles.recallRef}>{activeVerse.ref}</Text>
              {revealLevel4 ? (
                <Text style={styles.recallText}>{activeVerse.text}</Text>
              ) : (
                <Text style={styles.recallPlaceholder}>{t('memory.step3.prompt')}</Text>
              )}
              <TouchableOpacity
                onPress={() => {
                  setRevealLevel4(v => {
                    if (!v) setL4EverPeeked(true);
                    return !v;
                  });
                }}
                activeOpacity={0.8}
                style={styles.checkRecallBtn}
              >
                <Feather name={revealLevel4 ? 'eye-off' : 'eye'} size={15} color={LAV} />
                <Text style={styles.checkRecallText}>
                  {t(revealLevel4 ? 'memory.hideVerse' : 'memory.step3.check')}
                </Text>
              </TouchableOpacity>
            </View>

            <TouchableOpacity
              onPress={() => { void onCompleteRecall(); }}
              activeOpacity={0.85}
              style={styles.primaryCta}
            >
              <Feather name="check-circle" size={18} color="#FFFFFF" />
              <Text style={styles.primaryCtaText}>{t('memory.step3.complete')}</Text>
            </TouchableOpacity>
          </StaggerReveal>
        )}

        {/* ── LEVEL SCORE ARC + GOLDEN KEY RESULT ── */}
        {view === 'levelDone' && (
          <View style={styles.scoreResultWrap}>
            <StaggerReveal delay={0} distance={12}>
              <Text style={styles.scoreHeadline}>
                {passedLast
                  ? t('memory.score.passedTitle', { n: lastLevel })
                  : t('memory.score.retryTitle')}
              </Text>
            </StaggerReveal>

            <View style={styles.arcSection}>
              <ScoreArcKey
                score={lastScore}
                threshold={MEMORY_PASS_SCORE}
                scoreCaption={t('memory.score.label')}
                thresholdLabel={t('memory.score.threshold')}
                badgeLabel={
                  passedLast
                    ? lastLevel < 4
                      ? t('memory.score.unlockedNext', { n: lastLevel + 1 })
                      : t('memory.score.keyEarned')
                    : t('memory.score.need80')
                }
              />
            </View>

            <View style={styles.doneVerseCard}>
              <Text style={styles.doneVerseRef}>{activeVerse.ref}</Text>
              <Text style={styles.doneVerseText}>{activeVerse.text}</Text>
            </View>

            {passedLast ? (
              fromGraceWalk ? (
                <>
                  <TouchableOpacity
                    onPress={onExit}
                    activeOpacity={0.85}
                    style={styles.primaryCta}
                  >
                    <Text style={styles.primaryCtaText}>{t('memory.score.backToWalk')}</Text>
                    <Feather name="arrow-right" size={18} color="#FFFFFF" />
                  </TouchableOpacity>
                  {lastLevel < 4 && (
                    <TouchableOpacity
                      onPress={() => startLevel((lastLevel + 1) as LevelNum)}
                      activeOpacity={0.8}
                      style={styles.secondaryBtnFull}
                    >
                      <Text style={styles.secondaryBtnText}>
                        {t('memory.score.nextLevel', { n: lastLevel + 1 })}
                      </Text>
                    </TouchableOpacity>
                  )}
                </>
              ) : (
                <>
                  {lastLevel < 4 && (
                    <TouchableOpacity
                      onPress={() => startLevel((lastLevel + 1) as LevelNum)}
                      activeOpacity={0.85}
                      style={styles.primaryCta}
                    >
                      <Text style={styles.primaryCtaText}>
                        {t('memory.score.nextLevel', { n: lastLevel + 1 })}
                      </Text>
                      <Feather name="arrow-right" size={18} color="#FFFFFF" />
                    </TouchableOpacity>
                  )}
                  <TouchableOpacity
                    onPress={() => setView('hub')}
                    activeOpacity={0.8}
                    style={styles.doneCloseBtn}
                  >
                    <Text style={styles.doneCloseText}>{t('memory.score.allLevels')}</Text>
                  </TouchableOpacity>
                </>
              )
            ) : (
              <>
                <TouchableOpacity
                  onPress={() => startLevel(lastLevel)}
                  activeOpacity={0.85}
                  style={styles.primaryCta}
                >
                  <Text style={styles.primaryCtaText}>{t('memory.score.tryAgain')}</Text>
                  <Feather name="refresh-cw" size={16} color="#FFFFFF" />
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => setView('hub')}
                  activeOpacity={0.8}
                  style={styles.doneCloseBtn}
                >
                  <Text style={styles.doneCloseText}>{t('memory.score.allLevels')}</Text>
                </TouchableOpacity>
              </>
            )}
          </View>
        )}

        {/* ── ALL 4 LEVELS MASTERED CELEBRATION ── */}
        {view === 'allDone' && (
          <View style={styles.doneWrap}>
            <View style={styles.confettiBox} pointerEvents="none">
              <LottieView
                source={LOTTIE_CONFETTI}
                autoPlay
                loop={false}
                style={StyleSheet.absoluteFillObject}
              />
            </View>

            <ScoreArcKey
              score={lastScore}
              threshold={MEMORY_PASS_SCORE}
              scoreCaption={t('memory.score.label')}
              thresholdLabel={t('memory.score.threshold')}
              badgeLabel={t('memory.score.keyEarned')}
            />

            <StaggerReveal delay={120} distance={12} style={{ marginTop: 14 }}>
              <Text style={styles.doneTitle}>{t('memory.done.title')}</Text>
              <Text style={styles.doneSub}>{t('memory.done.sub')}</Text>
            </StaggerReveal>

            <StaggerReveal delay={200} distance={14} style={styles.doneVerseCard}>
              <Text style={styles.doneVerseRef}>{activeVerse.ref}</Text>
              <Text style={styles.doneVerseText}>{activeVerse.text}</Text>
            </StaggerReveal>

            <StaggerReveal delay={260} distance={14} style={styles.doneStatsRow}>
              <View style={styles.doneStatBox}>
                <RollingNumber value={streak} from={Math.max(0, streak - 1)} delay={300} duration={540} style={styles.doneStatNum} />
                <Text style={styles.doneStatLabel}>{t('memory.done.streakLabel')}</Text>
              </View>
              <View style={styles.doneStatBox}>
                <RollingNumber value={masteredCount} from={Math.max(0, masteredCount - 1)} delay={360} duration={540} style={styles.doneStatNum} />
                <Text style={styles.doneStatLabel}>{t('memory.done.masteredLabel')}</Text>
              </View>
            </StaggerReveal>

            <StaggerReveal delay={320} distance={14} style={styles.milestonesCard}>
              <Text style={styles.milestonesTitle}>{t('memory.milestones.title')}</Text>
              <View style={styles.milestonesRow}>
                {milestones.map(m => {
                  const isNew = newlyUnlockedIds.includes(m.id);
                  return (
                    <View
                      key={m.id}
                      style={[
                        styles.milestoneItem,
                        m.achieved && styles.milestoneItemDone,
                        isNew && styles.milestoneItemNew,
                      ]}
                    >
                      <Feather
                        name={m.icon}
                        size={15}
                        color={isNew ? '#9A6300' : m.achieved ? ROSE : TXTSUB}
                      />
                      <Text
                        style={[
                          styles.milestoneText,
                          m.achieved && styles.milestoneTextDone,
                          isNew && styles.milestoneTextNew,
                        ]}
                        numberOfLines={1}
                      >
                        {t(m.titleKey)}
                      </Text>
                      {isNew && (
                        <View style={styles.newPill}>
                          <Text style={styles.newPillText}>{t('memory.milestone.newBadge')}</Text>
                        </View>
                      )}
                    </View>
                  );
                })}
              </View>
            </StaggerReveal>

            <View style={{ width: '100%', alignItems: 'center' }}>
              <TouchableOpacity
                onPress={fromGraceWalk ? onExit : onPracticeAnother}
                activeOpacity={0.85}
                style={styles.primaryCta}
              >
                <Text style={styles.primaryCtaText}>
                  {fromGraceWalk ? t('memory.score.backToWalk') : t('memory.done.another')}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={onExit}
                activeOpacity={0.8}
                style={styles.doneCloseBtn}
              >
                <Text style={styles.doneCloseText}>{t('memory.done.finish')}</Text>
              </TouchableOpacity>
            </View>
          </View>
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
    paddingBottom: 12,
    gap: 8,
  },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    flex: 1,
    minWidth: 0,
    fontSize: 18.5,
    fontFamily: FONTS.loraBold,
    fontWeight: '600',
    color: TXT,
    textAlign: 'center',
  },
  switchBtn: {
    flexShrink: 1,
    maxWidth: '42%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: '#FCEBF0',
  },
  switchBtnText: { fontSize: 12.5, fontFamily: FONTS.latoBold, fontWeight: '700', color: ROSE },

  liveScorePill: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
  },
  liveScoreGood: { backgroundColor: '#E6F1E6' },
  liveScoreLow: { backgroundColor: '#FCEBF0' },
  liveScoreText: { fontSize: 13, fontFamily: FONTS.latoBold, fontWeight: '700' },
  liveScoreTextGood: { color: VERDICT_GREEN },
  liveScoreTextLow: { color: ROSE },

  scroll: { paddingHorizontal: P, paddingTop: 4 },

  // Hub
  hubHeroCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: CARD_RADIUS,
    padding: 18,
    marginBottom: 14,
  },
  hubTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 8,
  },
  hubKicker: {
    fontSize: 12,
    fontFamily: FONTS.latoBold,
    fontWeight: '700',
    color: ROSE,
    letterSpacing: 0.7,
  },
  streakPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: '#FCEBF0',
  },
  streakPillText: { fontSize: 12.5, fontFamily: FONTS.latoBold, fontWeight: '700', color: ROSE },
  hubRef: {
    fontSize: 21,
    fontFamily: FONTS.loraBold,
    fontWeight: '600',
    color: TXT,
    marginBottom: 6,
  },
  hubVersePreview: {
    fontSize: 15.5,
    lineHeight: 24,
    fontFamily: FONTS.merriweather,
    color: TXT,
    marginBottom: 10,
  },
  hubSub: {
    fontSize: 14,
    lineHeight: 20,
    fontFamily: FONTS.lato,
    color: TXTSUB,
  },
  levelsList: {
    gap: 10,
    marginBottom: 18,
  },
  levelCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
    backgroundColor: '#FFFFFF',
    borderRadius: CARD_RADIUS,
    paddingHorizontal: 14,
    paddingVertical: 14,
  },
  levelCardNext: {
    backgroundColor: '#FCEBF0',
  },
  levelCardLocked: {
    backgroundColor: '#F5EFEF',
  },
  levelClayIcon: {
    width: 44,
    height: 44,
  },
  levelIconDim: {
    opacity: 0.55,
  },
  lockClayIcon: {
    width: 32,
    height: 32,
  },
  levelCopy: {
    flex: 1,
  },
  levelTitle: {
    fontSize: 16,
    fontFamily: FONTS.loraBold,
    fontWeight: '600',
    color: TXT,
  },
  levelSub: {
    fontSize: 13.5,
    lineHeight: 19,
    fontFamily: FONTS.lato,
    color: TXTSUB,
    marginTop: 2,
  },
  clearedCheck: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: GREEN_DONE,
    alignItems: 'center',
    justifyContent: 'center',
  },

  // Level header & verse cards
  refBanner: {
    marginBottom: 12,
  },
  refKicker: {
    fontSize: 12.5,
    fontFamily: FONTS.latoBold,
    fontWeight: '700',
    color: ROSE,
    letterSpacing: 0.5,
  },
  refTitle: {
    fontSize: 21,
    fontFamily: FONTS.loraBold,
    fontWeight: '600',
    color: TXT,
    marginTop: 2,
  },
  levelInstruction: {
    fontSize: 15,
    fontFamily: FONTS.lato,
    color: TXTSUB,
    lineHeight: 22,
    marginBottom: 14,
  },
  verseCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: CARD_RADIUS,
    padding: 20,
    marginBottom: 14,
  },
  cardBurst: { position: 'absolute', alignSelf: 'center', top: -14 },

  // Level 1 flex-wrap verse + 6px small-radius blanks
  clozeFlowWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    rowGap: 8,
  },
  clozeWordText: {
    fontSize: 19,
    lineHeight: 30,
    fontFamily: FONTS.merriweather,
    color: TXT,
  },
  blankCluster: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  blankBox: {
    borderRadius: 6,
    paddingHorizontal: 9,
    paddingVertical: 3,
    minWidth: 60,
    alignItems: 'center',
    justifyContent: 'center',
  },
  blankBoxActive: { backgroundColor: '#FCEBF0' },
  blankBoxPending: { backgroundColor: SURFACE_WARM },
  blankBoxFilled: { backgroundColor: '#E6F1E6' },
  blankBoxText: {
    fontSize: 17,
    fontFamily: FONTS.latoBold,
    fontWeight: '700',
  },
  blankBoxTextActive: { color: ROSE },
  blankBoxTextPending: { color: TXTSUB },
  blankBoxTextFilled: { color: VERDICT_GREEN },

  // Word / Phrase bank card (left-aligned 16.5pt prompt, 20px bottom margin, compact 34px chips)
  bankCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: CARD_RADIUS,
    padding: 18,
    marginBottom: 18,
  },
  bankPrompt: {
    fontSize: 16.5,
    lineHeight: 23,
    fontFamily: FONTS.loraBold,
    fontWeight: '600',
    color: TXT,
    textAlign: 'left',
    marginBottom: 20,
  },
  bankPromptWrong: {
    color: ROSE,
  },
  choicesWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  choiceChip: {
    height: 34,
    paddingHorizontal: 13,
    borderRadius: 9,
    backgroundColor: SURFACE_WARM,
    alignItems: 'center',
    justifyContent: 'center',
  },
  phraseChip: {
    minHeight: 36,
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: 9,
    backgroundColor: SURFACE_WARM,
    justifyContent: 'center',
  },
  choiceChipUsed: { backgroundColor: '#F5EFEF', opacity: 0.42 },
  choiceChipWrong: { backgroundColor: '#FCEBF0' },
  choiceChipText: { fontSize: 15, fontFamily: FONTS.latoBold, fontWeight: '700', color: TXT },
  choiceChipTextUsed: { color: TXTSUB },
  choiceChipTextWrong: { color: ROSE },

  // Level 2 rebuild box
  rebuildCanvas: {
    minHeight: 112,
    justifyContent: 'center',
  },
  rebuildPlaceholder: {
    fontSize: 15.5,
    fontFamily: FONTS.lato,
    color: TXTSUB,
    lineHeight: 22,
  },
  rebuildPlacedWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  placedPill: {
    backgroundColor: '#FCEBF0',
    borderRadius: 8,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  placedPillDone: {
    backgroundColor: '#E6F1E6',
  },
  placedPillText: {
    fontSize: 15.5,
    fontFamily: FONTS.merriweather,
    color: TXT,
  },
  placedPillTextDone: {
    color: VERDICT_GREEN,
  },

  // Level 3 clues
  clueVerseText: {
    fontSize: 19,
    lineHeight: 31,
    fontFamily: FONTS.merriweather,
    color: TXT,
  },
  clueWord: { color: LAV, fontFamily: FONTS.latoBold, fontWeight: '700' },
  peekedWord: { color: ROSE },

  secondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 46,
    borderRadius: BTN_RADIUS,
    backgroundColor: '#FCEBF0',
    marginBottom: 14,
  },
  secondaryBtnFull: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    height: 48,
    borderRadius: BTN_RADIUS,
    backgroundColor: SURFACE_WARM,
    marginTop: 10,
  },
  secondaryBtnText: { fontSize: 15, fontFamily: FONTS.latoBold, fontWeight: '700', color: ROSE },

  // Level 4 recall
  recallCard: { alignItems: 'center', paddingVertical: 26 },
  recallCrown: { width: 56, height: 56, marginBottom: 10 },
  recallRef: {
    fontSize: 20,
    fontFamily: FONTS.loraBold,
    fontWeight: '600',
    color: TXT,
    marginBottom: 12,
  },
  recallPlaceholder: {
    fontSize: 15.5,
    fontFamily: FONTS.lato,
    color: TXTSUB,
    textAlign: 'center',
    lineHeight: 23,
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
    borderRadius: 999,
    backgroundColor: SURFACE_WARM,
  },
  checkRecallText: { fontSize: 14, fontFamily: FONTS.latoBold, fontWeight: '700', color: LAV },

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
  primaryCtaDisabled: { opacity: 0.42 },
  primaryCtaText: { color: '#FFFFFF', fontSize: 16.5, fontFamily: FONTS.latoBold, fontWeight: '700' },

  // ScoreArcKey result screen
  scoreResultWrap: {
    alignItems: 'center',
    paddingTop: 8,
  },
  scoreHeadline: {
    fontSize: 25,
    fontFamily: FONTS.loraBold,
    fontWeight: '600',
    color: TXT,
    textAlign: 'center',
  },
  arcSection: {
    width: '100%',
    marginTop: 12,
    marginBottom: 18,
    alignItems: 'center',
  },

  // All done celebration
  doneWrap: { alignItems: 'center', paddingTop: 8 },
  confettiBox: {
    position: 'absolute',
    top: -20,
    left: 0,
    right: 0,
    height: 280,
  },
  doneTitle: { fontSize: 24, fontFamily: FONTS.loraBold, fontWeight: '600', color: TXT, textAlign: 'center' },
  doneSub: { fontSize: 15, fontFamily: FONTS.lato, color: TXTSUB, textAlign: 'center', marginTop: 6, marginBottom: 18 },
  doneVerseCard: {
    width: '100%',
    backgroundColor: '#FFFFFF',
    borderRadius: CARD_RADIUS,
    padding: 18,
    marginBottom: 16,
  },
  doneVerseRef: { fontSize: 14.5, fontFamily: FONTS.latoBold, fontWeight: '700', color: ROSE, marginBottom: 6 },
  doneVerseText: { fontSize: 16.5, fontFamily: FONTS.merriweather, color: TXT, lineHeight: 27 },
  doneStatsRow: { flexDirection: 'row', gap: 12, width: '100%', marginBottom: 14 },
  doneStatBox: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: CARD_RADIUS,
    padding: 14,
    alignItems: 'center',
  },
  doneStatNum: { fontSize: 24, fontFamily: FONTS.loraBold, fontWeight: '600', color: ROSE },
  doneStatLabel: { fontSize: 13, fontFamily: FONTS.lato, color: TXTSUB, marginTop: 2 },

  milestonesCard: {
    width: '100%',
    backgroundColor: '#FFFFFF',
    borderRadius: CARD_RADIUS,
    padding: 16,
    marginBottom: 20,
  },
  milestonesTitle: { fontSize: 14.5, fontFamily: FONTS.latoBold, fontWeight: '700', color: TXT, marginBottom: 10 },
  milestonesRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  milestoneItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: SURFACE_WARM,
  },
  milestoneItemDone: { backgroundColor: '#FCEBF0' },
  milestoneItemNew: { backgroundColor: '#FDF0D5' },
  milestoneText: { fontSize: 12.5, fontFamily: FONTS.lato, color: TXTSUB },
  milestoneTextDone: { color: ROSE, fontFamily: FONTS.latoBold, fontWeight: '700' },
  milestoneTextNew: { color: '#9A6300', fontFamily: FONTS.latoBold, fontWeight: '700' },
  newPill: { backgroundColor: GOLD, borderRadius: 8, paddingHorizontal: 5, paddingVertical: 1 },
  newPillText: { fontSize: 12, fontFamily: FONTS.latoBold, fontWeight: '700', color: '#FFFFFF' },

  doneCloseBtn: { marginTop: 10, paddingVertical: 12, paddingHorizontal: 24 },
  doneCloseText: { fontSize: 15, fontFamily: FONTS.latoBold, fontWeight: '700', color: TXTSUB },

  // Picker modal
  modalOverlay: {
    flex: 1,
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
  sourceTabText: { fontSize: 13.5, fontFamily: FONTS.latoBold, fontWeight: '700', color: TXTSUB },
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
  pickerRowActive: { backgroundColor: ROSE_WASH },
  pickerRowHead: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 },
  pickerRef: { flexShrink: 1, fontSize: 14.5, fontFamily: FONTS.latoBold, fontWeight: '700', color: TXT },
  themeChip: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 8,
    backgroundColor: '#FFFFFF',
  },
  themeChipText: { fontSize: 12, fontFamily: FONTS.lato, color: TXTSUB },
  pickerSnippet: { fontSize: 13.5, fontFamily: FONTS.lato, color: TXTSUB, lineHeight: 19 },
});
