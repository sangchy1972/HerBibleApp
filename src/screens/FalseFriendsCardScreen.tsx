import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View, Text, TouchableOpacity, StyleSheet, ScrollView, AppState, AccessibilityInfo, ActivityIndicator, type LayoutChangeEvent,
} from 'react-native';
import Feather from '@expo/vector-icons/Feather';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ROSE, ROSE_WASH, GOLD, GREEN_DONE, GREEN_WASH, GOLD_WASH, VERDICT_GREEN, VERDICT_AMBER, INK_06, TXT, TXTSUB, BG, P, CARD_RADIUS, BTN_RADIUS, FONTS } from '../constants/theme';
import type { QuizOption } from '../constants/falseFriends';
import { highlightRuns, optionOrder, resumeStage, stripModernVersionSentences, NEXT_STAGE, type CardStage } from '../services/falseFriends';
import { getRemoteFlag } from '../services/remoteFlags';
import { useFalseFriends } from '../state/FalseFriendsContext';
import { useT } from '../i18n/useT';
import { recordError } from '../services/firebase';
import type { RootStackScreenProps } from '../navigation/types';
import LiteText from '../components/falseFriends/LiteText';
import ContentFadeIn from '../components/shared/ContentFadeIn';
import { showInterstitialAfterNavigation } from '../services/ads';

// One False Friends card (spec §3): a single screen that reveals forward only —
// S0 the marked verse → S1 the quiz → S2 the verdict (both options resolve in
// the same frame, answers are final) → S3 the explanation (no heading) →
// S4 "What it meant in 1611". Earlier blocks stay on screen; each reveal
// scrolls to the TOP of the new block. A completed card opens in review with
// everything shown and the quiz read-only; an answered-but-unfinished card
// fast-forwards to S2 with its stored answer — never re-askable.
const AMBER = GOLD;

export default function FalseFriendsCardScreen({ navigation, route }: RootStackScreenProps<'FalseFriendsCard'>) {
  const { id, entry = 'sequence' } = route.params;
  const insets = useSafeAreaInsets();
  const t = useT();
  const ff = useFalseFriends();
  const card = ff.cardById(id);

  // An unknown id (a stale link) opens the index, never an error dialog.
  useEffect(() => { if (!card) navigation.popTo('FalseFriends'); }, [card, navigation]);

  // Latched once the records are in: the stage machine lives here and
  // survives re-renders; the option order is derived, so it survives everything.
  const resume = useMemo(() => (ff.hydrated && card ? resumeStage(ff.progress[id], card.rev) : null), [ff.hydrated, card, id, ff.progress]);
  const [stage, setStage] = useState<CardStage | null>(() => resume?.stage ?? null);
  const [answered, setAnswered] = useState<QuizOption | null>(() => resume?.answered ?? null);
  const [review, setReview] = useState(() => resume?.review ?? false);
  useEffect(() => {
    if (!resume || stage != null) return;
    setStage(resume.stage); setAnswered(resume.answered); setReview(resume.review);
  }, [resume, stage]);
  const order = useMemo(() => optionOrder(ff.installId, id), [ff.installId, id]);
  const [showFull, setShowFull] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(false);
  useEffect(() => { AccessibilityInfo.isReduceMotionEnabled().then(v => setReduceMotion(!!v)).catch(() => {}); }, []);

  // ── the active clock: backgrounded time never counts (spec §3.3) ─────────
  const accumRef = useRef(0);
  const sinceRef = useRef<number | null>(Date.now());
  const nowActive = useCallback(() => accumRef.current + (sinceRef.current != null ? Date.now() - sinceRef.current : 0), []);
  useEffect(() => {
    const sub = AppState.addEventListener('change', s => {
      if (s === 'active') { if (sinceRef.current == null) sinceRef.current = Date.now(); }
      else if (sinceRef.current != null) { accumRef.current += Date.now() - sinceRef.current; sinceRef.current = null; }
    });
    return () => sub.remove();
  }, []);
  const quizAtRef = useRef<number | null>(null);

  // ── analytics: view once, abandon on leaving before S4 ────────────────────
  const stageRef = useRef<CardStage | null>(null);
  stageRef.current = stage;
  const reviewRef = useRef(false);
  reviewRef.current = review;
  const event = ff.event;
  const viewedRef = useRef(false);
  useEffect(() => {
    if (!card || !stage) return;
    if (!viewedRef.current) { viewedRef.current = true; event('card_view', id, { rank: card.rank, entry: review ? 'review' : entry }); }
    // the view fires once the stage is latched
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, stage]);
  // The abandon fires on UNMOUNT only (an effect with no deps): a cleanup tied
  // to the stage would report every reveal as an abandonment.
  const eventRef = useRef(event);
  eventRef.current = event;
  useEffect(() => () => {
    const at = stageRef.current;
    if (!reviewRef.current && at && at !== 'S4') eventRef.current('card_abandoned', id, { last_state: at });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── reveal: scroll to the top of the block that just appeared ─────────────
  const scrollRef = useRef<ScrollView>(null);
  const pendingRef = useRef<CardStage | null>(null);
  const onBlockLayout = useCallback((s: CardStage) => (e: LayoutChangeEvent) => {
    if (pendingRef.current !== s) return;
    pendingRef.current = null;
    const y = Math.max(0, e.nativeEvent.layout.y - 10);
    scrollRef.current?.scrollTo({ y, animated: !reduceMotion });
    if (s === 'S1') quizAtRef.current = nowActive();      // ms_to_answer starts once the quiz is on screen
  }, [reduceMotion, nowActive]);

  const complete = ff.complete;
  const advance = useCallback(() => {
    if (!card || !stage) return;
    const next = NEXT_STAGE[stage];
    if (!next || next === 'S2') return;                    // S1 → S2 is the tap on an option, nothing else
    pendingRef.current = next;
    setStage(next);
    if (next === 'S3') event('explanation_opened', id);
    if (next === 'S4') { event('deep_note_opened', id); complete(id, nowActive()); }
  }, [card, stage, event, id, complete, nowActive]);

  const answerFn = ff.answer;
  const onPick = useCallback((option: QuizOption) => {
    if (!card || stage !== 'S1' || answered) return;
    const ms = quizAtRef.current != null ? nowActive() - quizAtRef.current : 0;
    setAnswered(option);
    pendingRef.current = 'S2';
    setStage('S2');
    answerFn(id, option, ms);
    const verdict = option === card.correct ? t('ff.correct') : t('ff.notQuite');
    try { AccessibilityInfo.announceForAccessibility(verdict); } catch { /* optional */ }
  }, [card, stage, answered, nowActive, answerFn, id, t]);

  const openVerse = useCallback(() => {
    if (!card) return;
    event('verse_opened', id);
    navigation.navigate('Tabs', { screen: 'bible', params: { focus: { bookSlug: card.book, chapter: card.chapter, verseStart: card.verse, verseEnd: card.verse } } });
  }, [card, navigation, event, id]);

  // A related / cross-deck chip pushes a second card. `isFocused()` flips false
  // synchronously on the first dispatch (the navigator's state store updates
  // in place), so a double tap no longer stacks two identical screens (review
  // 2026-09-24).
  const pushCard = useCallback((rid: string, chipEntry: 'related' | 'cross_link') => {
    if (!navigation.isFocused()) return;
    navigation.push('FalseFriendsCard', { id: rid, entry: chipEntry });
  }, [navigation]);

  // Everything sequential is per DECK (addendum §A3): the header count, "last",
  // the next card, the completion screen.
  const deckCards = useMemo(() => (card ? ff.decks.find(d => d.id === card.deck)?.cards ?? ff.cards : ff.cards), [card, ff.decks, ff.cards]);
  const deckLabel = t(card?.deck === 'kjv-false-friends-2' ? 'ff.deck2' : 'ff.deck1');
  const isLast = !!card && card.rank >= deckCards.length;
  const deckDone = card ? ff.statsByDeck[card.deck].done : false;
  const goNext = useCallback(() => {
    if (!card) return;
    const learned = !review;   // a word she just finished — not a review flip
    // The last card ends in the completion screen only when every card of ITS
    // deck is done; a reader who jumped straight to it goes back to the index.
    if (isLast) { if (deckDone) navigation.replace('FalseFriendsDone', { deck: card.deck }); else navigation.popTo('FalseFriends'); }
    else {
      const next = deckCards[card.rank];                    // rank is 1-based: the next card by rank, same deck
      if (next) navigation.replace('FalseFriendsCard', { id: next.id, entry: 'sequence' });
      else navigation.replace('FalseFriends');
    }
    // One learned word = one natural break (owner 2026-09-24). Presented after
    // the navigation (the iOS presenter rule, dev-guide §5) and still held to
    // the global 60 s floor inside maybeShowInterstitial — a fast reader
    // simply sees fewer than one per word.
    if (learned) showInterstitialAfterNavigation('false_friend');
  }, [card, isLast, deckDone, deckCards, navigation, review]);

  const verseRuns = useMemo(() => {
    if (!card) return [];
    const runs = highlightRuns(card.display, card.ranges);
    if (!runs.some(r => r.hl)) recordError(new Error(`false friends: bad highlight ranges on ${card.id}`), 'ff_highlight');
    return runs;
  }, [card]);

  const explanation = getRemoteFlag('falseFriendsModernQuotes', true) ? card?.explanation ?? '' : stripModernVersionSentences(card?.explanation ?? '');

  if (!card) return <View style={styles.root} />;
  if (!stage) return <View style={styles.root}><ActivityIndicator size="large" color={ROSE} style={{ marginTop: 80 }} /></View>;

  const show = (s: CardStage) => review || stage >= s;   // stage ids sort lexically S0 < S1 < … < S4
  const optionLabel = (o: QuizOption) => (o === 'option_modern' ? card.modern : card.sense1611);
  const verdictFor = (o: QuizOption): { text: string; ok: boolean } | null => {
    if (!answered) return null;
    if (o === card.correct) return { text: t('ff.correct'), ok: true };
    if (o === answered) return { text: t('ff.notQuite'), ok: false };
    return null;
  };
  const actionLabel = stage === 'S0' ? t('ff.next') : stage === 'S2' ? t('ff.explanation') : stage === 'S3' ? t('ff.meant1611') : null;

  return (
    <View style={styles.root}>
      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.headerBtn} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('common.back')}>
          <Feather name="chevron-left" size={26} color={TXT} />
        </TouchableOpacity>
        <Text style={styles.headerTitle} maxFontSizeMultiplier={1.3}>{t('ff.deckHeader', { deck: deckLabel, n: card.rank, total: deckCards.length })}</Text>
        <TouchableOpacity onPress={() => navigation.popTo('FalseFriends')} style={styles.headerBtn} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('ff.title')}>
          <Feather name="list" size={22} color={TXT} />
        </TouchableOpacity>
      </View>

      <ScrollView ref={scrollRef} contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 32 }]} showsVerticalScrollIndicator={false}>
        {/* Each block drifts in as it appears (ContentFadeIn: 320 ms, 10 px —
            shared values, never `entering=`); a review opens with everything
            up, so the blocks cascade at 70 ms steps. */}
        {/* S0 — the marked verse */}
        <ContentFadeIn onLayout={onBlockLayout('S0')}>
          <Text style={styles.word} maxFontSizeMultiplier={1.3}>{card.word}</Text>
          <Text style={styles.meta} maxFontSizeMultiplier={1.3}>
            {t(card.occurrences === '1' ? 'ff.occurrence' : 'ff.occurrences', { n: card.occurrences })}{card.estimate ? ` · ${t('ff.inThisSense')}` : ''}
          </Text>
          <Text style={styles.heading} maxFontSizeMultiplier={1.3}>{t('ff.readInContext')}</Text>
          <View style={styles.verseBlock}>
            <Text style={styles.verse} maxFontSizeMultiplier={1.3}>
              {verseRuns.map((r, i) => (r.hl ? <Text key={i} style={styles.mark}>{r.text}</Text> : r.text))}
            </Text>
            {showFull && !card.fullShown && <Text style={styles.fullVerse} maxFontSizeMultiplier={1.3}>{card.full}</Text>}
            <View style={styles.verseFoot}>
              <TouchableOpacity onPress={openVerse} hitSlop={12} style={styles.refRow} accessibilityRole="button">
                <Text style={styles.ref} maxFontSizeMultiplier={1.3}>{card.ref.toUpperCase()} · KJV</Text>
                <Feather name="chevron-right" size={16} color={ROSE} />
              </TouchableOpacity>
              {!card.fullShown && (
                <TouchableOpacity onPress={() => setShowFull(v => !v)} hitSlop={12} accessibilityRole="button">
                  <Text style={styles.link} maxFontSizeMultiplier={1.3}>{t(showFull ? 'ff.hideWholeVerse' : 'ff.showWholeVerse')}</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        </ContentFadeIn>

        {/* S1 — the quiz; S2 — both verdicts, same frame */}
        {show('S1') && (
          <ContentFadeIn onLayout={onBlockLayout('S1')} style={styles.block} delay={review ? 70 : 0}>
            <Text style={styles.heading} maxFontSizeMultiplier={1.3}>{t('ff.quickQuiz')}</Text>
            <Text style={styles.question} maxFontSizeMultiplier={1.3}>{card.question}</Text>
            <View accessibilityRole="radiogroup">
              {order.map(o => {
                const v = verdictFor(o);
                const chosen = answered === o;
                return (
                  <TouchableOpacity
                    key={o}
                    onPress={() => onPick(o)}
                    disabled={!!answered || review}
                    activeOpacity={0.8}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: chosen, disabled: !!answered || review }}
                    style={[styles.option, v?.ok && styles.optionRight, v && !v.ok && styles.optionWrong, answered && !v && styles.optionMuted]}
                  >
                    <Text style={styles.optionText} maxFontSizeMultiplier={1.3}>{optionLabel(o)}</Text>
                    {v && (
                      <Text style={[styles.verdict, v.ok ? styles.verdictRight : styles.verdictWrong]} accessibilityLiveRegion="polite" maxFontSizeMultiplier={1.3}>
                        {v.ok ? '✓ ' : '✗ '}{v.text}
                      </Text>
                    )}
                  </TouchableOpacity>
                );
              })}
            </View>
          </ContentFadeIn>
        )}

        {/* S3 — the explanation, no heading */}
        {show('S3') && (
          <ContentFadeIn onLayout={onBlockLayout('S3')} style={styles.block} delay={review ? 140 : 0}>
            <LiteText text={explanation} style={styles.body} />
          </ContentFadeIn>
        )}

        {/* S4 — what it meant in 1611 */}
        {show('S4') && (
          <ContentFadeIn onLayout={onBlockLayout('S4')} style={styles.block} delay={review ? 210 : 0}>
            <Text style={styles.heading} maxFontSizeMultiplier={1.3}>{t('ff.meant1611')}</Text>
            {card.bullets.map((b, i) => (
              <View key={i} style={styles.bulletRow}>
                <Text style={styles.bulletDot} maxFontSizeMultiplier={1.3}>•</Text>
                <LiteText text={b} style={styles.bullet} />
              </View>
            ))}
            {(card.related.length > 0 || card.relatedOtherDeck.length > 0) && (
              <View style={styles.relatedRow}>
                <Text style={styles.relatedLabel} maxFontSizeMultiplier={1.3}>{t('ff.related')}</Text>
                {card.related.map(rid => {
                  const rc = ff.cardById(rid);
                  return rc ? (
                    <TouchableOpacity key={rid} onPress={() => pushCard(rid, 'related')} style={styles.chip} hitSlop={6} activeOpacity={0.8} accessibilityRole="button">
                      <Text style={styles.chipText} maxFontSizeMultiplier={1.3}>{rc.word}</Text>
                    </TouchableOpacity>
                  ) : null;
                })}
                {/* Cross-deck links (addendum §A4): the deck plus the word, never
                    the rank; only in S4 / review — this block is. A retired
                    target simply does not render. */}
                {card.relatedOtherDeck.map(rid => {
                  const rc = ff.cardById(rid);
                  return rc ? (
                    <TouchableOpacity key={rid} onPress={() => pushCard(rid, 'cross_link')} style={[styles.chip, styles.chipOther]} hitSlop={6} activeOpacity={0.8} accessibilityRole="button">
                      <Text style={styles.chipText} maxFontSizeMultiplier={1.3}>{t('ff.crossChip', { deck: t(rc.deck === 'kjv-false-friends-2' ? 'ff.deck2' : 'ff.deck1'), word: rc.word })}</Text>
                    </TouchableOpacity>
                  ) : null;
                })}
              </View>
            )}
          </ContentFadeIn>
        )}

        {/* the one action, inline below the content (never pinned); keyed on
            the stage so each new label drifts in a beat after its block */}
        {!review && actionLabel && (
          <ContentFadeIn key={stage} delay={120}>
            <TouchableOpacity onPress={advance} style={styles.cta} activeOpacity={0.85} accessibilityRole="button">
              <Text style={styles.ctaText} maxFontSizeMultiplier={1.2}>{actionLabel}</Text>
            </TouchableOpacity>
          </ContentFadeIn>
        )}
        {(review || stage === 'S4') && (
          <ContentFadeIn delay={review ? 280 : 120}>
            <TouchableOpacity onPress={goNext} style={styles.cta} activeOpacity={0.85} accessibilityRole="button">
              <Text style={styles.ctaText} maxFontSizeMultiplier={1.2}>{isLast ? t('ff.finishDeck') : t('ff.nextWord')}</Text>
              {!isLast && <Feather name="arrow-right" size={18} color="#FFFFFF" />}
            </TouchableOpacity>
          </ContentFadeIn>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: BG },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: P - 6, paddingBottom: 6 },
  headerBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { flex: 1, textAlign: 'center', fontSize: 16, fontFamily: FONTS.latoBold, fontWeight: '700', color: TXTSUB, letterSpacing: 0.6 },
  scroll: { paddingHorizontal: P, paddingTop: 8 },
  word: { fontSize: 32.5, lineHeight: 41, fontFamily: FONTS.loraBold, fontWeight: '600', color: TXT },
  meta: { fontSize: 15, fontFamily: FONTS.lato, color: TXTSUB, letterSpacing: 0.2, marginTop: 4 },
  heading: { fontSize: 13.5, fontFamily: FONTS.latoBold, fontWeight: '700', letterSpacing: 0.9, textTransform: 'uppercase', color: TXTSUB, marginTop: 22, marginBottom: 10 },
  verseBlock: { backgroundColor: INK_06, borderRadius: CARD_RADIUS, padding: 18 },
  // Merriweather is for scripture only (dev-guide §1). The mark is a wash, not a glyph colour.
  verse: { fontSize: 18, lineHeight: 29, fontFamily: FONTS.merriweather, color: TXT },
  mark: { backgroundColor: ROSE_WASH },
  fullVerse: { fontSize: 15.5, lineHeight: 25, fontFamily: FONTS.merriweather, color: TXTSUB, marginTop: 12 },
  verseFoot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginTop: 12 },
  refRow: { flexDirection: 'row', alignItems: 'center', gap: 2, flexShrink: 1 },
  ref: { fontSize: 13.5, fontFamily: FONTS.latoBold, fontWeight: '700', letterSpacing: 0.8, color: ROSE, flexShrink: 1 },
  link: { fontSize: 14.5, fontFamily: FONTS.latoBold, fontWeight: '700', color: TXTSUB, letterSpacing: 0.2 },
  block: { marginTop: 4 },
  question: { fontSize: 19, lineHeight: 28, fontFamily: FONTS.latoBold, fontWeight: '700', color: TXT, marginBottom: 12 },
  option: { minHeight: 56, borderRadius: CARD_RADIUS, backgroundColor: '#FFFFFF', paddingHorizontal: 16, paddingVertical: 14, marginBottom: 10, borderWidth: 1.5, borderColor: 'transparent' },
  optionRight: { borderColor: GREEN_DONE, backgroundColor: GREEN_WASH },
  optionWrong: { borderColor: AMBER, backgroundColor: GOLD_WASH },
  optionMuted: { opacity: 0.6 },
  optionText: { fontSize: 17.5, lineHeight: 25, fontFamily: FONTS.lato, color: TXT },
  verdict: { fontSize: 14.5, fontFamily: FONTS.latoBold, fontWeight: '700', letterSpacing: 0.3, marginTop: 6 },
  verdictRight: { color: VERDICT_GREEN },
  verdictWrong: { color: VERDICT_AMBER },
  body: { fontSize: 18, lineHeight: 28, fontFamily: FONTS.lato, color: TXT, marginTop: 18 },
  bulletRow: { flexDirection: 'row', gap: 10, marginBottom: 10 },
  bulletDot: { fontSize: 17.5, lineHeight: 27, color: ROSE, fontFamily: FONTS.latoBold },
  bullet: { flex: 1, fontSize: 16.5, lineHeight: 27, fontFamily: FONTS.lato, color: TXT },
  relatedRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginTop: 8 },
  relatedLabel: { fontSize: 13.5, fontFamily: FONTS.lato, color: TXTSUB, letterSpacing: 0.3 },
  chip: { backgroundColor: '#FFFFFF', borderRadius: 999, paddingHorizontal: 14, minHeight: 38, justifyContent: 'center' },
  chipOther: { backgroundColor: ROSE_WASH },
  chipText: { fontSize: 14.5, fontFamily: FONTS.latoBold, fontWeight: '700', color: TXT },
  cta: { height: 52, borderRadius: BTN_RADIUS, backgroundColor: ROSE, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 24 },
  ctaText: { color: '#FFFFFF', fontSize: 19, fontFamily: FONTS.latoBold, fontWeight: '700', letterSpacing: 0.2 },
});
