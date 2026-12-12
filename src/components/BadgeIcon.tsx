import React, { memo, useEffect, useId } from 'react';
import { Platform, View, Text, Image, StyleSheet } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Polygon, Defs, LinearGradient as SvgGrad, Stop } from 'react-native-svg';
import Animated, {
  useSharedValue, useAnimatedStyle, withRepeat, withSequence, withTiming, withDelay, Easing, cancelAnimation, useReducedMotion,
} from 'react-native-reanimated';
import Feather from '@expo/vector-icons/Feather';
import type { BadgeRarity } from '../constants/achievements';
import { BADGE_IMAGES } from '../constants/badgeImages';
import { useBadges } from '../state/BadgesContext';
import { useScreenActive } from '../hooks/useScreenActive';
import { GREEN_DONE, BG } from '../constants/theme';

// Per-rarity palette. The placeholder now renders as a filled medallion
// (two-stop gradient bg + white glyph + thin highlight ring at the top),
// so each tier reads as an intentional design rather than a "missing
// image" fallback. Tone choices:
//   • common    — warm sand → caramel (humble, grounded)
//   • rare      — sky → ocean (fresh, hopeful)
//   • epic      — lilac → plum (reflective, mystical)
//   • legendary — gold → bronze (celebratory, the brightest tier)
// Once a PNG override is registered for a badge, the PNG fully replaces
// this medallion — these gradients are only seen on un-arted badges.
const RARITY: Record<BadgeRarity, { grad: [string, string]; ring: string }> = {
  common:    { grad: ['#D9BB91', '#9E7A52'], ring: 'rgba(255,255,255,0.45)' },
  rare:      { grad: ['#7AB6E0', '#3B6DA0'], ring: 'rgba(255,255,255,0.50)' },
  epic:      { grad: ['#B79CE4', '#6F4AB0'], ring: 'rgba(255,255,255,0.50)' },
  legendary: { grad: ['#F2C661', '#B57215'], ring: 'rgba(255,255,255,0.55)' },
};

// Metallic gloss that sweeps diagonally across a badge on a ~3s loop: a bright
// tilted band travels from the top-left off-screen to the bottom-right, then
// rests off-screen until the period completes. A small random phase per badge
// staggers the wall so they don't all flash in unison (also spreads GPU load).
// Clipped to the badge bounds via the parent's overflow:hidden + borderRadius.
const SWEEP_MS = 1050;
const REST_MS = 1950;   // SWEEP + REST ≈ 3s period, per spec
function BadgeShine({ size, radius }: { size: number; radius: number }) {
  const reduceMotion = useReducedMotion();
  const screenActive = useScreenActive();
  const p = useSharedValue(0);
  useEffect(() => {
    if (reduceMotion || !screenActive) {
      cancelAnimation(p);
      p.value = 0;
      return;
    }
    const phase = Math.random() * (SWEEP_MS + REST_MS);
    const sweepOnce = withSequence(
      withTiming(1, { duration: SWEEP_MS, easing: Easing.inOut(Easing.quad) }),
      withTiming(1, { duration: REST_MS }),   // hold off-screen (the pause)
      withTiming(0, { duration: 0 }),           // instant reset
    );
    // On Android, run a single gentle metallic glint per focus instead of
    // keeping 20-40 simultaneous infinite LinearGradient loops active on the
    // badge wall (causes GPU/GC ANRs on 2-4GB devices).
    p.value = withDelay(
      phase,
      Platform.OS === 'android' ? sweepOnce : withRepeat(sweepOnce, -1, false),
    );
    return () => cancelAnimation(p);
  }, [p, reduceMotion, screenActive]);

  const bandW = size * 0.42;
  const anim = useAnimatedStyle(() => ({
    transform: [
      { translateX: -bandW * 1.7 + p.value * (size + bandW * 3.4) },
      { rotate: '20deg' },
    ],
  }));

  if (reduceMotion) return null;

  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFillObject, { borderRadius: radius, overflow: 'hidden' }]}>
      <Animated.View style={[{ position: 'absolute', top: -size * 0.6, height: size * 2.2, width: bandW }, anim]}>
        <LinearGradient
          colors={['rgba(255,255,255,0)', 'rgba(255,255,255,0.12)', 'rgba(255,255,255,0.62)', 'rgba(255,255,255,0.12)', 'rgba(255,255,255,0)']}
          locations={[0, 0.36, 0.5, 0.64, 1]}
          start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}
          style={{ flex: 1 }}
        />
      </Animated.View>
    </View>
  );
}

interface Props {
  /** Achievement id. Used to look up a PNG override in BADGE_IMAGES. */
  id?: string;
  /** Feather glyph rendered inside the placeholder when no PNG exists. */
  iconKey: string;
  rarity: BadgeRarity;
  /** Outer width/height in px. Default 88. */
  size?: number;
  /** Desaturate / fade for unearned badges. */
  locked?: boolean;
  /** ×N pill for repeat earns. Hidden when 1 or undefined. */
  count?: number;
  /** Small numeric label inside the placeholder (e.g. "7", "30%"). PNG path ignores this. */
  label?: string | null;
  /** Earned but not yet looked at — draws the green NEW pill. */
  isNew?: boolean;
  /** Localized ribbon text. Passed in so this component stays i18n-free. */
  newLabel?: string;
  /** The metallic sheen loop. Off for historical/list renders (the journey
   *  timeline can show up to 10 badges at once — ten standing UI-thread
   *  animation loops on a screen that stays mounted is GPU budget spent on
   *  a record, not a reward). */
  shine?: boolean;
}

function BadgeIcon({
  id, iconKey, rarity, size = 88, locked = false, count = 1, label = null,
  isNew = false, newLabel = 'NEW', shine = true,
}: Props) {
  // Art source, in priority order: a bundled override (BADGE_IMAGES, normally
  // empty — the binary ships art-free) → the CDN-cached PNG on disk → none,
  // in which case the gradient medallion placeholder renders.
  const { badgeUri } = useBadges();
  const bundled = id ? BADGE_IMAGES[id] : undefined;
  const remoteUri = id ? badgeUri(id) : null;
  const source = bundled ?? (remoteUri ? { uri: remoteUri } : undefined);
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const bgGradId = `hexBg-${uid}`;
  const brassGradId = `hexBrass-${uid}`;
  const palette = RARITY[rarity];
  const iconName = (iconKey as keyof typeof Feather.glyphMap) in Feather.glyphMap
    ? (iconKey as keyof typeof Feather.glyphMap)
    : 'star';

  return (
    <View style={[styles.wrap, { width: size, height: size }]}>
      {source ? (
        // Locked rendering: 0.55 opacity (was 0.4 — a flat 0.4 multiplier
        // crushed pastel-palette badges like Anniversary Blessing or
        // Fifty Lights below the readability threshold while leaving
        // gold/saturated badges still legible. 0.55 keeps the "dimmed"
        // semantic clearly distinct from the earned 1.0 state and treats
        // every palette consistently). The `desaturate` overlay layers a
        // soft warm-white wash that further unifies the locked treatment
        // across hue families without killing the badge's identity.
        <View style={[styles.png, { width: size, height: size }]}>
          <Image
            source={source}
            style={{ width: size, height: size, opacity: locked ? 0.55 : 1 }}
            resizeMode="contain"
            fadeDuration={0}
          />
          {locked && (
            <View
              pointerEvents="none"
              style={[styles.lockedWash, { width: size, height: size }]}
            />
          )}
        </View>
      ) : (
        // Physical hexagonal brushed-brass & cloisonné enamel fallback —
        // matches assets/badges/*.png geometry instead of a flat glossy circle.
        <View style={[styles.placeholder, { width: size, height: size }]}>
          <Svg width={size} height={size} viewBox="0 0 100 100" style={StyleSheet.absoluteFillObject}>
            <Defs>
              <SvgGrad id={bgGradId} x1="0" y1="0" x2="0.4" y2="1">
                <Stop offset="0%" stopColor={locked ? '#DDD9D5' : palette.grad[0]} />
                <Stop offset="100%" stopColor={locked ? '#A7A09C' : palette.grad[1]} />
              </SvgGrad>
              <SvgGrad id={brassGradId} x1="0" y1="0" x2="1" y2="1">
                <Stop offset="0%" stopColor={locked ? '#C8C3BE' : '#DFC278'} />
                <Stop offset="50%" stopColor={locked ? '#9A9490' : '#A98944'} />
                <Stop offset="100%" stopColor={locked ? '#B8B3AE' : '#D4B56A'} />
              </SvgGrad>
            </Defs>
            <Polygon
              points="50,3 93,27 93,73 50,97 7,73 7,27"
              fill={`url(#${bgGradId})`}
              stroke={`url(#${brassGradId})`}
              strokeWidth="4.5"
              strokeLinejoin="round"
            />
            <Polygon
              points="50,9 87,30 87,70 50,91 13,70 13,30"
              fill="none"
              stroke={locked ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.38)'}
              strokeWidth="1.2"
              strokeLinejoin="round"
            />
          </Svg>
          <Feather
            name={iconName}
            size={Math.round(size * 0.42)}
            color={locked ? 'rgba(255,255,255,0.58)' : '#FFFDF9'}
            style={{ marginBottom: label ? 2 : 0 }}
          />
          {label ? (
            <Text
              style={[
                styles.label,
                { color: '#FFFDF9', opacity: locked ? 0.58 : 1, fontSize: Math.max(10, size * 0.13) },
              ]}
              numberOfLines={1}
            >
              {label}
            </Text>
          ) : null}
        </View>
      )}
      {/* Metallic diagonal sheen — earned badges only (a shine on a dimmed,
          unearned badge reads as broken). Clipped to a rounded square for the
          PNG art, to a circle for the medallion placeholder. */}
      {!locked && shine && <BadgeShine size={size} radius={source ? size * 0.2 : size / 2} />}
      {count > 1 ? (
        <View style={styles.countBadge}>
          <Text style={styles.countText}>×{count}</Text>
        </View>
      ) : null}
      {/* NEW ribbon — top-LEFT on purpose. Top-right is the ×N count pill, and
          the two collide on exactly the badges most likely to show both at once
          (repeatables like prayer.streak3 re-award and are therefore new again).
          `wrap` has no overflow:hidden, so the -4 overhang is safe. */}
      {isNew ? (
        <View pointerEvents="none" style={styles.newBadge}>
          <Text style={styles.newText} numberOfLines={1} maxFontSizeMultiplier={1.2}>
            {newLabel}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', justifyContent: 'center', position: 'relative' },
  png: { position: 'relative' },
  // Faint warm-white film over locked badges. Sits on top of the dimmed
  // image and pushes every palette toward a uniform "unowned" feel —
  // pastels don't disappear, saturated badges don't dominate.
  lockedWash: {
    position: 'absolute',
    top: 0, left: 0,
    backgroundColor: 'rgba(251,247,246,0.35)',
  },
  placeholder: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    // Subtle drop shadow lifts the medallion off the page so the
    // collection grid reads as physical chips rather than flat dots.
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.18,
    shadowRadius: 4,
    elevation: 3,
  },
  label: { fontWeight: '800', marginTop: 2, letterSpacing: 0.5, textShadowColor: 'rgba(0,0,0,0.25)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 2 },
  countBadge: {
    position: 'absolute',
    top: 0,
    right: -2,
    backgroundColor: 'rgba(196,140,90,0.95)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 10,
    minWidth: 24,
    alignItems: 'center',
  },
  countText: { color: '#fff', fontSize: 12, fontWeight: '800', letterSpacing: 0.3 },
  // Solid green pill, white text. Radius is half the height so the ends are
  // true semicircles at any font scale — a fixed radius would square off the
  // caps once accessibility text grew the pill.
  newBadge: {
    position: 'absolute',
    top: -2,
    left: -4,
    backgroundColor: GREEN_DONE,
    paddingHorizontal: 7,
    paddingVertical: 2.5,
    borderRadius: 11,
    // A hairline of the page colour separates the pill from the badge art
    // underneath, which on a green-ish badge would otherwise merge with it.
    borderWidth: 1.5,
    borderColor: BG,
  },
  newText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
});

export default memo(BadgeIcon);
