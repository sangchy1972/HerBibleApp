// Plan-cover thumbnail. Renders the WebP at `covers.everlandapps.com/v1/
// covers/<slug>.webp` over a gradient (colorPrimary → colorSecondary) that
// serves as the loading + 404 fallback. The image sits on top of the
// gradient with the same dimensions, so a successful load hides the
// gradient; a missing or still-loading image keeps the gradient visible
// and the layout stable. While the image is LOADING, a glare band sweeps
// top-right → bottom-left over the gradient so the placeholder reads as
// "in flight" rather than a dead color block.
import React, { useEffect, useState } from 'react';
import { Platform, View, Image } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, {
  useSharedValue, useAnimatedStyle, withRepeat, withTiming,
  cancelAnimation, Easing, useReducedMotion,
} from 'react-native-reanimated';
import { ROSE, LAV } from '../constants/theme';
import { PLAN_COVER_CDN_BASE } from '../constants/plansApi';
import { cfImage } from '../services/cfImage';
import { useScreenActive } from '../hooks/useScreenActive';

// Accept either the legacy bundled shape (`cover: string`) or the new
// CDN-summary shape (`cover: PlanCover` object).
type CoverShape =
  | string
  | { color_primary?: string; color_secondary?: string; image_url?: string | null }
  | null
  | undefined;

// Unified plan-row cover dimensions. Shared across every list row — the Plan
// tab's Current / Explore / Completed sections AND the See-All category screen
// (PlanCategoryScreen) — so a plan thumbnail reads identically wherever it
// appears. Spread onto <PlanCover {...PLAN_ROW_COVER} />.
export const PLAN_ROW_COVER = { width: 118, height: 83, radius: 7 } as const;

// Loading glare: a soft white band that sweeps diagonally from the top-right
// corner to the bottom-left, looping until the cover resolves. Mounted ONLY
// while an image is actually in flight (unmounts on load/permanent-404), so
// long lists never carry idle loops. Honors OS reduce-motion.
function GlareSweep({ width, height }: { width: number; height: number }) {
  const reduceMotion = useReducedMotion();
  const screenActive = useScreenActive();
  // On Android, skip N concurrent LinearGradient loading sweeps across plan
  // carousels/grids to prevent Fabric shadow-tree & GPU draw-command stalls.
  const allowSweep = Platform.OS !== 'android' && !reduceMotion;
  const p = useSharedValue(0);
  useEffect(() => {
    if (!allowSweep || !screenActive) {
      cancelAnimation(p);
      p.value = 0;
      return;
    }
    p.value = 0;
    p.value = withRepeat(withTiming(1, { duration: 1300, easing: Easing.inOut(Easing.quad) }), -1);
    return () => cancelAnimation(p);
  }, [allowSweep, screenActive, p]);
  const band = Math.max(width, height);
  const sweep = useAnimatedStyle(() => ({
    // 0 → 1 slides the band from off-card top-RIGHT to off-card bottom-LEFT.
    transform: [
      { translateX: (0.5 - p.value) * 2.4 * width },
      { translateY: (p.value - 0.5) * 2.4 * height },
      { rotate: '24deg' },
    ],
  }));
  if (!allowSweep || !screenActive) return null;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, width, height, overflow: 'hidden' }}>
      <Animated.View style={[{ position: 'absolute', left: (width - band * 0.9) / 2, top: -band * 0.75, width: band * 0.9, height: band * 2.5 }, sweep]}>
        <LinearGradient
          colors={['rgba(255,255,255,0)', 'rgba(255,255,255,0.34)', 'rgba(255,255,255,0)']}
          start={{ x: 0, y: 0.5 }}
          end={{ x: 1, y: 0.5 }}
          style={{ flex: 1 }}
        />
      </Animated.View>
    </View>
  );
}

interface Props {
  /** Optional cover record (bundled summary uses string; CDN summary uses object). */
  cover?: CoverShape;
  /** Plan slug — used to compose the CDN image URL when `cover.image_url` is absent. */
  slug?: string;
  /** Optional explicit gradient pair. Falls back to (cover.color_primary, cover.color_secondary), then (ROSE, LAV). */
  gradient?: [string, string];
  width: number;
  height: number;
  radius: number;
  /** Skip the Cloudflare Image Transformation and load the R2 original —
   *  for slots where the full-size cover is already cached from the Plan
   *  screens (home's My Reading Plans card), so no billable variant is
   *  created. Cropping still happens on-device via resizeMode="cover". */
  noTransform?: boolean;
}

function PlanCoverImpl({ cover, slug, gradient, width, height, radius, noTransform }: Props) {
  const gradColors: [string, string] = gradient
    ?? (typeof cover === 'object' && cover?.color_primary && cover?.color_secondary
      ? [cover.color_primary, cover.color_secondary]
      : [ROSE, LAV]);

  const originalUri =
    (typeof cover === 'object' && cover?.image_url)
      ? cover.image_url
      : slug
        ? `${PLAN_COVER_CDN_BASE}/${slug}.webp`
        : null;

  // Right-sized Cloudflare variant for this slot (e.g. a 118-dp row cover on
  // a 3× device fetches a 384-px image instead of the full original). If the
  // transformed URL errors (e.g. Image Transformations disabled on the zone),
  // fall back to the original full-size URL so covers never disappear.
  const [transformFailed, setTransformFailed] = useState(false);
  // Cover lifecycle for the glare: sweeping only while genuinely in flight.
  // `loaded` stops it on success; `failed` stops it once BOTH the transformed
  // and the original URL have errored (the gradient is then the final state).
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const uri = originalUri && !transformFailed && !noTransform ? cfImage(originalUri, width) : originalUri;

  return (
    <View style={{ width, height, borderRadius: radius, overflow: 'hidden' }}>
      <LinearGradient
        colors={gradColors}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={{ position: 'absolute', top: 0, left: 0, width, height }}
      />
      {uri ? (
        <Image
          source={{ uri }}
          style={{ width, height }}
          resizeMode="cover"
          onLoad={() => setLoaded(true)}
          onError={() => {
            if (!transformFailed) setTransformFailed(true);
            else setFailed(true);
          }}
        />
      ) : null}
      {uri && !loaded && !failed ? <GlareSweep width={width} height={height} /> : null}
    </View>
  );
}

// React.memo with a strict prop comparator. PlanCover renders inside list
// rows; without memoization, every parent re-render (e.g. someone scrolling
// nearby, lang change, theme change) rebuilds 30+ LinearGradient + Image
// trees synchronously, which is one of the bigger sources of frame drops
// during transitions to PlanCategoryScreen.
export default React.memo(PlanCoverImpl, (prev, next) => (
  prev.slug === next.slug
  && prev.width === next.width
  && prev.height === next.height
  && prev.radius === next.radius
  && prev.noTransform === next.noTransform
  && prev.gradient?.[0] === next.gradient?.[0]
  && prev.gradient?.[1] === next.gradient?.[1]
  // Cover object identity is stable per-plan in the bundled summary, so
  // reference equality is sufficient. A new identity means the underlying
  // plan changed → re-render.
  && prev.cover === next.cover
));
