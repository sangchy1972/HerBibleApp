import React, { useEffect, useRef, useState } from 'react';
import {
  View, Text, ScrollView, TouchableOpacity, StyleSheet, ActivityIndicator, useWindowDimensions, BackHandler, type LayoutChangeEvent,
} from 'react-native';
import Feather from '@expo/vector-icons/Feather';
import { GestureDetector } from 'react-native-gesture-handler';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSheetPan, SheetBackdrop } from '../shared/sheetPan';
import { useSheetSurface } from '../../state/promptSurface';
import { useTranslation } from '../../state/TranslationsContext';
import { fetchChapter, type Chapter } from '../../services/bibleService';
import { adjustFocus } from '../../constants/versification';
import { editionLang } from '../../constants/editions';
import { englishBookName, localizeBookName } from '../../constants/bibleBookNames';
import { useT } from '../../i18n/useT';
import { ROSE, ROSE_WASH, LAV, TXT, TXTSUB, P, BTN_RADIUS, FONTS } from '../../constants/theme';
import type { BibleFocus } from '../../navigation/types';

// Topics → verse tap: the WHOLE chapter in a sheet first — the passage marked
// and scrolled into view, in the edition she reads — and the reader only on
// her say-so ("Enter Bible"). Landing straight in the Bible tab left no way
// back to the topic but the home tab (owner 2026-09-24). Mounted inline by a
// root-stack screen, so it pads the bottom inset itself (dev-guide §1).

interface Props {
  /** Canonical (KJV) numbering; converted to the edition's own here. */
  focus: BibleFocus;
  onClose: () => void;
  onEnterBible: () => void;
}

export default function ChapterPreviewSheet({ focus, onClose, onEnterBible }: Props) {
  // Android hardware BACK closes the sheet instead of popping the screen under
  // it (which left the sheet mounted, holding the prompt surface). Ref-held so
  // a parent's inline `onClose` never re-subscribes per render.
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { onCloseRef.current(); return true; });
    return () => sub.remove();
  }, []);
  useSheetSurface(true);
  const t = useT();
  const insets = useSafeAreaInsets();
  const { height: winH } = useWindowDimensions();
  const pan = useSheetPan(onClose, true);
  const { current: edition } = useTranslation();
  const local = adjustFocus(edition.code, focus);   // keyed by language, like the reader (BibleScreen)

  const [chapter, setChapter] = useState<Chapter | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let alive = true;
    setFailed(false);
    fetchChapter(edition.id, edition.source, local.bookSlug, local.chapter)
      .then(c => { if (!alive) return; if (Array.isArray(c?.verses)) setChapter(c); else setFailed(true); })
      .catch(() => { if (alive) setFailed(true); });
    return () => { alive = false; };
  }, [edition.id, edition.source, local.bookSlug, local.chapter, attempt]);

  // The marked passage scrolls into view once its row is laid out (one frame
  // later, so the scroll view itself has its size).
  const scrollRef = useRef<ScrollView>(null);
  const onFocusLayout = (e: LayoutChangeEvent) => {
    const y = Math.max(0, e.nativeEvent.layout.y - 24);
    requestAnimationFrame(() => scrollRef.current?.scrollTo({ y, animated: false }));
  };
  const bookName = localizeBookName(editionLang(edition.id), local.bookSlug, englishBookName(local.bookSlug));
  const inFocus = (n: number) => n >= local.verseStart && n <= local.verseEnd;

  return (
    <View style={styles.overlay} pointerEvents="box-none">
      <SheetBackdrop onClose={onClose} />
      <GestureDetector gesture={pan.gesture}>
        <Animated.View style={[styles.sheet, { height: Math.round(winH * 0.88), paddingBottom: insets.bottom + 16 }, pan.sheetStyle]}>
          <View style={styles.handle} />
          <View style={styles.header}>
            <View style={styles.headerText}>
              <Text style={styles.title} numberOfLines={1} maxFontSizeMultiplier={1.3}>{bookName} {local.chapter}</Text>
              <Text style={styles.edition} numberOfLines={1} maxFontSizeMultiplier={1.3}>{edition.edition}</Text>
            </View>
            <TouchableOpacity onPress={onClose} hitSlop={10} style={styles.closeBtn} accessibilityRole="button" accessibilityLabel={t('common.close')}>
              <Feather name="x" size={22} color={TXT} />
            </TouchableOpacity>
          </View>

          {chapter ? (
            <ScrollView ref={scrollRef} style={styles.scrollView} showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll} bounces={false}>
              {chapter.verses.map(v => (
                <View
                  key={v.verse}
                  style={[styles.verseRow, inFocus(v.verse) && styles.verseFocus]}
                  onLayout={v.verse === local.verseStart ? onFocusLayout : undefined}
                >
                  <Text style={styles.verseText} maxFontSizeMultiplier={1.5}>
                    <Text style={styles.verseNum}>{v.verse}  </Text>{v.text}
                  </Text>
                </View>
              ))}
            </ScrollView>
          ) : failed ? (
            <View style={styles.center}>
              <Feather name="wifi-off" size={28} color={TXTSUB} style={{ marginBottom: 12 }} />
              <Text style={styles.errorText} maxFontSizeMultiplier={1.3}>{t('chapterPreview.error')}</Text>
              <TouchableOpacity onPress={() => setAttempt(a => a + 1)} style={styles.retry} activeOpacity={0.9} accessibilityRole="button">
                <Text style={styles.retryText} maxFontSizeMultiplier={1.2}>{t('common.retry')}</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <View style={styles.center}><ActivityIndicator color={ROSE} /></View>
          )}

          <TouchableOpacity onPress={onEnterBible} style={styles.cta} activeOpacity={0.85} accessibilityRole="button">
            <Feather name="book-open" size={18} color="#FFFFFF" />
            <Text style={styles.ctaText} maxFontSizeMultiplier={1.2}>{t('chapterPreview.enterBible')}</Text>
          </TouchableOpacity>
        </Animated.View>
      </GestureDetector>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: { ...StyleSheet.absoluteFillObject, justifyContent: 'flex-end', zIndex: 120 },
  sheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingHorizontal: P,
    paddingTop: 14,
  },
  handle: {
    width: 50, height: 4.5, borderRadius: 3,
    backgroundColor: 'rgba(30,27,46,0.16)',
    alignSelf: 'center', marginTop: -7, marginBottom: 12,
  },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 8 },
  headerText: { flex: 1 },
  title: { fontFamily: FONTS.loraBold, fontWeight: '600', fontSize: 20, color: TXT },
  edition: { fontFamily: FONTS.latoBold, fontWeight: '700', fontSize: 12.5, letterSpacing: 0.6, color: TXTSUB, marginTop: 2 },
  closeBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', marginRight: -8 },
  scrollView: { flex: 1 },
  scroll: { paddingTop: 4, paddingBottom: 16 },
  verseRow: { paddingVertical: 5, paddingHorizontal: 8, borderRadius: 8 },
  verseFocus: { backgroundColor: ROSE_WASH },
  // Merriweather is for scripture only (dev-guide §1).
  verseText: { fontFamily: FONTS.merriweather, fontSize: 17, lineHeight: 28, color: TXT },
  verseNum: { fontFamily: FONTS.latoBold, fontWeight: '700', fontSize: 12, color: LAV },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  errorText: { fontFamily: FONTS.lato, fontSize: 15, lineHeight: 22, color: TXTSUB, textAlign: 'center' },
  retry: { marginTop: 16, backgroundColor: ROSE, borderRadius: BTN_RADIUS, paddingHorizontal: 22, height: 44, justifyContent: 'center' },
  retryText: { color: '#FFFFFF', fontFamily: FONTS.latoBold, fontWeight: '700', fontSize: 15 },
  cta: {
    marginTop: 12, height: 52, borderRadius: BTN_RADIUS, backgroundColor: ROSE,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
  },
  ctaText: { color: '#FFFFFF', fontFamily: FONTS.latoBold, fontWeight: '700', fontSize: 17.5, letterSpacing: 0.2 },
});
