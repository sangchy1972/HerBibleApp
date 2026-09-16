import React from 'react';
import type { StyleProp, ImageStyle } from 'react-native';
import ResilientImage from '../shared/ResilientImage';
import { useArtSource } from '../../hooks/useArtSource';
import type { QuizArtwork } from '../../constants/quizArt';

// A painting thumbnail that reads from the disk cache (services/puzzleArtCache)
// and falls back to the CDN with retries while the file is still landing.
// One component per thumbnail so a list of them each hold their own hook.
export default function ArtThumbImage({ art, style }: { art: QuizArtwork; style?: StyleProp<ImageStyle> }) {
  const source = useArtSource(art, 'thumb');
  return <ResilientImage source={source} style={style} resizeMode="cover" accessibilityIgnoresInvertColors />;
}
