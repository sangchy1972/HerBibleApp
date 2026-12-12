import React, { useEffect } from 'react';
import { Platform, View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import Animated, {
  Easing, cancelAnimation, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming,
} from 'react-native-reanimated';
import { ROSE, TXT, TXTSUB, CARD_RADIUS, FONTS } from '../../constants/theme';
import { useScreenActive } from '../../hooks/useScreenActive';
import AnimatedIllustration from '../shared/AnimatedIllustration';
import FireFlame from '../shared/FireFlame';
import { usePrayer } from '../../state/PrayerContext';

// The home screen's week strip (owner 2026-08-22, replacing the Daily Rhythm
// bar wholesale): the current Sun–Sat week as DATE numbers, one glyph per day —
//   • both prayers done   → full flame,
//   • exactly one done    → the sapling, FROZEN on its final grown frame
//                           (LottieView progress={1}, no animation — per owner),
//   • today, nothing yet  → rose dashed ring,
//   • other empty days    → faint dashed ring (future days fainter still).
// Today's column sits on a soft rose pill, screenshot-2 style. No progress
// animation and no guide anchor of its own — the streak-star flight origin is
// the wrapper ref in PrayerScreen.
//
// Make-ups (owner 2026-09-13): the PAST days of this week are tappable —
// `onPressDay(ymd)` opens the make-up sheet, where a missed morning or night
// prayer for that date can still be prayed for credit. Today has the hero
// card, future days have nothing to fill, and last week is out of reach ("too
// far away" — owner), so only Sunday..yesterday respond. A past day with a
// gap keeps a faint ROSE ring rather than the grey one, so the strip hints at
// what can still be filled without shouting.
const SZ = 28;

function DashedRing({ color, width = 1.5, spin = false }: { color: string; width?: number; spin?: boolean }) {
  const reduceMotion = useReducedMotion();
  const screenActive = useScreenActive();
  // Android Vitals ANR fix: avoid standing infinite 60fps Reanimated Fabric
  // commits on permanently-mounted Home chrome (triggers continuous JNI / GC
  // & RenderThread pressure on 2–4GB devices).
  const allowSpin = spin && Platform.OS !== 'android' && !reduceMotion;
  const rot = useSharedValue(0);
  useEffect(() => {
    if (!allowSpin || !screenActive) {
      cancelAnimation(rot);
      return undefined;
    }
    rot.value = 0;
    rot.value = withRepeat(withTiming(360, { duration: 7500, easing: Easing.linear }), -1, false);
    return () => cancelAnimation(rot);
  }, [allowSpin, screenActive, rot]);
  const spinStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${rot.value}deg` }] }));
  const svg = (
    <Svg width={SZ} height={SZ} viewBox={`0 0 ${SZ} ${SZ}`}>
      <Circle
        cx={SZ / 2} cy={SZ / 2} r={SZ / 2 - 2}
        fill="none" stroke={color} strokeWidth={width}
        strokeDasharray="3 3" strokeLinecap="round"
      />
    </Svg>
  );
  if (!allowSpin) return svg;
  return <Animated.View style={spinStyle} pointerEvents="none">{svg}</Animated.View>;
}

const ymdOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export default function WeekFireStrip({ onPressDay }: { onPressDay?: (ymd: string) => void }) {
  const { recordOn } = usePrayer();

  // Current week, Sun → Sat — the same construction StreakDailyHost renders,
  // so the two surfaces can never disagree about which days are lit.
  const now = new Date();
  const todayIdx = now.getDay();
  const sunday = new Date(now);
  sunday.setDate(now.getDate() - todayIdx);

  return (
    <View style={styles.card}>
      {Array.from({ length: 7 }, (_, i) => {
        const d = new Date(sunday);
        d.setDate(sunday.getDate() + i);
        const rec = recordOn(ymdOf(d));
        const full = !!rec.m && !!rec.e;
        const half = !full && (!!rec.m || !!rec.e);
        const isToday = i === todayIdx;
        const isFuture = i > todayIdx;
        const isPast = i < todayIdx;
        const tappable = isPast && !!onPressDay;
        const ymd = ymdOf(d);
        return (
          <TouchableOpacity
            key={i}
            style={[styles.cell, isToday && styles.todayPill]}
            disabled={!tappable}
            activeOpacity={0.6}
            onPress={() => onPressDay?.(ymd)}
            accessibilityRole={tappable ? 'button' : undefined}
          >
            <Text style={[styles.date, { color: isToday ? TXT : TXTSUB }, isToday && styles.dateToday]}>
              {d.getDate()}
            </Text>
            <View style={styles.glyph}>
              {full ? (
                <FireFlame size={SZ} opacity={1} />
              ) : half ? (
                // Lightweight static gouache sprout (replaces a per-cell native LottieView
                // parser on the permanently-mounted Home strip).
                <AnimatedIllustration name="weekly_sprout" size={SZ + 4} paused />
              ) : isToday ? (
                <DashedRing color={ROSE} width={2.5} spin />
              ) : (
                <DashedRing color={isFuture ? 'rgba(30,27,46,0.12)' : tappable ? 'rgba(230,63,105,0.45)' : 'rgba(30,27,46,0.22)'} />
              )}
            </View>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: CARD_RADIUS,
    paddingVertical: 10,
    paddingHorizontal: 8,
    flexDirection: 'row',
  },
  cell: {
    flex: 1,
    alignItems: 'center',
    gap: 4,
    paddingVertical: 4,
    borderRadius: CARD_RADIUS - 4,
  },
  todayPill: { backgroundColor: 'rgba(230,63,105,0.08)' },
  date: {
    fontSize: 12,
    fontFamily: FONTS.latoBold,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  dateToday: { fontSize: 13 },
  glyph: { width: SZ, height: SZ, alignItems: 'center', justifyContent: 'center' },
  plant: { width: SZ + 4, height: SZ + 4 },
});
