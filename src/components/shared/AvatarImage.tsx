import React, { useEffect, useState } from 'react';
import { Image, Text, type StyleProp, type TextStyle, type ImageStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { ROSE, ROSE_LIGHT } from '../../constants/theme';

// The profile photo bubble shared by the home header and the Profile hero:
// the photo when it loads, the rose gradient with her initial otherwise —
// including when the file behind the URI is gone, which the plain <Image>
// used to render as an empty circle (owner bug 2026-09-24).
export default function AvatarImage({ uri, initials, style, textStyle }: {
  uri?: string;
  initials: string;
  style: StyleProp<ImageStyle>;
  textStyle: StyleProp<TextStyle>;
}) {
  const [broken, setBroken] = useState(false);
  useEffect(() => { setBroken(false); }, [uri]);
  if (uri && !broken) {
    return <Image source={{ uri }} style={style} onError={() => setBroken(true)} />;
  }
  return (
    <LinearGradient colors={[ROSE_LIGHT, ROSE]} style={style}>
      <Text style={textStyle}>{initials}</Text>
    </LinearGradient>
  );
}
