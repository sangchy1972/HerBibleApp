import React, { memo, useCallback, useMemo, useState } from 'react';
import {
  View, Text, FlatList, Platform, TouchableOpacity, StyleSheet, useWindowDimensions, type ListRenderItem,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Feather from '@expo/vector-icons/Feather';
import {
  ROSE, ROSE_WASH, LAV, TXT, TXTSUB, SCREEN_BG, CARD_RADIUS, BTN_RADIUS,
  P, INK_06, INK_10, GREEN_DONE, GREEN_WASH, VERDICT_GREEN, FONTS,
} from '../constants/theme';
import { useReadChapters } from '../state/ReadChaptersContext';
import { useTranslation } from '../state/TranslationsContext';
import { localizeBookName } from '../constants/bibleBookNames';
import { buildBibleReadingMap, type BookMapItem } from '../services/bibleReadingMap';
import {
  AnimatedProgressBar,
  RollingNumber,
  StaggerReveal,
} from '../components/shared/CelebrationMotion';
import { useT } from '../i18n/useT';
import type { RootStackScreenProps } from '../navigation/types';
import { tallyRender } from '../services/renderStorm';

type FilterTab = 'all' | 'OT' | 'NT';

const BookMapCard = memo(function BookMapCard({
  item,
  name,
  isExpanded,
  cellW,
  rereadLabel,
  nextLabel,
  onToggleExpand,
  onOpenChapter,
}: {
  item: BookMapItem;
  name: string;
  isExpanded: boolean;
  cellW: number;
  rereadLabel: string;
  nextLabel: string;
  onToggleExpand: (slug: string) => void;
  onOpenChapter: (slug: string, chapter: number) => void;
}) {
  const readSet = useMemo(() => (isExpanded ? new Set(item.readChapters) : null), [isExpanded, item.readChapters]);
  const barColor = item.completed ? GREEN_DONE : ROSE;

  return (
    <View style={[styles.bookCard, { marginBottom: 10 }]}>
      <View style={styles.bookRowTop}>
        <TouchableOpacity
          style={styles.bookInfoHit}
          activeOpacity={0.75}
          onPress={() => onToggleExpand(item.slug)}
        >
          <View style={[styles.ordinalBadge, item.completed && styles.ordinalBadgeDone]}>
            {item.completed ? (
              <Feather name="check" size={14} color="#FFFFFF" />
            ) : (
              <Text style={styles.ordinalText}>{String(item.ordinal).padStart(2, '0')}</Text>
            )}
          </View>
          <View style={styles.bookMeta}>
            <View style={styles.bookTitleRow}>
              <Text style={styles.bookName} numberOfLines={1}>{name}</Text>
              <Text style={[styles.bookCount, item.completed && { color: VERDICT_GREEN }]}>
                {item.readCount}/{item.totalChapters}
              </Text>
            </View>
            <View style={styles.barTrack}>
              <View style={[styles.barFill, { width: `${item.percent}%`, backgroundColor: barColor }]} />
            </View>
          </View>
          <Feather
            name={isExpanded ? 'chevron-up' : 'chevron-down'}
            size={18}
            color={TXTSUB}
          />
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.jumpBtn, item.completed && styles.jumpBtnDone]}
          activeOpacity={0.8}
          onPress={() => onOpenChapter(item.slug, item.nextUnreadChapter)}
          hitSlop={6}
        >
          <Text style={[styles.jumpBtnText, item.completed && styles.jumpBtnTextDone]} numberOfLines={1}>
            {item.completed ? rereadLabel : nextLabel}
          </Text>
        </TouchableOpacity>
      </View>

      {isExpanded && readSet && (
        <View style={styles.chapterMatrix}>
          {Array.from({ length: item.totalChapters }, (_, idx) => {
            const ch = idx + 1;
            const done = readSet.has(ch);
            const isNext = !item.completed && ch === item.nextUnreadChapter;
            return (
              <TouchableOpacity
                key={ch}
                onPress={() => onOpenChapter(item.slug, ch)}
                activeOpacity={0.75}
                style={[
                  styles.chCell,
                  { width: cellW, height: cellW },
                  done && styles.chCellDone,
                  isNext && styles.chCellNext,
                ]}
              >
                <Text style={[
                  styles.chCellText,
                  done && styles.chCellTextDone,
                  isNext && styles.chCellTextNext,
                ]}>
                  {ch}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      )}
    </View>
  );
});

export default function BibleReadingMapScreen({ navigation }: RootStackScreenProps<'BibleReadingMap'>) {
  tallyRender('BibleReadingMapScreen');
  const insets = useSafeAreaInsets();
  const { width: screenW } = useWindowDimensions();
  const t = useT();
  const { read } = useReadChapters();
  const { current: translation } = useTranslation();

  const [filter, setFilter] = useState<FilterTab>('all');
  const [expandedSlug, setExpandedSlug] = useState<string | null>(null);

  const map = useMemo(() => buildBibleReadingMap(read), [read]);
  const visibleBooks = useMemo(
    () => (filter === 'all' ? map.books : map.books.filter(b => b.testament === filter)),
    [map.books, filter],
  );

  // 8 chapter cells per row inside a book card (padding 14*2 + borderWidth 1*2 = 30).
  const cellW = Math.max(30, Math.floor((screenW - P * 2 - 30 - 7 * 6) / 8));

  const openChapter = useCallback((bookSlug: string, chapter: number) => {
    AsyncStorage.setItem('bible:last-read', JSON.stringify({ bookSlug, chapter })).catch(() => {});
    navigation.navigate('Tabs', {
      screen: 'bible',
      params: { jump: { bookSlug, chapter } },
    });
  }, [navigation]);

  const toggleExpand = useCallback((slug: string) => {
    setExpandedSlug(prev => (prev === slug ? null : slug));
  }, []);

  const renderBookItem = useCallback<ListRenderItem<BookMapItem>>(({ item }) => (
    <BookMapCard
      item={item}
      name={localizeBookName(translation.code, item.slug, item.slug)}
      isExpanded={expandedSlug === item.slug}
      cellW={cellW}
      rereadLabel={t('readingMap.reread')}
      nextLabel={t('readingMap.chShort', { ch: item.nextUnreadChapter })}
      onToggleExpand={toggleExpand}
      onOpenChapter={openChapter}
    />
  ), [translation.code, expandedSlug, cellW, t, toggleExpand, openChapter]);

  const listHeader = useMemo(() => (
    <>
      {/* Overall Bible progress hero */}
      <StaggerReveal delay={0} distance={14} style={styles.heroCard}>
        <View style={styles.heroTopRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.heroKicker}>{t('readingMap.overall')}</Text>
            <RollingNumber
              value={map.overall.percent}
              from={0}
              duration={640}
              delay={120}
              suffix="%"
              style={styles.heroBig}
            />
            <Text style={styles.heroSub}>
              {t('readingMap.chaptersProgress', {
                read: map.overall.readChapters,
                total: map.overall.totalChapters,
              })}
            </Text>
          </View>
          <View style={styles.heroBadge}>
            <Feather name="book-open" size={20} color={ROSE} />
            <Text style={styles.heroBadgeNum}>
              {map.overall.booksCompleted}/{map.overall.totalBooks}
            </Text>
            <Text style={styles.heroBadgeLabel} numberOfLines={1}>
              {t('readingMap.booksCompleted')}
            </Text>
          </View>
        </View>

        <AnimatedProgressBar
          pct={map.overall.percent}
          prevPct={0}
          delay={120}
          duration={780}
          color={ROSE}
          trackColor={INK_06}
          height={10}
          shimmer
          style={{ marginBottom: 14 }}
        />

        <View style={styles.testamentSplit}>
          <View style={styles.testamentBox}>
            <View style={styles.testamentHead}>
              <Text style={styles.testamentName}>{t('readingMap.ot')}</Text>
              <Text style={styles.testamentPct}>{map.ot.percent}%</Text>
            </View>
            <AnimatedProgressBar
              pct={map.ot.percent}
              prevPct={0}
              delay={220}
              duration={720}
              color={ROSE}
              trackColor={INK_06}
              height={6}
              shimmer
            />
            <Text style={styles.testamentSub}>
              {map.ot.readChapters}/{map.ot.totalChapters} · {map.ot.booksCompleted}/{map.ot.totalBooks}
            </Text>
          </View>

          <View style={styles.testamentBox}>
            <View style={styles.testamentHead}>
              <Text style={styles.testamentName}>{t('readingMap.nt')}</Text>
              <Text style={styles.testamentPct}>{map.nt.percent}%</Text>
            </View>
            <AnimatedProgressBar
              pct={map.nt.percent}
              prevPct={0}
              delay={280}
              duration={720}
              color={LAV}
              trackColor={INK_06}
              height={6}
              shimmer
            />
            <Text style={styles.testamentSub}>
              {map.nt.readChapters}/{map.nt.totalChapters} · {map.nt.booksCompleted}/{map.nt.totalBooks}
            </Text>
          </View>
        </View>
      </StaggerReveal>

      {/* Testament filter pills */}
      <View style={styles.filterRow}>
        {([
          { id: 'all' as const, label: t('readingMap.filter.all', { n: map.overall.totalBooks }) },
          { id: 'OT' as const, label: t('readingMap.filter.ot', { n: map.ot.totalBooks }) },
          { id: 'NT' as const, label: t('readingMap.filter.nt', { n: map.nt.totalBooks }) },
        ]).map(tab => {
          const active = filter === tab.id;
          return (
            <TouchableOpacity
              key={tab.id}
              onPress={() => setFilter(tab.id)}
              activeOpacity={0.85}
              style={[styles.filterPill, active && styles.filterPillActive]}
            >
              <Text
                style={[styles.filterPillText, active && styles.filterPillTextActive]}
                numberOfLines={1}
              >
                {tab.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <Text style={styles.hint}>{t('readingMap.tapHint')}</Text>
    </>
  ), [map, filter, t]);

  return (
    <View style={[styles.root, { paddingTop: insets.top + 8 }]}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn} hitSlop={10}>
          <Feather name="chevron-left" size={26} color={TXT} />
        </TouchableOpacity>
        <Text style={styles.headerTitle} numberOfLines={1}>{t('readingMap.title')}</Text>
        <View style={styles.backBtn} />
      </View>

      <FlatList
        data={visibleBooks}
        keyExtractor={item => item.slug}
        renderItem={renderBookItem}
        ListHeaderComponent={listHeader}
        extraData={expandedSlug}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 32 }]}
        initialNumToRender={12}
        maxToRenderPerBatch={10}
        windowSize={7}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: SCREEN_BG },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: P,
    paddingBottom: 6,
  },
  backBtn: { width: 40, height: 40, alignItems: 'flex-start', justifyContent: 'center' },
  headerTitle: { flex: 1, textAlign: 'center', marginHorizontal: 8, fontSize: 18, fontWeight: '600', fontFamily: FONTS.loraBold, color: TXT },
  scroll: { paddingHorizontal: P, paddingTop: 10 },

  heroCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: CARD_RADIUS,
    padding: 18,
    borderWidth: 1,
    borderColor: INK_06,
    marginBottom: 14,
  },
  heroTopRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  heroKicker: {
    fontSize: 12,
    fontFamily: FONTS.latoBold,
    fontWeight: '700',
    color: ROSE,
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  heroBig: {
    fontSize: 34,
    fontFamily: FONTS.loraBold,
    fontWeight: '600',
    color: TXT,
    marginTop: 2,
  },
  heroSub: { fontSize: 13.5, fontFamily: FONTS.lato, color: TXTSUB, marginTop: 2 },
  heroBadge: {
    backgroundColor: ROSE_WASH,
    borderRadius: CARD_RADIUS,
    paddingVertical: 12,
    paddingHorizontal: 14,
    alignItems: 'center',
    minWidth: 96,
  },
  heroBadgeNum: {
    fontSize: 18,
    fontFamily: FONTS.latoBold,
    fontWeight: '700',
    color: TXT,
    marginTop: 4,
  },
  heroBadgeLabel: { fontSize: 12, fontFamily: FONTS.lato, color: TXTSUB, marginTop: 2 },
  heroTrack: {
    height: 8,
    borderRadius: 4,
    backgroundColor: INK_06,
    overflow: 'hidden',
    marginTop: 14,
  },
  heroFill: { height: '100%', borderRadius: 4, backgroundColor: ROSE },
  testamentSplit: { flexDirection: 'row', gap: 12, marginTop: 16 },
  testamentBox: {
    flex: 1,
    backgroundColor: SCREEN_BG,
    borderRadius: BTN_RADIUS,
    padding: 12,
  },
  testamentHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  testamentName: { fontSize: 13, fontFamily: FONTS.latoBold, fontWeight: '700', color: TXT },
  testamentPct: { fontSize: 13, fontFamily: FONTS.latoBold, fontWeight: '700', color: TXTSUB },
  testamentSub: { fontSize: 12, fontFamily: FONTS.lato, color: TXTSUB, marginTop: 6 },

  filterRow: { flexDirection: 'row', gap: 8, marginBottom: 8 },
  filterPill: {
    flex: 1,
    paddingVertical: 9,
    paddingHorizontal: 10,
    borderRadius: BTN_RADIUS,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: INK_06,
    alignItems: 'center',
  },
  filterPillActive: { backgroundColor: ROSE, borderColor: ROSE },
  filterPillText: { fontSize: 13, fontFamily: FONTS.latoBold, fontWeight: '700', color: TXTSUB },
  filterPillTextActive: { color: '#FFFFFF' },
  hint: { fontSize: 12.5, fontFamily: FONTS.lato, color: TXTSUB, marginBottom: 10 },

  list: { gap: 10 },
  bookCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: CARD_RADIUS,
    padding: 14,
    borderWidth: 1,
    borderColor: INK_06,
  },
  bookRowTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  bookInfoHit: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
  ordinalBadge: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: INK_06,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ordinalBadgeDone: { backgroundColor: GREEN_DONE },
  ordinalText: { fontSize: 12, fontFamily: FONTS.latoBold, fontWeight: '700', color: TXTSUB },
  bookMeta: { flex: 1 },
  bookTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 6,
  },
  bookName: { flex: 1, fontSize: 15, fontFamily: FONTS.latoBold, fontWeight: '700', color: TXT },
  bookCount: { fontSize: 12.5, fontFamily: FONTS.latoBold, fontWeight: '700', color: TXTSUB },
  barTrack: { height: 6, borderRadius: 3, backgroundColor: INK_06, overflow: 'hidden' },
  barFill: { height: '100%', borderRadius: 3 },
  jumpBtn: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: BTN_RADIUS,
    backgroundColor: ROSE_WASH,
  },
  jumpBtnDone: { backgroundColor: GREEN_WASH },
  jumpBtnText: { fontSize: 12.5, fontFamily: FONTS.latoBold, fontWeight: '700', color: ROSE },
  jumpBtnTextDone: { color: VERDICT_GREEN },

  chapterMatrix: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: INK_06,
  },
  chCell: {
    borderRadius: 8,
    backgroundColor: SCREEN_BG,
    borderWidth: 1,
    borderColor: INK_10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chCellDone: { backgroundColor: GREEN_DONE, borderColor: GREEN_DONE },
  chCellNext: { backgroundColor: ROSE_WASH, borderColor: ROSE },
  chCellText: { fontSize: 12, fontFamily: FONTS.lato, color: TXTSUB },
  chCellTextDone: { color: '#FFFFFF', fontFamily: FONTS.latoBold, fontWeight: '700' },
  chCellTextNext: { color: ROSE, fontFamily: FONTS.latoBold, fontWeight: '700' },
});
