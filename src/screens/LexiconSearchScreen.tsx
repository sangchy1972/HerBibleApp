import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, FlatList, TextInput, ActivityIndicator } from 'react-native';
import Feather from '@expo/vector-icons/Feather';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ROSE, TXT, TXTSUB, BG, P, CARD_RADIUS, FONTS } from '../constants/theme';
import type { LexiconIndexRow } from '../constants/lexicon';
import { loadLexiconIndex, searchLexiconIndex } from '../services/lexiconService';
import { useT } from '../i18n/useT';
import { logEvent } from '../services/firebase';
import type { RootStackScreenProps } from '../navigation/types';

// Key-number search (dev-guide §11c): "H7225", "3056", "logos", "λόγος" or an
// English rendering ("love") — for readers who cannot type Hebrew or Greek.
// The index (~0.9 MB, cached forever under the path version) loads once.
export default function LexiconSearchScreen({ navigation }: RootStackScreenProps<'LexiconSearch'>) {
  const insets = useSafeAreaInsets();
  const t = useT();
  const [rows, setRows] = useState<LexiconIndexRow[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [query, setQuery] = useState('');

  useEffect(() => {
    let alive = true;
    setFailed(false);
    loadLexiconIndex().then(i => { if (alive) setRows(i.entries); }).catch(() => { if (alive) setFailed(true); });
    return () => { alive = false; };
  }, [attempt]);

  const results = useMemo(() => (rows ? searchLexiconIndex(rows, query) : []), [rows, query]);

  const open = (id: string) => {
    try { logEvent('lexicon_search_open', { id, q: query.slice(0, 40) }); } catch {}
    navigation.navigate('LexiconEntry', { id });
  };

  return (
    <View style={[styles.root, { paddingTop: insets.top + 8 }]}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('common.back')}>
          <Feather name="chevron-left" size={26} color={TXT} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{t('lexicon.search')}</Text>
        <View style={styles.backBtn} />
      </View>
      <View style={styles.search}>
        <Feather name="search" size={18} color={TXTSUB} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder={t('lexicon.search.placeholder')}
          placeholderTextColor={TXTSUB}
          style={styles.searchInput}
          autoCorrect={false}
          autoCapitalize="none"
          autoFocus
          returnKeyType="search"
          maxFontSizeMultiplier={1.3}
        />
        {query.length > 0 && (
          <TouchableOpacity onPress={() => setQuery('')} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('common.close')}>
            <Feather name="x" size={18} color={TXTSUB} />
          </TouchableOpacity>
        )}
      </View>
      {rows == null && !failed && <ActivityIndicator size="large" color={ROSE} style={{ marginTop: 40 }} />}
      {failed && (
        <View style={styles.failed}>
          <Text style={styles.failedText}>{t('lexicon.error')}</Text>
          <TouchableOpacity onPress={() => setAttempt(n => n + 1)} style={styles.retry} activeOpacity={0.85} accessibilityRole="button">
            <Text style={styles.retryText}>{t('common.retry')}</Text>
          </TouchableOpacity>
        </View>
      )}
      {rows != null && (
        <FlatList
          data={results}
          keyExtractor={(r) => r[0]}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[styles.list, { paddingBottom: insets.bottom + 32 }]}
          ListEmptyComponent={query.trim() ? <Text style={styles.empty}>{t('lexicon.search.empty')}</Text> : null}
          renderItem={({ item }) => (
            <TouchableOpacity onPress={() => open(item[0])} style={styles.row} activeOpacity={0.75} accessibilityRole="button">
              <View style={styles.rowTop}>
                <Text style={styles.lemma}>{item[1] || item[0]}</Text>
                <Text style={styles.translit}>{item[2]}</Text>
                <Text style={styles.id}>{item[0]}</Text>
              </View>
              <Text style={styles.gloss} numberOfLines={1}>{item[3] || item[5]}<Text style={styles.count}>  · {item[4]}×</Text></Text>
            </TouchableOpacity>
          )}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: BG },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: P - 6, marginBottom: 8 },
  backBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { flex: 1, textAlign: 'center', fontSize: 20, fontWeight: '600', fontFamily: FONTS.loraBold, color: TXT },
  search: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    marginHorizontal: P, marginBottom: 12, paddingHorizontal: 14, height: 46,
    backgroundColor: '#FFFFFF', borderRadius: CARD_RADIUS,
  },
  searchInput: { flex: 1, fontSize: 15.5, fontFamily: FONTS.lato, color: TXT, paddingVertical: 0 },
  list: { paddingHorizontal: P },
  row: { backgroundColor: '#FFFFFF', borderRadius: CARD_RADIUS, paddingHorizontal: 14, paddingVertical: 12, marginBottom: 8 },
  rowTop: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  lemma: { fontSize: 19, color: TXT, fontWeight: '600' },
  translit: { flex: 1, fontSize: 14, color: TXT, fontFamily: FONTS.lato, fontStyle: 'italic' },
  id: { fontSize: 12.5, color: TXTSUB, fontFamily: FONTS.latoBold, fontWeight: '700', letterSpacing: 0.4 },
  gloss: { fontSize: 14, color: TXTSUB, fontFamily: FONTS.lato, marginTop: 3, letterSpacing: 0.2 },
  count: { color: TXTSUB },
  empty: { textAlign: 'center', color: TXTSUB, fontSize: 15, fontFamily: FONTS.lato, marginTop: 24 },
  failed: { alignItems: 'center', paddingVertical: 40, gap: 12 },
  failedText: { fontSize: 15, color: TXTSUB, fontFamily: FONTS.lato },
  retry: { backgroundColor: ROSE, borderRadius: 999, paddingHorizontal: 20, paddingVertical: 9 },
  retryText: { color: '#FFFFFF', fontSize: 14.5, fontFamily: FONTS.latoBold, fontWeight: '700', letterSpacing: 0.3 },
});
