import React, { memo, useEffect, useId } from 'react';
import { Platform, View } from 'react-native';
import Svg, { Path, Defs, LinearGradient, Stop } from 'react-native-svg';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { useScreenActive } from '../../hooks/useScreenActive';

// Vector flame for the streak badge. Opt-in `animated` adds a gentle living
// breath/flicker on hero badges (home header streak chip, profile stat) while
// leaving 7-day strip instances 100% static so scrolling lists never stack
// background loops (docs/dev-guide.md §12).
interface Props {
  size?: number;
  opacity?: number;
  animated?: boolean;
}

function FireFlame({ size = 18, opacity = 1, animated = false }: Props) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const outerId = `flameOuter_${uid}`;
  const innerId = `flameInner_${uid}`;
  const reduceMotion = useReducedMotion();
  const screenActive = useScreenActive();
  // Android Vitals ANR/GPU fix: avoid standing dual-axis 60fps SVG gradient
  // transforms on permanently-mounted Home/Profile streak flames.
  const allowAnim = animated && Platform.OS !== 'android' && !reduceMotion;
  const running = allowAnim && screenActive;
  const breath = useSharedValue(1);
  const tilt = useSharedValue(0);

  useEffect(() => {
    if (!running) {
      cancelAnimation(breath);
      cancelAnimation(tilt);
      breath.value = 1;
      tilt.value = 0;
      return undefined;
    }
    breath.value = withRepeat(
      withSequence(
        withTiming(1.08, { duration: 780, easing: Easing.inOut(Easing.sin) }),
        withTiming(0.95, { duration: 680, easing: Easing.inOut(Easing.sin) }),
      ),
      -1,
      false,
    );
    tilt.value = withRepeat(
      withSequence(
        withTiming(-3.5, { duration: 920, easing: Easing.inOut(Easing.sin) }),
        withTiming(3.5, { duration: 920, easing: Easing.inOut(Easing.sin) }),
      ),
      -1,
      false,
    );
    return () => {
      cancelAnimation(breath);
      cancelAnimation(tilt);
    };
  }, [running, breath, tilt]);

  const animStyle = useAnimatedStyle(() => ({
    transform: [{ scaleY: breath.value }, { scaleX: 1 / Math.sqrt(breath.value) }, { rotate: `${tilt.value}deg` }],
  }));

  const svg = (
    <Svg viewBox="0 0 24 24" width={size} height={size}>
      <Defs>
        <LinearGradient id={outerId} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#FFB347" />
          <Stop offset="0.55" stopColor="#FF7A45" />
          <Stop offset="1" stopColor="#E0285A" />
        </LinearGradient>
        <LinearGradient id={innerId} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#FFE8A8" />
          <Stop offset="1" stopColor="#FFB347" />
        </LinearGradient>
      </Defs>
      <Path
        d="M12 2c1.4 3.1 3.9 4.4 4.3 7.2.5 3-1.5 4.6-1.5 4.6s1.7-.4 2.5-2c.9 1.5 1.3 3.2 1.1 4.8-.4 3.3-3.4 5.7-6.5 5.7-3.6 0-6.8-2.7-6.8-6.4 0-2.8 1.7-4.6 2.8-5.7C9.6 8.4 11 5.6 12 2z"
        fill={`url(#${outerId})`}
      />
      <Path
        d="M12.2 13c.6 1 1.4 1.7 1.4 3 0 1.5-1.1 2.6-2.6 2.6S8.4 17.5 8.4 16c0-1 .6-1.8 1.1-2.4.5.7 1 1 1.3.6.4-.6.6-1.4 1.4-1.2z"
        fill={`url(#${innerId})`}
      />
    </Svg>
  );

  if (!allowAnim) {
    return <View style={{ width: size, height: size, opacity }}>{svg}</View>;
  }

  return (
    <Animated.View style={[{ width: size, height: size, opacity }, animStyle]} pointerEvents="none">
      {svg}
    </Animated.View>
  );
}

export default memo(FireFlame);
