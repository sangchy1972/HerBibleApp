import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View, Text, FlatList, TouchableOpacity, StyleSheet, Dimensions, type ViewToken,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import Feather from '@expo/vector-icons/Feather';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAudioPlayer } from 'expo-audio';
import {
  AFFIRMATION_CATEGORIES,
  filterAffirmations,
  type AffirmationCategory,
  type BibleAffirmation,
} from '../constants/affirmations';
import { ROSE, FONTS, BTN_RADIUS } from '../constants/theme';
import { useUILanguage } from '../state/UILanguageContext';
import { useTranslation } from '../state/TranslationsContext';
import { useDisplayScale } from '../state/DisplayScaleContext';
import { usePrayerBackgrounds } from '../state/PrayerBackgroundsContext';
import { useSavedVerses } from '../state/SavedVersesContext';
import { usePremium } from '../state/PremiumContext';
import { useAdAudioPause } from '../services/adAudio';
import { maybeShowInterstitial } from '../services/ads';
import { localizeReference } from '../services/parseReference';
import { logEvent } from '../services/firebase';
import ShareVerseSheet from '../components/ShareVerseSheet';
import SavedToast, { useToast } from '../components/shared/SavedToast';
import { useT } from '../i18n/useT';
import type { RootStackScreenProps } from '../navigation/types';

// Vertical snap-scrolling Daily Bible Affirmations feed (PRD-2).
// Zero-friction emotional comfort flow reusing PrayerBackgrounds audio,
// ShareVerseSheet (with 9:19.5 Lock-Screen Wallpaper), SavedVerses, and
// DisplayScaleContext. Strictly respects global 60s ad pacing & Premium ad-free.

const { height: WIN_H, width: WIN_W } = Dimensions.get('window');

const CARD_PALETTES: readonly [string, string, string][] = [
  ['#4A264A', '#8B3E62', '#D47B8F'],
  ['#2A2652', '#524486', '#8E7AC6'],
  ['#3B2D4D', '#764B75', '#B97898'],
  ['#25344D', '#3E5E82', '#7BA2C4'],
];

export default function AffirmationsScreen({ navigation, route }: RootStackScreenProps<'Affirmations'>) {
  const insets = useSafeAreaInsets();
  const t = useT();
  const { lang } = useUILanguage();
  const { current: translation } = useTranslation();
  const { fs } = useDisplayScale();
  const prayerBg = usePrayerBackgrounds();
  const { addVerse, hasVerse } = useSavedVerses();
  const { hasPremium } = usePremium();
  const { toast, show: showToast } = useToast(2200);

  const initialCat = (route.params?.category as AffirmationCategory | undefined) ?? 'all';
  const [category, setCategory] = useState<AffirmationCategory>(
    AFFIRMATION_CATEGORIES.some(c => c.id === initialCat) ? initialCat : 'all',
  );
  const [musicOn, setMusicOn] = useState(true);
  const [shareItem, setShareItem] = useState<BibleAffirmation | null>(null);
  const [seenCount, setSeenCount] = useState(1);
  const seenIdsRef = useRef<Set<string>>(new Set());
  const celebratedRef = useRef(false);
  const adOfferedRef = useRef(false);

  const items = useMemo(() => filterAffirmations(category), [category]);
  const slot = new Date().getHours() >= 18 || new Date().getHours() < 4 ? 'evening' : 'morning';
  const musicSource = useMemo(() => prayerBg.audioFor(slot), [prayerBg, slot]);
  const player = useAudioPlayer(musicSource);
  const musicOnRef = useRef(musicOn);
  musicOnRef.current = musicOn;

  useEffect(() => {
    logEvent('affirmations_open', { category });
  }, [category]);

  useEffect(() => {
    try {
      player.loop = true;
      player.volume = 0.45;
      if (musicOn) player.play();
      else player.pause();
    } catch {}
  }, [player, musicOn, musicSource]);

  useEffect(() => () => {
    try { player.pause(); } catch {}
  }, [player]);

  useAdAudioPause(
    () => {
      const was = musicOnRef.current;
      if (was) { try { player.pause(); } catch {} }
      return was;
    },
    () => {
      if (musicOnRef.current) { try { player.play(); } catch {} }
    },
  );

  const onViewableItemsChanged = useRef(({ viewableItems }: { viewableItems: ViewToken[] }) => {
    const first = viewableItems[0]?.item as BibleAffirmation | undefined;
    if (!first) return;
    if (!seenIdsRef.current.has(first.id)) {
      seenIdsRef.current.add(first.id);
      const count = seenIdsRef.current.size;
      setSeenCount(count);
      if (count === 5 && !celebratedRef.current) {
        celebratedRef.current = true;
        showToast(t('affirmations.done5Toast'));
        logEvent('affirmations_milestone_5');
      }
      if (count >= 7 && !adOfferedRef.current && !hasPremium) {
        adOfferedRef.current = true;
        void maybeShowInterstitial('nav');
      }
    }
  }).current;

  const viewabilityConfig = useRef({ itemVisiblePercentThreshold: 65 }).current;

  const renderItem = useCallback(({ item, index }: { item: BibleAffirmation; index: number }) => {
    const palette = CARD_PALETTES[index % CARD_PALETTES.length];
    const copy = item.text[lang] ?? item.text.en;
    const refLabel = localizeReference(translation.code, item.verseRef);
    const saved = hasVerse(refLabel);

    return (
      <LinearGradient colors={palette} start={{ x: 0.1, y: 0 }} end={{ x: 0.9, y: 1 }} style={styles.page}>
        <View style={[styles.pageContent, { paddingTop: insets.top + 110, paddingBottom: insets.bottom + 42 }]}>
          <View style={styles.centerBlock}>
            <View style={styles.quoteMark}>
              <Feather name="sun" size={24} color="rgba(255,255,255,0.85)" />
            </View>
            <Text style={[styles.affirmationText, { fontSize: fs(26, 33), lineHeight: Math.round(fs(26, 33) * 1.38) }]}>
              {copy}
            </Text>
            <TouchableOpacity
              style={styles.refPill}
              activeOpacity={0.82}
              onPress={() => {
                navigation.navigate('Tabs', {
                  screen: 'bible',
                  params: {
                    focus: {
                      bookSlug: item.bookSlug,
                      chapter: item.chapter,
                      verseStart: item.verse,
                      verseEnd: item.verse,
                    },
                  },
                });
              }}
            >
              <Feather name="book-open" size={14} color="#FFFFFF" />
              <Text style={styles.refPillText}>{refLabel}</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.bottomActions}>
            <TouchableOpacity
              style={styles.actionCircle}
              activeOpacity={0.82}
              onPress={() => {
                addVerse(refLabel, copy);
                showToast(t('affirmations.savedToast'));
                logEvent('affirmations_save', { id: item.id });
              }}
            >
              <Ionicons name={saved ? 'heart' : 'heart-outline'} size={24} color={saved ? '#FF9EB8' : '#FFFFFF'} />
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.actionCircle}
              activeOpacity={0.82}
              onPress={() => setShareItem(item)}
            >
              <Feather name="share-2" size={22} color="#FFFFFF" />
            </TouchableOpacity>
          </View>

          {index === 0 && (
            <View style={styles.swipeHint}>
              <Feather name="chevron-up" size={16} color="rgba(255,255,255,0.75)" />
              <Text style={styles.swipeHintText}>{t('affirmations.swipeHint')}</Text>
            </View>
          )}
        </View>
      </LinearGradient>
    );
  }, [lang, translation.code, hasVerse, addVerse, showToast, t, fs, insets.top, insets.bottom, navigation]);

  return (
    <View style={styles.root}>
      <FlatList
        data={items}
        keyExtractor={(it) => it.id}
        renderItem={renderItem}
        pagingEnabled
        showsVerticalScrollIndicator={false}
        decelerationRate="fast"
        snapToInterval={WIN_H}
        snapToAlignment="start"
        onViewableItemsChanged={onViewableItemsChanged}
        viewabilityConfig={viewabilityConfig}
      />

      {/* Floating top chrome */}
      <View style={[styles.topChrome, { paddingTop: insets.top + 8 }]} pointerEvents="box-none">
        <View style={styles.topRow}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={styles.iconBtn} hitSlop={10}>
            <Feather name="chevron-left" size={26} color="#FFFFFF" />
          </TouchableOpacity>
          <View style={styles.progressPill}>
            <Text style={styles.progressText}>{t('affirmations.counter', { n: Math.min(seenCount, 5) })}</Text>
          </View>
          <TouchableOpacity onPress={() => setMusicOn(m => !m)} style={styles.iconBtn} hitSlop={10}>
            <Feather name={musicOn ? 'volume-2' : 'volume-x'} size={21} color="#FFFFFF" />
          </TouchableOpacity>
        </View>

        <FlatList
          horizontal
          data={AFFIRMATION_CATEGORIES}
          keyExtractor={(c) => c.id}
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.catRow}
          renderItem={({ item: c }) => {
            const on = c.id === category;
            return (
              <TouchableOpacity
                onPress={() => setCategory(c.id)}
                style={[styles.catChip, on && styles.catChipOn]}
                activeOpacity={0.85}
              >
                <Text style={[styles.catText, on && styles.catTextOn]}>{t(c.labelKey)}</Text>
              </TouchableOpacity>
            );
          }}
        />
      </View>

      {shareItem && (
        <ShareVerseSheet
          reference={localizeReference(translation.code, shareItem.verseRef)}
          text={shareItem.text[lang] ?? shareItem.text.en}
          bgSource={prayerBg.imageFor(slot)}
          onClose={() => setShareItem(null)}
        />
      )}

      <SavedToast text={toast} bottom={insets.bottom + 24} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#2A1B3D' },
  page: { width: WIN_W, height: WIN_H },
  pageContent: {
    flex: 1,
    paddingHorizontal: 28,
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  centerBlock: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  quoteMark: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 24,
  },
  affirmationText: {
    fontFamily: FONTS.loraBold,
    fontWeight: '600',
    color: '#FFFFFF',
    textAlign: 'center',
  },
  refPill: {
    marginTop: 24,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.18)',
  },
  refPillText: {
    fontSize: 14,
    fontFamily: FONTS.latoBold,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: 0.3,
  },
  bottomActions: {
    flexDirection: 'row',
    gap: 18,
    marginBottom: 14,
  },
  actionCircle: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  swipeHint: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 4,
  },
  swipeHintText: { fontSize: 12.5, fontFamily: FONTS.lato, color: 'rgba(255,255,255,0.78)' },
  topChrome: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 10,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    marginBottom: 10,
  },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(0,0,0,0.22)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  progressPill: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(0,0,0,0.24)',
  },
  progressText: { fontSize: 12.5, fontFamily: FONTS.latoBold, fontWeight: '700', color: '#FFFFFF' },
  catRow: { paddingHorizontal: 14, gap: 8 },
  catChip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: BTN_RADIUS,
    backgroundColor: 'rgba(255,255,255,0.16)',
  },
  catChipOn: { backgroundColor: '#FFFFFF' },
  catText: { fontSize: 13, fontFamily: FONTS.latoBold, fontWeight: '700', color: '#FFFFFF' },
  catTextOn: { color: ROSE },
});
