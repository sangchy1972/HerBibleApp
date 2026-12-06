import React from 'react';
import { Image, View } from 'react-native';
import type { Mood } from '../MoodEmoji';
import { MOOD_ART, MOOD_ART_FACE_FRACTION } from '../../constants/moodArt';

// One luminous silk-porcelain mochi mood face at `size` pt body width: drawn
// unclipped at `size / MOOD_ART_FACE_FRACTION` inside a `size × size` anchor
// box so the soft rounded-squircle silhouette and its accessories (halo,
// sprout, lightning, praying hands, olive sprig) render cleanly without
// circular corner-cropping.
export default function MoodFace({ mood, size }: { mood: Mood; size: number }) {
  const src = MOOD_ART[mood];
  const art = size / MOOD_ART_FACE_FRACTION;
  return (
    <View style={{ width: size, height: size, overflow: 'visible', alignItems: 'center', justifyContent: 'center' }}>
      {src ? <Image source={src} style={{ width: art, height: art }} resizeMode="contain" /> : null}
    </View>
  );
}
