import React, { useEffect, useRef } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet, Alert, useWindowDimensions, BackHandler } from 'react-native';
import Feather from '@expo/vector-icons/Feather';
import { GestureDetector } from 'react-native-gesture-handler';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSheetPan, SheetBackdrop } from '../shared/sheetPan';
import { useSheetSurface } from '../../state/promptSurface';
import { useUILanguage } from '../../state/UILanguageContext';
import { useT } from '../../i18n/useT';
import { ROSE, LAV, TXT, TXTSUB, P, FONTS, BTN_RADIUS, CARD_RADIUS } from '../../constants/theme';
import { isThanks, type PrayerEntry } from '../../services/prayerJournal';
import { prayerDateLabel } from './prayerFormat';

// A prayer, in full, with what she can do next (handoff §4.3). The buttons
// follow the status: still praying → God answered (primary) · In His hands ·
// Edit · Delete; answered → Edit what God did · I'm praying about this again
// · Delete; in His hands → I'm praying about this again · Edit · Delete; a
// thanksgiving → Edit · Delete only. "In His hands" is drawn exactly as
// honoured as "God answered" — same weight, its own colour, never grey.

interface Props {
  prayer: PrayerEntry;
  onClose: () => void;
  onAnswered: () => void;
  onEntrust: () => void;
  onReopen: () => void;
  onEdit: () => void;
  onEditAnswer: () => void;
  onDelete: () => void;
}

const KIND_KEY = { as_asked: 'prayerResolve.kind.asAsked', differently: 'prayerResolve.kind.differently', changed_me: 'prayerResolve.kind.changedMe' } as const;

export default function PrayerDetailSheet({ prayer, onClose, onAnswered, onEntrust, onReopen, onEdit, onEditAnswer, onDelete }: Props) {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { onCloseRef.current(); return true; });
    return () => sub.remove();
  }, []);
  useSheetSurface(true);
  const t = useT();
  const { lang } = useUILanguage();
  const insets = useSafeAreaInsets();
  const { height: winH } = useWindowDimensions();
  const pan = useSheetPan(onClose, true);

  const thanks = isThanks(prayer);
  const praying = prayer.status === 'praying';
  const answered = prayer.status === 'answered';
  const entrusted = prayer.status === 'entrusted';
  const accent = entrusted ? LAV : ROSE;
  const when = prayer.resolvedAt ? prayerDateLabel(prayer.resolvedAt, lang) : prayerDateLabel(prayer.savedAt, lang);
  const eyebrow = thanks ? t('prayerJournal.thanksOn', { date: when })
    : answered ? t('prayerJournal.answeredOn', { date: when })
    : entrusted ? t('prayerJournal.entrustedOn', { date: when })
    : t('prayerJournal.startedOn', { date: when });

  const confirmDelete = () => {
    Alert.alert(t('prayerDetail.delete.title'), t('prayerDetail.delete.body'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('prayerDetail.delete'), style: 'destructive', onPress: onDelete },
    ]);
  };

  const Primary = ({ label, onPress, color }: { label: string; onPress: () => void; color: string }) => (
    <TouchableOpacity onPress={onPress} style={[styles.primary, { backgroundColor: color }]} activeOpacity={0.9} accessibilityRole="button">
      <Text style={styles.primaryText} numberOfLines={1} maxFontSizeMultiplier={1.2}>{label}</Text>
    </TouchableOpacity>
  );
  const Secondary = ({ label, onPress, icon }: { label: string; onPress: () => void; icon: keyof typeof Feather.glyphMap }) => (
    <TouchableOpacity onPress={onPress} style={styles.secondary} activeOpacity={0.8} accessibilityRole="button">
      <Feather name={icon} size={16} color={TXT} />
      <Text style={styles.secondaryText} numberOfLines={1} maxFontSizeMultiplier={1.2}>{label}</Text>
    </TouchableOpacity>
  );

  return (
    <View style={styles.overlay} pointerEvents="box-none">
      <SheetBackdrop onClose={onClose} />
      <GestureDetector gesture={pan.gesture}>
        <Animated.View style={[styles.sheet, { maxHeight: winH * 0.88, paddingBottom: insets.bottom + 16 }, pan.sheetStyle]}>
          <View style={styles.handle} />
          <ScrollView showsVerticalScrollIndicator={false} bounces={false} contentContainerStyle={styles.scroll}>
            <Text style={[styles.eyebrow, { color: accent }]} maxFontSizeMultiplier={1.3}>{eyebrow}</Text>
            {!!prayer.forWhom && (
              <Text style={styles.forWhom} maxFontSizeMultiplier={1.3}>{t('prayerJournal.forWhom', { name: prayer.forWhom })}</Text>
            )}

            {answered && !thanks ? (
              <>
                {!!prayer.answerNote && <Text style={styles.serif} maxFontSizeMultiplier={1.3}>{prayer.answerNote}</Text>}
                {!!prayer.answerKind && (
                  <View style={[styles.kindPill, { borderColor: accent }]}>
                    <Text style={[styles.kindText, { color: accent }]} maxFontSizeMultiplier={1.3}>{t(KIND_KEY[prayer.answerKind])}</Text>
                  </View>
                )}
                <Text style={[styles.body, !!prayer.answerNote && styles.bodyQuiet]} maxFontSizeMultiplier={1.3}>{prayer.text}</Text>
              </>
            ) : thanks ? (
              <Text style={styles.serif} maxFontSizeMultiplier={1.3}>{prayer.text}</Text>
            ) : (
              <>
                <Text style={styles.body} maxFontSizeMultiplier={1.3}>{prayer.text}</Text>
                {entrusted && !!prayer.answerNote && <Text style={[styles.serif, styles.serifSmall]} maxFontSizeMultiplier={1.3}>{prayer.answerNote}</Text>}
              </>
            )}

            {!!prayer.verseRef && !!prayer.verseText && (
              <View style={styles.versePreview}>
                <Text style={styles.verseLabel} maxFontSizeMultiplier={1.3}>{t('prayerCompose.verse')}</Text>
                <Text style={styles.verseRef} maxFontSizeMultiplier={1.3}>{prayer.verseRef}</Text>
                <Text style={styles.verseText} maxFontSizeMultiplier={1.3}>{prayer.verseText}</Text>
              </View>
            )}

            <View style={styles.actions}>
              {praying && <Primary label={t('prayerDetail.answered')} onPress={onAnswered} color={ROSE} />}
              {praying && <Primary label={t('prayerDetail.entrust')} onPress={onEntrust} color={LAV} />}
              {answered && !thanks && <Secondary label={t('prayerDetail.editAnswer')} onPress={onEditAnswer} icon="edit-3" />}
              {(answered || entrusted) && !thanks && <Secondary label={t('prayerDetail.reopen')} onPress={onReopen} icon="refresh-cw" />}
              {(praying || entrusted || thanks) && <Secondary label={t('prayerDetail.edit')} onPress={onEdit} icon="edit-2" />}
              <TouchableOpacity onPress={confirmDelete} style={styles.delete} hitSlop={8} accessibilityRole="button">
                <Feather name="trash-2" size={15} color={TXTSUB} />
                <Text style={styles.deleteText} maxFontSizeMultiplier={1.2}>{t('prayerDetail.delete')}</Text>
              </TouchableOpacity>
            </View>
          </ScrollView>
        </Animated.View>
      </GestureDetector>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: { ...StyleSheet.absoluteFillObject, justifyContent: 'flex-end', zIndex: 120 },
  sheet: { backgroundColor: '#FFFFFF', borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingHorizontal: P, paddingTop: 14 },
  handle: { width: 50, height: 4.5, borderRadius: 3, backgroundColor: 'rgba(30,27,46,0.16)', alignSelf: 'center', marginTop: -7, marginBottom: 16 },
  scroll: { paddingBottom: 12 },
  eyebrow: { fontSize: 12.5, fontFamily: FONTS.latoBold, fontWeight: '700', letterSpacing: 0.8, textTransform: 'uppercase', marginBottom: 8 },
  forWhom: { fontSize: 14.5, fontFamily: FONTS.latoBold, fontWeight: '700', color: TXTSUB, marginBottom: 8 },
  serif: { fontSize: 20, lineHeight: 31, color: TXT, fontFamily: FONTS.merriweather, marginBottom: 12 },
  serifSmall: { fontSize: 17, lineHeight: 27, marginTop: 4 },
  kindPill: { alignSelf: 'flex-start', borderWidth: 1.5, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6, marginBottom: 12 },
  kindText: { fontSize: 13, fontFamily: FONTS.latoBold, fontWeight: '700', letterSpacing: 0.4 },
  body: { fontSize: 17.5, lineHeight: 28, color: TXT, marginBottom: 12 },
  bodyQuiet: { fontSize: 15.5, lineHeight: 24, color: TXTSUB },
  versePreview: { backgroundColor: 'rgba(230,63,105,0.06)', borderRadius: CARD_RADIUS, paddingVertical: 12, paddingHorizontal: 14, marginBottom: 6 },
  verseLabel: { fontSize: 12, fontFamily: FONTS.latoBold, fontWeight: '700', letterSpacing: 0.6, color: TXTSUB, textTransform: 'uppercase', marginBottom: 6 },
  verseRef: { fontSize: 12.5, fontWeight: '700', color: ROSE, letterSpacing: 1, textTransform: 'uppercase', marginBottom: 4 },
  verseText: { fontSize: 15.5, lineHeight: 24, color: TXT, fontFamily: FONTS.merriweather },
  actions: { marginTop: 16, gap: 10 },
  primary: { height: 50, borderRadius: BTN_RADIUS, alignItems: 'center', justifyContent: 'center' },
  primaryText: { color: '#FFFFFF', fontSize: 16, fontFamily: FONTS.latoBold, fontWeight: '700', letterSpacing: 0.4 },
  secondary: { height: 48, borderRadius: BTN_RADIUS, borderWidth: 1.5, borderColor: 'rgba(30,27,46,0.12)', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  secondaryText: { color: TXT, fontSize: 15.5, fontFamily: FONTS.latoBold, fontWeight: '700', letterSpacing: 0.3 },
  delete: { marginTop: 4, paddingVertical: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  deleteText: { color: TXTSUB, fontSize: 14.5, fontFamily: FONTS.latoBold, fontWeight: '700', letterSpacing: 0.3 },
});
