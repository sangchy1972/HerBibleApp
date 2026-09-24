import React, { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

// The app's confirmation toast — the dark translucent pill the Bible reader
// shows after "Note → Save" ("Saved"), lifted into a shared piece so the
// prayer flow's reflection sheet and the Profile editor give the same
// feedback (owner 2026-09-24: "Save did nothing"). Render it LAST in the
// screen root so it paints over every sheet; it is pointerEvents="none" and
// its fade rides a shared value, so it can never intercept a tap or be left
// stranded by a dropped `entering=` (dev-guide §2).

export function useToast(ms = 1600) {
  const [toast, setToast] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const show = useCallback((text: string) => {
    if (timer.current) clearTimeout(timer.current);
    setToast(text);
    timer.current = setTimeout(() => setToast(null), ms);
  }, [ms]);
  return { toast, show };
}

export default function SavedToast({ text, bottom }: { text: string | null; bottom: number }) {
  if (!text) return null;
  return <Pill text={text} bottom={bottom} />;
}

function Pill({ text, bottom }: { text: string; bottom: number }) {
  const o = useSharedValue(0);
  useEffect(() => {
    o.value = withTiming(1, { duration: 180 });
    return () => { cancelAnimation(o); };
  }, [o]);
  const st = useAnimatedStyle(() => ({ opacity: o.value, transform: [{ translateY: (1 - o.value) * 8 }] }));
  return (
    <Animated.View pointerEvents="none" style={[styles.toast, { bottom }, st]}>
      <Text style={styles.text}>{text}</Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  toast: {
    position: 'absolute',
    alignSelf: 'center',
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 22,
    backgroundColor: 'rgba(0,0,0,0.6)',
    zIndex: 400,
  },
  text: { color: '#FFFFFF', fontSize: 15, fontWeight: '600', letterSpacing: 0.3 },
});
