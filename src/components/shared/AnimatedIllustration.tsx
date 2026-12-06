import React, { memo, useEffect } from 'react';
import { Image, StyleSheet, View, type ImageSourcePropType, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { useScreenActive } from '../../hooks/useScreenActive';

/**
 * Low-end-safe multi-layer GPU animated gouache illustrations (3.0s–3.6s loops).
 *
 * Why this never OOMs or drops frames on 2 GB Android phones:
 *   • Each illustration is only 2–4 static 384² WebP textures (~1.1–1.7 MB decoded GPU RAM
 *     vs 60–120 MB for a 120-frame GIF/animated WebP).
 *   • A SINGLE Reanimated `SharedValue` drives every layer purely on the native UI thread
 *     using GPU-only `transform` + `opacity` (zero JS bridge traffic, zero React re-renders).
 *   • Automatically cancels animation on unmount, pauses when the app enters background,
 *     and settles cleanly on the resting frame when OS Reduce Motion is enabled.
 */

export type IllustrationName =
  | 'plan_complete'
  | 'prayer_hands_star'
  | 'weekly_sprout'
  | 'streak_flame'
  | 'journal_empty'
  | 'onboarding_sunrise'
  | 'night_moon_lantern'
  | 'onboarding_welcome'
  | 'plans_rain_bud';

type MotionKind =
  | 'still'
  | 'wreath_sway'
  | 'rose_bloom'
  | 'rays_twinkle'
  | 'hand_left'
  | 'hand_right'
  | 'star_float'
  | 'sparkle_twinkle'
  | 'plant_breeze'
  | 'flame_dance'
  | 'flowers_sway'
  | 'sparks_rise'
  | 'gentle_float'
  | 'sun_rise'
  | 'cloud_left'
  | 'cloud_right'
  | 'petal_drift'
  | 'lantern_swing'
  | 'moon_bob'
  | 'rays_breathe'
  | 'dove_soar'
  | 'rain_fall'
  | 'bud_sway';

interface LayerSpec {
  source: ImageSourcePropType;
  /** Pivot in percentage of canvas [0..100, 0..100]. */
  pivot: readonly [number, number];
  motion: MotionKind;
}

interface IllustrationSpec {
  durationMs: number;
  layers: readonly LayerSpec[];
}

const ILLUSTRATIONS: Record<IllustrationName, IllustrationSpec> = {
  plan_complete: {
    durationMs: 3400,
    layers: [
      { source: require('../../../assets/illustrations/plan_complete/wreath.webp'), pivot: [50, 50], motion: 'wreath_sway' },
      { source: require('../../../assets/illustrations/plan_complete/rose.webp'),   pivot: [50, 50], motion: 'rose_bloom' },
      { source: require('../../../assets/illustrations/plan_complete/rays.webp'),   pivot: [50, 50], motion: 'rays_twinkle' },
    ],
  },
  prayer_hands_star: {
    durationMs: 3400,
    layers: [
      { source: require('../../../assets/illustrations/prayer_hands_star/hand_left.webp'),  pivot: [32, 84], motion: 'hand_left' },
      { source: require('../../../assets/illustrations/prayer_hands_star/hand_right.webp'), pivot: [68, 84], motion: 'hand_right' },
      { source: require('../../../assets/illustrations/prayer_hands_star/star.webp'),       pivot: [50, 38], motion: 'star_float' },
      { source: require('../../../assets/illustrations/prayer_hands_star/sparkles.webp'),   pivot: [50, 42], motion: 'sparkle_twinkle' },
    ],
  },
  weekly_sprout: {
    durationMs: 3400,
    layers: [
      // Plant rendered BEHIND hillock so bold ±10° breeze sway stays seamlessly planted!
      { source: require('../../../assets/illustrations/weekly_sprout/plant.webp'),   pivot: [45.8, 85.0], motion: 'plant_breeze' },
      { source: require('../../../assets/illustrations/weekly_sprout/hillock.webp'), pivot: [50, 88],     motion: 'still' },
    ],
  },
  streak_flame: {
    durationMs: 3000,
    layers: [
      // Flame rendered BEHIND flowers so vigorous flame dance never reveals a gap!
      { source: require('../../../assets/illustrations/streak_flame/flame.webp'),   pivot: [50, 82], motion: 'flame_dance' },
      { source: require('../../../assets/illustrations/streak_flame/flowers.webp'), pivot: [50, 82], motion: 'flowers_sway' },
      { source: require('../../../assets/illustrations/streak_flame/sparks.webp'),  pivot: [50, 40], motion: 'sparks_rise' },
    ],
  },
  journal_empty: {
    durationMs: 3600,
    layers: [
      { source: require('../../../assets/illustrations/journal_empty/journal.webp'),  pivot: [50, 56], motion: 'gentle_float' },
      { source: require('../../../assets/illustrations/journal_empty/sparkles.webp'), pivot: [50, 50], motion: 'sparkle_twinkle' },
    ],
  },
  onboarding_sunrise: {
    durationMs: 3600,
    layers: [
      // Full unbroken golden sun disc BEHIND both drifting pastel clouds!
      { source: require('../../../assets/illustrations/onboarding_sunrise/sun_rays.webp'),    pivot: [53.2, 58.8], motion: 'sun_rise' },
      { source: require('../../../assets/illustrations/onboarding_sunrise/cloud_left.webp'),  pivot: [32, 68],     motion: 'cloud_left' },
      { source: require('../../../assets/illustrations/onboarding_sunrise/cloud_right.webp'), pivot: [68, 72],     motion: 'cloud_right' },
      { source: require('../../../assets/illustrations/onboarding_sunrise/petal.webp'),       pivot: [82, 42],     motion: 'petal_drift' },
    ],
  },
  night_moon_lantern: {
    durationMs: 3600,
    layers: [
      // Hanging lantern cord extends behind moon tip so bold ±16° pendulum swing stays attached!
      { source: require('../../../assets/illustrations/night_moon_lantern/lantern.webp'),     pivot: [65.0, 19.1], motion: 'lantern_swing' },
      { source: require('../../../assets/illustrations/night_moon_lantern/moon_clouds.webp'), pivot: [46, 58],     motion: 'moon_bob' },
      { source: require('../../../assets/illustrations/night_moon_lantern/stars.webp'),       pivot: [50, 42],     motion: 'sparkle_twinkle' },
    ],
  },
  onboarding_welcome: {
    durationMs: 3600,
    layers: [
      { source: require('../../../assets/illustrations/onboarding_welcome/rays.webp'),  pivot: [48, 52], motion: 'rays_breathe' },
      { source: require('../../../assets/illustrations/onboarding_welcome/bible.webp'), pivot: [48, 66], motion: 'gentle_float' },
      { source: require('../../../assets/illustrations/onboarding_welcome/dove.webp'),  pivot: [70, 26], motion: 'dove_soar' },
    ],
  },
  plans_rain_bud: {
    durationMs: 3200,
    layers: [
      { source: require('../../../assets/illustrations/plans_rain_bud/cloud.webp'),    pivot: [50, 24],     motion: 'cloud_left' },
      { source: require('../../../assets/illustrations/plans_rain_bud/drops.webp'),    pivot: [50, 54],     motion: 'rain_fall' },
      { source: require('../../../assets/illustrations/plans_rain_bud/bud.webp'),      pivot: [49.5, 95.3], motion: 'bud_sway' },
      { source: require('../../../assets/illustrations/plans_rain_bud/sparkles.webp'), pivot: [52, 82],     motion: 'sparkle_twinkle' },
    ],
  },
};

const TWO_PI = Math.PI * 2;

function RigLayer({
  layer,
  size,
  phase,
}: {
  layer: LayerSpec;
  size: number;
  phase: SharedValue<number>;
}) {
  const ox = (layer.pivot[0] / 100 - 0.5) * size;
  const oy = (layer.pivot[1] / 100 - 0.5) * size;
  const k = size / 180; // proportional translation scaling for any rendered size
  const motion = layer.motion;

  const animStyle = useAnimatedStyle(() => {
    const p = phase.value;
    const s1 = Math.sin(p * TWO_PI);          // smooth -1..1 single wave
    const c1 = Math.cos(p * TWO_PI);          // smooth 1..-1..1 cosine wave
    const w01 = 0.5 - 0.5 * c1;               // smooth 0..1..0 breath wave
    const s2 = Math.sin(p * TWO_PI * 2);      // smooth 2x harmonic for lively organic fire

    let tx = 0;
    let ty = 0;
    let rot = 0;
    let sx = 1;
    let sy = 1;
    let opacity = 1;

    switch (motion) {
      case 'still':
        break;
      case 'wreath_sway':
        rot = s1 * 6.5;
        sx = 0.97 + w01 * 0.08;
        sy = sx;
        break;
      case 'rose_bloom':
        rot = -s1 * 3.8;
        sx = 0.93 + w01 * 0.19;
        sy = sx;
        break;
      case 'rays_twinkle':
        rot = s1 * 10;
        sx = 0.90 + w01 * 0.22;
        sy = sx;
        opacity = 0.45 + w01 * 0.55;
        break;
      case 'hand_left':
        rot = -w01 * 7.5;
        ty = -w01 * 4.5 * k;
        break;
      case 'hand_right':
        rot = w01 * 7.5;
        ty = -w01 * 4.5 * k;
        break;
      case 'star_float':
        ty = (3 - w01 * 17) * k;
        rot = s1 * 9.5;
        sx = 0.91 + w01 * 0.24;
        sy = sx;
        break;
      case 'sparkle_twinkle':
        ty = (4 - w01 * 12) * k;
        sx = 0.87 + w01 * 0.26;
        sy = sx;
        opacity = 0.26 + w01 * 0.74;
        break;
      case 'plant_breeze':
        rot = s1 * 9.5;
        sy = 0.96 + w01 * 0.10;
        sx = 1.0 - (sy - 1.0) * 0.35;
        break;
      case 'flame_dance':
        rot = s1 * 4.2 + s2 * 2.6;
        sy = 0.94 + w01 * 0.16 + s2 * 0.03;
        sx = 1.04 - w01 * 0.11 - s2 * 0.02;
        break;
      case 'flowers_sway':
        rot = s1 * 4.2;
        break;
      case 'sparks_rise': {
        // Continuous upward drift over 0..1 cycle with smooth fade-in & fade-out
        ty = (8 - p * 28) * k;
        sx = 0.88 + Math.sin(p * Math.PI) * 0.22;
        sy = sx;
        opacity = Math.sin(p * Math.PI);
        break;
      }
      case 'gentle_float':
        ty = (4 - w01 * 11) * k;
        rot = s1 * 3.0;
        break;
      case 'sun_rise':
        ty = (4 - w01 * 8) * k;
        sx = 0.97 + w01 * 0.06;
        sy = sx;
        break;
      case 'cloud_left':
        tx = s1 * 6.0 * k;
        ty = 0;
        break;
      case 'cloud_right':
        tx = -s1 * 6.0 * k;
        ty = 0;
        break;
      case 'petal_drift':
        tx = w01 * 11 * k;
        ty = (4 - w01 * 17) * k;
        rot = -14 + w01 * 32;
        break;
      case 'lantern_swing':
        rot = s1 * 16.5;
        break;
      case 'moon_bob':
        ty = (5 - w01 * 12) * k;
        rot = s1 * 3.0;
        break;
      case 'rays_breathe':
        sx = 0.91 + w01 * 0.20;
        sy = sx;
        opacity = 0.38 + w01 * 0.62;
        break;
      case 'dove_soar':
        tx = s1 * 9.5 * k;
        ty = (4 - w01 * 17) * k;
        rot = s1 * 8.0;
        break;
      case 'rain_fall': {
        // Continuous downward drizzle from cloud to rosebud
        ty = (-12 + p * 34) * k;
        opacity = Math.sin(p * Math.PI);
        break;
      }
      case 'bud_sway':
        rot = s1 * 9.0;
        sy = 0.95 + w01 * 0.11;
        break;
    }

    return {
      opacity,
      transform: [
        { translateX: tx + ox },
        { translateY: ty + oy },
        { rotate: `${rot}deg` },
        { scaleX: sx },
        { scaleY: sy },
        { translateX: -ox },
        { translateY: -oy },
      ],
    };
  });

  return (
    <Animated.View style={[StyleSheet.absoluteFillObject, animStyle]} pointerEvents="none">
      <Image
        source={layer.source}
        style={styles.img}
        resizeMode="contain"
        fadeDuration={0}
      />
    </Animated.View>
  );
}

function AnimatedIllustration({
  name,
  size = 180,
  paused = false,
  style,
}: {
  name: IllustrationName;
  size?: number;
  paused?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const spec = ILLUSTRATIONS[name];
  const reduceMotion = useReducedMotion();
  const screenActive = useScreenActive();
  const phase = useSharedValue(0);

  const running = !paused && !reduceMotion && screenActive;

  useEffect(() => {
    if (!running) {
      cancelAnimation(phase);
      phase.value = 0;
      return;
    }
    phase.value = 0;
    phase.value = withRepeat(
      withTiming(1, { duration: spec.durationMs, easing: Easing.linear }),
      -1,
      false,
    );
    return () => cancelAnimation(phase);
  }, [running, spec.durationMs, phase]);

  return (
    <View style={[{ width: size, height: size, overflow: 'visible' }, style]} pointerEvents="none">
      {spec.layers.map((layer, idx) => (
        <RigLayer key={`${name}-${idx}`} layer={layer} size={size} phase={phase} />
      ))}
    </View>
  );
}

export default memo(AnimatedIllustration);

const styles = StyleSheet.create({
  img: { width: '100%', height: '100%' },
});
