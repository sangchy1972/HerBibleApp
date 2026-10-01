import React, { useState } from 'react';
import { View, Text, Image, StyleSheet } from 'react-native';
import Feather from '@expo/vector-icons/Feather';
import Ionicons from '@expo/vector-icons/Ionicons';
import BadgeIcon from '../BadgeIcon';
import PlanCover from '../PlanCover';
import { isStorySlug, storyIdFromSlug, storyPhotoUrl, storyText } from '../../constants/stories';
import { isFalseFriendsPlanSlug, falseFriendsPhotoUrl } from '../../constants/falseFriends';
import { useStories } from '../../state/StoriesContext';
import FireFlame from '../shared/FireFlame';
import { FONTS, INK_06, ROSE, TXT, TXTSUB } from '../../constants/theme';
import { MOOD_ART, MOOD_ART_FACE_FRACTION } from '../../constants/moodArt';
import { ACHIEVEMENTS, localizedAchievementName } from '../../constants/achievements';
import { englishBookName, localizeBookName } from '../../constants/bibleBookNames';
import { artTitle, artworkAt } from '../../constants/quizArt';
import ArtThumbImage from '../quiz/ArtThumbImage';
import { useFeaturedPlans } from '../../state/FeaturedPlansContext';
import { useTranslation } from '../../state/TranslationsContext';
import { useUILanguage } from '../../state/UILanguageContext';
import { useT } from '../../i18n/useT';
import { localeFor } from '../../i18n/locale';
import type { ActivityItem } from '../../state/activityTimeline';

// One timeline row, every kind: a fixed 54-px art box on the left (badge
// medallion, plan cover, painting, mood face, or a vector glyph in a rose
// disc), title + one-line detail, and on the right either the clock time
// (ActivityLog, grouped by day) or the date (the Profile preview).
export const ROW_THUMB = 54;

function Disc({ children, warm }: { children: React.ReactNode; warm?: boolean }) {
  return <View style={[styles.disc, warm && styles.discWarm]}>{children}</View>;
}

const STORY_FALLBACK = require('../../../assets/follow_him_day.webp');
function StoryThumb({ file, uri }: { file: string; uri?: string }) {
  const [broken, setBroken] = useState(false);
  return <Image source={broken ? STORY_FALLBACK : { uri: uri ?? storyPhotoUrl(file) }} style={styles.storyThumb} resizeMode="cover" onError={() => setBroken(true)} />;
}

export default function ActivityRow({ item, trailing, border }: { item: ActivityItem; trailing: 'time' | 'date'; border?: boolean }) {
  const t = useT();
  const { lang } = useUILanguage();
  const { current: translation } = useTranslation();
  const { getSummary } = useFeaturedPlans();
  const { pieceById } = useStories();

  let thumb: React.ReactNode = null;
  let title = '';
  let sub = '';

  if (item.kind === 'prayer') {
    thumb = <Disc><Feather name={item.slot === 'morning' ? 'sun' : 'moon'} size={24} color={ROSE} /></Disc>;
    title = t(item.slot === 'morning' ? 'activity.prayerMorning' : 'activity.prayerEvening');
    sub = item.madeUp
      ? t('activity.prayerMakeupSub', { date: new Date(item.at).toLocaleDateString(localeFor(lang), { month: 'short', day: 'numeric' }) })
      : t('activity.prayerSub');
  } else if (item.kind === 'flame') {
    thumb = <Disc warm><FireFlame size={30} /></Disc>;
    title = t('activity.flame');
    sub = t('activity.flameSub');
  } else if (item.kind === 'mood') {
    const src = MOOD_ART[item.mood];
    // A 50 pt thumb: the file is drawn at face-size / MOOD_ART_FACE_FRACTION and
    // clipped to the disc, so the FACE fills the thumb (the decorations would
    // shrink it to 23 pt otherwise). The check-in grid shows the whole file.
    thumb = src ? (
      <View style={styles.moodClip}>
        <Image source={src} style={styles.moodArt} resizeMode="contain" />
      </View>
    ) : <Disc><Feather name="smile" size={24} color={ROSE} /></Disc>;
    title = t(`mood.${item.mood}`);
    sub = item.note ?? t('activity.moodSub');
  } else if (item.kind === 'chapters') {
    thumb = <Disc><Ionicons name="book" size={24} color={ROSE} /></Disc>;
    title = item.count === 1 ? t('activity.chapterOne') : t('activity.chapters', { n: item.count });
    const names = item.chapters.slice(0, 3).map(k => {
      const [slug, ch] = k.split(':');
      return `${localizeBookName(translation.code, slug, englishBookName(slug))} ${ch}`;
    });
    sub = names.length ? names.join(' · ') + (item.chapters.length > 3 ? ' …' : '') : t('activity.chaptersSub');
  } else if ((item.kind === 'planDay' || item.kind === 'planFinished') && isFalseFriendsPlanSlug(item.slug)) {
    // A finished word deck (dev-guide §11e): its photo, the deck's name — "II" for the second.
    thumb = <StoryThumb file="" uri={falseFriendsPhotoUrl()} />;
    title = item.slug.endsWith('-2') ? `${t('ff.title')} · ${t('ff.deck2')}` : t('ff.title');
    sub = t('ff.activity.sub');
  } else if ((item.kind === 'planDay' || item.kind === 'planFinished') && isStorySlug(item.slug)) {
    // A finished story (dev-guide §11d): its photo and title, not a plan cover.
    const piece = pieceById(storyIdFromSlug(item.slug));
    if (!piece) return null;
    thumb = <StoryThumb file={piece.photo} />;
    title = storyText(piece.title, lang);
    sub = t('story.activity.sub');
  } else if (item.kind === 'planDay' || item.kind === 'planFinished') {
    const plan = getSummary(item.slug);
    if (!plan) return null;
    thumb = <PlanCover cover={plan.cover} slug={item.slug} width={ROW_THUMB} height={ROW_THUMB} radius={10} noTransform />;
    title = plan.title;
    sub = item.kind === 'planDay' ? t('activity.planDay', { n: item.day }) : t('activity.planFinished');
  } else if (item.kind === 'quiz') {
    thumb = <Disc><Feather name="help-circle" size={24} color={ROSE} /></Disc>;
    title = t('activity.quiz');
    sub = t('activity.quizSub', { right: item.right, total: item.questions });
  } else {
    const e = item.entry;
    if (e.kind === 'badge') {
      const def = ACHIEVEMENTS.find(a => a.id === e.badgeId);
      if (!def) return null;
      thumb = <BadgeIcon id={def.id} iconKey={def.iconKey} rarity={def.rarity} size={ROW_THUMB} count={e.count} shine={false} />;
      title = localizedAchievementName(def, lang);
      sub = t('profile.journey.badge');
    } else if (e.kind === 'plan') {
      const plan = getSummary(e.slug);
      if (!plan) return null;
      thumb = <PlanCover cover={plan.cover} slug={e.slug} width={ROW_THUMB} height={ROW_THUMB} radius={10} noTransform />;
      title = plan.title;
      sub = t('profile.journey.plan');
    } else {
      const art = artworkAt(e.paintingIndex);
      thumb = <ArtThumbImage art={art} style={styles.art} />;
      title = artTitle(art, lang);
      sub = t(e.finishedPainting ? 'profile.journey.paintingDone' : 'profile.journey.puzzle');
    }
  }

  let stamp = '';
  try {
    if (trailing === 'date') stamp = new Date(item.at).toLocaleDateString(localeFor(lang), { month: 'short', day: 'numeric' });
    else if (item.timed) stamp = new Date(item.at).toLocaleTimeString(localeFor(lang), { hour: '2-digit', minute: '2-digit' });
  } catch { stamp = ''; }

  return (
    <View style={[styles.row, border && styles.rowBorder]}>
      <View style={styles.thumbBox}>{thumb}</View>
      <View style={styles.body}>
        <Text style={styles.title} numberOfLines={2}>{title}</Text>
        {!!sub && <Text style={styles.sub} numberOfLines={1}>{sub}</Text>}
      </View>
      {!!stamp && <Text style={styles.stamp}>{stamp}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  storyThumb: { width: ROW_THUMB, height: ROW_THUMB, borderRadius: 10, backgroundColor: INK_06 },
  row: { flexDirection: 'row', alignItems: 'flex-start', paddingVertical: 13, paddingHorizontal: 14 },
  rowBorder: { borderTopWidth: 1, borderTopColor: 'rgba(30,27,46,0.05)' },
  thumbBox: { width: ROW_THUMB, height: ROW_THUMB, alignItems: 'center', justifyContent: 'center' },
  disc: { width: 46, height: 46, borderRadius: 23, backgroundColor: 'rgba(230,63,105,0.10)', alignItems: 'center', justifyContent: 'center' },
  discWarm: { backgroundColor: 'rgba(255,176,105,0.22)' },
  moodClip: { width: 50, height: 50, borderRadius: 25, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  moodArt: { width: 50 / MOOD_ART_FACE_FRACTION, height: 50 / MOOD_ART_FACE_FRACTION },
  art: { width: ROW_THUMB, height: ROW_THUMB, borderRadius: 10, backgroundColor: INK_06 },
  body: { flex: 1, marginLeft: 12, paddingTop: 2 },
  title: { fontSize: 15, lineHeight: 20, color: TXT, fontFamily: FONTS.loraBold, fontWeight: '600' },
  sub: { marginTop: 3, fontSize: 12.5, color: TXTSUB, fontFamily: FONTS.lato },
  stamp: { marginLeft: 10, paddingTop: 2, fontSize: 12, color: TXTSUB, fontFamily: FONTS.lato },
});
