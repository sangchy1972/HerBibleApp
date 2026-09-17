import React from 'react';
import { Text } from 'react-native';
import type { TaggedSegment } from '../../constants/lexicon';

// The body of one KJV verse, rendered as nested text so a WORD can be
// long-pressed (dev-guide §11c). Nested <Text> spans inside the verse's own
// <Text> cost one native text view with an attributed string — cheap even for
// Psalm 119 — and inherit every style from the parent. A span with a press
// handler takes the touch, so the plain tap is forwarded to the verse (the
// verse toolbar keeps working exactly as before); the long-press is ours.
export type TaggedWord = [string, string, string];

export default function TaggedVerseText({ segs, onPress, onWordLongPress }: {
  segs: TaggedSegment[];
  onPress: () => void;
  onWordLongPress: (word: TaggedWord) => void;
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
          >
            {s[0]}
          </Text>
        )))}
    </>
  );
}
