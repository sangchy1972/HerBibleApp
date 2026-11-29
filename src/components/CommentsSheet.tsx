import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  View, Text, ScrollView, TouchableOpacity, TextInput, StyleSheet, Dimensions,
  Keyboard, Platform,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSheetSurface } from '../state/promptSurface';
import Feather from '@expo/vector-icons/Feather';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { Easing, useSharedValue, useAnimatedStyle, withSequence, withTiming } from 'react-native-reanimated';
import { TXT, TXTSUB, ROSE, ROSE_WASH, INK_06, INK_10, CARD_RADIUS, BTN_RADIUS, FONTS } from '../constants/theme';
import { useUILanguage } from '../state/UILanguageContext';
import { useT } from '../i18n/useT';
import { buildCommentFeed, type FeedComment, type VerseSlot } from '../state/verseCommentsFeed';
import { getLikedIds, toggleCommentLike } from '../state/verseCommentLikes';

// Bottom-sheet of devotional Amens & reflections for today's verse.
//
// Store-compliance upgrade (2026-11-28): removed fabricated commenter names and
// fake live timestamps ("· 12m") so the sheet never impersonates real-time user
// comments. Instead, it pairs curated devotional affirmations (deterministic per
// day/slot, tap heart to echo) with the reader's own local Amen / reflection
// composer persisted per (ymd, slot) in AsyncStorage.

const SCREEN_H = Dimensions.get('window').height;
const MY_AMENS_PREFIX = 'verse:myAmens:v1:';

interface PersonalAmen {
  id: string;
  text: string;
}

export default function CommentsSheet({ ymd, slot, count, onClose }: {
  ymd: string; slot: VerseSlot; count: number; onClose: () => void;
}) {
  useSheetSurface(true);
  const insets = useSafeAreaInsets();
  const t = useT();
  const { lang } = useUILanguage();
  const inputRef = useRef<TextInput>(null);

  // Shared-value entrance + watchdog (dev-guide §2 rules 2 & 3).
  const backdropO = useSharedValue(0);
  const sheetTY = useSharedValue(SCREEN_H);
  useEffect(() => {
    backdropO.value = withTiming(1, { duration: 220 });
    sheetTY.value = withTiming(0, { duration: 420, easing: Easing.out(Easing.cubic) });
    const wd = setTimeout(() => { backdropO.value = 1; sheetTY.value = 0; }, 900);
    return () => clearTimeout(wd);
  }, [backdropO, sheetTY]);
  const backdropStyle = useAnimatedStyle(() => ({ opacity: backdropO.value }));
  const sheetAnim = useAnimatedStyle(() => ({ transform: [{ translateY: sheetTY.value }] }));

  // Live keyboard height (dev-guide §2 Keyboard — never KeyboardAvoidingView).
  const [kbHeight, setKbHeight] = useState(0);
  useEffect(() => {
    const showEv = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEv = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const s1 = Keyboard.addListener(showEv, (e) => setKbHeight(e.endCoordinates?.height ?? 0));
    const s2 = Keyboard.addListener(hideEv, () => setKbHeight(0));
    return () => { s1.remove(); s2.remove(); };
  }, []);

  // Reader's own personal Amens / short reflections for this verse (local-only).
  const storageKey = `${MY_AMENS_PREFIX}${ymd}:${slot}`;
  const [myAmens, setMyAmens] = useState<PersonalAmen[]>([]);
  const [draft, setDraft] = useState('');
  useEffect(() => {
    let alive = true;
    AsyncStorage.getItem(storageKey).then(raw => {
      if (!alive || !raw) return;
      try {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) setMyAmens(parsed.filter(x => x && typeof x.id === 'string' && typeof x.text === 'string'));
      } catch { /* ignore corrupted entry */ }
    }).catch(() => {});
    return () => { alive = false; };
  }, [storageKey]);

  const submitAmen = () => {
    const clean = draft.trim();
    if (!clean) return;
    const next: PersonalAmen[] = [{ id: String(Date.now()), text: clean }, ...myAmens];
    setMyAmens(next);
    setDraft('');
    inputRef.current?.blur();
    Keyboard.dismiss();
    AsyncStorage.setItem(storageKey, JSON.stringify(next)).catch(() => {});
  };

  const removeAmen = (id: string) => {
    const next = myAmens.filter(x => x.id !== id);
    setMyAmens(next);
    AsyncStorage.setItem(storageKey, JSON.stringify(next)).catch(() => {});
  };

  // Curated devotional affirmations — deterministic per (ymd, slot).
  const rows = useMemo<FeedComment[]>(
    () => buildCommentFeed({ ymd, slot, lang, count }),
    [ymd, slot, lang, count],
  );

  const [likedIds, setLikedIds] = useState<Set<number>>(() => getLikedIds(ymd, slot));
  const onToggleLike = (id: number) => setLikedIds(new Set(toggleCommentLike(ymd, slot, id)));

  const bottomPad = kbHeight > 0 ? kbHeight + 10 : Math.max(insets.bottom, 12) + 8;

  return (
    <View style={styles.overlay} pointerEvents="box-none">
      <Animated.View style={[StyleSheet.absoluteFillObject, styles.backdrop, backdropStyle]}>
        <TouchableOpacity style={StyleSheet.absoluteFillObject} activeOpacity={1} onPress={onClose} />
      </Animated.View>

      <Animated.View
        style={[styles.sheet, { paddingBottom: bottomPad }, sheetAnim]}
      >
        <View style={styles.handle} />
        <View style={styles.header}>
          <Text style={styles.title}>{t('comments.title')}</Text>
          <View style={{ flex: 1 }} />
          <TouchableOpacity onPress={onClose} hitSlop={10} style={styles.closeBtn}>
            <Feather name="x" size={20} color={TXTSUB} />
          </TouchableOpacity>
        </View>
        <Text style={styles.subtitle}>{t('comments.subtitle')}</Text>

        {/* Personal Amen / short reflection composer (saved locally on device). */}
        <View style={styles.composerRow}>
          <TextInput
            ref={inputRef}
            value={draft}
            onChangeText={setDraft}
            placeholder={t('comments.placeholder')}
            placeholderTextColor={TXTSUB}
            style={styles.input}
            maxLength={180}
            returnKeyType="send"
            onSubmitEditing={submitAmen}
          />
          <TouchableOpacity
            onPress={submitAmen}
            disabled={!draft.trim()}
            activeOpacity={0.85}
            style={[styles.sendBtn, !draft.trim() && styles.sendBtnDisabled]}
          >
            <Text style={styles.sendBtnText}>{t('comments.post')}</Text>
          </TouchableOpacity>
        </View>

        <ScrollView
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingBottom: 10 }}
        >
          {myAmens.map(item => (
            <View key={item.id} style={[styles.row, styles.myRow]}>
              <View style={styles.myIcon}>
                <Feather name="heart" size={16} color={ROSE} />
              </View>
              <View style={styles.body}>
                <Text style={styles.myLabel}>{t('comments.youLabel')}</Text>
                <Text style={styles.text}>{item.text}</Text>
              </View>
              <TouchableOpacity onPress={() => removeAmen(item.id)} hitSlop={12} style={styles.deleteBtn}>
                <Feather name="trash-2" size={16} color={TXTSUB} />
              </TouchableOpacity>
            </View>
          ))}
          {rows.map(r => (
            <AffirmationRow key={r.id} row={r} liked={likedIds.has(r.id)} onToggle={() => onToggleLike(r.id)} />
          ))}
        </ScrollView>
      </Animated.View>
    </View>
  );
}

// One curated devotional affirmation with a tappable heart to echo "Amen".
// No fabricated commenter identities or fake timestamps.
function AffirmationRow({ row, liked, onToggle }: { row: FeedComment; liked: boolean; onToggle: () => void }) {
  const scale = useSharedValue(1);
  const heartStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const toggle = () => {
    onToggle();
    scale.value = withSequence(
      withTiming(1.35, { duration: 120, easing: Easing.out(Easing.quad) }),
      withTiming(1, { duration: 130, easing: Easing.out(Easing.quad) }),
    );
  };
  return (
    <View style={styles.row}>
      <View style={styles.glyphWrap}>
        <Feather name="sun" size={16} color={ROSE} />
      </View>
      <View style={styles.body}>
        <Text style={styles.text}>{row.text}</Text>
      </View>
      <TouchableOpacity style={styles.likeCol} onPress={toggle} activeOpacity={0.7} hitSlop={12}>
        <Animated.View style={heartStyle}>
          <Ionicons name={liked ? 'heart' : 'heart-outline'} size={19} color={liked ? ROSE : TXTSUB} />
        </Animated.View>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: { ...StyleSheet.absoluteFillObject, justifyContent: 'flex-end', zIndex: 200 },
  backdrop: { backgroundColor: 'rgba(0,0,0,0.4)' },
  sheet: {
    maxHeight: '84%',
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingHorizontal: 18,
    paddingTop: 10,
  },
  handle: {
    width: 40, height: 5, borderRadius: 3,
    backgroundColor: INK_10,
    alignSelf: 'center', marginBottom: 12,
  },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 },
  title: { fontSize: 18, fontWeight: '600', color: TXT, fontFamily: FONTS.loraBold },
  subtitle: { fontSize: 13, lineHeight: 18, color: TXTSUB, fontFamily: FONTS.lato, marginBottom: 12 },
  closeBtn: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: INK_06 },
  composerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 10,
  },
  input: {
    flex: 1,
    minHeight: 42,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: CARD_RADIUS,
    backgroundColor: INK_06,
    color: TXT,
    fontSize: 14,
    fontFamily: FONTS.lato,
  },
  sendBtn: {
    height: 42,
    paddingHorizontal: 16,
    borderRadius: BTN_RADIUS,
    backgroundColor: ROSE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendBtnDisabled: { opacity: 0.4 },
  sendBtnText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700', fontFamily: FONTS.latoBold },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: INK_06,
  },
  myRow: {
    backgroundColor: ROSE_WASH,
    borderRadius: CARD_RADIUS,
    paddingHorizontal: 12,
    marginBottom: 6,
    borderBottomWidth: 0,
  },
  myIcon: {
    width: 34, height: 34, borderRadius: 17,
    backgroundColor: '#FFFFFF',
    alignItems: 'center', justifyContent: 'center',
  },
  myLabel: { fontSize: 12, fontWeight: '700', color: ROSE, fontFamily: FONTS.latoBold, marginBottom: 2 },
  glyphWrap: {
    width: 34, height: 34, borderRadius: 17,
    backgroundColor: ROSE_WASH,
    alignItems: 'center', justifyContent: 'center',
  },
  body: { flex: 1, minWidth: 0 },
  text: { fontSize: 15, lineHeight: 21, color: TXT, fontFamily: FONTS.lato, letterSpacing: 0.3 },
  likeCol: { alignItems: 'center', justifyContent: 'center', paddingLeft: 6 },
  deleteBtn: { padding: 4 },
});
