import React from 'react';
import { Text, StyleSheet, Platform, type StyleProp, type TextStyle } from 'react-native';
import { FONTS } from '../../constants/theme';
import { parseMarkdownLite, splitScripts } from '../../services/falseFriends';

// A markdown-lite field (**bold**, *italic*) as nested Text (dev-guide §11e).
// Hebrew and Greek runs take the SYSTEM family by name — a nested Text with no
// family inherits Lato, which carries neither script — and the Hebrew runs are
// already bidi-isolated by the parser. The 🪤 marker (Emoji 13) has no glyph
// before Android 11; it becomes 🔺 there (the marker is content, so it stays a
// marker — spec §2.3).
const OLD_ANDROID_EMOJI = Platform.OS === 'android' && Number(Platform.Version) < 30;
const TRAP = /\u{1FAA4}/gu;

export default function LiteText({ text, style, boldStyle }: { text: string; style?: StyleProp<TextStyle>; boldStyle?: StyleProp<TextStyle> }) {
  const runs = parseMarkdownLite(OLD_ANDROID_EMOJI ? text.replace(TRAP, '🔺') : text);
  return (
    <Text style={style} maxFontSizeMultiplier={1.3}>
      {runs.map((r, i) => (
        <Text key={i} style={[r.b && (boldStyle ?? styles.bold), r.i && styles.italic]}>
          {splitScripts(r.text).map((p, j) => (p.script === 'latin' ? p.text : <Text key={j} style={styles.original}>{p.text}</Text>))}
        </Text>
      ))}
    </Text>
  );
}

const styles = StyleSheet.create({
  bold: { fontFamily: FONTS.latoBold, fontWeight: '700' },
  italic: { fontStyle: 'italic' },
  original: { fontFamily: Platform.select({ ios: 'System', android: 'sans-serif' }), fontStyle: 'normal' },
});
