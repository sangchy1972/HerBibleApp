import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import Feather from '@expo/vector-icons/Feather';
import Animated from 'react-native-reanimated';
import { GestureDetector } from 'react-native-gesture-handler';
import { useSheetPan, SheetBackdrop } from '../shared/sheetPan';
import { ROSE, LAV, TXT, TXTSUB, P, FONTS, BTN_RADIUS } from '../../constants/theme';
import { usePrayer, type PrayerKind } from '../../state/PrayerContext';
import { useUILanguage } from '../../state/UILanguageContext';
import { localeFor } from '../../i18n/locale';
import { useT } from '../../i18n/useT';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

// The make-up sheet (owner 2026-09-13): opened by tapping a PAST day of the
// current week on the home week strip. The date is the title; under it, one
// row per slot — a green check + "Done" for a prayer she made, a rose "Pray
// now" pill for one she missed. Tapping a missed row hands the slot to
// PrayerFlow with that date, which records the completion ON that day. Rows
// that are done are inert (re-reading old days is what See Past Days is for).
// Standard sheet mechanics: dim + slide-up, swipe-down to dismiss (useSheetPan).
const GREEN = '#3FAE6A';

function ymdToDate(ymd: string): Date {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(y, m - 1, d);      // by parts — `new Date(str)` would read the bare date as UTC
}

export default function MakeupPrayerSheet({ ymd, onClose, onPick }: {
  ymd: string;
  onClose: () => void;
  onPick: (kind: PrayerKind) => void;
}) {
  const insets = useSafeAreaInsets();
  const t = useT();
  const { lang } = useUILanguage();
  const pan = useSheetPan(onClose, true);
  const rec = usePrayer().recordOn(ymd);
  const bothDone = rec.m && rec.e;
  const title = ymdToDate(ymd).toLocaleDateString(localeFor(lang), { weekday: 'long', month: 'short', day: 'numeric' });

  const row = (kind: PrayerKind, done: boolean, last: boolean) => {
    const morning = kind === 'morning';
    const tint = morning ? ROSE : LAV;
    return (
      <TouchableOpacity
        style={[styles.row, !last && styles.rowBorder]}
        activeOpacity={0.7}
        disabled={done}
        onPress={() => onPick(kind)}
        accessibilityRole="button"
        accessibilityState={{ disabled: done }}
      >
        <View style={[styles.icon, { backgroundColor: morning ? 'rgba(230,63,105,0.10)' : 'rgba(134,107,192,0.12)' }]}>
          <Feather name={morning ? 'sun' : 'moon'} size={18} color={tint} />
        </View>
        <Text style={styles.label}>{t(morning ? 'makeup.morning' : 'makeup.evening')}</Text>
        {done ? (
          <View style={styles.doneWrap}>
            <Feather name="check-circle" size={18} color={GREEN} />
            <Text style={styles.doneText}>{t('makeup.doneLabel')}</Text>
          </View>
        ) : (
          <View style={[styles.pill, { backgroundColor: tint }]}>
            <Text style={styles.pillText}>{t('makeup.pray')}</Text>
          </View>
        )}
      </TouchableOpacity>
    );
  };

  return (
    <View style={styles.overlay}>
      <SheetBackdrop onClose={onClose} />
      <GestureDetector gesture={pan.gesture}>
        <Animated.View style={[styles.sheet, { paddingBottom: insets.bottom + 36 }, pan.sheetStyle]}>
          <View style={styles.handle} />
          <Text style={styles.title}>{title}</Text>
          <Text style={styles.desc}>{t(bothDone ? 'makeup.allDone' : 'makeup.subtitle')}</Text>
          {row('morning', rec.m, false)}
          {row('evening', rec.e, true)}
        </Animated.View>
      </GestureDetector>
    </View>
  );
}

// Values mirror OverlayCardsSheet / the Profile sheet family so the sheet
// reads identical wherever it opens from.
const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'transparent',
    justifyContent: 'flex-end',
    zIndex: 50,
  },
  sheet: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingHorizontal: P,
    paddingTop: 14,
    paddingBottom: 36,
  },
  handle: {
    width: 50,
    height: 4.5,
    borderRadius: 3,
    backgroundColor: 'rgba(30,27,46,0.16)',
    alignSelf: 'center',
    marginTop: -7,
  },
  title: { fontSize: 20, fontWeight: '600', fontFamily: FONTS.loraBold, color: TXT, marginTop: 12, marginBottom: 6 },   // loraBold pairs with '600' (project rule)
  desc: { fontSize: 14, lineHeight: 20.5, color: TXTSUB, fontFamily: FONTS.lato, letterSpacing: 0.3, marginBottom: 6 },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 14, gap: 12 },
  rowBorder: { borderBottomWidth: 1, borderBottomColor: 'rgba(30,27,46,0.05)' },
  icon: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  label: { flex: 1, fontSize: 15.5, color: TXT, fontFamily: FONTS.lato, letterSpacing: 0.3 },
  doneWrap: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  doneText: { fontSize: 14, color: GREEN, fontWeight: '600' },
  pill: { height: 34, paddingHorizontal: 16, borderRadius: BTN_RADIUS, alignItems: 'center', justifyContent: 'center' },
  pillText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
});
