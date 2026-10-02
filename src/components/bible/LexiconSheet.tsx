import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Modal, ScrollView, ActivityIndicator, Dimensions } from 'react-native';
import Feather from '@expo/vector-icons/Feather';
import Animated from 'react-native-reanimated';
import { GestureDetector } from 'react-native-gesture-handler';
import { useSheetPan, SheetBackdrop } from '../shared/sheetPan';
import { useSheetSurface } from '../../state/promptSurface';
import { useLexiconGuide } from '../../state/LexiconGuideContext';
import { ROSE, ROSE_WASH, TXT, TXTSUB, P, FONTS, BG, CARD_RADIUS } from '../../constants/theme';
import { primaryStrongs, isParticle, type LexiconEntry } from '../../constants/lexicon';
import { loadLexiconEntry } from '../../services/lexiconService';
import { describeForm } from '../../services/lexiconMorph';
import { useT } from '../../i18n/useT';
import { logEvent } from '../../services/firebase';
import LexiconEntryCard from './LexiconEntryCard';
import type { TaggedWord } from './TaggedVerseText';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

// The long-press sheet in the KJV reader (dev-guide §11c). Standard sheet
// mechanics: dim + slide-up, swipe-down to dismiss (useSheetPan), hosted in a
// Modal so it covers the tab bar. A phrase tagged with several numbers
// ("the Word" → G3588 G3056) opens on the content word; the others sit in a
// chip row and swap the card in place.
//
// Step two of the lexicon guide (§7) is the callout above the card: shown on
// at most two openings, gone for good once she taps "Got it".
const { height: SCREEN_H } = Dimensions.get('window');

export default function LexiconSheet({ word, verseRef, onClose, onOpenEntry, onOpenSearch, onOpenVerse }: {
  word: TaggedWord | null;
  verseRef: string;
  onClose: () => void;
  onOpenEntry: (id: string) => void;
  onOpenSearch: () => void;
  onOpenVerse: (ref: string) => void;
}) {
  const insets = useSafeAreaInsets();
  const t = useT();
  const visible = word != null;
  const pan = useSheetPan(onClose, visible);
  // A Modal is its own native window: register it, or a root-mounted prompt
  // could be granted on top of it (dev-guide §2 rule 4, §4).
  useSheetSurface(visible);
  const ids = useMemo(() => (word ? word[1].split(' ').filter(Boolean) : []), [word]);
  const [id, setId] = useState<string | null>(null);
  const [entry, setEntry] = useState<LexiconEntry | null>(null);
  const [state, setState] = useState<'idle' | 'loading' | 'ready' | 'failed'>('idle');
  const [attempt, setAttempt] = useState(0);
  const openedRef = useRef(false);

  // A new word → its content number.
  useEffect(() => { setId(ids.length ? primaryStrongs(ids) : null); }, [ids]);

  useEffect(() => {
    if (!id) { setEntry(null); setState('idle'); return; }
    let alive = true;
    setState('loading');
    loadLexiconEntry(id)
      .then(e => { if (!alive) return; setEntry(e); setState('ready'); })
      .catch(() => { if (alive) setState('failed'); });
    // One `lexicon_open` per opening of the sheet; a hop to a related word or
    // a retry is a `lexicon_hop` (one reader's 129 "opens" in a week were hops).
    try { logEvent(openedRef.current ? 'lexicon_hop' : 'lexicon_open', { id, ref: verseRef }); } catch {}
    openedRef.current = true;
    return () => { alive = false; };
    // verseRef is context for the event only
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, attempt]);

  // ── Step two of the lexicon guide ─────────────────────────────────────────
  // Latched per opening: the display burns a lifetime show, so the callout
  // must not vanish the moment the count reaches the cap — she is still
  // looking at it. Counted only once the card is on screen (a failed load
  // teaches nothing).
  const guide = useLexiconGuide();
  const [hintUp, setHintUp] = useState(false);
  const hintCountedRef = useRef(false);
  useEffect(() => { if (!visible) { setHintUp(false); hintCountedRef.current = false; openedRef.current = false; } }, [visible]);
  const hintEligible = guide.sheetHintEligible;
  const noteHintShown = guide.noteSheetHintShown;
  useEffect(() => {
    if (!visible || state !== 'ready' || hintCountedRef.current || !hintEligible) return;
    hintCountedRef.current = true;
    setHintUp(true);
    noteHintShown();
  }, [visible, state, hintEligible, noteHintShown]);
  const ackHint = guide.ackSheetHint;

  const form = word && id ? describeForm(word[2], ids, id) : null;
  const others = ids.filter(x => x !== id);

  // Mounted only while open (dev-guide §2 rules 1 and 5): a kept-mounted Modal
  // with visible=false can strand its native window on iOS.
  if (!visible) return null;

  return (
    <Modal visible transparent animationType="none" statusBarTranslucent onRequestClose={onClose}>
      <View style={styles.overlay}>
        <SheetBackdrop onClose={onClose} />
        <GestureDetector gesture={pan.gesture}>
          <Animated.View style={[styles.sheet, { paddingBottom: insets.bottom + 28 }, pan.sheetStyle]}>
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
                <>
                  {hintUp && (
                    <View style={styles.hint}>
                      <Feather name="book-open" size={18} color={ROSE} style={styles.hintIcon} />
                      <View style={styles.hintText}>
                        <Text style={styles.hintTitle}>{t('lexiconGuide.sheet.title')}</Text>
                        <Text style={styles.hintBody}>{t('lexiconGuide.sheet.body')}</Text>
                        <TouchableOpacity onPress={() => { setHintUp(false); ackHint(); }} style={styles.hintBtn} activeOpacity={0.85} accessibilityRole="button">
                          <Text style={styles.hintBtnText}>{t('lexiconGuide.gotIt')}</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  )}
                  <LexiconEntryCard
                    entry={entry}
                    form={form}
                    onOpenVerse={(ref) => { onClose(); onOpenVerse(ref); }}
                    onSeeAll={() => { onClose(); onOpenEntry(entry.id); }}
                  />
                </>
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
  // The guide's step-two callout: a rose wash, the section face, one small pill.
  hint: { flexDirection: 'row', gap: 10, backgroundColor: ROSE_WASH, borderRadius: CARD_RADIUS, paddingHorizontal: 12, paddingVertical: 11, marginBottom: 12 },
  hintIcon: { marginTop: 2 },
  hintText: { flex: 1 },
  hintTitle: { fontSize: 14.5, fontFamily: FONTS.latoBold, fontWeight: '700', color: TXT, letterSpacing: 0.2 },
  hintBody: { fontSize: 13.5, lineHeight: 19.5, color: TXT, fontFamily: FONTS.lato, letterSpacing: 0.2, marginTop: 2 },
  hintBtn: { alignSelf: 'flex-start', backgroundColor: ROSE, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 6, marginTop: 8 },
  hintBtnText: { color: '#FFFFFF', fontSize: 13, fontFamily: FONTS.latoBold, fontWeight: '700', letterSpacing: 0.3 },
  searchLink: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 18, alignSelf: 'center', paddingVertical: 6 },
  searchLinkText: { fontSize: 13.5, color: TXTSUB, fontFamily: FONTS.lato, letterSpacing: 0.3 },
});
