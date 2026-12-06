import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  type LayoutChangeEvent,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  cancelAnimation,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import Feather from '@expo/vector-icons/Feather';
import {
  CARD_RADIUS,
  FONTS,
  ROSE,
  TXT,
  TXTSUB,
  VERDICT_GREEN,
} from '../../constants/theme';

const COLS = 8;
const ROWS = 6;
const TOTAL_CELLS = COLS * ROWS;
const REVEAL_THRESHOLD = 0.45;
const BRUSH_RADIUS_CELLS = 1.45;

// Soft tilted coordinates for the 6 worry phrases across the foil layer.
const WORRY_LAYOUT: readonly { top: `${number}%`; left: `${number}%`; rotate: string }[] = [
  { top: '24%', left: '7%', rotate: '-5deg' },
  { top: '26%', left: '54%', rotate: '4deg' },
  { top: '47%', left: '12%', rotate: '3deg' },
  { top: '49%', left: '52%', rotate: '-4deg' },
  { top: '69%', left: '9%', rotate: '-3deg' },
  { top: '71%', left: '53%', rotate: '5deg' },
];

interface Props {
  worries: readonly string[];
  verse: string;
  refLabel: string;
  promiseLabel: string;
  foilHeading: string;
  foilHint: string;
  clearingLabel: string;
  revealedLabel: string;
  tapRevealLabel: string;
  resetLabel: string;
  revealed: boolean;
  onRevealed: () => void;
  onReset?: () => void;
  onScrubChange?: (active: boolean) => void;
}

/**
 * Tactile flat scratch-off worry release card.
 *
 * Uses an 8x6 (48-cell) GPU-light grid mask driven by Gesture.Pan so rubbing
 * with a finger clears the warm champagne-peach foil smoothly at 60fps even on
 * 2 GB Android phones, revealing God's Promise underneath. Zero shadows, zero
 * borders, zero emojis.
 */
export default function ScratchReleaseCard({
  worries,
  verse,
  refLabel,
  promiseLabel,
  foilHeading,
  foilHint,
  clearingLabel,
  revealedLabel,
  tapRevealLabel,
  resetLabel,
  revealed,
  onRevealed,
  onReset,
  onScrubChange,
}: Props) {
  const reduceMotion = useReducedMotion();
  const [size, setSize] = useState({ w: 0, h: 0 });
  const clearedRef = useRef<Uint8Array>(new Uint8Array(TOTAL_CELLS));
  const [clearedBits, setClearedBits] = useState<number[]>(() => new Array(TOTAL_CELLS).fill(0));
  const [clearedCount, setClearedCount] = useState(0);
  const revealedRef = useRef(revealed);
  revealedRef.current = revealed;

  const foilOpacity = useSharedValue(revealed ? 0 : 1);

  useEffect(() => {
    if (revealed) {
      foilOpacity.value = reduceMotion
        ? 0
        : withTiming(0, { duration: 320, easing: Easing.out(Easing.cubic) });
    } else {
      foilOpacity.value = 1;
    }
    return () => cancelAnimation(foilOpacity);
  }, [revealed, reduceMotion, foilOpacity]);

  const handleLayout = useCallback((e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (width > 0 && height > 0) {
      setSize(prev => (prev.w === width && prev.h === height ? prev : { w: width, h: height }));
    }
  }, []);

  const brushAt = useCallback((x: number, y: number) => {
    if (revealedRef.current || size.w <= 0 || size.h <= 0) return;
    const cx = (x / size.w) * COLS;
    const cy = (y / size.h) * ROWS;
    const arr = clearedRef.current;
    let changed = false;
    let total = 0;

    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const idx = r * COLS + c;
        if (arr[idx] === 1) {
          total++;
          continue;
        }
        const dx = c + 0.5 - cx;
        const dy = r + 0.5 - cy;
        if (dx * dx + dy * dy <= BRUSH_RADIUS_CELLS * BRUSH_RADIUS_CELLS) {
          arr[idx] = 1;
          changed = true;
          total++;
        }
      }
    }

    if (!changed) return;
    setClearedCount(total);
    setClearedBits(Array.from(arr));

    if (total / TOTAL_CELLS >= REVEAL_THRESHOLD && !revealedRef.current) {
      revealedRef.current = true;
      onRevealed();
    }
  }, [size.w, size.h, onRevealed]);

  const handleQuickReveal = useCallback(() => {
    if (revealedRef.current) return;
    clearedRef.current.fill(1);
    setClearedCount(TOTAL_CELLS);
    setClearedBits(new Array(TOTAL_CELLS).fill(1));
    revealedRef.current = true;
    onRevealed();
  }, [onRevealed]);

  const handleReset = useCallback(() => {
    clearedRef.current = new Uint8Array(TOTAL_CELLS);
    setClearedCount(0);
    setClearedBits(new Array(TOTAL_CELLS).fill(0));
    revealedRef.current = false;
    foilOpacity.value = 1;
    onReset?.();
  }, [foilOpacity, onReset]);

  const notifyScrub = useCallback((active: boolean) => {
    onScrubChange?.(active);
  }, [onScrubChange]);

  const gesture = useMemo(() => {
    const pan = Gesture.Pan()
      .enabled(!revealed)
      .minDistance(0)
      .shouldCancelWhenOutside(false)
      .onBegin(e => {
        runOnJS(notifyScrub)(true);
        runOnJS(brushAt)(e.x, e.y);
      })
      .onUpdate(e => {
        runOnJS(brushAt)(e.x, e.y);
      })
      .onFinalize(() => {
        runOnJS(notifyScrub)(false);
      });
    const tap = Gesture.Tap()
      .enabled(!revealed)
      .onEnd(e => {
        runOnJS(brushAt)(e.x, e.y);
      });
    return Gesture.Simultaneous(pan, tap);
  }, [revealed, brushAt, notifyScrub]);

  const foilStyle = useAnimatedStyle(() => ({
    opacity: foilOpacity.value,
  }));

  const clearPct = Math.min(100, Math.round((clearedCount / TOTAL_CELLS) * 100));
  const labelFade = Math.max(0, 1 - (clearedCount / TOTAL_CELLS) * 1.9);

  return (
    <View style={styles.wrap}>
      <GestureDetector gesture={gesture}>
        <View style={styles.card} onLayout={handleLayout}>
          {/* Bottom layer: God's Promise on crisp flat white */}
          <View style={styles.promiseLayer}>
            <View style={styles.promisePill}>
              <Text style={styles.promisePillText}>{promiseLabel}</Text>
            </View>
            <Text style={styles.verseText}>{verse}</Text>
            <Text style={styles.refText}>— {refLabel}</Text>
          </View>

          {/* Top layer: Champagne-peach worry foil that brushes away cell-by-cell */}
          <Animated.View
            style={[styles.foilLayer, foilStyle]}
            pointerEvents={revealed ? 'none' : 'auto'}
          >
            <View style={styles.grid}>
              {Array.from({ length: ROWS }).map((_, r) => (
                <View key={r} style={styles.gridRow}>
                  {Array.from({ length: COLS }).map((__, c) => {
                    const cleared = clearedBits[r * COLS + c] === 1;
                    return (
                      <View
                        key={c}
                        style={[styles.cell, cleared && styles.cellCleared]}
                      />
                    );
                  })}
                </View>
              ))}
            </View>

            {/* Soft worry words floating over the foil */}
            <View
              style={[styles.worryOverlay, { opacity: labelFade }]}
              pointerEvents="none"
            >
              <Text style={styles.foilHeading}>{foilHeading}</Text>
              {worries.slice(0, 6).map((w, idx) => {
                const pos = WORRY_LAYOUT[idx] ?? WORRY_LAYOUT[0];
                return (
                  <Text
                    key={idx}
                    numberOfLines={1}
                    style={[
                      styles.worryWord,
                      {
                        top: pos.top,
                        left: pos.left,
                        transform: [{ rotate: pos.rotate }],
                      },
                    ]}
                  >
                    {w}
                  </Text>
                );
              })}
              <View style={styles.foilHintPill}>
                <Feather name="feather" size={13} color="#7D5A50" />
                <Text style={styles.foilHintText}>{foilHint}</Text>
              </View>
            </View>
          </Animated.View>
        </View>
      </GestureDetector>

      {/* Clean single-language status bar below the card */}
      <View style={styles.statusRow}>
        <View style={styles.statusLeft}>
          <Feather
            name={revealed ? 'check-circle' : 'sun'}
            size={15}
            color={revealed ? VERDICT_GREEN : ROSE}
          />
          <Text
            style={[styles.statusText, revealed && styles.statusTextDone]}
            numberOfLines={2}
          >
            {revealed ? revealedLabel : clearingLabel}
          </Text>
        </View>

        {revealed ? (
          <TouchableOpacity onPress={handleReset} hitSlop={10} activeOpacity={0.75}>
            <Text style={styles.actionLink}>{resetLabel}</Text>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity onPress={handleQuickReveal} hitSlop={10} activeOpacity={0.75}>
            <Text style={styles.actionLink}>
              {clearPct > 0 ? `${clearPct}% · ${tapRevealLabel}` : tapRevealLabel}
            </Text>
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    width: '100%',
  },
  card: {
    width: '100%',
    minHeight: 236,
    borderRadius: CARD_RADIUS,
    backgroundColor: '#FFFFFF',
    overflow: 'hidden',
    justifyContent: 'center',
  },
  promiseLayer: {
    paddingHorizontal: 22,
    paddingVertical: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  promisePill: {
    backgroundColor: '#FCEBF0',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
    marginBottom: 14,
  },
  promisePillText: {
    fontSize: 12,
    fontFamily: FONTS.latoBold,
    fontWeight: '700',
    color: ROSE,
    letterSpacing: 0.7,
  },
  verseText: {
    fontSize: 18,
    lineHeight: 29,
    fontFamily: FONTS.merriweather,
    color: TXT,
    textAlign: 'center',
  },
  refText: {
    fontSize: 14.5,
    fontFamily: FONTS.latoBold,
    fontWeight: '700',
    color: ROSE,
    marginTop: 14,
    textAlign: 'center',
  },
  foilLayer: {
    ...StyleSheet.absoluteFillObject,
  },
  grid: {
    flex: 1,
  },
  gridRow: {
    flex: 1,
    flexDirection: 'row',
  },
  cell: {
    flex: 1,
    backgroundColor: '#F2DDD6',
  },
  cellCleared: {
    backgroundColor: 'transparent',
  },
  worryOverlay: {
    ...StyleSheet.absoluteFillObject,
    paddingHorizontal: 16,
    paddingVertical: 16,
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  foilHeading: {
    fontSize: 12,
    fontFamily: FONTS.latoBold,
    fontWeight: '700',
    color: '#7D5A50',
    letterSpacing: 1.1,
  },
  worryWord: {
    position: 'absolute',
    maxWidth: '44%',
    fontSize: 14.5,
    fontFamily: FONTS.loraBold,
    fontWeight: '600',
    color: '#8E6B62',
  },
  foilHintPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FAF1EE',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  foilHintText: {
    fontSize: 12.5,
    fontFamily: FONTS.latoBold,
    fontWeight: '700',
    color: '#7D5A50',
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginTop: 12,
    paddingHorizontal: 2,
  },
  statusLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  statusText: {
    flex: 1,
    fontSize: 14,
    fontFamily: FONTS.lato,
    color: TXTSUB,
    lineHeight: 20,
  },
  statusTextDone: {
    color: VERDICT_GREEN,
    fontFamily: FONTS.latoBold,
    fontWeight: '700',
  },
  actionLink: {
    fontSize: 13.5,
    fontFamily: FONTS.latoBold,
    fontWeight: '700',
    color: ROSE,
  },
});
