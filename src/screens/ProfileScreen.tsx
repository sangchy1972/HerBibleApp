import React, { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect } from '@react-navigation/native';
import { areAdsRemoved, subscribeAdsRemoved, privacyOptionsRequired, showPrivacyOptionsForm } from '../services/ads';
import { suppressNextHotStart } from '../services/adFrequency';
import { useSheetSurface } from '../state/promptSurface';
import { useTabFocusScrollReset } from '../components/shared/useTabFocusEntrance';
import TabSection from '../components/shared/TabSection';
import { View, Text, ScrollView, TouchableOpacity, TextInput, Image, StyleSheet, Alert, Share, Platform, Keyboard, Dimensions, BackHandler } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import AvatarImage from '../components/shared/AvatarImage';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Feather from '@expo/vector-icons/Feather';
import Ionicons from '@expo/vector-icons/Ionicons';
import FireFlame from '../components/shared/FireFlame';
import { AnimatedProgressBar } from '../components/shared/CelebrationMotion';
import Animated, { FadeIn } from 'react-native-reanimated';
import { safeEntering } from '../utils/safeEntering';
import { GestureDetector } from 'react-native-gesture-handler';
import Constants from 'expo-constants';
import * as ImagePicker from 'expo-image-picker';
import Glass from '../components/shared/Glass';

// Read from the build, never typed in. This footer was hardcoded to '1.0.0' and
// stayed there while app.json moved on, so the one place a user can check which
// version she is running was quietly telling her the wrong number — and no test
// could have caught a string literal.
//
// expoConfig is null in a bare/ejected runtime; nativeAppVersion is the real
// Info.plist / build.gradle value, which is why it is the fallback rather than
// another literal. The dash only shows if both are missing.
const APP_VERSION =
  Constants.expoConfig?.version ?? Constants.nativeAppVersion ?? '\u2014';

const REWARD_GIFT_CLAY = require('../../assets/reward-gift.png');
const OPEN_BIBLE_CLAY = require('../../assets/clay/open-bible.webp');

import Logo from '../components/shared/Logo';
import { ROSE, ROSE_WASH, BTN_RADIUS, CARD_RADIUS, LAV, TXT, TXTSUB, P, FONTS, INK_06 } from '../constants/theme';
import { getHighlightColor } from '../constants/highlightColors';
import { useUILanguage, type UILanguageCode } from '../state/UILanguageContext';
import { localeFor } from '../i18n/locale';
import { useT } from '../i18n/useT';
import { useAuth } from '../state/AuthContext';
import { useSavedVerses } from '../state/SavedVersesContext';
import { useActivity } from '../state/ActivityContext';
import { usePrayer } from '../state/PrayerContext';
import { usePremium } from '../state/PremiumContext';
import { useHighlights } from '../state/HighlightsContext';
import { useBookmarks } from '../state/BookmarksContext';
import { useNotes, type Note } from '../state/NotesContext';
import { useMoodCheckIn } from '../state/MoodCheckInContext';
import { useAchievements } from '../state/AchievementsContext';
import { useBadges } from '../state/BadgesContext';
import BadgeIcon from '../components/BadgeIcon';
import { ACHIEVEMENTS } from '../constants/achievements';
import SignInSheet from '../components/SignInSheet';
import JourneySection from '../components/profile/JourneySection';
import { useActivityTimeline } from '../state/useActivityTimeline';
import VerseNoteSheet from '../components/VerseNoteSheet';
import NoteDetailSheet from '../components/NoteDetailSheet';
import SavedToast, { useToast } from '../components/shared/SavedToast';
import WidgetPreview from '../components/WidgetPreview';
import { useDailyVerses } from '../state/DailyVersesContext';
import { useReadChapters, TOTAL_BIBLE_CHAPTERS } from '../state/ReadChaptersContext';
import { useScriptureMemory } from '../state/ScriptureMemoryContext';
import { usePrayerBackgrounds } from '../state/PrayerBackgroundsContext';
import { useSheetPan, SheetBackdrop } from '../components/shared/sheetPan';
import { NotesTile } from '../components/ProfileTiles';
import FaithfulnessCard from '../components/profile/FaithfulnessCard';
import { getIdToken } from '../services/firebaseAuth';
import { deviceTimezone } from '../services/emailProfile';
import { EMAIL_WORKER_BASE } from '../constants/email';

// expo-web-browser is a JS-first Expo module that has shipped in every build
// since 1.5; the guarded require keeps an older dev client from crashing at
// import (services/* pattern) — without it the row simply reports an error.
let WebBrowser: { openBrowserAsync: (url: string, opts?: Record<string, unknown>) => Promise<unknown> } | null = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  WebBrowser = require('expo-web-browser');
} catch { /* row shows the error alert */ }
import type { TabScreenProps } from '../navigation/types';
import { tallyRender } from '../services/renderStorm';
import { scaleFont } from '../utils/iosTypeScale';

type FeatherIcon = keyof typeof Feather.glyphMap;

function SettingRow({ label, icon, danger, isLast, onPress }: {
  label: string;
  icon: FeatherIcon;
  danger?: boolean;
  isLast?: boolean;
  onPress?: () => void;
}) {
  const Wrapper: any = onPress ? TouchableOpacity : View;
  return (
    <Wrapper onPress={onPress} activeOpacity={0.7} style={[styles.settingRow, !isLast && styles.settingBorder]}>
      <View style={[styles.settingIcon, danger && styles.settingIconDanger]}>
        <Feather name={icon} size={18} color={danger ? '#C84444' : TXT} />
      </View>
      <Text style={[styles.settingLabel, danger && { color: '#C84444' }]}>{label}</Text>
      {!danger && <Feather name="chevron-right" size={18} color={TXTSUB} />}
    </Wrapper>
  );
}

// Settings → Email preferences: the preference centre is a WEB page served by
// the email Worker (owner 2026-09-05: no native screen, so a new preference
// never needs a release). Two hops so the Firebase ID token never rides in a
// URL: POST it in a header, get back a URL carrying a 10-minute code, open
// that in the in-app browser (the Worker swaps the code for her page).
function EmailPrefsRow() {
  const t = useT();
  const { lang } = useUILanguage();
  const [busy, setBusy] = useState(false);
  const open = async () => {
    if (busy) return;
    setBusy(true);
    try {
      if (!WebBrowser) throw new Error('NO_BROWSER');
      const idToken = await getIdToken();
      if (!idToken) throw new Error('NO_ID_TOKEN');
      const q = `l=${encodeURIComponent(lang)}&tz=${encodeURIComponent(deviceTimezone() ?? '')}`;
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), 12000);
      let url: string;
      try {
        const res = await fetch(`${EMAIL_WORKER_BASE}/email/prefs/link?${q}`, {
          method: 'POST', headers: { authorization: `Bearer ${idToken}` }, signal: ctl.signal,
        });
        if (!res.ok) throw new Error(`LINK_${res.status}`);
        url = String((await res.json() as { url?: string }).url ?? '');
      } finally {
        clearTimeout(timer);
      }
      if (!/^https:\/\//.test(url)) throw new Error('BAD_URL');
      await WebBrowser.openBrowserAsync(url, { presentationStyle: 'formSheet' });
    } catch {
      Alert.alert(t('profile.account.emailPrefs'), t('profile.account.emailPrefs.error'));
    } finally {
      setBusy(false);
    }
  };
  return <SettingRow icon="mail" label={t('profile.account.emailPrefs')} onPress={open} />;
}

// Reusable search field for the My-Notes / Bookmarks / Highlights / Saved-
// Verses sheets. Self-contained (no external state) — caller passes value
// and onChangeText. Shows an inline clear button when there's content.
function SheetSearch({ value, onChangeText, placeholder }: {
  value: string;
  onChangeText: (s: string) => void;
  placeholder: string;
}) {
  return (
    <View style={styles.searchWrap}>
      <Feather name="search" size={16} color={TXTSUB} />
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={TXTSUB}
        style={styles.searchField}
        returnKeyType="search"
        autoCorrect={false}
      />
      {value.length > 0 && (
        <TouchableOpacity onPress={() => onChangeText('')} hitSlop={10}>
          <Feather name="x-circle" size={18} color={TXTSUB} />
        </TouchableOpacity>
      )}
    </View>
  );
}

// Shown inside a sheet's ScrollView when the search query yields no matches.
function SheetSearchEmpty({ query }: { query: string }) {
  const t = useT();
  return (
    <View style={{ paddingTop: 36, alignItems: 'center' }}>
      <Feather name="search" size={22} color={TXTSUB} />
      <Text style={{ marginTop: 8, color: TXTSUB, fontSize: scaleFont(14) }}>
        {t('profile.sheet.noMatches', { query })}
      </Text>
    </View>
  );
}

// Three stat colors — Day Streak (rose), Days Read (lavender), Calendar (amber).
// Widget lives in its own banner card below the row.
const STAT_COLORS = [ROSE, LAV, '#F4B860'];

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

function dateKey(y: number, m: number, d: number) {
  return `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function formatNoteDate(iso: string, lang: UILanguageCode): string {
  try {
    return new Date(iso).toLocaleDateString(localeFor(lang), { month: 'short', day: 'numeric' });
  } catch { return ''; }
}
function formatNoteDateLong(iso: string, lang: UILanguageCode): string {
  try {
    return new Date(iso).toLocaleDateString(localeFor(lang), { year: 'numeric', month: 'long', day: 'numeric' });
  } catch { return ''; }
}
// The detail card wears the prayer photo of the slot she wrote in — the same
// pair the home hero rotates through, so it costs nothing new to fetch.
function noteSlot(iso: string): 'morning' | 'evening' {
  const h = new Date(iso).getHours();
  return Number.isFinite(h) && h < 15 ? 'morning' : 'evening';
}

// Swatch lookup hits the shared HL_COLORS table — was previously a
// hardcoded switch with hex codes copy-pasted from BibleScreen, which
// silently went stale every time the palette was tweaked. Sixth color
// added in highlightColors.ts → Profile picks it up automatically.
function highlightSwatch(name: string): string {
  return getHighlightColor(name)?.dot ?? '#999999';
}

function MonthGrid({ year, month, activeSet }: { year: number; month: number; activeSet: Set<string> }) {
  // Cell layout only depends on year/month — memoize so the loop doesn't
  // re-run every time the parent re-renders (e.g. when activeSet flips
  // for a different month). With 12 months in the calendar sheet this
  // saves ~12 × (firstDay + daysInMonth) push() calls per render.
  const cells = useMemo(() => {
    const firstDay = new Date(year, month, 1).getDay();   // 0=Sun
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const out: (number | null)[] = [];
    for (let i = 0; i < firstDay; i++) out.push(null);
    for (let d = 1; d <= daysInMonth; d++) out.push(d);
    while (out.length % 7 !== 0) out.push(null);
    return out;
  }, [year, month]);
  const today = new Date();
  return (
    <View style={{ marginBottom: 28 }}>
      <Text style={styles.calMonthTitle}>{MONTH_NAMES[month]} {year}</Text>
      <View style={styles.calWeekdayRow}>
        {WEEKDAYS.map((w, i) => (
          <Text key={i} style={styles.calWeekday}>{w}</Text>
        ))}
      </View>
      <View style={styles.calGrid}>
        {cells.map((d, i) => {
          if (d === null) return <View key={i} style={styles.calCell} />;
          const key = dateKey(year, month, d);
          const isActive = activeSet.has(key);
          const isToday = today.getFullYear() === year && today.getMonth() === month && today.getDate() === d;
          return (
            <View key={i} style={styles.calCell}>
              <View style={[
                styles.calDot,
                isActive && styles.calDotActive,
                isToday && styles.calDotToday,
              ]}>
                <Text style={[styles.calDay, isActive && { color: '#fff', fontWeight: '700' }]}>
                  {d}
                </Text>
              </View>
            </View>
          );
        })}
      </View>
    </View>
  );
}

// Pan gesture + animated translateY for swipe-down-to-dismiss on a sheet.
// Returns the gesture and the style to apply to the sheet's outer Animated.View.
// Resets translateY whenever `visible` flips on so a previously-dismissed sheet
// re-opens at its natural position.
// Off-screen distance the sheet starts/exits at. Larger than any sheet height
// so it's fully below the screen edge before sliding up.
function CalendarSheet({ activityDates, onClose }: { activityDates: Set<string>; onClose: () => void }) {
  const t = useT();
  const today = new Date();
  // Show current month and 11 previous months
  const months: { y: number; m: number }[] = [];
  for (let i = 0; i < 12; i++) {
    const d = new Date(today.getFullYear(), today.getMonth() - i, 1);
    months.push({ y: d.getFullYear(), m: d.getMonth() });
  }
  // Pull-down-to-dismiss — matches every other sheet on this screen. The
  // sheet was missing this and the user had no way to swipe it closed.
  const pan = useSheetPan(onClose, true);
  return (
    <View style={styles.pickerOverlay}>
      <SheetBackdrop onClose={onClose} />
      <GestureDetector gesture={pan.gesture}>
        <Animated.View style={[styles.pickerSheet, { maxHeight: '88%' }, pan.sheetStyle]}>
          <View style={styles.sheetHandle} />
          <Text style={[styles.pickerTitle, styles.calSheetTitle]}>{t('profile.stats.daysRead')} · {activityDates.size}</Text>
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 24 }}>
            {months.map(({ y, m }) => (
              <MonthGrid key={`${y}-${m}`} year={y} month={m} activeSet={activityDates} />
            ))}
          </ScrollView>
        </Animated.View>
      </GestureDetector>
    </View>
  );
}

export default function ProfileScreen({ navigation }: TabScreenProps<'profile'>) {
  // Ad-consent privacy options (EEA/UK): re-read on every focus, cheap.
  const [privacyRow, setPrivacyRow] = useState(false);
  useFocusEffect(React.useCallback(() => { setPrivacyRow(privacyOptionsRequired()); }, []));
  tallyRender('ProfileScreen');
  const insets = useSafeAreaInsets();
  // Subscribes directly to the ads-removed entitlement store so cold-start
  // hydration, purchases, and async restores update immediately without waiting
  // for a tab blur/refocus.
  const adsGone = useSyncExternalStore(subscribeAdsRemoved, areAdsRemoved);
  const { tasteActive, tasteRemainingMs, canClaimTaste } = usePremium();
  const tasteHoursLeft = Math.max(1, Math.ceil(tasteRemainingMs / 3_600_000));
  // Tab-entrance scroll-to-top — paired with the per-section <TabSection>
  // animations below so the user always lands at the top of the Profile tab
  // and the content lifts into place in waves on every focus.
  const mainScrollRef = useRef<ScrollView>(null);
  useTabFocusScrollReset(mainScrollRef);
  const { user, signOut, deleteAccount, updateProfile } = useAuth();
  const { verses: savedVerses, removeVerse } = useSavedVerses();
  const { dates: activityDates } = useActivity();
  const { totalComplete } = usePrayer();
  const { highlights: highlightMap, count: highlightsCount, removeHighlight } = useHighlights();
  const { bookmarks, count: bookmarksCount, removeBookmark } = useBookmarks();
  const { notes, removeNote } = useNotes();
  const { totalCheckIns } = useMoodCheckIn();
  const { earned, earnedCount } = useAchievements();
  const { chaptersRead, percent: bibleReadPercent } = useReadChapters();
  const { masteredCount: memoryMasteredCount, streak: memoryStreak } = useScriptureMemory();
  // Second prefetch channel: warm the badge-art cache on the first Profile
  // visit too (the badge wall lives here). Idempotent with the home-screen one.
  const { prefetchAll: prefetchBadges } = useBadges();
  useEffect(() => { prefetchBadges(); }, [prefetchBadges]);
  const { lang: uiLang } = useUILanguage();
  const t = useT();
  // Activity preview — the newest three things she did, from the same
  // timeline the ActivityLog screen lists day by day (state/activityTimeline).
  const { latest: activityLatest } = useActivityTimeline();
  // The widget section shows the REAL widget (owner 2026-08-16) — the same live
  // 4×2 preview AddWidgetScreen renders: same clock→segment rule, same verse,
  // same card art. A promo card sold the idea; the thing itself sells better.
  const { getVerse: getDailyVerse, todayDay: dailyToday } = useDailyVerses();
  const prayerBg = usePrayerBackgrounds();
  const widgetDemoSegment: 'morning' | 'evening' =
    new Date().getHours() >= 18 || new Date().getHours() < 4 ? 'evening' : 'morning';
  const widgetDemoVerse = getDailyVerse(dailyToday, widgetDemoSegment);
  const [showSignInSheet, setShowSignInSheet] = useState(false);
  const [showEditNameSheet, setShowEditNameSheet] = useState(false);
  const [showSavedSheet, setShowSavedSheet] = useState(false);
  const [showCalendarSheet, setShowCalendarSheet] = useState(false);
  const [showNotesSheet, setShowNotesSheet] = useState(false);
  const [showBookmarksSheet, setShowBookmarksSheet] = useState(false);
  const [showHighlightsSheet, setShowHighlightsSheet] = useState(false);
  const [showReflectionsSheet, setShowReflectionsSheet] = useState(false);
  // Register all 7 in-screen sheets with the prompt surface so root nudges and
  // iOS interstitials never paint on top of an open Profile sheet, and handle
  // Android hardware Back cleanly (when no child detail/editor sheet owns it).
  const anyProfileSheetOpen =
    showEditNameSheet || showSavedSheet || showCalendarSheet
    || showNotesSheet || showBookmarksSheet || showHighlightsSheet || showReflectionsSheet;
  useSheetSurface(anyProfileSheetOpen);
  // When non-null, the VerseNoteSheet opens in edit mode for this note.
  const [editingNote, setEditingNote] = useState<Note | null>(null);
  // Rows open the card first; Edit on the card opens the editor on top of it.
  // Kept as an id so the card re-renders with the live note after a save and
  // unmounts by itself once the note is gone.
  const [viewingNoteId, setViewingNoteId] = useState<string | null>(null);
  useEffect(() => {
    if (!anyProfileSheetOpen || editingNote || viewingNoteId) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (showEditNameSheet) setShowEditNameSheet(false);
      else if (showSavedSheet) setShowSavedSheet(false);
      else if (showCalendarSheet) setShowCalendarSheet(false);
      else if (showNotesSheet) setShowNotesSheet(false);
      else if (showBookmarksSheet) setShowBookmarksSheet(false);
      else if (showHighlightsSheet) setShowHighlightsSheet(false);
      else if (showReflectionsSheet) setShowReflectionsSheet(false);
      return true;
    });
    return () => sub.remove();
  }, [
    anyProfileSheetOpen, editingNote, viewingNoteId,
    showEditNameSheet, showSavedSheet, showCalendarSheet,
    showNotesSheet, showBookmarksSheet, showHighlightsSheet, showReflectionsSheet,
  ]);
  const { toast: savedToast, show: showSavedToast } = useToast();
  // Per-sheet search queries. Each sheet owns its own state so closing one
  // sheet doesn't carry the query into another. The filter is plain
  // case-insensitive substring matching via useMemo (further down).
  const [notesQuery, setNotesQuery] = useState('');
  const [bookmarksQuery, setBookmarksQuery] = useState('');
  const [highlightsQuery, setHighlightsQuery] = useState('');
  const [savedVersesQuery, setSavedVersesQuery] = useState('');
  const [versionToast, setVersionToast] = useState<string | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showToast = (msg: string, ms = 2000) => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setVersionToast(msg);
    toastTimerRef.current = setTimeout(() => setVersionToast(null), ms);
  };
  useEffect(() => () => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
  }, []);

  // Share the app — hand the Play Store link to the OS share sheet. A friend
  // who receives it (WhatsApp / iMessage / Telegram …) sees Google's official
  // store card — app icon, name, description pulled from the listing's Open
  // Graph tags — and tapping it opens Play to install. No link shortener or
  // hosting needed; the receiving chat app renders the card from the URL.
  // The localized message embeds the URL on its own line (the {url}
  // placeholder), which both iOS and Android detect as a link.
  const onShareApp = async () => {
    const PLAY_URL = 'https://play.google.com/store/apps/details?id=com.holy.bible.kjv.audio.prayer';
    try {
      await Share.share(
        { message: t('profile.shareApp.message', { url: PLAY_URL }) },
        { dialogTitle: t('profile.account.shareApp') },
      );
    } catch {
      showToast(t('error.couldNotShare'));
    }
  };

  const [editingName, setEditingName] = useState('');

  const STATS = [
    // First stat: lifetime count of fully-completed prayer days. Was
    // labeled "Day Streak" but the value is `totalComplete` (lifetime),
    // not the active consecutive run — relabeled "Days Prayed" so the
    // word matches the number.
    // FireFlame is absolutely-positioned so it floats above the in-flow
    // statIcon slot without pulling it. top: -5 = 5 px below the card's top
    // edge (= wrapper-top -5; wrapper sits at card.paddingVertical 10, so
    // flame ends up at card-top + 5 per user).
    { n: String(totalComplete),         label: t('profile.stats.daysPrayed'), render: (_c: string) => (
        <View style={{ position: 'absolute', top: -5, left: 0, right: 0, alignItems: 'center' }}>
          <FireFlame size={36.8} animated />
        </View>
      ) },

    { n: String(activityDates.size),    label: t('profile.stats.daysRead'),   render: (c: string) => <Ionicons name="book" size={25} color={c} /> },     // Feather → Ionicons filled (+25 % visual weight) + 22 → 25 (+15 %)
    { n: String(totalCheckIns),         label: t('profile.stats.calendar'),   render: (c: string) => <Ionicons name="calendar" size={25} color={c} /> }, // Feather → Ionicons filled (+25 % weight) + 22 → 25 (+15 %)
  ];

  const onStatTap = [
    () => navigation.navigate('Streak'),
    () => setShowCalendarSheet(true),
    () => navigation.navigate('MoodDashboard'),
  ];

  const topEarnedBadges = useMemo(
    () => ACHIEVEMENTS
      .filter(a => !!earned[a.id])
      .sort((a, b) => (earned[b.id]!.lastAwardedAt - earned[a.id]!.lastAwardedAt))
      .slice(0, 3),
    [earned],
  );
  const starterBadges = useMemo(
    () => (['prayer.first', 'scripture.first', 'plan.first'] as const)
      .map(id => ACHIEVEMENTS.find(a => a.id === id))
      .filter((a): a is typeof ACHIEVEMENTS[number] => !!a),
    [],
  );

  // Logged in → user's first initial (uppercase). Logged out → "H" for Herbible.
  const initials = user?.name?.trim().slice(0, 1).toUpperCase() || 'H';

  const openAvatarMenu = () => {
    if (!user) {
      setShowSignInSheet(true);
      return;
    }
    Alert.alert(t('profile.menu.title'), undefined, [
      { text: t('profile.menu.changePhoto'), onPress: pickPhoto },
      { text: t('profile.menu.editName'), onPress: () => { setEditingName(user.name); setShowEditNameSheet(true); } },
      { text: t('common.cancel'), style: 'cancel' },
    ]);
  };

  const pickPhoto = async () => {
    // Informational note before opening the picker. App Review 5.1.1(iv)
    // (rejection 2026-07-20): a pre-permission message must have NO exit /
    // delay button and its CTA must read "Continue"/"Next" — never "Allow".
    // So: ONE Continue button, not cancelable, always proceeds. (The picker
    // itself is the permissionless system Photo Picker / PHPicker; the
    // manifest deliberately ships without the READ_MEDIA_* family — Play
    // photo/video-permissions policy.)
    const explain = (): Promise<void> =>
      new Promise((resolve) => {
        Alert.alert(
          t('profile.photo.consent.title'),
          t('profile.photo.consent.body'),
          [{ text: t('common.continue'), onPress: () => resolve() }],
          { cancelable: false },
        );
      });

    // iOS: NO custom message at all — PHPicker is permissionless and App
    // Review 5.1.1(iv) treats any custom pre-photo-access message as suspect
    // (1.0(12) rejection), so the safest surface is none. Android keeps the
    // informational note (Play policy likes the transparency).
    if (Platform.OS !== 'ios') await explain();

    try {
      if (Platform.OS === 'android') suppressNextHotStart();
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.7,
      });
      if (!result.canceled && result.assets?.[0]?.uri) {
        updateProfile({ photoUri: result.assets[0].uri });
      }
    } catch {
      Alert.alert(t('error.couldNotSave'));
    }
  };

  const submitEditName = () => {
    const name = editingName.trim();
    if (!name) return;
    updateProfile({ name });
    setShowEditNameSheet(false);
  };

  // Keyboard lift for the ONE sheet on this screen with a text field. The app
  // runs edge-to-edge on Android, so the window does not resize for the IME and a
  // bottom-anchored sheet stays put: with autoFocus on, the field she is typing
  // in AND the rose Save button were both behind the keyboard, so she typed blind
  // into a sheet whose primary action she could not reach. Same listener
  // SignInSheet uses for the identical, user-reported bug.
  const [kbHeight, setKbHeight] = useState(0);
  useEffect(() => {
    const showEvt = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvt = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const onShow = Keyboard.addListener(showEvt, (e) => setKbHeight(e.endCoordinates?.height ?? 0));
    const onHide = Keyboard.addListener(hideEvt, () => setKbHeight(0));
    return () => { onShow.remove(); onHide.remove(); };
  }, []);

  // Swipe-down-to-dismiss for the Saved-verses sheet.
  const savedPan = useSheetPan(() => setShowSavedSheet(false), showSavedSheet);
  const notesPan = useSheetPan(() => setShowNotesSheet(false), showNotesSheet);
  const bookmarksPan = useSheetPan(() => setShowBookmarksSheet(false), showBookmarksSheet);
  const highlightsPan = useSheetPan(() => setShowHighlightsSheet(false), showHighlightsSheet);
  const reflectionsPan = useSheetPan(() => setShowReflectionsSheet(false), showReflectionsSheet);
  const editNamePan = useSheetPan(() => setShowEditNameSheet(false), showEditNameSheet);

  // Highlights are stored as { id → Highlight }; produce a sortable array for the sheet.
  const highlightList = useMemo(
    () => Object.values(highlightMap).sort((a, b) => b.savedAt.localeCompare(a.savedAt)),
    [highlightMap],
  );

  // Filtered views for each My-Notes sheet. Empty query → unfiltered.
  // Substring match is case-insensitive across the most-relevant text fields
  // for that sheet (see the test plan TC-N-007 spec).
  // Notes = the verse notes only; the prayer-flow reflections have their own
  // sheet (owner 2026-09-24: the two were mixed together here). Notes written
  // before `kind` existed have none and count as notes.
  const verseNotes = useMemo(() => notes.filter(n => n.kind !== 'reflection'), [notes]);
  const filteredNotes = useMemo(() => {
    const q = notesQuery.trim().toLowerCase();
    if (!q) return verseNotes;
    return verseNotes.filter(n =>
      n.text.toLowerCase().includes(q) ||
      (n.verseRef ?? '').toLowerCase().includes(q),
    );
  }, [verseNotes, notesQuery]);

  const filteredBookmarks = useMemo(() => {
    const q = bookmarksQuery.trim().toLowerCase();
    if (!q) return bookmarks;
    return bookmarks.filter(b =>
      b.bookTitle.toLowerCase().includes(q) ||
      String(b.chapter).includes(q),
    );
  }, [bookmarks, bookmarksQuery]);

  const filteredHighlights = useMemo(() => {
    const q = highlightsQuery.trim().toLowerCase();
    if (!q) return highlightList;
    return highlightList.filter(h =>
      h.text.toLowerCase().includes(q) ||
      h.bookTitle.toLowerCase().includes(q) ||
      String(h.chapter).includes(q),
    );
  }, [highlightList, highlightsQuery]);

  const filteredSavedVerses = useMemo(() => {
    const q = savedVersesQuery.trim().toLowerCase();
    if (!q) return savedVerses;
    return savedVerses.filter(v =>
      v.text.toLowerCase().includes(q) ||
      v.ref.toLowerCase().includes(q),
    );
  }, [savedVerses, savedVersesQuery]);

  // Reflections — `notes` filtered to the `kind === 'reflection'` subset.
  // The standalone ReflectionsScreen used to host this list; lifted in
  // here (2026-05-22 per user) so the My-Notes row's 5 tiles all open the
  // same slide-up sheet pattern instead of one routing to a separate
  // screen. No search field — reflections are typically long paragraphs
  // the user wrote themselves, scanning by date is fast enough.
  const reflections = useMemo(() => notes.filter(n => n.kind === 'reflection'), [notes]);
  const viewingNote = useMemo(() => notes.find(n => n.id === viewingNoteId) ?? null, [notes, viewingNoteId]);

  // Jump to a specific chapter in the Bible tab. We persist the target via the
  // last-read key, then navigate; BibleScreen's focus effect picks it up.
  const goToChapter = async (slug: string, ch: number) => {
    try {
      await AsyncStorage.setItem('bible:last-read', JSON.stringify({ bookSlug: slug, chapter: ch }));
    } catch {}
    navigation.navigate('Tabs', { screen: 'bible' });
  };

  return (
    <View style={{ flex: 1 }}>
    {versionToast && (
      <Animated.View
        entering={safeEntering(FadeIn.duration(200))}
        pointerEvents="none"
        style={[styles.versionToast, { top: insets.top + 12 }]}
      >
        <Feather name="check-circle" size={18} color="#fff" />
        <Text style={styles.versionToastText}>{versionToast}</Text>
      </Animated.View>
    )}
    <ScrollView
      ref={mainScrollRef}
      showsVerticalScrollIndicator={false}
      contentContainerStyle={[styles.scroll, { paddingTop: insets.top + 8 }]}
    >
      {/* Hidden once the ad-free entitlement is owned — the banner is the FIRST
          thing on this screen now, so leaving it up would sell a paying user
          something she already bought, every time she opens Profile. */}
      {!adsGone && (
      <>
      {/* Remove Ads — the screen's lead element. Moved above the identity hero
          (per user) so the paywall is the first thing on Profile rather than a
          card buried under the stats row: this is the only monetisation surface
          in the app, and it was previously below the fold on small phones.
          Layout follows the reference the user supplied — headline + button
          stacked on the left, artwork bleeding off the right edge. */}
      <TabSection delay={0}>
      <TouchableOpacity
        onPress={() => navigation.navigate('RemoveAds')}
        activeOpacity={0.9}
        style={styles.removeAdsBanner}
      >
        <LinearGradient
          colors={['#FFE3EC', '#FFC9DC']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.removeAdsInner}
        >
          <View style={styles.removeAdsCopy}>
            {/* maxFontSizeMultiplier: adjustsFontSizeToFit only shrinks to fit
                WIDTH, never height, so at accessibility font sizes the column
                would grow past the card and the CTA below it would be clipped. */}
            <Text
              style={styles.removeAdsHero}
              numberOfLines={2}
              adjustsFontSizeToFit
              minimumFontScale={0.8}
              maxFontSizeMultiplier={1.3}
            >
              {t('profile.removeAds.hero')}
            </Text>
            {/* Not a nested Touchable — the whole banner is already the tap
                target, and a button inside a button swallows presses on
                Android. pointerEvents="none" keeps it purely visual. */}
            <View style={styles.removeAdsBtn} pointerEvents="none">
              {/* de "Werbung entfernen" / fr "Sans publicités" overflow the pill
                  on a 320 dp screen; auto-fit rather than truncating a CTA. */}
              <Text
                style={styles.removeAdsBtnText}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.86}
                maxFontSizeMultiplier={1.3}
              >
                {t('profile.removeAds.title')}
              </Text>
            </View>
          </View>
          <Image
            source={require('../../assets/paywall/no-ads-crown.png')}
            style={styles.removeAdsArt}
            resizeMode="contain"
          />
        </LinearGradient>
      </TouchableOpacity>
      </TabSection>
      {canClaimTaste && !tasteActive && (
        <TabSection delay={15}>
          <TouchableOpacity
            onPress={() => navigation.navigate('RemoveAds', { source: 'profile' })}
            activeOpacity={0.85}
            style={styles.tasteGiftCard}
          >
            <View style={styles.tasteGiftIcon}>
              <Image source={REWARD_GIFT_CLAY} style={styles.tasteGiftImg} resizeMode="contain" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.tasteGiftTitle}>{t('paywall.taste.offerTitle')}</Text>
              <Text style={styles.tasteGiftSub} numberOfLines={2}>{t('paywall.taste.offerSub')}</Text>
            </View>
            <Feather name="chevron-right" size={18} color={ROSE} />
          </TouchableOpacity>
        </TabSection>
      )}
      {tasteActive && (
        <TabSection delay={15}>
          <TouchableOpacity
            onPress={() => navigation.navigate('RemoveAds', { source: 'profile' })}
            activeOpacity={0.85}
            style={styles.tasteActiveBanner}
          >
            <Feather name="clock" size={16} color={LAV} />
            <Text style={styles.tasteActiveText}>{t('paywall.taste.active', { hours: tasteHoursLeft })}</Text>
            <Feather name="chevron-right" size={16} color={LAV} />
          </TouchableOpacity>
        </TabSection>
      )}
      </>
      )}

      {/* Hero */}
      <TabSection delay={30}>
      <View style={styles.hero}>
        <TouchableOpacity style={styles.heroLeft} onPress={openAvatarMenu} activeOpacity={0.8}>
          <View>
            <AvatarImage uri={user?.photoUri} initials={initials} style={styles.avatar} textStyle={styles.avatarText} />
            {user && (
              <View style={styles.cameraBadge}>
                <Feather name="camera" size={14} color="#fff" />
              </View>
            )}
          </View>
          <View style={styles.heroMeta}>
            {user ? (
              <>
                <Text style={styles.name}>{user.name}</Text>
                <Text style={styles.email}>{user.email}</Text>
              </>
            ) : (
              <>
                <Text style={[styles.name, styles.welcomeText]}>{t('profile.welcome')}</Text>
                <Text style={styles.email}>{t('profile.welcomeSub')}</Text>
              </>
            )}
          </View>
        </TouchableOpacity>
        {!user && (
          <TouchableOpacity style={styles.loginBtn} onPress={() => setShowSignInSheet(true)} activeOpacity={0.85}>
            <Text style={styles.loginText}>{t('common.signIn')}</Text>
          </TouchableOpacity>
        )}
      </View>
      </TabSection>

      {/* Stats — Day Streak + Days Read share the row; Widget gets its own
          banner card below since "add to home screen" isn't a count and
          deserves richer affordances than a stat tile can give it. */}
      <TabSection delay={30}>{/* 90 → 30 — cuts the 7-section cascade tail from 550 ms to ~180 ms */}
      <View style={styles.statsRow}>
        {STATS.map((s, i) => (
          <TouchableOpacity key={i} onPress={onStatTap[i]} activeOpacity={0.85} style={{ flex: 1 }}>
            <Glass style={styles.statCard}>
              <View style={styles.statIcon}>{s.render(STAT_COLORS[i])}</View>
              <View style={styles.statBottomRow}>
                <Text style={styles.statNum} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>{s.n}</Text>
                <Text style={styles.statLabel} numberOfLines={2}>{s.label}</Text>
              </View>
            </Glass>
          </TouchableOpacity>
        ))}
      </View>
      </TabSection>

      {/* 66-Book Bible Reading Map + Scripture Memory quick entries (v1.8.0) */}
      <TabSection delay={60}>
        <TouchableOpacity
          onPress={() => navigation.navigate('BibleReadingMap')}
          activeOpacity={0.85}
          style={styles.readingMapCard}
        >
          <View style={styles.readingMapIcon}>
            <Image source={OPEN_BIBLE_CLAY} style={styles.readingMapImg} resizeMode="contain" />
          </View>
          <View style={{ flex: 1 }}>
            <View style={styles.readingMapTop}>
              <Text style={styles.readingMapTitle} numberOfLines={1}>{t('readingMap.title')}</Text>
              <Text style={styles.readingMapPct}>{bibleReadPercent}%</Text>
            </View>
            <AnimatedProgressBar
              pct={bibleReadPercent}
              prevPct={0}
              delay={140}
              duration={720}
              color={ROSE}
              trackColor="rgba(30,27,46,0.08)"
              height={6}
              shimmer
              style={{ marginBottom: 5 }}
            />
            <Text style={styles.readingMapSub} numberOfLines={1}>
              {t('readingMap.chaptersProgress', { read: chaptersRead, total: TOTAL_BIBLE_CHAPTERS })}
            </Text>
          </View>
          <Feather name="chevron-right" size={18} color={TXTSUB} />
        </TouchableOpacity>
      </TabSection>

      {/* Faith Achievement — preview up to 3 most-recent earned badges (or 3
          locked starter badges when earnedCount === 0 so new users can still
          discover the full 72-badge gallery) + a CTA into AchievementScreen. */}
      <TabSection delay={90}>{/* 270 → 90 */}
        <View style={[styles.sectionHeader, { marginTop: 20, marginBottom: 14 }]}>
          <Text style={styles.sectionTitle}>{t('profile.section.faithAchievement')}</Text>
          <TouchableOpacity onPress={() => navigation.navigate('Achievement')} hitSlop={8}>
            <Text style={[styles.seeAll, { color: ROSE }]}>{t('plan.seeAll')}</Text>
          </TouchableOpacity>
        </View>
        <TouchableOpacity
          onPress={() => navigation.navigate('Achievement')}
          activeOpacity={0.85}
          style={styles.achievementPreview}
        >
          {earnedCount > 0 ? (
            topEarnedBadges.map(a => (
              <View key={a.id} style={styles.achievementPreviewTile}>
                <BadgeIcon
                  id={a.id}
                  iconKey={a.iconKey}
                  rarity={a.rarity}
                  size={64}
                  count={earned[a.id]?.count || 1}
                />
              </View>
            ))
          ) : (
            starterBadges.map(a => (
              <View key={a.id} style={styles.achievementPreviewTile}>
                <BadgeIcon
                  id={a.id}
                  iconKey={a.iconKey}
                  rarity={a.rarity}
                  size={64}
                  locked
                />
              </View>
            ))
          )}
          <View style={styles.achievementPreviewMore}>
            <Text style={styles.achievementPreviewCount}>{earnedCount}</Text>
            <Text style={styles.achievementPreviewMoreLabel}>{t('profile.achievement.earnedLabel')}</Text>
          </View>
        </TouchableOpacity>
      </TabSection>

      {/* My Notes — five identical NotesTiles in one wrapping row. Row 1
          (Saved Verses / Highlight / Bookmarks) is the most-read-back
          content; row 2 (Notes / Reflections) is the user-authored
          content. They were previously rendered as quieter subsection
          lists, but the design now treats all five as the same kind of
          shortcut card — single visual rank, no nested headings. Each
          tile's `onPress` still routes to the relevant full-screen sheet
          or screen. */}
      <TabSection delay={120}>{/* 360 → 120 */}
      <Text style={[styles.sectionTitle, { marginTop: 28, marginBottom: 14 }]}>{t('profile.section.myNotes')}</Text>
      <View style={styles.notesRow}>
        <NotesTile label={t('profile.notes.tile.saved')}       icon="heart"          onPress={() => setShowSavedSheet(true)} />
        <NotesTile label={t('profile.notes.tile.highlight')}   icon="type"           onPress={() => setShowHighlightsSheet(true)} />
        <NotesTile label={t('profile.notes.tile.bookmarks')}   icon="bookmark"       onPress={() => setShowBookmarksSheet(true)} />
        <NotesTile label={t('profile.notes.tile.notes')}       icon="edit-2"         onPress={() => setShowNotesSheet(true)} />
        <NotesTile label={t('profile.notes.tile.reflections')} icon="message-square" onPress={() => setShowReflectionsSheet(true)} />
      </View>
      </TabSection>

      {/* God's Faithfulness — the most recently answered prayer, never a
          count (docs/handoff-prayer-journal.md §4.4). Its own section. */}
      <TabSection delay={130}>
      <FaithfulnessCard onOpen={(segment) => navigation.navigate('PrayerJournal', { segment, from: 'profile' })} />
      </TabSection>

      {/* Quiz. Two destinations rather than one tabbed screen: the puzzle
          collection already owns its own header chrome and its own deep link,
          and top tabs reached from a Profile row is two levels of navigation
          furniture for three items. The home-screen medal still lands on the
          puzzle — it is a MEDAL, it means art, and repointing it at a numbers
          dashboard would break a shipped affordance for nothing. */}
      <TabSection delay={140}>
      <Text style={[styles.sectionTitle, { marginTop: 28, marginBottom: 14 }]}>{t('profile.section.quiz')}</Text>
      <View style={styles.notesRow}>
        <NotesTile label={t('memory.profile.tile', { n: memoryMasteredCount })} icon="bookmark" onPress={() => navigation.navigate('ScriptureMemory', { source: 'today' })} />
        <NotesTile label={t('profile.quiz.tile.progress')} icon="bar-chart-2" onPress={() => navigation.navigate('QuizProgress')} />
        <NotesTile label={t('profile.quiz.tile.cards')}    icon="layers"      onPress={() => navigation.navigate('CardCollection')} />
        <NotesTile label={t('profile.quiz.tile.puzzle')}   icon="image"       onPress={() => navigation.navigate('PuzzleCollection')} />
      </View>
      {memoryStreak > 0 && (
        <Text style={styles.memoryStreakSub}>{t('memory.profile.streakSub', { n: memoryStreak, mastered: memoryMasteredCount })}</Text>
      )}
      </TabSection>

      {/* Widget section — BOTH Android (react-native-android-widget) and iOS
          (WidgetKit HerBibleVerseWidget, shipped v1.7.6). Shows the live 4×2
          preview matching today's verse & background; tapping opens AddWidget
          (one-tap pin on Android, clear Home/Lock Screen guide on iOS). */}
      <TabSection delay={150}>{/* 450 → 150 */}
      <Text style={[styles.sectionTitle, { marginTop: 28, marginBottom: 14 }]}>{t('profile.widget.sectionTitle')}</Text>
      <TouchableOpacity
        onPress={() => navigation.navigate('AddWidget')}
        activeOpacity={0.85}
        style={styles.widgetDemoWrap}
      >
        {/* pointerEvents none: the preview is one big tap target — nothing
            inside it (the Amen pill included) may swallow the touch. */}
        <View pointerEvents="none">
          <WidgetPreview
            size="4x2"
            width={Math.min(Dimensions.get('window').width - 48, 360)}
            body={widgetDemoVerse?.modernText}
            reference={widgetDemoVerse?.reference.full_reference}
            segment={widgetDemoSegment}
            bgSource={prayerBg.imageFor(widgetDemoSegment)}
          />
        </View>
      </TouchableOpacity>
      </TabSection>

      {/* Activity journey — badge earns, plan starts, puzzle pieces (owner
          2026-08-22). Directly ABOVE the Account/settings block per spec.
          Hidden until the log has at least one row — record-forward, so a
          fresh install (and every user until their first milestone) sees no
          empty shell. Section title lives inside JourneySection so a log
          whose every id resolves stale hides title and card together. */}
      {activityLatest.length > 0 && (
        <TabSection delay={165}>
          <JourneySection items={activityLatest} onSeeAll={() => navigation.navigate('ActivityLog')} />
        </TabSection>
      )}

      {/* Account — settings-style list of horizontal rows. */}
      <TabSection delay={180}>{/* 550 → 180 */}
      <Text style={[styles.sectionTitle, { marginTop: 28, marginBottom: 14 }]}>{t('profile.section.account')}</Text>
      <Glass style={styles.settingsCard}>
        <SettingRow icon="share-2"     label={t('profile.account.shareApp')}  onPress={onShareApp} />
        {/* Bible versions + daily overlay cards moved INTO Settings (owner
            2026-08-22), joining Notifications there — the Account card keeps
            only navigation and identity rows. */}
        <SettingRow icon="settings"      label={t('profile.account.settings')}     onPress={() => navigation.navigate('Settings')} />
        <SettingRow icon="message-circle" label={t('profile.account.helpCenter')} onPress={() => navigation.navigate('HelpCenter')} />
        <SettingRow icon="info"          label={t('profile.account.aboutUs')}     isLast={!privacyRow} onPress={() => navigation.navigate('AboutUs')} />
        {/* Google's EU consent policy: a way to revisit the ad-consent choice.
            Only while the UMP SDK says privacy options are REQUIRED (EEA/UK). */}
        {privacyRow && (
          <SettingRow icon="shield" label={t('profile.account.privacyOptions')} isLast onPress={() => { void showPrivacyOptionsForm(); }} />
        )}
      </Glass>

      {user && (
        <Glass style={[styles.settingsCard, { marginTop: 16 }]}>
          <EmailPrefsRow />
          <SettingRow icon="log-out" label={t('profile.signOut.row')} danger onPress={() => Alert.alert(t('profile.signOut.title'), t('profile.signOut.body'), [
            { text: t('profile.signOut.confirmCancel'), style: 'cancel' },
            { text: t('profile.signOut.confirmConfirm'), style: 'destructive', onPress: signOut },
          ])} />
          {/* In-app account deletion — required by Apple App Store Guideline
              5.1.1(v) for any app that offers account creation. */}
          <SettingRow icon="trash-2" label={t('profile.deleteAccount.row')} danger isLast onPress={() => Alert.alert(t('profile.deleteAccount.title'), t('profile.deleteAccount.body'), [
            { text: t('profile.deleteAccount.confirmCancel'), style: 'cancel' },
            { text: t('profile.deleteAccount.confirmConfirm'), style: 'destructive', onPress: async () => {
              try {
                await deleteAccount();
                showToast(t('profile.deleteAccount.done'), 2800);
              } catch (e: any) {
                const key = e?.message === 'REQUIRES_RECENT_LOGIN' ? 'profile.deleteAccount.reauth' : 'profile.deleteAccount.error';
                showToast(t(key), 2800);
              }
            } },
          ])} />
        </Glass>
      )}

      <View style={styles.versionFooter}>
        <Logo size={44} style={styles.versionLogo} />
        <Text style={styles.version}>{t('profile.version', { version: APP_VERSION })}</Text>
      </View>
      </TabSection>
      <View style={{ height: 23 }} />
    </ScrollView>

    {/* Sheets sit outside the ScrollView so they stay pinned to the screen. */}
    {showSignInSheet && (
      <SignInSheet
        inTab
        onClose={() => setShowSignInSheet(false)}
        onError={(msg) => showToast(msg, 2800)}
      />
    )}

    {viewingNote && (
      <NoteDetailSheet
        note={viewingNote}
        bg={prayerBg.imageFor(noteSlot(viewingNote.savedAt))}
        dateLabel={formatNoteDateLong(viewingNote.savedAt, uiLang)}
        onClose={() => setViewingNoteId(null)}
        onEdit={() => setEditingNote(viewingNote)}
        onDelete={() => { removeNote(viewingNote.id); setViewingNoteId(null); }}
      />
    )}

    {editingNote && (
      <VerseNoteSheet
        verseRef={editingNote.verseRef ?? ''}
        verseText={editingNote.verseText ?? ''}
        existingNote={editingNote}
        onClose={() => setEditingNote(null)}
        onSaved={() => showSavedToast(t('verseNote.toast.saved'))}
      />
    )}

      {showEditNameSheet && (
        <View style={[styles.pickerOverlay, kbHeight ? { paddingBottom: kbHeight } : null]}>
          <SheetBackdrop onClose={() => setShowEditNameSheet(false)} />
          <GestureDetector gesture={editNamePan.gesture}>
          <Animated.View style={[styles.pickerSheet, editNamePan.sheetStyle]}>
            <View style={styles.sheetHandle} />
            <Text style={styles.pickerTitle}>{t('profile.editName.title')}</Text>
            <TextInput
              value={editingName}
              onChangeText={setEditingName}
              placeholder={t('profile.editName.placeholder')}
              placeholderTextColor={TXTSUB}
              style={styles.signInInput}
              autoFocus
              autoCapitalize="words"
            />
            <TouchableOpacity onPress={submitEditName} style={[styles.signInBtn, { backgroundColor: ROSE }]}>
              <Text style={styles.signInBtnText}>{t('profile.editName.save')}</Text>
            </TouchableOpacity>
          </Animated.View>
          </GestureDetector>
        </View>
      )}

      {showSavedSheet && (
        <View style={styles.pickerOverlay}>
          <SheetBackdrop onClose={() => setShowSavedSheet(false)} />
          <GestureDetector gesture={savedPan.gesture}>
          <Animated.View style={[styles.pickerSheet, styles.savedSheet, savedPan.sheetStyle]}>
            <View style={styles.sheetHandle} />
            <Text style={styles.pickerTitle}>{t('profile.savedSheet.title', { n: savedVerses.length })}</Text>
            {savedVerses.length === 0 ? (
              <View style={styles.savedSheetEmpty}>
                <View style={styles.savedSheetEmptyIcon}>
                  <Feather name="heart" size={32} color={ROSE} />
                </View>
                <Text style={styles.savedSheetEmptyTitle}>{t('profile.saved.empty')}</Text>
                <Text style={styles.savedSheetEmptyHint}>{t('profile.saved.emptyHint')}</Text>
              </View>
            ) : (
              <>
                <SheetSearch
                  value={savedVersesQuery}
                  onChangeText={setSavedVersesQuery}
                  placeholder={t('profile.search.saved')}
                />
                <ScrollView showsVerticalScrollIndicator={false} style={styles.savedSheetScroll}>
                  {filteredSavedVerses.length === 0 ? (
                    <SheetSearchEmpty query={savedVersesQuery} />
                  ) : filteredSavedVerses.map(v => (
                    <View key={v.id} style={styles.savedSheetItem}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.savedSheetRef}>{v.ref}</Text>
                        <Text style={styles.savedSheetText}>{v.text}</Text>
                      </View>
                      <TouchableOpacity onPress={() => removeVerse(v.id)} hitSlop={10} style={{ paddingLeft: 8 }}>
                        <Feather name="trash-2" size={20} color={TXTSUB} />
                      </TouchableOpacity>
                    </View>
                  ))}
                </ScrollView>
              </>
            )}
          </Animated.View>
          </GestureDetector>
        </View>
      )}

      {showNotesSheet && (
        <View style={styles.pickerOverlay}>
          <SheetBackdrop onClose={() => setShowNotesSheet(false)} />
          <GestureDetector gesture={notesPan.gesture}>
          <Animated.View style={[styles.pickerSheet, styles.savedSheet, notesPan.sheetStyle]}>
            <View style={styles.sheetHandle} />
            <Text style={styles.pickerTitle}>{t('profile.notes.label', { n: verseNotes.length })}</Text>
            {verseNotes.length === 0 ? (
              <View style={styles.savedSheetEmpty}>
                <View style={styles.savedSheetEmptyIcon}>
                  <Feather name="edit-2" size={28} color={ROSE} />
                </View>
                <Text style={styles.savedSheetEmptyTitle}>{t('profile.notes.empty')}</Text>
                <Text style={styles.savedSheetEmptyHint}>{t('profile.notes.emptyHint', { note: t('profile.notes.wordLabel') })}</Text>
              </View>
            ) : (
              <>
                <SheetSearch
                  value={notesQuery}
                  onChangeText={setNotesQuery}
                  placeholder={t('profile.search.notes')}
                />
                <ScrollView showsVerticalScrollIndicator={false} style={styles.savedSheetScroll}>
                  {filteredNotes.length === 0 ? (
                    <SheetSearchEmpty query={notesQuery} />
                  ) : filteredNotes.map(n => (
                    <View key={n.id} style={styles.savedSheetItem}>
                      <TouchableOpacity
                        style={{ flex: 1 }}
                        onPress={() => setViewingNoteId(n.id)}
                        activeOpacity={0.7}
                      >
                        {n.verseRef && <Text style={styles.savedSheetRef}>{n.verseRef}</Text>}
                        {/* The VERSE she annotated, capped at 3 lines with an
                            ellipsis (per user): a reference alone made the list
                            unreadable — you had to open each note to remember
                            what it was about. Serif + muted so it reads as the
                            quoted scripture, with her own note below it in the
                            primary style. Only rendered when the note carries
                            verseText (older notes and free reflections don't). */}
                        {n.verseText ? (
                          <Text style={styles.noteVerseQuote} numberOfLines={3} ellipsizeMode="tail">
                            {n.verseText}
                          </Text>
                        ) : null}
                        <Text style={styles.savedSheetText}>{n.text}</Text>
                        <Text style={styles.metaSmall}>{formatNoteDate(n.savedAt, uiLang)}</Text>
                      </TouchableOpacity>
                      <TouchableOpacity onPress={() => removeNote(n.id)} hitSlop={10} style={{ paddingLeft: 8 }}>
                        <Feather name="trash-2" size={20} color={TXTSUB} />
                      </TouchableOpacity>
                    </View>
                  ))}
                </ScrollView>
              </>
            )}
          </Animated.View>
          </GestureDetector>
        </View>
      )}

      {showBookmarksSheet && (
        <View style={styles.pickerOverlay}>
          <SheetBackdrop onClose={() => setShowBookmarksSheet(false)} />
          <GestureDetector gesture={bookmarksPan.gesture}>
          <Animated.View style={[styles.pickerSheet, styles.savedSheet, bookmarksPan.sheetStyle]}>
            <View style={styles.sheetHandle} />
            <Text style={styles.pickerTitle}>{t('profile.bookmarks.label', { n: bookmarksCount })}</Text>
            {bookmarks.length === 0 ? (
              <View style={styles.savedSheetEmpty}>
                <View style={styles.savedSheetEmptyIcon}>
                  <Feather name="bookmark" size={28} color={ROSE} />
                </View>
                <Text style={styles.savedSheetEmptyTitle}>{t('profile.bookmarks.empty')}</Text>
                <Text style={styles.savedSheetEmptyHint}>
                  {t('profile.bookmarks.emptyHint')}
                </Text>
              </View>
            ) : (
              <>
                <SheetSearch
                  value={bookmarksQuery}
                  onChangeText={setBookmarksQuery}
                  placeholder={t('profile.search.bookmarks')}
                />
                <ScrollView showsVerticalScrollIndicator={false} style={styles.savedSheetScroll}>
                  {filteredBookmarks.length === 0 ? (
                    <SheetSearchEmpty query={bookmarksQuery} />
                  ) : filteredBookmarks.map(b => (
                    <View key={b.id} style={styles.savedSheetItem}>
                      <TouchableOpacity
                        style={{ flex: 1 }}
                        onPress={() => { setShowBookmarksSheet(false); goToChapter(b.bookSlug, b.chapter); }}
                        activeOpacity={0.85}
                      >
                        <Text style={styles.savedSheetText}>{b.bookTitle} {b.chapter}</Text>
                        <Text style={styles.metaSmall}>{formatNoteDate(b.savedAt, uiLang)}</Text>
                      </TouchableOpacity>
                      <TouchableOpacity onPress={() => removeBookmark(b.id)} hitSlop={10} style={{ paddingLeft: 8 }}>
                        <Feather name="trash-2" size={20} color={TXTSUB} />
                      </TouchableOpacity>
                    </View>
                  ))}
                </ScrollView>
              </>
            )}
          </Animated.View>
          </GestureDetector>
        </View>
      )}

      {showHighlightsSheet && (
        <View style={styles.pickerOverlay}>
          <SheetBackdrop onClose={() => setShowHighlightsSheet(false)} />
          <GestureDetector gesture={highlightsPan.gesture}>
          <Animated.View style={[styles.pickerSheet, styles.savedSheet, highlightsPan.sheetStyle]}>
            <View style={styles.sheetHandle} />
            <Text style={styles.pickerTitle}>{t('profile.highlights.label', { n: highlightsCount })}</Text>
            {highlightList.length === 0 ? (
              <View style={styles.savedSheetEmpty}>
                <View style={styles.savedSheetEmptyIcon}>
                  <Feather name="type" size={28} color={ROSE} />
                </View>
                <Text style={styles.savedSheetEmptyTitle}>{t('profile.highlights.empty')}</Text>
                <Text style={styles.savedSheetEmptyHint}>
                  {t('profile.highlights.emptyHint')}
                </Text>
              </View>
            ) : (
              <>
                <SheetSearch
                  value={highlightsQuery}
                  onChangeText={setHighlightsQuery}
                  placeholder={t('profile.search.highlights')}
                />
                <ScrollView showsVerticalScrollIndicator={false} style={styles.savedSheetScroll}>
                  {filteredHighlights.length === 0 ? (
                    <SheetSearchEmpty query={highlightsQuery} />
                  ) : filteredHighlights.map(h => (
                    <View key={h.id} style={styles.savedSheetItem}>
                      <View style={[styles.colorSwatch, { backgroundColor: highlightSwatch(h.color) }]} />
                      <TouchableOpacity
                        style={{ flex: 1 }}
                        onPress={() => { setShowHighlightsSheet(false); goToChapter(h.bookSlug, h.chapter); }}
                        activeOpacity={0.85}
                      >
                        <Text style={styles.savedSheetRef}>{h.bookTitle} {h.chapter}:{h.verse}</Text>
                        <Text style={styles.savedSheetText} numberOfLines={3}>{h.text}</Text>
                      </TouchableOpacity>
                      <TouchableOpacity onPress={() => removeHighlight(h.id)} hitSlop={10} style={{ paddingLeft: 8 }}>
                        <Feather name="trash-2" size={20} color={TXTSUB} />
                      </TouchableOpacity>
                    </View>
                  ))}
                </ScrollView>
              </>
            )}
          </Animated.View>
          </GestureDetector>
        </View>
      )}

      {showCalendarSheet && (
        <CalendarSheet
          activityDates={activityDates}
          onClose={() => setShowCalendarSheet(false)}
        />
      )}

      {showReflectionsSheet && (
        <View style={styles.pickerOverlay}>
          <SheetBackdrop onClose={() => setShowReflectionsSheet(false)} />
          <GestureDetector gesture={reflectionsPan.gesture}>
          <Animated.View style={[styles.pickerSheet, styles.savedSheet, reflectionsPan.sheetStyle]}>
            <View style={styles.sheetHandle} />
            <Text style={styles.pickerTitle}>{t('profile.reflectionsSheet.title', { n: reflections.length })}</Text>
            {reflections.length === 0 ? (
              <View style={styles.savedSheetEmpty}>
                <View style={styles.savedSheetEmptyIcon}>
                  <Feather name="message-square" size={28} color={ROSE} />
                </View>
                <Text style={styles.savedSheetEmptyTitle}>{t('reflections.empty.title')}</Text>
                <Text style={styles.savedSheetEmptyHint}>{t('reflections.empty.hint')}</Text>
              </View>
            ) : (
              <ScrollView showsVerticalScrollIndicator={false} style={styles.savedSheetScroll}>
                {reflections.map(r => (
                  <View key={r.id} style={styles.savedSheetItem}>
                    <TouchableOpacity
                      style={{ flex: 1 }}
                      onPress={() => setViewingNoteId(r.id)}
                      activeOpacity={0.7}
                    >
                      {r.verseRef && <Text style={styles.savedSheetRef}>{r.verseRef}</Text>}
                      {/* The verse she reflected on, above her words — same as the notes rows (owner 2026-09-24). */}
                      {r.verseText ? (
                        <Text style={styles.noteVerseQuote} numberOfLines={3} ellipsizeMode="tail">
                          {r.verseText}
                        </Text>
                      ) : null}
                      <Text style={styles.savedSheetText}>{r.text}</Text>
                      <Text style={styles.metaSmall}>{formatNoteDate(r.savedAt, uiLang)}</Text>
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => removeNote(r.id)} hitSlop={10} style={{ paddingLeft: 8 }}>
                      <Feather name="trash-2" size={20} color={TXTSUB} />
                    </TouchableOpacity>
                  </View>
                ))}
              </ScrollView>
            )}
          </Animated.View>
          </GestureDetector>
        </View>
      )}
      {/* Above the detail card's Edit button, which is where the save that
          triggers it happens. */}
      <SavedToast text={savedToast} bottom={insets.bottom + 132} />
    </View>
  );
}

const styles = StyleSheet.create({
  scroll: {
    paddingHorizontal: P,
    paddingTop: 0,
    paddingBottom: 28,
  },
  hero: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 9,                                                               // 18 → 14 → 9 (cumulative -9 px from baseline per user)
    paddingBottom: 24,
  },
  heroLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    flex: 1,
  },
  heroMeta: {
    flex: 1,
    minWidth: 0,
  },
  avatar: {
    width: 64.26,                                                                // 84 → 75.6 → 64.26 (-15 % per user)
    height: 64.26,
    borderRadius: 32.13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cameraBadge: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: ROSE,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2.5,
    borderColor: '#FBF7F6',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.18,
    shadowRadius: 4,
    elevation: 4,
  },
  avatarText: { fontSize: 26.78, fontWeight: '600', color: '#fff' },            // 35 → 31.5 → 26.78 (proportional to avatar -15 %)
  name: { fontSize: 26, fontWeight: '500', color: TXT, marginBottom: 3 },
  // "Welcome" — Lora bold, matches PrayerScreen.greetText size (24.77) per user.
  welcomeText: { fontSize: 24.77, fontFamily: FONTS.loraBold, fontWeight: '600' },
  email: { fontSize: 13.5, color: TXTSUB, fontFamily: FONTS.lato, letterSpacing: 0.4 },              // 15 → 13.5 (-10 %) + Lato per user
  loginBtn: {
    paddingHorizontal: 20,
    paddingVertical: 10.45,                                                      // 11 → 10.45 (-5 % height per user)
    borderRadius: 22,
    backgroundColor: ROSE,                                                       // solid rose fill (was outlined) per user
  },
  loginText: { fontSize: 15, fontWeight: '700', color: '#fff', letterSpacing: 0.3 },
  statsRow: {
    flexDirection: 'row',
    gap: 11,
    marginBottom: 14,
  },
  statCard: {
    flex: 1,
    height: 92,                                                                  // unified height across all 4 main Profile cards per user (statCard, achievementPreview, widgetBanner, removeAdsBanner)
    backgroundColor: '#FFFFFF',
    borderRadius: CARD_RADIUS,
    borderWidth: 0,
    paddingTop: 10,
    paddingBottom: 14,
    paddingHorizontal: 11,
    alignItems: 'stretch',
  },
  // Icon hugs the top center of the card; container height bumped to fit
  // the +15 % icons. marginBottom 0 per user — no gap between icon and the
  // number+label row below it.
  statIcon: { alignSelf: 'center', marginBottom: 0, height: 38, justifyContent: 'center' },
  // Bottom row splits 1 : 3 — number occupies the left 1/4 (right-aligned
  // inside that slot), label occupies the right 3/4 (left-aligned).
  statBottomRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginHorizontal: 4 },
  statNum: { flex: 1, fontSize: 22, fontWeight: '700', color: TXT, fontFamily: FONTS.latoBold, letterSpacing: 0.4, textAlign: 'right' },
  statLabel: { flex: 3, fontSize: 12.14, color: TXTSUB, fontFamily: FONTS.lato, letterSpacing: 0.4, textAlign: 'center', lineHeight: 15.18 },
  // The widget section is now the REAL 4×2 preview under a section title
  // (owner 2026-08-16) — the old pink promo-banner styles went with the card.
  widgetDemoWrap: { alignItems: 'center' },
  achievementPreview: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: CARD_RADIUS,
    height: 92,                                                                  // unified height per user — same as statCard / widgetBanner / removeAdsBanner
    paddingVertical: 14,
    paddingHorizontal: 12,
    marginBottom: 8,
    gap: 6,
  },
  achievementPreviewTile: { flex: 1, alignItems: 'center' },
  achievementPreviewMore: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
    // ~24 % of the card width on a typical 393-px phone (card content
    // area ≈ 335 px → 80 px ≈ 23.9 %). Was 56 (~17 %).
    minWidth: 80,
    borderLeftWidth: 1,
    borderLeftColor: 'rgba(30,27,46,0.06)',
    marginLeft: 4,
  },
  achievementPreviewCount: { fontSize: 22, fontWeight: '800', color: ROSE, lineHeight: 26, fontFamily: FONTS.latoBold, letterSpacing: 0.4 },
  // 11 → 12.1 (+10 % per spec).
  achievementPreviewMoreLabel: { fontSize: 12.1, color: TXTSUB, letterSpacing: 0.4, marginTop: 2, fontFamily: FONTS.lato },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    // Unified with sectionTitle below — every title block reads at the
    // same vertical rhythm whether it's wrapped in sectionHeader (with a
    // see-all link) or used standalone with an inline `marginBottom: 14`.
    marginBottom: 14,
  },
  // Unified section-title style — shared with PlanScreen.sectionLabel /
  // bigSectionLabel / catName so every section header on the app uses one
  // visual treatment: 20 / weight 600 / TXT, no uppercase, no letter-spacing.
  // Was 21 (-5 % per spec).
  // Mirrors PrayerScreen's sectionTitle (Continue Reading) 1:1 per user —
  // same Lora bold face, same 19.85 size, same weight. Every Profile
  // section header (Faith Achievement / My Notes / Learning Bible / Account)
  // reads with the home-screen heading voice.
  sectionTitle: { fontSize: 19.85, fontWeight: '600', color: TXT, fontFamily: FONTS.loraBold },
  seeAll: { fontSize: 16.94, fontWeight: '600', fontFamily: FONTS.latoBold, letterSpacing: 0.4 },   // mirrors PlanScreen.seeAll 1:1 (Explore "See all ›" links) per user
  notesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'flex-start',
    // Same gap on both axes — column gap matches the visual spacing of
    // the previous space-between layout (≈ 12 px on a 393-px screen),
    // and the row gap kicks in once tiles wrap to a second row (e.g.
    // My Notes' Reflections + Saved Verses sitting under Notes / Bookmarks
    // / Highlight). NotesTile keeps its 31 % width.
    columnGap: 12,
    rowGap: 12,
  },
  metaSmall: {
    fontSize: 12,
    color: TXTSUB,
    marginTop: 4,
  },
  colorSwatch: {
    width: 14,
    height: 14,
    borderRadius: 7,
    marginRight: 12,
    alignSelf: 'flex-start',
    marginTop: 6,
  },
  // Lead card. 92 → 129 (+40 % per user) — it no longer shares the unified
  // 92 px height with statCard / widgetBanner because it is deliberately the
  // heaviest element on the screen now, not a sibling of them.
  // minHeight, not height: at accessibility font scales the copy column grows,
  // and a fixed height with overflow:hidden silently guillotined the CTA.
  // Shadow lives HERE and clipping lives on the inner view — iOS drops a
  // view's own shadow when that same view sets overflow:'hidden', so the two
  // cannot share a node (Android's elevation was unaffected, which is exactly
  // how this kind of thing ships looking fine on one platform).
  removeAdsBanner: {
    marginBottom: 16,
    minHeight: 129,
    borderRadius: CARD_RADIUS,
  },
  removeAdsInner: {
    flex: 1,
    minHeight: 129,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: CARD_RADIUS,
    overflow: 'hidden',
    paddingLeft: 18,
    paddingRight: 12,
  },
  // Left column takes the remaining width so a long translation wraps instead
  // of pushing the artwork off-card (German and Spanish are ~1.6× English here).
  removeAdsCopy: { flex: 1, minWidth: 0, paddingRight: 8 },
  removeAdsHero: {
    fontFamily: FONTS.latoBold,
    fontWeight: '700',
    fontSize: 21,
    lineHeight: 26,
    letterSpacing: 0.2,
    color: '#8E2547',              // deep rose — readable on the pink wash
  },
  removeAdsBtn: {
    marginTop: 10,
    alignSelf: 'flex-start',
    backgroundColor: ROSE,
    borderRadius: BTN_RADIUS,
    paddingHorizontal: 18,
    paddingVertical: 9,
    maxWidth: '100%',
  },
  removeAdsBtnText: {
    color: '#FFFFFF',
    fontFamily: FONTS.latoBold,
    fontWeight: '700',
    fontSize: 14,
    letterSpacing: 0.3,
  },
  // Sized to the asset's real 0.791 aspect. The source was a 3:2 canvas whose
  // crown occupied a 1119x1415 island, so `contain` into a 138 square drew it
  // at ~67x85 and the negative margin bled nothing but transparent pixels. The
  // PNG is now cropped to its alpha bounds, so these numbers are the artwork.
  removeAdsArt: {
    width: 93,
    height: 118,
    flexShrink: 0,
  },
  settingsCard: {
    overflow: 'hidden',
    padding: 0,
  },
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 15,
    paddingHorizontal: 17,
    paddingVertical: 12.4,                                                       // 20 → 17.4 → 12.4 (-10 px row height per user — 5 px off each side)
  },
  settingBorder: {
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(30,27,46,0.05)',
  },
  settingIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: 'rgba(30,27,46,0.04)',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  settingIconDanger: {
    backgroundColor: 'rgba(216,82,82,0.10)',
  },
  settingLabel: { flex: 1, fontSize: 16.26, fontWeight: '500', color: TXT, fontFamily: FONTS.lato, letterSpacing: 0.4 },                                 // 17.12 → 16.26 (-5 % per user)
  pickerOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'transparent',
    justifyContent: 'flex-end',
    zIndex: 50,
  },
  versionToast: {
    position: 'absolute',
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: 24,
    backgroundColor: 'rgba(20,16,28,0.9)',
    zIndex: 200,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.18,
    shadowRadius: 12,
    elevation: 8,
  },
  versionToastText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '600',
    letterSpacing: 0.2,
  },
  pickerSheet: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingHorizontal: P,
    paddingTop: 14,
    paddingBottom: 36,
  },
  sheetHandle: {
    width: 50,                                                                  // 40 → 50 (+10 px per user)
    height: 4.5,                                                                // 5 → 4.5 (-10 % per user)
    borderRadius: 3,
    backgroundColor: 'rgba(30,27,46,0.16)',
    alignSelf: 'center',
    marginTop: -7,                                                              // -7 px from sheet top per user
  },
  pickerTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: TXT,
    marginBottom: 14,
    marginTop: 12,
  },
  signInInput: {
    backgroundColor: 'rgba(30,27,46,0.05)',
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 13,
    fontSize: 16,
    color: TXT,
    marginBottom: 12,
  },
  signInBtn: {
    paddingVertical: 14,
    borderRadius: BTN_RADIUS,
    alignItems: 'center',
    marginTop: 8,
  },
  signInBtnText: { color: '#fff', fontSize: 17.5, fontWeight: '700' },   // CTA size unified at 17.5 (was 16) — per user
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(30,27,46,0.05)',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: 10,
  },
  searchField: {
    flex: 1,
    fontSize: 15,
    color: TXT,
    padding: 0,
  },
  savedSheetItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(30,27,46,0.05)',
  },
  // Saved-verses sheet: 88 % proportional so it adapts to every screen size,
  // leaves a 12 % backdrop strip for tap-to-dismiss, and never bleeds into the
  // status bar / dynamic island.
  savedSheet: {
    height: '88%',
  },
  savedSheetScroll: {
    flex: 1,
  },
  savedSheetRef: {                       // +15% from savedRef.fontSize 12
    fontSize: 14,
    color: ROSE,
    fontWeight: '700',
    marginBottom: 5,
    letterSpacing: 0.5,
  },
  // Quoted scripture inside a note row — serif (matches the readers), muted,
  // tighter than the note itself so her own words stay the loudest thing.
  noteVerseQuote: {
    fontFamily: FONTS.merriweather,
    fontSize: 14.5,
    lineHeight: 22,
    color: TXTSUB,
    marginTop: 3,
    marginBottom: 5,
  },
  savedSheetText: {                      // +15% from savedText.fontSize 16
    fontSize: 18,
    color: 'rgba(30,27,46,0.72)',
    lineHeight: 28,
  },
  savedSheetEmpty: {
    paddingHorizontal: 20,
    paddingTop: 60,
    paddingBottom: 60,
    alignItems: 'center',
  },
  savedSheetEmptyIcon: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: `${ROSE}1A`,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 18,
  },
  savedSheetEmptyTitle: {                // +15% from 17
    fontSize: 20,
    fontWeight: '700',
    color: TXT,
    marginBottom: 10,
  },
  savedSheetEmptyHint: {                 // +15% from 14
    fontSize: 16,
    lineHeight: 24,
    color: TXTSUB,
    textAlign: 'center',
    paddingHorizontal: 12,
  },
  // Days-Read sheet title — mirrors PlanScreen.heading ("My Plans") per user.
  // Overrides pickerTitle's defaults (20 / 700 / no family).
  calSheetTitle: { fontSize: 25.31, fontWeight: '600', fontFamily: FONTS.loraBold, marginBottom: 19 },
  // Month title — same Lora 600 face but -20 % on font size per user.
  calMonthTitle: { fontSize: 20.25, fontWeight: '600', color: TXT, marginBottom: 17, fontFamily: FONTS.loraBold },
  calWeekdayRow: { flexDirection: 'row', marginBottom: 6 },
  calWeekday: { flex: 1, textAlign: 'center', fontSize: 13, color: TXTSUB, fontWeight: '600' },  // +15% from 11
  calGrid: { flexDirection: 'row', flexWrap: 'wrap' },
  calCell: { width: `${100 / 7}%`, alignItems: 'center', paddingVertical: 4 },
  calDot: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  calDotActive: { backgroundColor: ROSE },
  calDotToday: { borderWidth: 1.5, borderColor: ROSE },
  calDay: { fontSize: 15, color: TXT },                      // +15% from 13
  versionFooter: {
    alignItems: 'center',
    marginTop: 32,                                                              // 21 → 32 — logo needs more breathing room from the Sign-out card / About row above
  },
  versionLogo: { marginBottom: 8, opacity: 0.85 },
  version: {
    fontSize: 12,
    color: TXTSUB,
    textAlign: 'center',
    opacity: 0.7,
  },
  readingMapCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#FFFFFF',
    borderRadius: CARD_RADIUS,
    padding: 14,
    marginTop: 14,
    borderWidth: 1,
    borderColor: INK_06,
  },
  readingMapIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: ROSE_WASH,
    alignItems: 'center',
    justifyContent: 'center',
  },
  readingMapImg: { width: 32, height: 32 },
  readingMapTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  readingMapTitle: { fontSize: 15, fontFamily: FONTS.latoBold, fontWeight: '700', color: TXT },
  readingMapPct: { fontSize: 14, fontFamily: FONTS.latoBold, fontWeight: '700', color: ROSE },
  readingMapTrack: {
    height: 6,
    borderRadius: 3,
    backgroundColor: INK_06,
    overflow: 'hidden',
    marginBottom: 5,
  },
  readingMapFill: { height: '100%', borderRadius: 3, backgroundColor: ROSE },
  readingMapSub: { fontSize: 12.5, fontFamily: FONTS.lato, color: TXTSUB },
  memoryStreakSub: { fontSize: 12.5, fontFamily: FONTS.lato, color: TXTSUB, marginTop: 8 },
  tasteGiftCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#FFFFFF',
    borderRadius: CARD_RADIUS,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginTop: 10,
    borderWidth: 1.2,
    borderColor: `${ROSE}33`,
  },
  tasteGiftIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: ROSE_WASH,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tasteGiftImg: { width: 28, height: 32 },
  tasteGiftTitle: { fontSize: 14.5, fontFamily: FONTS.loraBold, fontWeight: '600', color: TXT },
  tasteGiftSub: { fontSize: 12.5, fontFamily: FONTS.lato, color: TXTSUB, marginTop: 2 },
  tasteActiveBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(134,107,192,0.12)',
    borderRadius: CARD_RADIUS,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginTop: 10,
  },
  tasteActiveText: { flex: 1, fontSize: 13, fontFamily: FONTS.latoBold, fontWeight: '700', color: LAV },

  // Language-switch confirm dialog — branded, centered card (replaces the OS Alert).
});
