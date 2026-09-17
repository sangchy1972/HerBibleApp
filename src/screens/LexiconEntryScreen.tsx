import React, { useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, FlatList, ActivityIndicator } from 'react-native';
import Feather from '@expo/vector-icons/Feather';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ROSE, TXT, TXTSUB, BG, P, CARD_RADIUS, FONTS } from '../constants/theme';
import { parseLexiconRef, type LexiconEntry, type LexiconRef } from '../constants/lexicon';
import { loadLexiconEntry, loadLexiconRefs } from '../services/lexiconService';
import { useUILanguage } from '../state/UILanguageContext';
import { useT } from '../i18n/useT';
import { logEvent } from '../services/firebase';
import type { RootStackScreenProps } from '../navigation/types';
import LexiconEntryCard, { lexiconRefLabel, SnippetText } from '../components/bible/LexiconEntryCard';
import ContentFadeIn from '../components/shared/ContentFadeIn';

// Word study (dev-guide §11c): the card, then every KJV verse the word occurs
// in — reference + a snippet with the word marked; a row opens the verse in
// the reader. Reached from the sheet's "See all" and from the key-number search.
export default function LexiconEntryScreen({ navigation, route }: RootStackScreenProps<'LexiconEntry'>) {
  const { id } = route.params;
  const insets = useSafeAreaInsets();
  const t = useT();
  const { lang } = useUILanguage();
  const [entry, setEntry] = useState<LexiconEntry | null>(null);
  const [refs, setRefs] = useState<LexiconRef[]>([]);
  const [truncated, setTruncated] = useState(false);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    setState('loading');
    (async () => {
      try {
        const e = await loadLexiconEntry(id);
        let list = e.refs; let trunc = false;
        if (e.hasRefs) {
          try { const r = await loadLexiconRefs(id); list = r.refs; trunc = r.truncated; } catch { /* the first 40 still show */ }
        }
        if (!alive) return;
        setEntry(e); setRefs(list); setTruncated(trunc); setState('ready');
        try { logEvent('lexicon_entry_screen', { id }); } catch {}
      } catch { if (alive) setState('failed'); }
    })();
    return () => { alive = false; };
  }, [id, attempt]);

  const openVerse = (ref: string) => {
    const p = parseLexiconRef(ref);
    if (!p) return;
    try { logEvent('lexicon_verse_open', { id, ref }); } catch {}
    navigation.navigate('Tabs', { screen: 'bible', params: { focus: { bookSlug: p.slug, chapter: p.chapter, verseStart: p.verse, verseEnd: p.verse } } });
  };

  const header = entry ? (
    <View>
      <View style={styles.card}>
        <LexiconEntryCard entry={entry} onOpenVerse={openVerse} compact />
      </View>
      <Text style={styles.listTitle}>{t('lexicon.occurrences')} · {entry.kjv.verses}</Text>
      {truncated ? <Text style={styles.truncated}>{t('lexicon.truncated', { n: refs.length, total: entry.kjv.verses })}</Text> : null}
    </View>
  ) : null;

  return (
    <View style={[styles.root, { paddingTop: insets.top + 8 }]}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('common.back')}>
          <Feather name="chevron-left" size={26} color={TXT} />
        </TouchableOpacity>
        <Text style={styles.headerTitle} numberOfLines={1}>{entry?.lemma ?? t('lexicon.entry.title')}</Text>
        <TouchableOpacity onPress={() => navigation.navigate('LexiconSearch')} style={styles.backBtn} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('lexicon.search')}>
          <Feather name="search" size={20} color={TXT} />
        </TouchableOpacity>
      </View>
      {state === 'loading' && <ActivityIndicator size="large" color={ROSE} style={{ marginTop: 60 }} />}
      {state === 'failed' && (
        <View style={styles.failed}>
          <Text style={styles.failedText}>{t('lexicon.error')}</Text>
          <TouchableOpacity onPress={() => setAttempt(n => n + 1)} style={styles.retry} activeOpacity={0.85} accessibilityRole="button">
            <Text style={styles.retryText}>{t('common.retry')}</Text>
          </TouchableOpacity>
        </View>
      )}
      {state === 'ready' && (
        <ContentFadeIn style={styles.body} key={id}>
          <FlatList
            data={refs}
            keyExtractor={(r) => r[0]}
            ListHeaderComponent={header}
            contentContainerStyle={[styles.list, { paddingBottom: insets.bottom + 32 }]}
            showsVerticalScrollIndicator={false}
            initialNumToRender={20}
            windowSize={7}
            renderItem={({ item }) => (
              <TouchableOpacity onPress={() => openVerse(item[0])} style={styles.row} activeOpacity={0.75} accessibilityRole="button">
                <Text style={styles.rowRef}>{lexiconRefLabel(lang, item[0])}</Text>
                <SnippetText text={item[1]} />
              </TouchableOpacity>
            )}
          />
        </ContentFadeIn>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: BG },
  body: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: P - 6, marginBottom: 8 },
  backBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { flex: 1, textAlign: 'center', fontSize: 20, fontWeight: '600', color: TXT },
  list: { paddingHorizontal: P },
  card: { backgroundColor: '#FFFFFF', borderRadius: CARD_RADIUS, paddingHorizontal: 16, paddingVertical: 16, marginBottom: 18 },
  listTitle: { fontSize: 17, fontWeight: '600', fontFamily: FONTS.loraBold, color: TXT, marginBottom: 8 },
  truncated: { fontSize: 13, color: TXTSUB, fontFamily: FONTS.lato, marginBottom: 8 },
  row: { backgroundColor: '#FFFFFF', borderRadius: CARD_RADIUS, paddingHorizontal: 14, paddingVertical: 12, marginBottom: 8 },
  rowRef: { fontSize: 13.5, fontFamily: FONTS.latoBold, fontWeight: '700', color: TXTSUB, letterSpacing: 0.3, marginBottom: 3 },
  failed: { alignItems: 'center', paddingVertical: 40, gap: 12 },
  failedText: { fontSize: 15, color: TXTSUB, fontFamily: FONTS.lato },
  retry: { backgroundColor: ROSE, borderRadius: 999, paddingHorizontal: 20, paddingVertical: 9 },
  retryText: { color: '#FFFFFF', fontSize: 14.5, fontFamily: FONTS.latoBold, fontWeight: '700', letterSpacing: 0.3 },
});
