import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ActivityIndicator } from 'react-native';
import Feather from '@expo/vector-icons/Feather';
import { ROSE, TXT, TXTSUB, BG, FONTS } from '../../constants/theme';
import { englishBookName, localizeBookName } from '../../constants/bibleBookNames';
import { parseLexiconRef, humanizePos, type LexiconEntry } from '../../constants/lexicon';
import { loadLexiconFull } from '../../services/lexiconService';
import { parseLexiconMarkup, type MarkupRun } from './lexiconMarkup';
import { useUILanguage } from '../../state/UILanguageContext';
import { useT } from '../../i18n/useT';
import { logEvent } from '../../services/firebase';

// The word-study card (dev-guide §11c) — shared by the reader's long-press
// sheet and the entry screen. Six fixed blocks, ≤ ~100 words on screen:
// original word · form in this verse · gloss · senses · KJV count + renderings
// · first occurrences. "Full entry" streams the whole BDB / Abbott-Smith text
// in underneath, on demand, so the card itself stays short.

/** "genesis 1:1" → "Genesis 1:1" in the reader's book names. */
export function lexiconRefLabel(lang: string, ref: string): string {
  const p = parseLexiconRef(ref);
  if (!p) return ref;
  return `${localizeBookName(lang, p.slug, englishBookName(p.slug))} ${p.chapter}:${p.verse}`;
}

/** Snippet "…*In the beginning* God…" → runs with the marked phrase bold. */
export function SnippetText({ text, style }: { text: string; style?: object }) {
  const parts = text.split('*');
  return (
    <Text style={[styles.snippet, style]} numberOfLines={3}>
      {parts.map((p, i) => (i % 2 === 1 ? <Text key={i} style={styles.snippetMark}>{p}</Text> : p))}
    </Text>
  );
}

function FullText({ runs, onOpenVerse }: { runs: MarkupRun[]; onOpenVerse: (ref: string) => void }) {
  return (
    <Text style={styles.fullText}>
      {runs.map((r, i) => (
        <Text
          key={i}
          style={[r.b && styles.fullBold, r.i && styles.fullItalic, r.ref && styles.fullRef]}
          onPress={r.ref ? () => onOpenVerse(r.ref as string) : undefined}
        >
          {r.text}
        </Text>
      ))}
    </Text>
  );
}

export default function LexiconEntryCard({ entry, form, onOpenVerse, onSeeAll, compact }: {
  entry: LexiconEntry;
  /** The form line for the tapped word ("verb, Qal Perfect"), if known. */
  form?: string | null;
  onOpenVerse: (ref: string) => void;
  /** Present on the sheet: the "See all N verses" button (the screen lists them itself). */
  onSeeAll?: () => void;
  compact?: boolean;
}) {
  const t = useT();
  const { lang } = useUILanguage();
  const [full, setFull] = useState<'closed' | 'loading' | 'open' | 'failed'>('closed');
  const [fullRuns, setFullRuns] = useState<MarkupRun[]>([]);
  const mountedRef = useRef(true);
  const activeEntryIdRef = useRef(entry.id);
  activeEntryIdRef.current = entry.id;
  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);
  useEffect(() => { setFull('closed'); setFullRuns([]); }, [entry.id]);

  const toggleFull = () => {
    if (full === 'open') { setFull('closed'); return; }
    const reqId = entry.id;
    setFull('loading');
    try { logEvent('lexicon_full', { id: reqId }); } catch {}
    loadLexiconFull(reqId)
      .then(f => {
        if (!mountedRef.current || activeEntryIdRef.current !== reqId) return;
        setFullRuns(parseLexiconMarkup(f.text));
        setFull('open');
      })
      .catch(() => {
        if (!mountedRef.current || activeEntryIdRef.current !== reqId) return;
        setFull('failed');
      });
  };

  const testament = t(entry.lang === 'H' ? 'lexicon.ot' : 'lexicon.nt');
  const renderings = useMemo(() => entry.kjv.renderings.slice(0, 4).map(([w, n]) => `${w} ${n}`).join(' · '), [entry]);
  const firstRefs = entry.refs.slice(0, 3);

  return (
    <View>
      {/* Original word */}
      <View style={styles.wordRow}>
        <Text style={styles.lemma}>{entry.lemma ?? entry.id}</Text>
        <View style={styles.wordMeta}>
          {entry.translit ? <Text style={styles.translit}>{entry.translit}</Text> : null}
          <Text style={styles.idPos}>{entry.id}{entry.pos ? ` · ${humanizePos(entry.pos)}` : ''}</Text>
        </View>
      </View>
      {form ? (
        <View style={styles.line}>
          <Text style={styles.label}>{t('lexicon.inVerse')}</Text>
          <Text style={styles.value}>{form}</Text>
        </View>
      ) : null}

      {/* Meaning */}
      <View style={styles.block}>
        <Text style={styles.label}>{t('lexicon.meaning')}</Text>
        {entry.gloss ? <Text style={styles.gloss}>{entry.gloss}</Text> : null}
        {entry.senses.map((s, i) => <Text key={i} style={styles.sense}>{s}</Text>)}
      </View>

      {/* In the KJV */}
      <View style={styles.block}>
        <Text style={styles.label}>{t('lexicon.inKjv')}</Text>
        <Text style={styles.value}>{t('lexicon.count', { n: entry.kjv.count, v: entry.kjv.verses })} · {testament}</Text>
        {renderings ? <Text style={styles.value}><Text style={styles.valueDim}>{t('lexicon.translated')} </Text>{renderings}</Text> : null}
      </View>

      {/* Occurrences */}
      {!compact && firstRefs.length > 0 && (
        <View style={styles.block}>
          <Text style={styles.label}>{t('lexicon.occurrences')}</Text>
          <View style={styles.chips}>
            {firstRefs.map(([ref]) => (
              <TouchableOpacity key={ref} onPress={() => onOpenVerse(ref)} style={styles.chip} activeOpacity={0.8} accessibilityRole="button">
                <Text style={styles.chipText}>{lexiconRefLabel(lang, ref)}</Text>
              </TouchableOpacity>
            ))}
          </View>
          {onSeeAll && entry.refsTotal > firstRefs.length ? (
            <TouchableOpacity onPress={onSeeAll} style={styles.seeAll} activeOpacity={0.85} accessibilityRole="button">
              <Text style={styles.seeAllText}>{t('lexicon.seeAll', { n: entry.refsTotal })}</Text>
              <Feather name="chevron-right" size={16} color={ROSE} />
            </TouchableOpacity>
          ) : null}
        </View>
      )}

      {/* Full entry */}
      {entry.hasFull && (
        <View style={styles.block}>
          <TouchableOpacity onPress={toggleFull} style={styles.fullToggle} activeOpacity={0.8} accessibilityRole="button">
            <Feather name={full === 'open' ? 'chevron-up' : 'book-open'} size={16} color={ROSE} />
            <Text style={styles.fullToggleText}>{t(full === 'open' ? 'lexicon.hideFull' : 'lexicon.fullEntry')}</Text>
            {full === 'loading' ? <ActivityIndicator size="small" color={ROSE} /> : null}
          </TouchableOpacity>
          {full === 'failed' ? <Text style={styles.error}>{t('lexicon.error')}</Text> : null}
          {full === 'open' ? <FullText runs={fullRuns} onOpenVerse={onOpenVerse} /> : null}
          <Text style={styles.source}>{t(entry.source === 'bdb' ? 'lexicon.source.bdb' : 'lexicon.source.as')}</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wordRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 12, marginBottom: 6 },
  // No custom family: Hebrew and Greek glyphs come from the system font, which
  // the Latin-subset UI faces do not carry.
  lemma: { fontSize: 30, lineHeight: 38, color: TXT, fontWeight: '600' },
  wordMeta: { flex: 1, paddingBottom: 4 },
  translit: { fontSize: 15, color: TXT, fontFamily: FONTS.lato, fontStyle: 'italic', letterSpacing: 0.3 },
  idPos: { fontSize: 13, color: TXTSUB, fontFamily: FONTS.lato, letterSpacing: 0.4, marginTop: 2 },
  line: { marginBottom: 8 },
  block: { marginTop: 12 },
  label: { fontSize: 12, fontFamily: FONTS.latoBold, fontWeight: '700', letterSpacing: 0.9, textTransform: 'uppercase', color: TXTSUB, marginBottom: 4 },
  value: { fontSize: 14.5, lineHeight: 21, color: TXT, fontFamily: FONTS.lato, letterSpacing: 0.2 },
  valueDim: { color: TXTSUB },
  gloss: { fontSize: 17, lineHeight: 24, color: TXT, fontFamily: FONTS.loraBold, fontWeight: '600', marginBottom: 2 },
  sense: { fontSize: 14.5, lineHeight: 21.5, color: TXT, fontFamily: FONTS.lato, letterSpacing: 0.2 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { backgroundColor: BG, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7 },
  chipText: { fontSize: 13.5, fontFamily: FONTS.latoBold, fontWeight: '700', color: TXT, letterSpacing: 0.2 },
  seeAll: { flexDirection: 'row', alignItems: 'center', gap: 2, marginTop: 10, alignSelf: 'flex-start' },
  seeAllText: { fontSize: 14.5, fontFamily: FONTS.latoBold, fontWeight: '700', color: ROSE, letterSpacing: 0.3 },
  fullToggle: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8 },
  fullToggleText: { fontSize: 14.5, fontFamily: FONTS.latoBold, fontWeight: '700', color: ROSE, letterSpacing: 0.3 },
  fullText: { fontSize: 14.5, lineHeight: 22, color: TXT, fontFamily: FONTS.lato, marginTop: 4 },
  fullBold: { fontWeight: '700', fontFamily: FONTS.latoBold },
  fullItalic: { fontStyle: 'italic' },
  fullRef: { color: ROSE, textDecorationLine: 'underline' },
  source: { fontSize: 12, color: TXTSUB, fontFamily: FONTS.lato, letterSpacing: 0.3, marginTop: 10 },
  error: { fontSize: 14, color: TXTSUB, fontFamily: FONTS.lato, marginTop: 4 },
  snippet: { fontSize: 14, lineHeight: 20.5, color: TXT, fontFamily: FONTS.lato, letterSpacing: 0.2 },
  snippetMark: { fontFamily: FONTS.latoBold, fontWeight: '700', color: ROSE },
});
