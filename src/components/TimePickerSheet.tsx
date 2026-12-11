import React, { useEffect, useRef, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet, BackHandler } from 'react-native';
import { useSheetSurface } from '../state/promptSurface';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, {
  Easing, useSharedValue, useAnimatedStyle, withTiming,
} from 'react-native-reanimated';
import { ROSE, TXT, TXTSUB, P } from '../constants/theme';
import { useT } from '../i18n/useT';

const ITEM_H = 44;
// Entrance travel — generous; it only has to start off-screen.
const SHEET_TRAVEL = 900;
const VISIBLE = 5;

function ScrollWheel<T>({ values, value, onChange, format }: {
  values: T[];
  value: T;
  onChange: (v: T) => void;
  format?: (v: T) => string;
}) {
  const idx = Math.max(0, values.indexOf(value));
  const padding = ((VISIBLE - 1) / 2) * ITEM_H;
  const scrollRef = useRef<ScrollView>(null);
  const didInitialScrollRef = useRef(false);

  // Android ignores ScrollView `contentOffset` on mount — imperatively align
  // the wheel on layout and whenever the bounded value index changes externally.
  useEffect(() => {
    if (!didInitialScrollRef.current) return;
    scrollRef.current?.scrollTo({ y: idx * ITEM_H, animated: false });
  }, [idx, values.length]);

  const handleEnd = (e: { nativeEvent: { contentOffset: { y: number } } }) => {
    const y = e.nativeEvent.contentOffset.y;
    const newIdx = Math.max(0, Math.min(values.length - 1, Math.round(y / ITEM_H)));
    if (newIdx !== idx) onChange(values[newIdx]);
  };
  return (
    <View style={{ flex: 1, height: ITEM_H * VISIBLE }}>
      <View pointerEvents="none" style={styles.wheelHighlight} />
      <ScrollView
        ref={scrollRef}
        showsVerticalScrollIndicator={false}
        snapToInterval={ITEM_H}
        decelerationRate="fast"
        contentContainerStyle={{ paddingTop: padding, paddingBottom: padding }}
        contentOffset={{ x: 0, y: idx * ITEM_H }}
        onLayout={() => {
          if (!didInitialScrollRef.current) {
            didInitialScrollRef.current = true;
            scrollRef.current?.scrollTo({ y: idx * ITEM_H, animated: false });
          }
        }}
        onMomentumScrollEnd={handleEnd}
        onScrollEndDrag={(e) => {
          const vy = e.nativeEvent.velocity?.y ?? 0;
          if (Math.abs(vy) < 0.05) handleEnd(e);
        }}
      >
        {values.map((v, i) => (
          <View key={i} style={styles.item}>
            <Text style={[styles.itemText, i === idx ? styles.active : styles.inactive]}>
              {format ? format(v) : String(v)}
            </Text>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

interface Props {
  initialHour: number;
  initialMinute: number;
  title?: string;
  /** Inclusive hour bounds. The evening prayer window opens at 18:00, so
   *  evening/night reminder pickers pass minHour 18 and morning ones
   *  maxHour 17 — the wheel simply doesn't offer out-of-window hours. */
  minHour?: number;
  maxHour?: number;
  onConfirm: (hour: number, minute: number) => void;
  onClose: () => void;
}

export default function TimePickerSheet({ initialHour, initialMinute, title, minHour = 0, maxHour = 23, onConfirm, onClose }: Props) {
  // These sheets live INSIDE their screen, but the root-mounted nudges are later
  // siblings of the navigator — so a nudge's zIndex 60 beats this sheet's 200 and
  // would land on top, orphaning it behind a second scrim. Claiming the surface
  // holds every blocking prompt back for as long as this is mounted.
  useSheetSurface(true);
  const t = useT();
  const insets = useSafeAreaInsets();
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onCloseRef.current();
      return true;
    });
    return () => sub.remove();
  }, []);
  const [hour, setHour] = useState(() => Math.min(maxHour, Math.max(minHour, initialHour)));
  const [minute, setMinute] = useState(initialMinute);
  useEffect(() => {
    setHour(h => Math.min(maxHour, Math.max(minHour, h)));
  }, [minHour, maxHour]);
  // Both current callers (NotificationsScreen, PrayerFlow) pass a title;
  // this fallback keeps the prop optional without forcing every future
  // caller to invent one. English-only is acceptable for the unused default.
  const displayTitle = title ?? 'Pick a time';

  // Shared values + watchdog, NOT `entering=` (dev-guide §2 rule 2). This sheet is
  // mounted inside an RN <Modal> by OnboardingFlow, where layout animations are
  // unreliable on the new architecture — and a dropped one here left an alpha-1
  // colourless absolute-fill root in a native window with the sheet off-screen and
  // the only dismiss target inside an opacity-0 subtree: dead to touch, during
  // onboarding, with nothing visible to explain it. It also now holds
  // useSheetSurface(true), so a stranded mount pins the global sheetDepth.
  const dim = useSharedValue(0);
  const ty = useSharedValue(SHEET_TRAVEL);
  useEffect(() => {
    dim.value = withTiming(1, { duration: 300 });
    ty.value = withTiming(0, { duration: 420, easing: Easing.out(Easing.cubic) });
    const wd = setTimeout(() => { dim.value = 1; ty.value = 0; }, 900);
    return () => clearTimeout(wd);
  }, [dim, ty]);
  const dimStyle = useAnimatedStyle(() => ({ opacity: dim.value }));
  const sheetStyle = useAnimatedStyle(() => ({ transform: [{ translateY: ty.value }] }));

  const hours = Array.from({ length: maxHour - minHour + 1 }, (_, i) => minHour + i);
  const minutes = Array.from({ length: 60 }, (_, i) => i);
  const pad = (n: number) => String(n).padStart(2, '0');

  return (
    // box-none: the root must never capture on its own (§2 rule 1). The dismiss
    // target below is a real child and carries the dim itself, so it stays
    // hit-testable even if the fade is dropped.
    <View style={styles.overlay} pointerEvents="box-none">
      <Animated.View
        pointerEvents="none"
        style={[StyleSheet.absoluteFillObject, { backgroundColor: 'rgba(0,0,0,0.45)' }, dimStyle]}
      />
      <TouchableOpacity style={StyleSheet.absoluteFillObject} activeOpacity={1} onPress={onClose} />
      <Animated.View
        style={[styles.sheet, sheetStyle, { paddingBottom: Math.max(insets.bottom, 12) + 16 }]}
      >
        <View style={styles.handle} />
        <Text style={styles.title}>{displayTitle}</Text>
        <View style={styles.wheelRow}>
          <ScrollWheel values={hours} value={hour} onChange={setHour} format={pad} />
          <Text style={styles.colon}>:</Text>
          <ScrollWheel values={minutes} value={minute} onChange={setMinute} format={pad} />
        </View>
        <View style={styles.btnRow}>
          <TouchableOpacity onPress={onClose} style={styles.btnBack} activeOpacity={0.85}>
            <Text style={[styles.btnText, { color: TXTSUB }]}>{t('common.cancel')}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => onConfirm(hour, minute)}
            style={[styles.btnConfirm, { backgroundColor: ROSE }]}
            activeOpacity={0.85}
          >
            <Text style={[styles.btnText, { color: '#FFFFFF', fontWeight: '700' }]}>{t('common.save')}</Text>
          </TouchableOpacity>
        </View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: { ...StyleSheet.absoluteFillObject, justifyContent: 'flex-end', zIndex: 200 },
  sheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingHorizontal: P + 4,
    paddingTop: 14,
  },
  handle: {
    width: 40, height: 5, borderRadius: 3,
    backgroundColor: 'rgba(30,27,46,0.16)',
    alignSelf: 'center', marginBottom: 18,
  },
  title: { fontSize: 18, fontWeight: '700', color: TXT, marginBottom: 16 },
  wheelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginBottom: 18,
  },
  wheelHighlight: {
    position: 'absolute',
    top: 88, left: 0, right: 0,
    height: ITEM_H,
    borderTopWidth: 1, borderBottomWidth: 1,
    borderColor: 'rgba(30,27,46,0.10)',
    zIndex: 1,
  },
  item: { height: ITEM_H, alignItems: 'center', justifyContent: 'center' },
  itemText: { fontSize: 17 },
  active: { fontSize: 22, fontWeight: '700', color: TXT },
  inactive: { color: 'rgba(30,27,46,0.30)' },
  colon: { fontSize: 22, fontWeight: '700', color: TXT },
  btnRow: { flexDirection: 'row', gap: 11 },
  btnBack: {
    flex: 1, paddingVertical: 15,
    backgroundColor: 'rgba(30,27,46,0.05)',
    borderRadius: 24, alignItems: 'center',
  },
  btnConfirm: {
    flex: 2, paddingVertical: 15,
    borderRadius: 24, alignItems: 'center',
  },
  btnText: { fontSize: 15, fontWeight: '600' },
});
