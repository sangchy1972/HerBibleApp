import React, { useEffect, useRef } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import Animated, {
  Easing, useSharedValue, useAnimatedStyle, withTiming, runOnJS,
} from 'react-native-reanimated';
import { Gesture } from 'react-native-gesture-handler';

// The app's bottom-sheet pan pattern — dim + slide-up, swipe-down dismiss.
// Extracted from ProfileScreen (2026-08-22) when its sheets started living on
// more than one screen; the mechanics are unchanged.

export const SHEET_OFFSET = 1000;

export function useSheetPan(onClose: () => void, visible: boolean) {
  const dragY = useSharedValue(SHEET_OFFSET);
  // Shared boolean (JS + worklet readable) so the enter watchdog never snaps
  // the sheet back open while the user is actively swiping it closed.
  const closing = useSharedValue(false);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  // The slide-IN is driven by this shared value too — NOT a reanimated
  // `entering` layout animation. A shared SlideInDown builder reused across
  // remounts intermittently failed to replay, leaving the sheet parked
  // off-screen under the backdrop (the "every-other-tap nothing appears" bug).
  // Driving translateY ourselves replays reliably every open, and a watchdog
  // snaps to 0 if UI-thread contention drops the enter timing inside a Modal.
  useEffect(() => {
    if (visible) {
      closing.value = false;
      dragY.value = SHEET_OFFSET;
      dragY.value = withTiming(0, { duration: 360, easing: Easing.out(Easing.cubic) });
      const wd = setTimeout(() => { if (!closing.value) dragY.value = 0; }, 700);
      return () => clearTimeout(wd);
    }
    closing.value = false;
    dragY.value = SHEET_OFFSET;          // park off-screen, ready for the next open
    return undefined;
  }, [visible, dragY, closing]);
  const closeNow = () => onCloseRef.current();
  const pan = Gesture.Pan()
    .activeOffsetY(12)
    .onUpdate((e) => {
      'worklet';
      if (e.translationY > 0) dragY.value = e.translationY;
    })
    .onEnd((e) => {
      'worklet';
      if (e.translationY > 120 || e.velocityY > 800) {
        closing.value = true;
        dragY.value = withTiming(SHEET_OFFSET, { duration: 280 }, (f) => { if (f) runOnJS(closeNow)(); });
      } else {
        dragY.value = withTiming(0, { duration: 240 });
      }
    });
  const sheetStyle = useAnimatedStyle(() => ({ transform: [{ translateY: dragY.value }] }));
  return { gesture: pan, sheetStyle };
}

// The dim fades in on a shared value — never `entering=`: this backdrop is
// hosted inside Modals too, where a dropped layout animation left the dismiss
// target at opacity 0 and untappable (dev-guide §2 rules 2–3). The tap target
// is a SIBLING of the animated dim, so it is hit-testable from the first
// frame whatever the animation does, and a watchdog snaps the dim in.
export function SheetBackdrop({ onClose }: { onClose: () => void }) {
  const dim = useSharedValue(0);
  useEffect(() => {
    dim.value = withTiming(1, { duration: 300, easing: Easing.out(Easing.quad) });
    const wd = setTimeout(() => { dim.value = 1; }, 450);
    return () => clearTimeout(wd);
  }, [dim]);
  const dimStyle = useAnimatedStyle(() => ({ opacity: dim.value }));
  return (
    <View style={StyleSheet.absoluteFillObject}>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFillObject, { backgroundColor: 'rgba(0,0,0,0.4)' }, dimStyle]} />
      <TouchableOpacity style={StyleSheet.absoluteFillObject} activeOpacity={1} onPress={onClose} />
    </View>
  );
}
