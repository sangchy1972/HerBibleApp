import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNudgeCoordinator } from '../state/NudgeCoordinatorContext';
import { NUDGE_PRIORITY } from '../state/nudgePriority';
import {
  View, Text, ScrollView, TouchableOpacity, StyleSheet, Dimensions,
  ImageBackground, Keyboard, Platform, useWindowDimensions, BackHandler, AccessibilityInfo,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, {
  Easing, FadeIn, useSharedValue, useAnimatedStyle, withTiming, withDelay, withRepeat, runOnJS, cancelAnimation,
  useReducedMotion, type SharedValue,
} from 'react-native-reanimated';
import { safeEntering } from '../utils/safeEntering';
import PrayerComposeSheet from './prayer/PrayerComposeSheet';
import SavedToast, { useToast } from './shared/SavedToast';
import MoodInputCard from './mood/MoodInputCard';
import MonthCalendar from './mood/MonthCalendar';
import { type Mood } from './MoodEmoji';
import { useMoodCheckIn } from '../state/MoodCheckInContext';
import { useSheetSurface } from '../state/promptSurface';
import { useUILanguage } from '../state/UILanguageContext';
import { usePrayerBackgrounds } from '../state/PrayerBackgroundsContext';
import { usePrayer } from '../state/PrayerContext';
import { prayerKindAt } from '../state/prayerClock';
import { useNavigation, type NavigationProp } from '@react-navigation/native';
import Feather from '@expo/vector-icons/Feather';
import type { RootStackParamList } from '../navigation/types';
import { useTranslation } from '../state/TranslationsContext';
import { drawMoodVerse, fallbackMoodCard, moodPool, moodVerseSubtitle, prewarmMoodVerse, type MoodVerseCard } from '../services/moodVerses';
import { scaleFont } from '../utils/iosTypeScale';
import { useScreenActive } from '../hooks/useScreenActive';
import type { MoodVerseCard as PrayerVerseCard } from '../services/moodVerses';
import { topicEntry } from '../constants/topics';

// Prayer journal entry under the verse (handoff-prayer-journal §4.5 ②): a
// heavy mood turns the verse into a prayer request; a light one writes a
// thanksgiving, born answered — a stone of remembrance for a harder day.
const THANKS_MOODS = new Set<Mood>(['faithful', 'calm', 'happy', 'blessed']);
import { logEvent } from '../services/firebase';
import { maybeShowInterstitial } from '../services/ads';
import { monthStats } from '../state/moodStats';
import { localeFor } from '../i18n/locale';
import { useT } from '../i18n/useT';
import { ROSE, BTN_RADIUS, CARD_RADIUS, TXT, TXTSUB, BLACK, FONTS, PHOTO_CARD_BG } from '../constants/theme';

const SCREEN_H = Dimensions.get('window').height;
// 50 → 0 (owner 2026-09-06): the check-in is a FULL-SCREEN page now — the
// 3×3 avatar grid wants the whole canvas. The rise/backdrop machinery stays.
const TOP_GAP = 0;
// Slow, curved rise (per user): 0.6 s on a long-tail deceleration — quick to
// commit, then a soft landing, so the sheet reads as gliding into place.
const ENTER_MS = 600;
const RISE_EASE = Easing.bezier(0.22, 1, 0.36, 1);

type Step = 'input' | 'verse' | 'done';

// Global daily mood bottom-sheet. Mounted once at the app root; renders only
// when the context's promptVisible flag is set (self-triggered once/day) AND
// the nudge coordinator has granted it the single on-screen slot.
export default function MoodCheckInSheet() {
  const { promptVisible, promptMode, markShownNow } = useMoodCheckIn();
  const coord = useNudgeCoordinator();
  // Only the DAILY (auto) open is arbitrated. A manual open — she tapped the
  // home card — must never be refused by the wave cap or replayed later when
  // a slot frees up, so it skips the coordinator and holds the sheet-surface
  // gate instead (Sheet → useSheetSurface), which refuses new grants while
  // it is up.
  const auto = promptMode === 'auto';
  useEffect(() => {
    if (auto) {
      // Daily ritual → ignoresBudget (shows alongside a reward/nudge, but still
      // strictly one overlay at a time).
      coord.requestSlot({ id: 'moodCheckIn', priority: NUDGE_PRIORITY.moodCheckIn, canShow: () => true, ignoresBudget: true });
    } else {
      coord.releaseSlot('moodCheckIn');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auto]);
  // ALL HOOKS ABOVE THE EARLY RETURN. (Both of the effects below were briefly
  // written under it — a conditional hook, which React rejects outright the
  // moment the condition flips.)
  //
  // Unmount MUST release. ReminderInterstitialContext re-derives its day/night
  // slot on every foreground, so a notifications-off user returning after 18:00
  // has the whole tab tree swapped out for FollowHimScreen mid-session — every
  // home-hosted trigger unmounts, and a slot still held would block every later
  // prompt. `releaseSlot` (not `coord`) is pinned: the context value is memoized
  // on activeId, so a [coord]-keyed cleanup would fire on the very grant it was
  // meant to protect.
  const releaseOnUnmount = coord.releaseSlot;
  useEffect(() => () => releaseOnUnmount('moodCheckIn'), [releaseOnUnmount]);
  // Burn today's flag only once the coordinator has GRANTED the slot, i.e. the
  // sheet is really on screen. The context used to persist it when it merely
  // wanted to show, so a grant that never came (a gate up, the wave cap, a
  // force-quit) spent today's check-in silently. A manual open burns nothing:
  // she asked for it, the 8 h re-ask rule is untouched.
  const granted = auto && promptVisible && coord.isActive('moodCheckIn');
  const markedRef = useRef(false);
  useEffect(() => {
    if (granted && !markedRef.current) {
      markedRef.current = true;
      markShownNow();
    } else if (!granted) {
      markedRef.current = false;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [granted]);
  if (promptMode === 'manual') return <Sheet manual />;
  if (!granted) return null;
  return <Sheet />;
}

function Sheet({ manual = false }: { manual?: boolean }) {
  // A manual open is not a coordinator grant — hold the surface gate itself.
  useSheetSurface(manual);
  const insets = useSafeAreaInsets();
  const t = useT();
  const { lang } = useUILanguage();
  const { closePrompt, recordPick, attachTodayVerse, picks } = useMoodCheckIn();
  const { current: edition } = useTranslation();
  // The prayer-journal sheet over the verse (handoff-prayer-journal §4.5 ②).
  const [compose, setCompose] = useState<{ card: PrayerVerseCard; type: 'request' | 'thanks' } | null>(null);
  const { toast: journalToast, show: showJournalToast } = useToast(2200);

  const [step, setStep] = useState<Step>('input');
  const [saved, setSaved] = useState<Mood | null>(null);
  const { height: winH } = useWindowDimensions();

  // Keyboard avoidance: an absolute-fill bottom sheet can't rely on
  // KeyboardAvoidingView on Android, so track the keyboard height directly and
  // pad the scroll content by it, then scroll the focused note into view.
  const scrollRef = useRef<ScrollView>(null);
  // Content vs viewport heights, so the verse step can scroll a long card's
  // Continue into view when it appears below the fold (SE-class phones).
  const contentH = useRef(0);
  const viewH = useRef(0);
  const [kb, setKb] = useState(0);
  useEffect(() => {
    const showEvt = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvt = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const s = Keyboard.addListener(showEvt, (e) => {
      setKb(e.endCoordinates?.height ?? 0);
      requestAnimationFrame(() => scrollRef.current?.scrollToEnd({ animated: true }));
    });
    const h = Keyboard.addListener(hideEvt, () => setKb(0));
    return () => { s.remove(); h.remove(); };
  }, []);

  // Entrance via shared values (matches the app's sheet idiom). 420 → 600 ms
  // per user, on a long-tail deceleration curve so it reads as ONE slow,
  // deliberate rise rather than a snap. The backdrop fades across most of that
  // span instead of beating the sheet to the screen.
  const backdropO = useSharedValue(0);
  const sheetTY = useSharedValue(SCREEN_H);
  useEffect(() => {
    backdropO.value = withTiming(1, { duration: 440, easing: Easing.out(Easing.quad) });
    sheetTY.value = withTiming(0, { duration: ENTER_MS, easing: RISE_EASE });
    // Watchdog: if the rise is cancelled/dropped (saturated UI thread, dev fast
    // refresh), snap the sheet into place. Without this the sheet could sit
    // off-screen while its backdrop dims the app — visible lock-up.
    // MUST bail once we're leaving: dismissing inside this window used to let
    // the watchdog cancel the exit and slam the sheet back to fully visible,
    // where it sat inert until the exit watchdog unmounted it.
    enterWatchdog.current = setTimeout(() => {
      if (closingRef.current) return;
      cancelAnimation(sheetTY); cancelAnimation(backdropO);
      sheetTY.value = 0; backdropO.value = 1;
    }, ENTER_MS + 400);
    return () => { if (enterWatchdog.current) clearTimeout(enterWatchdog.current); };
  }, [backdropO, sheetTY]);
  const backdropStyle = useAnimatedStyle(() => ({ opacity: backdropO.value }));
  const sheetAnim = useAnimatedStyle(() => ({ transform: [{ translateY: sheetTY.value }] }));

  // Guarded so a double-tap can't restart the exit timing, and the overlay stops
  // intercepting touches the moment it starts leaving (it used to keep eating
  // them for the whole 260 ms slide-out).
  const [closing, setClosing] = useState(false);
  const closingRef = useRef(false);
  const exitTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const enterWatchdog = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (exitTimer.current) clearTimeout(exitTimer.current); }, []);
  const dismiss = () => {
    if (closingRef.current) return;
    closingRef.current = true;
    setClosing(true);
    if (enterWatchdog.current) { clearTimeout(enterWatchdog.current); enterWatchdog.current = null; }
    backdropO.value = withTiming(0, { duration: 200 });
    sheetTY.value = withTiming(SCREEN_H, { duration: 260, easing: Easing.in(Easing.cubic) }, (fin) => {
      if (fin) runOnJS(closePrompt)();
    });
    // Watchdog: a dropped runOnJS would leave this mounted forever (promptVisible
    // stuck true). closePrompt is idempotent, so firing twice is harmless.
    if (exitTimer.current) clearTimeout(exitTimer.current);
    exitTimer.current = setTimeout(closePrompt, 700);
  };

  const onSave = (mood: Mood, note: string) => {
    Keyboard.dismiss();
    recordPick(mood, note);
    setSaved(mood);
    setStep('verse');
  };

  // Continue on the verse card = "I have read today's verse" → the interstitial
  // the owner asked for (2026-09-24). 400 ms after the tap so a double-tap can
  // never land on the creative (the quiz_retry rule); remove-ads, the global
  // 60 s floor and "nothing loaded yet" all no-op inside maybeShowInterstitial.
  // The done step keeps rendering underneath, so she lands on her calendar when
  // the ad closes. Deliberately NOT on "Go deeper": that is a step INTO content.
  // Held in a ref so unmount cancels it — the quiz learned that a 400 ms
  // timer outliving its screen puts a full-screen ad over the home screen
  // with no user action before it.
  const verseAdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (verseAdTimer.current) clearTimeout(verseAdTimer.current); }, []);
  const onVerseContinue = () => {
    if (closingRef.current) return;
    setStep('done');
    if (verseAdTimer.current) clearTimeout(verseAdTimer.current);
    verseAdTimer.current = setTimeout(() => {
      verseAdTimer.current = null;
      if (closingRef.current) return;   // Continue, then back within 400 ms: no ad over a leaving sheet
      try { maybeShowInterstitial('mood_verse'); } catch { /* never throw from a timer */ }
    }, 400);
  };

  // "Go deeper" under the verse card → that verse's topic guide. Mounted
  // inside NavigationContainer (App.tsx), so navigate() works from here; the
  // sheet slides away over the opening screen.
  const navigation = useNavigation<NavigationProp<RootStackParamList>>();
  const openTopic = (topic: string) => {
    try { navigation.navigate('TopicGuide', { id: topic }); } catch {}
    dismiss();
  };

  // "Pray now" under the verse (owner 2026-10-02): the mood ritual reaches a
  // third of the week's users and the prayer flow a quarter, so the verse
  // hands over to the prayer the clock says is due — only while that prayer
  // is still undone today. The sheet slides out first (260 ms), then the
  // modal route presents over the home; never during the exit. No mood_verse
  // ad on this path: the prayer's own prayer_end ad follows.
  const { mDone, eDone } = usePrayer();
  const praySlot = prayerKindAt();
  const prayPending = praySlot === 'morning' ? !mDone : !eDone;
  const onPray = () => {
    if (closingRef.current) return;
    dismiss();
    setTimeout(() => { try { navigation.navigate('PrayerFlow', { kind: praySlot }); } catch {} }, 320);
  };

  const now = new Date();
  const dateLabel = now.toLocaleDateString(localeFor(lang), { weekday: 'long', month: 'long', day: 'numeric' });
  // Long-card Continue below the fold: the sheet centres short content, so a
  // tall card leaves the button off-screen with no cue — bring it up.
  const onRevealed = () => {
    if (contentH.current > viewH.current + 8) scrollRef.current?.scrollToEnd({ animated: true });
  };

  // Android hardware BACK. Without this the press goes to the navigator, which
  // pops the screen (or exits to the launcher from the home tab) while this
  // scrim stays up over whatever is now underneath.
  const dismissRef = useRef(dismiss);
  dismissRef.current = dismiss;
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { dismissRef.current(); return true; });
    return () => sub.remove();
  }, []);

  return (
    // The ROOT is box-none, always: it spans the whole screen (including the
    // top), so if it ever captured touches while the sheet was invisible —
    // entrance animation dropped, exit callback lost — the user would see the
    // home screen and be unable to tap ANYTHING. Only the backdrop (a
    // deliberate dismiss target) and the sheet itself capture, and both go
    // inert while leaving.
    <View style={styles.overlay} pointerEvents="box-none">
      <Animated.View
        style={[StyleSheet.absoluteFillObject, styles.backdrop, backdropStyle]}
        pointerEvents="none"
      />
      <TouchableOpacity
        style={StyleSheet.absoluteFillObject}
        activeOpacity={1}
        disabled={closing}
        onPress={dismiss}
      />

      {/* The BODY goes inert while leaving too — the header comment promised
          this but only the backdrop had it, so a tap on Save during the 260 ms
          exit still ran recordPick + setStep on an unmounting sheet. */}
      <Animated.View
        style={[styles.sheet, { height: winH - TOP_GAP, paddingTop: insets.top + 6 }, sheetAnim]}
        pointerEvents={closing ? 'none' : 'auto'}
      >
        <ScrollView
          ref={scrollRef}
          showsVerticalScrollIndicator={step === 'verse'}
          onLayout={e => { viewH.current = e.nativeEvent.layout.height; }}
          onContentSizeChange={(_w, h) => { contentH.current = h; }}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{
            paddingHorizontal: 22,
            paddingBottom: kb > 0 ? kb + 16 : insets.bottom + 24,
            // Fill the tall sheet + center the content so a short step (input /
            // verse) has no bottom-only gap. When the keyboard is up the content
            // outgrows the viewport → this is ignored and it scrolls to the end.
            flexGrow: 1,
            justifyContent: 'center',
          }}
        >
          {step === 'input' && (
            <Animated.View key="input" entering={safeEntering(FadeIn.duration(220))}>
              <MoodInputCard
                dateLabel={dateLabel}
                title={t('moodCheckIn.input.title')}
                saveLabel={t('moodCheckIn.input.save')}
                onSave={onSave}
                onPick={(m) => prewarmMoodVerse(m, edition)}
                onClose={dismiss}
              />
            </Animated.View>
          )}

          {step === 'verse' && saved && (
            <Animated.View key="verse" entering={safeEntering(FadeIn.duration(320))}>
              <VerseStep
                mood={saved}
                dateLabel={dateLabel}
                onContinue={onVerseContinue}
                onPray={prayPending ? onPray : undefined}
                onOpenTopic={openTopic}
                onCard={(c) => attachTodayVerse({ id: c.entry.id, edition: edition.id, ref: c.ref })}
                onRevealed={onRevealed}
                onCompose={(card, type) => setCompose({ card, type })}
              />
            </Animated.View>
          )}

          {step === 'done' && (
            <Animated.View key="done" entering={safeEntering(FadeIn.duration(320))}>
              <DoneStep picks={picks} onDone={dismiss} />
            </Animated.View>
          )}
        </ScrollView>
      </Animated.View>
      {compose && saved && (
        <PrayerComposeSheet
          mode={compose.type}
          source="mood"
          mood={saved}
          verse={{ ref: compose.card.ref, text: compose.card.text }}
          onClose={() => setCompose(null)}
          onSaved={() => showJournalToast(t(compose.type === 'thanks' ? 'prayerThanks.toast' : 'prayerCompose.toast'))}
        />
      )}
      <SavedToast text={journalToast} bottom={insets.bottom + 40} />
    </View>
  );
}

// ── Verse step (waits for the user to tap Continue) ────────────────────────

// ── Verse-step choreography (3.3 s total, per user) ─────────────────────────
// The content beats overlap so it reads as one continuous reveal, and they all
// land by 2500. Then a deliberate HALF-SECOND of stillness — she finishes
// reading the verse before anything asks for a tap — and only then the button:
//   0    ─620─▶ heading fades up
//   450  ─700─▶ card fades + lifts + settles from 0.96
//   1100 ─200─▶ date
//   1250 ─250─▶ reference
//   1450 ─1050▶ verse, word by word (the "typing" beat)      → content done 2500
//   ...............  500 ms pause, nothing moves  ...............
//   3000 ─300─▶ Continue button                                   → ends at 3300
const VS_HEADING = { at: 0, ms: 620 };
const VS_CARD = { at: 450, ms: 700 };
const VS_DATE = { at: 1100, ms: 200 };
const VS_REF = { at: 1250, ms: 250 };
const VS_VERSE = { at: 1450, ms: 1050 };
const VS_CONTENT_END = VS_VERSE.at + VS_VERSE.ms;   // 2500
const VS_GAP = 500;
const VS_BTN = { at: VS_CONTENT_END + VS_GAP, ms: 300 };   // 3000
const VS_TOTAL = VS_BTN.at + VS_BTN.ms;   // 3300
// Three lines of verseText (lineHeight 27, scaled on iOS like the stylesheet).
const VERSE_SLOT_MIN_H = scaleFont(27) * 3;

// Tokens reveal in sequence off a single 0→1 value. Each token owns a slice
// of the timeline and fades+rises within it, so a long verse still finishes on
// time regardless of length. Latin scripts go by WORD, the trailing space
// riding inside the word's own Text (half the views, and a space can never
// start a line); Chinese goes by CHARACTER plus its trailing punctuation —
// 和合本 has no spaces, so a whitespace split gave one token and no typing
// beat at all. Never by clause: row-wrap only breaks between children, and a
// 12-character clause dropping to the next line leaves a hole.
export function typedTokens(text: string, editionId: string): string[] {
  if (editionId.startsWith('zh')) return text.match(/\S[，。；：！？、」』”’…—]*/gu) ?? [text];
  return text.match(/\S+\s*/g) ?? [text];
}

function TypedText({ text, editionId, progress, done = false, style, label }: {
  text: string; editionId: string; progress: SharedValue<number>; done?: boolean; style?: any; label: string;
}) {
  const tokens = useMemo(() => typedTokens(text, editionId), [text, editionId]);
  if (done) {
    return (
      <Text style={style} accessibilityRole="text" accessibilityLabel={label}>
        {text}
      </Text>
    );
  }
  return (
    // ONE accessibility element: a screen reader gets the whole verse, not a
    // word-by-word list of fading fragments.
    <View style={styles.typedWrap} accessible accessibilityRole="text" accessibilityLabel={label}>
      {tokens.map((w, i) => <TypedWord key={i} word={w} index={i} total={tokens.length} progress={progress} style={style} />)}
    </View>
  );
}

function TypedWord({ word, index, total, progress, style }: {
  word: string; index: number; total: number; progress: SharedValue<number>; style?: any;
}) {
  const st = useAnimatedStyle(() => {
    // Each token's window is 35 % of the timeline, offset by its position — so
    // tokens overlap and the line flows instead of ticking one at a time.
    const span = 0.35;
    const start = total > 1 ? (index / total) * (1 - span) : 0;
    const p = Math.min(1, Math.max(0, (progress.value - start) / span));
    return { opacity: p, transform: [{ translateY: (1 - p) * 5 }] };
  });
  return <Animated.Text style={[style, st]}>{word}</Animated.Text>;
}

// Three soft breathing lines in the verse slot while a slow chapter is still
// on its way (never seen on a cache hit — it only appears once the typing beat
// is due and no card has landed).
function LoadingLines() {
  const screenActive = useScreenActive();
  const o = useSharedValue(0.45);
  useEffect(() => {
    if (!screenActive) {
      cancelAnimation(o);
      o.value = 0.65;
      return undefined;
    }
    o.value = withRepeat(withTiming(1, { duration: 700, easing: Easing.inOut(Easing.quad) }), -1, true);
    return () => { cancelAnimation(o); };
  }, [o, screenActive]);
  const st = useAnimatedStyle(() => ({ opacity: o.value }));
  return (
    <Animated.View style={st} pointerEvents="none" accessible={false}>
      <View style={[styles.loadLine, { width: '100%' }]} />
      <View style={[styles.loadLine, { width: '86%' }]} />
      <View style={[styles.loadLine, { width: '58%' }]} />
    </Animated.View>
  );
}

function VerseStep({ mood, dateLabel, onContinue, onPray, onOpenTopic, onCard, onRevealed, onCompose }: {
  mood: Mood; dateLabel: string; onContinue: () => void; onPray?: () => void; onOpenTopic: (topic: string) => void;
  onCard: (card: MoodVerseCard) => void; onRevealed: () => void;
  onCompose: (card: MoodVerseCard, type: 'request' | 'thanks') => void;
}) {
  const t = useT();
  const { lang } = useUILanguage();
  const { current: edition } = useTranslation();
  const prayerBg = usePrayerBackgrounds();
  const reduceMotion = useReducedMotion();
  const hr = new Date().getHours();
  const slot: 'morning' | 'evening' = hr >= 5 && hr < 18 ? 'morning' : 'evening';
  const bgSource = prayerBg.imageFor(slot);
  const pool = moodPool(mood);

  // The next card of this mood's deck (services/moodVerses): drawn once per
  // mount, text from the corpus for the edition she reads. The draw settles
  // for the bundled -001 verse inside its own budget, so `card` always lands;
  // `alive` also tells the draw not to burn the card if she left meanwhile.
  const [card, setCard] = useState<MoodVerseCard | null>(null);
  // Buttons are tappable and reachable by a screen reader only once they are
  // visible — an invisible Continue used to take a stray tap straight past the
  // verse (and, now, into the interstitial).
  const [revealed, setRevealed] = useState(reduceMotion);
  // A slow chapter: once the typing beat is due with no card, show the lines.
  const [slow, setSlow] = useState(false);
  const mountedAt = useRef(Date.now());
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    drawMoodVerse(mood, edition, undefined, () => alive.current)
      .catch(() => fallbackMoodCard(mood, edition))
      .then(c => {
        if (!alive.current) return;
        setCard(c);
        onCard(c);
        logEvent('mood_verse_view', { mood, verse_id: c.entry.id, version: edition.id, deck_pos: c.deckPos, deck_gen: c.deckGen, fallback: c.fallback });
        try { AccessibilityInfo.announceForAccessibility(`${c.ref}. ${c.text}`); } catch {}
      })
      .catch(() => {});
    const slowTimer = setTimeout(() => setSlow(true), VS_VERSE.at);
    return () => { alive.current = false; clearTimeout(slowTimer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const topic = card ? topicEntry(card.entry.topic) : null;
  const topicName = topic?.names[lang] ?? topic?.names.en ?? null;

  // One shared value per beat. The heading, card and date start on mount; the
  // reference, the verse and the button wait for the text and then keep their
  // spacing (typing, the stillness, then Continue), simply starting later when
  // the card is late. Watchdogs snap everything visible if any timing is
  // dropped — a reveal that stalls must never leave the verse blank. With
  // "reduce motion" on, everything is simply there (house rule, MoodInputCard).
  const headP = useSharedValue(reduceMotion ? 1 : 0);
  const cardP = useSharedValue(reduceMotion ? 1 : 0);
  const dateP = useSharedValue(reduceMotion ? 1 : 0);
  const refP = useSharedValue(reduceMotion ? 1 : 0);
  const verseP = useSharedValue(reduceMotion ? 1 : 0);
  const btnP = useSharedValue(reduceMotion ? 1 : 0);
  useEffect(() => {
    if (reduceMotion) return;
    const ease = Easing.out(Easing.cubic);
    headP.value = withTiming(1, { duration: VS_HEADING.ms, easing: ease });
    cardP.value = withDelay(VS_CARD.at, withTiming(1, { duration: VS_CARD.ms, easing: ease }));
    dateP.value = withDelay(VS_DATE.at, withTiming(1, { duration: VS_DATE.ms }));
    const wd = setTimeout(() => { headP.value = 1; cardP.value = 1; dateP.value = 1; }, VS_TOTAL + 600);
    // Continue must exist even if the draw never lands (a storage read that
    // hangs past its own budget): the sheet has no other way out on iOS.
    const btnWd = setTimeout(() => { btnP.value = 1; setRevealed(true); }, VS_TOTAL + 6000);
    return () => { clearTimeout(wd); clearTimeout(btnWd); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!card) return;
    if (reduceMotion) { refP.value = 1; verseP.value = 1; btnP.value = 1; setRevealed(true); onRevealed(); return; }
    const ease = Easing.out(Easing.cubic);
    // A longer verse earns a longer stillness before the button: +15 ms per
    // token past 30, at most +900 ms — she is still reading a three-verse card.
    const units = typedTokens(card.text, edition.id).length;
    const gap = Math.min(VS_GAP + 900, VS_GAP + Math.max(0, units - 30) * 15);
    const elapsed = Date.now() - mountedAt.current;
    const base = Math.max(0, VS_REF.at - elapsed);
    const at = (beat: number) => base + (beat - VS_REF.at);
    const btnAt = at(VS_CONTENT_END) + gap;
    refP.value = withDelay(at(VS_REF.at), withTiming(1, { duration: VS_REF.ms }));
    verseP.value = withDelay(at(VS_VERSE.at), withTiming(1, { duration: VS_VERSE.ms, easing: Easing.linear }));
    btnP.value = withDelay(btnAt, withTiming(1, { duration: VS_BTN.ms, easing: ease }));
    // Revealed at the END of the fade: swapping to the plain View earlier would
    // pop the button in at full opacity and skip the 300 ms.
    const reveal = setTimeout(() => { setRevealed(true); onRevealed(); }, btnAt + VS_BTN.ms);
    const wd = setTimeout(() => { refP.value = 1; verseP.value = 1; btnP.value = 1; setRevealed(true); }, btnAt + VS_BTN.ms + 600);
    return () => { clearTimeout(reveal); clearTimeout(wd); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [card]);
  const headStyle = useAnimatedStyle(() => ({ opacity: headP.value, transform: [{ translateY: (1 - headP.value) * 12 }] }));
  const cardStyle = useAnimatedStyle(() => ({
    opacity: cardP.value,
    transform: [{ translateY: (1 - cardP.value) * 16 }, { scale: 0.96 + cardP.value * 0.04 }],
  }));
  const dateStyle = useAnimatedStyle(() => ({ opacity: dateP.value }));
  const refStyle = useAnimatedStyle(() => ({ opacity: refP.value }));
  const btnStyle = useAnimatedStyle(() => ({ opacity: btnP.value, transform: [{ translateY: (1 - btnP.value) * 10 }] }));

  const goDeeper = () => {
    if (!card) return;
    logEvent('mood_verse_topic_click', { mood, verse_id: card.entry.id, topic: card.entry.topic });
    onOpenTopic(card.entry.topic);
  };

  const buttons = (
    <>
      {!!topicName && (
        <TouchableOpacity style={styles.deeperBtn} onPress={goDeeper} hitSlop={8} activeOpacity={0.7} accessibilityRole="link">
          <Text style={styles.deeperText} numberOfLines={2} maxFontSizeMultiplier={1.3}>{t('moodVerse.readMore', { topic: topicName })}</Text>
          <Feather name="chevron-right" size={16} color={ROSE} importantForAccessibility="no" />
        </TouchableOpacity>
      )}
      {!!card && (
        <TouchableOpacity style={styles.deeperBtn} onPress={() => onCompose(card, THANKS_MOODS.has(mood) ? 'thanks' : 'request')} hitSlop={8} activeOpacity={0.7} accessibilityRole="link">
          <Text style={styles.deeperText} numberOfLines={2} maxFontSizeMultiplier={1.3}>{t(THANKS_MOODS.has(mood) ? 'moodVerse.giveThanks' : 'moodVerse.turnIntoPrayer')}</Text>
          <Feather name="chevron-right" size={16} color={ROSE} importantForAccessibility="no" />
        </TouchableOpacity>
      )}
      {onPray ? (
        <>
          <TouchableOpacity
            style={styles.doneBtn}
            activeOpacity={0.9}
            onPress={() => { if (card) logEvent('mood_verse_pray_tap', { mood, verse_id: card.entry.id }); onPray(); }}
            accessibilityRole="button"
          >
            <Text style={styles.doneBtnText} maxFontSizeMultiplier={1.2}>{t('moodVerse.prayNow')}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.ghostBtn} activeOpacity={0.8} onPress={onContinue} accessibilityRole="button">
            <Text style={styles.ghostBtnText} maxFontSizeMultiplier={1.2}>{t('common.continue')}</Text>
          </TouchableOpacity>
        </>
      ) : (
        <TouchableOpacity style={styles.doneBtn} activeOpacity={0.9} onPress={onContinue} accessibilityRole="button">
          <Text style={styles.doneBtnText} maxFontSizeMultiplier={1.2}>{t('common.continue')}</Text>
        </TouchableOpacity>
      )}
    </>
  );

  return (
    <View style={{ paddingTop: 12 }}>
      <Animated.View style={headStyle}>
        <Text style={styles.verseEyebrow} maxFontSizeMultiplier={1.3}>{moodVerseSubtitle(lang)}</Text>
        <Text style={styles.verseTitle} maxFontSizeMultiplier={1.3}>{pool.title[lang]}</Text>
      </Animated.View>
      <Animated.View style={[styles.verseCardWrap, cardStyle]}>
        <ImageBackground source={bgSource} style={styles.verseCard} imageStyle={styles.verseCardImg} resizeMode="cover" onError={() => prayerBg.reportImageFailure(slot)}>
          {/* StoryCard's backdrop: a flat veil keeps the date and reference
              legible on a bright morning photo, the fade carries the verse. */}
          <View style={styles.verseVeil} pointerEvents="none" />
          <LinearGradient colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.55)']} style={styles.verseFade} pointerEvents="none" />
          <View>
            <Animated.Text style={[styles.verseDate, dateStyle]} maxFontSizeMultiplier={1.3}>{dateLabel}</Animated.Text>
            <Animated.Text style={[styles.verseRef, refStyle]} maxFontSizeMultiplier={1.3}>{card?.ref ?? ' '}</Animated.Text>
            {/* The "typing" beat — tokens arrive in sequence. The slot keeps a
                three-line floor so a slow chapter fetch cannot collapse the card. */}
            <View style={styles.verseSlot}>
              {card
                ? <TypedText text={card.text} editionId={edition.id} progress={verseP} done={revealed} style={styles.verseText} label={`${card.ref}. ${card.text}`} />
                : slow ? <LoadingLines /> : null}
            </View>
          </View>
        </ImageBackground>
      </Animated.View>
      {/* Last beat. While hidden the wrapper is inert for touch AND screen
          readers; once revealed it becomes a plain View, so its hit regions are
          laid out fresh (a Reanimated-owned subtree keeps the attach-time
          layout on Fabric — dev-guide §3 — and the card's height changed when
          the text landed). */}
      {revealed
        ? <View>{buttons}</View>
        : (
          <Animated.View style={btnStyle} pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
            {buttons}
          </Animated.View>
        )}
    </View>
  );
}

// ── Month completion ──────────────────────────────────────────────────────
// ── Done-step choreography (2.0 s total, per user) ─────────────────────────
//   0   ─560─▶ heading fades up
//   420 ─680─▶ calendar fades up
//   1100 ─..─▶ (settle)
//   1620 ─380─▶ Done button                                       → ends at 2000
const DS_HEAD = { at: 0, ms: 560 };
const DS_CAL = { at: 420, ms: 680 };
const DS_BTN = { at: 1620, ms: 380 };
const DS_TOTAL = DS_BTN.at + DS_BTN.ms;   // 2000

// Title Case for the headline (per user). Small words stay lowercase the way
// English title case actually works — "of/the/this" inside a sentence-shaped
// headline look wrong fully capitalised. The FIRST word is always capitalised.
const TITLE_MINOR = new Set(['a', 'an', 'and', 'as', 'at', 'but', 'by', 'for', 'in', 'nor', 'of', 'on', 'or', 'so', 'the', 'to', 'up', 'yet']);
function titleCase(input: string): string {
  return input.replace(/[^\s]+/g, (w, i) => {
    const lower = w.toLowerCase();
    const bare = lower.replace(/[^a-z']/g, '');
    if (i > 0 && TITLE_MINOR.has(bare)) return lower;
    return w.charAt(0).toUpperCase() + w.slice(1);
  });
}

function DoneStep({ picks, onDone }: { picks: Record<string, Mood>; onDone: () => void }) {
  const t = useT();
  const { lang } = useUILanguage();
  const reduceMotion = useReducedMotion();
  const now = new Date();
  const { count } = monthStats(picks, now.getFullYear(), now.getMonth());

  const headP = useSharedValue(reduceMotion ? 1 : 0);
  const calP = useSharedValue(reduceMotion ? 1 : 0);
  const btnP = useSharedValue(reduceMotion ? 1 : 0);
  // Done is tappable only once it is visible (same rule as the verse step).
  const [revealed, setRevealed] = useState(reduceMotion);
  useEffect(() => {
    if (reduceMotion) return;
    const ease = Easing.out(Easing.cubic);
    headP.value = withTiming(1, { duration: DS_HEAD.ms, easing: ease });
    calP.value = withDelay(DS_CAL.at, withTiming(1, { duration: DS_CAL.ms, easing: ease }));
    btnP.value = withDelay(DS_BTN.at, withTiming(1, { duration: DS_BTN.ms, easing: ease }));
    const reveal = setTimeout(() => setRevealed(true), DS_BTN.at + DS_BTN.ms);
    const wd = setTimeout(() => { headP.value = 1; calP.value = 1; btnP.value = 1; setRevealed(true); }, DS_TOTAL + 600);
    return () => { clearTimeout(reveal); clearTimeout(wd); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const headStyle = useAnimatedStyle(() => ({ opacity: headP.value, transform: [{ translateY: (1 - headP.value) * 12 }] }));
  const calStyle = useAnimatedStyle(() => ({ opacity: calP.value, transform: [{ translateY: (1 - calP.value) * 14 }] }));
  const btnStyle = useAnimatedStyle(() => ({ opacity: btnP.value, transform: [{ translateY: (1 - btnP.value) * 10 }] }));

  // The count renders rose + bold + 50 % larger, so it has to be its own <Text>.
  // Split the localized sentence on the rendered number rather than the token,
  // so every language's word order works.
  // Title Case is an English convention — German nouns and French/Spanish verbs
  // capitalised mid-sentence read as errors.
  const raw = t('moodCheckIn.done.title', { count });
  const headline = lang === 'en' ? titleCase(raw) : raw;
  // Split on the FIRST occurrence only — a plain split() would render the number
  // twice if the digits appear again anywhere in the localized sentence.
  const countStr = String(count);
  const at = headline.indexOf(countStr);
  const parts = at < 0 ? [headline] : [headline.slice(0, at), headline.slice(at + countStr.length)];
  const entriesForCal = React.useMemo(() => {
    const m: Record<string, { mood: Mood; at: number }> = {};
    for (const [k, mood] of Object.entries(picks)) m[k] = { mood, at: 0 };
    return m;
  }, [picks]);

  return (
    <View style={{ paddingTop: 14 }}>
      <Animated.Text style={[styles.doneTitle, headStyle]}>
        {parts.length > 1
          ? parts.map((seg, i) => (
              <React.Fragment key={i}>
                {seg}
                {i < parts.length - 1 && <Text style={styles.doneTitleCount}>{count}</Text>}
              </React.Fragment>
            ))
          : headline}
      </Animated.Text>
      <Animated.View style={[{ marginTop: 18 }, calStyle]}>
        <MonthCalendar cursor={now} entries={entriesForCal} today={now} />
      </Animated.View>
      {/* Animated style on a WRAPPER so the touchable is never left
          Reanimated-owned after the reveal. */}
      {revealed
        ? <View>{
        <TouchableOpacity style={styles.doneBtn} activeOpacity={0.9} onPress={onDone} accessibilityRole="button">
          <Text style={styles.doneBtnText}>{t('moodCheckIn.done.cta')}</Text>
        </TouchableOpacity>
        }</View>
        : (
          <Animated.View style={btnStyle} pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        <TouchableOpacity style={styles.doneBtn} activeOpacity={0.9} onPress={onDone} accessibilityRole="button">
          <Text style={styles.doneBtnText}>{t('moodCheckIn.done.cta')}</Text>
        </TouchableOpacity>
          </Animated.View>
        )}
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: { ...StyleSheet.absoluteFillObject, justifyContent: 'flex-end', zIndex: 210, elevation: 210 },
  backdrop: { backgroundColor: 'rgba(0,0,0,0.4)' },
  // Full-screen page (owner 2026-09-06): no more top gap, so no rounded lip
  // and no drag handle — the X in the card and Android back both dismiss.
  sheet: {
    backgroundColor: '#FBF7F6',
  },

  verseEyebrow: {
    fontFamily: FONTS.latoBold, fontWeight: '700', fontSize: 12.5, letterSpacing: 0.8,
    color: TXTSUB, textAlign: 'center', marginTop: 14, marginBottom: 8, textTransform: 'uppercase',
  },
  // 24/32 like the done step's headline — the three centred Lora titles of the
  // ritual read as one voice.
  verseTitle: {
    fontFamily: FONTS.loraBold, fontWeight: '600', color: TXT,
    fontSize: 24, lineHeight: 32, textAlign: 'center', marginBottom: 20,
  },
  verseCardWrap: { marginBottom: 0 },
  // CARD_RADIUS like every photo card; 40/48 padding (was 56/72) so a three-verse
  // German card still shows its Continue on an SE.
  verseCard: { borderRadius: CARD_RADIUS, overflow: 'hidden', paddingTop: 40, paddingBottom: 48, paddingHorizontal: 24, backgroundColor: PHOTO_CARD_BG },
  verseCardImg: { borderRadius: CARD_RADIUS },
  verseVeil: { ...StyleSheet.absoluteFillObject, backgroundColor: BLACK, opacity: 0.4 },
  verseFade: { position: 'absolute', left: 0, right: 0, bottom: 0, height: '45%' },
  // The card's caption line — the same eyebrow the photo cards wear.
  verseDate: {
    fontFamily: FONTS.latoBold, fontWeight: '700', fontSize: 12.5, letterSpacing: 0.8,
    color: 'rgba(255,255,255,0.78)', marginBottom: 8, textTransform: 'uppercase',
  },
  verseRef: { fontFamily: FONTS.latoBold, fontWeight: '700', fontSize: 16, color: 'rgba(255,255,255,0.92)', letterSpacing: 0.5, marginBottom: 14 },
  // Token-reveal container: row + wrap reproduces Text's line breaking.
  typedWrap: { flexDirection: 'row', flexWrap: 'wrap' },
  verseSlot: { minHeight: VERSE_SLOT_MIN_H },
  verseText: { fontFamily: FONTS.merriweather, fontSize: 17.5, lineHeight: 27, color: 'rgba(255,255,255,0.96)' },
  loadLine: { height: 3, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.35)', marginTop: 12, marginBottom: 12 },
  // "Go deeper: Worry ›" — a quiet rose link that belongs to the card.
  deeperBtn: {
    alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 2,
    marginTop: 12, paddingVertical: 6, paddingHorizontal: 8,
  },
  deeperText: { flexShrink: 1, textAlign: 'center', fontFamily: FONTS.latoBold, fontWeight: '700', fontSize: 15, color: ROSE, letterSpacing: 0.4 },

  // lineHeight 40, not the 32 a 24 px line would take: the inline count below
  // is 36 px, and a fixed line height is anchored at the DESCENDER on both
  // platforms (iOS TextKit maximumLineHeight, Android CustomLineHeightSpan),
  // so a tall glyph overflows at the TOP — at 32 the "9" lost its top 4 px on
  // the first line (owner 2026-09-30). Lora's digit top is 0.716 em, its
  // descent 0.274 em: 36 px needs ≥ 35.7 px of line; 40 leaves a 4 px margin.
  doneTitle: {
    fontFamily: FONTS.loraBold, fontWeight: '600', color: TXT,
    fontSize: 24, lineHeight: 40, textAlign: 'center',
    marginBottom: 10,   // +10 px below the headline (per user)
  },
  // The check-in count: theme rose (same as the Done button), bold, 50 % larger
  // than the headline. It must NOT carry its own lineHeight: a per-fragment
  // value is whichever span runs last on Android and is ignored past the
  // paragraph start on iOS — the parent's line height is sized for it instead.
  doneTitleCount: {
    fontFamily: FONTS.loraBold, fontWeight: '600',
    color: ROSE, fontSize: 36,   // 24 × 1.5
  },
  doneBtn: { marginTop: 26, backgroundColor: ROSE, height: 52, borderRadius: BTN_RADIUS, alignItems: 'center', justifyContent: 'center' },
  doneBtnText: { color: '#fff', fontSize: 17.5, fontFamily: FONTS.latoBold, fontWeight: '700', letterSpacing: 0.3 },
  // Continue's quiet form while "Pray now" holds the filled slot above it.
  ghostBtn: { marginTop: 10, height: 48, borderRadius: BTN_RADIUS, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: 'rgba(230,63,105,0.35)' },
  ghostBtnText: { color: ROSE, fontSize: 16, fontFamily: FONTS.latoBold, fontWeight: '700', letterSpacing: 0.3 },
});
