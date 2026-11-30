import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ScrollView, ActivityIndicator } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useIsFocused } from '@react-navigation/native';
import Feather from '@expo/vector-icons/Feather';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ROSE, INK_06, TXT, TXTSUB, BG, P, CARD_RADIUS, BTN_RADIUS, FONTS, GREEN_DONE } from '../constants/theme';
import { formatRef } from '../constants/topics';
import { adjustFocus } from '../constants/versification';
import { storyText, type StoryArticle } from '../constants/stories';
import { loadStoryArticle } from '../services/storiesService';
import { useStories } from '../state/StoriesContext';
import { usePlanCompletion } from '../state/PlanCompletionContext';
import { useUILanguage } from '../state/UILanguageContext';
import { useReaderTheme } from '../state/ReaderThemeContext';
import { useT } from '../i18n/useT';
import { logEvent } from '../services/firebase';
import { showInterstitialAfterNavigation } from '../services/ads';
import type { RootStackScreenProps } from '../navigation/types';
import ContentFadeIn from '../components/shared/ContentFadeIn';
import StoryDoneSheet from '../components/story/StoryDoneSheet';
import { parseMarkdownLite } from '../services/falseFriends';

// The story reader (dev-guide §11d): title, "Story n · m min read", the
// paragraphs, the scripture block at the turn (after `verseAfter`, reference
// tappable into the Bible), and Complete at the end — one PlanCompletion
// record, the done sheet, then the plan_end interstitial on the way out.
// Reached from the home card and the archive.
export default function StoryScreen({ navigation, route }: RootStackScreenProps<'Story'>) {
  const { id, src } = route.params;
  const insets = useSafeAreaInsets();
  const isFocused = useIsFocused();
  const t = useT();
  const { lang } = useUILanguage();
  const { palette: readerTheme } = useReaderTheme();
  const stories = useStories();
  const { hydrated } = usePlanCompletion();
  const piece = stories.pieceById(id);
  const [article, setArticle] = useState<StoryArticle | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [attempt, setAttempt] = useState(0);
  const [done, setDone] = useState(false);

  useEffect(() => {
    let alive = true;
    setState('loading');
    loadStoryArticle(lang, id)
      .then(a => { if (!alive) return; setArticle(a); setState('ready'); })
      .catch(() => { if (alive) setState('failed'); });
    return () => { alive = false; };
  }, [lang, id, attempt]);

  useEffect(() => {
    try { logEvent('story_open', { id, n: piece?.n ?? 0, src: src ?? 'other' }); } catch {}
    // once per mount; the piece's n is context for the event only
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const read = hydrated && stories.isRead(id);
  const complete = stories.complete;
  const onComplete = useCallback(() => {
    if (!hydrated || read) return;
    complete(id);
    setDone(true);
  }, [hydrated, read, complete, id]);

  // The sheet closing ends the visit: home, then the ad (a story is a plan
  // day) — navigation first, so an iOS presentation never rides a screen that
  // is on its way out (services/ads.ts, the presented-controller rule).
  const onDoneClose = useCallback(() => {
    setDone(false);
    if (navigation.canGoBack()) navigation.goBack();
    showInterstitialAfterNavigation('plan_end');
  }, [navigation]);

  const openVerse = useCallback(() => {
    if (!article) return;
    const { book, chapter, verse } = article.ref;
    try { logEvent('story_verse_open', { id }); } catch {}
    navigation.navigate('Tabs', { screen: 'bible', params: { focus: { bookSlug: book, chapter, verseStart: verse, verseEnd: verse } } });
  }, [article, navigation, id]);

  const refLabel = useMemo(() => {
    if (!article) return '';
    const adj = adjustFocus(lang, {
      bookSlug: article.ref.book,
      chapter: article.ref.chapter,
      verseStart: article.ref.verse,
      verseEnd: article.ref.verse,
    });
    return formatRef(lang, { book: adj.bookSlug, chapter: adj.chapter, from: adj.verseStart, to: adj.verseEnd });
  }, [article, lang]);
  const title = article?.title ?? (piece ? storyText(piece.title, lang) : '');

  return (
    <View style={[styles.root, { backgroundColor: readerTheme.bg }]}>
      {isFocused && <StatusBar style={readerTheme.isDark ? 'light' : 'dark'} />}
      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.headerBtn} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('common.back')}>
          <Feather name="chevron-left" size={26} color={readerTheme.txt} />
        </TouchableOpacity>
        <Text style={styles.eyebrow} maxFontSizeMultiplier={1.3}>{t('story.eyebrow').toUpperCase()}</Text>
        <TouchableOpacity onPress={() => navigation.navigate('StoryArchive')} style={styles.headerBtn} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('story.archive.title')}>
          <Feather name="list" size={22} color={readerTheme.txt} />
        </TouchableOpacity>
      </View>

      {state === 'loading' && <ActivityIndicator size="large" color={ROSE} style={{ marginTop: 60 }} />}
      {state === 'failed' && (
        <View style={styles.failed}>
          <Text style={[styles.failedText, { color: readerTheme.sub }]} maxFontSizeMultiplier={1.3}>{t('story.error')}</Text>
          <TouchableOpacity onPress={() => setAttempt(n => n + 1)} style={styles.retry} activeOpacity={0.85} accessibilityRole="button">
            <Text style={styles.retryText}>{t('story.retry')}</Text>
          </TouchableOpacity>
        </View>
      )}
      {state === 'ready' && article && (
        <ContentFadeIn style={styles.body} key={`${lang}:${id}`}>
          <ScrollView contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 24 }]} showsVerticalScrollIndicator={false}>
            <Text style={[styles.title, { color: readerTheme.txt }]} maxFontSizeMultiplier={1.3}>{title}</Text>
            <Text style={[styles.meta, { color: readerTheme.sub }]} maxFontSizeMultiplier={1.3}>
              {t('story.n', { n: article.n })} · {t('story.minRead', { n: article.minutes })}
            </Text>
            {article.paragraphs.map(p => (
              <React.Fragment key={p.id}>
                {/* Writers mark the insight with **bold** (2-3 per piece, never
                    on the story itself — schema devotional-weekly-v2-bold);
                    the same lite parser the False Friends cards use. */}
                <Text style={[styles.para, { color: readerTheme.txt }]} maxFontSizeMultiplier={1.3}>
                  {parseMarkdownLite(p.text).map((r, k) => (
                    <Text key={k} style={[r.b && styles.paraBold, r.i && styles.paraItalic]}>{r.text}</Text>
                  ))}
                </Text>
                {p.id === article.verseAfter && (
                  <View style={[styles.verseBlock, { backgroundColor: readerTheme.surface, borderWidth: 1, borderColor: readerTheme.border }]}>
                    <TouchableOpacity onPress={openVerse} hitSlop={6} accessibilityRole="button" style={styles.refRow}>
                      <Text style={styles.ref} maxFontSizeMultiplier={1.3}>{refLabel.toUpperCase()}</Text>
                      <Feather name="chevron-right" size={16} color={ROSE} />
                    </TouchableOpacity>
                    <Text style={[styles.verse, { color: readerTheme.txt }]} maxFontSizeMultiplier={1.3}>{article.verse}</Text>
                    <Text style={[styles.source, { color: readerTheme.sub }]} maxFontSizeMultiplier={1.3}>{article.verseSource}</Text>
                  </View>
                )}
              </React.Fragment>
            ))}
            {read ? (
              <View style={[styles.cta, styles.ctaDone]}>
                <Feather name="check" size={18} color="#FFFFFF" />
                <Text style={styles.ctaText} maxFontSizeMultiplier={1.2}>{t('story.completed')}</Text>
              </View>
            ) : (
              <TouchableOpacity onPress={onComplete} disabled={!hydrated} style={[styles.cta, !hydrated && styles.ctaWaiting]} activeOpacity={0.85} accessibilityRole="button">
                <Text style={styles.ctaText} maxFontSizeMultiplier={1.2}>{t('story.complete')}</Text>
              </TouchableOpacity>
            )}
          </ScrollView>
        </ContentFadeIn>
      )}
      {done && <StoryDoneSheet onClose={onDoneClose} />}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: BG },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: P - 6, paddingBottom: 6 },
  headerBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  eyebrow: { flex: 1, textAlign: 'center', fontSize: 12.5, fontFamily: FONTS.latoBold, fontWeight: '700', letterSpacing: 0.8, color: ROSE },
  body: { flex: 1 },
  // Owner 2026-09-23: +5 pt each side over the screen gutter.
  scroll: { paddingHorizontal: P + 5, paddingTop: 10 },
  title: { fontSize: 28, lineHeight: 36, fontFamily: FONTS.loraBold, fontWeight: '600', color: TXT },
  meta: { fontSize: 15, fontFamily: FONTS.lato, color: TXTSUB, letterSpacing: 0.2, marginTop: 8, marginBottom: 22 },
  para: { fontSize: 18.5, lineHeight: 30, fontFamily: FONTS.lato, color: TXT, marginBottom: 18 },
  paraBold: { fontFamily: FONTS.latoBold, fontWeight: '700' },
  paraItalic: { fontStyle: 'italic' },
  verseBlock: { backgroundColor: INK_06, borderRadius: CARD_RADIUS, padding: 18, marginBottom: 22, marginTop: 4 },
  refRow: { flexDirection: 'row', alignItems: 'center', gap: 2, alignSelf: 'flex-start', marginBottom: 8 },
  ref: { fontSize: 14, fontFamily: FONTS.latoBold, fontWeight: '700', letterSpacing: 0.8, color: ROSE },
  // Merriweather is for scripture only (dev-guide §1).
  verse: { fontSize: 19.5, lineHeight: 31, fontFamily: FONTS.merriweather, color: TXT },
  source: { fontSize: 13.5, fontFamily: FONTS.lato, color: TXTSUB, letterSpacing: 0.3, marginTop: 10 },
  cta: { height: 52, borderRadius: BTN_RADIUS, backgroundColor: ROSE, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 10 },
  ctaDone: { backgroundColor: GREEN_DONE },
  ctaWaiting: { opacity: 0.5 },
  ctaText: { color: '#FFFFFF', fontSize: 17.5, fontFamily: FONTS.latoBold, fontWeight: '700', letterSpacing: 0.2 },
  failed: { alignItems: 'center', paddingVertical: 40, gap: 12, paddingHorizontal: P },
  failedText: { fontSize: 15, color: TXTSUB, fontFamily: FONTS.lato, textAlign: 'center', lineHeight: 22 },
  retry: { backgroundColor: ROSE, borderRadius: 999, paddingHorizontal: 20, paddingVertical: 9 },
  retryText: { color: '#FFFFFF', fontSize: 14.5, fontFamily: FONTS.latoBold, fontWeight: '700', letterSpacing: 0.3 },
});
