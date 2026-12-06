import React, { useEffect, useRef, useState } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet, ScrollView,
  KeyboardAvoidingView, Keyboard, Platform, BackHandler,
} from 'react-native';
import Feather from '@expo/vector-icons/Feather';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { Easing, useSharedValue, useAnimatedStyle, withTiming, runOnJS } from 'react-native-reanimated';
import { GestureDetector, Gesture } from 'react-native-gesture-handler';
import { useSheetSurface } from '../../state/promptSurface';
import { useUILanguage } from '../../state/UILanguageContext';
import { ROSE, LAV, TXT, TXTSUB, P, FONTS, BTN_RADIUS } from '../../constants/theme';
import { PRAYER_NOTE_MAX, localYmd, ymdOfIso, clampResolveDate, type AnswerKind, type PrayerEntry } from '../../services/prayerJournal';
import { prayerDayLabel } from './prayerFormat';
import { useT } from '../../i18n/useT';

// "How did God answer?" / "Leave it in God's hands" (handoff §4.3). One sheet,
// two modes. The answered mode has three optional chips (as I asked / in a
// different way / He changed my heart), both have an optional line to Him and
// a date that defaults to today and can only move back, never before the day
// she wrote the prayer. No native date picker exists in the project and none
// is added for this — a pure-JS day stepper behind a "Today ▾" chip is what
// almost everyone leaves untouched (handoff §4.3). Reused for "Edit what God
// did" with the entry's current values.

interface Props {
  mode: 'answered' | 'entrusted';
  prayer: PrayerEntry;
  onClose: () => void;
  onSave: (r: { date: string; answerKind?: AnswerKind; note: string }) => void;
}

const KINDS: readonly AnswerKind[] = ['as_asked', 'differently', 'changed_me'];
const KIND_KEY: Record<AnswerKind, string> = { as_asked: 'prayerResolve.kind.asAsked', differently: 'prayerResolve.kind.differently', changed_me: 'prayerResolve.kind.changedMe' };

function shiftYmd(ymd: string, days: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const t = new Date(y, m - 1, d + days);
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
}

export default function PrayerResolveSheet({ mode, prayer, onClose, onSave }: Props) {
  useSheetSurface(true);
  const insets = useSafeAreaInsets();
  const t = useT();
  const { lang } = useUILanguage();
  const answered = mode === 'answered';
  const accent = answered ? ROSE : LAV;
  const today = localYmd();
  const floor = ymdOfIso(prayer.savedAt) || today;
  const editing = prayer.status === mode;
  const [kind, setKind] = useState<AnswerKind | undefined>(editing ? prayer.answerKind : undefined);
  const [note, setNote] = useState(editing ? (prayer.answerNote ?? '') : '');
  const [date, setDate] = useState(editing && prayer.resolvedAt ? clampResolveDate(prayer.resolvedAt, prayer.savedAt, today) : today);
  const [dateOpen, setDateOpen] = useState(false);

  const close = () => { Keyboard.dismiss(); onClose(); };
  const save = () => {
    Keyboard.dismiss();
    onSave({ date: clampResolveDate(date, prayer.savedAt, today), answerKind: answered ? kind : undefined, note });
  };

  const closeRef = useRef(close);
  closeRef.current = close;
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { closeRef.current(); return true; });
    return () => sub.remove();
  }, []);

  const [kbHeight, setKbHeight] = useState(0);
  useEffect(() => {
    const showEvt = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvt = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const s = Keyboard.addListener(showEvt, e => setKbHeight(e.endCoordinates?.height ?? 0));
    const h = Keyboard.addListener(hideEvt, () => setKbHeight(0));
    return () => { s.remove(); h.remove(); };
  }, []);

  const dragY = useSharedValue(SHEET_TRAVEL);
  const dim = useSharedValue(0);
  useEffect(() => {
    dim.value = withTiming(1, { duration: 300 });
    dragY.value = withTiming(0, { duration: 420, easing: Easing.out(Easing.cubic) });
    const wd = setTimeout(() => { dim.value = 1; dragY.value = 0; }, 900);
    return () => clearTimeout(wd);
  }, [dim, dragY]);
  const dimStyle = useAnimatedStyle(() => ({ opacity: dim.value }));
  const pan = Gesture.Pan()
    .activeOffsetY(12)
    .onUpdate((e) => { 'worklet'; if (e.translationY > 0) dragY.value = e.translationY; })
    .onEnd((e) => {
      'worklet';
      dragY.value = withTiming(0, { duration: 220 });
      if (e.translationY > 120 || e.velocityY > 800) runOnJS(close)();
    });
  const sheetStyle = useAnimatedStyle(() => ({ transform: [{ translateY: dragY.value }] }));

  const canBack = date > floor;
  const canForward = date < today;

  return (
    <View style={[styles.overlay, kbHeight ? { paddingBottom: kbHeight } : null]} pointerEvents="box-none">
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFillObject, { backgroundColor: 'rgba(0,0,0,0.45)' }, dimStyle]} />
      <TouchableOpacity style={StyleSheet.absoluteFillObject} activeOpacity={1} onPress={close} />
      <GestureDetector gesture={pan}>
        <Animated.View style={[styles.sheet, sheetStyle]}>
          <View style={styles.inner}>
            <View style={styles.handle} />
            <ScrollView style={styles.scrollBox} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={[styles.scroll, { paddingBottom: kbHeight ? 12 : insets.bottom + 16 }]}>
              <Text style={styles.title} maxFontSizeMultiplier={1.2}>{t(answered ? 'prayerResolve.answered.title' : 'prayerResolve.entrust.title')}</Text>
              {!answered && (
                <Text style={styles.body} maxFontSizeMultiplier={1.3}>{t('prayerResolve.entrust.body')}</Text>
              )}
              {answered && (
                <View style={styles.chips}>
                  {KINDS.map(k => {
                    const on = kind === k;
                    return (
                      <TouchableOpacity
                        key={k}
                        onPress={() => setKind(on ? undefined : k)}
                        style={[styles.chip, on && { backgroundColor: accent, borderColor: accent }]}
                        activeOpacity={0.8}
                        accessibilityRole="button"
                        accessibilityState={{ selected: on }}
                      >
                        <Text style={[styles.chipText, on && styles.chipTextOn]} maxFontSizeMultiplier={1.3}>{t(KIND_KEY[k])}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              )}
              <TextInput
                value={note}
                onChangeText={setNote}
                placeholder={t(answered ? 'prayerResolve.answered.note' : 'prayerResolve.entrust.note')}
                placeholderTextColor={TXTSUB}
                multiline
                maxLength={PRAYER_NOTE_MAX}
                textAlignVertical="top"
                style={styles.input}
              />
              <View style={styles.dateRow}>
                <Text style={styles.dateLabel} maxFontSizeMultiplier={1.3}>{t('prayerResolve.date')}</Text>
                <TouchableOpacity onPress={() => setDateOpen(o => !o)} style={styles.dateChip} activeOpacity={0.8} accessibilityRole="button">
                  <Text style={[styles.dateChipText, { color: accent }]} maxFontSizeMultiplier={1.3}>
                    {date === today ? t('prayerResolve.today') : prayerDayLabel(date, lang)}
                  </Text>
                  <Feather name={dateOpen ? 'chevron-up' : 'chevron-down'} size={16} color={accent} />
                </TouchableOpacity>
              </View>
              {dateOpen && (
                <View style={styles.stepper}>
                  <TouchableOpacity onPress={() => setDate(d => shiftYmd(d, -1))} disabled={!canBack} hitSlop={8} style={[styles.stepBtn, !canBack && styles.stepBtnOff]} accessibilityRole="button">
                    <Feather name="chevron-left" size={22} color={TXT} />
                  </TouchableOpacity>
                  <Text style={styles.stepDate} maxFontSizeMultiplier={1.3}>{prayerDayLabel(date, lang)}</Text>
                  <TouchableOpacity onPress={() => setDate(d => shiftYmd(d, 1))} disabled={!canForward} hitSlop={8} style={[styles.stepBtn, !canForward && styles.stepBtnOff]} accessibilityRole="button">
                    <Feather name="chevron-right" size={22} color={TXT} />
                  </TouchableOpacity>
                </View>
              )}
              <TouchableOpacity onPress={save} style={[styles.saveBtn, { backgroundColor: accent }]} activeOpacity={0.9} accessibilityRole="button">
                <Text style={styles.saveText} maxFontSizeMultiplier={1.2}>{t(answered ? 'prayerResolve.answered.save' : 'prayerResolve.entrust.save')}</Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
        </Animated.View>
      </GestureDetector>
    </View>
  );
}

const SHEET_TRAVEL = 900;

const styles = StyleSheet.create({
  overlay: { ...StyleSheet.absoluteFillObject, justifyContent: 'flex-end', zIndex: 200 },
  sheet: { maxHeight: '88%', backgroundColor: '#FFFFFF', borderTopLeftRadius: 22, borderTopRightRadius: 22, overflow: 'hidden' },
  inner: { flexShrink: 1, paddingHorizontal: P + 4, paddingTop: 6 },
  scrollBox: { flexShrink: 1 },
  handle: { width: 40, height: 5, borderRadius: 3, backgroundColor: 'rgba(30,27,46,0.16)', alignSelf: 'center', marginVertical: 10 },
  scroll: { paddingBottom: 8 },
  title: { fontSize: 21, lineHeight: 28, fontWeight: '600', color: TXT, fontFamily: FONTS.loraBold, marginBottom: 10 },
  body: { fontSize: 15.5, lineHeight: 23, color: TXTSUB, fontFamily: FONTS.lato, marginBottom: 14 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 },
  chip: { borderRadius: 999, borderWidth: 1.5, borderColor: 'rgba(30,27,46,0.14)', paddingHorizontal: 14, paddingVertical: 9, backgroundColor: '#FFFFFF' },
  chipText: { fontSize: 14.5, fontFamily: FONTS.latoBold, fontWeight: '700', color: TXT, letterSpacing: 0.3 },
  chipTextOn: { color: '#FFFFFF' },
  input: {
    minHeight: 110, fontSize: 17, lineHeight: 26, color: TXT, backgroundColor: 'rgba(30,27,46,0.04)', borderRadius: 14,
    padding: 14, textAlignVertical: 'top', fontFamily: FONTS.lato, letterSpacing: 0.3, marginBottom: 14,
  },
  dateRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
  dateLabel: { fontSize: 15, fontFamily: FONTS.latoBold, fontWeight: '700', color: TXTSUB, letterSpacing: 0.3 },
  dateChip: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 8, paddingHorizontal: 12, borderRadius: 999, backgroundColor: 'rgba(30,27,46,0.05)' },
  dateChipText: { fontSize: 15, fontFamily: FONTS.latoBold, fontWeight: '700', letterSpacing: 0.3 },
  stepper: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: 'rgba(30,27,46,0.04)', borderRadius: 14, paddingVertical: 8, paddingHorizontal: 8, marginBottom: 14 },
  stepBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  stepBtnOff: { opacity: 0.25 },
  stepDate: { fontSize: 16.5, fontFamily: FONTS.latoBold, fontWeight: '700', color: TXT },
  saveBtn: { height: 50, borderRadius: BTN_RADIUS, alignItems: 'center', justifyContent: 'center', marginTop: 6 },
  saveText: { color: '#FFFFFF', fontSize: 16, fontFamily: FONTS.latoBold, fontWeight: '700', letterSpacing: 0.4 },
});
