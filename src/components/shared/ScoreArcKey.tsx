import React, { useEffect, useId } from 'react';
import { View, Text, Image, StyleSheet } from 'react-native';
import Svg, { Path, Defs, LinearGradient, Stop, Line } from 'react-native-svg';
import Feather from '@expo/vector-icons/Feather';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedProps,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import {
  FONTS,
  GOLD,
  ROSE,
  SURFACE_WARM,
  TXT,
  TXTSUB,
  VERDICT_GREEN,
} from '../../constants/theme';
import { RollingNumber } from './CelebrationMotion';

const CLAY_KEY = require('../../../assets/clay/game-key.webp');

const AnimatedPath = Animated.createAnimatedComponent(Path);

interface Props {
  /** Final score percentage (0..100). */
  score: number;
  /** Passing score threshold (defaults to 80). */
  threshold?: number;
  /** Pill text below the golden key (e.g. "Level 2 Unlocked" or "Golden Key Earned"). */
  badgeLabel: string;
  /** Small uppercase label beneath the score number (e.g. "SCORE"). */
  scoreCaption: string;
  /** Threshold notch label (e.g. "80%"). */
  thresholdLabel?: string;
  /** Compact geometry for secondary surfaces like QuizReviewView. */
  compact?: boolean;
}

/**
 * 180-degree rose-to-gold score arc with 80% threshold notch, rolling score
 * readout, and sculpted soft-clay Golden Key floating directly on the surface
 * (no circular background behind the key, zero shadows/borders).
 *
 * Uses SharedValue + watchdog only (zero `entering=`) so it animates safely
 * inside `fullScreenModal` routes on both iOS and Android Fabric.
 */
export default function ScoreArcKey({
  score,
  threshold = 80,
  badgeLabel,
  scoreCaption,
  thresholdLabel = '80%',
  compact = false,
}: Props) {
  const reduceMotion = useReducedMotion();
  const clamped = Math.max(0, Math.min(100, Math.round(score)));
  const passed = clamped >= threshold;

  const svgW = compact ? 204 : 244;
  const svgH = compact ? 120 : 142;
  const cx = svgW / 2;
  const cy = compact ? 104 : 122;
  const r = compact ? 78 : 94;
  const strokeW = compact ? 12 : 14;
  const arcLen = Math.PI * r;

  // Semi-circle path from left (180 deg) over top to right (0 deg)
  const d = `M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`;

  // 80% notch coordinates along the upper semicircle
  const notchRatio = Math.max(0, Math.min(1, threshold / 100));
  const notchAngle = Math.PI * (1 - notchRatio);
  const nx1 = cx + (r - strokeW * 0.65) * Math.cos(notchAngle);
  const ny1 = cy - (r - strokeW * 0.65) * Math.sin(notchAngle);
  const nx2 = cx + (r + strokeW * 0.65) * Math.cos(notchAngle);
  const ny2 = cy - (r + strokeW * 0.65) * Math.sin(notchAngle);
  const labelX = cx + (r + strokeW + 14) * Math.cos(notchAngle);
  const labelY = cy - (r + strokeW + 10) * Math.sin(notchAngle);

  const progress = useSharedValue(reduceMotion ? clamped / 100 : 0);
  const keyScale = useSharedValue(reduceMotion ? 1 : 0.82);
  const keyRotate = useSharedValue(0);

  useEffect(() => {
    const target = clamped / 100;
    if (reduceMotion) {
      progress.value = target;
      keyScale.value = 1;
      keyRotate.value = 0;
      return undefined;
    }

    progress.value = 0;
    progress.value = withDelay(
      120,
      withTiming(target, { duration: 760, easing: Easing.out(Easing.cubic) }),
    );

    if (passed) {
      keyScale.value = 0.82;
      keyRotate.value = 0;
      keyScale.value = withDelay(
        520,
        withSequence(
          withSpring(1.1, { damping: 11, stiffness: 190 }),
          withSpring(1, { damping: 14, stiffness: 170 }),
        ),
      );
      keyRotate.value = withDelay(
        560,
        withSequence(
          withTiming(-14, { duration: 150, easing: Easing.out(Easing.quad) }),
          withTiming(16, { duration: 190, easing: Easing.inOut(Easing.quad) }),
          withTiming(0, { duration: 180, easing: Easing.out(Easing.cubic) }),
        ),
      );
    } else {
      keyScale.value = withDelay(280, withTiming(1, { duration: 300, easing: Easing.out(Easing.cubic) }));
      keyRotate.value = 0;
    }

    const wd = setTimeout(() => {
      progress.value = target;
      keyScale.value = 1;
      keyRotate.value = 0;
    }, 1350);

    return () => {
      clearTimeout(wd);
      cancelAnimation(progress);
      cancelAnimation(keyScale);
      cancelAnimation(keyRotate);
    };
  }, [clamped, passed, reduceMotion, progress, keyScale, keyRotate]);

  const arcProps = useAnimatedProps(() => ({
    strokeDashoffset: arcLen * (1 - progress.value),
  }));

  const keyStyle = useAnimatedStyle(() => ({
    transform: [
      { scale: keyScale.value },
      { rotate: `${keyRotate.value}deg` },
    ],
  }));

  const gradId = `scoreArcGrad_${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const keySize = compact ? 74 : 92;

  return (
    <View style={styles.wrap}>
      <View style={[styles.gaugeBox, { width: svgW, height: svgH }]}>
        <Svg width={svgW} height={svgH} viewBox={`0 0 ${svgW} ${svgH}`}>
          <Defs>
            <LinearGradient id={gradId} x1="0%" y1="100%" x2="100%" y2="0%">
              <Stop offset="0%" stopColor={ROSE} />
              <Stop offset="100%" stopColor={GOLD} />
            </LinearGradient>
          </Defs>
          <Path
            d={d}
            stroke="#EFE6E3"
            strokeWidth={strokeW}
            strokeLinecap="round"
            fill="none"
          />
          <AnimatedPath
            d={d}
            stroke={`url(#${gradId})`}
            strokeWidth={strokeW}
            strokeLinecap="round"
            fill="none"
            strokeDasharray={arcLen}
            animatedProps={arcProps}
          />
          <Line
            x1={nx1}
            y1={ny1}
            x2={nx2}
            y2={ny2}
            stroke={passed ? GOLD : '#C9B8B2'}
            strokeWidth={2.5}
            strokeLinecap="round"
          />
        </Svg>

        {/* Threshold marker label positioned beside the 80% notch */}
        <Text
          style={[
            styles.notchLabel,
            passed && styles.notchLabelPassed,
            {
              left: Math.min(svgW - 34, Math.max(0, labelX - 10)),
              top: Math.max(0, labelY - 8),
            },
          ]}
        >
          {thresholdLabel}
        </Text>

        {/* Rolling percentage centered inside the arch */}
        <View style={[styles.centerReadout, { bottom: compact ? 8 : 10 }]}>
          <RollingNumber
            value={clamped}
            from={0}
            suffix="%"
            delay={100}
            duration={760}
            style={[styles.scoreNum, compact && styles.scoreNumCompact]}
          />
          <Text style={styles.scoreCaption}>{scoreCaption}</Text>
        </View>
      </View>

      {/* Sculpted clay Golden Key floating directly on the screen background */}
      <Animated.View style={[styles.keyStage, compact && styles.keyStageCompact, keyStyle]}>
        <Image
          source={CLAY_KEY}
          style={[
            { width: keySize, height: keySize },
            !passed && styles.keyMuted,
          ]}
          resizeMode="contain"
          fadeDuration={0}
        />
      </Animated.View>

      {/* Flat status badge */}
      <View style={[styles.badge, passed ? styles.badgePassed : styles.badgeRetry]}>
        <Feather
          name={passed ? 'key' : 'lock'}
          size={14}
          color={passed ? VERDICT_GREEN : TXTSUB}
        />
        <Text
          style={[styles.badgeText, passed ? styles.badgeTextPassed : styles.badgeTextRetry]}
          numberOfLines={2}
        >
          {badgeLabel}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    width: '100%',
  },
  gaugeBox: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  notchLabel: {
    position: 'absolute',
    fontSize: 12,
    fontFamily: FONTS.latoBold,
    fontWeight: '700',
    color: TXTSUB,
  },
  notchLabelPassed: {
    color: '#B87A14',
  },
  centerReadout: {
    position: 'absolute',
    alignItems: 'center',
  },
  scoreNum: {
    fontSize: 42,
    lineHeight: 46,
    fontFamily: FONTS.loraBold,
    fontWeight: '600',
    color: TXT,
  },
  scoreNumCompact: {
    fontSize: 34,
    lineHeight: 38,
  },
  scoreCaption: {
    fontSize: 12,
    fontFamily: FONTS.latoBold,
    fontWeight: '700',
    color: TXTSUB,
    letterSpacing: 1.1,
    marginTop: 2,
  },
  keyStage: {
    marginTop: 4,
    marginBottom: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  keyStageCompact: {
    marginTop: 2,
    marginBottom: 6,
  },
  keyMuted: {
    opacity: 0.42,
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
  },
  badgePassed: {
    backgroundColor: '#E6F1E6',
  },
  badgeRetry: {
    backgroundColor: SURFACE_WARM,
  },
  badgeText: {
    fontSize: 14,
    fontFamily: FONTS.latoBold,
    fontWeight: '700',
    textAlign: 'center',
  },
  badgeTextPassed: {
    color: VERDICT_GREEN,
  },
  badgeTextRetry: {
    color: TXTSUB,
  },
});
