import React, { useEffect, useRef } from 'react';
import {
  View, Text, ScrollView, TouchableOpacity, Image, StyleSheet, Alert, useWindowDimensions, BackHandler,
  type ImageSourcePropType,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Feather from '@expo/vector-icons/Feather';
import { GestureDetector } from 'react-native-gesture-handler';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSheetPan, SheetBackdrop } from './shared/sheetPan';
import { useSheetSurface } from '../state/promptSurface';
import { useT } from '../i18n/useT';
import { ROSE, TXT, TXTSUB, P, BLACK, FONTS, CARD_RADIUS, BTN_RADIUS } from '../constants/theme';
import type { Note } from '../state/NotesContext';

// Profile → Notes / Reflections → tap a row. She used to land straight in the
// editor; now she first sees the note as a card — the prayer photo of her slot
// with the verse she wrote about on it, her own words underneath — and Edit /
// Delete are deliberate entries below (owner 2026-09-24). Edit opens the same
// VerseNoteSheet as before, on top of this sheet; the caller keeps `note` live
// so a save shows here at once.

interface Props {
  note: Note;
  /** Prayer photo for the card — `usePrayerBackgrounds().imageFor(slot)`. */
  bg: ImageSourcePropType;
  /** Locale-formatted long date of `note.savedAt` (the caller owns the locale). */
  dateLabel: string;
  onClose: () => void;
  onEdit: () => void;
  onDelete: () => void;
}

export default function NoteDetailSheet({ note, bg, dateLabel, onClose, onEdit, onDelete }: Props) {
  // Android hardware BACK closes the sheet instead of popping the screen under
  // it (which left the sheet mounted, holding the prompt surface). Ref-held so
  // a parent's inline `onClose` never re-subscribes per render.
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { onCloseRef.current(); return true; });
    return () => sub.remove();
  }, []);
  // Lives inside ProfileScreen; claims the surface so a root nudge (zIndex 60)
  // cannot land on top and orphan it behind a second scrim (dev-guide §2).
  useSheetSurface(true);
  const t = useT();
  const insets = useSafeAreaInsets();
  const { height: winH } = useWindowDimensions();
  const pan = useSheetPan(onClose, true);

  const reflection = note.kind === 'reflection';
  const kindLabel = t(reflection ? 'noteDetail.kind.reflection' : 'noteDetail.kind.note');
  const yoursLabel = t(reflection ? 'noteDetail.yours.reflection' : 'noteDetail.yours.note');
  const hasVerse = !!note.verseRef;

  const confirmDelete = () => {
    Alert.alert(
      t(reflection ? 'noteDetail.deleteConfirm.titleReflection' : 'noteDetail.deleteConfirm.title'),
      t('noteDetail.deleteConfirm.body'),
      [
        { text: t('common.cancel'), style: 'cancel' },
        { text: t('noteDetail.delete'), style: 'destructive', onPress: onDelete },
      ],
    );
  };

  return (
    <View style={styles.overlay} pointerEvents="box-none">
      <SheetBackdrop onClose={onClose} />
      <GestureDetector gesture={pan.gesture}>
        <Animated.View style={[styles.sheet, { maxHeight: winH * 0.88, paddingBottom: insets.bottom + 16 }, pan.sheetStyle]}>
          <View style={styles.handle} />
          <ScrollView showsVerticalScrollIndicator={false} bounces={false} contentContainerStyle={styles.scroll}>
            <View style={styles.card}>
              <Image source={bg} style={StyleSheet.absoluteFillObject} resizeMode="cover" />
              <View style={styles.veil} pointerEvents="none" />
              <LinearGradient colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.6)']} style={styles.fade} pointerEvents="none" />
              <View style={styles.cardTop}>
                <Text style={styles.eyebrow} maxFontSizeMultiplier={1.3}>{kindLabel.toUpperCase()}</Text>
                {hasVerse && (
                  <Text style={[styles.eyebrow, styles.eyebrowDate]} numberOfLines={1} maxFontSizeMultiplier={1.3}>{dateLabel}</Text>
                )}
              </View>
              <View style={styles.cardBody}>
                {hasVerse ? (
                  <>
                    <Text style={styles.ref} maxFontSizeMultiplier={1.3}>{note.verseRef}</Text>
                    {!!note.verseText && (
                      <Text style={styles.verse} numberOfLines={8} maxFontSizeMultiplier={1.3}>{note.verseText}</Text>
                    )}
                  </>
                ) : (
                  <Text style={styles.verse} maxFontSizeMultiplier={1.3}>{dateLabel}</Text>
                )}
              </View>
            </View>

            <Text style={styles.yours} maxFontSizeMultiplier={1.3}>{yoursLabel.toUpperCase()}</Text>
            <Text style={styles.noteText}>{note.text}</Text>
          </ScrollView>

          <TouchableOpacity style={styles.editBtn} onPress={onEdit} activeOpacity={0.85} accessibilityRole="button">
            <Feather name="edit-2" size={16} color="#FFFFFF" />
            <Text style={styles.editText} maxFontSizeMultiplier={1.2}>{t('noteDetail.edit')}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.deleteBtn} onPress={confirmDelete} hitSlop={8} accessibilityRole="button">
            <Feather name="trash-2" size={15} color={TXTSUB} />
            <Text style={styles.deleteText} maxFontSizeMultiplier={1.2}>{t('noteDetail.delete')}</Text>
          </TouchableOpacity>
        </Animated.View>
      </GestureDetector>
    </View>
  );
}

const styles = StyleSheet.create({
  // Above the Profile list sheets (pickerOverlay 50), below VerseNoteSheet (200)
  // which opens on top of this one for Edit.
  overlay: { ...StyleSheet.absoluteFillObject, justifyContent: 'flex-end', zIndex: 120 },
  sheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingHorizontal: P,
    paddingTop: 14,
  },
  handle: {
    width: 50, height: 4.5, borderRadius: 3,
    backgroundColor: 'rgba(30,27,46,0.16)',
    alignSelf: 'center', marginTop: -7, marginBottom: 16,
  },
  scroll: { paddingBottom: 18 },

  card: {
    minHeight: 236,
    borderRadius: CARD_RADIUS,
    overflow: 'hidden',
    backgroundColor: BLACK,
    padding: 20,
    justifyContent: 'space-between',
  },
  veil: { ...StyleSheet.absoluteFillObject, backgroundColor: BLACK, opacity: 0.4 },
  fade: { position: 'absolute', left: 0, right: 0, bottom: 0, height: '55%' },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
  eyebrow: {
    fontSize: 12.5, fontFamily: FONTS.latoBold, fontWeight: '700', letterSpacing: 0.8,
    color: 'rgba(255,255,255,0.78)',
  },
  // Long PT/DE dates at 1.3× would otherwise be clipped by the card's overflow.
  eyebrowDate: { flexShrink: 1, textAlign: 'right' },
  cardBody: { paddingTop: 36 },
  ref: {
    fontSize: 13.5, fontFamily: FONTS.latoBold, fontWeight: '700', letterSpacing: 0.6,
    color: 'rgba(255,255,255,0.9)', marginBottom: 8,
  },
  verse: { fontSize: 19, lineHeight: 28, fontFamily: FONTS.loraBold, fontWeight: '600', color: '#FFFFFF' },

  yours: {
    fontSize: 12.5, fontFamily: FONTS.latoBold, fontWeight: '700', letterSpacing: 0.8,
    color: TXTSUB, marginTop: 20, marginBottom: 8,
  },
  noteText: { fontSize: 17.5, lineHeight: 28, color: TXT },

  editBtn: {
    height: 50, borderRadius: BTN_RADIUS, backgroundColor: ROSE,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
  },
  editText: { color: '#FFFFFF', fontSize: 16, fontFamily: FONTS.latoBold, fontWeight: '700', letterSpacing: 0.4 },
  deleteBtn: {
    marginTop: 12, paddingVertical: 8,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
  },
  deleteText: { color: TXTSUB, fontSize: 14.5, fontFamily: FONTS.latoBold, fontWeight: '700', letterSpacing: 0.3 },
});
