import React, { useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ScrollView, ActivityIndicator } from 'react-native';
import Feather from '@expo/vector-icons/Feather';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ROSE, ROSE_WASH, INK_28, TXT, TXTSUB, BG, P, CARD_RADIUS, BTN_RADIUS, FONTS } from '../constants/theme';
import { bibleFocusFor, formatRef, topicName, type TopicPage, type TopicScripture } from '../constants/topics';
import { loadTopicPage } from '../services/topicsService';
import { useUILanguage } from '../state/UILanguageContext';
import { useT } from '../i18n/useT';
import { logEvent } from '../services/firebase';
import type { RootStackScreenProps } from '../navigation/types';
import ContentFadeIn from '../components/shared/ContentFadeIn';
import ChapterPreviewSheet from '../components/bible/ChapterPreviewSheet';
import type { BibleFocus } from '../navigation/types';

// One question: the passages first (the text itself, with the translator's
// note when the edition has an old or false-friend word), then the answer,
// then the one line to carry away. Reads from the same cached topic page as
// the guide, so it opens instantly.
export default function TopicQuestionScreen({ navigation, route }: RootStackScreenProps<'TopicQuestion'>) {
  const { id, qid } = route.params;
  const insets = useSafeAreaInsets();
  const t = useT();
  const { lang } = useUILanguage();
  const [page, setPage] = useState<TopicPage | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    setFailed(false);
    setPage(null);
    loadTopicPage(lang, id)
      .then(p => { if (alive) setPage(p); })
      .catch(() => { if (alive) setFailed(true); });
    return () => { alive = false; };
  }, [lang, id, attempt]);

  const question = page?.questions.find(q => q.id === qid) ?? null;

  // The chapter in a sheet first; the reader only on "Enter Bible" (see TopicGuideScreen).
  const [preview, setPreview] = useState<BibleFocus | null>(null);
  const openInBible = (s: TopicScripture) => {
    try { logEvent('topic_verse_open', { topic: id, ref: `${s.book} ${s.chapter}:${s.from}`, qid }); } catch {}
    setPreview(bibleFocusFor(s));
  };
  const enterBible = () => {
    if (!preview) return;
    try { logEvent('topic_verse_enter', { topic: id, ref: `${preview.bookSlug} ${preview.chapter}:${preview.verseStart}`, qid }); } catch {}
    setPreview(null);
    navigation.navigate('Tabs', { screen: 'bible', params: { focus: preview } });
  };

  return (
    <View style={[styles.root, { paddingTop: insets.top + 8 }]}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('common.back')}>
          <Feather name="chevron-left" size={26} color={TXT} />
        </TouchableOpacity>
        <Text style={styles.headerTitle} numberOfLines={1}>{page?.title ?? topicName(id, lang)}</Text>
        <View style={styles.backBtn} />
      </View>

      {!page && !failed && <View style={styles.center}><ActivityIndicator color={ROSE} /></View>}
      {!page && failed && (
        <View style={styles.center}>
          <Feather name="wifi-off" size={28} color={TXTSUB} style={{ marginBottom: 12 }} />
          <Text style={styles.errorText}>{t('topic.error')}</Text>
          <TouchableOpacity onPress={() => setAttempt(a => a + 1)} style={styles.retry} activeOpacity={0.9}>
            <Text style={styles.retryText} numberOfLines={1} maxFontSizeMultiplier={1.3}>{t('topic.retry')}</Text>
          </TouchableOpacity>
        </View>
      )}
      {page && question && (
        <ContentFadeIn key={`${lang}:${id}:${qid}:${attempt}`} style={styles.body}>
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 32 }]}>
          <Text style={styles.question}>{question.q}</Text>

          {(question.scriptures ?? []).map((s, i) => (
            <View key={`${s.book}-${s.chapter}-${s.from}-${i}`} style={styles.scripture}>
              <TouchableOpacity onPress={() => openInBible(s)} activeOpacity={0.8} style={styles.refRow} accessibilityRole="button">
                <Text style={styles.ref}>{formatRef(lang, s)}</Text>
                <Feather name="book-open" size={14} color={ROSE} />
              </TouchableOpacity>
              <Text style={styles.verse}>{s.text}</Text>
              {s.note ? (
                <View style={styles.noteRow}>
                  <View style={styles.noteBar} />
                  <Text style={styles.note}>{s.note}</Text>
                </View>
              ) : null}
            </View>
          ))}

          <Text style={styles.answer}>{question.answer}</Text>

          {question.takeaway ? (
            <View style={styles.takeaway}>
              <Text style={styles.takeawayLabel}>{t('topic.takeaway')}</Text>
              <Text style={styles.takeawayText}>{question.takeaway}</Text>
            </View>
          ) : null}
        </ScrollView>
        </ContentFadeIn>
      )}
      {page && !question && (
        <View style={styles.center}><Text style={styles.errorText}>{t('topic.error')}</Text></View>
      )}
      {preview && <ChapterPreviewSheet focus={preview} onClose={() => setPreview(null)} onEnterBible={enterBible} />}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: BG },
  body: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: P - 6, marginBottom: 4 },
  backBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { flex: 1, textAlign: 'center', fontSize: 17, fontFamily: FONTS.latoBold, fontWeight: '700', color: TXT },
  scroll: { paddingHorizontal: P, paddingTop: 10 },
  question: { fontSize: 24, lineHeight: 32, fontWeight: '600', fontFamily: FONTS.loraBold, color: TXT, textAlign: 'center', marginBottom: 22, paddingHorizontal: 6 },
  scripture: { backgroundColor: '#FFFFFF', borderRadius: CARD_RADIUS, paddingHorizontal: 16, paddingVertical: 14, marginBottom: 12 },
  refRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8 },
  ref: { fontSize: 13, fontFamily: FONTS.latoBold, fontWeight: '700', color: ROSE, letterSpacing: 0.4 },
  verse: { fontSize: 16.5, lineHeight: 27, fontFamily: FONTS.merriweather, color: TXT },
  noteRow: { flexDirection: 'row', gap: 10, marginTop: 10 },
  noteBar: { width: 3, borderRadius: 2, backgroundColor: INK_28 },
  note: { flex: 1, fontSize: 13.5, lineHeight: 19, fontFamily: FONTS.lato, color: TXTSUB },
  answer: { fontSize: 16, lineHeight: 25.5, fontFamily: FONTS.lato, color: TXT, opacity: 0.9, marginTop: 8, marginBottom: 20 },
  takeaway: { backgroundColor: ROSE_WASH, borderRadius: CARD_RADIUS, paddingHorizontal: 16, paddingVertical: 14 },
  takeawayLabel: { fontSize: 12.5, fontFamily: FONTS.latoBold, fontWeight: '700', letterSpacing: 0.8, textTransform: 'uppercase', color: ROSE, marginBottom: 6 },
  takeawayText: { fontSize: 17, lineHeight: 25, fontWeight: '600', fontFamily: FONTS.loraBold, color: TXT },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32, paddingBottom: 60 },
  errorText: { fontSize: 15, lineHeight: 22, color: TXTSUB, fontFamily: FONTS.lato, textAlign: 'center', marginBottom: 18 },
  retry: { backgroundColor: ROSE, borderRadius: BTN_RADIUS, paddingHorizontal: 22, height: 46, alignItems: 'center', justifyContent: 'center' },
  retryText: { color: '#FFFFFF', fontSize: 15.5, fontFamily: FONTS.latoBold, fontWeight: '700', letterSpacing: 0.3 },
});
