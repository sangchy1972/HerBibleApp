import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import {
  View, Text, ScrollView, TouchableOpacity, TextInput, Alert, Switch,
  StyleSheet, ActivityIndicator, AppState, useWindowDimensions, Platform, Modal, BackHandler,
  type NativeSyntheticEvent, type NativeScrollEvent,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Feather from '@expo/vector-icons/Feather';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as Clipboard from 'expo-clipboard';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect, useIsFocused, useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useScreenActive } from '../hooks/useScreenActive';
import { setTabBarHidden, resetTabBarHidden, useTabBarCollapsed } from '../state/immersiveReading';
import Animated, {
  useSharedValue, useAnimatedStyle, withTiming, withSequence, withDelay, withRepeat,
  interpolateColor, Easing, cancelAnimation, runOnJS, useReducedMotion,
  FadeIn, FadeOut, SlideInUp, SlideInDown,
} from 'react-native-reanimated';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { safeEntering } from '../utils/safeEntering';
import { useSheetPan, SheetBackdrop } from '../components/shared/sheetPan';
import { ROSE, ROSE_WASH, BTN_RADIUS, CARD_RADIUS, LAV, TXT, TXTSUB, P, FONTS, SERIF_BODY, SCREEN_BG, INK_06, INK_10 } from '../constants/theme';
import { RECENT_SEARCHES } from '../constants/data';
import { useTranslation, TRANSLATIONS } from '../state/TranslationsContext';
import { audioCompanionEdition, EDITIONS, editionById, type EditionId } from '../constants/editions';
import { READER_THEMES, READER_THEME_OPTS, isReaderThemeId } from '../constants/readerThemes';
import { useReaderTheme } from '../state/ReaderThemeContext';
import { isRedLetterVerse, splitRedLetterSegments } from '../services/redLetter';
import {
  alignParallelVerses, parallelChapterKey, resolveParallelAccess, secondaryChaptersNeeded,
} from '../services/parallelVerses';
import {
  defaultSecondaryEdition, editionShortLabel, loadParallelPrefs, saveParallelPrefs,
  loadParallelPreviewChapter, saveParallelPreviewChapter,
} from '../state/parallelPrefs';
import { usePremium } from '../state/PremiumContext';
import { useSheetSurface } from '../state/promptSurface';
import { useT } from '../i18n/useT';
import { useUILanguage } from '../state/UILanguageContext';
import type { LanguageCode } from '../state/TranslationsContext';
import { bibleStoryForChapter } from '../constants/bibleStoriesCatalog';
import { useSavedVerses } from '../state/SavedVersesContext';
import { useActivity } from '../state/ActivityContext';
import { useHighlights } from '../state/HighlightsContext';
import { useBookmarks } from '../state/BookmarksContext';
import { useReadChapters, TOTAL_BIBLE_CHAPTERS } from '../state/ReadChaptersContext';
import { useCurrentDayYmd } from '../hooks/useCurrentDayYmd';
import { chaptersInBook } from '../constants/bibleBookNames';
import ShareVerseSheet from '../components/ShareVerseSheet';
import { usePrayerBackgrounds } from '../state/PrayerBackgroundsContext';
import VerseNoteSheet from '../components/VerseNoteSheet';
import TabSection from '../components/shared/TabSection';
import ChapterDoneCelebration from '../components/ChapterDoneCelebration';
import { showInterstitialAfterNavigation } from '../services/ads';
import { fetchTranslationIndex, fetchChapter, fetchCommentaryChapter, streamingSearchVerses, type BookSummary, type Verse, type VerseHit, type SearchProgress } from '../services/bibleService';
import { CORPUS_CDN_ROOT } from '../constants/corpus';
import { useAudioPlayer, useAudioPlayerStatus, type AudioPlayer } from 'expo-audio';
import { bibleAudioUrl } from '../constants/bibleAudioCdn';
import { loadTimestamps, verseAtTime, hasAudio, type ChapterTimestamps } from '../services/bibleAudioService';
import {
  loadAutoplayMode, saveAutoplayMode, nextChapterPos, decideAtChapterEnd, sleepDeadlinePassed,
  DEFAULT_AUTOPLAY_MODE, MAX_MISSING_SKIP, type AutoplayMode, type ChapterPos, type SleepTimer,
} from '../services/bibleAutoplay';
import BibleAudioPlayer from '../components/BibleAudioPlayer';
import { useAudioMini } from '../state/AudioMiniContext';
import { applyNarrationAudioMode } from '../services/audioSession';
import { useAdAudioPause } from '../services/adAudio';
import { logEvent } from '../services/firebase';
import { BEDTIME_SLEEP_MIN } from '../services/bedtimePsalm';
import { setNarrationPlaying, setNarrationAdvancing, narrationStopGen } from '../services/narrationState';
import { LEXICON_EDITION_ID, parseLexiconRef, type TaggedChapter, type TaggedSegment } from '../constants/lexicon';
import { loadTaggedChapter } from '../services/lexiconService';
import TaggedVerseText, { type TaggedWord } from '../components/bible/TaggedVerseText';
import LexiconSheet from '../components/bible/LexiconSheet';
import { scaleFont } from '../utils/iosTypeScale';
import { useBibleGuide } from '../state/BibleGuideContext';
import BibleGuideTrigger from '../components/BibleGuideTrigger';
import { useLexiconGuide } from '../state/LexiconGuideContext';
import LexiconGuideTrigger from '../components/LexiconGuideTrigger';
import { pickGuideWord } from '../state/lexiconGuide';
import { measureRefInWindow } from '../state/FirstRunTourContext';
import { adjustFocus } from '../constants/versification';
import { HL_COLORS, getHighlightStyle } from '../constants/highlightColors';
import type { BibleFocus, TabParamList } from '../navigation/types';
import { tallyRender } from '../services/renderStorm';

// Reader font picker — Merriweather sits first per user; Source Serif 4
// and Inter were retired (their entries no longer load on the reader). The
// remaining four cover serif (Merriweather + Lora display) and sans (Lato +
// Noto Sans for CJK) so the picker spans both genres for the seven UI
// languages the app supports.
type FontChoice = 'Merriweather' | 'Lora' | 'Lato' | 'Sans';
const FONT_CHOICES: FontChoice[] = ['Merriweather', 'Lora', 'Lato', 'Sans'];
const FONT_FAMILY: Record<FontChoice, string | undefined> = {
  Merriweather: FONTS.merriweather,
  Lora: FONTS.lora,
  Lato: FONTS.lato,
  Sans: FONTS.sans,
};

// Local-day key for the reading timer's per-day accumulator (`YYYY-MM-DD`).
// Local time intentionally — counters are user-local, not UTC.
function ymdLocal(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// HL_COLORS pulled from the shared module — was previously inlined here
// AND in PlanDayWalk + ProfileScreen, so a sixth color or a tint change
// required edits in three places. Now imported via top-of-file import.

const TOOLBAR_ACTIONS = [
  { label: 'Save', icon: 'heart' },     // matches the "Saved" stat tile + Saved Verses section in Profile
  { label: 'Copy', icon: 'copy' },
  { label: 'Notes', icon: 'edit-2' },
  { label: 'Share', icon: 'share-2' },
  { label: 'Explore', icon: 'zoom-in' },
] as const;

// Maps the internal toolbar `label` (used as a switch key) to its i18n key. The
// "Save" button flips to verseToolbar.saved while the verse is already saved.
const TOOLBAR_LABEL_KEY: Record<typeof TOOLBAR_ACTIONS[number]['label'], string> = {
  Save:    'verseToolbar.save',
  Copy:    'verseToolbar.copy',
  Notes:   'verseToolbar.notes',
  Share:   'verseToolbar.share',
  Explore: 'verseToolbar.explore',
};

function BookDrawer({ onClose, books, currentSlug, currentChapter, onPick, chaptersRead, readingPercent, onOpenReadingMap }: {
  onClose: () => void;
  books: BookSummary[];
  currentSlug: string;
  currentChapter: number;
  onPick: (slug: string, chapter: number) => void;
  chaptersRead: number;
  readingPercent: number;
  onOpenReadingMap: () => void;
}) {
  const insets = useSafeAreaInsets();
  const t = useT();
  // Chapter grid cell size — adapts to screen width so 6 cells fit per row on
  // every phone. Math: usable width = screen − drawer.paddingHorizontal × 2
  // − chapterStrip.paddingHorizontal × 2 (7 + 7); subtract 5 × gap (8 each)
  // for the 5 inter-cell gaps; divide by 6. Height = width × 0.9 per user.
  const { width: screenW } = useWindowDimensions();
  const CHAPTER_STRIP_PAD = 10;
  const CHAPTER_GAP = 8;
  const chapterCellW = Math.max(28, (screenW - P * 2 - CHAPTER_STRIP_PAD * 2 - CHAPTER_GAP * 5) / 6);
  const chapterCellH = chapterCellW * 0.9;
  const currentIdx = books.findIndex(b => b.slug === currentSlug);
  const [expandedSlug, setExpandedSlug] = useState<string | null>(null);
  const [testament, setTestament] = useState<'OT' | 'NT'>(currentIdx >= 39 ? 'NT' : 'OT');

  // OT/NT slices memoized so they only re-allocate when the book index
  // changes (which only happens on translation switch). `visibleBooks` is
  // intentionally derived directly from `testament` toggle below so the
  // tab flip is instant without re-running the slice.
  const otBooks = useMemo(() => books.slice(0, 39), [books]);
  const ntBooks = useMemo(() => books.slice(39, 66), [books]);
  const visibleBooks = testament === 'OT' ? otBooks : ntBooks;
  const baseIdx = testament === 'OT' ? 0 : 39;
  const expandedBook = useMemo(
    () => books.find(b => b.slug === expandedSlug) || null,
    [books, expandedSlug],
  );

  // Sliding-pill animation for OT / NT (mirrors PrayerScreen morning/evening toggle)
  const tabProgress = useSharedValue(testament === 'OT' ? 0 : 1);
  const pillRowWidth = useSharedValue(0);
  useEffect(() => {
    tabProgress.value = withTiming(testament === 'OT' ? 0 : 1, { duration: 500 });
  }, [testament, tabProgress]);
  const indicatorStyle = useAnimatedStyle(() => {
    const w = Math.max(0, (pillRowWidth.value - 6) / 2);
    return {
      width: w,
      transform: [{ translateX: tabProgress.value * w }],
      backgroundColor: ROSE,                                                     // always ROSE per user — was interpolating to LAV when NT was selected
    };
  });
  const otTextStyle = useAnimatedStyle(() => ({
    color: interpolateColor(tabProgress.value, [0, 1], ['#ffffff', TXTSUB]),
  }));
  const ntTextStyle = useAnimatedStyle(() => ({
    color: interpolateColor(tabProgress.value, [0, 1], [TXTSUB, '#ffffff']),
  }));

  // Group books into rows of 3 so we can splice the chapter grid in after the row that contains the expanded book.
  const rows: { row: BookSummary[]; startIdx: number }[] = [];
  for (let i = 0; i < visibleBooks.length; i += 3) {
    rows.push({ row: visibleBooks.slice(i, i + 3), startIdx: i });
  }

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { onClose(); return true; });
    return () => sub.remove();
  }, [onClose]);

  return (
    <View style={styles.drawerOverlay} pointerEvents="box-none">
      <Animated.View
        pointerEvents="none"
        entering={safeEntering(FadeIn.duration(300))}
        style={[StyleSheet.absoluteFillObject, { backgroundColor: 'rgba(30,27,46,0.30)' }]}
      />
      <TouchableOpacity style={StyleSheet.absoluteFillObject} activeOpacity={1} onPress={onClose} />
      <Animated.View
        entering={safeEntering(SlideInUp.duration(500).delay(100).easing(Easing.out(Easing.cubic)))}
        style={[styles.drawer, { paddingTop: insets.top + 16 }]}
      >
        <View style={styles.drawerHeader}>
          <Text style={styles.drawerTitle}>{t('bibleReader.drawerTitle')}</Text>
          <TouchableOpacity onPress={onClose} hitSlop={10}>
            <Feather name="x" size={22} color={TXT} />
          </TouchableOpacity>
        </View>

        <TouchableOpacity
          onPress={onOpenReadingMap}
          activeOpacity={0.85}
          style={styles.readingMapBanner}
        >
          <View style={styles.readingMapBannerIcon}>
            <Feather name="map" size={16} color={ROSE} />
          </View>
          <View style={{ flex: 1 }}>
            <View style={styles.readingMapBannerTop}>
              <Text style={styles.readingMapBannerTitle} numberOfLines={1}>{t('readingMap.title')}</Text>
              <Text style={styles.readingMapBannerPct}>{readingPercent}%</Text>
            </View>
            <View style={styles.readingMapBannerTrack}>
              <View style={[styles.readingMapBannerFill, { width: `${readingPercent}%` }]} />
            </View>
            <Text style={styles.readingMapBannerSub} numberOfLines={1}>
              {t('readingMap.chaptersProgress', { read: chaptersRead, total: TOTAL_BIBLE_CHAPTERS })}
            </Text>
          </View>
          <Feather name="chevron-right" size={18} color={TXTSUB} />
        </TouchableOpacity>

        <View
          style={styles.pillRow}
          onLayout={(e) => { pillRowWidth.value = e.nativeEvent.layout.width; }}
        >
          <Animated.View pointerEvents="none" style={[styles.pillIndicator, indicatorStyle]} />
          <TouchableOpacity
            onPress={() => { setTestament('OT'); setExpandedSlug(null); }}
            style={styles.drawerPill}
            activeOpacity={0.85}
          >
            <Animated.Text
              style={[styles.drawerPillText, otTextStyle]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.8}
            >
              {t('bibleReader.ot.withCount', { n: otBooks.length })}
            </Animated.Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => { setTestament('NT'); setExpandedSlug(null); }}
            style={styles.drawerPill}
            activeOpacity={0.85}
          >
            <Animated.Text
              style={[styles.drawerPillText, ntTextStyle]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.8}
            >
              {t('bibleReader.nt.withCount', { n: ntBooks.length })}
            </Animated.Text>
          </TouchableOpacity>
        </View>

        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 24 }}>
          {rows.map(({ row, startIdx }) => {
            const rowContainsExpanded = expandedBook && row.some(b => b.slug === expandedBook.slug);
            return (
              <React.Fragment key={startIdx}>
                <View style={styles.bookRow}>
                  {row.map((b, j) => {
                    const isCurrent = b.slug === currentSlug;
                    const isExpanded = b.slug === expandedSlug;
                    return (
                      <TouchableOpacity
                        key={b.slug}
                        onPress={() => setExpandedSlug(isExpanded ? null : b.slug)}
                        style={[
                          styles.bookCell,
                          isCurrent && styles.bookCellActive,
                          isExpanded && styles.bookCellExpanded,
                        ]}
                      >
                        <Text style={[styles.bookNum, isCurrent && { color: 'rgba(255,255,255,0.85)' }]}>{String(baseIdx + startIdx + j + 1).padStart(2, '0')}</Text>
                        <Text
                          style={[styles.bookName, isCurrent && { color: '#fff', fontWeight: '700' }]}
                          numberOfLines={1}
                          adjustsFontSizeToFit
                          minimumFontScale={0.8}
                        >{b.name}</Text>
                      </TouchableOpacity>
                    );
                  })}
                  {/* fill remainder of last partial row so flex spacing stays even */}
                  {row.length < 3 && Array.from({ length: 3 - row.length }, (_, k) => (
                    <View key={`spacer-${k}`} style={[styles.bookCell, { opacity: 0 }]} pointerEvents="none" />
                  ))}
                </View>

                {rowContainsExpanded && expandedBook && (
                  <View style={styles.chapterStrip}>
                    {Array.from({ length: expandedBook.chapters }, (_, i) => i + 1).map(ch => {
                      const isCurrent = expandedBook.slug === currentSlug && ch === currentChapter;
                      return (
                        <TouchableOpacity
                          key={ch}
                          onPress={() => onPick(expandedBook.slug, ch)}
                          style={[
                            styles.chapterCell,
                            { width: chapterCellW, height: chapterCellH },
                            isCurrent && styles.chapterCellActive,
                          ]}
                        >
                          <Text style={[styles.chapterNum, isCurrent && { color: '#fff', fontWeight: '700' }]}>{ch}</Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                )}
              </React.Fragment>
            );
          })}
        </ScrollView>
      </Animated.View>
    </View>
  );
}

function SearchOverlay({
  onClose, books, onPick, onPickVerse,
  translationCode, translationSource, currentBookSlug,
}: {
  onClose: () => void;
  books: BookSummary[];
  onPick: (slug: string) => void;
  onPickVerse: (slug: string, chapter: number) => void;
  translationCode: string;
  translationSource: string;
  currentBookSlug: string;
}) {
  const insets = useSafeAreaInsets();
  const t = useT();
  const [q, setQ] = useState('');
  const [recents, setRecents] = useState(RECENT_SEARCHES);
  const [verseHits, setVerseHits] = useState<VerseHit[]>([]);
  const [progress, setProgress] = useState<SearchProgress | null>(null);
  const [done, setDone] = useState(false);
  const inputRef = useRef<TextInput>(null);

  // Android hardware back closes SEARCH, not the screen. Without it back #1 was
  // eaten by the IME and back #2 went to the navigator — leaving the tab (or
  // exiting the app from a fresh stack) with this overlay still mounted over
  // whatever was underneath. Same fix the Explore search carries; this overlay
  // only exists while open, so the handler can never outlive it.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { onClose(); return true; });
    return () => sub.remove();
  }, [onClose]);

  const bookResults = q ? books.filter(b => b.name.toLowerCase().includes(q.toLowerCase())) : null;
  const bookBySlug = (slug: string) => books.find(b => b.slug === slug);

  // Delay the keyboard 400 ms so the overlay's slide-in finishes first.
  useEffect(() => {
    const t = setTimeout(() => inputRef.current?.focus(), 400);
    return () => clearTimeout(t);
  }, []);

  // Streaming cross-Bible search. Cached hits arrive instantly; uncached
  // chapters get fetched + searched in book order (current book first), with
  // progressive results streaming into `verseHits`. New keystrokes abort the
  // in-flight pass via the AbortController.
  useEffect(() => {
    setVerseHits([]);
    setDone(false);
    setProgress(null);
    if (!q.trim()) return;
    const ctrl = new AbortController();
    const debounce = setTimeout(() => {
      streamingSearchVerses(translationCode, translationSource, books, q, {
        signal: ctrl.signal,
        startBookSlug: currentBookSlug,
        onBatch: (batch) => setVerseHits((prev) => prev.concat(batch)),
        onProgress: setProgress,
        onComplete: () => setDone(true),
      }).catch(() => { if (!ctrl.signal.aborted) setDone(true); });   // a rejected pass still ends the "searching…" state
    }, 250);
    return () => { clearTimeout(debounce); ctrl.abort(); };
  }, [q, translationCode, translationSource, books, currentBookSlug]);

  const highlight = (text: string) => {
    const idx = text.toLowerCase().indexOf(q.toLowerCase());
    if (idx < 0) return text;
    const before = text.slice(0, idx);
    const match = text.slice(idx, idx + q.length);
    const after = text.slice(idx + q.length);
    return (
      <>
        {before}
        <Text style={{ color: ROSE, fontWeight: '700' }}>{match}</Text>
        {after}
      </>
    );
  };

  return (
    <View style={styles.searchOverlay}>
      <Animated.View
        entering={safeEntering(FadeIn.duration(300))}
        style={[StyleSheet.absoluteFillObject, { backgroundColor: '#FBF7F6' }]}
      />
      <Animated.View entering={safeEntering(FadeIn.duration(500).delay(100))} style={StyleSheet.absoluteFillObject}>
        <View style={[styles.searchBar, { paddingTop: insets.top + 18 }]}>
          <View style={styles.searchInputWrap}>
            <Feather name="search" size={18} color={TXTSUB} style={styles.searchIcon} />
            <TextInput
              ref={inputRef}
              value={q}
              onChangeText={setQ}
              placeholder={t('bibleReader.search.placeholder')}
              placeholderTextColor={TXTSUB}
              style={styles.searchInput}
            />
          </View>
          <TouchableOpacity onPress={onClose} hitSlop={10}>
            <Text style={[styles.cancelText, { color: ROSE }]}>{t('bibleReader.search.cancel')}</Text>
          </TouchableOpacity>
        </View>

        <ScrollView showsVerticalScrollIndicator={false} style={styles.searchScroll} keyboardShouldPersistTaps="handled">
        {!q && recents.length > 0 && (
          <View>
            <View style={styles.recentHeader}>
              <Text style={styles.recentLabel}>{t('bibleReader.search.recent')}</Text>
              <TouchableOpacity onPress={() => setRecents([])} hitSlop={10}>
                <Text style={{ fontSize: scaleFont(15), color: TXTSUB, fontFamily: FONTS.lato, letterSpacing: 0.4 }}>{t('bibleReader.search.clear')}</Text>
              </TouchableOpacity>
            </View>
            {recents.map(term => (
              <TouchableOpacity
                key={term}
                onPress={() => setQ(term)}
                style={styles.recentRow}
              >
                <Feather name="clock" size={16} color={TXTSUB} />
                <Text style={styles.recentTerm}>{term}</Text>
                <TouchableOpacity onPress={() => setRecents(r => r.filter(x => x !== term))} hitSlop={10}>
                  <Feather name="x" size={14} color={TXTSUB} />
                </TouchableOpacity>
              </TouchableOpacity>
            ))}
          </View>
        )}
        {q && bookResults && bookResults.length > 0 && (
          <View>
            <Text style={styles.resultsLabel}>{t('bibleReader.search.books', { n: bookResults.length })}</Text>
            {bookResults.map(b => (
              <TouchableOpacity key={b.slug} onPress={() => onPick(b.slug)} style={styles.resultRow}>
                <Text style={styles.resultBook}>{b.name}</Text>
                <Feather name="chevron-right" size={18} color={TXTSUB} />
              </TouchableOpacity>
            ))}
          </View>
        )}
        {q && (
          <View>
            <Text style={styles.resultsLabel}>
              {done
                ? t('bibleReader.search.verses', { n: verseHits.length })
                : t('bibleReader.search.verses.searching', { n: verseHits.length })}
            </Text>
            {!done && progress && (
              <Text style={styles.progressLine}>
                {t('bibleReader.search.scanning', { book: progress.currentBook, done: progress.done, total: progress.total })}
              </Text>
            )}
            {done && verseHits.length === 0 && (
              <Text style={styles.noResults}>{t('bibleReader.search.noResults', { query: q })}</Text>
            )}
            {verseHits.map(h => {
              const bookName = bookBySlug(h.bookSlug)?.name || h.bookSlug;
              return (
                <TouchableOpacity
                  key={`${h.bookSlug}:${h.chapter}:${h.verse}`}
                  onPress={() => onPickVerse(h.bookSlug, h.chapter)}
                  style={styles.verseHitRow}
                >
                  <Text style={styles.verseHitRef}>{bookName} {h.chapter}:{h.verse}</Text>
                  <Text style={styles.verseHitText} numberOfLines={3}>{highlight(h.text)}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        )}
        </ScrollView>
      </Animated.View>
    </View>
  );
}

// Theme picker swatches. Position 1 is a cool neutral gray-beige (was the
// warm `#FBF7F6` which read as cream-pink and visually overlapped with the
// rose option at position 3). Position 3 holds the actual pink swatch.
// `rose` was removed from position 2 (the user pointed out the duplicate
// pink); cream now sits at position 2 and the rest of the spectrum fills
// the row.
const THEME_OPTS = READER_THEME_OPTS;

interface ReaderSheetProps {
  onClose: () => void;
  fontSize: number;
  setFontSize: (v: number) => void;
  lineH: number;
  setLineH: (v: number) => void;
  paragraphSpacing: number;
  setParagraphSpacing: (v: number) => void;
  font: FontChoice;
  setFont: (v: FontChoice) => void;
  theme: string;
  setTheme: (v: string) => void;
  redLetter: boolean;
  setRedLetter: (v: boolean) => void;
  redLetterColor: string;
  /** insets.bottom while the tab bar is collapsed (immersive reading): the
   *  sheet then sits on the bare window edge under the nav bar / home indicator. */
  bottomInset: number;
}

// Custom slider — replaces @react-native-community/slider so all three
// rows in the reader sheet render byte-identical: same track thickness,
// same thumb size, same colours. The Community Slider used the native
// widget under the hood, whose track height + thumb diameter differ
// per platform and aren't exposed as props.
//
// Track is 6 px tall (50 % thicker than the Community Slider's ~4 px
// default per user); thumb is a 22 px white circle with a ROSE outline.
//
// Feel (owner 2026-09-24: "it strobes and does not follow my finger"). Two
// causes, both gone:
//   1. The old PanResponder read `nativeEvent.locationX`, which is relative
//      to the view the touch LANDED on — the 22 px thumb or the fill — not
//      to the track. A finger on the thumb therefore read as 0–22 px from
//      the track's left edge, the value snapped towards `min`, the thumb
//      jumped away from the finger, and each move event repeated it: the
//      strobe. The pan now comes from gesture-handler, whose `x` is relative
//      to the view the detector wraps (the track container).
//   2. Every move called onChange (~60/s), and each call re-rendered the
//      WHOLE reader — hundreds of verse Texts with new inline sizes — so the
//      thumb, positioned from that state, could only move once the heavy
//      render finished. The thumb and the fill now ride shared values on the
//      UI thread (instant under the finger); the value crosses to JS ONLY
//      when the STEPPED value changes (≤ 9–19 distinct values per track), so
//      a drag costs a handful of reader renders, not sixty a second. On
//      release the thumb eases onto the stepped position.
const SLIDER_TRACK_H = 6;
const SLIDER_THUMB_D = 22;
const SLIDER_THUMB_R = SLIDER_THUMB_D / 2;

function SliderRow({ label, value, display, min, max, step, onChange }: {
  label: string;
  value: number;
  display: string;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
}) {
  const span = Math.max(0.0001, max - min);
  const trackW = useSharedValue(0);
  const pos = useSharedValue(0);            // thumb centre, px from the track's left edge (UI thread)
  const dragging = useSharedValue(false);
  const stepped = useSharedValue(Number.NaN);   // the last value handed to JS

  // Latest onChange without rebinding the gesture.
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const emit = useCallback((v: number) => { onChangeRef.current(v); }, []);

  // The prop is the source of truth while nobody is dragging (hydration from
  // storage, the +/- of another control); it never fights a live finger.
  useEffect(() => {
    if (dragging.value || trackW.value <= 0) return;
    pos.value = ((value - min) / span) * trackW.value;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, min, span]);

  const settle = (x: number) => {
    'worklet';
    const w = trackW.value;
    if (w <= 0) return;
    const clamped = Math.max(0, Math.min(w, x));
    pos.value = clamped;
    const raw = min + (clamped / w) * (max - min);
    const v = Math.max(min, Math.min(max, Math.round(raw / step) * step));
    if (v !== stepped.value) { stepped.value = v; runOnJS(emit)(v); }
  };
  const pan = Gesture.Pan()
    .minDistance(0)
    .onBegin((e) => { 'worklet'; dragging.value = true; settle(e.x); })   // a tap seeks too
    .onUpdate((e) => { 'worklet'; settle(e.x); })
    .onFinalize(() => {
      'worklet';
      dragging.value = false;
      const w = trackW.value;
      if (w > 0 && !Number.isNaN(stepped.value)) {
        pos.value = withTiming(((stepped.value - min) / (max - min)) * w, { duration: 120 });
      }
    });

  const fillStyle = useAnimatedStyle(() => ({ width: pos.value }));
  const thumbStyle = useAnimatedStyle(() => ({
    left: Math.max(0, Math.min(Math.max(0, trackW.value - SLIDER_THUMB_D), pos.value - SLIDER_THUMB_R)),
  }));

  return (
    <View style={styles.readerSection}>
      <View style={styles.sliderRow}>
        <Text style={styles.sliderLabel}>{label}</Text>
        <Text style={styles.sliderValue}>{display}</Text>
      </View>
      <GestureDetector gesture={pan}>
        <View
          onLayout={(e) => {
            const w = e.nativeEvent.layout.width;
            trackW.value = w;
            if (!dragging.value) pos.value = ((value - min) / span) * w;
          }}
          style={styles.slider}
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={label}
          accessibilityValue={{ min, max, now: value, text: display }}
        >
          <View style={styles.sliderTrack} />
          <Animated.View style={[styles.sliderFill, fillStyle]} />
          <Animated.View style={[styles.sliderThumb, thumbStyle]} />
        </View>
      </GestureDetector>
    </View>
  );
}

function ReaderSheet({
  onClose, fontSize, setFontSize, lineH, setLineH,
  paragraphSpacing, setParagraphSpacing, font, setFont, theme, setTheme,
  redLetter, setRedLetter, redLetterColor, bottomInset,
}: ReaderSheetProps) {
  const t = useT();
  // Theme swatches must always fit ONE row regardless of device width: 6 dots,
  // capped at 36 px (−10 % from the old 40), shrinking only on ultra-narrow
  // screens. Sheet inset is (P+4) each side; reserve ≥8 px between dots.
  const { width: winW } = useWindowDimensions();
  const themeDot = Math.min(36, Math.floor((winW - (P + 4) * 2 - 5 * 8) / 6));
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { onClose(); return true; });
    return () => sub.remove();
  }, [onClose]);
  return (
    <View style={styles.readerOverlay} pointerEvents="box-none">
      <Animated.View
        pointerEvents="none"
        entering={safeEntering(FadeIn.duration(300))}
        style={[StyleSheet.absoluteFillObject, { backgroundColor: 'rgba(20,16,28,0.55)' }]}
      />
      <TouchableOpacity style={StyleSheet.absoluteFillObject} activeOpacity={1} onPress={onClose} />
      <Animated.View entering={safeEntering(SlideInDown.duration(500).delay(100).easing(Easing.out(Easing.cubic)))} style={[styles.readerSheet, bottomInset > 0 && { paddingBottom: 36 + bottomInset }]}>
        <View style={styles.sheetHandle} />
        <View style={styles.readerHeader}>
          <Text style={styles.readerTitle}>{t('bibleReader.reader.title')}</Text>
          <TouchableOpacity onPress={onClose} hitSlop={10}>
            <Feather name="x" size={22} color={TXT} />
          </TouchableOpacity>
        </View>

        <SliderRow
          label={t('bibleReader.reader.fontSize')}
          value={fontSize}
          display={`${Math.round(fontSize)}px`}
          min={16} max={25} step={1}                                              // 19→16 min, 26→25 max per user
          onChange={setFontSize}
        />
        <SliderRow
          label={t('bibleReader.reader.lineHeight')}
          value={lineH}
          display={lineH.toFixed(2)}
          min={1.5} max={2} step={0.05}
          onChange={(v) => setLineH(parseFloat(v.toFixed(2)))}
        />
        <SliderRow
          label={t('bibleReader.reader.paragraphSpacing')}
          value={paragraphSpacing}
          display={`${Math.round(paragraphSpacing)}px`}
          min={12} max={30} step={1}
          onChange={setParagraphSpacing}
        />

        <Text style={styles.readerSectionLabel}>{t('bibleReader.reader.font')}</Text>
        {/* Each chip is content-width (sized to its label) and the whole strip
            scrolls horizontally — so the long "Merriweather" never gets
            squeezed/shrunk to fit a fixed cell, and the row adapts to any
            device width. Every label renders IN ITS OWN typeface so the user
            previews the actual font before picking it. */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.fontPills}
          contentContainerStyle={styles.fontPillsContent}
        >
          {FONT_CHOICES.map(f => {
            const active = font === f;
            return (
              <TouchableOpacity
                key={f}
                onPress={() => setFont(f)}
                style={[styles.fontPill, active ? styles.fontPillActive : styles.fontPillInactive]}
                activeOpacity={0.85}
              >
                <Text
                  style={[styles.fontPillText, { color: active ? '#fff' : TXT, fontFamily: FONT_FAMILY[f] }]}
                  numberOfLines={1}
                >
                  {f}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        <Text style={styles.readerSectionLabel}>{t('bibleReader.reader.theme')}</Text>
        <View style={styles.themeRow}>
          {THEME_OPTS.map(t => {
            const active = theme === t.id;
            return (
              <TouchableOpacity
                key={t.id}
                onPress={() => setTheme(t.id)}
                style={[styles.themeCircle, {
                  width: themeDot,
                  height: themeDot,
                  borderRadius: themeDot / 2,
                  backgroundColor: t.color,
                  borderWidth: active ? 2 : 1,
                  borderColor: active ? ROSE : 'rgba(30,27,46,0.10)',
                }]}
                activeOpacity={0.85}
              >
                {active && (
                  <Feather name="check" size={14} color={t.id === 'dark' ? '#fff' : TXT} />
                )}
              </TouchableOpacity>
            );
          })}
        </View>

        <View style={styles.redLetterRow}>
          <View style={styles.redLetterBadge}>
            <Text style={[styles.redLetterGlyph, { color: READER_THEMES.default.redLetter }]}>A</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.redLetterTitle}>{t('bibleReader.redLetter.title')}</Text>
            <Text style={styles.redLetterSub} numberOfLines={1}>{t('bibleReader.redLetter.sub')}</Text>
          </View>
          <Switch
            value={redLetter}
            onValueChange={setRedLetter}
            trackColor={{ false: INK_10, true: `${ROSE}66` }}
            thumbColor={redLetter ? ROSE : '#FFFFFF'}
          />
        </View>
      </Animated.View>
    </View>
  );
}

function ParallelCompareSheet({
  onClose,
  primaryId,
  enabled,
  secondaryId,
  isPremium,
  hasUsedPreview,
  bottomInset,
  onToggle,
  onPickSecondary,
  onUpgrade,
}: {
  onClose: () => void;
  primaryId: EditionId;
  enabled: boolean;
  secondaryId: EditionId;
  isPremium: boolean;
  hasUsedPreview: boolean;
  bottomInset: number;
  onToggle: (next: boolean) => void;
  onPickSecondary: (id: EditionId) => void;
  onUpgrade: () => void;
}) {
  useSheetSurface(true);
  const t = useT();
  const pan = useSheetPan(onClose, true);
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => sub.remove();
  }, [onClose]);
  const candidates = useMemo(
    () => EDITIONS.filter(e => e.id !== primaryId),
    [primaryId],
  );
  return (
    <View style={styles.readerOverlay}>
      <SheetBackdrop onClose={onClose} />
      <GestureDetector gesture={pan.gesture}>
        <Animated.View
          style={[styles.readerSheet, styles.parallelSheet, bottomInset > 0 && { paddingBottom: 28 + bottomInset }, pan.sheetStyle]}
        >
          <View style={styles.sheetHandle} />
          <View style={styles.readerHeader}>
            <View style={{ flex: 1 }}>
              <Text style={styles.readerTitle}>{t('bibleReader.parallel.title')}</Text>
              <Text style={styles.parallelSheetSub}>
                {isPremium
                  ? t('bibleReader.parallel.subPremium')
                  : hasUsedPreview
                    ? t('bibleReader.parallel.subPreviewUsed')
                    : t('bibleReader.parallel.subPreviewFree')}
              </Text>
            </View>
            <TouchableOpacity onPress={onClose} hitSlop={10}>
              <Feather name="x" size={22} color={TXT} />
            </TouchableOpacity>
          </View>

          <View style={styles.parallelToggleRow}>
            <Text style={styles.parallelToggleLabel}>{t('bibleReader.parallel.toggle')}</Text>
            <Switch
              value={enabled}
              onValueChange={onToggle}
              trackColor={{ false: INK_10, true: `${ROSE}66` }}
              thumbColor={enabled ? ROSE : '#FFFFFF'}
            />
          </View>

          <Text style={styles.readerSectionLabel}>{t('bibleReader.parallel.pickVersion')}</Text>
          <ScrollView style={styles.parallelList} showsVerticalScrollIndicator={false}>
            {candidates.map(ed => {
              const active = ed.id === secondaryId;
              return (
                <TouchableOpacity
                  key={ed.id}
                  activeOpacity={0.8}
                  onPress={() => onPickSecondary(ed.id)}
                  style={[styles.parallelEdRow, active && styles.parallelEdRowActive]}
                >
                  <View style={styles.parallelEdBadge}>
                    <Text style={styles.parallelEdBadgeText} numberOfLines={1}>{editionShortLabel(ed.id)}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.parallelEdName} numberOfLines={1}>{ed.edition}</Text>
                    <Text style={styles.parallelEdLang} numberOfLines={1}>{ed.nativeName}</Text>
                  </View>
                  {active && <Feather name="check" size={18} color={ROSE} />}
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          {!isPremium && (
            <TouchableOpacity onPress={onUpgrade} activeOpacity={0.85} style={styles.parallelUpgradeBtn}>
              <Feather name="star" size={15} color="#FFFFFF" />
              <Text style={styles.parallelUpgradeBtnText}>{t('bibleReader.parallel.unlockCta')}</Text>
            </TouchableOpacity>
          )}
        </Animated.View>
      </GestureDetector>
    </View>
  );
}

const THEMES = READER_THEMES;

// Render-null leaf that owns the HIGH-FREQUENCY expo-audio status
// subscription. useAudioPlayerStatus re-renders its component on every
// ~250ms tick while playing — parked here it re-renders nothing, and the
// giant reader above only hears about COARSE changes: the play/pause flip
// and the karaoke verse advancing (once every few seconds). Same isolation
// pattern as PrayerFlow's NarratedBody.
// Slowly rotating music note for the floating audio button while narration is
// live (per user: replaces the old pause glyph, which made every tap stop the
// audio). Pure transform on the UI thread — cheap on low-end devices.
function SpinningNote() {
  const reduceMotion = useReducedMotion();
  const screenActive = useScreenActive();
  const spin = useSharedValue(0);
  useEffect(() => {
    if (reduceMotion || !screenActive) {
      cancelAnimation(spin);
      spin.value = 0;
      return;
    }
    spin.value = withRepeat(withTiming(360, { duration: 3600, easing: Easing.linear }), -1, false);
    return () => { cancelAnimation(spin); spin.value = 0; };
  }, [spin, reduceMotion, screenActive]);
  const style = useAnimatedStyle(() => ({ transform: [{ rotate: `${spin.value}deg` }] }));
  return (
    <Animated.View style={style}>
      <Feather name="music" size={26} color="#fff" />
    </Animated.View>
  );
}

function AudioStatusBridge({ player, timestamps, onPlayingChange, onVerseChange, onFinished, onTick }: {
  player: AudioPlayer;
  timestamps: ChapterTimestamps | null;
  onPlayingChange: (playing: boolean) => void;
  onVerseChange: (verse: number | null) => void;
  /** The chapter played to its end. Edge-triggered: iOS sends one
   *  didJustFinish, Android reports the ended state on every update until
   *  the next source loads — keying the effect on the boolean fires once. */
  onFinished: () => void;
  /** Every status update while playing (~2 Hz). The ONE clock that keeps
   *  running with the screen off on Android — RN pauses JS timers when the
   *  host activity pauses (JavaTimerManager.onHostPause), so a wall-clock
   *  deadline like the sleep timer must be enforced from here. */
  onTick: () => void;
}) {
  tallyRender('AudioStatusBridge');
  const screenActive = useScreenActive();
  const screenActiveRef = useRef(screenActive);
  screenActiveRef.current = screenActive;
  const timestampsRef = useRef(timestamps);
  timestampsRef.current = timestamps;
  const cbRef = useRef({ onPlayingChange, onVerseChange, onFinished, onTick });
  cbRef.current = { onPlayingChange, onVerseChange, onFinished, onTick };
  const lastPlayingRef = useRef<boolean | null>(null);
  const lastVerseRef = useRef<number | null>(null);
  const finishedEdgeRef = useRef(false);

  // Event-driven listener instead of `useAudioPlayerStatus(player)`: during
  // background / off-tab narration, zero React state updates fire (~0 Hz UI/JS
  // render cost instead of 2 Hz), while chapter-end autoplay (`onFinished`),
  // sleep-timer enforcement (`onTick`), and foreground karaoke verse tracking
  // stay 100% responsive!
  useEffect(() => {
    const handleStatus = (s: { playing?: boolean; didJustFinish?: boolean; currentTime?: number } | null | undefined) => {
      if (!s) return;
      const playing = !!s.playing;
      const finished = !!s.didJustFinish;
      const currentTime = s.currentTime || 0;
      if (lastPlayingRef.current !== playing) {
        lastPlayingRef.current = playing;
        cbRef.current.onPlayingChange(playing);
      }
      if (playing) cbRef.current.onTick();
      if (finished && !finishedEdgeRef.current) {
        finishedEdgeRef.current = true;
        cbRef.current.onFinished();
      } else if (!finished) {
        finishedEdgeRef.current = false;
      }
      const nextVerse = screenActiveRef.current && playing && timestampsRef.current
        ? verseAtTime(timestampsRef.current, currentTime)
        : null;
      if ((screenActiveRef.current || !playing) && lastVerseRef.current !== nextVerse) {
        lastVerseRef.current = nextVerse;
        cbRef.current.onVerseChange(nextVerse);
      }
    };
    let sub: { remove?: () => void } | undefined;
    try {
      handleStatus((player as any)?.currentStatus);
      sub = (player as any)?.addListener?.('playbackStatusUpdate', handleStatus);
    } catch { /* player released */ }
    return () => { try { sub?.remove?.(); } catch {} };
  }, [player]);

  // Re-evaluate active karaoke verse immediately when returning to screen/foreground.
  useEffect(() => {
    if (!screenActive) return;
    try {
      const s = (player as any)?.currentStatus;
      const playing = !!s?.playing;
      const nextVerse = playing && timestamps ? verseAtTime(timestamps, s?.currentTime || 0) : null;
      if (lastVerseRef.current !== nextVerse) {
        lastVerseRef.current = nextVerse;
        onVerseChange(nextVerse);
      }
    } catch {}
  }, [screenActive, player, timestamps, onVerseChange]);

  return null;
}

export default function BibleScreen() {
  tallyRender('BibleScreen');
  // Per-section entrance animations (header / verse list) — see the two
  // <TabSection> wrappers below. The per-chapter scroll-to-top (line ~1040)
  // already lands the user at the top of the verse list when the chapter
  // changes; the focus effect below adds a scroll-to-top on tab switch too,
  // so coming back to Bible after a side trip never leaves the user mid-scroll.
  const route = useRoute<RouteProp<TabParamList, 'bible'>>();
  const navigation = useNavigation();
  const t = useT();
  const { lang: uiLang } = useUILanguage();
  const { current: translation, pending: pendingDl, chooseEdition } = useTranslation();
  const { themeId: sharedTheme, setThemeId: setSharedTheme, redLetter, setRedLetter } = useReaderTheme();
  // Heads-up shown when the user opens the reader while the Bible for the
  // newly-chosen language is still downloading — it auto-swaps in when ready.
  const [dlNotice, setDlNotice] = useState<string | null>(null);
  const dlNoticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { verses: savedList, addVerse, removeVerse, hasVerse } = useSavedVerses();
  const { markToday } = useActivity();
  const { setHighlight, getColor } = useHighlights();
  const { isBookmarked, toggleBookmark } = useBookmarks();
  const { markRead, markUnread, isRead, read: readChaptersMap, readDates, chaptersRead, percent: readingPercent } = useReadChapters();
  // Confirm-dialog state for "mark as unread" (tapping an already-completed
  // chapter button). Holds the {bookSlug, chapter} to revert, or null.
  const [unreadConfirm, setUnreadConfirm] = useState<{ bookSlug: string; chapter: number } | null>(null);
  // The Well Done celebration after the FIRST mark of a chapter (owner
  // 2026-08-21). Re-taps on an already-completed chapter never re-open it.
  const [wellDone, setWellDone] = useState(false);
  // Same prayer-bg context the home verse card consumes — used here to
  // pass the daily photo into ShareVerseSheet so its preview cards inherit
  // the live backdrop instead of falling back to the pink/lav gradient.
  const prayerBg = usePrayerBackgrounds();
  // Fresh-install default is Genesis 1 — the start of the whole Bible. Returning
  // users get jumped to their persisted last-read position by the mount effect
  // below, so they never actually see this default.
  const [bookSlug, setBookSlug] = useState('genesis');
  const [chapter, setChapter] = useState(1);
  // One-shot focus from the home-screen verse card. While set, we dim every
  // verse outside the range and scroll the start verse near the top. Cleared
  // on tab blur and whenever the user navigates to a different chapter, so
  // plain re-entries to the reader are unaffected.
  const [focusRange, setFocusRange] = useState<BibleFocus | null>(null);
  const verseYRef = useRef<Record<number, number>>({});
  const pendingScrollVerseRef = useRef<number | null>(null);
  // True for the duration of a single Bible-tab visit when that visit was
  // entered via a one-shot card focus. While this is set, the rehydrate
  // useFocusEffect below stays out of the way — we don't want to overwrite
  // the focused chapter back to the user's saved progress. Reset on blur.
  const focusVisitRef = useRef(false);
  // Restore the user's last-read position once on mount. We deliberately do
  // NOT mirror every state change back to AsyncStorage — persistence happens
  // only via `goToChapter` below, so opening a verse from the home-screen
  // card doesn't get recorded as reading progress.
  useEffect(() => {
    let alive = true;
    AsyncStorage.getItem('bible:last-read').then(raw => {
      if (!alive || focusVisitRef.current || !raw) return;
      try {
        const v = JSON.parse(raw);
        if (v && typeof v.bookSlug === 'string' && typeof v.chapter === 'number') {
          setBookSlug(v.bookSlug);
          setChapter(v.chapter);
        }
      } catch {}
    }).catch(() => {});
    return () => { alive = false; };
  }, []);
  // Real navigation (drawer, search, saved-verse jump) flows through here so
  // we update last-read in lockstep with the state change. Card-driven focus
  // jumps bypass this on purpose.
  const goToChapter = useCallback((slug: string, ch: number) => {
    setBookSlug(slug);
    setChapter(ch);
    AsyncStorage.setItem('bible:last-read', JSON.stringify({ bookSlug: slug, chapter: ch })).catch(() => {});
  }, []);
  // When the tab is re-focused (e.g. after the user tapped a bookmark or
  // highlight from Profile), re-check last-read and jump to that chapter if
  // it changed. The mount effect above handles the very first load.
  useFocusEffect(
    React.useCallback(() => {
      // Skip during a focus-jump or reading-map chapter jump visit — the
      // consume effects below own state so stale storage never clobbers it.
      if (focusVisitRef.current || route.params?.focus || route.params?.jump) return;
      let alive = true;
      AsyncStorage.getItem('bible:last-read').then(raw => {
        if (!alive || !raw) return;
        try {
          const v = JSON.parse(raw);
          if (v && typeof v.bookSlug === 'string' && typeof v.chapter === 'number') {
            if (v.bookSlug !== bookSlug || v.chapter !== chapter) {
              setBookSlug(v.bookSlug);
              setChapter(v.chapter);
            }
          }
        } catch {}
      }).catch(() => {});
      return () => { alive = false; };
    }, [bookSlug, chapter, route.params?.focus, route.params?.jump]),
  );
  // Scroll the verse list back to the chapter title every time the Bible tab
  // gains focus — paired with the tab-entrance slide-up animation, so the
  // user always lands at the very top of the chapter, never mid-scroll.
  // Skipped when there's an inbound focus-verse param: the explicit jump
  // effect (line ~1050) targets the focused verse instead.
  useFocusEffect(
    React.useCallback(() => {
      if (route.params?.focus) return;
      scrollRef.current?.scrollTo({ y: 0, animated: false });
      return undefined;
    }, [route.params?.focus]),
  );
  // One-shot chapter jump from 66-book Bible Reading Map (no verse dimming).
  useEffect(() => {
    const jump = route.params?.jump;
    if (!jump) return;
    // Block the mount-time last-read rehydrate from clobbering this explicit jump.
    focusVisitRef.current = true;
    setFocusRange(null);
    goToChapter(jump.bookSlug, jump.chapter);
    navigation.setParams({ jump: undefined } as never);
  }, [route.params?.jump, goToChapter, navigation]);

  // Consume a one-shot focus from the home-screen verse card. Sets state but
  // does NOT touch last-read — viewing a verse from the card is not reading
  // progress. The visit ref above blocks the rehydrate from clobbering us.
  useEffect(() => {
    const incoming = route.params?.focus;
    const incomingBedtime = route.params?.bedtime;
    if (!incoming && !incomingBedtime) return;
    if (incoming) {
      // Incoming focus is in canonical (KJV-style) numbering. Translate it
      // into whatever the active translation's chapter file actually uses
      // (Lutherbibel/LSG diverge on Psalms with Hebrew titles, Joel, Malachi).
      const focus = adjustFocus(translation.code, incoming);
      focusVisitRef.current = true;
      setBookSlug(focus.bookSlug);
      setChapter(focus.chapter);
      setFocusRange(focus);
    }
    if (incomingBedtime) setBedtime(true);
    navigation.setParams({ focus: undefined, bedtime: undefined } as never);
  }, [route.params?.focus, route.params?.bedtime, navigation, translation.code]);
  // Drop the highlight when leaving the tab so a normal next visit reads
  // without dimming. Reset the visit flag too so the next entry rehydrates.
  useFocusEffect(
    React.useCallback(() => {
      return () => {
        setFocusRange(null);
        setBedtime(false);
        focusVisitRef.current = false;
      };
    }, []),
  );
  // Reminder #2: opening the reader in the brief window AFTER choosing a new
  // language but BEFORE its current chapter has been primed (so `translation`
  // still points at the old language). Once the priority chapter lands the
  // context swaps `current` → `pendingDl.code === translation.code` and this
  // notice is suppressed (the page already shows the new language). The rest of
  // the Bible keeps downloading silently in the background for offline use.
  useFocusEffect(
    React.useCallback(() => {
      if (pendingDl && pendingDl.id !== translation.id) {
        const name = TRANSLATIONS.find(x => x.id === pendingDl.id)?.edition ?? '';
        setDlNotice(t('bibleReader.stillDownloading', { name }));
        if (dlNoticeTimerRef.current) clearTimeout(dlNoticeTimerRef.current);
        dlNoticeTimerRef.current = setTimeout(() => setDlNotice(null), 5000);
      }
      return undefined;
    }, [pendingDl, translation.id, t]),
  );
  useEffect(() => () => { if (dlNoticeTimerRef.current) clearTimeout(dlNoticeTimerRef.current); }, []);
  // Auto-clear when the user navigates to a different chapter (drawer, search,
  // saved-verse jump), since the highlight no longer corresponds to anything
  // on screen.
  useEffect(() => {
    if (focusRange && (focusRange.bookSlug !== bookSlug || focusRange.chapter !== chapter)) {
      setFocusRange(null);
    }
  }, [bookSlug, chapter, focusRange]);

  const [bookList, setBookList] = useState<BookSummary[]>([]);
  const [verses, setVerses] = useState<Verse[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Bumping re-runs the chapter fetch — the Try-again pill under the error.
  const [retryTick, setRetryTick] = useState(0);
  const [drawer, setDrawer] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  // New-user defaults per design: 18 px / 1.8 line-height / 24 px paragraph
  // spacing. (Existing installs keep whatever they persisted — see hydration
  // below; these initial values only apply on a fresh install.)
  const [fontSize, setFontSize] = useState(18);
  // What the reader RENDERS: the chosen size, +5% on iOS (utils/iosTypeScale —
  // inline sizes are not covered by the StyleSheet.create wrap). The settings
  // sheet keeps showing the chosen number.
  const readerFont = scaleFont(fontSize);
  const [lineH, setLineH] = useState(1.8);
  const [paragraphSpacing, setParagraphSpacing] = useState(24);
  // Merriweather is the default reader font — purpose-built for on-screen
  // reading (slab-influenced serif, generous x-height) and gives the Bible
  // body a warm, editorial feel out of the box. Users can still pick Serif
  // (Source Serif 4) or Inter from the type-controls sheet.
  const [font, setFont] = useState<FontChoice>('Merriweather');
  const theme = sharedTheme;
  const setTheme = useCallback((v: string) => {
    if (isReaderThemeId(v)) setSharedTheme(v);
  }, [setSharedTheme]);
  // Bedtime visit (owner 2026-09-24): she came from the "A Psalm before
  // sleep" card. A visit-long dark override — never persisted, so tomorrow's
  // reading is in her own theme again; cleared on blur or when she picks a
  // theme herself. The narration + sleep timer half lives with the player.
  const [bedtime, setBedtime] = useState(false);
  const [fontMenu, setFontMenu] = useState(false);

  // ─── Reader-settings persistence ──────────────────────────────────────
  // Hydrate from AsyncStorage on mount so the user's last-picked font /
  // size / line height / paragraph spacing / theme survive a cold start.
  // Same `useState` (not `useRef`) hydration-gate pattern as the 5-min
  // reading timer above — a ref-based gate would not re-run the persist
  // effect when hydration finishes asynchronously.
  const SETTINGS_KEY = 'bible:reader-settings:v1';
  const [settingsHydrated, setSettingsHydrated] = useState(false);
  useEffect(() => {
    let alive = true;
    AsyncStorage.getItem(SETTINGS_KEY).then(raw => {
      if (!alive) return;
      if (raw) {
        try {
          const s = JSON.parse(raw) as Partial<{
            fontSize: number; lineH: number; paragraphSpacing: number;
            font: FontChoice; theme: string;
          }>;
          if (typeof s.fontSize === 'number') setFontSize(s.fontSize);
          if (typeof s.lineH === 'number') setLineH(s.lineH);
          if (typeof s.paragraphSpacing === 'number') setParagraphSpacing(s.paragraphSpacing);
          // 'Sans' was the previous body-font choice; existing users with
          // it persisted are migrated to Merriweather (the new default) so
          // they pick up the upgrade without a manual re-pick.
          // Tolerant of stale persisted values from the older Serif/Inter
          // trio — they fall back to Merriweather (the new default) so old
          // installs don't render with a missing fontFamily.
          if (s.font === 'Merriweather' || s.font === 'Lora' || s.font === 'Lato' || s.font === 'Sans') setFont(s.font);
          else if ((s.font as unknown) === 'Serif' || (s.font as unknown) === 'Inter') setFont('Merriweather');
          if (typeof s.theme === 'string' && isReaderThemeId(s.theme)) setSharedTheme(s.theme);
        } catch {}
      }
      setSettingsHydrated(true);
    }).catch(() => { if (alive) setSettingsHydrated(true); });
    return () => { alive = false; };
  }, [setSharedTheme]);
  // Debounced persist: every change to any of the five settings schedules
  // a 300 ms timer; subsequent changes within the window cancel + reset
  // the timer. Prevents AsyncStorage thrashing during slider drags
  // (the slider fires onChange continuously, ~60/sec).
  const persistTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (!settingsHydrated) return;
    if (persistTimerRef.current) clearTimeout(persistTimerRef.current);
    persistTimerRef.current = setTimeout(() => {
      AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify({
        fontSize, lineH, paragraphSpacing, font, theme, redLetter,
      })).catch(() => {});
    }, 300);
    return () => {
      if (persistTimerRef.current) clearTimeout(persistTimerRef.current);
    };
  }, [fontSize, lineH, paragraphSpacing, font, theme, redLetter, settingsHydrated]);

  // ─── Parallel / Compare Versions (v1.8.0 A1.1) ────────────────────────
  const isFocused = useIsFocused();
  const { hasPremium: isPremium } = usePremium();
  const [parallelEnabled, setParallelEnabled] = useState(false);
  const [parallelSecondaryId, setParallelSecondaryId] = useState<EditionId | null>(null);
  const [parallelPreviewKey, setParallelPreviewKey] = useState<string | null>(null);
  const [parallelPickerOpen, setParallelPickerOpen] = useState(false);
  const [parallelVerses, setParallelVerses] = useState<Map<number, { text: string; secondaryVerse: number; secondaryChapter: number }>>(new Map());
  const [parallelLoading, setParallelLoading] = useState(false);
  const [parallelError, setParallelError] = useState(false);

  useEffect(() => {
    let alive = true;
    Promise.all([loadParallelPrefs(), loadParallelPreviewChapter()]).then(([prefs, preview]) => {
      if (!alive) return;
      setParallelEnabled(prefs.enabled);
      setParallelSecondaryId(prefs.secondaryId);
      setParallelPreviewKey(preview);
    });
    return () => { alive = false; };
  }, []);

  const resolvedSecondaryId: EditionId = useMemo(() => {
    if (parallelSecondaryId && parallelSecondaryId !== translation.id) {
      return parallelSecondaryId;
    }
    return defaultSecondaryEdition(translation);
  }, [parallelSecondaryId, translation]);
  const secondaryEdition = useMemo(() => editionById(resolvedSecondaryId), [resolvedSecondaryId]);
  const currentChapterKey = parallelChapterKey(bookSlug, chapter);
  const parallelAccess = useMemo(
    () => resolveParallelAccess({
      isPremium,
      previewChapterKey: parallelPreviewKey,
      currentChapterKey,
    }),
    [isPremium, parallelPreviewKey, currentChapterKey],
  );
  const parallelCanRender = parallelEnabled && parallelAccess !== 'paywall';

  const setParallelMode = useCallback((nextEnabled: boolean, nextSecondaryId?: EditionId) => {
    const chosenId = nextSecondaryId ?? resolvedSecondaryId;
    setParallelEnabled(nextEnabled);
    setParallelSecondaryId(chosenId);
    saveParallelPrefs({ enabled: nextEnabled, secondaryId: chosenId });
    if (nextEnabled && !isPremium && !parallelPreviewKey) {
      const k = parallelChapterKey(bookSlug, chapter);
      setParallelPreviewKey(k);
      saveParallelPreviewChapter(k);
    }
    if (nextEnabled) {
      logEvent('bible_parallel_toggle', { enabled: true, primary: translation.id, secondary: chosenId });
    }
  }, [resolvedSecondaryId, isPremium, parallelPreviewKey, bookSlug, chapter, translation.id]);

  // Fetch + versification-align secondary edition verses whenever parallel mode
  // is active and unlocked (or inside the 1-chapter free preview).
  useEffect(() => {
    if (!parallelCanRender || verses.length === 0) {
      setParallelVerses(new Map());
      setParallelLoading(false);
      setParallelError(false);
      return;
    }
    let cancelled = false;
    setParallelLoading(true);
    setParallelError(false);
    const neededChapters = secondaryChaptersNeeded(
      translation.code,
      secondaryEdition.code,
      bookSlug,
      chapter,
      verses,
    );
    Promise.all(
      neededChapters.map(async ch => {
        const data = await fetchChapter(secondaryEdition.id, secondaryEdition.source, bookSlug, ch);
        return [ch, data.verses] as const;
      }),
    )
      .then(entries => {
        if (cancelled) return;
        const byChapter: Record<number, Verse[]> = {};
        for (const [ch, list] of entries) byChapter[ch] = list;
        const aligned = alignParallelVerses(
          translation.code,
          secondaryEdition.code,
          bookSlug,
          chapter,
          verses,
          byChapter,
        );
        setParallelVerses(aligned);
      })
      .catch(() => {
        if (!cancelled) {
          setParallelVerses(new Map());
          setParallelError(true);
        }
      })
      .finally(() => {
        if (!cancelled) setParallelLoading(false);
      });
    return () => { cancelled = true; };
  }, [parallelCanRender, verses, translation.code, secondaryEdition.id, secondaryEdition.code, secondaryEdition.source, bookSlug, chapter, retryTick]);
  const [selVerse, setSelVerse] = useState<number | null>(null);
  const selVerseRef = useRef<number | null>(null);
  selVerseRef.current = selVerse;
  // The lexicon guide (dev-guide §7): a spotlight on one word of the first
  // verse, then a callout in the sheet. This screen picks the word, lends the
  // verse row's measurer and reports what ends the spotlight; the stage
  // machine is LexiconGuideContext, the slot LexiconGuideTrigger, the overlay
  // LexiconGuideHost, the callout LexiconSheet. Declared up here because the
  // scroll handler below is one of the things that ends it.
  const lexGuide = useLexiconGuide();
  const lexGuideStageRef = useRef(lexGuide.stage);
  lexGuideStageRef.current = lexGuide.stage;
  const lexGuideDismissRef = useRef(lexGuide.dismiss);
  lexGuideDismissRef.current = lexGuide.dismiss;
  const [toolbarTop, setToolbarTop] = useState(120);
  const scrollRef = useRef<ScrollView>(null);
  const verseRefs = useRef<Record<number, View | null>>({});
  const insets = useSafeAreaInsets();
  const effectiveTheme = bedtime ? 'dark' : theme;
  const TH = THEMES[effectiveTheme];

  // Load translation index when language changes — and again on Try-again
  // (`retryTick`): an index that failed on a cold offline open otherwise
  // stays empty for the whole session (0/0 books, dead prev/next) even after
  // the chapter retry succeeds — the build-36 China incident's shape.
  useEffect(() => {
    let cancelled = false;
    fetchTranslationIndex(translation.id, translation.source)
      .then(idx => { if (!cancelled) setBookList(idx.books); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [translation.id, translation.source, retryTick]);

  // Load chapter when bookSlug / chapter / language changes.
  //
  // We clear `verses` synchronously at the start of the fetch so the user
  // sees a clean spinner-only state during the transition instead of the
  // previous chapter's text frozen on screen — that "stale text + delayed
  // swap" was the source of the laggy feel when picking from the book
  // drawer. Combined with `scrollTo({ y: 0 })` in the next effect, the
  // result is: drawer tap → spinner → fresh chapter from verse 1.
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setVerses([]);
    fetchChapter(translation.id, translation.source, bookSlug, chapter)
      .then(data => {
        if (!cancelled) {
          setVerses(data.verses);
          setSelVerse(null);
          setExploreIdx(null);
          // Note: `markToday()` + `markRead()` used to fire here on every
          // chapter open — that was the source of "open a chapter for one
          // second and Days Read +1". Triggering moved to the explicit
          // "Mark as Complete" button rendered after the last verse, so
          // counters only advance on confirmed user intent.
        }
      })
      .catch(err => { if (!cancelled) setError(err.message); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [translation.id, translation.source, bookSlug, chapter, retryTick]);

  // ─── 5-minute reading timer ────────────────────────────────────────────
  // Per v2.3 spec: a day counts as "Days Read" once the user has spent 5+
  // minutes in foreground on the Bible tab. Independent of the explicit
  // "Mark as Complete" button — either path counts the day; both paths fire
  // markRead(currentChapter) + markToday(). Persisted per-day key so a
  // backgrounded session resumes accumulating instead of resetting.
  const READ_TIMER_THRESHOLD_SECONDS = 300;
  const READ_TIMER_KEY_PREFIX = 'bible-reading-time:';
  const todayKey = useCurrentDayYmd();
  // Kept in a ref rather than React state: `secondsToday` is never rendered in
  // the UI, and ticking `useState` every 1,000 ms forced a full 3,900-line
  // reconciliation of every verse + lexicon word span once per second while
  // reading (and never even stopped past 300s).
  const secondsTodayRef = useRef(0);
  // Track WHICH calendar day `secondsTodayRef` belongs to (not a plain boolean):
  // across a midnight rollover, the new day stays un-hydrated until its own
  // AsyncStorage read lands, preventing yesterday's ≥300s count from firing
  // markRead() at 00:00:01 or writing yesterday's seconds into today's key.
  const [hydratedDay, setHydratedDay] = useState<string | null>(null);
  const timerHydrated = hydratedDay === todayKey;
  const timerThresholdFiredRef = useRef(false);
  const readTimerCtxRef = useRef({
    todayKey,
    bookSlug,
    chapter,
    versesLen: verses.length,
    markRead,
    markToday,
    readDates,
  });
  readTimerCtxRef.current = {
    todayKey,
    bookSlug,
    chapter,
    versesLen: verses.length,
    markRead,
    markToday,
    readDates,
  };
  const showToastRef = useRef<((msg: string, opts?: { icon?: keyof typeof Feather.glyphMap; ms?: number }) => void) | null>(null);
  const maybeFireReadingThreshold = useCallback((): boolean => {
    if (timerThresholdFiredRef.current) return true;
    if (secondsTodayRef.current < READ_TIMER_THRESHOLD_SECONDS) return false;
    const ctx = readTimerCtxRef.current;
    if (!ctx.versesLen) return false;    // chapter still loading — wait
    timerThresholdFiredRef.current = true;
    AsyncStorage.setItem(READ_TIMER_KEY_PREFIX + ctx.todayKey, String(READ_TIMER_THRESHOLD_SECONDS)).catch(() => {});
    const todayWasAlreadyMarked = ctx.readDates.has(ctx.todayKey);
    ctx.markRead(ctx.bookSlug, ctx.chapter);
    ctx.markToday();
    if (!todayWasAlreadyMarked) {
      showToastRef.current?.('5 minutes of reading · counted toward Days Read', { icon: 'check', ms: 2000 });
    }
    return true;
  }, []);
  useEffect(() => {
    let alive = true;
    timerThresholdFiredRef.current = false;
    secondsTodayRef.current = 0;
    AsyncStorage.getItem(READ_TIMER_KEY_PREFIX + todayKey)
      .then(raw => {
        if (!alive) return;
        const restored = raw ? parseInt(raw, 10) : 0;
        secondsTodayRef.current = Number.isFinite(restored) && restored > 0 ? restored : 0;
        setHydratedDay(todayKey);
      })
      .catch(() => { if (alive) setHydratedDay(todayKey); });
    return () => { alive = false; };
  }, [todayKey]);
  useEffect(() => {
    if (!timerHydrated) return;
    if (maybeFireReadingThreshold()) return;
    let interval: ReturnType<typeof setInterval> | null = null;
    const stopTimer = () => {
      if (interval) { clearInterval(interval); interval = null; }
    };
    const startTimer = () => {
      if (interval || timerThresholdFiredRef.current) return;
      interval = setInterval(() => {
        if (AppState.currentState !== 'active') return;
        if (timerThresholdFiredRef.current) { stopTimer(); return; }
        secondsTodayRef.current += 1;
        const sec = secondsTodayRef.current;
        if (sec >= READ_TIMER_THRESHOLD_SECONDS) {
          if (maybeFireReadingThreshold()) stopTimer();
          return;
        }
        if (sec % 10 === 0) {
          AsyncStorage.setItem(READ_TIMER_KEY_PREFIX + readTimerCtxRef.current.todayKey, String(sec)).catch(() => {});
        }
      }, 1000);
    };
    const focusUnsub = navigation.addListener('focus', startTimer);
    const blurUnsub  = navigation.addListener('blur', stopTimer);
    const appSub = AppState.addEventListener('change', state => {
      if (state !== 'active') stopTimer();
      else if ((navigation as { isFocused?: () => boolean }).isFocused?.()) startTimer();
    });
    if ((navigation as { isFocused?: () => boolean }).isFocused?.()) startTimer();
    return () => {
      stopTimer();
      focusUnsub();
      blurUnsub();
      appSub.remove();
    };
  }, [navigation, timerHydrated, maybeFireReadingThreshold]);
  useEffect(() => {
    if (!timerHydrated || !verses.length) return;
    maybeFireReadingThreshold();
  }, [timerHydrated, verses.length, maybeFireReadingThreshold]);

  // Reset scroll to the top when the chapter changes. Without this, picking
  // a chapter from the drawer kept the previous chapter's scroll offset, so
  // the new chapter mid-rendered at e.g. verse 7 — the user had to scroll
  // up to find verse 1. Skipped when an active focus-jump is targeting a
  // specific verse in this exact chapter; the focus-scroll effect below
  // handles that case.
  useEffect(() => {
    const isFocusing = focusRange && focusRange.bookSlug === bookSlug && focusRange.chapter === chapter;
    if (isFocusing) return;
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  }, [bookSlug, chapter, focusRange]);

  // Reset measured layouts and view refs when the chapter changes so stale
  // offsets or detached verse view references never accumulate across chapters.
  useEffect(() => {
    verseYRef.current = {};
    verseRefs.current = {};
  }, [bookSlug, chapter, translation.code]);

  // Scroll the focused start-verse near the top once verses have rendered.
  // If the target verse hasn't measured yet, defer to its onLayout below.
  useEffect(() => {
    if (!focusRange) return;
    if (focusRange.bookSlug !== bookSlug || focusRange.chapter !== chapter) return;
    if (verses.length === 0) return;
    const target = focusRange.verseStart;
    const y = verseYRef.current[target];
    if (y != null) {
      scrollRef.current?.scrollTo({ y: Math.max(0, y - 16), animated: true });
    } else {
      pendingScrollVerseRef.current = target;
    }
    return () => { pendingScrollVerseRef.current = null; };
  }, [focusRange, verses, bookSlug, chapter]);

  const currentBook = bookList.find(b => b.slug === bookSlug);
  const bookTitle = currentBook ? currentBook.name : bookSlug;

  const TOOLBAR_HEIGHT = 140;
  const TOOLBAR_GAP = 15;

  // Position + open the toolbar for a verse. Split out of handleVerseTap so the
  // reader guide can open it without going through the tap TOGGLE — calling
  // handleVerseTap on an already-selected verse would close it instead.
  const openVerseToolbar = (idx: number) => {
    // Never select an index the chapter doesn't have: the toolbar reads
    // verses[selVerse] for every action, and a selection pointing past the end
    // renders a bar whose buttons all act on nothing.
    if (!verses[idx]) return;
    const ref = verseRefs.current[idx];
    if (!ref) {
      setSelVerse(idx);
      return;
    }
    ref.measure((_x, _y, _w, h, _pageX, pageY) => {
      const aboveTop = pageY - TOOLBAR_HEIGHT - TOOLBAR_GAP;
      const minTop = insets.top + 60;
      setToolbarTop(aboveTop >= minTop ? aboveTop : pageY + h + TOOLBAR_GAP);
      setSelVerse(idx);
    });
  };

  const handleVerseTap = (idx: number) => {
    if (selVerse === idx) {
      setSelVerse(null);
      return;
    }
    openVerseToolbar(idx);
  };

  const toggleHighlight = (color: string) => {
    if (selVerse === null) return;
    const v = verses[selVerse];
    if (!v) return;
    setHighlight({
      translation: translation.code,
      bookSlug,
      bookTitle,
      chapter,
      verse: v.verse,
      color,
      text: v.text,
    }, 'bible');
    setSelVerse(null);
  };

  const bookmarked = isBookmarked(translation.code, bookSlug, chapter);
  // Bookmark "add" animations: a small ROSE bookmark tag drops down from
  // beneath the header and a white toast slides up at the bottom. Both
  // fire ONLY on add — un-bookmarking is silent (no false-positive
  // celebration). bookmarkTagAnim drives both opacity and translateY in
  // a single shared value via interpolation in the animated style.
  const bookmarkTagAnim = useSharedValue(0);
  const onBookmark = () => {
    const wasBookmarked = bookmarked;
    toggleBookmark({ translation: translation.code, bookSlug, bookTitle, chapter });
    if (!wasBookmarked) {
      bookmarkTagAnim.value = 0;
      bookmarkTagAnim.value = withSequence(
        withTiming(1, { duration: 240, easing: Easing.out(Easing.cubic) }),
        withDelay(1200, withTiming(0, { duration: 280, easing: Easing.in(Easing.cubic) })),
      );
      showToast(t('bibleReader.toast.bookmarkAdded'), { icon: 'bookmark', ms: 1700 });
    }
  };
  const bookmarkTagStyle = useAnimatedStyle(() => ({
    opacity: bookmarkTagAnim.value,
    transform: [{ translateY: -16 + 16 * bookmarkTagAnim.value }],
  }));

  // Chapter navigation — prev / next buttons in the floating bottom row.
  // Crosses book boundaries (last chapter of Genesis → Exodus 1) so the
  // user can keep tapping straight through the canon. Disabled at the
  // very first/last chapter of the whole Bible.
  const currentBookIdx = bookList.findIndex(b => b.slug === bookSlug);
  const totalChapters = currentBook?.chapters ?? 1;
  const canPrev = !(currentBookIdx <= 0 && chapter === 1);
  const canNext = !(currentBookIdx === bookList.length - 1 && chapter === totalChapters);
  const goToPrevChapter = () => {
    if (chapter > 1) {
      goToChapter(bookSlug, chapter - 1);
    } else if (currentBookIdx > 0) {
      const prev = bookList[currentBookIdx - 1];
      goToChapter(prev.slug, prev.chapters);
    }
  };
  const goToNextChapter = () => {
    if (chapter < totalChapters) {
      goToChapter(bookSlug, chapter + 1);
    } else if (currentBookIdx < bookList.length - 1) {
      const next = bookList[currentBookIdx + 1];
      goToChapter(next.slug, 1);
    }
  };

  // Chapter narration — streamed from the `herbible-audio-7languages` R2
  // bucket via expo-audio. Source URL is keyed by (translation lang, book
  // slug, chapter). ONE native player lives for the whole screen and the
  // source is SWAPPED with player.replace() (the sync effect below) — it used
  // to be a new player per chapter, which tore the media session down and
  // re-asserted it on every crossing: on iOS each assert leaks a set of
  // remote-command targets (expo-audio 1.1.1 MediaController.enableRemoteCommands
  // adds closures its disable never removes — one lock-screen +10 s then seeks
  // N×10 s), and continuous playback (2026-09-16 autoplay) would have crossed
  // dozens of chapters per session. Errors (chapter not yet
  // recorded → 404 from the CDN) are swallowed by expo-audio — the
  // play button stays clickable but silent, which is the right
  // degradation while the narration backlog is being filled.
  // No source at all for an edition the narration wasn't read from (the
  // modern texts, constants/editions.ts): words that don't match the page are
  // worse than no Listen button, which the header hides for the same reason.
  const audioSrc = translation.audio ? bibleAudioUrl(translation.code, bookSlug, chapter) : null;
  const audioPlayer = useAudioPlayer(null);

  // Hand this player to the app-root floating pill so narration stays
  // controllable after the user leaves this tab. Registration is by reference
  // only — the pill subscribes to status in its own leaf, so nothing here
  // re-renders on the ~250ms tick.
  const audioMini = useAudioMini();
  const { register: registerMini, unregister: unregisterMini, setOwnerFocused } = audioMini;
  // COARSE audio state only — the high-frequency useAudioPlayerStatus
  // subscription lives in the render-null <AudioStatusBridge> leaf (bottom of
  // the JSX). Subscribing HERE re-rendered this entire screen on every ~250ms
  // currentTime tick while narration played, visibly janking page swipes and
  // scrolling (user-reported, 2026-07-09). These two values change rarely:
  // playing flips on user action, the verse advances every few seconds.
  const [audioPlaying, setAudioPlaying] = useState(false);
  const [activeAudioVerse, setActiveAudioVerse] = useState<number | null>(null);
  const onAudioPlayingChange = useCallback((p: boolean) => { setAudioPlaying(p); setNarrationPlaying(p); }, []);
  // A tree remount (cloud restore, the root error boundary) releases the
  // player natively before any `playing: false` status can arrive — the
  // process-wide flag must not outlive this screen (audit 2026-09-18).
  useEffect(() => () => { setNarrationPlaying(false); setNarrationAdvancing(false); }, []);
  const onAudioVerseChange = useCallback((v: number | null) => setActiveAudioVerse(v), []);

  // Narration deliberately KEEPS PLAYING in the background (owner 2026-08-24).
  // The old pause-on-background effect lived here; it existed because we ran
  // no media session, so backgrounded audio was uncontrollable. Both halves
  // are now real: the lock-screen assert effect below puts up media controls
  // (Android media notification via expo-audio's foreground service, iOS Now
  // Playing), and the narration session's doNotMix focus means another app
  // starting audio pauses us automatically on both platforms.

  // Per-verse timestamps for karaoke-style highlighting. Fetched once per
  // chapter (cached in AsyncStorage by the service), then binary-searched
  // inside the bridge on every status update — cheap even on long chapters
  // because verse counts top out around 50.
  const [audioTimestamps, setAudioTimestamps] = useState<ChapterTimestamps | null>(null);
  useEffect(() => {
    let alive = true;
    loadTimestamps(translation.code, bookSlug, chapter).then(ts => {
      if (alive) setAudioTimestamps(ts);
    });
    return () => { alive = false; };
  }, [translation.code, bookSlug, chapter]);

  // Auto-scroll the active verse into view as the audio walks through the
  // chapter. Only fires when the verse number CHANGES — otherwise every
  // status tick (~250 ms) would re-trigger a scrollTo at the same Y and
  // janks the reader. The 1/3-from-top target keeps the user looking at
  // the verse without losing context above/below; clamped to >=0 so the
  // top of the chapter never tries to scroll negative.
  // ── Immersive reading: hide the bottom tab bar while she reads ────────────
  // Direction-based with a dead zone so a jittery finger can't strobe the bar:
  // scrolling DOWN past the top region hides it, scrolling UP by more than a few
  // px brings it back, and the very top of a chapter always shows it. Reading
  // position is tracked in a ref (no re-render per frame); only a genuine
  // flip touches state, so scrolling stays at 60fps.
  // Only while THIS tab is in front. Tab screens never unmount, and narration
  // auto-scrolls the reader to the verse being read — so with audio playing from
  // another tab those programmatic scrolls would fire this handler and slide the
  // tab bar away under a user who isn't even in the Bible reader.
  const readerFocusedRef = useRef(false);
  useFocusEffect(useCallback(() => {
    readerFocusedRef.current = true;
    return () => { readerFocusedRef.current = false; };
  }, []));

  // Once the bar has given up its layout space (TabBar.tsx, 260 ms after the
  // slide) the reader's bottom is the bare window edge: the content tail and
  // the floating buttons move up by the safe-area inset for that stretch.
  // Keyed on the COLLAPSE, not the slide, so it lands in the same commit as
  // the box going — one move, not two.
  const tabBarCollapsed = useTabBarCollapsed();
  const immersiveLift = tabBarCollapsed ? insets.bottom : 0;

  const lastYRef = useRef(0);
  const onReaderScroll = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (selVerseRef.current !== null) setSelVerse(null); // preserved: any scroll clears the selection without 60Hz state checks
    if (!readerFocusedRef.current) return;               // background auto-scroll must not touch the tab bar
    const y = e.nativeEvent.contentOffset.y;
    const dy = y - lastYRef.current;
    lastYRef.current = y;
    // A drag inside the spotlight's interactive hole scrolls the chapter and
    // leaves the hole framing some other verse: the step ends instead.
    if (lexGuideStageRef.current === 'word' && Math.abs(dy) > 6) lexGuideDismissRef.current('scrolled');
    if (y <= 24) { setTabBarHidden(false); return; }      // chapter top → always visible
    if (dy > 6) setTabBarHidden(true);                    // reading forward → immerse
    else if (dy < -6) setTabBarHidden(false);             // pulling back → resurface
  }, []);

  // The bar must never stay hidden once the reader isn't in front of her:
  // leaving the tab, opening a modal over it, or unmounting all restore it.
  // useFocusEffect's cleanup already runs on unmount as well as on blur, so one
  // registration covers both (a second unmount-only effect was redundant).
  useFocusEffect(useCallback(() => () => resetTabBarHidden(), []));

  const readerScreenActive = useScreenActive();
  const lastScrolledVerseRef = useRef<number | null>(null);
  useEffect(() => {
    if (activeAudioVerse == null) {
      lastScrolledVerseRef.current = null;
      return;
    }
    if (!readerScreenActive || AppState.currentState !== 'active') return;
    if (lastScrolledVerseRef.current === activeAudioVerse) return;
    const y = verseYRef.current[activeAudioVerse];
    if (typeof y === 'number') {
      // Stamp ONLY after layout `y` is known so unlocking after a background
      // chapter advance catches up as soon as `onLayout` measures the verse!
      lastScrolledVerseRef.current = activeAudioVerse;
      scrollRef.current?.scrollTo({ y: Math.max(0, y - 120), animated: true });
    }
  }, [activeAudioVerse, readerScreenActive]);
  const [shareVerse, setShareVerse]   = useState<{ ref: string; text: string } | null>(null);
  const [noteVerse, setNoteVerse]     = useState<{ ref: string; text: string } | null>(null);
  // Index into `verses` for the verse whose Explanation is currently open.
  // Inlined under that verse, so we only need an index — no copy of the text.
  const [exploreIdx, setExploreIdx]   = useState<number | null>(null);
  // Commentary state machine. Reset every time the user opens Explore on a
  // new verse (or changes chapter/book/translation). Caches the parsed
  // chapter so navigating between two verses in the same chapter doesn't
  // re-fetch — the AsyncStorage cache in fetchCommentaryChapter also
  // handles process restarts. 'error' covers any failure including the
  // 5-second timeout below: every KJV verse is supposed to have data, so a
  // miss is a real error rather than a graceful "no data for this verse".
  const [commentaryState, setCommentaryState] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [commentaryByVerse, setCommentaryByVerse] = useState<Record<number, string>>({});
  // Track the (book, chapter, lang) currently loaded so we know when to
  // invalidate. Keep as a single string key so the useEffect dep array
  // stays primitive.
  const commentaryKey = `${translation.code}:${bookSlug}:${chapter}`;
  const loadedCommentaryKey = useRef<string | null>(null);
  useEffect(() => {
    if (exploreIdx == null) return;                                             // no card open → don't fetch
    if (loadedCommentaryKey.current === commentaryKey && commentaryState === 'ready') return;
    let cancelled = false;
    setCommentaryState('loading');
    // Per-attempt timeout via Promise.race so a slow fetch resolving later
    // doesn't stomp a cancelled request. 9s (was 5s) tolerates jsDelivr's
    // cold-start latency: the FIRST request for a file at a given commit can
    // take several seconds while the CDN packs it from GitHub — 5s tripped a
    // false "Network error" that vanished on a manual retry. We now also
    // auto-retry once silently before surfacing the error.
    const attempt = () => Promise.race([
      fetchCommentaryChapter(CORPUS_CDN_ROOT, translation.code, bookSlug, chapter),
      new Promise<never>((_, rej) => setTimeout(() => rej(new Error('timeout')), 9000)),
    ]);
    attempt()
      .catch(() => attempt())   // one transparent retry (2nd hit is usually warm-cached)
      .then((data) => {
        if (cancelled || !data) return;
        const lookup: Record<number, string> = {};
        for (const v of data.verses) lookup[v.verse] = v.text;
        setCommentaryByVerse(lookup);
        loadedCommentaryKey.current = commentaryKey;
        setCommentaryState('ready');
      })
      .catch(() => {
        if (cancelled) return;
        setCommentaryState('error');
      });
    return () => { cancelled = true; };
  }, [exploreIdx, commentaryKey, translation.code, bookSlug, chapter]);
  // Toast supports an optional Feather icon — a soft white card variant
  // is rendered when `icon` is set (used by the bookmark-added confirm),
  // otherwise the default dark pill renders for plain text messages.
  const [toast, setToast] = useState<{ text: string; icon?: keyof typeof Feather.glyphMap } | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showToast = (msg: string, opts: { icon?: keyof typeof Feather.glyphMap; ms?: number } = {}) => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToast({ text: msg, icon: opts.icon });
    toastTimerRef.current = setTimeout(() => setToast(null), opts.ms ?? 1400);
  };
  showToastRef.current = showToast;
  useEffect(() => () => { if (toastTimerRef.current) clearTimeout(toastTimerRef.current); }, []);

  // ── Original-language lexicon (owner 2026-09-17, dev-guide §11c) ─────────
  // KJV only — the tagging describes that edition's words. The chapter's tags
  // (~11 KB, cached forever under the path version) load beside the chapter;
  // a verse the build could not align falls back to plain text. Long-press a
  // tagged word → LexiconSheet; a plain tap still opens the verse toolbar.
  const lexiconOn = translation.id === LEXICON_EDITION_ID;
  const [lexTags, setLexTags] = useState<TaggedChapter | null>(null);
  useEffect(() => {
    if (!lexiconOn) { setLexTags(null); return; }
    let alive = true;
    setLexTags(null);
    loadTaggedChapter(bookSlug, chapter).then(c => { if (alive) setLexTags(c); }).catch(() => { /* plain text this chapter */ });
    return () => { alive = false; };
  }, [lexiconOn, bookSlug, chapter]);
  const tagsByVerse = useMemo(() => {
    const m = new Map<number, TaggedSegment[]>();
    if (lexTags && lexTags.book === bookSlug && lexTags.chapter === chapter) for (const v of lexTags.verses) if (v.w) m.set(v.n, v.w);
    return m;
  }, [lexTags, bookSlug, chapter]);
  const [lexWord, setLexWord] = useState<{ word: TaggedWord; verse: number } | null>(null);
  const lexGuideSheetOpened = lexGuide.noteSheetOpened;
  const onWordLongPress = useCallback((word: TaggedWord, verse: number) => {
    setSelVerse(null);
    setLexWord({ word, verse });
    lexGuideSheetOpened();          // the spotlight's success; also "she knows the gesture"
  }, [lexGuideSheetOpened]);
  // The word the spotlight marks: the first content word in the first tagged
  // verse among the top three rows (row = index into verseRefs).
  const lexGuideTarget = useMemo(() => {
    for (let row = 0; row < Math.min(3, verses.length); row++) {
      const pick = pickGuideWord(tagsByVerse.get(verses[row].verse));
      if (pick) return { row, verse: verses[row].verse, index: pick.index, text: pick.text.replace(/[.,;:!?]+$/, '') };
    }
    return null;
  }, [verses, tagsByVerse]);
  const setLexGuideTarget = lexGuide.setTarget;
  const setLexGuideMeasurer = lexGuide.setMeasurer;
  useEffect(() => {
    setLexGuideTarget(lexGuideTarget ? { verse: lexGuideTarget.verse, index: lexGuideTarget.index, text: lexGuideTarget.text } : null);
    setLexGuideMeasurer(lexGuideTarget
      ? () => measureRefInWindow({ current: verseRefs.current[lexGuideTarget.row] ?? null })
      : null);
    return () => setLexGuideMeasurer(null);
  }, [lexGuideTarget, setLexGuideTarget, setLexGuideMeasurer]);
  // Only when the spotlight could not be placed: the plain hint toast instead.
  const setLexGuideFallback = lexGuide.setFallbackHint;
  useEffect(() => {
    setLexGuideFallback(() => showToast(t('lexicon.hint'), { icon: 'book-open', ms: 3400 }));
    return () => setLexGuideFallback(null);
    // showToast/t change identity per render; the fallback only needs the current ones.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setLexGuideFallback]);
  // A ref tapped in the card / full entry: jump the reader there.
  const openLexiconVerse = useCallback((ref: string) => {
    const p = parseLexiconRef(ref);
    if (!p) return;
    if (p.slug === bookSlug && p.chapter === chapter) {
      // Same chapter: goToChapter would be a no-op setState and the row's
      // onLayout never fires again — a pending verse left armed here would
      // land the NEXT chapter she opens on that verse (audit 2026-09-18).
      const y = verseYRef.current[p.verse];
      if (y != null) scrollRef.current?.scrollTo({ y: Math.max(0, y - 16), animated: true });
      return;
    }
    pendingScrollVerseRef.current = p.verse;
    goToChapter(p.slug, p.chapter);
  }, [goToChapter, bookSlug, chapter]);
  // Full-screen audio player (the pink listen button opens it). Reuses this
  // screen's audioPlayer so opening doesn't restart/duplicate playback, and
  // closing leaves audio running (karaoke highlight continues here).
  const [showPlayer, setShowPlayer] = useState(false);
  // What ends the spotlight: the drawer or the player painting over it, or the
  // verse toolbar opening under it (a plain tap in the hole selects the verse).
  // The sheet opening is reported by onWordLongPress — that one is the success.
  const lexGuideStage = lexGuide.stage;
  const lexGuideDismiss = lexGuide.dismiss;
  useEffect(() => {
    if (lexGuideStage !== 'word') return;
    if (drawer) lexGuideDismiss('drawer');
    else if (showPlayer) lexGuideDismiss('player');
    else if (searchOpen) lexGuideDismiss('search');
    else if (fontMenu) lexGuideDismiss('font_menu');
    else if (selVerse != null) lexGuideDismiss('verse_tapped');
    else if (audioPlaying) lexGuideDismiss('narration');       // karaoke auto-scroll moves the anchor
    else if (focusRange) lexGuideDismiss('focus');             // a one-shot focus scrolls the reader away
  }, [lexGuideStage, drawer, showPlayer, searchOpen, fontMenu, selVerse, audioPlaying, focusRange, lexGuideDismiss]);

  // Register in-screen sheets and the unread-confirm Modal with the prompt
  // surface so root nudges / interstitials never paint on top of them.
  useSheetSurface(drawer || searchOpen || fontMenu || !!unreadConfirm);

  // ── Keep the floating audio pill in sync ──────────────────────────────────
  // Register the player + what it's playing. Defer opening BibleAudioPlayer's
  // <Modal> until BibleScreen finishes focusing + 500ms settle so tapping the
  // floating pill from a `fullScreenModal` never presents a Modal mid-dismissal
  // on iOS (which leaves `_isPresented = YES` stranded invisibly).
  const pendingOpenPlayerRef = useRef(false);
  const openPlayerTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (openPlayerTimerRef.current) clearTimeout(openPlayerTimerRef.current);
  }, []);
  useEffect(() => {
    registerMini(audioPlayer, {
      label: `${currentBook?.name || bookSlug} ${chapter}`,
      onOpen: () => {
        if ((navigation as { isFocused?: () => boolean }).isFocused?.()) {
          setShowPlayer(true);
          return;
        }
        pendingOpenPlayerRef.current = true;
        const parent = navigation.getParent() as { canGoBack?: () => boolean; popToTop?: () => void } | undefined;
        if (parent?.canGoBack?.() && parent.popToTop) {
          parent.popToTop();
        }
        navigation.navigate('Tabs', { screen: 'bible' });
      },
    });
    return () => unregisterMini(audioPlayer);
  }, [audioPlayer, currentBook?.name, bookSlug, chapter, registerMini, unregisterMini, navigation]);

  // The pill hides while THIS screen is focused — the full transport bar is
  // right here, and two stop buttons is worse than one. On blur it appears.
  useFocusEffect(
    React.useCallback(() => {
      setOwnerFocused(true);
      if (pendingOpenPlayerRef.current) {
        pendingOpenPlayerRef.current = false;
        if (openPlayerTimerRef.current) clearTimeout(openPlayerTimerRef.current);
        openPlayerTimerRef.current = setTimeout(() => { setShowPlayer(true); }, 500);
      }
      return () => setOwnerFocused(false);
    }, [setOwnerFocused]),
  );

  // Narration session + lock-screen controls (owner 2026-08-24), both driven
  // by ACTUAL playback — audioPlaying flipping true — never by the tap alone.
  // Four of seven languages have no human voice yet and a missing chapter
  // 404s silently (see the audioSrc note above): keying on real playback
  // means a silent play button never steals audio focus from her music and
  // never posts a dead media notification.
  //
  // The doNotMix mode re-applies on every rising edge (idempotent, cheap);
  // the lock-screen assert is once per SESSION on the one persistent player
  // instance. A chapter crossing on that instance (transport prev/next, or
  // the 2026-09-16 autoplay advancing in the background) only needs the
  // title changed — updateLockScreenMetadata in the effect below: a notify()
  // on Android, a Now Playing refresh on iOS, no service start, no
  // re-assert (each assert leaks remote-command targets on iOS, see the
  // player note above). openPlayer resets the guard so a session RESTART on
  // the same instance (pill X off-tab, back, FAB again) re-asserts controls
  // the X tore down. Background-safety of the crossing itself: the Android
  // MediaSessionService stays foregrounded across the swap (the player is
  // never released mid-session; media3 keeps it up while paused), so no
  // Context.startForegroundService ever runs from the background. The
  // try/catch is the "keep playing without lock-screen controls rather than
  // crash" floor.
  const lockAssertedFor = useRef<object | null>(null);
  useEffect(() => {
    if (!audioPlaying) return;
    // audioPlaying is COARSE state and lags an instance swap by one bridge
    // tick — on a chapter/translation change it is still the RELEASED
    // player's true. The native getter is this instance's truth: without
    // this guard, a manual chapter turn re-posted lock-screen controls for
    // a paused (or 404-silent) player the release had just torn down
    // (swarm F1, 2026-08-24). Releasing the old instance clears the media
    // session on BOTH platforms (sharedObjectDidRelease → clearSession /
    // setActivePlayer(nil)), so skipping here means a manual navigation
    // reads as "I'm reading now" — controls return on the next real play.
    if (!audioPlayer.playing) return;
    // Android requests audio focus ONLY inside play(), and skips the request
    // entirely under MIX — which is exactly what the mode was when this
    // playback started (the doNotMix flip deliberately waits for real sound,
    // see above). Writing the mode alone grabs nothing, so the first play of
    // every session would neither pause her music nor be pausable by other
    // apps (swarm F1, 2026-08-24). The fix: once the doNotMix write has
    // LANDED, re-issue play() on the still-playing instance — idempotent for
    // playback, but it runs the native focus request under the new mode. The
    // same compensation heals lock-screen resumes, which drive the raw
    // player through the media session and never request focus themselves.
    // The .playing re-check keeps a pause she made during the write's beat
    // from being overridden.
    const playingInstance = audioPlayer;
    applyNarrationAudioMode().then(() => {
      try { if (playingInstance.playing) playingInstance.play(); } catch { /* released mid-flight — next play re-runs this */ }
    });
    if (lockAssertedFor.current === audioPlayer) return;
    lockAssertedFor.current = audioPlayer;
    try {
      audioPlayer.setActiveForLockScreen(
        true,
        { title: `${currentBook?.name || bookSlug} ${chapter}`, artist: 'Her Bible' },
        { showSeekForward: true, showSeekBackward: true },
      );
    } catch { /* controls unavailable — playback itself is unaffected */ }
  }, [audioPlaying, audioPlayer, currentBook?.name, bookSlug, chapter]);
  // Chapter crossing on the asserted instance → retitle the controls. Native
  // no-op while the controls are down (after the pill's X), so nothing
  // resurrects a session she ended.
  useEffect(() => {
    if (lockAssertedFor.current !== audioPlayer) return;
    try {
      audioPlayer.updateLockScreenMetadata({ title: `${currentBook?.name || bookSlug} ${chapter}`, artist: 'Her Bible' });
    } catch { /* controls unavailable */ }
  }, [audioPlayer, currentBook?.name, bookSlug, chapter]);

  const audioCompanion = useMemo(() => audioCompanionEdition(translation), [translation]);
  const pendingCompanionPlayRef = useRef(false);
  const openPlayer = () => {
    if (!translation.audio && audioCompanion) {
      Alert.alert(
        t('bibleAudio.switchEdition.title'),
        t('bibleAudio.switchEdition.body', { current: translation.edition, audioEdition: audioCompanion.edition }),
        [
          { text: t('common.cancel'), style: 'cancel' },
          {
            text: t('bibleAudio.switchEdition.cta'),
            onPress: () => {
              pendingCompanionPlayRef.current = true;
              chooseEdition(audioCompanion.id);
              logEvent('bible_audio_switch_edition', { from: translation.id, to: audioCompanion.id });
            },
          },
        ],
      );
      return;
    }
    setShowPlayer(true);
    // Genuine "user chose to listen" tap (pink headphones button) — distinct
    // from auto-resume on chapter change. book/chapter/translation = what's played.
    logEvent('bible_audio_play', { book: bookSlug, chapter, translation: translation.code, edition: translation.id });
    // A fresh session may be restarting on the SAME player instance (pill X
    // ended the last one) — clear the assert guard so the effect above puts
    // the lock-screen controls back up once playback actually starts. The
    // doNotMix focus grab also lives in that effect, keyed on REAL playback,
    // so a language without audio files never silences her music for nothing.
    lockAssertedFor.current = null;
    if (!audioPlayer.playing) { try { audioPlayer.play(); } catch {} }
  };
  useEffect(() => {
    if (!pendingCompanionPlayRef.current || !audioSrc) return;
    pendingCompanionPlayRef.current = false;
    setShowPlayer(true);
    lockAssertedFor.current = null;
    try { audioPlayer.play(); } catch {}
  }, [audioSrc, audioPlayer]);
  // Player verse-nav at a chapter boundary advances the chapter AND flags it
  // to auto-resume — the chapter-change effect below pauses on the swap, and
  // the resume effect re-plays once the new chapter's source is in.
  const resumeOnChapterLoadRef = useRef(false);
  // Guarded on canPrev/canNext: at the ends of the Bible nothing changes, and
  // a flag left armed there would auto-resume the NEXT manual chapter turn.
  const playerPrevChapter = () => { if (!canPrev) return; resumeOnChapterLoadRef.current = true; goToPrevChapter(); };
  const playerNextChapter = () => { if (!canNext) return; resumeOnChapterLoadRef.current = true; goToNextChapter(); };

  // Source sync — the one place the persistent player learns about a new
  // (translation, book, chapter). A MANUAL turn or translation switch while
  // listening reads as an implicit stop (dev-guide §8b, unchanged): pause()
  // first, unconditionally — on Android an ENDED chapter leaves ExoPlayer's
  // playWhenReady true, and a bare replace() would then start the new chapter
  // on its own. A transport crossing or an autoplay advance (resumeOnChapterLoadRef)
  // skips that pause: iOS's pause() schedules an audio-session deactivation
  // that would race the play() 100 ms later; replace() pauses the old item
  // natively itself. The explicit play() after the swap is what re-registers
  // iOS's end-of-item observer for the NEW item (replaceCurrentSource alone
  // leaves it bound to the old one) — never rely on replace's own auto-resume.
  //
  // Tab-away is NOT this effect's job: the bottom tabs never unmount and a tab
  // switch changes nothing here. Narration keeps playing on purpose and the
  // CONTROL travels with her via <AudioMiniHost> (registration effect above).
  const loadedSrcRef = useRef<string | null>(null);
  const audioRateRef = useRef<number>(translation.code === 'en' ? 1.1 : 1.0);
  const applyCurrentRate = useCallback(() => {
    const r = audioRateRef.current;
    try { (audioPlayer as any).setPlaybackRate(r, 'high'); } catch {
      try { audioPlayer.setPlaybackRate(r); } catch {}
    }
  }, [audioPlayer]);
  useEffect(() => {
    const resume = resumeOnChapterLoadRef.current;
    resumeOnChapterLoadRef.current = false;
    if (loadedSrcRef.current === audioSrc) return;
    loadedSrcRef.current = audioSrc;
    try {
      // Android: unconditionally — an ENDED chapter leaves playWhenReady true.
      // iOS: only while playing — its pause() also deactivates the audio
      // session, needless churn on an idle chapter flip.
      if (!resume && (Platform.OS === 'android' || audioPlayer.playing)) audioPlayer.pause();
      if (!audioSrc) return;                       // edition without narration — Listen is hidden
      audioPlayer.replace(audioSrc);
      applyCurrentRate();
      if (resume) {
        audioPlayer.play();
        applyCurrentRate();
      }
    } catch { /* released by a tree remount — the next mount owns its own player */ }
  }, [audioSrc, audioPlayer, applyCurrentRate]);

  // ── Autoplay + sleep timer (user request 2026-09-16) ─────────────────────
  // 'next' plays straight on into the next chapter (across books, up to
  // Revelation 22), 'repeat' loops this chapter natively, 'off' stops at the
  // chapter end as before. The sleep timer pauses the narration at a
  // wall-clock deadline whatever the mode. What the chapter-end handler needs
  // lives in refs so the status bridge's callback stays stable.
  const [autoplayMode, setAutoplayMode] = useState<AutoplayMode>(DEFAULT_AUTOPLAY_MODE);
  const autoplayModeRef = useRef(autoplayMode);
  autoplayModeRef.current = autoplayMode;
  useEffect(() => { loadAutoplayMode().then(setAutoplayMode); }, []);
  const changeAutoplayMode = useCallback((m: AutoplayMode) => {
    setAutoplayMode(m);
    saveAutoplayMode(m);
    try { logEvent('bible_autoplay_mode', { mode: m }); } catch {}
  }, []);
  // Android loops natively (gapless, keeps the speed). iOS's native loop
  // restarts with AVPlayer.play() at 1.0× and loses the chosen speed, so iOS
  // repeats from the chapter-end event instead (onChapterFinished below).
  useEffect(() => {
    try { audioPlayer.loop = autoplayMode === 'repeat' && Platform.OS === 'android'; } catch { /* released */ }
  }, [audioPlayer, autoplayMode]);

  const [sleep, setSleep] = useState<SleepTimer | null>(null);
  const sleepRef = useRef(sleep);
  sleepRef.current = sleep;
  const setSleepMinutes = useCallback((minutes: number | null) => {
    setSleep(minutes ? { until: Date.now() + minutes * 60_000, minutes } : null);
    try { logEvent('bible_sleep_timer', { minutes: minutes ?? 0 }); } catch {}
  }, []);
  // The deadline pauses whatever is playing. Two clocks, because RN Android
  // stops dispatching JS timers while the activity is paused (screen locked —
  // the sleep timer's whole use case): the setTimeout covers the foreground
  // and iOS (which keeps timers alive under background audio), and the status
  // bridge's onTick (every ~500 ms while playing, driven by native events)
  // covers a locked Android phone. fireSleep is idempotent — whichever lands
  // first wins, the other finds `sleep` already null.
  const fireSleep = useCallback(() => {
    const s = sleepRef.current;
    if (!s) return;
    sleepRef.current = null;
    setSleep(null);
    try { if (audioPlayer.playing) audioPlayer.pause(); } catch { /* released */ }
    showToast(t('bibleAudio.sleep.ended'), { icon: 'moon', ms: 2200 });
    try { logEvent('bible_sleep_fired', { minutes: s.minutes }); } catch {}
    // showToast/t change identity per render; the callback only needs the current ones.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [audioPlayer]);
  useEffect(() => {
    if (!sleep) return;
    const tm = setTimeout(fireSleep, Math.max(0, sleep.until - Date.now()));
    return () => clearTimeout(tm);
  }, [sleep, fireSleep]);
  // An interstitial pauses the narration and resumes it after (services/adAudio,
  // 2026-09-29). The ad's video plays on the same iOS audio session as this
  // player; with the narration left running under it, the next chapter end or
  // her next pause DEACTIVATED that session (expo-audio does so on every
  // pause/complete when no player of ours is playing) and the ad's video froze
  // mid-play. Only a playing narration is paused, and only that one resumes;
  // the playing-flip effect above then re-asserts the narration mode, since
  // the SDK leaves the category where its video put it.
  useAdAudioPause(
    () => {
      let was = false;
      try { was = audioPlayer.playing; } catch { /* released */ }
      if (was) { try { audioPlayer.pause(); } catch { /* released */ } }
      return was;
    },
    () => { try { audioPlayer.play(); } catch { /* released */ } },
  );
  const onAudioTick = useCallback(() => {
    if (sleepDeadlinePassed(sleepRef.current?.until ?? null, Date.now())) fireSleep();
  }, [fireSleep]);
  // The bedtime visit's other half: once per arrival, after the source effect
  // above has swapped tonight's chapter in — start the narration the way the
  // headphones button does and arm the 15-minute sleep timer. An edition
  // without narration keeps the dark page only; the card said so.
  const bedtimeArmedRef = useRef(false);
  useEffect(() => {
    if (!bedtime) { bedtimeArmedRef.current = false; return; }
    if (bedtimeArmedRef.current) return;
    bedtimeArmedRef.current = true;
    if (!audioSrc) return;
    setSleepMinutes(BEDTIME_SLEEP_MIN);
    openPlayer();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bedtime, audioSrc]);

  const posRef = useRef<ChapterPos>({ bookSlug, chapter });
  posRef.current = { bookSlug, chapter };
  const bookListRef = useRef(bookList);
  bookListRef.current = bookList;
  const narrationLangRef = useRef(translation.code);
  narrationLangRef.current = translation.code;
  const advancingRef = useRef(false);
  const PROBE_TIMEOUT_MS = 1500;
  const onChapterFinished = useCallback(() => {
    const from = posRef.current;
    const next = nextChapterPos(bookListRef.current, from);
    const sleepUntil = sleepRef.current?.until ?? null;
    const decision = decideAtChapterEnd({ mode: autoplayModeRef.current, sleepUntil, now: Date.now(), hasNext: next != null });
    if (decision === 'stop' && sleepDeadlinePassed(sleepUntil, Date.now())) fireSleep();
    if (decision === 'repeat') {
      // iOS only in practice (Android loops natively and never ends). The
      // explicit play() keeps the chosen speed and re-registers the end observer.
      try { void audioPlayer.seekTo(0); audioPlayer.play(); } catch { /* released */ }
      return;
    }
    if (decision !== 'advance' || !next || advancingRef.current) return;
    advancingRef.current = true;
    setNarrationAdvancing(true);
    const stopGen = narrationStopGen();
    void (async () => {
      // A chapter the narration catalog is missing (EN/ES/PT gaps) is skipped,
      // bounded, so a hole never turns into a HEAD-request storm. The probe is
      // time-boxed: past PROBE_TIMEOUT_MS the chapter is assumed present and
      // played — a slow network must never stall a crossing (in the background
      // a silent app is soon suspended by iOS), and a 404 there only means the
      // chapter stays silent, as it would on a manual tap. (On a locked
      // Android phone the time-box timer sleeps with the activity; the HEAD
      // itself still resolves.)
      // On a locked Android phone neither the time-box timer nor a stalled
      // socket (RN's OkHttp client has no read timeout) is guaranteed to
      // resolve, so in the background the probe is skipped: the chapter is
      // assumed present, and a missing one only stays silent.
      const present = (pos: ChapterPos) => (AppState.currentState !== 'active'
        ? Promise.resolve(true)
        : Promise.race([
          hasAudio(narrationLangRef.current, pos.bookSlug, pos.chapter),
          new Promise<boolean>(r => setTimeout(() => r(true), PROBE_TIMEOUT_MS)),
        ]));
      let target: ChapterPos | null = next;
      let skipped = 0;
      while (target && !(await present(target))) {
        target = ++skipped <= MAX_MISSING_SKIP ? nextChapterPos(bookListRef.current, target) : null;
      }
      advancingRef.current = false;
      if (!target) { setNarrationAdvancing(false); return; }
      // She moved on while the probe ran — a manual turn, the drawer, or the
      // pill's X — so this advance no longer describes her session.
      const now = posRef.current;
      if (now.bookSlug !== from.bookSlug || now.chapter !== from.chapter || narrationStopGen() !== stopGen) { setNarrationAdvancing(false); return; }
      // The next chapter's play() flips `playing` back on; the advance flag
      // only had to bridge the gap.
      setNarrationAdvancing(false);
      try { logEvent('bible_autoplay_next', { book: target.bookSlug, chapter: target.chapter, skipped }); } catch {}
      resumeOnChapterLoadRef.current = true;
      goToChapter(target.bookSlug, target.chapter);
    })();
  }, [goToChapter, audioPlayer, fireSleep]);

  // ── First-visit reader guide ──────────────────────────────────────────────
  // This screen owns the five anchors and the two effects the tour needs from
  // it; the trigger, stage machine and copy live in BibleGuideTrigger /
  // BibleGuideContext / BibleGuideHost.
  const guide = useBibleGuide();
  const guideToolsRef = useRef<View>(null);
  const guideBooksRef = useRef<View>(null);
  const guideAudioRef = useRef<View>(null);
  const guideVerseBarRef = useRef<View>(null);
  const guideCompleteRef = useRef<View>(null);
  useEffect(() => {
    guide.registerToolsMeasurer(guideToolsRef);
    guide.registerBooksMeasurer(guideBooksRef);
    guide.registerAudioMeasurer(guideAudioRef);
    guide.registerVerseBarMeasurer(guideVerseBarRef);
    guide.registerCompleteMeasurer(guideCompleteRef);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Every anchor from step 2 on lives in or below the verse list, and step 5's
  // CTA is not even rendered without verses. Starting against a spinner would
  // spotlight nothing, bail out through onUnmeasurable, and burn the once-ever
  // flag on a tour she never saw.
  const setChapterReady = guide.setChapterReady;
  useEffect(() => { setChapterReady(verses.length > 0); }, [verses.length, setChapterReady]);

  // The drawer paints over the overlay, so the guide hides while it is open —
  // and its CLOSE is what advances the 'books' step (she used the control we
  // highlighted). BibleGuideContext owns that rule.
  const setGuideDrawerOpen = guide.setDrawerOpen;
  useEffect(() => { setGuideDrawerOpen(drawer); }, [drawer, setGuideDrawerOpen]);

  const openVerseToolbarRef = useRef(openVerseToolbar);
  openVerseToolbarRef.current = openVerseToolbar;
  // Steps 4 and 5 both need verses on screen, and step 2 can leave the reader
  // re-fetching: she is invited to switch books there, so the guide may resume
  // into a chapter that is still loading. Wait briefly rather than anchoring to
  // a spinner. Capped well inside the overlay's own ~2.8s measure-retry budget —
  // if the chapter never arrives, the coach bails out and ends the tour, which is
  // the right failure: no step, rather than a step pointing at nothing.
  const versesLenRef = useRef(0);
  versesLenRef.current = verses.length;
  const waitForVerses = async () => {
    for (let i = 0; i < 6; i += 1) {
      if (versesLenRef.current > 0) return true;
      await new Promise<void>(r => setTimeout(r, 200));
    }
    return versesLenRef.current > 0;
  };
  const waitForVersesRef = useRef(waitForVerses);
  waitForVersesRef.current = waitForVerses;

  const setRevealVerseBar = guide.setRevealVerseBarHandler;
  const setHideVerseBar = guide.setHideVerseBarHandler;
  const setScrollToComplete = guide.setScrollToCompleteHandler;
  useEffect(() => {
    // Step 4 shows her the REAL toolbar rather than describing it. Scroll to the
    // top first (she may have read on before the tour reached this step), and
    // open it only once that settles: onReaderScroll clears the selection on any
    // scroll, so selecting first would have the toolbar wiped in the same beat
    // and step 4 would spotlight nothing.
    setRevealVerseBar(async () => {
      if (!await waitForVersesRef.current()) return;
      scrollRef.current?.scrollTo({ y: 0, animated: true });
      await new Promise<void>(r => setTimeout(r, 450));
      openVerseToolbarRef.current(0);
    });
    setHideVerseBar(() => setSelVerse(null));
    // Step 5 is the one step whose anchor is off screen: ride the chapter down
    // to the CTA. The overlay's measure-retry loop tolerates the travel; the
    // wait just means its FIRST attempt usually lands.
    setScrollToComplete(async () => {
      if (!await waitForVersesRef.current()) return;
      scrollRef.current?.scrollToEnd({ animated: true });
      await new Promise<void>(r => setTimeout(r, 600));
    });
  }, [setRevealVerseBar, setHideVerseBar, setScrollToComplete]);

  return (
    <View style={[styles.container, { backgroundColor: TH.bg === 'transparent' ? '#FBF7F6' : TH.bg }]}>
      {isFocused && <StatusBar style={effectiveTheme === 'dark' ? 'light' : 'dark'} />}
      {dlNotice && (
        <View style={[styles.dlNotice, { bottom: insets.bottom + 78 }]} pointerEvents="none">
          <Feather name="download" size={15} color="#fff" />
          <Text style={styles.dlNoticeText}>{dlNotice}</Text>
        </View>
      )}
      {/* Pinned header */}
      <TabSection delay={0}>
      <View style={[styles.bibleHeader, {
        paddingTop: insets.top + 8,
        borderBottomColor: effectiveTheme === 'dark' ? 'rgba(255,255,255,0.06)' : 'rgba(30,27,46,0.05)',
        backgroundColor: TH.bg === 'transparent' ? '#FBF7F6' : TH.bg,
      }]}>
        <TouchableOpacity ref={guideBooksRef} onPress={() => setDrawer(true)} style={styles.headerBtn} hitSlop={8}>
          <Feather name="menu" size={22} color={TH.txt} />
        </TouchableOpacity>
        <Text style={[styles.bookTitle, { color: TH.txt }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{bookTitle} {chapter}</Text>
        {/* The three right-hand tools are grouped so the reader guide can frame
            them as one. Layout is unchanged: the group takes ONE of the header's
            14pt gaps and reproduces the other two inside itself. collapsable
            false because a plain wrapper View gets flattened away on Android,
            and a flattened view has no window rect to measure. */}
        <View ref={guideToolsRef} collapsable={false} style={styles.headerTools}>
          <TouchableOpacity onPress={() => setParallelPickerOpen(true)} style={styles.headerBtn} hitSlop={8}>
            <Feather name="columns" size={21} color={parallelEnabled ? ROSE : TH.txt} />
          </TouchableOpacity>
          <TouchableOpacity onPress={() => setSearchOpen(true)} style={styles.headerBtn} hitSlop={8}>
            <Feather name="search" size={22} color={TH.txt} />
          </TouchableOpacity>
          <TouchableOpacity onPress={onBookmark} style={styles.headerBtn} hitSlop={8}>
            <Feather name="bookmark" size={22} color={bookmarked ? ROSE : TH.txt} />
          </TouchableOpacity>
          <TouchableOpacity onPress={() => setFontMenu(v => !v)} style={styles.headerBtn} hitSlop={8}>
            <Text style={[styles.headerT, { color: TH.txt }]}>T</Text>
          </TouchableOpacity>
        </View>
      </View>
      </TabSection>

      {/* Scrollable verses — wrapped in its own TabSection so it lifts in
          slightly after the pinned header, giving the screen a layered feel
          instead of one slab of motion. flex:1 on the wrapper preserves the
          fill-the-rest behaviour the ScrollView had as a direct child. */}
      <TabSection delay={50} style={{ flex: 1 }}>{/* 140 → 50 */}
      <ScrollView
        ref={scrollRef}
        style={styles.verseScroll}
        contentContainerStyle={[styles.verseContent, immersiveLift > 0 && { paddingBottom: 150 + immersiveLift }]}
        showsVerticalScrollIndicator={false}
        onScroll={onReaderScroll}
        scrollEventThrottle={16}
      >
        <Text style={[styles.chapterTitle, { color: TH.txt }]}>{bookTitle} {chapter}</Text>

        {/* Parallel / Compare Versions bar or 1-chapter preview paywall prompt */}
        {parallelEnabled && parallelAccess === 'paywall' && (
          <View style={[styles.parallelGateCard, { backgroundColor: TH.surface, borderColor: TH.border }]}>
            <View style={styles.parallelGateHead}>
              <Feather name="columns" size={18} color={ROSE} />
              <Text style={[styles.parallelGateTitle, { color: TH.txt }]}>{t('bibleReader.parallel.gateTitle')}</Text>
            </View>
            <Text style={[styles.parallelGateBody, { color: TH.sub }]}>{t('bibleReader.parallel.gateBody')}</Text>
            <View style={styles.parallelGateActions}>
              <TouchableOpacity
                onPress={() => navigation.navigate('RemoveAds', { source: 'parallel' })}
                activeOpacity={0.85}
                style={styles.parallelGateCta}
              >
                <Text style={styles.parallelGateCtaText}>{t('bibleReader.parallel.unlockCta')}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => setParallelMode(false)}
                activeOpacity={0.75}
                style={styles.parallelGateDismiss}
              >
                <Text style={[styles.parallelGateDismissText, { color: TH.sub }]}>{t('bibleReader.parallel.turnOff')}</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {parallelEnabled && parallelAccess !== 'paywall' && (
          <View style={[styles.parallelActiveBar, { backgroundColor: TH.surface, borderColor: TH.border }]}>
            <TouchableOpacity
              onPress={() => setParallelPickerOpen(true)}
              activeOpacity={0.8}
              style={styles.parallelActiveLeft}
            >
              <Feather name="columns" size={15} color={ROSE} />
              <Text style={[styles.parallelActiveText, { color: TH.txt }]} numberOfLines={1}>
                {editionShortLabel(translation.id)}  ↔  {editionShortLabel(secondaryEdition.id)}
              </Text>
              {parallelAccess === 'preview_active' && (
                <View style={styles.parallelPreviewTag}>
                  <Text style={styles.parallelPreviewTagText}>{t('bibleReader.parallel.freePreviewBadge')}</Text>
                </View>
              )}
            </TouchableOpacity>
            {parallelLoading ? (
              <ActivityIndicator size="small" color={ROSE} />
            ) : (
              <TouchableOpacity onPress={() => setParallelMode(false)} hitSlop={8}>
                <Feather name="x" size={17} color={TH.sub} />
              </TouchableOpacity>
            )}
          </View>
        )}

        {parallelCanRender && parallelError && !parallelLoading && (
          <Text style={[styles.parallelErrText, { color: TH.sub }]}>{t('bibleReader.parallel.loadError')}</Text>
        )}

        {loading && verses.length === 0 && (
          // Larger ROSE spinner during chapter transitions. iOS renders this
          // as the rotating circle-of-pink-dashes the user asked for; Android
          // uses its system equivalent at the same accent colour.
          <View style={styles.chapterLoader}>
            <ActivityIndicator size="large" color={ROSE} />
          </View>
        )}

        {error && (
          <View style={{ paddingVertical: 40, alignItems: 'center' }}>
            {/* Friendly line only — raw fetch errors ("Aborted", HTTP codes)
                must never reach the user (owner 2026-09-06). */}
            <Text style={{ fontSize: scaleFont(15), color: TH.sub, textAlign: 'center', paddingHorizontal: 24, lineHeight: scaleFont(22) }}>
              {t('bibleReader.chapterLoadError')}
            </Text>
            <TouchableOpacity
              onPress={() => { setError(null); setRetryTick(n => n + 1); }}
              activeOpacity={0.9}
              style={{ marginTop: 18, height: 46, paddingHorizontal: 28, borderRadius: BTN_RADIUS, backgroundColor: ROSE, alignItems: 'center', justifyContent: 'center' }}
            >
              <Text style={{ color: '#FFFFFF', fontSize: scaleFont(15.5), fontWeight: '700', fontFamily: FONTS.latoBold, letterSpacing: 0.4 }}>
                {t('bibleReader.chapterRetry')}
              </Text>
            </TouchableOpacity>
          </View>
        )}

        {verses.map((v, i) => {
          const hl = getColor(translation.code, bookSlug, chapter, v.verse);
          // Map-backed O(1) lookup via getHighlightStyle — returns pastel fills
          // on light themes and high-chroma jewel tones (with accent bar + crisp
          // verse number ink) on dark mode so highlights never turn grey/muddy.
          const hlStyle = getHighlightStyle(hl, TH.isDark);
          const hlColor = hlStyle?.bg;
          const isSel = selVerse === i;
          // True when the audio narration is currently inside this verse
          // (per the timestamps file). Triggers a soft ROSE tint that walks
          // verse-by-verse as the chapter plays — a karaoke-style cue.
          // Yields to user-applied highlights (`hlColor`) so an explicit
          // colour choice isn't overridden, and yields to selection
          // (`isSel`) so the menu always reads as "this one is selected".
          const isAudioActive = activeAudioVerse === v.verse;
          const hasVerseSurface = !!hlColor || isSel || isAudioActive;
          const verseSurfaceBg = hlColor
            ?? (isSel
              ? (TH.isDark ? 'rgba(255,255,255,0.09)' : 'rgba(30,27,46,0.05)')
              : (isAudioActive
                ? (TH.isDark ? 'rgba(230,63,105,0.28)' : 'rgba(230,63,105,0.14)')
                : undefined));
          const verseNumColor = hlStyle?.verseNum ?? TH.verseNum;
          const verseTextColor = TH.isDark && hlStyle ? '#FFFFFF' : TH.txt;
          // When a one-shot focus is active for this chapter, every verse
          // outside the range is dimmed so the eye lands on the cited verses.
          const focusActive = focusRange
            && focusRange.bookSlug === bookSlug
            && focusRange.chapter === chapter;
          const dimmed = !!focusActive
            && (v.verse < focusRange!.verseStart || v.verse > focusRange!.verseEnd);
          return (
            <View
              key={i}
              ref={(r) => { verseRefs.current[i] = r; }}
              // A real native view: the lexicon guide measures the first row for
              // its spotlight, and Android would otherwise flatten a wrapper that
              // only lays out (same reason the header tools anchor sets it).
              collapsable={false}
              onLayout={(e) => {
                const y = e.nativeEvent.layout.y;
                verseYRef.current[v.verse] = y;
                if (pendingScrollVerseRef.current === v.verse) {
                  pendingScrollVerseRef.current = null;
                  scrollRef.current?.scrollTo({ y: Math.max(0, y - 16), animated: true });
                } else if (
                  activeAudioVerse === v.verse &&
                  lastScrolledVerseRef.current !== v.verse &&
                  readerScreenActive &&
                  AppState.currentState === 'active'
                ) {
                  lastScrolledVerseRef.current = v.verse;
                  scrollRef.current?.scrollTo({ y: Math.max(0, y - 120), animated: true });
                }
              }}
              style={{ marginBottom: paragraphSpacing }}
            >
              <TouchableOpacity
                onPress={() => handleVerseTap(i)}
                activeOpacity={0.7}
                style={[
                  hasVerseSurface && styles.verseSurface,
                  hasVerseSurface && TH.isDark && hlStyle?.accent && styles.verseSurfaceDarkHl,
                  verseSurfaceBg ? { backgroundColor: verseSurfaceBg } : undefined,
                  dimmed && { opacity: 0.32 },
                ]}
              >
                {TH.isDark && hlStyle?.accent && (
                  <View
                    pointerEvents="none"
                    style={[styles.verseHlAccent, { backgroundColor: hlStyle.accent }]}
                  />
                )}
                <Text style={[
                  styles.verse,
                  {
                    fontFamily: FONT_FAMILY[font],
                    fontSize: readerFont,
                    lineHeight: readerFont * lineH,
                    color: verseTextColor,
                  },
                ]}>
                  <Text style={[styles.verseNum, { color: verseNumColor, fontSize: readerFont * 0.72 }]}>{v.verse}  </Text>
                  {parallelCanRender && (
                    <Text style={[styles.parallelInlineBadge, { color: TH.sub }]}>[{editionShortLabel(translation.id)}] </Text>
                  )}
                  {tagsByVerse.has(v.verse) ? (
                    <TaggedVerseText
                      segs={tagsByVerse.get(v.verse) as TaggedSegment[]}
                      onPress={() => handleVerseTap(i)}
                      onWordLongPress={(w) => onWordLongPress(w, v.verse)}
                      highlightIndex={lexGuideStage === 'word' && lexGuideTarget?.verse === v.verse ? lexGuideTarget.index : undefined}
                      redLetterColor={redLetter && isRedLetterVerse(bookSlug, chapter, v.verse) ? TH.redLetter : undefined}
                    />
                  ) : (
                    redLetter && isRedLetterVerse(bookSlug, chapter, v.verse)
                      ? splitRedLetterSegments(bookSlug, chapter, v.verse, v.text).map((seg, si) => (
                          <Text key={si} style={seg.red ? { color: TH.redLetter } : undefined}>{seg.text}</Text>
                        ))
                      : v.text
                  )}
                </Text>
              </TouchableOpacity>
              {parallelCanRender && parallelVerses.has(v.verse) && (() => {
                const pv = parallelVerses.get(v.verse)!;
                const pvRed = redLetter && isRedLetterVerse(bookSlug, pv.secondaryChapter, pv.secondaryVerse);
                return (
                  <View style={[styles.parallelSecondBox, { borderLeftColor: ROSE, backgroundColor: TH.surface }]}>
                    <Text style={[
                      styles.verse,
                      {
                        fontFamily: FONT_FAMILY[font],
                        fontSize: Math.max(12, readerFont - 1),
                        lineHeight: Math.max(12, readerFont - 1) * lineH,
                        color: TH.txt,
                      },
                      dimmed && { opacity: 0.32 },
                    ]}>
                      <Text style={[styles.parallelSecondTag, { color: ROSE }]}>{editionShortLabel(secondaryEdition.id)}  </Text>
                      {pvRed
                        ? splitRedLetterSegments(bookSlug, pv.secondaryChapter, pv.secondaryVerse, pv.text).map((seg, si) => (
                            <Text key={si} style={seg.red ? { color: TH.redLetter } : undefined}>{seg.text}</Text>
                          ))
                        : pv.text}
                    </Text>
                  </View>
                );
              })()}
              {exploreIdx === i && (
                <View style={[
                  styles.explainInline,
                  TH.isDark && { backgroundColor: 'rgba(230,63,105,0.14)' },
                ]}>
                  <View style={styles.explainHeader}>
                    <Text style={[styles.explainLabel, { color: TH.sub }]}>{t('bible.explanation.title')}</Text>
                    <TouchableOpacity onPress={() => setExploreIdx(null)} hitSlop={10}>
                      <Feather name="x" size={18} color={TH.sub} />
                    </TouchableOpacity>
                  </View>
                  {/* Render the commentary in the user's chosen reader font /
                      size / line-height. Three render branches:
                        loading → soft spinner + "Loading commentary…"
                        error   → muted "Network error. Try again."
                        ready   → Tyndale text for ~99 % of verses, Claude
                                  devotional fill for the 266 gap verses
                                  (all CC BY-SA 4.0, see About → Acknowledgments). */}
                  {commentaryState === 'loading' && (
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 4 }}>
                      <ActivityIndicator size="small" color={ROSE} />
                      <Text style={{ fontFamily: FONT_FAMILY[font], fontSize: readerFont - 2, color: TH.sub }}>
                        {t('bible.explanation.loading')}
                      </Text>
                    </View>
                  )}
                  {commentaryState === 'error' && (
                    <Text style={{ fontFamily: FONT_FAMILY[font], fontSize: readerFont - 2, color: TH.sub }}>
                      {t('bible.explanation.error')}
                    </Text>
                  )}
                  {commentaryState === 'ready' && (
                    <Text
                      style={{
                        fontFamily: FONT_FAMILY[font],
                        fontSize: readerFont - 1,
                        lineHeight: (readerFont - 1) * lineH,
                        color: TH.isDark ? '#FF9EB0' : ROSE,
                      }}
                    >
                      {commentaryByVerse[v.verse] || t('bible.explanation.none')}
                    </Text>
                  )}
                </View>
              )}
            </View>
          );
        })}

        {/* Contextual Bible Story weaving ribbon (Touchpoint #2) — appears
            quietly at the foot of chapters that have a 2-min Season 1 story. */}
        {verses.length > 0 && (() => {
          const matchedStory = bibleStoryForChapter(bookSlug, chapter);
          if (!matchedStory) return null;
          const storyTitle = matchedStory.title[uiLang as LanguageCode] ?? matchedStory.title.en;
          return (
            <TouchableOpacity
              onPress={() => (navigation as any).navigate('BibleStory', { id: matchedStory.id, from: 'bible_chapter' })}
              activeOpacity={0.85}
              style={[styles.storyRibbon, { backgroundColor: TH.surface }]}
              accessibilityRole="button"
            >
              <View style={styles.storyRibbonCopy}>
                <Text style={styles.storyRibbonKicker}>
                  {t('bibleStories.chapterRibbon')} · {t('bibleStories.minShort', { n: matchedStory.durationMin })}
                </Text>
                <Text style={[styles.storyRibbonTitle, { color: TH.txt }]} numberOfLines={1}>
                  {storyTitle}
                </Text>
              </View>
              <Feather name="chevron-right" size={20} color={ROSE} />
            </TouchableOpacity>
          );
        })()}

        {/* Mark-as-Complete CTA — replaces the old "open chapter → counters
            auto-increment" trigger. The user explicitly confirms they read
            by tapping this. First tap fires markToday() + markRead() (which
            in turn drive ProfileScreen "Days Read", scripture.streak7/30,
            scripture.first/read*, scripture.books*). Subsequent taps on a
            chapter already marked complete are no-ops — `isRead()` flips
            the button into a muted "Chapter completed" state on next mount.
            Hidden while the chapter is still loading. */}
        {verses.length > 0 && (() => {
          const completed = isRead(bookSlug, chapter);
          const onMark = () => {
            if (completed) {
              // Already done → offer to revert (styled confirm dialog below).
              setUnreadConfirm({ bookSlug, chapter });
              return;
            }
            markRead(bookSlug, chapter);
            markToday();
            // The Well Done screen replaces the old toast (owner 2026-08-21)
            // — one celebration, not two layers of feedback.
            setWellDone(true);
          };
          return (
            <TouchableOpacity
              ref={guideCompleteRef}
              onPress={onMark}
              activeOpacity={0.85}
              style={[styles.markCompleteBtn, completed && styles.markCompleteBtnDone]}
            >
              <Feather name={completed ? 'check' : 'check-circle'} size={20} color="#FFFFFF" />
              <Text style={styles.markCompleteBtnText}>
                {completed ? t('bibleReader.chapterCompleted') : t('bibleReader.markComplete')}
              </Text>
            </TouchableOpacity>
          );
        })()}
      </ScrollView>
      </TabSection>

      {wellDone && (() => {
        const totalCh = chaptersInBook(bookSlug);
        let readInBook = 0;
        for (let ch = 1; ch <= totalCh; ch++) {
          if (readChaptersMap.has(`${bookSlug}:${ch}`) || ch === chapter) readInBook++;
        }
        const bookDone = totalCh > 0 && readInBook >= totalCh;
        return (
          <ChapterDoneCelebration
            visible
            onClose={() => {
              setWellDone(false);
              showInterstitialAfterNavigation('chapter_end');
            }}
            bookName={bookTitle}
            readCount={readInBook}
            totalChapters={totalCh}
            bookCompleted={bookDone}
          />
        );
      })()}

      {/* Mark-as-unread confirmation — app-styled centered dialog (not the OS
          Alert) so the user can revert an accidentally-completed chapter. */}
      {/* Mounted only while open (dev-guide §2 rules 1, 5): a kept-mounted Modal
          with visible=false can strand its native window on iOS. */}
      {!!unreadConfirm && (
      <Modal visible transparent animationType="fade" onRequestClose={() => setUnreadConfirm(null)}>
        <View style={styles.unreadOverlay}>
          <View style={styles.unreadCard}>
            <Text style={styles.unreadTitle}>{t('bibleReader.unread.title')}</Text>
            <Text style={styles.unreadBody}>{t('bibleReader.unread.body')}</Text>
            <TouchableOpacity
              style={styles.unreadConfirmBtn}
              activeOpacity={0.85}
              onPress={() => {
                if (unreadConfirm) markUnread(unreadConfirm.bookSlug, unreadConfirm.chapter);
                setUnreadConfirm(null);
              }}
            >
              <Text style={styles.unreadConfirmText}>{t('bibleReader.unread.confirm')}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.unreadCancelBtn} activeOpacity={0.7} onPress={() => setUnreadConfirm(null)}>
              <Text style={styles.unreadCancelText}>{t('bibleReader.unread.cancel')}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
      )}

      {/* Verse toolbar */}
      {selVerse !== null && (
        <Animated.View
          ref={guideVerseBarRef}
          entering={safeEntering(FadeIn.duration(180))}
          style={[
            styles.verseToolbar,
            { top: toolbarTop },
            TH.isDark && styles.verseToolbarDark,
          ]}
        >
          <View style={styles.toolbarColors}>
            {HL_COLORS.map(c => {
              const v = verses[selVerse];
              const currentColor = v ? getColor(translation.code, bookSlug, chapter, v.verse) : undefined;
              const isSelected = currentColor === c.name;
              return (
                <View key={c.name} style={styles.colorDotSlot}>
                  <TouchableOpacity
                    onPress={() => toggleHighlight(c.name)}
                    style={[
                      styles.colorDot,
                      { backgroundColor: TH.isDark ? c.darkDot : c.dot },
                      isSelected && [
                        styles.colorDotSelected,
                        { borderColor: TH.isDark ? '#FFFFFF' : ROSE },
                      ],
                    ]}
                  />
                </View>
              );
            })}
          </View>
          <View style={[styles.toolbarDivider, TH.isDark && { backgroundColor: 'rgba(255,255,255,0.10)' }]} />
          <View style={styles.toolbarActions}>
            {TOOLBAR_ACTIONS.map(({ label, icon }) => {
              const v = selVerse !== null ? verses[selVerse] : null;
              const verseRef = v ? `${bookTitle} ${chapter}:${v.verse}` : '';
              const isSaved = label === 'Save' && !!v && hasVerse(verseRef);
              const actionColor = TH.isDark ? TH.txt : TXT;

              const onPress = () => {
                if (!v) { setSelVerse(null); return; }
                if (label === 'Save') {
                  // Toggle and keep the toolbar open so the user sees the heart fill / unfill.
                  // Gray toast confirms either direction so the user gets the
                  // same feedback affordance as Copy.
                  const existing = savedList.find(s => s.ref === verseRef);
                  if (existing) {
                    removeVerse(existing.id);
                    showToast('Removed');
                  } else {
                    addVerse(verseRef, v.text);
                    showToast('Saved');
                  }
                  return;
                }
                if (label === 'Copy') {
                  Clipboard.setStringAsync(`${v.text}\n— ${verseRef}`).catch(() => {});
                  // Android 13+ (and Samsung One UI on any version) shows its
                  // own black "Copied to clipboard" snackbar automatically when
                  // anything writes to the clipboard. Showing our app toast on
                  // top of that produces the two-pills-stacked artifact the
                  // user reported. iOS has no system confirmation, so we keep
                  // the toast there.
                  if (Platform.OS === 'ios') showToast('Copied');
                  setSelVerse(null);
                  return;
                }
                if (label === 'Notes') {
                  setNoteVerse({ ref: verseRef, text: v.text });
                  setSelVerse(null);
                  return;
                }
                if (label === 'Share') {
                  setShareVerse({ ref: verseRef, text: v.text });
                  setSelVerse(null);
                  return;
                }
                if (label === 'Explore') {
                  setExploreIdx(selVerse);
                  setSelVerse(null);
                  return;
                }
                setSelVerse(null);
              };

              return (
                <TouchableOpacity key={label} onPress={onPress} style={styles.toolbarAction}>
                  {label === 'Save'
                    ? <Ionicons
                        name={isSaved ? 'heart' : 'heart-outline'}
                        size={22}
                        color={isSaved ? ROSE : actionColor}
                      />
                    : <Feather name={icon} size={20} color={actionColor} />}
                  <Text style={[styles.toolbarActionText, { color: actionColor }, isSaved && { color: ROSE, fontWeight: '700' }]}>
                    {label === 'Save' && isSaved ? t('verseToolbar.saved') : t(TOOLBAR_LABEL_KEY[label])}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </Animated.View>
      )}

      {/* Bookmark "tag" indicator — drops down beneath the header on add,
          holds briefly, then slides back up. Pinned to the same right
          column as the header bookmark icon so the eye links the two. */}
      <Animated.View
        pointerEvents="none"
        style={[
          styles.bookmarkTag,
          { top: insets.top + 50 },
          bookmarkTagStyle,
        ]}
      >
        <Feather name="bookmark" size={20} color={ROSE} />
      </Animated.View>

      {/* Chapter-nav floating pair — Prev anchors bottom-LEFT corner,
          Next anchors bottom-RIGHT corner. Matches the natural thumb-arc
          for page-turn gestures (back-left / forward-right) and keeps both
          controls reachable one-handed. Theme-aware elevated frosted circles
          so the chevrons always stay razor-sharp (>= 7:1 contrast) across
          light, tinted, and dark reading themes. Disabled at canon ends. */}
      <TouchableOpacity
        onPress={goToPrevChapter}
        disabled={!canPrev}
        activeOpacity={0.85}
        accessibilityRole="button"
        accessibilityLabel="Previous chapter"
        style={[
          styles.chapterNavBtn,
          styles.chapterNavBtnLeft,
          { backgroundColor: TH.navBtnBg, borderColor: TH.navBtnBorder },
          TH.isDark && styles.chapterNavBtnDark,
          !canPrev && styles.chapterNavBtnDisabled,
          immersiveLift > 0 && { bottom: 24 + immersiveLift },
        ]}
        hitSlop={6}
      >
        <Feather name="chevron-left" size={24} color={canPrev ? TH.navBtnIcon : TH.navBtnIconDisabled} />
      </TouchableOpacity>
      <TouchableOpacity
        onPress={goToNextChapter}
        disabled={!canNext}
        activeOpacity={0.85}
        accessibilityRole="button"
        accessibilityLabel="Next chapter"
        style={[
          styles.chapterNavBtn,
          styles.chapterNavBtnRight,
          { backgroundColor: TH.navBtnBg, borderColor: TH.navBtnBorder },
          TH.isDark && styles.chapterNavBtnDark,
          !canNext && styles.chapterNavBtnDisabled,
          immersiveLift > 0 && { bottom: 24 + immersiveLift },
        ]}
        hitSlop={6}
      >
        <Feather name="chevron-right" size={24} color={canNext ? TH.navBtnIcon : TH.navBtnIconDisabled} />
      </TouchableOpacity>

      {/* Floating audio button. ALWAYS opens the player sheet — never toggles
          playback itself (per user: a bare pause button meant one tap always
          stopped the audio, so there was no way to reach the scrubber without
          interrupting it first). State is communicated by the glyph instead:
            • idle / paused → static headphones
            • playing       → a slowly SPINNING music note, so "live" is
              obvious and the tap still leads to the full transport. */}
      {/* Shown whenever this edition has narration OR a same-language companion
          edition has narration (e.g. BSB → KJV, PDDPT → RV1909, BLivre → Almeida):
          tapping on a modern edition offers a one-tap switch instead of hiding Listen. */}
      {(translation.audio || audioCompanion) && (
      <TouchableOpacity
        ref={guideAudioRef}
        onPress={openPlayer}
        style={[styles.audioBtn, immersiveLift > 0 && { bottom: 92 + immersiveLift }]}
        activeOpacity={0.85}
        accessibilityLabel={audioPlaying ? t('audioMini.playing') : undefined}
      >
        {audioPlaying
          ? <SpinningNote />
          : <Feather name="headphones" size={26} color="#fff" />}
      </TouchableOpacity>
      )}

      {/* Full-screen narration player (Modal — covers the tab bar). */}
      {/* Render-null leaf owning the high-frequency status subscription. */}
      <AudioStatusBridge
        player={audioPlayer}
        timestamps={audioTimestamps}
        onPlayingChange={onAudioPlayingChange}
        onVerseChange={onAudioVerseChange}
        onFinished={onChapterFinished}
        onTick={onAudioTick}
      />
      <BibleAudioPlayer
        visible={showPlayer}
        playing={audioPlaying}
        bookName={currentBook?.name || bookSlug}
        chapter={chapter}
        narrationLang={translation.code}
        onRateChange={(r) => { audioRateRef.current = r; }}
        player={audioPlayer}
        timestamps={audioTimestamps}
        onClose={() => setShowPlayer(false)}
        onPrevChapter={playerPrevChapter}
        onNextChapter={playerNextChapter}
        onQueue={() => { setShowPlayer(false); setDrawer(true); }}
        autoplayMode={autoplayMode}
        onAutoplayMode={changeAutoplayMode}
        sleep={sleep}
        onSleep={setSleepMinutes}
      />

      {/* Original-language lexicon — long-press on a KJV word (dev-guide §11c). */}
      <LexiconSheet
        word={lexWord?.word ?? null}
        verseRef={`${bookSlug} ${chapter}:${lexWord?.verse ?? 0}`}
        onClose={() => setLexWord(null)}
        onOpenEntry={(id) => navigation.navigate('LexiconEntry', { id })}
        onOpenSearch={() => navigation.navigate('LexiconSearch')}
        onOpenVerse={openLexiconVerse}
      />

      {/* Takes the coordinator slot and starts the first-visit reader guide.
          Null render; the overlay itself is root-mounted (BibleGuideHost). */}
      <BibleGuideTrigger />
      {/* The lexicon guide's slot: the word-study spotlight, after the reader tour. */}
      <LexiconGuideTrigger
        tagged={lexGuideTarget != null}
        blocked={drawer || showPlayer || searchOpen || fontMenu || parallelPickerOpen || selVerse != null || lexWord != null
          || audioPlaying || focusRange != null}
      />

      {/* Drawers/overlays */}
      {drawer && (
        <BookDrawer
          onClose={() => setDrawer(false)}
          books={bookList}
          currentSlug={bookSlug}
          currentChapter={chapter}
          onPick={(slug, ch) => { goToChapter(slug, ch); setDrawer(false); }}
          chaptersRead={chaptersRead}
          readingPercent={readingPercent}
          onOpenReadingMap={() => {
            setDrawer(false);
            navigation.navigate('BibleReadingMap');
          }}
        />
      )}
      {searchOpen && (
        <SearchOverlay
          onClose={() => setSearchOpen(false)}
          books={bookList}
          translationCode={translation.id}                                    // EDITION id — search reads the chapter cache
          translationSource={translation.source}
          currentBookSlug={bookSlug}
          onPick={slug => { goToChapter(slug, 1); setSearchOpen(false); }}
          onPickVerse={(slug, ch) => { goToChapter(slug, ch); setSearchOpen(false); }}
        />
      )}
      {fontMenu && (
        <ReaderSheet
          onClose={() => setFontMenu(false)}
          fontSize={fontSize} setFontSize={setFontSize}
          lineH={lineH} setLineH={setLineH}
          paragraphSpacing={paragraphSpacing} setParagraphSpacing={setParagraphSpacing}
          font={font} setFont={setFont}
          theme={theme} setTheme={(v) => { setBedtime(false); setTheme(v); }}
          redLetter={redLetter} setRedLetter={setRedLetter}
          redLetterColor={TH.redLetter}
          bottomInset={immersiveLift}
        />
      )}
      {parallelPickerOpen && (
        <ParallelCompareSheet
          onClose={() => setParallelPickerOpen(false)}
          primaryId={translation.id}
          enabled={parallelEnabled}
          secondaryId={resolvedSecondaryId}
          isPremium={isPremium}
          hasUsedPreview={!!parallelPreviewKey && parallelPreviewKey !== currentChapterKey}
          bottomInset={immersiveLift}
          onToggle={(next) => setParallelMode(next)}
          onPickSecondary={(id) => {
            setParallelMode(true, id);
            setParallelPickerOpen(false);
          }}
          onUpgrade={() => {
            setParallelPickerOpen(false);
            navigation.navigate('RemoveAds', { source: 'parallel' });
          }}
        />
      )}
      {shareVerse && (
        <ShareVerseSheet
          reference={shareVerse.ref}
          text={shareVerse.text}
          // Use the same daily prayer-bg photo as the home verse card so
          // the share image inherits the live photo backdrop (was falling
          // through to the pink/lav gradient — wrong per user). Slot
          // picked by time-of-day: morning bucket 5–17, evening otherwise.
          bgSource={prayerBg.imageFor(new Date().getHours() >= 5 && new Date().getHours() < 18 ? 'morning' : 'evening')}
          onClose={() => setShareVerse(null)}
        />
      )}
      {noteVerse && (
        <VerseNoteSheet
          verseRef={noteVerse.ref}
          verseText={noteVerse.text}
          onClose={() => setNoteVerse(null)}
          onSaved={() => showToast(t('verseNote.toast.saved'))}
        />
      )}
      {toast && (
        toast.icon ? (
          // White-card variant — small ROSE-tinted icon dot + dark text.
          // Used when the toast carries semantic info (Bookmark Added).
          <Animated.View
            // 500 ms slide-up + 500 ms fade-out — chapter-complete toast needs
            // to feel like a proper celebration, not a flicker. SlideInDown in
            // Reanimated means "enters from the bottom moving up", so the
            // banner pops up from below the tab bar. Same easing for entry,
            // straight fade on exit (no slide-down) so it dissolves in place.
            entering={safeEntering(SlideInDown.duration(500).easing(Easing.out(Easing.cubic)))}
            pointerEvents="none"
            style={[styles.softToast, { bottom: insets.bottom + 90 }]}
          >
            <View style={styles.softToastIcon}>
              <Feather name={toast.icon} size={12} color="#FFFFFF" />
            </View>
            <Text style={styles.softToastText}>{toast.text}</Text>
          </Animated.View>
        ) : (
          // Default dark pill — for plain confirmations (Copied, Saved).
          <Animated.View
            entering={safeEntering(FadeIn.duration(180))}
            pointerEvents="none"
            style={[styles.toast, { bottom: insets.bottom + 90 }]}
          >
            <Text style={styles.toastText}>{toast.text}</Text>
          </Animated.View>
        )
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    position: 'absolute',
    inset: 0,
  } as any,
  bibleHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: P,
    paddingVertical: 9,
    paddingBottom: 14,
    gap: 14,
    borderBottomWidth: 1,
  },
  headerBtn: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Groups search / bookmark / text-size. `gap` matches bibleHeader's so the
  // spacing is identical to when the three were direct children of the row.
  headerTools: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerT: {
    fontSize: 21,
    fontWeight: '700',
  },
  bookTitle: {
    flex: 1,
    fontSize: 17,
    fontWeight: '600',
    textAlign: 'center',
  },
  verseScroll: {
    flex: 1,
  },
  verseContent: {
    paddingHorizontal: P + 4,
    paddingBottom: 150,
    paddingTop: 14,
  },
  chapterTitle: {
    fontSize: 31.45,                                                             // 37 → 31.45 (-15 % per user)
    fontWeight: '600',
    textAlign: 'center',
    marginBottom: 30,
    marginTop: 14,
  },
  verse: {
    // wght comes from `fontVariationSettings` per-instance so the static
    // `fontWeight` is unset here — letting Reanimated/Yoga apply the
    // axis cleanly without a competing weight token.
    lineHeight: 32,
    color: TXT,
  },
  // Padded rounded container applied when a verse is highlighted, selected, or
  // audio-active. Negative horizontal margin cancels horizontal padding so the
  // Scripture text stays pinned to the exact same column with zero reflow.
  verseSurface: {
    marginHorizontal: -8,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 9,
    overflow: 'hidden',
  },
  verseSurfaceDarkHl: {
    marginLeft: -12,
    marginRight: -10,
    paddingLeft: 12,
    paddingRight: 10,
    paddingVertical: 7,
    borderRadius: 10,
  },
  verseHlAccent: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: 3.5,
  },
  // Centred ROSE spinner shown while a chapter is fetching. Padded so it
  // sits roughly where the first verse would, giving a stable visual
  // anchor instead of a tiny indicator at the very top.
  chapterLoader: {
    paddingVertical: 96,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // "Mark as Complete" — the only entry point now for incrementing Days
  // Read + chapter / book scripture badges. Visual template mirrors
  // PlanDayWalk's "Finish Reading" CTA so the gesture feels familiar.
  markCompleteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    height: 56,
    borderRadius: BTN_RADIUS,
    backgroundColor: ROSE,
    marginTop: 24,
    marginHorizontal: P,
    marginBottom: 28,
  },
  storyRibbon: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    marginTop: 28,
    marginHorizontal: P,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderRadius: CARD_RADIUS,
  },
  storyRibbonCopy: { flex: 1, minWidth: 0, gap: 3 },
  storyRibbonKicker: {
    fontSize: 14,
    fontFamily: FONTS.latoBold,
    fontWeight: '700',
    color: ROSE,
  },
  storyRibbonTitle: {
    fontSize: 17,
    fontFamily: FONTS.loraBold,
    fontWeight: '600',
    color: TXT,
  },
  // Muted-green "done" state once `isRead` returns true for this chapter.
  // Same dimensions so the layout doesn't jump after the tap.
  markCompleteBtnDone: {
    backgroundColor: 'rgba(125,184,125,0.85)',
  },
  markCompleteBtnText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  verseNum: {
    fontWeight: '600',
    color: LAV,
  },
  // Mark-as-unread confirmation dialog (app-styled, mirrors StreakScreen's
  // info card: dim scrim + white rounded card + primary/secondary buttons).
  unreadOverlay: {
    flex: 1,
    backgroundColor: 'rgba(30,27,46,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
  },
  unreadCard: {
    width: '100%',
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    paddingHorizontal: 22,
    paddingTop: 22,
    paddingBottom: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.18,
    shadowRadius: 18,
    elevation: 10,
  },
  unreadTitle: {
    fontSize: 19,
    fontWeight: '700',
    color: TXT,
    textAlign: 'center',
    marginBottom: 10,
  },
  unreadBody: {
    fontSize: 14.5,
    lineHeight: 21,
    color: TXTSUB,
    textAlign: 'center',
    marginBottom: 20,
  },
  unreadConfirmBtn: {
    height: 48,
    borderRadius: BTN_RADIUS,
    backgroundColor: ROSE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unreadConfirmText: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },
  unreadCancelBtn: { height: 46, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  unreadCancelText: { color: TXTSUB, fontSize: 15, fontWeight: '600' },
  verseToolbar: {
    position: 'absolute',
    left: 22,
    right: 22,
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    paddingVertical: 16,
    paddingHorizontal: 18,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.12,
    shadowRadius: 12,
    elevation: 8,
    zIndex: 30,
  },
  verseToolbarDark: {
    backgroundColor: '#25202E',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    shadowOpacity: 0.42,
    elevation: 10,
  },
  toolbarColors: {
    flexDirection: 'row',
    marginBottom: 14,
  },
  colorDotSlot: {
    flex: 1,
    alignItems: 'center',
  },
  colorDot: {
    width: 32,
    height: 32,
    borderRadius: 16,
  },
  colorDotSelected: {
    transform: [{ scale: 1.1 }],
    borderWidth: 2.5,
    borderColor: ROSE,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.22,
    shadowRadius: 4,
  },
  toolbarDivider: {
    height: 1,
    backgroundColor: 'rgba(30,27,46,0.06)',
    marginHorizontal: -18,
    marginBottom: 12,
  },
  toolbarActions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  toolbarAction: {
    flex: 1,
    alignItems: 'center',
    gap: 6,
    paddingVertical: 4,
  },
  toolbarActionText: {
    fontSize: 14,
    color: TXT,
    fontWeight: '500',
  },
  explainInline: {
    marginTop: 10,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderLeftWidth: 3,
    borderLeftColor: ROSE,
    backgroundColor: 'rgba(230,63,105,0.06)',
    borderRadius: 10.4,
  },
  explainHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  explainLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: TXTSUB,
    letterSpacing: 1.4,
    textTransform: 'uppercase',
  },
  toast: {
    position: 'absolute',
    alignSelf: 'center',
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 22,
    backgroundColor: 'rgba(0,0,0,0.6)',
    zIndex: 50,
  },
  toastText: { color: '#FFFFFF', fontSize: 15, fontWeight: '600', letterSpacing: 0.3 },
  // "Bible still downloading" heads-up — wider than a normal toast (two lines
  // of copy), pinned above the tab bar, dark translucent pill.
  dlNotice: {
    position: 'absolute',
    alignSelf: 'center',
    left: 24,
    right: 24,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 16,
    backgroundColor: 'rgba(0,0,0,0.78)',
    zIndex: 60,
  },
  dlNoticeText: { flex: 1, color: '#FFFFFF', fontSize: 13.5, lineHeight: 19, fontFamily: FONTS.lato, letterSpacing: 0.4 },
  // Soft white-card toast variant — matches the app's translucent Glass
  // pattern (rgba 0.92 + soft border) for in-context confirmations.
  softToast: {
    position: 'absolute',
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 22,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: 'rgba(30,27,46,0.05)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.10,
    shadowRadius: 12,
    elevation: 5,
    zIndex: 50,
  },
  softToastIcon: {
    width: 22, height: 22, borderRadius: 11,
    backgroundColor: ROSE,
    alignItems: 'center', justifyContent: 'center',
  },
  softToastText: { color: TXT, fontSize: 15, fontWeight: '600', letterSpacing: 0.2 },
  // Bookmark indicator that drops in from above the header on add.
  // Right-aligned under the header bookmark button (P + 8 ≈ same column
  // as `headerBtn`'s glyph centerline). Animated translateY + opacity
  // come from `bookmarkTagStyle`.
  bookmarkTag: {
    position: 'absolute',
    right: P + 8,
    width: 28, height: 36,
    alignItems: 'center', justifyContent: 'center',
    zIndex: 60,
  },
  // Floating page-nav + audio buttons. All three share size (52×52) so the
  // control cluster reads as one family — Prev anchors the bottom-LEFT
  // corner, Next anchors the bottom-RIGHT corner (matches the user's
  // page-turn muscle memory — left thumb back, right thumb forward), and
  // the pink Audio button sits stacked above Next on the right column.
  //
  // Adaptive-safe across device sizes: the bottom-tab navigator already
  // inserts its own bottom inset (TabBar.tsx — paddingBottom: max(insets.bottom, 11)),
  // so `bottom: 24` puts the buttons exactly 24 px above the tab bar on
  // every iPhone from SE (no home indicator) to 14 Pro Max (with home
  // indicator). While the bar is away (immersive reading) it gives up its
  // space too, so the render adds `immersiveLift` (= insets.bottom) inline.
  chapterNavBtn: {
    position: 'absolute',
    bottom: 24,
    width: 52, height: 52, borderRadius: 26,
    backgroundColor: 'rgba(255,255,255,0.95)',
    borderWidth: 1, borderColor: 'rgba(30,27,46,0.12)',
    alignItems: 'center', justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.10,
    shadowRadius: 8,
    elevation: 3,
    zIndex: 40,
  },
  chapterNavBtnDark: {
    borderWidth: 1.25,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.36,
    shadowRadius: 9,
    elevation: 5,
  },
  chapterNavBtnLeft:  { left:  P + 4 },
  chapterNavBtnRight: { right: P + 4 },
  chapterNavBtnDisabled: { opacity: 0.45 },
  audioBtn: {
    position: 'absolute',
    // Stacked above the bottom-right Next button: 24 (Next bottom)
    // + 52 (Next height) + 16 (gap) = 92.
    bottom: 92,
    right: P + 4,
    width: 52, height: 52, borderRadius: 26,
    backgroundColor: ROSE,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 40,
  },
  drawerOverlay: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 120,
  },
  drawer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    backgroundColor: '#FBF7F6',
    borderBottomLeftRadius: 22,
    borderBottomRightRadius: 22,
    paddingHorizontal: P,
    paddingBottom: P,
    maxHeight: '85%',
  },
  drawerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 18,
  },
  drawerTitle: {
    // Mirrors PlanScreen's `heading` (the "My Plans" title) 1:1 per user.
    fontSize: 25.31,
    fontWeight: '600',
    color: TXT,
    fontFamily: FONTS.loraBold,
  },
  pillRow: {
    flexDirection: 'row',
    backgroundColor: 'rgba(255,255,255,0.55)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.90)',
    borderRadius: 23,
    padding: 3,
    marginBottom: 18,
    marginHorizontal: -3,                 // pull strip 3 px outward each side per user — same trick as PlanScreen.tabs
    position: 'relative',
  },
  pillIndicator: {
    position: 'absolute',
    top: 3,
    bottom: 3,
    left: 3,
    borderRadius: 18,
  },
  drawerPill: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  drawerPillText: {
    fontSize: 15,
    fontWeight: '600',
    fontFamily: FONTS.latoBold, letterSpacing: 0.4,           // Lato bold per user
  },
  bookRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  bookCell: {
    width: '31.5%',
    borderRadius: 12,
    paddingVertical: 14,
    paddingHorizontal: 12,
    backgroundColor: 'rgba(255,255,255,0.65)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.92)',
  },
  bookCellActive: {
    // Solid ROSE fill + white text per user — no more translucent wash with
    // outline + accent underline. Drops bookAccent from JSX too.
    backgroundColor: ROSE,
    borderColor: ROSE,
  },
  bookCellExpanded: {
    borderColor: ROSE,
    borderWidth: 2,
  },
  bookNum: {
    fontSize: 13,
    color: TXTSUB,
    marginBottom: 3,
    fontWeight: '600',
    fontFamily: FONTS.latoBold, letterSpacing: 0.4,           // bold per user — matches bookName's Lato bold treatment
  },
  bookName: {
    fontSize: 15,
    fontWeight: '600',                    // 500 → 600 per user
    color: TXT,
    lineHeight: 19,
    fontFamily: FONTS.latoBold, letterSpacing: 0.4,           // Lato bold per user
  },
  chapterStrip: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,                                // 10 → 8 (-2 px per user — cells closer together)
    paddingVertical: 12,
    paddingHorizontal: 10,                 // 4 → 7 → 10 (+3 px more per user — 1 and 6 sit even further from the pink frame)
    marginBottom: 10,
    backgroundColor: 'rgba(230,63,105,0.06)',
    borderRadius: 12,
  },
  // width / height supplied inline by BookDrawer (responsive 6-per-row grid).
  chapterCell: {
    borderRadius: 12,
    backgroundColor: '#FFFFFF',                  // solid white per user (no transparency)
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.92)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  chapterCellActive: {
    backgroundColor: ROSE,
    borderColor: ROSE,
  },
  chapterNum: {
    fontSize: 14.88,                     // 16 → 14.88 (-7 % per user)
    fontWeight: '600',
    color: TXT,
  },
  searchOverlay: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 130,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    paddingHorizontal: P,
    paddingBottom: 14,
  },
  searchInputWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.82)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.92)',
    borderRadius: 11,
    paddingLeft: 15,
  },
  searchIcon: { marginRight: 4 },
  searchInput: {
    flex: 1,
    paddingVertical: 13,
    paddingHorizontal: 9,
    fontSize: 17,                     // +15% from 15
    color: TXT,
    fontFamily: FONTS.lato, letterSpacing: 0.4,           // Lato per user
  },
  cancelText: { fontSize: 17, fontWeight: '600', paddingHorizontal: 4, fontFamily: FONTS.latoBold, letterSpacing: 0.4 },   // Lato bold per user
  searchScroll: {
    flex: 1,
    paddingHorizontal: P,
  },
  recentHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginVertical: 12,
    marginBottom: 9,
  },
  recentLabel: {
    fontSize: 14,                     // +15% from 12
    fontWeight: '600',                // Lora bold + 600 (project rule — 700 + loraBold → Android system sans)
    color: TXTSUB,
    letterSpacing: 1.4,
    fontFamily: FONTS.loraBold,       // Lora bold per user
  },
  recentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
    paddingVertical: 14,
    paddingHorizontal: 4,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(30,27,46,0.06)',
  },
  recentTerm: { flex: 1, fontSize: 17, color: TXT, fontFamily: FONTS.lato, letterSpacing: 0.4 },     // Lato per user
  resultsLabel: {
    fontSize: 14,                                                          // +15% from 12
    fontWeight: '700',
    color: TXTSUB,
    letterSpacing: 1.4,
    textTransform: 'uppercase',
    marginVertical: 12,
    marginBottom: 9,
  },
  noResults: { fontSize: 16, color: TXTSUB, padding: 32, textAlign: 'center' },   // +15% from 14
  progressLine: { fontSize: 14, color: TXTSUB, paddingHorizontal: 4, paddingBottom: 8 },
  resultRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
    paddingVertical: 14,
    paddingHorizontal: 4,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(30,27,46,0.06)',
  },
  resultBook: { flex: 1, fontSize: 17, color: TXT, fontWeight: '500' },   // +15%
  verseHitRow: {
    paddingVertical: 12,
    paddingHorizontal: 4,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(30,27,46,0.06)',
  },
  verseHitRef: {
    fontSize: 13,
    fontWeight: '700',
    color: ROSE,
    letterSpacing: 0.6,
    marginBottom: 4,
  },
  verseHitText: {
    fontSize: 16,
    lineHeight: 23,
    color: TXT,
  },
  readerOverlay: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 120,
    justifyContent: 'flex-end',
  },
  readerSheet: {
    backgroundColor: '#FBF7F6',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingHorizontal: P + 4,
    paddingTop: 12,
    paddingBottom: 36,
    maxHeight: '90%',
  },
  sheetHandle: {
    width: 53,                                                                  // 43 → 53 (+10 px per user)
    height: 4.5,                                                                // 5 → 4.5 (-10 % per user)
    borderRadius: 4,
    backgroundColor: 'rgba(30,27,46,0.18)',
    alignSelf: 'center',
    marginTop: -7,                                                              // -7 px from sheet top per user
    marginBottom: 18,
  },
  readerHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 18,
  },
  readerTitle: {
    fontSize: 24,
    fontWeight: '700',
    color: TXT,
  },
  readerSection: {
    marginBottom: 18,
  },
  readerSectionLabel: {
    fontSize: 16,
    fontWeight: '700',
    color: TXT,
    marginBottom: 12,
    marginTop: 4,
  },
  sliderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    marginBottom: 4,
  },
  sliderLabel: { fontSize: 16, fontWeight: '700', color: TXT },
  sliderValue: { fontSize: 14, color: TXTSUB },
  // Custom slider container. Height covers the thumb (22 px) + a few px
  // of breathing room for the tap target. Track + fill + thumb sit on top
  // of each other via position: absolute inside this relative wrapper.
  slider: {
    width: '100%',
    height: 32,
    justifyContent: 'center',
    position: 'relative',
  },
  sliderTrack: {
    position: 'absolute',
    left: 0, right: 0,
    height: SLIDER_TRACK_H,
    borderRadius: SLIDER_TRACK_H / 2,
    backgroundColor: `${ROSE}1F`,
  },
  sliderFill: {
    position: 'absolute',
    left: 0,
    height: SLIDER_TRACK_H,
    borderRadius: SLIDER_TRACK_H / 2,
    backgroundColor: ROSE,
  },
  sliderThumb: {
    position: 'absolute',
    width: SLIDER_THUMB_D,
    height: SLIDER_THUMB_D,
    borderRadius: SLIDER_THUMB_R,
    backgroundColor: '#fff',
    borderWidth: 2,
    borderColor: ROSE,
    // Subtle elevation/shadow so the thumb lifts off the track — identical
    // across all three sliders since they all use this style object.
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.12,
    shadowRadius: 3,
    elevation: 2,
  },
  fontPills: {
    marginBottom: 22,
  },
  fontPillsContent: {
    gap: 10,
    paddingRight: 4,                                                            // breathing room at the scroll end
  },
  // Content-width chips (no flex). Height 36 (+20 % per user); text centers
  // via align/justify. radius ≥ height/2 keeps it a full pill.
  fontPill: {
    paddingHorizontal: 20,
    height: 36,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fontPillActive: {
    backgroundColor: ROSE,
  },
  fontPillInactive: {
    backgroundColor: `${ROSE}14`,
  },
  fontPillText: {
    fontSize: 14.9,                        // −7 % per user (was 16)
    // 400 to match the per-font *_400Regular files (FONT_FAMILY). Forcing 700
    // here would make Android fail to find a bold variant and fall back to
    // system sans — breaking the in-its-own-typeface preview (the Lora trap).
    fontWeight: '400',
    // Sans (system font) carries extra intrinsic top padding on Android, so it
    // rendered low/clipped vs the bundled serif fonts. Killing includeFontPadding
    // + centering vertically lines every font up the same way inside the pill.
    includeFontPadding: false,
    textAlignVertical: 'center',
  },
  // Single row of 6 swatches (was 6 with flexWrap → dark sat alone on a
  // second line). Circle size reduced 52 → 44 + smaller gap so the full
  // row clears 360 px screens without wrapping.
  themeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  themeCircle: {
    // Size applied inline (adaptive — see ReaderSheet `themeDot`) so all 6
    // swatches always sit on one row; capped at 36 (−10 % from 40) per user.
    alignItems: 'center',
    justifyContent: 'center',
  },
  // ── Reading Map banner in BookDrawer (v1.8.0 A1.3) ──
  readingMapBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    marginBottom: 14,
    borderRadius: CARD_RADIUS,
    backgroundColor: ROSE_WASH,
    borderWidth: 1,
    borderColor: `${ROSE}22`,
  },
  readingMapBannerIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  readingMapBannerTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 5,
  },
  readingMapBannerTitle: { fontSize: 14, fontFamily: FONTS.latoBold, fontWeight: '700', color: TXT },
  readingMapBannerPct: { fontSize: 13, fontFamily: FONTS.latoBold, fontWeight: '700', color: ROSE },
  readingMapBannerTrack: {
    height: 5,
    borderRadius: 3,
    backgroundColor: INK_10,
    overflow: 'hidden',
    marginBottom: 4,
  },
  readingMapBannerFill: { height: '100%', borderRadius: 3, backgroundColor: ROSE },
  readingMapBannerSub: { fontSize: 12, fontFamily: FONTS.lato, color: TXTSUB },

  // ── Words of Jesus in Red row in ReaderSheet (v1.8.0 A1.2) ──
  redLetterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 20,
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: INK_06,
  },
  redLetterBadge: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: ROSE_WASH,
    alignItems: 'center',
    justifyContent: 'center',
  },
  redLetterGlyph: { fontSize: 18, fontFamily: FONTS.loraBold, fontWeight: '600' },
  redLetterTitle: { fontSize: 14.5, fontFamily: FONTS.latoBold, fontWeight: '700', color: TXT },
  redLetterSub: { fontSize: 12, fontFamily: FONTS.lato, color: TXTSUB, marginTop: 2 },

  // ── Parallel / Compare Versions UI (v1.8.0 A1.1) ──
  parallelActiveBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: BTN_RADIUS,
    borderWidth: 1,
    marginBottom: 18,
    gap: 10,
  },
  parallelActiveLeft: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 },
  parallelActiveText: { fontSize: 13.5, fontFamily: FONTS.latoBold, fontWeight: '700' },
  parallelPreviewTag: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 10,
    backgroundColor: ROSE_WASH,
  },
  parallelPreviewTagText: { fontSize: 12, fontFamily: FONTS.latoBold, fontWeight: '700', color: ROSE },
  parallelErrText: { fontSize: 13, fontFamily: FONTS.lato, textAlign: 'center', marginBottom: 14 },
  parallelInlineBadge: { fontSize: 12, fontFamily: FONTS.latoBold, fontWeight: '700' },
  parallelSecondBox: {
    marginTop: 8,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderLeftWidth: 2.5,
    borderRadius: 8,
  },
  parallelSecondTag: { fontSize: 12, fontFamily: FONTS.latoBold, fontWeight: '700' },
  parallelGateCard: {
    borderRadius: CARD_RADIUS,
    borderWidth: 1,
    padding: 16,
    marginBottom: 20,
  },
  parallelGateHead: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 },
  parallelGateTitle: { fontSize: 16, fontFamily: FONTS.loraBold, fontWeight: '600' },
  parallelGateBody: { fontSize: 13.5, fontFamily: FONTS.lato, lineHeight: 20, marginBottom: 14 },
  parallelGateActions: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  parallelGateCta: {
    flex: 1,
    height: 42,
    borderRadius: BTN_RADIUS,
    backgroundColor: ROSE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  parallelGateCtaText: { color: '#FFFFFF', fontSize: 14, fontFamily: FONTS.latoBold, fontWeight: '700' },
  parallelGateDismiss: { paddingHorizontal: 12, paddingVertical: 10 },
  parallelGateDismissText: { fontSize: 13.5, fontFamily: FONTS.latoBold, fontWeight: '700' },

  parallelSheet: { maxHeight: '82%' },
  parallelSheetSub: { fontSize: 12.5, fontFamily: FONTS.lato, color: TXTSUB, marginTop: 2 },
  parallelToggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: BTN_RADIUS,
    backgroundColor: SCREEN_BG,
    marginBottom: 16,
  },
  parallelToggleLabel: { fontSize: 15, fontFamily: FONTS.latoBold, fontWeight: '700', color: TXT },
  parallelList: { flexShrink: 1, maxHeight: 300, marginBottom: 14 },
  parallelEdRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 11,
    paddingHorizontal: 12,
    borderRadius: BTN_RADIUS,
    marginBottom: 6,
    backgroundColor: SCREEN_BG,
  },
  parallelEdRowActive: {
    backgroundColor: ROSE_WASH,
    borderWidth: 1,
    borderColor: `${ROSE}40`,
  },
  parallelEdBadge: {
    minWidth: 58,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: INK_06,
  },
  parallelEdBadgeText: { fontSize: 12, fontFamily: FONTS.latoBold, fontWeight: '700', color: TXT },
  parallelEdName: { fontSize: 14, fontFamily: FONTS.latoBold, fontWeight: '700', color: TXT },
  parallelEdLang: { fontSize: 12, fontFamily: FONTS.lato, color: TXTSUB, marginTop: 1 },
  parallelUpgradeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 46,
    borderRadius: BTN_RADIUS,
    backgroundColor: ROSE,
  },
  parallelUpgradeBtnText: { color: '#FFFFFF', fontSize: 14.5, fontFamily: FONTS.latoBold, fontWeight: '700' },
});
