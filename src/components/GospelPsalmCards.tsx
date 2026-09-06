import React, { useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Image } from 'react-native';
import Feather from '@expo/vector-icons/Feather';
import { LinearGradient } from 'expo-linear-gradient';
import { BLACK, BTN_RADIUS, CARD_RADIUS, FONTS, ROSE } from '../constants/theme';
import { useGospelsPsalms, type Slot } from '../state/GospelsPsalmsContext';
import { useTranslation } from '../state/TranslationsContext';
import { localizeBookName } from '../constants/bibleBookNames';
import { gpGospelHeroUrl, gpPsalmHeroUrl } from '../constants/gpHeroImages';
import { useT } from '../i18n/useT';

// Home-screen entry for the 89-day Gospels & Psalms plan — the TouchPoint-style
// banner redesign (owner 2026-09-06, from his reference screenshot): each slot
// is a FULL-BLEED photo card — the day's chapter art edge to edge, a small
// eyebrow line up top ("Gospel & Psalm · Morning"), and the day's reading
// references big underneath. Owner review the same evening: cards 15 %
// shorter (160 → 136), a WHITE scrim that fades out to the right so the
// painting stays visible, pure black copy, and the chevron became a rose
// button pinned bottom-right (green with a check once the slot is done). The
// old glyph-tile rows and the outer section title are gone; the eyebrow IS the
// section identity, the same way the verse hero and the TouchPoint card carry
// theirs.
//
// Layout stability rules carried over from the previous incarnation: the real
// structure renders from the FIRST frame (subtitles blank to a space while the
// store hydrates) so nothing below ever shifts and Android touch regions never
// go stale (see the 2026-08 frozen-touch-region incident).
const GREEN = '#3FAE6A';
const CARD_H = 136;

function SlotBanner({ slot, done, eyebrow, reading, art, onPress }: {
  slot: Slot; done: boolean; eyebrow: string; reading: string; art: string | null; onPress: () => void;
}) {
  const t = useT();
  // Art failure (offline first run, CDN hiccup) falls back to the slot-tinted
  // gradient underneath; reset when the day rolls and the url changes.
  const [artBroken, setArtBroken] = useState(false);
  useEffect(() => { setArtBroken(false); }, [art]);
  // Light tints: the copy is black now, so the floor must read like the scrim.
  const fallback = slot === 'morning'
    ? (['#FBD7E4', '#F3B7CC'] as const)
    : (['#E2DAF6', '#C7BCEA'] as const);
  return (
    <TouchableOpacity style={styles.banner} onPress={onPress} activeOpacity={0.88}>
      {/* Slot-tinted floor — always painted, covers art loading/failure. */}
      <LinearGradient colors={fallback} style={StyleSheet.absoluteFillObject} />
      {art != null && !artBroken && (
        <Image
          source={{ uri: art }}
          style={StyleSheet.absoluteFillObject}
          resizeMode="cover"
          onError={() => setArtBroken(true)}
        />
      )}
      {/* White scrim, strong where the copy sits and fading out to the right
          so the painting still shows (owner 2026-09-06: "更亮白的底层遮罩，文本纯黑"). */}
      <LinearGradient
        colors={['rgba(255,255,255,0.88)', 'rgba(255,255,255,0.70)', 'rgba(255,255,255,0.22)']}
        locations={[0, 0.52, 1]}
        start={{ x: 0, y: 0.5 }}
        end={{ x: 1, y: 0.5 }}
        style={StyleSheet.absoluteFillObject}
      />
      <View style={styles.bannerContent}>
        {/* Text only — the sunrise/moon glyph was dropped (owner 2026-09-05). */}
        <Text style={styles.eyebrow} numberOfLines={1} maxFontSizeMultiplier={1.3}>{eyebrow}</Text>
        <Text style={styles.reading} numberOfLines={2} maxFontSizeMultiplier={1.3}>{reading}</Text>
      </View>
      {/* The action, bottom-right: rose chevron pill; green check once done.
          Decorative — the whole banner is the touch target. */}
      <View
        style={[styles.pill, done && styles.pillDone]}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <Feather name={done ? 'check' : 'chevron-right'} size={20} color="#FFFFFF" />
      </View>
      {done && (
        <Text style={styles.doneNote} numberOfLines={1} maxFontSizeMultiplier={1.3}>{t('gp.slotComplete')}</Text>
      )}
    </TouchableOpacity>
  );
}

export default function GospelPsalmCards({ onOpen }: { onOpen: (slot: Slot) => void }) {
  const t = useT();
  const { current: translation } = useTranslation();
  const { ready, morning, evening, planComplete } = useGospelsPsalms();

  const gospelBook = localizeBookName(translation.code, morning.today.gospel.bookSlug, morning.today.gospel.bookName);
  const psalmBook = localizeBookName(translation.code, 'psalms', 'Psalms');
  const mReading = !ready ? ' '
    : `${gospelBook} ${morning.today.gospel.chapter} · ${psalmBook} ${morning.today.morningPsalm.chapter}`;
  const eReading = !ready ? ' '
    : `${psalmBook} ${evening.today.eveningPsalm.chapter}`;

  return (
    <View>
      {ready && planComplete && <Text style={styles.completeNote}>{t('gp.planComplete')}</Text>}
      <SlotBanner
        slot="morning"
        done={ready && (morning.doneToday || morning.complete)}
        eyebrow={`${t('gp.section')} · ${t('gp.morning')}`}
        reading={mReading}
        art={ready ? gpGospelHeroUrl(morning.today.gospel) : null}
        onPress={() => onOpen('morning')}
      />
      <SlotBanner
        slot="evening"
        done={ready && (evening.doneToday || evening.complete)}
        eyebrow={`${t('gp.section')} · ${t('gp.evening')}`}
        reading={eReading}
        art={ready ? gpPsalmHeroUrl(evening.today.eveningPsalm) : null}
        onPress={() => onOpen('evening')}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  completeNote: { fontSize: 12.5, color: GREEN, fontFamily: FONTS.latoBold, letterSpacing: 0.4, marginBottom: 2 },
  banner: {
    height: CARD_H, borderRadius: CARD_RADIUS, overflow: 'hidden', marginTop: 12,
  },
  // 136 tall: eyebrow at the top, the reading right under it, the pill in the
  // bottom-right corner. The text column stops 72 short of the right edge so a
  // two-line reading never runs under the button.
  bannerContent: { flex: 1, paddingTop: 15, paddingLeft: 16, paddingRight: 72, paddingBottom: 14 },
  eyebrow: {
    fontSize: 13.75, color: BLACK, fontFamily: FONTS.latoBold,
    fontWeight: '700', letterSpacing: 0.8,
  },
  reading: {
    marginTop: 7, fontSize: 21, fontWeight: '600', color: BLACK, fontFamily: FONTS.loraBold, lineHeight: 27,
  },
  pill: {
    position: 'absolute', right: 14, bottom: 14, width: 46, height: 34,
    borderRadius: BTN_RADIUS, backgroundColor: ROSE, alignItems: 'center', justifyContent: 'center',
  },
  pillDone: { backgroundColor: GREEN },
  doneNote: {
    position: 'absolute', left: 16, bottom: 18, fontSize: 13, color: BLACK,
    fontFamily: FONTS.latoBold, fontWeight: '700', letterSpacing: 0.3,
  },
});
