import React, { useEffect, useState } from 'react';
import { View, StyleSheet } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSpring } from 'react-native-reanimated';
import { ROSE, GREEN_DONE, INK_10 } from '../../constants/theme';
import type { SegmentState } from '../../state/quizSession';

function PopSegment({ left, width, color }: { left: number; width: number; color: string }) {
  const reduceMotion = useReducedMotion();
  const scaleX = useSharedValue(reduceMotion ? 1 : 0.15);
  useEffect(() => {
    if (reduceMotion) return;
    scaleX.value = 0.15;
    scaleX.value = withSpring(1, { damping: 12, stiffness: 260 });
  }, [reduceMotion, scaleX]);
  const animStyle = useAnimatedStyle(() => ({ transform: [{ scaleX: scaleX.value }] }));
  return (
    <Animated.View
      style={[
        styles.fill,
        { left, width, backgroundColor: color },
        animStyle,
      ]}
    />
  );
}

// The 5-segment quiz progress bar. Shared by the home card and the in-quiz
// header so the two can never drift.
//
// Geometry carried over from the retired home rhythm bar's track (height 6,
// 10% ink track, white full-height ticks at the 4 interior boundaries, fills with radius
// 0 so interior edges sit flush against the ticks instead of notching dark
// slivers beside every one).
//
// ⚠️ Segments are POSITIONAL and deliberately NOT packed left, unlike
// its packed fill (now in backup/2026-08-22-daily-rhythm-bar/). Those steps were order-agnostic
// so packing reads as progress; here segment k IS question k, and a wrong answer
// at position 2 must show red at position 2 with position 3 still empty. Don't
// "fix" this to match the other bar.

export default function QuizSegmentBar({
  segments, height = 6, style,
}: {
  segments: SegmentState[];
  height?: number;
  style?: object;
}) {
  // Until the first onLayout the fills render at width 0 rather than at a
  // guessed width — no flash of wrong geometry.
  const [trackW, setTrackW] = useState(0);
  const count = segments.length || 1;
  const segW = trackW > 0 ? trackW / count : 0;

  return (
    <View
      style={[styles.track, { height, borderRadius: height + 4 }, style]}
      onLayout={e => setTrackW(e.nativeEvent.layout.width)}
    >
      {segments.map((s, i) => (
        s === 'empty' ? null : (
          <PopSegment
            key={`${i}:${s}`}
            left={i * segW}
            width={segW}
            color={s === 'correct' ? GREEN_DONE : ROSE}
          />
        )
      ))}
      {/* Ticks last so they stay visible over the fills. */}
      {Array.from({ length: count - 1 }, (_, n) => (
        <View key={`t${n}`} style={[styles.tick, { left: `${((n + 1) * 100) / count}%` }]} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    backgroundColor: INK_10,
    overflow: 'hidden',
    position: 'relative',
    // NO `width: '100%'`. As a flex child the track already stretches, and the
    // explicit 100% was measured against the PARENT — so the quiz header's
    // `marginHorizontal: 20` pushed a full-parent-width bar 20 to the right and
    // ran it off the screen edge. Any caller adding a margin or a narrower width
    // would have hit the same thing.
  },
  fill: { position: 'absolute', top: 0, bottom: 0 },
  tick: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 3,
    backgroundColor: 'rgba(255,255,255,0.9)',
    borderRadius: 2,
  },
});
