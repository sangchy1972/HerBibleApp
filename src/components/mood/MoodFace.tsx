import React from 'react';
import { Image, View } from 'react-native';
import type { Mood } from '../MoodEmoji';
import { MOOD_ART, MOOD_ART_FACE_FRACTION } from '../../constants/moodArt';

// One clay mood face at exactly `size` pt: the file (face = MOOD_ART_FACE_FRACTION
// of its side, centred) is drawn at size / fraction inside a clipping disc, so
// the face fills the disc and the decorations are cut — the right trade for a
// small badge-like use (the home card, the day-detail review). The check-in
// grid never clips: it draws the whole file (MoodInputCard).
export default function MoodFace({ mood, size }: { mood: Mood; size: number }) {
  const src = MOOD_ART[mood];
  const art = size / MOOD_ART_FACE_FRACTION;
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}>
      {src ? <Image source={src} style={{ width: art, height: art }} resizeMode="contain" /> : null}
    </View>
  );
}
