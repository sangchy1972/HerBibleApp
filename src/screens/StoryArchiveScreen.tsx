import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, FlatList, Image } from 'react-native';
import Feather from '@expo/vector-icons/Feather';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ROSE, TXT, TXTSUB, BG, P, CARD_RADIUS, FONTS, GREEN_DONE, INK_06 } from '../constants/theme';
import { storyPhotoUrl, storyText, type StoryIndexPiece } from '../constants/stories';
import { useStories } from '../state/StoriesContext';
import { usePlanCompletion } from '../state/PlanCompletionContext';
import { useUILanguage } from '../state/UILanguageContext';
import { useT } from '../i18n/useT';
import type { RootStackScreenProps } from '../navigation/types';

// Every story that has opened on this device, newest first (dev-guide §11d).
// Future stories are never listed or teased. A finished older story counts
// exactly like the current one.
const THUMB = 64;
const FALLBACK = require('../../assets/follow_him_day.webp');

function Thumb({ file }: { file: string }) {
  const [broken, setBroken] = useState(false);
  return <Image source={broken ? FALLBACK : { uri: storyPhotoUrl(file) }} style={styles.thumb} resizeMode="cover" onError={() => setBroken(true)} />;
}

export default function StoryArchiveScreen({ navigation }: RootStackScreenProps<'StoryArchive'>) {
  const insets = useSafeAreaInsets();
  const t = useT();
  const { lang } = useUILanguage();
  const { unlocked, isRead } = useStories();
  const { hydrated } = usePlanCompletion();

  const row = ({ item }: { item: StoryIndexPiece }) => {
    const read = hydrated && isRead(item.id);
    return (
      <TouchableOpacity onPress={() => navigation.navigate('Story', { id: item.id, src: 'archive' })} style={styles.row} activeOpacity={0.75} accessibilityRole="button">
        <Thumb file={item.photo} />
        <View style={styles.rowText}>
          <Text style={styles.rowTitle} numberOfLines={2} maxFontSizeMultiplier={1.3}>{storyText(item.title, lang)}</Text>
          <Text style={styles.rowMeta} numberOfLines={1} maxFontSizeMultiplier={1.3}>
            {t('story.n', { n: item.n })} · {t('story.minRead', { n: item.minutes[lang] ?? item.minutes.en ?? 3 })}
          </Text>
        </View>
        {read ? <Feather name="check-circle" size={20} color={GREEN_DONE} /> : <Feather name="chevron-right" size={20} color={TXTSUB} />}
      </TouchableOpacity>
    );
  };

  return (
    <View style={[styles.root, { paddingTop: insets.top + 8 }]}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.headerBtn} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('common.back')}>
          <Feather name="chevron-left" size={26} color={TXT} />
        </TouchableOpacity>
        <Text style={styles.headerTitle} maxFontSizeMultiplier={1.3}>{t('story.archive.title')}</Text>
        <View style={styles.headerBtn} />
      </View>
      <FlatList
        data={unlocked}
        keyExtractor={(p) => p.id}
        renderItem={row}
        contentContainerStyle={[styles.list, { paddingBottom: insets.bottom + 32 }]}
        showsVerticalScrollIndicator={false}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: BG },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: P - 6, marginBottom: 8 },
  headerBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { flex: 1, textAlign: 'center', fontSize: 20, fontWeight: '600', fontFamily: FONTS.loraBold, color: TXT },
  list: { paddingHorizontal: P },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: '#FFFFFF', borderRadius: CARD_RADIUS, padding: 12, marginBottom: 10 },
  thumb: { width: THUMB, height: THUMB, borderRadius: 10, backgroundColor: INK_06 },
  rowText: { flex: 1 },
  rowTitle: { fontSize: 17, lineHeight: 23, fontFamily: FONTS.latoBold, fontWeight: '700', color: TXT },
  rowMeta: { fontSize: 13.5, fontFamily: FONTS.lato, color: TXTSUB, letterSpacing: 0.2, marginTop: 3 },
  accent: { color: ROSE },
});
