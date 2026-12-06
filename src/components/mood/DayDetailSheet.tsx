import React, { useEffect, useRef, useState } from 'react';
import {
  View, Text, ScrollView, TouchableOpacity, StyleSheet, Dimensions,
  Keyboard, Platform, useWindowDimensions, BackHandler,
} from 'react-native';
import { useSheetSurface } from '../../state/promptSurface';
import Feather from '@expo/vector-icons/Feather';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { Easing, useSharedValue, useAnimatedStyle, withTiming, runOnJS } from 'react-native-reanimated';
import { type Mood } from '../MoodEmoji';
import MoodFace from './MoodFace';
import MoodInputCard from './MoodInputCard';
import { useMoodCheckIn, type MoodVerseRef } from '../../state/MoodCheckInContext';
import { loadMoodVerseText } from '../../services/moodVerses';
import { useUILanguage } from '../../state/UILanguageContext';
import { localeFor } from '../../i18n/locale';
import { useT } from '../../i18n/useT';
import { ROSE, TXT, TXTSUB, FONTS } from '../../constants/theme';

const SCREEN_H = Dimensions.get('window').height;

// Bottom sheet for a single day: review its mood + note, or edit / back-fill it.
export default function DayDetailSheet({ dateKey, onClose }: { dateKey: string; onClose: () => void }) {
  // These sheets live INSIDE their screen, but the root-mounted nudges are later
  // siblings of the navigator — so a nudge's zIndex 60 beats this sheet's 200 and
  // would land on top, orphaning it behind a second scrim. Claiming the surface
  // holds every blocking prompt back for as long as this is mounted.
  useSheetSurface(true);
  const insets = useSafeAreaInsets();
  const t = useT();
  const { lang } = useUILanguage();
  const { entryFor, recordPickFor } = useMoodCheckIn();
  const entry = entryFor(dateKey);
  // Days with no entry open straight into edit (back-fill). Reset when dateKey swaps.
  const [editing, setEditing] = useState(!entry);
  const prevDateKeyRef = useRef(dateKey);
  useEffect(() => {
    if (prevDateKeyRef.current !== dateKey) {
      prevDateKeyRef.current = dateKey;
      setEditing(!entryFor(dateKey));
    }
  }, [dateKey, entryFor]);
  const { height: winH } = useWindowDimensions();

  // Keyboard avoidance (same approach as the daily sheet).
  const scrollRef = useRef<ScrollView>(null);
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

  const backdropO = useSharedValue(0);
  const sheetTY = useSharedValue(SCREEN_H);
  const [closing, setClosing] = useState(false);
  const closingRef = useRef(false);
  const exitTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const enterTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (exitTimer.current) clearTimeout(exitTimer.current);
    if (enterTimer.current) clearTimeout(enterTimer.current);
  }, []);
  useEffect(() => {
    backdropO.value = withTiming(1, { duration: 200 });
    sheetTY.value = withTiming(0, { duration: 380, easing: Easing.out(Easing.cubic) });
    enterTimer.current = setTimeout(() => {
      if (closingRef.current) return;
      backdropO.value = 1;
      sheetTY.value = 0;
    }, 800);
    return () => { if (enterTimer.current) clearTimeout(enterTimer.current); };
  }, [backdropO, sheetTY]);
  const backdropStyle = useAnimatedStyle(() => ({ opacity: backdropO.value }));
  const sheetAnim = useAnimatedStyle(() => ({ transform: [{ translateY: sheetTY.value }] }));

  const dismiss = () => {
    if (closingRef.current) return;
    closingRef.current = true;
    setClosing(true);
    if (enterTimer.current) { clearTimeout(enterTimer.current); enterTimer.current = null; }
    backdropO.value = withTiming(0, { duration: 180 });
    sheetTY.value = withTiming(SCREEN_H, { duration: 240, easing: Easing.in(Easing.cubic) }, (fin) => {
      if (fin) runOnJS(onClose)();
    });
    if (exitTimer.current) clearTimeout(exitTimer.current);
    exitTimer.current = setTimeout(onClose, 700);
  };

  // Android hardware BACK closes this sheet instead of popping the screen behind it.
  const dismissRef = useRef(dismiss);
  dismissRef.current = dismiss;
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { dismissRef.current(); return true; });
    return () => sub.remove();
  }, []);

  const [y, m, d] = dateKey.split('-').map(Number);
  // NOON, not midnight: Hermes' Android toLocaleDateString can render in UTC,
  // and east of UTC a local-midnight date walks back a whole day (same quirk
  // that mislabeled the dashboard's month header). Noon survives ±14h intact.
  const date = new Date(y, m - 1, d, 12);
  const longLabel = date.toLocaleDateString(localeFor(lang), { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });

  const onSave = (mood: Mood, note: string) => {
    Keyboard.dismiss();
    recordPickFor(dateKey, mood, note);
    setEditing(false);
  };

  return (
    <View style={styles.overlay} pointerEvents="box-none">
      <Animated.View
        style={[StyleSheet.absoluteFillObject, styles.backdrop, backdropStyle]}
        pointerEvents={closing ? 'none' : 'auto'}
      >
        <TouchableOpacity style={StyleSheet.absoluteFillObject} activeOpacity={1} onPress={dismiss} />
      </Animated.View>

      <Animated.View style={[styles.sheet, { height: winH - 50 }, sheetAnim]} pointerEvents={closing ? 'none' : 'auto'}>
        <View style={styles.handle} />
        <ScrollView
          ref={scrollRef}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{
            paddingHorizontal: 22,
            paddingBottom: kb > 0 ? kb + 16 : insets.bottom + 24,
            flexGrow: 1,
            justifyContent: 'center',
          }}
        >
            {editing ? (
              <MoodInputCard
                dateLabel={longLabel}
                title={t('moodDashboard.dayDetail.title')}
                saveLabel={entry ? t('moodCheckIn.input.update') : t('moodCheckIn.input.save')}
                initialMood={entry?.mood}
                initialNote={entry?.note}
                onSave={onSave}
                onClose={dismiss}
                instant
              />
            ) : entry ? (
              <View style={{ paddingTop: 6 }}>
                <View style={styles.topRow}>
                  <Text style={styles.date}>{longLabel}</Text>
                  <TouchableOpacity onPress={dismiss} hitSlop={10} style={styles.closeBtn}>
                    <Feather name="x" size={20} color={TXT} />
                  </TouchableOpacity>
                </View>
                <View style={styles.emojiWrap}>
                  <MoodFace mood={entry.mood} size={96} />
                  <Text style={styles.moodLabel}>{t(`mood.label.${entry.mood}`)}</Text>
                </View>
                {entry.verse && <DayVerse mood={entry.mood} verse={entry.verse} />}
                <Text style={entry.note ? styles.note : styles.noNote}>
                  {entry.note || t('moodDashboard.dayDetail.noNote')}
                </Text>
                <TouchableOpacity style={styles.editBtn} activeOpacity={0.9} onPress={() => setEditing(true)}>
                  <Feather name="edit-2" size={16} color={ROSE} />
                  <Text style={styles.editText}>{t('moodDashboard.dayDetail.edit')}</Text>
                </TouchableOpacity>
              </View>
            ) : null}
        </ScrollView>
      </Animated.View>
    </View>
  );
}

// The verse the check-in showed that day — reference at once, the text as
// soon as the chapter is back (a cache hit for any card she has seen).
function DayVerse({ mood, verse }: { mood: Mood; verse: MoodVerseRef }) {
  const [text, setText] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    loadMoodVerseText(mood, verse).then(tx => { if (alive) setText(tx); }).catch(() => {});
    return () => { alive = false; };
  }, [mood, verse.id, verse.edition]);   // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <View style={styles.verseBlock} accessible accessibilityRole="text" accessibilityLabel={`${verse.ref}. ${text ?? ''}`}>
      <Text style={styles.verseRef} maxFontSizeMultiplier={1.3}>{verse.ref}</Text>
      {text ? <Text style={styles.verseText} maxFontSizeMultiplier={1.5}>{text}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: { ...StyleSheet.absoluteFillObject, justifyContent: 'flex-end', zIndex: 220 },
  verseBlock: { marginTop: 4, marginBottom: 18, paddingHorizontal: 4 },
  verseRef: { fontFamily: FONTS.latoBold, fontWeight: '700', fontSize: 12.5, letterSpacing: 0.8, color: ROSE, textAlign: 'center', marginBottom: 8 },
  verseText: { fontFamily: FONTS.merriweather, fontSize: 16, lineHeight: 25, color: TXT, textAlign: 'center' },
  backdrop: { backgroundColor: 'rgba(0,0,0,0.4)' },
  sheet: { backgroundColor: '#FBF7F6', borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingTop: 8 },
  handle: { width: 40, height: 5, borderRadius: 3, backgroundColor: 'rgba(30,27,46,0.16)', alignSelf: 'center', marginBottom: 6 },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  date: { fontSize: 13, fontWeight: '700', letterSpacing: 1, color: TXTSUB, textTransform: 'uppercase', flexShrink: 1 },
  closeBtn: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(30,27,46,0.06)' },
  emojiWrap: { alignItems: 'center', marginTop: 24, marginBottom: 18 },
  moodLabel: { fontFamily: FONTS.loraBold, fontWeight: '600', color: TXT, fontSize: 24, marginTop: 16 },
  note: { fontSize: 16, lineHeight: 24, color: TXT, fontFamily: FONTS.lato, letterSpacing: 0.4 },
  noNote: { fontSize: 15, lineHeight: 22, color: TXTSUB },
  editBtn: {
    marginTop: 26, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center',
    height: 50, borderRadius: 25, backgroundColor: '#FBE3EE',
  },
  editText: { fontSize: 17, fontWeight: '700', color: ROSE },
});
