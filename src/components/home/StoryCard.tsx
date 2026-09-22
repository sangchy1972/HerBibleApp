import React, { useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, Image, StyleSheet } from 'react-native';
import Feather from '@expo/vector-icons/Feather';
import { LinearGradient } from 'expo-linear-gradient';
import { BLACK, CARD_RADIUS, BTN_RADIUS, FONTS, GREEN_DONE, ROSE } from '../../constants/theme';
import { storyPhotoUrl, storyText } from '../../constants/stories';
import { storyCaption } from '../../services/storySchedule';
import { useStories } from '../../state/StoriesContext';
import { usePlanCompletion } from '../../state/PlanCompletionContext';
import { useUILanguage } from '../../state/UILanguageContext';
import { useT } from '../../i18n/useT';

// "Her Story" on the home screen (dev-guide §11d): a full-bleed photo card
// under the verse hero — the loading-set photo, a flat black veil plus a
// bottom gradient, the eyebrow, a one-line first-person intro over the
// centred title, and the Read pill at the foot. Fixed heights (§8's
// frozen-touch-region rule), no entrance animation, no shadow.
//
// Two shapes (owner 2026-09-22): UNREAD is the 272 pt photo card above. Once
// she has finished the story the card folds to HALF that — one row: eyebrow,
// a smaller title and the "next story" caption on the left, a green tick in a
// plain circle on the right — so a finished story stops owning the home
// screen. Both heights are fixed; the switch happens on the navigation back
// from the reader (and, for a story finished earlier, once the plan records
// hydrate — the unread shape is what paints until then).
const CARD_H = 272;
const CARD_H_DONE = 136;
const FALLBACK = require('../../../assets/follow_him_day.webp');

export default function StoryCard({ onOpen, onArchive }: { onOpen: (id: string) => void; onArchive: () => void }) {
  const t = useT();
  const { lang } = useUILanguage();
  const { current, position, isRead } = useStories();
  const { hydrated } = usePlanCompletion();
  const [broken, setBroken] = useState(false);
  const photo = current?.photo ?? '';
  useEffect(() => { setBroken(false); }, [photo]);
  if (!current) return null;

  const read = hydrated && isRead(current.id);
  const title = storyText(current.title, lang);
  const caption = storyCaption(position);
  const captionText = caption.kind === 'tomorrow' ? t('story.nextTomorrow')
    : caption.kind === 'days' ? t('story.nextInDays', { n: caption.n })
    : t('story.moreSoon');

  const backdrop = (
    <>
      <Image
        source={broken ? FALLBACK : { uri: storyPhotoUrl(current.photo) }}
        style={StyleSheet.absoluteFillObject}
        resizeMode="cover"
        onError={() => setBroken(true)}
      />
      <View style={styles.veil} pointerEvents="none" />
      <LinearGradient colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.55)']} style={styles.fade} pointerEvents="none" />
    </>
  );

  if (read) {
    return (
      <TouchableOpacity
        style={[styles.card, styles.cardDone]}
        onPress={() => onOpen(current.id)}
        activeOpacity={0.9}
        accessibilityRole="button"
        accessibilityLabel={`${t('story.eyebrow')}. ${title}. ${t('story.completed')}`}
      >
        {backdrop}
        <View style={styles.doneRow}>
          <View style={styles.doneText}>
            <Text style={styles.eyebrowDone} maxFontSizeMultiplier={1.3}>{t('story.eyebrow').toUpperCase()}</Text>
            <Text style={styles.titleDone} numberOfLines={2} maxFontSizeMultiplier={1.3}>{title}</Text>
            <View style={styles.captionRowDone}>
              <Text style={styles.caption} numberOfLines={1} maxFontSizeMultiplier={1.3}>{captionText}</Text>
              <TouchableOpacity onPress={onArchive} hitSlop={8} style={styles.archiveLink} accessibilityRole="button">
                <Text style={styles.caption} maxFontSizeMultiplier={1.3}>{t('story.archive.title')}</Text>
                <Feather name="chevron-right" size={14} color="rgba(255,255,255,0.65)" />
              </TouchableOpacity>
            </View>
          </View>
          <View style={styles.doneCircle} pointerEvents="none">
            <Feather name="check" size={22} color="#FFFFFF" />
          </View>
        </View>
      </TouchableOpacity>
    );
  }

  return (
    <TouchableOpacity
      style={styles.card}
      onPress={() => onOpen(current.id)}
      activeOpacity={0.9}
      accessibilityRole="button"
      accessibilityLabel={`${t('story.eyebrow')}. ${title}`}
    >
      {backdrop}

      <Text style={styles.eyebrow} maxFontSizeMultiplier={1.3}>{t('story.eyebrow').toUpperCase()}</Text>

      <View style={styles.center} pointerEvents="none">
        <Text style={styles.intro} numberOfLines={2} maxFontSizeMultiplier={1.3}>{storyText(current.intro, lang)}</Text>
        <Text style={styles.title} numberOfLines={2} maxFontSizeMultiplier={1.3}>{title}</Text>
      </View>

      <View style={styles.foot}>
        {/* The pill waits for the records: a Read that flips to the folded
            card a beat later would read as a glitch. The card keeps its height. */}
        {hydrated && (
          <View style={styles.pill} pointerEvents="none">
            <Text style={styles.pillText} maxFontSizeMultiplier={1.2}>{t('story.read')}</Text>
          </View>
        )}
      </View>
    </TouchableOpacity>
  );
}

const EYEBROW = {
  fontSize: 12.5, fontFamily: FONTS.latoBold, fontWeight: '700' as const, letterSpacing: 0.8, color: 'rgba(255,255,255,0.75)',
};

const styles = StyleSheet.create({
  card: { height: CARD_H, borderRadius: CARD_RADIUS, overflow: 'hidden', backgroundColor: BLACK },
  cardDone: { height: CARD_H_DONE },
  veil: { ...StyleSheet.absoluteFillObject, backgroundColor: BLACK, opacity: 0.4 },
  fade: { position: 'absolute', left: 0, right: 0, bottom: 0, height: '45%' },
  eyebrow: { position: 'absolute', top: 18, left: 20, right: 20, ...EYEBROW },
  // Between the eyebrow (top 18 + one line) and the foot (pill):
  // 120 pt at CARD_H 272 — a 2-line intro + 20 + a 2-line title is 114, which
  // is why the title is capped at two lines.
  center: { position: 'absolute', left: 20, right: 20, top: 56, bottom: 96, justifyContent: 'center' },
  intro: { fontSize: 14, lineHeight: 20, fontFamily: FONTS.lato, color: 'rgba(255,255,255,0.85)', textAlign: 'left', marginBottom: 20 },
  title: { fontSize: 22, lineHeight: 27, fontFamily: FONTS.loraBold, fontWeight: '600', color: '#FFFFFF', textAlign: 'center' },
  foot: { position: 'absolute', left: 20, right: 20, bottom: 18 },
  pill: { height: 47, borderRadius: BTN_RADIUS, backgroundColor: ROSE, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  pillText: { fontSize: 17.5, fontFamily: FONTS.latoBold, fontWeight: '700', color: '#FFFFFF', letterSpacing: 0.2 },

  // Folded (read) shape: one row, text left, tick circle right. The text
  // column is eyebrow 15 + 6 + title ≤ 2 × 22 + 8 + caption 16 = 89, inside
  // the 104 pt the 16 pt paddings leave at CARD_H_DONE.
  doneRow: { flex: 1, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingVertical: 16, gap: 16 },
  doneText: { flex: 1, justifyContent: 'center' },
  eyebrowDone: { ...EYEBROW, marginBottom: 6 },
  titleDone: { fontSize: 17, lineHeight: 22, fontFamily: FONTS.loraBold, fontWeight: '600', color: '#FFFFFF', textAlign: 'left', marginBottom: 8 },
  captionRowDone: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  caption: { flexShrink: 1, fontSize: 12.5, fontFamily: FONTS.lato, color: 'rgba(255,255,255,0.65)', letterSpacing: 0.2 },
  archiveLink: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  doneCircle: { width: 44, height: 44, borderRadius: 22, backgroundColor: GREEN_DONE, alignItems: 'center', justifyContent: 'center' },
});
