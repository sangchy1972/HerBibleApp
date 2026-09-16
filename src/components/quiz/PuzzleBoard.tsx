import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import ResilientImage from '../shared/ResilientImage';
import Animated, {
  useSharedValue, useAnimatedStyle, withTiming, withDelay, Easing,
} from 'react-native-reanimated';
import Svg, { Line, Rect, Path } from 'react-native-svg';
import Feather from '@expo/vector-icons/Feather';
import { ROSE, INK_06, TXT, TXTSUB, FONTS } from '../../constants/theme';
import { TILES_PER_PAINTING, tileRect } from '../../state/quizProgress';
import { artworkAt, artTitle, artArtist } from '../../constants/quizArt';
import { useArtSource } from '../../hooks/useArtSource';
import { useUILanguage } from '../../state/UILanguageContext';

// The 2x2 puzzle board.
//
// Straight quarters split by DASHED seams — not jigsaw-shaped pieces. The tabbed
// pieces looked clever but read badly at this size (per user); the reference
// design's dashes say "four parts, three to go" instantly.
//
// The WHOLE painting is always underneath. Locked quarters show it through a
// heavy white wash — present but unmistakably not hers yet, the way the
// reference does it — with a solid lock sitting on each. (This deliberately
// replaces the old ink-fill-hides-the-art approach, per user.)

/** Solid lock — filled shackle + rounded body with a cross on the face, the
 *  reference design's shape rendered in the app's accent. Not a line icon. */
function LockBadge({ size }: { size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" style={styles.lockShadow}>
      {/* Shackle */}
      <Path d="M7.4 11 V7.8 a4.6 4.6 0 0 1 9.2 0 V11" stroke={ROSE} strokeWidth={3} fill="none" strokeLinecap="round" />
      {/* Body */}
      <Rect x={4} y={9.8} width={16} height={12.4} rx={3.4} fill={ROSE} />
      {/* Cross punched out of the face */}
      <Rect x={10.95} y={12.1} width={2.1} height={7.4} rx={1.05} fill="#FFFFFF" />
      <Rect x={8.6} y={14.2} width={6.8} height={2.1} rx={1.05} fill="#FFFFFF" />
    </Svg>
  );
}

export default function PuzzleBoard({
  paintingIndex, tilesUnlocked, size, newTile, showCaption = false,
  revealNewTile = false, revealDelayMs = 0, tileCount = TILES_PER_PAINTING,
}: {
  paintingIndex: number;
  tilesUnlocked: number;
  /** How many pieces THIS painting has. 4 everywhere except the final diptych,
   *  which has 2. Passed rather than derived so the board never has to know
   *  which painting is last. */
  tileCount?: number;
  /** Board WIDTH. Height comes from the painting's own aspect. */
  size: number;
  /** Piece just unlocked, or null. Ringed so the reward is legible. */
  newTile?: number | null;
  showCaption?: boolean;
  /** Play the reward beat: the fresh quarter starts washed like the locked
   *  ones and then lights up to full colour. Off everywhere except the results
   *  screen, where earning it is the point. */
  revealNewTile?: boolean;
  /** When the light-up starts, in ms FROM MOUNT. The caller passes an absolute
   *  point on its own timeline, because an `entering` animation on a parent does
   *  not defer this component's mount or effects. */
  revealDelayMs?: number;
}) {
  // UI language, NOT the Bible edition -- the two are chosen separately.
  const { lang } = useUILanguage();
  const art = artworkAt(paintingIndex);
  const w = Math.max(1, size);
  const h = Math.max(1, Math.round(w / (art.aspect || 1)));
  const pieces = tileCount === 2 ? 2 : TILES_PER_PAINTING;
  const unlocked = Math.max(0, Math.min(pieces, Math.floor(tilesUnlocked) || 0));

  // Disk-cached file:// when the painting is on the phone (services/
  // puzzleArtCache), the CDN URL only while the download is still landing.
  const src = useArtSource(art, 'full');
  const srcKey = typeof src === 'number' ? 'bundled' : (src as { uri?: string }).uri ?? '';
  // A require()d asset is already in the binary. Starting it `loaded` matters
  // because a bundled source can never fire onError either, so a missed onLoad
  // would leave the board locked forever with no cloud-off icon and no retry --
  // and the offline first puzzle is the whole reason the file is bundled.
  const isLocal = typeof src === 'number';
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(isLocal);
  // Reset when the board is recycled onto a different painting OR the source
  // flips from the CDN URL to the cached file — a CDN failure must not stick
  // once the painting is on disk.
  useEffect(() => { setFailed(false); setLoaded(isLocal); }, [art.id, srcKey, isLocal]);

  const showArt = loaded && !failed;
  const lockSize = Math.max(30, Math.min(46, w * 0.115));

  // 1 = the fresh quarter is still washed over like a locked one; 0 = full
  // colour. Driven separately from the entrance fade so the board can arrive
  // first and the piece light up afterwards, which is the order the reward
  // reads in: "here is the painting" then "and this part is now yours".
  const washOnNew = useSharedValue(revealNewTile ? 1 : 0);
  useEffect(() => {
    if (!revealNewTile) { washOnNew.value = 0; return; }
    // Only start once the art is actually on screen — lighting up a quarter of
    // a grey box is not a reward, and on a cold CDN fetch that is exactly what
    // the fixed delay alone would animate. While waiting, hold the wash ON, so
    // the quarter reads as not-yet-earned rather than flashing in unlit.
    if (!showArt) { washOnNew.value = 1; return; }
    washOnNew.value = 1;
    washOnNew.value = withDelay(revealDelayMs, withTiming(0, {
      duration: 620, easing: Easing.out(Easing.cubic),
    }));
  }, [revealNewTile, revealDelayMs, showArt, washOnNew, art.id]);
  const newTileWashStyle = useAnimatedStyle(() => ({ opacity: washOnNew.value }));

  return (
    <View style={{ width: w }}>
      <View style={[styles.board, { width: w, height: h }]}>
        {showArt ? (
          <ResilientImage
            source={src}
            style={{ width: w, height: h }}
            resizeMode="cover"
            onFinalError={() => setFailed(true)}
            accessibilityIgnoresInvertColors
          />
        ) : (
          // Probe: warms the cache and reports the fetch outcome while the
          // board shows its neutral base. Retries on its own (owner 2026-09-13:
          // one missed fetch used to leave the board blank until the next
          // painting) — `failed` now means every attempt was spent.
          <ResilientImage
            source={src}
            style={styles.probe}
            onLoad={() => setLoaded(true)}
            onFinalError={() => setFailed(true)}
            accessibilityIgnoresInvertColors
          />
        )}

        {/* Heavy white wash over each quarter not yet earned — the art stays
            faintly visible under it. */}
        {Array.from({ length: pieces }, (_, i) => {
          if (i < unlocked) return null;
          const r = tileRect(i, pieces);
          return (
            <View
              key={`w${i}`}
              pointerEvents="none"
              style={[styles.wash, { left: r.fx * w, top: r.fy * h, width: r.fw * w, height: r.fh * h }]}
            />
          );
        })}

        {/* The fresh quarter's own wash, on top of the art and under the
            dashes. It fades out to reveal full colour. Rendered only in reveal
            mode so the static board keeps exactly its old layer stack. */}
        {revealNewTile && newTile != null && newTile >= 0 && newTile < pieces ? (
          <Animated.View
            pointerEvents="none"
            style={[styles.wash, newTileWashStyle, (() => {
              const r = tileRect(newTile, pieces);
              return { left: r.fx * w, top: r.fy * h, width: r.fw * w, height: r.fh * h };
            })()]}
          />
        ) : null}

        {/* Dashed cross dividing the quarters, plus the fresh piece's ring. */}
        <Svg width={w} height={h} style={StyleSheet.absoluteFill} pointerEvents="none">
          {/* The vertical seam splits both layouts; the horizontal one exists
              only on a 2x2. A diptych with a cross drawn on it would claim four
              pieces and then hand her two. */}
          <Line x1={w / 2} y1={0} x2={w / 2} y2={h} stroke="rgba(30,27,46,0.32)" strokeWidth={1.5} strokeDasharray="7 7" />
          {pieces === TILES_PER_PAINTING ? (
            <Line x1={0} y1={h / 2} x2={w} y2={h / 2} stroke="rgba(30,27,46,0.32)" strokeWidth={1.5} strokeDasharray="7 7" />
          ) : null}
          {newTile != null && newTile >= 0 && newTile < pieces ? (() => {
            const r = tileRect(newTile, pieces);
            return (
              <Rect
                x={r.fx * w + 2.5}
                y={r.fy * h + 2.5}
                width={r.fw * w - 5}
                height={r.fh * h - 5}
                rx={8}
                fill="none"
                stroke="rgba(255,255,255,0.95)"
                strokeWidth={2.5}
              />
            );
          })() : null}
        </Svg>

        {/* Locks over the quarters still to earn. Kept when the image FAILS, so
            a dead CDN still reads as "not earned yet" rather than as a blank
            grey box with no explanation. */}
        {Array.from({ length: pieces }, (_, i) => {
          if (i < unlocked && !failed) return null;
          const r = tileRect(i, pieces);
          return (
            <View
              key={`k${i}`}
              pointerEvents="none"
              style={[styles.lockCell, { left: r.fx * w, top: r.fy * h, width: r.fw * w, height: r.fh * h }]}
            >
              <LockBadge size={lockSize} />
            </View>
          );
        })}

        {failed ? (
          <View pointerEvents="none" style={styles.offline}>
            <Feather name="cloud-off" size={14} color={TXTSUB} />
          </View>
        ) : null}
      </View>

      {showCaption ? (
        <View style={styles.caption}>
          <Text style={styles.title} numberOfLines={2} maxFontSizeMultiplier={1.3}>
            {artTitle(art, lang)}
          </Text>
          <Text style={styles.artist} numberOfLines={1} maxFontSizeMultiplier={1.2}>
            {art.year ? `${artArtist(art, lang)} · ${art.year}` : artArtist(art, lang)}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  probe: { width: 1, height: 1, opacity: 0, position: 'absolute' },
  board: { borderRadius: 14, overflow: 'hidden', backgroundColor: INK_06 },
  // Light enough that the painting reads through, heavy enough that "not yet"
  // is unmistakable.
  wash: { position: 'absolute', backgroundColor: 'rgba(255,255,255,0.84)' },
  lockCell: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
  // Feathered drop under the lock so it sits ON the washed art instead of
  // floating in it. (Shadow props on an Svg root work on iOS; Android simply
  // ignores them, which is fine — the solid fill carries the shape there.)
  lockShadow: {
    shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.16, shadowRadius: 3,
  },
  offline: { position: 'absolute', right: 8, top: 8, opacity: 0.8 },
  caption: { marginTop: 12, alignItems: 'center' },
  title: {
    fontFamily: FONTS.loraBold, fontWeight: '600', fontSize: 18.2,   // 16.5 → 18.2 (+10 % per user)
    color: TXT, textAlign: 'center', letterSpacing: 0.2,
  },
  artist: {
    fontFamily: FONTS.lato, fontSize: 13.8, color: TXTSUB,           // 12.5 → 13.8 (+10 % per user)
    textAlign: 'center', marginTop: 3, letterSpacing: 0.2,
  },
});
