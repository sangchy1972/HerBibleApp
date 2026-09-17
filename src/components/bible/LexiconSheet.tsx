import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Modal, ScrollView, ActivityIndicator, Dimensions } from 'react-native';
import Feather from '@expo/vector-icons/Feather';
import Animated from 'react-native-reanimated';
import { GestureDetector } from 'react-native-gesture-handler';
import { useSheetPan, SheetBackdrop } from '../shared/sheetPan';
import { ROSE, TXT, TXTSUB, P, FONTS, BG } from '../../constants/theme';
import { primaryStrongs, isParticle, type LexiconEntry } from '../../constants/lexicon';
import { loadLexiconEntry } from '../../services/lexiconService';
import { describeForm } from '../../services/lexiconMorph';
import { useT } from '../../i18n/useT';
import { logEvent } from '../../services/firebase';
import LexiconEntryCard from './LexiconEntryCard';
import type { TaggedWord } from './TaggedVerseText';

// The long-press sheet in the KJV reader (dev-guide §11c). Standard sheet
// mechanics: dim + slide-up, swipe-down to dismiss (useSheetPan), hosted in a
// Modal so it covers the tab bar. A phrase tagged with several numbers
// ("the Word" → G3588 G3056) opens on the content word; the others sit in a
// chip row and swap the card in place.
const { height: SCREEN_H } = Dimensions.get('window');

export default function LexiconSheet({ word, verseRef, onClose, onOpenEntry, onOpenSearch, onOpenVerse }: {
  word: TaggedWord | null;
  verseRef: string;
  onClose: () => void;
  onOpenEntry: (id: string) => void;
  onOpenSearch: () => void;
  onOpenVerse: (ref: string) => void;
}) {
  const t = useT();
  const visible = word != null;
  const pan = useSheetPan(onClose, visible);
  const ids = useMemo(() => (word ? word[1].split(' ').filter(Boolean) : []), [word]);
  const [id, setId] = useState<string | null>(null);
  const [entry, setEntry] = useState<LexiconEntry | null>(null);
  const [state, setState] = useState<'idle' | 'loading' | 'ready' | 'failed'>('idle');
  const [attempt, setAttempt] = useState(0);

  // A new word → its content number.
  useEffect(() => { setId(ids.length ? primaryStrongs(ids) : null); }, [ids]);

  useEffect(() => {
    if (!id) { setEntry(null); setState('idle'); return; }
    let alive = true;
    setState('loading');
    loadLexiconEntry(id)
      .then(e => { if (!alive) return; setEntry(e); setState('ready'); })
      .catch(() => { if (alive) setState('failed'); });
    try { logEvent('lexicon_open', { id, ref: verseRef }); } catch {}
    return () => { alive = false; };
    // verseRef is context for the event only
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, attempt]);

  const form = word && id ? describeForm(word[2], ids, id) : null;
  const others = ids.filter(x => x !== id);

  return (
    <Modal visible={visible} transparent animationType="none" statusBarTranslucent onRequestClose={onClose}>
      <View style={styles.overlay}>
        <SheetBackdrop onClose={onClose} />
        <GestureDetector gesture={pan.gesture}>
          <Animated.View style={[styles.sheet, pan.sheetStyle]}>
            <View style={styles.handle} />
            <View style={styles.header}>
              <Text style={styles.phrase} numberOfLines={2}>“{word?.[0] ?? ''}”</Text>
              <TouchableOpacity onPress={onClose} hitSlop={12} style={styles.close} accessibilityRole="button" accessibilityLabel={t('common.close')}>
                <Feather name="x" size={20} color={TXTSUB} />
              </TouchableOpacity>
            </View>
            {others.length > 0 && (
              <View style={styles.alsoRow}>
                <Text style={styles.alsoLabel}>{t('lexicon.also')}</Text>
                {others.map(o => (
                  <TouchableOpacity key={o} onPress={() => setId(o)} style={styles.alsoChip} activeOpacity={0.8} accessibilityRole="button">
                    <Text style={styles.alsoChipText}>{o}{isParticle(o) ? ' ·' : ''}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            )}
            <ScrollView style={styles.body} contentContainerStyle={styles.bodyContent} bounces={false} showsVerticalScrollIndicator={false}>
              {state === 'loading' && <ActivityIndicator size="large" color={ROSE} style={styles.spinner} />}
              {state === 'failed' && (
                <View style={styles.failed}>
                  <Text style={styles.failedText}>{t('lexicon.error')}</Text>
                  <TouchableOpacity onPress={() => setAttempt(n => n + 1)} style={styles.retry} activeOpacity={0.85} accessibilityRole="button">
                    <Text style={styles.retryText}>{t('common.retry')}</Text>
                  </TouchableOpacity>
                </View>
              )}
              {state === 'ready' && entry && (
                <LexiconEntryCard
                  entry={entry}
                  form={form}
                  onOpenVerse={(ref) => { onClose(); onOpenVerse(ref); }}
                  onSeeAll={() => { onClose(); onOpenEntry(entry.id); }}
                />
              )}
              <TouchableOpacity onPress={() => { onClose(); onOpenSearch(); }} style={styles.searchLink} activeOpacity={0.8} accessibilityRole="button">
                <Feather name="search" size={15} color={TXTSUB} />
                <Text style={styles.searchLinkText}>{t('lexicon.search')}</Text>
              </TouchableOpacity>
            </ScrollView>
          </Animated.View>
        </GestureDetector>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { ...StyleSheet.absoluteFillObject, backgroundColor: 'transparent', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: '#fff', borderTopLeftRadius: 20, borderTopRightRadius: 20,
    paddingHorizontal: P, paddingTop: 14, paddingBottom: 28, maxHeight: Math.round(SCREEN_H * 0.82),
  },
  handle: { width: 50, height: 4.5, borderRadius: 3, backgroundColor: 'rgba(30,27,46,0.16)', alignSelf: 'center', marginTop: -7 },
  header: { flexDirection: 'row', alignItems: 'center', marginTop: 12, marginBottom: 8, gap: 10 },
  phrase: { flex: 1, fontSize: 15, color: TXTSUB, fontFamily: FONTS.lato, fontStyle: 'italic', letterSpacing: 0.2 },
  close: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  alsoRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6, marginBottom: 6 },
  alsoLabel: { fontSize: 12, color: TXTSUB, fontFamily: FONTS.lato, letterSpacing: 0.3, marginRight: 2 },
  alsoChip: { backgroundColor: BG, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  alsoChipText: { fontSize: 12.5, fontFamily: FONTS.latoBold, fontWeight: '700', color: TXT, letterSpacing: 0.3 },
  body: { flexShrink: 1 },
  bodyContent: { paddingBottom: 8 },
  spinner: { marginVertical: 40 },
  failed: { alignItems: 'center', paddingVertical: 28, gap: 12 },
  failedText: { fontSize: 15, color: TXTSUB, fontFamily: FONTS.lato },
  retry: { backgroundColor: ROSE, borderRadius: 999, paddingHorizontal: 20, paddingVertical: 9 },
  retryText: { color: '#FFFFFF', fontSize: 14.5, fontFamily: FONTS.latoBold, fontWeight: '700', letterSpacing: 0.3 },
  searchLink: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 18, alignSelf: 'center', paddingVertical: 6 },
  searchLinkText: { fontSize: 13.5, color: TXTSUB, fontFamily: FONTS.lato, letterSpacing: 0.3 },
});
