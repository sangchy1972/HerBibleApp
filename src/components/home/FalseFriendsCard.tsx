import React, { useState } from 'react';
import { View, Text, TouchableOpacity, Image, StyleSheet } from 'react-native';
import Feather from '@expo/vector-icons/Feather';
import { LinearGradient } from 'expo-linear-gradient';
import { BLACK, CARD_RADIUS, BTN_RADIUS, FONTS, GREEN_DONE, ROSE } from '../../constants/theme';
import { falseFriendsPhotoUrl } from '../../constants/falseFriends';
import { useFalseFriends } from '../../state/FalseFriendsContext';
import { useT } from '../../i18n/useT';

// The False Friends deck on the home screen (dev-guide §11e) — the same photo
// card as Her Story: veil + gradient over a loading-set photo, the eyebrow, the
// tagline over the centred title, one pill at the foot that reads Start /
// Continue n / 100 / Completed. Fixed height, no entrance animation, no shadow.
const CARD_H = 272;
const FALLBACK = require('../../../assets/follow_him_day.webp');

export default function FalseFriendsCard({ onOpen }: { onOpen: () => void }) {
  const t = useT();
  const { hydrated, stats, currentDeck, allDone, cards } = useFalseFriends();
  const [broken, setBroken] = useState(false);
  const started = stats.completed > 0;
  return (
    <TouchableOpacity style={styles.card} onPress={onOpen} activeOpacity={0.9} accessibilityRole="button" accessibilityLabel={`${t('ff.eyebrow')}. ${t('ff.cardTitle', { n: cards.length })}`}>
      <Image source={broken ? FALLBACK : { uri: falseFriendsPhotoUrl() }} style={StyleSheet.absoluteFillObject} resizeMode="cover" onError={() => setBroken(true)} />
      <View style={styles.veil} pointerEvents="none" />
      <LinearGradient colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.55)']} style={styles.fade} pointerEvents="none" />
      <Text style={styles.eyebrow} maxFontSizeMultiplier={1.3}>{t('ff.eyebrow').toUpperCase()}</Text>
      <View style={styles.center} pointerEvents="none">
        <Text style={styles.intro} numberOfLines={2} maxFontSizeMultiplier={1.3}>{t('ff.tagline')}</Text>
        <Text style={styles.title} numberOfLines={2} maxFontSizeMultiplier={1.3}>{t('ff.cardTitle', { n: cards.length })}</Text>
      </View>
      <View style={styles.foot}>
        {hydrated && (
          <View style={[styles.pill, allDone && styles.pillDone]} pointerEvents="none">
            {allDone ? <Feather name="check" size={18} color="#FFFFFF" /> : null}
            <Text style={styles.pillText} maxFontSizeMultiplier={1.2}>
              {allDone ? t('ff.completed')
                : started ? `${t('ff.continue')} · ${currentDeck === 'kjv-false-friends-2' ? `${t('ff.deck2')} · ` : ''}${t('ff.progress', { n: stats.completed, total: stats.total })}`
                : t('ff.start')}
            </Text>
          </View>
        )}
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card: { height: CARD_H, borderRadius: CARD_RADIUS, overflow: 'hidden', backgroundColor: BLACK },
  veil: { ...StyleSheet.absoluteFillObject, backgroundColor: BLACK, opacity: 0.4 },
  fade: { position: 'absolute', left: 0, right: 0, bottom: 0, height: '45%' },
  eyebrow: { position: 'absolute', top: 18, left: 20, right: 20, fontSize: 12.5, fontFamily: FONTS.latoBold, fontWeight: '700', letterSpacing: 0.8, color: 'rgba(255,255,255,0.75)' },
  center: { position: 'absolute', left: 20, right: 20, top: 56, bottom: 96, justifyContent: 'center' },
  intro: { fontSize: 14, lineHeight: 20, fontFamily: FONTS.lato, color: 'rgba(255,255,255,0.85)', textAlign: 'left', marginBottom: 20 },
  title: { fontSize: 22, lineHeight: 27, fontFamily: FONTS.loraBold, fontWeight: '600', color: '#FFFFFF', textAlign: 'center' },
  foot: { position: 'absolute', left: 20, right: 20, bottom: 18 },
  pill: { height: 47, borderRadius: BTN_RADIUS, backgroundColor: ROSE, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  pillDone: { backgroundColor: GREEN_DONE },
  pillText: { fontSize: 17.5, fontFamily: FONTS.latoBold, fontWeight: '700', color: '#FFFFFF', letterSpacing: 0.2 },
});
