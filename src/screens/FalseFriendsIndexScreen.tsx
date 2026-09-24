import React, { useCallback, useMemo } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, FlatList } from 'react-native';
import Feather from '@expo/vector-icons/Feather';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ROSE, TXT, TXTSUB, BG, P, CARD_RADIUS, BTN_RADIUS, FONTS, GREEN_DONE, INK_06 } from '../constants/theme';
import type { FalseFriendCard, FalseFriendsDeck } from '../constants/falseFriends';
import { useFalseFriends } from '../state/FalseFriendsContext';
import { useT } from '../i18n/useT';
import type { RootStackScreenProps } from '../navigation/types';
import ContentFadeIn from '../components/shared/ContentFadeIn';

// The deck index (spec §5, addendum §A3): every card by rank — headword,
// occurrence count, completion tick — Deck I, a divider, then Deck II, one
// sequence in two chapters. Headword ONLY, never the meaning, or the index
// is a spoiler sheet. Nothing is gated: any card opens; Continue goes to the
// lowest unfinished rank of Deck I, then of Deck II.
const ENTRANCE_ROWS = 14;
type Row = { kind: 'card'; card: FalseFriendCard } | { kind: 'divider'; deck: FalseFriendsDeck };

export default function FalseFriendsIndexScreen({ navigation }: RootStackScreenProps<'FalseFriends'>) {
  const insets = useSafeAreaInsets();
  const t = useT();
  const { decks, progress, stats, statsByDeck, currentDeck, allDone, nextId } = useFalseFriends();
  const rows = useMemo<Row[]>(() => decks.flatMap((d, i) => [
    ...(i > 0 ? [{ kind: 'divider' as const, deck: d }] : []),
    ...d.cards.map(card => ({ kind: 'card' as const, card })),
  ]), [decks]);

  // The first screenful of rows drifts in one after another (28 ms apart,
  // 320 ms each — quick, not a parade); rows further down render plain, so
  // scrolling never replays an entrance.
  const row = useCallback(({ item: r, index }: { item: Row; index: number }) => {
    if (r.kind === 'divider') {
      const s = statsByDeck[r.deck.id];
      return (
        <View style={styles.divider} accessibilityRole="header">
          <Text style={styles.dividerText} maxFontSizeMultiplier={1.3}>{t('ff.divider', { n: r.deck.cards.length })}</Text>
          <Text style={styles.dividerCount} maxFontSizeMultiplier={1.3}>{t('ff.progress', { n: s.completed, total: s.total })}</Text>
        </View>
      );
    }
    const item = r.card;
    const done = !!progress[item.id]?.completed;
    const Wrap: React.ElementType = index < ENTRANCE_ROWS ? ContentFadeIn : View;
    const wrapProps = index < ENTRANCE_ROWS ? { delay: 60 + index * 28 } : {};
    return (
      <Wrap {...wrapProps}>
      <TouchableOpacity onPress={() => navigation.navigate('FalseFriendsCard', { id: item.id, entry: 'index' })} style={styles.row} activeOpacity={0.75} accessibilityRole="button">
        <Text style={styles.rank} maxFontSizeMultiplier={1.3}>{item.rank}</Text>
        <View style={styles.rowText}>
          <Text style={styles.word} numberOfLines={1} maxFontSizeMultiplier={1.3}>{item.word}</Text>
          <Text style={styles.meta} numberOfLines={1} maxFontSizeMultiplier={1.3}>
            {t(item.occurrences === '1' ? 'ff.occurrence' : 'ff.occurrences', { n: item.occurrences })}{item.estimate ? ` · ${t('ff.inThisSense')}` : ''}
          </Text>
        </View>
        {done ? <Feather name="check-circle" size={20} color={GREEN_DONE} /> : <Feather name="chevron-right" size={20} color={TXTSUB} />}
      </TouchableOpacity>
      </Wrap>
    );
  }, [navigation, progress, statsByDeck, t]);

  const deckLabel = t(currentDeck === 'kjv-false-friends-2' ? 'ff.deck2' : 'ff.deck1');
  const header = (
    <ContentFadeIn style={styles.top}>
      <Text style={styles.count} maxFontSizeMultiplier={1.3}>{t('ff.deckHeader', { deck: deckLabel, n: stats.completed, total: stats.total })}</Text>
      {allDone ? (
        <TouchableOpacity onPress={() => navigation.navigate('FalseFriendsDone', { deck: 'kjv-false-friends-2' })} style={[styles.cta, styles.ctaDone]} activeOpacity={0.85} accessibilityRole="button">
          <Feather name="award" size={18} color="#FFFFFF" />
          <Text style={styles.ctaText} maxFontSizeMultiplier={1.2}>{t('ff.done.title')}</Text>
        </TouchableOpacity>
      ) : nextId ? (
        <TouchableOpacity onPress={() => navigation.navigate('FalseFriendsCard', { id: nextId, entry: 'sequence' })} style={styles.cta} activeOpacity={0.85} accessibilityRole="button">
          <Text style={styles.ctaText} maxFontSizeMultiplier={1.2}>{stats.completed > 0 ? t('ff.continue') : t('ff.start')}</Text>
          <Feather name="arrow-right" size={18} color="#FFFFFF" />
        </TouchableOpacity>
      ) : null}
    </ContentFadeIn>
  );

  return (
    <View style={[styles.root, { paddingTop: insets.top + 8 }]}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.headerBtn} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('common.back')}>
          <Feather name="chevron-left" size={26} color={TXT} />
        </TouchableOpacity>
        <Text style={styles.headerTitle} numberOfLines={1} maxFontSizeMultiplier={1.3}>{t('ff.title')}</Text>
        <View style={styles.headerBtn} />
      </View>
      <FlatList
        data={rows}
        keyExtractor={(r) => (r.kind === 'card' ? r.card.id : `divider:${r.deck.id}`)}
        renderItem={row}
        ListHeaderComponent={header}
        contentContainerStyle={[styles.list, { paddingBottom: insets.bottom + 32 }]}
        showsVerticalScrollIndicator={false}
        initialNumToRender={16}
        windowSize={7}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: BG },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: P - 6, marginBottom: 4 },
  headerBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { flex: 1, textAlign: 'center', fontSize: 21.5, fontWeight: '600', fontFamily: FONTS.loraBold, color: TXT },
  list: { paddingHorizontal: P },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingVertical: 10, marginBottom: 6 },
  count: { fontSize: 16, fontFamily: FONTS.latoBold, fontWeight: '700', color: TXTSUB, letterSpacing: 0.4 },
  cta: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: ROSE, borderRadius: BTN_RADIUS, paddingHorizontal: 18, height: 44 },
  ctaDone: { backgroundColor: GREEN_DONE },
  ctaText: { color: '#FFFFFF', fontSize: 16.5, fontFamily: FONTS.latoBold, fontWeight: '700', letterSpacing: 0.2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#FFFFFF', borderRadius: CARD_RADIUS, paddingHorizontal: 14, paddingVertical: 12, marginBottom: 8 },
  // The chapter break between the decks (addendum §A3.1).
  divider: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingTop: 22, paddingBottom: 10, paddingHorizontal: 4 },
  dividerText: { flexShrink: 1, fontSize: 16.5, fontFamily: FONTS.loraBold, fontWeight: '600', color: TXT },
  dividerCount: { fontSize: 14.5, fontFamily: FONTS.latoBold, fontWeight: '700', color: TXTSUB, letterSpacing: 0.4 },
  rank: { width: 34, height: 34, borderRadius: 17, backgroundColor: INK_06, textAlign: 'center', lineHeight: 34, fontSize: 14.5, fontFamily: FONTS.latoBold, fontWeight: '700', color: TXTSUB },
  rowText: { flex: 1 },
  word: { fontSize: 18.5, fontFamily: FONTS.latoBold, fontWeight: '700', color: TXT },
  meta: { fontSize: 14.5, fontFamily: FONTS.lato, color: TXTSUB, letterSpacing: 0.2, marginTop: 2 },
});
