import React, { useMemo } from 'react';
import { View, Text, TouchableOpacity, Pressable, StyleSheet } from 'react-native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import Feather from '@expo/vector-icons/Feather';
import { ROSE, TXT, TXTSUB, BTN_RADIUS, CARD_RADIUS, FONTS, P } from '../../constants/theme';
import { useT } from '../../i18n/useT';
import { useQuiz } from '../../state/QuizContext';
import { levelFor } from '../../state/quizProgress';
import { currentPosition, triedFlags } from '../../state/quizSession';
import { SET_SIZE } from '../../services/quizSets';
import QuizSegmentBar from '../quiz/QuizSegmentBar';
import QuizOptionButton, { type OptionState } from '../quiz/QuizOptionButton';
import QuizOptionsEntrance from '../quiz/QuizOptionsEntrance';

// Home-screen Quiz Challenge, below My Reading Plans.
//
// It used to be a one-line teaser (medal + "Level 1 · 5 questions" + chevron)
// that the user reported people simply never noticed. It is now the QUESTION
// ITSELF: title, the segment bar under it, the question, and the four options,
// all answerable in place — so the tap that starts a set is the tap that answers
// the first question, with no navigation in between.
//
// It is a PREVIEW, not a second quiz: the question and its options are live and
// tappable, but ANY tap records the answer and hands off to the full-screen quiz
// (owner 2026-08-09 — a set half-played inside a home card read as a bug). The
// screen owns everything after that first tap: the reveal, the verdict, the
// remaining questions, the summary, the retry round, the puzzle tile and the
// mystery draw.
//
// Type sizes, fonts and option styling are the quiz's own (QuizOptionButton is
// literally the same component the full screen uses), so the card reads as the
// quiz rather than as a home-screen imitation of it.
//
// Renders NOTHING until the bank has landed. The bank is fetched from the CDN, so
// a device that has never been online genuinely has no questions — and a card
// that opens into an empty quiz is worse than no card. That absence is the
// designed behaviour, not a failure state to paper over with a spinner.

export default function QuizChallengeCard({
  onPress, onOpenCollection,
}: {
  onPress: () => void;
  onOpenCollection: () => void;
}) {
  const t = useT();
  const {
    ready, bank, progress, session, questions, currentQuestion, segments,
    daily, lifecycle, pendingDraw, startAndPick,
  } = useQuiz();

  const pos = currentPosition(session);
  const answer = pos != null && session ? session.answers[pos] ?? null : null;
  const locked = session?.phase === 'locked';
  const inSummary = session?.phase === 'summary';
  // Mid-set: the live question. Before the set begins: its first question, so the
  // card is never sitting there with nothing to answer — which is the entire
  // point of moving the quiz onto the home screen.
  const question = currentQuestion ?? (session ? null : questions[0] ?? null);
  const questionPos = pos ?? 0;
  const roundLength = session ? session.queue.length : SET_SIZE;
  const step = session ? session.cursor + 1 : 1;

  // One state per option, same rules as the full screen: `tried` beats
  // everything, so an option ruled out in an earlier round stays greyed.
  const optionStates = useMemo<OptionState[]>(() => {
    if (!question) return [];
    // Shared with the full screen via triedFlags so the "never grey them all"
    // invariant cannot hold on one surface and not the other.
    const tried = triedFlags(session, questionPos, question.options.length);
    return question.options.map((_, i) => {
      if (locked && answer) {
        if (answer.picked === i) return answer.correct ? 'correct' : 'wrong';
        // The right answer is NOT surfaced after a miss (per user): tinting it
        // green handed her the answer before the retry round could ask again.
        // No 'tried' either — it would hint at a ruled-out option in the one
        // state where she has just answered and is owed nothing.
        //
        // (Until 2026-08-09 there was a second, harder reason: QuizOptionButton
        // disabled `tried` from the INSIDE, overriding this card's deliberate
        // disabled={false}, so a greyed option here was a dead tap that fired
        // neither the answer nor the hand-off. That decision now belongs to the
        // caller, so `tried` in the ANSWERING phase below is tappable and hands
        // off like every other option.)
        return 'idle';
      }
      if (tried[i]) return 'tried';
      return 'idle';
    });
  }, [question, locked, answer, session, questionPos]);

  if (!ready || !bank) return null;
  // RETIRED. Every question in the bank has been served, so the card would be
  // offering a game whose content she has finished. It goes away rather than
  // pretending -- and because `retired` is derived from the bank on the device
  // (state/quizLifecycle.ts), shipping more questions brings it back on its own.
  //
  // Not a dead end: Profile keeps My Progress, My Cards and the puzzle
  // collection, so everything she earned is still one tap from the same place
  // it always was.
  //
  // `&& !pendingDraw` is load-bearing. The set that retires the quiz ALSO earns
  // a draw whenever the reachable-set count divides by MYSTERY_EVERY — which it
  // does today, 66 / 3 — and this screen is the only route to the overlay that
  // spends it. Hiding unconditionally cost her that card forever, with nothing
  // anywhere even hinting one was owed. She still cannot START anything;
  // canStart stays false.
  if (lifecycle.retired && !pendingDraw) return null;

  const answered = segments.filter(s => s !== 'empty').length;
  // Today is spent with nothing in flight. Also covers `questions` coming back
  // short of a full set, which open() refuses to start.
  const cappedOut = !session && daily.reached;

  const header = (
    <>
      <View style={styles.header}>
        {/* The medal is its own target: it opens the collection, not the quiz.
            Nested inside a touchable, which RN handles — the inner one wins.
            hitSlop keeps it reachable without growing the icon. */}
        <TouchableOpacity
          onPress={onOpenCollection}
          // Asymmetric on purpose: generous everywhere except the right side,
          // where a symmetric slop would reach past `headerCopy`'s 14 pt margin
          // and steal taps aimed at the title — opening the collection when she
          // meant to open the quiz.
          hitSlop={{ top: 14, bottom: 14, left: 14, right: 10 }}
          accessibilityRole="button"
          accessibilityLabel={t('quiz.collection.title')}
        >
          <MaterialCommunityIcons name="medal-outline" size={24} color={ROSE} />
        </TouchableOpacity>
        <View style={styles.headerCopy}>
          <Text style={styles.title} numberOfLines={1}>{t('quiz.card.title')}</Text>
        </View>
        <Feather name="chevron-right" size={20} color={TXTSUB} />
      </View>

      {/* Under the title, as on the full screen (and as the reference layout the
          user asked for). */}
      <QuizSegmentBar segments={segments} height={6} style={styles.bar} />

      <Text style={styles.status} numberOfLines={1} maxFontSizeMultiplier={1.1}>
        {inSummary
          ? segments.every(s => s === 'correct') ? t('quiz.card.claim') : t('quiz.card.answered', { n: answered })
          : cappedOut
            ? t('quiz.daily.capCard', { total: daily.limit })
            : session
              ? t('quiz.header.progress', { n: step, total: roundLength })
              : t('quiz.card.level', { n: levelFor(progress.completedSets) })}
      </Text>
    </>
  );

  // No question to show — a set sitting in `summary` (results belong on the full
  // screen), today's allowance spent, or a bank too short to deal a set. Falls
  // back to the compact teaser, whole-card tappable, exactly as before.
  if (!question || inSummary || cappedOut) {
    return (
      <View style={styles.outer}>
        {/* Owner report: "See results" did nothing — no navigation at all.
            This branch is now STRUCTURALLY IDENTICAL to the answering branch
            below: a plain View card, with the touch target on the small header
            row, and the CTA as its own SIBLING target. That configuration is the
            one he demonstrated works (he reached 5 of 5 through it), which is the
            only evidence either of us has.
            A first attempt blamed nesting a TouchableOpacity's legacy Animated
            view inside TabSection's Reanimated one, pinning the hit region to a
            stale layout. That diagnosis was WRONG and the disproof is in
            useTabFocusEntrance: its focus effect returns settle(true), so the
            view is handed back to plain RN on BLUR — it is not Reanimated-owned
            while she is away in the quiz — and with no freezeOnBlur anywhere in
            the app the tall→compact layout commits under plain RN, so the
            re-attach on focus uses the NEW layout. On the prayer-end screen
            there is no TabSection at all. Recording it because the wrong theory
            is the expensive part: two independent, small hit regions is a real
            change; "one fewer animation owner" was not.
            Pressable rather than TouchableOpacity is kept — it is a plain View
            plus Pressability, and the inner target claims the responder during
            bubbling with no capture handler in the way. */}
        <View style={styles.card}>
          <Pressable
            onPress={onPress}
            style={({ pressed }) => (pressed ? styles.cardPressed : undefined)}
            accessibilityRole="button"
            accessibilityLabel={t('quiz.card.title')}
          >
            {header}
          </Pressable>
          {inSummary ? (
            <Pressable
              onPress={onPress}
              style={({ pressed }) => [styles.cta, styles.ctaSpaced, pressed && styles.cardPressed]}
              accessibilityRole="button"
              accessibilityLabel={t('quiz.action.seeResults')}
            >
              <Text style={styles.ctaText} numberOfLines={1} maxFontSizeMultiplier={1.3}>
                {t('quiz.action.seeResults')}
              </Text>
            </Pressable>
          ) : null}
        </View>
      </View>
    );
  }

  return (
    <View style={styles.outer}>
      {/* NOT one big touchable anymore: the options are the touch targets, and a
          card-wide press would compete with them for every tap. Only the header
          row opens the full screen. */}
      <View style={styles.card}>
        <TouchableOpacity
          activeOpacity={0.7}
          onPress={onPress}
          accessibilityRole="button"
          accessibilityLabel={t('quiz.card.title')}
        >
          {header}
        </TouchableOpacity>

        <Text style={styles.question} maxFontSizeMultiplier={1.4}>
          {question.question}
        </Text>

        <View style={styles.options}>
          {/* Same slide-in as the full screen. Keyed by round:position so every
              new question replays it; the pre-session preview (key 0:0) and the
              session's own first question share a key on purpose — the card
              must not re-animate under her finger when the first tap creates
              the session. */}
          <QuizOptionsEntrance key={`${session?.round ?? 0}:${questionPos}`}>
            {question.options.map((label, i) => (
              <QuizOptionButton
                key={i}
                label={label}
                state={optionStates[i] ?? 'idle'}
                compact
                disabled={false}
                // NEVER disabled, not even while `locked`.
                //
                // `locked` is the 2 s answer reveal, and it is left ONLY by
                // useAutoAdvance's timer — which lives on QuizQuestionView, i.e.
                // only on the full screen. Leaving the quiz inside that window
                // (X, or Android back) stranded the session in `locked`, and the
                // session is persisted on every answer, so the card came back
                // showing that question with all four options dead. Every tap a
                // no-op, on every relaunch, until she happened to hit the header
                // instead. That is the whole feature bricked by a 2 s window.
                //
                // Handing off is the correct behaviour anyway: the full screen
                // resumes the session and its auto-advance immediately unsticks
                // the reveal.
                onPress={() => { if (!locked) startAndPick(i); onPress(); }}
              />
            ))}
          </QuizOptionsEntrance>
        </View>

      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  // Owned here, not by the caller — see the note at the call site in
  // PrayerScreen. Mirrors that screen's `section` style (paddingHorizontal: P).
  outer: { paddingHorizontal: P, paddingTop: 20 },
  // Flat white card, no border, no shadow — the app's card system (matches
  // MyReadingPlansCard directly above it, so the two read as siblings).
  // Block height −30% (owner 2026-09-29: "太占上下屏幕空间"). With a two-line
  // question the card ran ≈470 pt (25 + header + 14/7 bar + 10/17 status +
  // 16/46/18 question + four 58-pt options 11 apart + 26); now ≈338 (14 +
  // header + 10/6 + 6/16 + 10/42/10 + four 40-pt options 8 apart + 14), −28 %,
  // every option still a full-width 40-pt target. Nothing was removed — the
  // header, the bar, the status line, the question and the four options are
  // all still here; only the vertical rhythm is tighter.
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: CARD_RADIUS,
    paddingHorizontal: 16,
    paddingTop: 14,                // 15 → 25 (+10, per user 2026-08) → 14 (block −30%, owner 2026-09-29)
    paddingBottom: 14,             // 16 → 26 → 14 (same pass)
  },
  header: { flexDirection: 'row', alignItems: 'center' },
  headerCopy: { flex: 1, minWidth: 0, marginLeft: 14 },
  // Sized to PrayerScreen's sectionTitle so the card sits in the same visual
  // register as its neighbours — deliberately NOT the +8% quiz scale, which
  // applies inside the quiz itself.
  title: {
    fontFamily: FONTS.loraBold, fontWeight: '600', fontSize: 20,   // section-title tier (scale normalized 2026-09-06)
    color: TXT, letterSpacing: 0.3,
  },
  bar: { marginTop: 10 },          // 14 → 10 (block −30%, owner 2026-09-29)
  // Centred under the bar, matching the full screen's counter row.
  status: {
    // meta tier 14 (scale normalized 2026-09-06 — was 17.16 from stacked +% passes)
    // → 13 with the −30% pass (2026-09-29): one step under the meta tier, the
    // caption tier's neighbour.
    fontFamily: FONTS.lato, fontSize: 13, color: TXTSUB,
    letterSpacing: 0.4, textAlign: 'center', marginTop: 6,   // 10 → 6
  },
  // The quiz's own question type: Merriweather at the +8 % scale.
  // Mirrors the full screen's question type (19/30 per user).
  question: {
    // 19 → 17.1 (−10 %, per user). lineHeight scales with it: 30 against 17.1
    // would be a 1.75 ratio, which reads as a gap between lines rather than a
    // paragraph — and the point of this pass was to make the card tighter.
    // Lato, not Merriweather (owner 2026-09-06): the serif face is reserved
    // for SCRIPTURE — a quiz question is UI copy.
    // 15.5/23 → 15/21 (block −30%, owner 2026-09-29), margins 16/18 → 10/10.
    fontFamily: FONTS.lato, fontSize: 15, lineHeight: 21,
    color: TXT, letterSpacing: 0.1, marginLeft: 3, marginTop: 10, marginBottom: 10,
  },
  // Cancels the trailing option's own marginBottom (8 in the compact rows) so
  // the card's own padding is the only gap under the last one.
  options: { marginBottom: -8 },
  // The app's primary CTA: rose, BTN_RADIUS, no shadow. In the footer the
  // verdict's own marginBottom is the gap; the compact variant has no verdict
  // and adds ctaSpaced instead.
  cta: {
    height: 54, borderRadius: BTN_RADIUS, backgroundColor: ROSE,
    alignItems: 'center', justifyContent: 'center',
  },
  ctaSpaced: { marginTop: 16 },
  // Pressable has no built-in activeOpacity; this is TouchableOpacity's 0.85.
  cardPressed: { opacity: 0.85 },
  ctaText: {
    // 16.5 → 17.5, the one secondary-CTA size (dev-guide §1). This site and
    // QuizReviewView were the two that survived the collapse to a single value.
    fontFamily: FONTS.latoBold, fontSize: 17.5, color: '#FFFFFF', letterSpacing: 0.4,
  },
});
