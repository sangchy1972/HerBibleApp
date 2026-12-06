import React, { useEffect, useRef, useState } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet,
  KeyboardAvoidingView, Keyboard, Platform, Alert, BackHandler,
} from 'react-native';
import Feather from '@expo/vector-icons/Feather';
import { useSheetSurface } from '../../state/promptSurface';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { Easing, useSharedValue, useAnimatedStyle, withTiming, runOnJS } from 'react-native-reanimated';
import { GestureDetector, Gesture } from 'react-native-gesture-handler';
import { ROSE, TXT, TXTSUB, P, FONTS } from '../../constants/theme';
import { usePrayers } from '../../state/PrayersContext';
import { PRAYER_TEXT_MAX, PRAYER_FOR_WHOM_MAX, type PrayerEntry, type PrayerSource, type PrayerType } from '../../services/prayerJournal';
import type { Mood } from '../MoodEmoji';
import { logEvent } from '../../services/firebase';
import { useT } from '../../i18n/useT';

// "Bring it to God" — the one sheet all three entries share (handoff §4.1):
// the journal's + button, the text link above Amen in the prayer flow, and
// the link under a mood verse (which pre-fills the verse as "the promise I'm
// holding on to"). `mode: 'thanks'` is the positive-mood variant: a
// thanksgiving, born answered, with no "for whom" field. Mechanics are
// VerseNoteSheet's: dim + slide-up on shared values, swipe-down and backdrop
// ask before discarding, Android BACK is a dismiss request for THIS sheet,
// the surface is claimed so no root nudge lands on top. The caller shows the
// toast (it owns the screen the toast belongs to). Never logs the text.

interface Props {
  mode: PrayerType;
  source: PrayerSource;
  /** Analytics only (source === 'mood'). */
  mood?: Mood;
  /** Pre-filled promise; she can take it off with the ×. */
  verse?: { ref: string; text: string } | null;
  /** Edit mode: text / for-whom of an existing entry. */
  existing?: PrayerEntry;
  onClose: () => void;
  onSaved?: (entry: PrayerEntry) => void;
}

export default function PrayerComposeSheet({ mode, source, mood, verse, existing, onClose, onSaved }: Props) {
  useSheetSurface(true);
  const insets = useSafeAreaInsets();
  const t = useT();
  const { addPrayer, editPrayer } = usePrayers();
  const thanks = mode === 'thanks';
  const isEdit = !!existing;
  const [text, setText] = useState(existing?.text ?? '');
  const [forWhom, setForWhom] = useState(existing?.forWhom ?? '');
  const [verseOn, setVerseOn] = useState(!!verse);

  const trimmed = text.trim();
  const dirty = isEdit
    ? trimmed.length > 0 && (trimmed !== existing!.text || forWhom.trim() !== (existing!.forWhom ?? ''))
    : trimmed.length > 0;

  const closeWithoutSave = () => { Keyboard.dismiss(); onClose(); };

  const save = () => {
    if (!dirty) return;
    if (isEdit) {
      editPrayer(existing!.id, { text, forWhom: thanks ? '' : forWhom });
      onSaved?.(existing!);
    } else {
      const entry = addPrayer({ text, forWhom: thanks ? undefined : forWhom, verse: verseOn ? verse : null, source, type: mode });
      if (!entry) return;
      logEvent('prayer_add', {
        source, type: mode, ...(source === 'mood' && mood ? { mood } : {}),
        has_verse: verseOn && verse ? 1 : 0, has_for_whom: !thanks && forWhom.trim() ? 1 : 0,
      });
      onSaved?.(entry);
    }
    closeWithoutSave();
  };

  const attemptDismiss = () => {
    if (!dirty) { closeWithoutSave(); return; }
    Alert.alert(t('verseNote.discard.title'), t('verseNote.discard.body'), [
      { text: t('verseNote.discard.discard'), style: 'destructive', onPress: closeWithoutSave },
      { text: t('common.cancel'), style: 'cancel' },
      { text: t(thanks ? 'prayerThanks.save' : 'prayerCompose.save'), onPress: save },
    ]);
  };
  const attemptDismissRef = useRef(attemptDismiss);
  attemptDismissRef.current = attemptDismiss;
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { attemptDismissRef.current(); return true; });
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
      if (e.translationY > 120 || e.velocityY > 800) runOnJS(attemptDismiss)();
    });
  const sheetStyle = useAnimatedStyle(() => ({ transform: [{ translateY: dragY.value }] }));

  const title = thanks ? t('prayerThanks.title') : isEdit ? t('prayerDetail.edit') : t('prayerCompose.title');
  const saveLabel = thanks ? t('prayerThanks.save') : t('prayerCompose.save');

  return (
    <View style={[styles.overlay, kbHeight ? { paddingBottom: kbHeight } : null]} pointerEvents="box-none">
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFillObject, { backgroundColor: 'rgba(0,0,0,0.45)' }, dimStyle]} />
      <TouchableOpacity style={StyleSheet.absoluteFillObject} activeOpacity={1} onPress={attemptDismiss} />
      <GestureDetector gesture={pan}>
        <Animated.View style={[styles.sheet, kbHeight ? { maxHeight: '92%' } : null, sheetStyle]}>
          <View style={styles.inner}>
           <View style={[styles.innerPad, { paddingBottom: kbHeight ? 12 : insets.bottom + 16 }]}>
            <TouchableOpacity activeOpacity={1} onPress={Keyboard.dismiss}>
              <View style={styles.handle} />
              <View style={styles.header}>
                <TouchableOpacity onPress={attemptDismiss} hitSlop={10}>
                  <Text style={styles.cancel} maxFontSizeMultiplier={1.3}>{t('verseNote.cancel')}</Text>
                </TouchableOpacity>
                <Text style={styles.title} numberOfLines={1} maxFontSizeMultiplier={1.2}>{title}</Text>
                <TouchableOpacity onPress={save} hitSlop={10} disabled={!dirty} accessibilityState={{ disabled: !dirty }}>
                  <Text style={[styles.saveBtn, !dirty && styles.saveBtnOff]} maxFontSizeMultiplier={1.3}>{saveLabel}</Text>
                </TouchableOpacity>
              </View>
              {verseOn && verse && (
                <View style={styles.versePreview}>
                  <View style={styles.verseHead}>
                    <Text style={styles.verseLabel} maxFontSizeMultiplier={1.3}>{t('prayerCompose.verse')}</Text>
                    <TouchableOpacity onPress={() => setVerseOn(false)} hitSlop={10} accessibilityRole="button">
                      <Feather name="x" size={16} color={TXTSUB} />
                    </TouchableOpacity>
                  </View>
                  <Text style={styles.verseRef} maxFontSizeMultiplier={1.3}>{verse.ref}</Text>
                  {/* Two lines: the full promise lives in the detail sheet; on an
                      SE-class phone four lines left one line for the prayer. */}
                  <Text style={styles.verseText} numberOfLines={2} maxFontSizeMultiplier={1.3}>{verse.text}</Text>
                </View>
              )}
              {!thanks && (
                <TextInput
                  value={forWhom}
                  onChangeText={setForWhom}
                  placeholder={t('prayerCompose.forWhom')}
                  placeholderTextColor={TXTSUB}
                  maxLength={PRAYER_FOR_WHOM_MAX}
                  style={styles.forWhom}
                  returnKeyType="done"
                />
              )}
            </TouchableOpacity>
            <TextInput
              value={text}
              onChangeText={setText}
              placeholder={t(thanks ? 'prayerThanks.placeholder' : 'prayerCompose.placeholder')}
              placeholderTextColor={TXTSUB}
              multiline
              autoFocus
              maxLength={PRAYER_TEXT_MAX}
              textAlignVertical="top"
              style={styles.input}
            />
           </View>
          </View>
        </Animated.View>
      </GestureDetector>
    </View>
  );
}

const SHEET_TRAVEL = 900;

const styles = StyleSheet.create({
  overlay: { ...StyleSheet.absoluteFillObject, justifyContent: 'flex-end', zIndex: 200 },
  sheet: { height: '88%', backgroundColor: '#FFFFFF', borderTopLeftRadius: 22, borderTopRightRadius: 22, overflow: 'hidden' },
  inner: { flex: 1, paddingHorizontal: P + 4, paddingTop: 6 },
  innerPad: { flex: 1 },
  handle: { width: 40, height: 5, borderRadius: 3, backgroundColor: 'rgba(30,27,46,0.16)', alignSelf: 'center', marginVertical: 10 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 14 },
  title: { flex: 1, textAlign: 'center', fontSize: 19, fontWeight: '600', color: TXT, fontFamily: FONTS.loraBold },
  cancel: { fontSize: 17, color: TXTSUB, fontWeight: '500' },
  saveBtn: { fontSize: 17, color: ROSE, fontWeight: '700' },
  saveBtnOff: { color: 'rgba(230,63,105,0.45)' },
  versePreview: { backgroundColor: 'rgba(230,63,105,0.06)', borderRadius: 18, paddingVertical: 12, paddingHorizontal: 16, marginBottom: 12 },
  verseHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 },
  verseLabel: { fontSize: 12.5, fontFamily: FONTS.latoBold, fontWeight: '700', letterSpacing: 0.6, color: TXTSUB, textTransform: 'uppercase' },
  verseRef: { fontSize: 13, fontWeight: '700', color: ROSE, letterSpacing: 1, textTransform: 'uppercase', marginBottom: 4 },
  verseText: { fontSize: 15.5, lineHeight: 24, color: TXT, fontFamily: FONTS.merriweather },
  forWhom: {
    fontSize: 16, color: TXT, backgroundColor: 'rgba(30,27,46,0.04)', borderRadius: 12,
    paddingHorizontal: 14, paddingVertical: 11, marginBottom: 10, fontFamily: FONTS.lato, letterSpacing: 0.3,
  },
  input: {
    flex: 1, fontSize: 18, lineHeight: 28, color: TXT, backgroundColor: 'rgba(30,27,46,0.04)', borderRadius: 14,
    padding: 16, textAlignVertical: 'top', fontFamily: FONTS.lato, letterSpacing: 0.4,
  },
});
