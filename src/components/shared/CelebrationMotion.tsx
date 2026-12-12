import React, { useEffect, useMemo, useState } from 'react';
import { Platform, View, StyleSheet, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import LottieView from 'lottie-react-native';
import { GOLD, ROSE } from '../../constants/theme';
import { useScreenActive } from '../../hooks/useScreenActive';
export { STREAK_MILESTONES, isStreakMilestone } from '../../constants/streakMilestones';

const LOTTIE_CONFETTI = require('../../../assets/lottie/confetti.json');

const RESTING_STYLE = { opacity: 1 } as const;

/**
 * Android- & iOS-safe staggered spring entrance (replaces Android-dead
 * `safeEntering` on celebration & milestone screens). Hands back a plain
 * resting style once settled + watchdog failsafe.
 */
export function StaggerReveal({
  children,
  delay = 0,
  distance = 22,
  scaleFrom = 0.94,
  spring = false,
  duration = 420,
  style,
}: {
  children: React.ReactNode;
  delay?: number;
  distance?: number;
  scaleFrom?: number;
  spring?: boolean;
  duration?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const reduceMotion = useReducedMotion();
  const opacity = useSharedValue(reduceMotion ? 1 : 0);
  const translateY = useSharedValue(reduceMotion ? 0 : distance);
  const scale = useSharedValue(reduceMotion ? 1 : scaleFrom);
  const [settled, setSettled] = useState(reduceMotion);

  useEffect(() => {
    if (reduceMotion) return undefined;
    let live = true;
    const settle = () => {
      if (!live) return;
      live = false;
      cancelAnimation(opacity);
      cancelAnimation(translateY);
      cancelAnimation(scale);
      opacity.value = 1;
      translateY.value = 0;
      scale.value = 1;
      setSettled(true);
    };
    const ease = Easing.out(Easing.cubic);
    if (spring) {
      translateY.value = withDelay(delay, withSpring(0, { damping: 14, stiffness: 165, mass: 0.9 }));
      scale.value = withDelay(delay, withSpring(1, { damping: 12, stiffness: 180, mass: 0.85 }));
    } else {
      translateY.value = withDelay(delay, withTiming(0, { duration, easing: ease }));
      scale.value = withDelay(delay, withTiming(1, { duration, easing: Easing.out(Easing.back(1.35)) }));
    }
    opacity.value = withDelay(
      delay,
      withTiming(1, { duration: Math.min(duration, 360), easing: ease }, (finished) => {
        if (finished && !spring) runOnJS(settle)();
      }),
    );
    const watchdog = setTimeout(settle, delay + (spring ? 720 : duration) + 320);
    return () => {
      clearTimeout(watchdog);
      live = false;
      cancelAnimation(opacity);
      cancelAnimation(translateY);
      cancelAnimation(scale);
    };
    // Mount-only by design; remount via `key` to replay.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const animStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateY: translateY.value }, { scale: scale.value }] as const,
  }));

  return (
    <Animated.View style={[style, settled ? RESTING_STYLE : animStyle]}>
      {children}
    </Animated.View>
  );
}

// ── Radial Sparkle + Twin Shockwave Burst ────────────────────────────────────
const BURST_ANGLES_12 = Array.from({ length: 12 }, (_, i) => (i * Math.PI * 2) / 12);
const BURST_ANGLES_8 = Array.from({ length: 8 }, (_, i) => (i * Math.PI * 2) / 8 + Math.PI / 8);

function BurstParticle({
  angle,
  dist,
  size,
  color,
  diamond,
  progress,
}: {
  angle: number;
  dist: number;
  size: number;
  color: string;
  diamond: boolean;
  progress: SharedValue<number>;
}) {
  const dx = Math.cos(angle) * dist;
  const dy = Math.sin(angle) * dist;
  const style = useAnimatedStyle(() => {
    const p = progress.value;
    const op = p < 0.15 ? p / 0.15 : Math.max(0, 1 - (p - 0.15) / 0.85);
    const sc = p < 0.25 ? 0.4 + (p / 0.25) * 0.95 : Math.max(0.15, 1.35 - p * 1.15);
    return {
      opacity: op,
      transform: [
        { translateX: dx * p },
        { translateY: dy * p },
        { scale: sc },
        { rotate: `${(diamond ? 45 : 0) + p * 70}deg` },
      ] as const,
    };
  });
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        {
          position: 'absolute',
          width: size,
          height: size,
          borderRadius: diamond ? 2 : size / 2,
          backgroundColor: color,
        },
        style,
      ]}
    />
  );
}

/**
 * Explosive radial burst of particles + twin expanding shockwave rings.
 * Trigger either by mounting with `triggerKey > 0` or incrementing `triggerKey`.
 */
export function SparkBurst({
  triggerKey = 1,
  color = ROSE,
  secondaryColor = GOLD,
  size = 160,
  compact = false,
  delay = 0,
  style,
}: {
  triggerKey?: number;
  color?: string;
  secondaryColor?: string;
  size?: number;
  compact?: boolean;
  delay?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const reduceMotion = useReducedMotion();
  const p = useSharedValue(0);
  const ring1 = useSharedValue(0);
  const ring2 = useSharedValue(0);

  useEffect(() => {
    if (reduceMotion || triggerKey <= 0) return undefined;
    p.value = 0;
    ring1.value = 0;
    ring2.value = 0;
    const dur = compact ? 520 : 760;
    p.value = withDelay(delay, withTiming(1, { duration: dur, easing: Easing.out(Easing.cubic) }));
    ring1.value = withDelay(delay, withTiming(1, { duration: dur * 0.85, easing: Easing.out(Easing.quad) }));
    ring2.value = withDelay(delay + 95, withTiming(1, { duration: dur * 0.9, easing: Easing.out(Easing.quad) }));
    return () => {
      cancelAnimation(p);
      cancelAnimation(ring1);
      cancelAnimation(ring2);
    };
  }, [triggerKey, delay, compact, reduceMotion, p, ring1, ring2]);

  const ring1Style = useAnimatedStyle(() => ({
    opacity: ring1.value === 0 ? 0 : Math.max(0, 0.72 * (1 - ring1.value)),
    transform: [{ scale: 0.32 + ring1.value * 1.15 }],
  }));
  const ring2Style = useAnimatedStyle(() => ({
    opacity: ring2.value === 0 ? 0 : Math.max(0, 0.5 * (1 - ring2.value)),
    transform: [{ scale: 0.35 + ring2.value * 1.4 }],
  }));

  if (reduceMotion || triggerKey <= 0) return null;

  const angles = compact ? BURST_ANGLES_8 : BURST_ANGLES_12;
  const radius = size * 0.48;
  const ringDim = size * 0.72;

  return (
    <View
      pointerEvents="none"
      style={[{ alignItems: 'center', justifyContent: 'center' }, style]}
    >
      <View
        pointerEvents="none"
        style={{
          width: size,
          height: size,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Animated.View
          pointerEvents="none"
          style={[
            {
              position: 'absolute',
              width: ringDim,
              height: ringDim,
              borderRadius: ringDim / 2,
              borderWidth: compact ? 2 : 3,
              borderColor: color,
            },
            ring1Style,
          ]}
        />
        {!compact && (
          <Animated.View
            pointerEvents="none"
            style={[
              {
                position: 'absolute',
                width: ringDim,
                height: ringDim,
                borderRadius: ringDim / 2,
                borderWidth: 2,
                borderColor: secondaryColor,
              },
              ring2Style,
            ]}
          />
        )}
        {angles.map((angle, i) => (
          <BurstParticle
            key={i}
            angle={angle}
            dist={radius * (i % 2 === 0 ? 1 : 0.76)}
            size={compact ? (i % 2 === 0 ? 6 : 4.5) : (i % 2 === 0 ? 9 : 6.5)}
            color={i % 3 === 0 ? color : i % 3 === 1 ? secondaryColor : '#FFFFFF'}
            diamond={i % 2 === 0}
            progress={p}
          />
        ))}
      </View>
    </View>
  );
}

/** Convenience radial heart/save burst positioned centered over an icon. */
export function HeartPopEffect({
  triggerKey,
  color = ROSE,
  secondaryColor = GOLD,
  size = 64,
}: {
  triggerKey: number;
  color?: string;
  secondaryColor?: string;
  size?: number;
}) {
  return (
    <SparkBurst
      triggerKey={triggerKey}
      color={color}
      secondaryColor={secondaryColor}
      size={size}
      compact
      style={styles.centerOverlay}
    />
  );
}

// ── Rotating Milestone Sunburst Rays + Warm Breathing Halo ──────────────────
const RAY_DEGREES = Array.from({ length: 10 }, (_, i) => i * 36);

export function MilestoneRays({
  size = 240,
  color = GOLD,
  haloColor = 'rgba(240, 179, 58, 0.18)',
  style,
}: {
  size?: number;
  color?: string;
  haloColor?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const reduceMotion = useReducedMotion();
  const screenActive = useScreenActive();
  const rot = useSharedValue(0);
  const pulse = useSharedValue(0.95);
  const fade = useSharedValue(reduceMotion ? 1 : 0);

  useEffect(() => {
    if (reduceMotion || !screenActive) {
      cancelAnimation(fade);
      cancelAnimation(rot);
      cancelAnimation(pulse);
      if (reduceMotion) fade.value = 1;
      return undefined;
    }
    fade.value = withTiming(1, { duration: 480, easing: Easing.out(Easing.quad) });
    rot.value = withRepeat(
      withTiming(360, { duration: 18000, easing: Easing.linear }),
      -1,
      false,
    );
    pulse.value = withRepeat(
      withSequence(
        withTiming(1.08, { duration: 1400, easing: Easing.inOut(Easing.sin) }),
        withTiming(0.94, { duration: 1400, easing: Easing.inOut(Easing.sin) }),
      ),
      -1,
      false,
    );
    return () => {
      cancelAnimation(fade);
      cancelAnimation(rot);
      cancelAnimation(pulse);
    };
  }, [reduceMotion, screenActive, fade, rot, pulse]);

  const raysStyle = useAnimatedStyle(() => ({
    opacity: fade.value,
    transform: [{ rotate: `${rot.value}deg` }],
  }));
  const haloStyle = useAnimatedStyle(() => ({
    opacity: fade.value,
    transform: [{ scale: pulse.value }],
  }));

  const beamW = Math.max(8, size * 0.065);
  const beamH = size * 0.46;

  return (
    <View
      pointerEvents="none"
      style={[{ alignItems: 'center', justifyContent: 'center' }, style]}
    >
      <View
        pointerEvents="none"
        style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}
      >
        <Animated.View
          pointerEvents="none"
          style={[
            {
              position: 'absolute',
              width: size * 0.68,
              height: size * 0.68,
              borderRadius: (size * 0.68) / 2,
              backgroundColor: haloColor,
            },
            haloStyle,
          ]}
        />
        <Animated.View
          pointerEvents="none"
          style={[
            { width: size, height: size, alignItems: 'center', justifyContent: 'center' },
            raysStyle,
          ]}
        >
          {RAY_DEGREES.map(deg => (
            <View
              key={deg}
              style={{
                position: 'absolute',
                width: beamW,
                height: beamH,
                borderRadius: beamW / 2,
                backgroundColor: color,
                opacity: 0.16,
                transform: [{ rotate: `${deg}deg` }, { translateY: -beamH * 0.56 }],
              }}
            />
          ))}
        </Animated.View>
      </View>
    </View>
  );
}

// ── Rolling Count-Up Number with Elastic Landing Punch ──────────────────────
export function RollingNumber({
  value,
  from = 0,
  duration = 680,
  delay = 140,
  prefix = '',
  suffix = '',
  style,
  popOnLand = true,
}: {
  value: number;
  from?: number;
  duration?: number;
  delay?: number;
  prefix?: string;
  suffix?: string;
  style?: StyleProp<TextStyle>;
  popOnLand?: boolean;
}) {
  const reduceMotion = useReducedMotion();
  const [shown, setShown] = useState(reduceMotion ? value : from);
  const scale = useSharedValue(1);

  useEffect(() => {
    if (reduceMotion) {
      setShown(value);
      return undefined;
    }
    let raf = 0;
    let cancelled = false;
    setShown(from);
    const startTimer = setTimeout(() => {
      const start = Date.now();
      const tick = () => {
        if (cancelled) return;
        const elapsed = Date.now() - start;
        const t = Math.min(1, elapsed / Math.max(1, duration));
        const eased = 1 - (1 - t) ** 3;
        const next = Math.round(from + (value - from) * eased);
        setShown(next);
        if (t < 1) {
          raf = requestAnimationFrame(tick);
        } else if (popOnLand) {
          scale.value = withSequence(
            withSpring(1.22, { damping: 9, stiffness: 280 }),
            withSpring(1, { damping: 12, stiffness: 220 }),
          );
        }
      };
      raf = requestAnimationFrame(tick);
    }, delay);

    return () => {
      cancelled = true;
      clearTimeout(startTimer);
      if (raf) cancelAnimationFrame(raf);
      cancelAnimation(scale);
    };
  }, [value, from, duration, delay, popOnLand, reduceMotion, scale]);

  const animStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  return (
    <Animated.Text style={[style, animStyle]}>
      {prefix}{shown}{suffix}
    </Animated.Text>
  );
}

// ── Animated Shimmering Progress Bar ────────────────────────────────────────
export function AnimatedProgressBar({
  pct,
  prevPct = 0,
  delay = 180,
  duration = 820,
  color = ROSE,
  trackColor = 'rgba(30,27,46,0.08)',
  height = 8,
  shimmer = true,
  style,
}: {
  pct: number;
  prevPct?: number;
  delay?: number;
  duration?: number;
  color?: string;
  trackColor?: string;
  height?: number;
  shimmer?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const reduceMotion = useReducedMotion();
  const screenActive = useScreenActive();
  const clamped = Math.max(0, Math.min(100, pct));
  const clampedPrev = Math.max(0, Math.min(100, prevPct));
  const fill = useSharedValue(reduceMotion ? clamped : clampedPrev);
  const shine = useSharedValue(-1);
  const [trackW, setTrackW] = useState(0);

  useEffect(() => {
    if (reduceMotion) {
      fill.value = clamped;
      return undefined;
    }
    fill.value = clampedPrev;
    fill.value = withDelay(
      delay,
      withTiming(clamped, { duration, easing: Easing.out(Easing.cubic) }),
    );
    if (shimmer && clamped > 0 && screenActive) {
      shine.value = -1;
      const sweep = withTiming(2, { duration: 750, easing: Easing.inOut(Easing.quad) });
      shine.value = withDelay(
        delay + Math.round(duration * 0.72),
        clamped >= 100 && Platform.OS !== 'android'
          ? withRepeat(withSequence(sweep, withDelay(1800, withTiming(-1, { duration: 0 }))), -1, false)
          : sweep,
      );
    } else {
      cancelAnimation(shine);
      shine.value = -1;
    }
    return () => {
      cancelAnimation(fill);
      cancelAnimation(shine);
    };
  }, [clamped, clampedPrev, delay, duration, shimmer, reduceMotion, screenActive, fill, shine]);

  const fillStyle = useAnimatedStyle(() => ({
    width: `${fill.value}%`,
  }));

  const shineStyle = useAnimatedStyle(() => ({
    opacity: shine.value > -0.9 && shine.value < 1.9 ? 0.55 : 0,
    transform: [{ translateX: shine.value * Math.max(120, trackW) }],
  }));

  return (
    <View
      onLayout={e => setTrackW(e.nativeEvent.layout.width)}
      style={[
        {
          height,
          borderRadius: height / 2,
          backgroundColor: trackColor,
          overflow: 'hidden',
        },
        style,
      ]}
    >
      <Animated.View
        style={[
          {
            height: '100%',
            borderRadius: height / 2,
            backgroundColor: color,
            overflow: 'hidden',
          },
          fillStyle,
        ]}
      >
        {shimmer && !reduceMotion && (
          <Animated.View
            pointerEvents="none"
            style={[
              {
                position: 'absolute',
                top: 0,
                bottom: 0,
                width: 44,
                backgroundColor: 'rgba(255,255,255,0.55)',
                transform: [{ skewX: '-22deg' }],
              },
              shineStyle,
            ]}
          />
        )}
      </Animated.View>
    </View>
  );
}

// ── Tactile Pop & Shake Hook (Buttons, Options, Chips, Cards) ───────────────
export function usePopShake() {
  const reduceMotion = useReducedMotion();
  const scale = useSharedValue(1);
  const tx = useSharedValue(0);

  useEffect(() => () => {
    cancelAnimation(scale);
    cancelAnimation(tx);
  }, [scale, tx]);

  const triggerPop = React.useCallback((peak = 1.1) => {
    if (reduceMotion) return;
    scale.value = withSequence(
      withSpring(peak, { damping: 8, stiffness: 360 }),
      withSpring(1, { damping: 11, stiffness: 260 }),
    );
  }, [reduceMotion, scale]);

  const triggerShake = React.useCallback((amp = 9) => {
    if (reduceMotion) return;
    tx.value = withSequence(
      withTiming(-amp, { duration: 48 }),
      withTiming(amp, { duration: 54 }),
      withTiming(-amp * 0.65, { duration: 54 }),
      withTiming(amp * 0.65, { duration: 54 }),
      withTiming(-amp * 0.3, { duration: 48 }),
      withTiming(0, { duration: 48 }),
    );
  }, [reduceMotion, tx]);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: tx.value }, { scale: scale.value }] as const,
  }));

  return useMemo(() => ({ animatedStyle, triggerPop, triggerShake }), [animatedStyle, triggerPop, triggerShake]);
}

/**
 * Unified full-bleed celebratory confetti burst (`assets/lottie/confetti.json`).
 * Honours OS reduce-motion and stays strictly `pointerEvents="none"` so it
 * never blocks taps or overlaps foreground typography.
 */
export function CelebrationConfetti({ active = true }: { active?: boolean }) {
  const reduceMotion = useReducedMotion();
  if (!active || reduceMotion) return null;
  return (
    <View style={StyleSheet.absoluteFillObject} pointerEvents="none">
      <LottieView
        source={LOTTIE_CONFETTI}
        autoPlay
        loop={false}
        style={StyleSheet.absoluteFillObject}
      />
    </View>
  );
}

/**
 * Spring-landing stage for a physical hexagonal enamel badge or milestone icon.
 * Replaces flat pink/gold gradient circles across settlement screens.
 */
export function CelebrationBadgeHero({
  children,
  size = 152,
  delay = 40,
}: {
  children: React.ReactNode;
  size?: number;
  delay?: number;
}) {
  return (
    <StaggerReveal
      delay={delay}
      distance={14}
      scaleFrom={0.72}
      spring
      style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}
    >
      {children}
    </StaggerReveal>
  );
}

const styles = StyleSheet.create({
  centerOverlay: {
    position: 'absolute',
    alignSelf: 'center',
  },
});
