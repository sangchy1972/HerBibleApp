import React, { useEffect, useState } from 'react';
import { Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Feather from '@expo/vector-icons/Feather';
import { CARD_RADIUS, FONTS, IMAGE_RADIUS, ROSE, TXT, TXTSUB } from '../../constants/theme';
import {
  BIBLE_STORY_SERIES_TITLE,
  bibleStoryCoverUrl,
} from '../../constants/bibleStoriesCatalog';
import { useBibleStories } from '../../state/BibleStoriesContext';
import { useUILanguage } from '../../state/UILanguageContext';
import { useT } from '../../i18n/useT';
import type { LanguageCode } from '../../state/TranslationsContext';

const EP01_FALLBACK = require('../../../assets/story_ep01_hagar.webp');

// Touchpoint #1 — Home screen weaving card for the 12-episode Bible Stories MVP.
// Flat warm-white editorial card, zero borders/shadows, 10px photo thumbnail,
// crisp >=14pt metadata and concise "2 min" badge per docs/design-principles.md.
export default function BibleStoriesHomeCard({
  onOpenEpisode,
  onOpenHub,
}: {
  onOpenEpisode: (id: string) => void;
  onOpenHub: () => void;
}) {
  const t = useT();
  const { lang } = useUILanguage();
  const langKey = lang as LanguageCode;
  const { nextUnreadEpisode, completedCount, totalCount } = useBibleStories();
  const [broken, setBroken] = useState(false);

  const ep = nextUnreadEpisode();
  useEffect(() => { setBroken(false); }, [ep.id]);
  const seriesTitle = BIBLE_STORY_SERIES_TITLE[ep.seriesId][langKey]
    ?? BIBLE_STORY_SERIES_TITLE[ep.seriesId].en;
  const title = ep.title[langKey] ?? ep.title.en;

  return (
    <View style={styles.card}>
      <View style={styles.headerRow}>
        <Text style={styles.sectionLabel}>{t('bibleStories.hubTitle')}</Text>
        <TouchableOpacity onPress={onOpenHub} hitSlop={8} style={styles.allLink} activeOpacity={0.75}>
          <Text style={styles.allText}>
            {completedCount}/{totalCount}
          </Text>
          <Feather name="chevron-right" size={16} color={ROSE} />
        </TouchableOpacity>
      </View>

      <TouchableOpacity
        onPress={() => onOpenEpisode(ep.id)}
        activeOpacity={0.85}
        style={styles.bodyRow}
        accessibilityRole="button"
      >
        <View style={[styles.thumbWrap, { backgroundColor: ep.accentBg }]}>
          {ep.id === 'ep01-hagar' && (
            <Image source={EP01_FALLBACK} style={StyleSheet.absoluteFillObject} resizeMode="cover" />
          )}
          {!broken && (
            <Image
              source={{ uri: bibleStoryCoverUrl(ep.id) }}
              style={styles.thumb}
              resizeMode="cover"
              onError={() => setBroken(true)}
            />
          )}
        </View>
        <View style={styles.copy}>
          <Text style={styles.meta} numberOfLines={1}>
            {seriesTitle} · {t('bibleStories.minShort', { n: ep.durationMin })}
          </Text>
          <Text style={styles.title} numberOfLines={2}>
            {title}
          </Text>
        </View>
        <Feather name="chevron-right" size={20} color={ROSE} />
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: CARD_RADIUS,
    padding: 16,
    gap: 12,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionLabel: {
    fontSize: 18,
    fontFamily: FONTS.loraBold,
    fontWeight: '600',
    color: TXT,
  },
  allLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  allText: {
    fontSize: 14,
    fontFamily: FONTS.latoBold,
    fontWeight: '700',
    color: ROSE,
    fontVariant: ['tabular-nums'],
  },
  bodyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  thumbWrap: {
    width: 92,
    height: 68,
    borderRadius: IMAGE_RADIUS,
    overflow: 'hidden',
    flexShrink: 0,
  },
  thumb: { width: '100%', height: '100%' },
  copy: { flex: 1, minWidth: 0, gap: 4 },
  meta: {
    fontSize: 14,
    fontFamily: FONTS.lato,
    color: TXTSUB,
  },
  title: {
    fontSize: 17,
    lineHeight: 22.5,
    fontFamily: FONTS.loraBold,
    fontWeight: '600',
    color: TXT,
  },
});
