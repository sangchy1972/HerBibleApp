import React, { useEffect, useState } from 'react';
import type { LayoutChangeEvent, StyleProp, ViewStyle } from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withTiming,
  withDelay,
  cancelAnimation,
  runOnJS,
  Easing,
  useReducedMotion,
} from 'react-native-reanimated';

// Content fade-in for a page whose body arrives after a fetch (TouchPoints:
// topic page, question page) or lands whole on mount (the topics list). The
// body rises 10 px and fades over 320 ms — "text drifts in" (owner 2026-09-12),
// nothing more. Remount with `key` to play it again for a new page.
//
// Built the way every entrance in this app is built (§12 playbook): shared
// values + withTiming on opacity/translateY — non-layout props the UI thread
// applies directly — NEVER `entering`, which is a layout animation and the
// #1 Android crash source here. One-shot like useTabFocusEntrance: the moment
// the timing finishes (or the watchdog fires) the animated style is dropped
// for a plain one, handing the view back to RN so hit-testing can never sit
// on a stale frame. Honours the OS reduce-motion setting by skipping the
// motion entirely.
const DURATION_MS = 320;
const DISTANCE = 10;
const SETTLE_SLACK_MS = 400;
const RESTING_STYLE = { opacity: 1 } as const;

export default function ContentFadeIn({ children, style, delay = 0, onLayout }: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  delay?: number;
  /** Forwarded to the wrapper, so a scroll-to-block that reads `layout.y`
   *  still measures against the scroll content (False Friends card). */
  onLayout?: (e: LayoutChangeEvent) => void;
}) {
  const reduceMotion = useReducedMotion();
  const opacity = useSharedValue(reduceMotion ? 1 : 0);
  const translateY = useSharedValue(reduceMotion ? 0 : DISTANCE);
  const [settled, setSettled] = useState(reduceMotion);

  useEffect(() => {
    if (reduceMotion) return undefined;
    let live = true;
    const settle = () => {
      if (!live) return;
      live = false;
      cancelAnimation(opacity);
      cancelAnimation(translateY);
      opacity.value = 1;
      translateY.value = 0;
      setSettled(true);
    };
    const easing = Easing.out(Easing.cubic);
    translateY.value = withDelay(delay, withTiming(0, { duration: DURATION_MS, easing }));
    opacity.value = withDelay(delay, withTiming(1, { duration: DURATION_MS, easing }, (finished) => {
      if (finished) runOnJS(settle)();
    }));
    // Watchdog: a dropped completion callback must never leave the body owned
    // by Reanimated (or half-transparent).
    const watchdog = setTimeout(settle, delay + DURATION_MS + SETTLE_SLACK_MS);
    return () => {
      clearTimeout(watchdog);
      live = false;
      cancelAnimation(opacity);
      cancelAnimation(translateY);
    };
    // Mount-only by design — a new page remounts via `key`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const animStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateY: translateY.value }],
  }));

  return (
    <Animated.View style={[style, settled ? RESTING_STYLE : animStyle]} onLayout={onLayout}>
      {children}
    </Animated.View>
  );
}
