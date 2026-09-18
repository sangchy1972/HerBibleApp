import React from 'react';
import { Text, StyleSheet } from 'react-native';
import { ROSE } from '../../constants/theme';
import type { TaggedSegment } from '../../constants/lexicon';

// The body of one KJV verse, rendered as nested text so a WORD can be
// long-pressed (dev-guide §11c). Nested <Text> spans inside the verse's own
// <Text> cost one native text view with an attributed string — cheap even for
// Psalm 119 — and inherit every style from the parent. A span with a press
// handler takes the touch, so the plain tap is forwarded to the verse (the
// verse toolbar keeps working exactly as before); the long-press is ours.
//
// `highlightIndex` marks the word the lexicon guide is pointing at (§7):
// colour and underline only — no weight change, so the verse never reflows
// under a spotlight that has already measured it, and no background: Android
// paints a nested span's background as a full-line-height block.
export type TaggedWord = [string, string, string];

export default function TaggedVerseText({ segs, onPress, onWordLongPress, highlightIndex }: {
  segs: TaggedSegment[];
  onPress: () => void;
  onWordLongPress: (word: TaggedWord) => void;
  highlightIndex?: number;
}) {
  return (
    <>
      {segs.map((s, i) => (typeof s === 'string'
        ? s
        : (
          <Text
            key={i}
            onPress={onPress}
            onLongPress={() => onWordLongPress(s)}
            suppressHighlighting
            style={i === highlightIndex ? styles.mark : undefined}
          >
            {s[0]}
          </Text>
        )))}
    </>
  );
}

const styles = StyleSheet.create({
  mark: { color: ROSE, textDecorationLine: 'underline' },
});
