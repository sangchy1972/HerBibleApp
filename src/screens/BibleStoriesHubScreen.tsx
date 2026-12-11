import React, { useMemo } from 'react';
import {
  Image,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Feather from '@expo/vector-icons/Feather';
import {
  BG,
  CARD_RADIUS,
  FONTS,
  GREEN_DONE,
  IMAGE_RADIUS,
  P,
  ROSE,
  SURFACE_WARM,
  TXT,
  TXTSUB,
} from '../constants/theme';
import {
  BIBLE_STORIES_CATALOG,
  BIBLE_STORY_SERIES_TITLE,
  bibleStoryCoverUrl,
  type BibleStoryMeta,
  type BibleStorySeriesId,
} from '../constants/bibleStoriesCatalog';
import { useBibleStories } from '../state/BibleStoriesContext';
import { useUILanguage } from '../state/UILanguageContext';
import { useT } from '../i18n/useT';
import { showInterstitialAfterNavigation } from '../services/ads';
import type { LanguageCode } from '../state/TranslationsContext';
import type { RootStackScreenProps } from '../navigation/types';

const EP01_FALLBACK = require('../../assets/story_ep01_hagar.webp');
const SERIES_ORDER: BibleStorySeriesId[] = ['women-of-grace', 'timeless-encounters'];

export default function BibleStoriesHubScreen({
  navigation,
}: RootStackScreenProps<'BibleStoriesHub'>) {
  const insets = useSafeAreaInsets();
  const t = useT();
  const { lang } = useUILanguage();
  const langKey = lang as LanguageCode;
  const { isCompleted, completedCount, totalCount } = useBibleStories();

  const grouped = useMemo(() => {
    return SERIES_ORDER.map(seriesId => ({
      seriesId,
      title: BIBLE_STORY_SERIES_TITLE[seriesId][langKey] ?? BIBLE_STORY_SERIES_TITLE[seriesId].en,
      episodes: BIBLE_STORIES_CATALOG.filter(e => e.seriesId === seriesId),
    }));
  }, [langKey]);

  const pct = Math.round((completedCount / Math.max(1, totalCount)) * 100);

  const renderRow = (ep: BibleStoryMeta) => {
    const done = isCompleted(ep.id);
    const title = ep.title[langKey] ?? ep.title.en;
    return (
      <TouchableOpacity
        key={ep.id}
        onPress={() => {
          navigation.navigate('BibleStory', { id: ep.id, from: 'hub' });
          showInterstitialAfterNavigation('story_step');
        }}
        activeOpacity={0.85}
        style={styles.row}
        accessibilityRole="button"
      >
        <View style={[styles.thumbWrap, { backgroundColor: ep.accentBg }]}>
          {ep.id === 'ep01-hagar' && (
            <Image source={EP01_FALLBACK} style={StyleSheet.absoluteFillObject} resizeMode="cover" />
          )}
          <Image
            source={{ uri: bibleStoryCoverUrl(ep.id) }}
            style={styles.thumb}
            resizeMode="cover"
          />
        </View>
        <View style={styles.rowBody}>
          <Text style={styles.rowMeta}>
            {t('bibleStories.epShort', { n: ep.episodeNumber })} · {t('bibleStories.minShort', { n: ep.durationMin })}
          </Text>
          <Text style={styles.rowTitle} numberOfLines={2}>
            {title}
          </Text>
        </View>
        {done ? (
          <View style={styles.doneDot}>
            <Feather name="check" size={14} color="#FFFFFF" />
          </View>
        ) : (
          <Feather name="chevron-right" size={20} color={TXTSUB} />
        )}
      </TouchableOpacity>
    );
  };

  return (
    <View style={[styles.root, { paddingTop: insets.top + 8 }]}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn} hitSlop={10}>
          <Feather name="chevron-left" size={24} color={TXT} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{t('bibleStories.hubTitle')}</Text>
        <View style={styles.backBtn} />
      </View>

      <ScrollView
        contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 32 }]}
        showsVerticalScrollIndicator={false}
      >
        {/* Season 1 progress summary */}
        <View style={styles.progressCard}>
          <View style={styles.progressHead}>
            <Text style={styles.progressLabel}>{t('bibleStories.season1')}</Text>
            <Text style={styles.progressNum}>
              {completedCount} / {totalCount}
            </Text>
          </View>
          <View style={styles.track}>
            <View style={[styles.fill, { width: `${pct}%` }]} />
          </View>
        </View>

        {grouped.map(section => (
          <View key={section.seriesId} style={styles.section}>
            <Text style={styles.sectionTitle}>{section.title}</Text>
            <View style={styles.list}>{section.episodes.map(renderRow)}</View>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: BG },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: P - 6,
    paddingBottom: 10,
  },
  backBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  headerTitle: {
    fontSize: 20,
    fontFamily: FONTS.loraBold,
    fontWeight: '600',
    color: TXT,
  },
  scroll: { paddingHorizontal: P, paddingTop: 6, gap: 24 },
  progressCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: CARD_RADIUS,
    padding: 16,
    gap: 10,
  },
  progressHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  progressLabel: {
    fontSize: 15,
    fontFamily: FONTS.latoBold,
    fontWeight: '700',
    color: TXT,
  },
  progressNum: {
    fontSize: 15,
    fontFamily: FONTS.latoBold,
    fontWeight: '700',
    color: ROSE,
    fontVariant: ['tabular-nums'],
  },
  track: {
    height: 6,
    borderRadius: 3,
    backgroundColor: SURFACE_WARM,
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    borderRadius: 3,
    backgroundColor: ROSE,
  },
  section: { gap: 12 },
  sectionTitle: {
    fontSize: 20,
    fontFamily: FONTS.loraBold,
    fontWeight: '600',
    color: TXT,
  },
  list: { gap: 10 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: '#FFFFFF',
    borderRadius: CARD_RADIUS,
    padding: 12,
  },
  thumbWrap: {
    width: 96,
    height: 70,
    borderRadius: IMAGE_RADIUS,
    overflow: 'hidden',
    flexShrink: 0,
  },
  thumb: { width: '100%', height: '100%' },
  rowBody: { flex: 1, minWidth: 0, gap: 4 },
  rowMeta: {
    fontSize: 14,
    fontFamily: FONTS.lato,
    color: TXTSUB,
  },
  rowTitle: {
    fontSize: 16.5,
    lineHeight: 22,
    fontFamily: FONTS.loraBold,
    fontWeight: '600',
    color: TXT,
  },
  doneDot: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: GREEN_DONE,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
