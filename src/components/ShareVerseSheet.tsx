import React, { useEffect, useRef, useState } from 'react';
import {
  View, Text, TouchableOpacity, ScrollView, StyleSheet, ActivityIndicator, Alert, BackHandler, Linking, Platform, Image, useWindowDimensions,
  type ImageSourcePropType,
} from 'react-native';
import { useSheetSurface } from '../state/promptSurface';
import Feather from '@expo/vector-icons/Feather';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path, G } from 'react-native-svg';
import * as Sharing from 'expo-sharing';
import * as MediaLibrary from 'expo-media-library';
import * as ImagePicker from 'expo-image-picker';
import { ensureGalleryWriteAccess, showGalleryDenied } from '../services/cardShare';
import { suppressNextHotStart } from '../services/adFrequency';
import Constants from 'expo-constants';
import RNShare, { Social } from 'react-native-share';

// Inside Expo Go, Linking.canOpenURL is gated by Expo Go's own Info.plist /
// AndroidManifest — which doesn't declare fb / instagram / whatsapp schemes —
// so the check always returns false even when the apps are installed. We
// only run it in builds that include OUR plist + queries (dev clients, EAS,
// store builds), which is where it'll actually be correct.
const IS_EXPO_GO = Constants.executionEnvironment === 'storeClient';
// Entrance/exit travel. 800 is what the swipe-dismiss already animates to, so
// one number covers both directions on every screen size.
const SHEET_TRAVEL = 800;
import ViewShot, { captureRef } from 'react-native-view-shot';
import Animated, { FadeIn, Easing } from 'react-native-reanimated';
import { safeEntering } from '../utils/safeEntering';
import { GestureDetector, Gesture } from 'react-native-gesture-handler';
import { useSharedValue, useAnimatedStyle, withTiming, runOnJS } from 'react-native-reanimated';
import VerseCardArt from './VerseCardArt';
import {
  FORMAT_ORDER, SHARE_ART, SHARE_JESUS_ART, SHARE_JESUS_PAGE_COUNT, SHARE_JESUS_PAGE_SIZE,
  VERSE_FORMATS, findShareJesusArt, fitCard, shareCaptureDimensions, shareJesusArtUrlFor,
  type ShareLayoutMode, type VerseFormat,
} from '../constants/shareBackgrounds';
import { ROSE, TXT, TXTSUB, P, FONTS } from '../constants/theme';
import { useShare } from '../state/ShareContext';
import { logEvent } from '../services/firebase';
import { useT } from '../i18n/useT';

const FORMAT_LABEL_KEYS: Record<VerseFormat, string> = {
  square: 'shareVerse.format.square',
  portrait: 'shareVerse.format.portrait',
  story: 'shareVerse.format.story',
  wallpaper: 'shareVerse.format.wallpaper',
};

interface Props {
  reference: string;
  text: string;
  onClose: () => void;
  // Today's prayer photo — the sheet's default background when present, so
  // the card opens looking like the verse she just read. Without it the
  // first bundled scene is the default.
  bgSource?: ImageSourcePropType;
}

// The card studio (owner 2026-10-02, after the competitor's "Share Verse"
// page): one live preview of the chosen size, the background grid under it —
// her own photo first, then today's prayer photo, then the bundled scenes —
// and the share row. Two tile keys are reserved; the art ids are the rest.
const PHOTO = 'photo';
const TODAY = 'today';
const GRID_COLS = 4;
const GRID_GAP = 8;
// Everything in the sheet except the preview and the grid, in points (handle,
// title, subtitle, chips, tab bar, share row, paddings, gap above sheet, +5 %
// iOS type). The preview takes what the window has left, within these bounds.
const FIXED_CHROME_H = 328;
const PREVIEW_MIN_H = 136;
const PREVIEW_MAX_H = 340;
// The Android photo picker is informational-noted once per process (Play
// likes the transparency; iOS shows nothing — App Review 5.1.1(iv), see
// ProfileScreen.pickPhoto). A second pick in the same session skips it.
let photoNoteShown = false;

type AppKey = 'facebook' | 'whatsapp' | 'instagram';

// JPEG @ q=0.8 caps a 1080×1920 capture at ~800 KB and a 1080×1080 capture
// at ~400 KB — well under the user's 1.5 MB ceiling for every format.
// PNG previously hit 3–5 MB on photo-backed cards, which is what made the
// system share sheet drop on weaker phones. Re-encoding as JPG also
// matches what social apps re-encode to anyway.
const CAPTURE_QUALITY = 0.8;
const CAPTURE_FORMAT = 'jpg' as const;
const CAPTURE_MIME = 'image/jpeg';

// URL scheme + store deep links for each target app. The scheme is what we
// hand to `Linking.canOpenURL` to detect installation; the store URLs are
// the install prompt fallbacks (https links work on both stores even without
// the native app installed).
const APP_CONFIG: Record<AppKey, { label: string; scheme: string; iosStore: string; playStore: string }> = {
  facebook: {
    label: 'Facebook',
    scheme: 'fb://',
    iosStore: 'https://apps.apple.com/app/id284882215',
    playStore: 'https://play.google.com/store/apps/details?id=com.facebook.katana',
  },
  whatsapp: {
    label: 'WhatsApp',
    scheme: 'whatsapp://send',
    iosStore: 'https://apps.apple.com/app/id310633997',
    playStore: 'https://play.google.com/store/apps/details?id=com.whatsapp',
  },
  instagram: {
    label: 'Instagram',
    scheme: 'instagram://app',
    iosStore: 'https://apps.apple.com/app/id389801252',
    playStore: 'https://play.google.com/store/apps/details?id=com.instagram.android',
  },
};

export default function ShareVerseSheet({ reference, text, onClose, bgSource }: Props) {
  // These sheets live INSIDE their screen, but the root-mounted nudges are later
  // siblings of the navigator — so a nudge's zIndex 60 beats this sheet's 200 and
  // would land on top, orphaning it behind a second scrim. Claiming the surface
  // holds every blocking prompt back for as long as this is mounted.
  useSheetSurface(true);
  const { recordShare } = useShare();
  const insets = useSafeAreaInsets();
  const { width: winW, height: winH } = useWindowDimensions();
  const t = useT();
  const [selected, setSelected] = useState<VerseFormat>('square');
  const [busy, setBusy] = useState(false);
  const [bgTab, setBgTab] = useState<'scenic' | 'jesus'>('scenic');
  const [jesusPage, setJesusPage] = useState(0);
  const [bgKey, setBgKey] = useState<string>(bgSource ? TODAY : SHARE_ART[0].id);
  // Her own photo: the picker's cache-file URI, held for this sheet only —
  // never persisted (a sandbox path is worthless after an update, Pattern W).
  const [photoUri, setPhotoUri] = useState<string | null>(null);

  const selectedJesus = findShareJesusArt(bgKey);
  const cardLayout: ShareLayoutMode = selectedJesus ? selectedJesus.mode : 'scenic';
  const cardBg: ImageSourcePropType | undefined =
    selectedJesus ? { uri: shareJesusArtUrlFor(selectedJesus, selected) }
    : bgKey === TODAY ? bgSource
    : bgKey === PHOTO ? (photoUri ? { uri: photoUri } : undefined)
    : SHARE_ART.find(a => a.id === bgKey)?.source;

  const jesusPageItems = SHARE_JESUS_ART.slice(
    jesusPage * SHARE_JESUS_PAGE_SIZE,
    (jesusPage + 1) * SHARE_JESUS_PAGE_SIZE,
  );

  // Warm the visible Jesus art page thumbnails when entering the tab or flipping pages.
  useEffect(() => {
    if (bgTab !== 'jesus') return;
    const start = jesusPage * SHARE_JESUS_PAGE_SIZE;
    SHARE_JESUS_ART.slice(start, start + SHARE_JESUS_PAGE_SIZE).forEach(a => {
      Image.prefetch(a.thumbUrl).catch(() => {});
    });
  }, [bgTab, jesusPage]);

  // The sheet is sized from the window so it never scrolls: the preview takes
  // what is left after the fixed chrome and the two grid rows (SE: ~140 pt,
  // a 390-pt phone: ~300, Pro Max: the 360 cap).
  const innerW = winW - 2 * (P + 4);
  const tileW = Math.floor((innerW - (GRID_COLS - 1) * GRID_GAP) / GRID_COLS);
  const gridH = 2 * tileW + GRID_GAP;
  const previewH = Math.max(PREVIEW_MIN_H, Math.min(PREVIEW_MAX_H, winH - insets.top - insets.bottom - FIXED_CHROME_H - gridH));
  const preview = fitCard(selected, innerW, previewH);

  // ONE off-screen canvas — the selected size with the chosen background —
  // remounted per combination (`canvasKey`). Three permanent canvases used to
  // sit here; with a 12 MP photo of hers that is three full decodes. The
  // capture waits until this canvas's backdrop has loaded (onBgLoadEnd stamps
  // the key), bounded, so a tap right after a change never ships a blank card.
  const canvasKey = `${selected}|${bgKey}|${photoUri ?? ''}`;
  const canvasRef = useRef<ViewShot | null>(null);
  const readyKeyRef = useRef<string>('');
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);
  const waitForCanvas = async () => {
    if (!cardBg) return;
    for (let i = 0; i < 60 && mountedRef.current && readyKeyRef.current !== canvasKey; i += 1) {
      await new Promise(r => setTimeout(r, 50));
    }
  };

  // ONE shared value drives the entrance AND the swipe-down dismiss.
  //
  // This used to be `entering={safeEntering(SlideInDown)}` on the sheet plus
  // `entering={safeEntering(FadeIn)}` on the backdrop — inside an RN <Modal>, which is the
  // pattern this repo has banned twice (dev-guide §3): layout animations do not
  // reliably run in a Modal on the new architecture. When one dropped, the root
  // below was an alpha-1 colourless absolute-fill with the sheet 800px off-screen
  // and the dismiss target inside an opacity-0 subtree — i.e. a screen-wide
  // INVISIBLE touch shield in its own native window, with no way out but
  // relaunching. CommentsSheet was converted for exactly this reason; this sheet
  // was missed.
  const dragY = useSharedValue(SHEET_TRAVEL);
  const backdropO = useSharedValue(0);
  const closing = useSharedValue(false);
  useEffect(() => {
    closing.value = false;
    backdropO.value = withTiming(1, { duration: 180 });
    dragY.value = withTiming(0, { duration: 360, easing: Easing.out(Easing.cubic) });
    // Watchdog: a dropped timing on a saturated UI thread snaps into place
    // instead of leaving the sheet off-screen, while never fighting a swipe-down dismiss.
    const wd = setTimeout(() => { if (!closing.value) { backdropO.value = 1; dragY.value = 0; } }, 900);
    return () => clearTimeout(wd);
  }, [backdropO, dragY, closing]);
  // Handle Android hardware Back when mounted inline (AffirmationsScreen,
  // PastVersesScreen) instead of popping the parent screen underneath.
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onCloseRef.current();
      return true;
    });
    return () => sub.remove();
  }, []);
  const backdropStyle = useAnimatedStyle(() => ({ opacity: backdropO.value }));
  const pan = Gesture.Pan()
    .activeOffsetY(12)
    .failOffsetX([-12, 12])
    .onUpdate(e => { 'worklet'; if (e.translationY > 0) dragY.value = e.translationY; })
    .onEnd(e => {
      'worklet';
      if (e.translationY > 120 || e.velocityY > 800) {
        closing.value = true;
        dragY.value = withTiming(800, { duration: 280 }, f => { if (f) runOnJS(onClose)(); });
      } else {
        dragY.value = withTiming(0, { duration: 240 });
      }
    });
  const sheetStyle = useAnimatedStyle(() => ({ transform: [{ translateY: dragY.value }] }));

  const promptInstall = (app: AppKey) => {
    const cfg = APP_CONFIG[app];
    // Brand names ("Facebook", "WhatsApp", "Instagram") stay inline as the
    // {app} interpolation — they're proper nouns and the catalog context
    // explicitly says to keep them untranslated.
    Alert.alert(
      t('shareVerse.install.title', { app: cfg.label }),
      t('shareVerse.install.body', { app: cfg.label }),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('shareVerse.install.getApp'),
          onPress: () => {
            if (Platform.OS === 'android') suppressNextHotStart();
            const url = Platform.OS === 'ios' ? cfg.iosStore : cfg.playStore;
            Linking.openURL(url).catch(() => {});
          },
        },
      ],
    );
  };

  // Toast for confirmations like "Saved to Photos" without taking over the
  // sheet with an Alert dialog.
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showToast = (msg: string) => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast(msg);
    toastTimer.current = setTimeout(() => setToast(null), 1600);
  };
  useEffect(() => () => { if (toastTimer.current) clearTimeout(toastTimer.current); }, []);

  // Her own photo behind the verse. The system picker (PHPicker / the Android
  // photo picker) is permissionless: no READ_MEDIA_* — the manifest blocks
  // them, Play's photo & video policy — and no prompt on iOS. The picked
  // file is the picker's own cache copy; nothing of hers is read beyond it.
  const pickPhoto = async () => {
    if (busy) return;
    if (Platform.OS === 'android' && !photoNoteShown) {
      photoNoteShown = true;
      await new Promise<void>(resolve => {
        Alert.alert(
          t('shareVerse.photo.consent.title'),
          t('shareVerse.photo.consent.body'),
          [{ text: t('common.continue'), onPress: () => resolve() }],
          { cancelable: false },
        );
      });
    }
    // On Android the picker is another activity: the app backgrounds while
    // she browses, and a ≥ 15 s browse would otherwise earn the hot-start
    // interstitial on her way back to this very sheet. iOS presents PHPicker
    // in-process — no background episode, so no suppression to spend there.
    if (Platform.OS === 'android') suppressNextHotStart();
    try {
      const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.85, exif: false });
      if (!mountedRef.current) return;
      const uri = r.canceled ? null : r.assets?.[0]?.uri;
      if (!uri) return;
      setPhotoUri(uri);
      setBgKey(PHOTO);
      logEvent('share_bg_photo');
    } catch {
      Alert.alert(t('shareVerse.photo.failed'));
    }
  };

  // Capture the selected format as a tmp JPG pinned to EXACT export pixel
  // dimensions (1080x1080 / 1080x1620 / 1080x1920 / 1080x2340), so 3x Retina
  // and high-DPI Android phones never export bloated 3240px+ bitmaps.
  const captureCard = async (): Promise<string> => {
    await waitForCanvas();
    const node = canvasRef.current;
    if (!node) throw new Error('Card not ready');
    const dims = shareCaptureDimensions(selected);
    const uri = await captureRef(node, {
      format: CAPTURE_FORMAT,
      quality: CAPTURE_QUALITY,
      result: 'tmpfile',
      width: dims.width,
      height: dims.height,
    });
    return uri.startsWith('file://') ? uri : `file://${uri}`;
  };
  const shareParams = (method: string) => ({ content_type: 'verse', item_id: reference, method, format: selected, bg: bgKey });

  // Per-app share. On ANDROID react-native-share's `shareSingle` genuinely
  // attaches the image (ACTION_SEND + content:// stream + explicit package) and
  // both apps receive it — verified in its Java sources. On iOS its native code
  // is a minefield, and both shipped bugs came from it (versions cited: 12.3.1):
  //   • WhatsAppShare.m bails out with a bare `return` — no resolve, NO REJECT —
  //     when `message` is missing. Our await never settled, `busy` stayed true
  //     forever, and the whole sheet froze: the reported "WhatsApp hangs".
  //   • RNShare.mm's isImageMimeType() only recognises `data:image` URLs, so a
  //     file:// capture skips the save-to-Photos path entirely and lands in
  //     InstagramShare.m's shareSingle, which pastes the FILE PATH into
  //     instagram://library?LocalIdentifier=<...>. Instagram matches nothing and
  //     opens the camera roll's LATEST photo — the reported wrong-image bug —
  //     while the promise resolves(true), so we even logged it as a success.
  // Hence the platform forks below, and the timeout guard around every
  // shareSingle call: its job is the guarantee that `busy` ALWAYS clears.
  // Narrow the Social type to the non-Story variants — Facebook/Instagram
  // Stories require an `appId` in their options shape, which we don't
  // pass; pinning to the base trio lets TS pick `BaseShareSingleOptions`.
  type BaseSocial = Exclude<Social, Social.FacebookStories | Social.InstagramStories>;
  const SOCIAL_MAP: Record<AppKey, BaseSocial> = {
    facebook:  Social.Facebook,
    whatsapp:  Social.Whatsapp,
    instagram: Social.Instagram,
  };

  // A timed-out share is treated exactly like a cancel — no alert, no
  // auto-fallback — because the target app may genuinely have opened and a
  // system sheet popping up when she returns would read as a glitch.
  const shareSingleGuarded = async (opts: Parameters<typeof RNShare.shareSingle>[0]): Promise<boolean> => {
    if (Platform.OS === 'android') suppressNextHotStart();
    let tm: ReturnType<typeof setTimeout> | null = null;
    try {
      const single = RNShare.shareSingle(opts);
      // The race can move on at the deadline; the loser must never surface as
      // an unhandled rejection minutes later.
      single.catch(() => {});
      const result = await Promise.race([
        single,
        new Promise<'timeout'>(res => { tm = setTimeout(() => res('timeout'), 12_000); }),
      ]);
      return result !== 'timeout';
    } finally { if (tm) clearTimeout(tm); }
  };

  // Instagram gets a second step (owner 2026-08-17, after the competitor's
  // share sheet): Feed or Story. The competitor gets that bubble for free from
  // Samsung's SYSTEM share sheet (Instagram declares several receiving
  // activities and the system disambiguates); our sheet targets the package
  // directly, so we present the choice ourselves. No Reels option on purpose:
  // the official ADD_TO_REEL channel is video-only — a static verse card would
  // land in an empty Reels camera, which reads as a broken button.
  const [igPicker, setIgPicker] = useState(false);

  const openInstagramPicker = async () => {
    if (busy) return;
    if (!IS_EXPO_GO) {
      let installed = false;
      try { installed = await Linking.canOpenURL(APP_CONFIG.instagram.scheme); } catch { installed = false; }
      if (!installed) { promptInstall('instagram'); return; }
    }
    setIgPicker(true);
  };

  // Meta App ID (docs/ad-unit-ids.md) — Instagram Stories' share channel wants
  // it as `source_application` attribution on both platforms. Already public in
  // the shipped binary via the Audience Network placements, so no new exposure.
  const META_APP_ID = '1020655230368479';

  const shareInstagram = async (target: 'feed' | 'stories') => {
    setIgPicker(false);
    if (busy) return;
    setBusy(true);
    try {
      const url = await captureCard();
      if (target === 'stories') {
        // Official story composer channel (ADD_TO_STORY on Android, the
        // pasteboard + instagram-stories:// flow on iOS — the scheme is already
        // in LSApplicationQueriesSchemes). Full-bleed card as the background.
        const done = await shareSingleGuarded({
          social: Social.InstagramStories,
          appId: META_APP_ID,
          backgroundImage: url,
        });
        if (!done) return;                     // timed out — treat as a cancel
      } else if (Platform.OS === 'ios') {
        // Feed on iOS: the library deep link needs the photo ALREADY in the
        // camera roll (see shareSelected's block comment for the 12.3.1 trap).
        await MediaLibrary.saveToLibraryAsync(url);
        await Linking.openURL('instagram://library');
      } else {
        const done = await shareSingleGuarded({ url, type: CAPTURE_MIME, social: SOCIAL_MAP.instagram });
        if (!done) return;
      }
      recordShare();
      logEvent('share', shareParams(target === 'stories' ? 'instagram_stories' : 'instagram'));
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (/cancel|dismiss|did not share/i.test(msg)) return;
      // Same last resort as shareSelected: the system sheet still gets her there.
      try {
        const url = await captureCard();
        if (Platform.OS === 'android') suppressNextHotStart();
        await Sharing.shareAsync(url, { mimeType: CAPTURE_MIME, dialogTitle: t('shareVerse.appShare.dialogTitle', { app: APP_CONFIG.instagram.label }) });
        recordShare();
        logEvent('share', shareParams('instagram'));
      } catch {
        Alert.alert(t('error.couldNotShare'), msg);
      }
    } finally {
      if (mountedRef.current) setBusy(false);
    }
  };

  const shareSelected = async (app: AppKey) => {
    if (busy) return;
    const cfg = APP_CONFIG[app];

    // Detect installation before we capture — saves rendering work when
    // the user is just going to be redirected to the store. Skipped in
    // Expo Go (whose plist doesn't declare these schemes, so canOpenURL
    // always lies).
    if (!IS_EXPO_GO) {
      let installed = false;
      try { installed = await Linking.canOpenURL(cfg.scheme); } catch { installed = false; }
      if (!installed) { promptInstall(app); return; }
    }

    setBusy(true);
    try {
      const url = await captureCard();
      if (Platform.OS === 'ios' && app === 'instagram') {
        // The flow Instagram's library deep link actually supports: the photo
        // must ALREADY be in the camera roll. Save the card first — the same
        // add-only, Play-policy-safe call downloadCard uses (iOS prompts with
        // NSPhotoLibraryAddUsageDescription) — then open the library composer,
        // where newest-first now means the card she just made. A denied
        // permission or a failed openURL throws into the catch below and falls
        // back to the system share sheet.
        await MediaLibrary.saveToLibraryAsync(url);
        await Linking.openURL('instagram://library');
      } else {
        const done = await shareSingleGuarded({
          url,
          type: CAPTURE_MIME,
          social: SOCIAL_MAP[app],
          // iOS WhatsApp only: an empty message satisfies WhatsAppShare.m's
          // silent `message` gate (see the block comment above) and routes it
          // to the image path — UIDocumentInteractionController with UTI
          // net.whatsapp.image, which presents the "Open in WhatsApp" hand-off
          // with the CARD attached. Not sent on Android, where a message would
          // ride along as a pointless empty caption extra.
          ...(Platform.OS === 'ios' && app === 'whatsapp' ? { message: '' } : null),
        });
        if (!done) return;                     // timed out — treat as a cancel
      }
      recordShare();
      logEvent('share', shareParams(app));
    } catch (e) {
      // react-native-share emits a generic "User did not share" on cancel,
      // which isn't an error worth alerting about.
      const msg = e instanceof Error ? e.message : String(e);
      if (/cancel|dismiss|did not share/i.test(msg)) return;
      // App-specific failures (e.g. Facebook's app rejects raw image
      // intents) — fall back to the system share sheet so the user can
      // still pick a destination.
      try {
        const url = await captureCard();
        if (Platform.OS === 'android') suppressNextHotStart();
        await Sharing.shareAsync(url, { mimeType: CAPTURE_MIME, dialogTitle: t('shareVerse.appShare.dialogTitle', { app: cfg.label }) });
        recordShare();
        logEvent('share', shareParams(app));
      } catch {
        Alert.alert(t('error.couldNotShare'), msg);
      }
    } finally {
      if (mountedRef.current) setBusy(false);
    }
  };

  // Download — save the captured card straight to the user's photo library.
  // Requests permission the first time; remembers the grant for subsequent
  // taps. iOS surfaces the "Add to Photos" permission with the strings in
  // app.json's `NSPhotoLibraryAddUsageDescription`.
  const downloadCard = async () => {
    if (busy) return;
    setBusy(true);
    try {
      // No READ permission, ever: saveToLibraryAsync writes through MediaStore
      // and Google Play's Photo & Video Permissions policy rejects a broad read
      // as non-core for a Bible app (READ_* stay in android.blockedPermissions).
      // WRITE on Android 10–12 is the one the library insists on — asked for
      // write-only, right here, since 2026-09-24 (services/cardShare); iOS
      // keeps its add-only Photos prompt (NSPhotoLibraryAddUsageDescription).
      if (!(await ensureGalleryWriteAccess())) {
        showGalleryDenied({ failTitle: t('error.couldNotSave'), tryAgain: t('common.tryAgain'), openSettings: t('common.openSettings'), cancel: t('common.cancel') });
        return;
      }
      const url = await captureCard();
      await MediaLibrary.saveToLibraryAsync(url);
      showToast(t('shareVerse.saveAlert.title'));
      logEvent('share_card_save', { item_id: reference, format: selected, bg: bgKey });
    } catch (e) {
      Alert.alert(t('error.couldNotSave'), e instanceof Error ? e.message : t('common.tryAgain'));
    } finally {
      if (mountedRef.current) setBusy(false);
    }
  };

  // Generic "Share" — the system share sheet, which lists every app that
  // accepts images: Telegram, Messages, Mail, Drive, ad infinitum. The
  // three per-app buttons above are shortcuts for the most common targets;
  // this one is the catch-all for everything else.
  const shareMore = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const url = await captureCard();
      if (!(await Sharing.isAvailableAsync())) {
        Alert.alert(t('shareVerse.alert.shareUnavail.title'), t('shareVerse.alert.shareUnavail.body'));
        return;
      }
      if (Platform.OS === 'android') suppressNextHotStart();
      await Sharing.shareAsync(url, { mimeType: CAPTURE_MIME, dialogTitle: t('shareVerse.share.dialogTitle') });
      recordShare();
      logEvent('share', shareParams('system'));
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (/cancel|dismiss/i.test(msg)) return;
      Alert.alert(t('error.couldNotShare'), msg);
    } finally {
      if (mountedRef.current) setBusy(false);
    }
  };

  // The grid: either the 8 scenic photo tiles (Your photo + Today + 6 bundled)
  // OR 8 curated orientation-matched Jesus postcard/scenic artworks (3 pages).
  const scenicTiles: { key: string; source: ImageSourcePropType | null }[] = [
    { key: PHOTO, source: photoUri ? { uri: photoUri } : null },
    ...(bgSource ? [{ key: TODAY, source: bgSource }] : []),
    ...SHARE_ART.map(a => ({ key: a.id, source: a.source })),
  ];
  const jesusTiles: { key: string; source: ImageSourcePropType | null }[] = jesusPageItems.map(a => ({
    key: a.id,
    source: { uri: a.thumbUrl },
  }));
  const tiles = bgTab === 'jesus' ? jesusTiles : scenicTiles;
  const meta = VERSE_FORMATS[selected];

  const switchToTab = (next: 'scenic' | 'jesus') => {
    setBgTab(next);
    if (next === 'jesus' && !findShareJesusArt(bgKey)) {
      const first = jesusPageItems[0];
      if (first) setBgKey(first.id);
    } else if (next === 'scenic' && findShareJesusArt(bgKey)) {
      setBgKey(bgSource ? TODAY : SHARE_ART[0].id);
    }
  };
  const cycleJesusPage = () => {
    const nextPage = (jesusPage + 1) % SHARE_JESUS_PAGE_COUNT;
    setJesusPage(nextPage);
    const firstOnPage = SHARE_JESUS_ART[nextPage * SHARE_JESUS_PAGE_SIZE];
    if (firstOnPage) setBgKey(firstOnPage.id);
  };

  return (
    // box-none, so the ROOT can never swallow a touch on its own — only the
    // backdrop (a deliberate dismiss target) and the sheet capture. Without it a
    // colourless full-screen View with default pointerEvents eats every touch
    // instead of passing it through (proven in LoadingOverlay's own comment).
    <View style={styles.overlay} pointerEvents="box-none">
      <Animated.View
        pointerEvents="none"
        style={[StyleSheet.absoluteFillObject, { backgroundColor: 'rgba(0,0,0,0.45)' }, backdropStyle]}
      />
      <TouchableOpacity style={StyleSheet.absoluteFillObject} activeOpacity={1} onPress={onClose} />

      <GestureDetector gesture={pan}>
        <Animated.View
          style={[styles.sheet, sheetStyle, { paddingBottom: insets.bottom + 8, maxHeight: winH - insets.top - 12 }]}
        >
          <View style={styles.handle} />
          <Text style={styles.title}>{t('shareVerse.title')}</Text>
          <Text style={styles.desc}>{t('shareVerse.desc')}</Text>

          {/* The live card — the size she picked, orientation-matched art + layout. */}
          <View style={[styles.previewBox, { height: previewH }]}>
            <View style={[styles.previewFrame, { width: preview.width, height: preview.height }]}>
              <VerseCardArt
                format={selected}
                reference={reference}
                text={text}
                width={preview.width}
                bgSource={cardBg}
                layout={cardLayout}
              />
            </View>
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            bounces={false}
            contentContainerStyle={styles.chips}
            style={styles.chipsScroll}
          >
            {FORMAT_ORDER.map(fmt => {
              const on = selected === fmt;
              return (
                <TouchableOpacity
                  key={fmt}
                  onPress={() => setSelected(fmt)}
                  activeOpacity={0.85}
                  style={[styles.chip, on && styles.chipOn]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                >
                  <Text style={[styles.chipLabel, on && styles.chipLabelOn]} numberOfLines={1}>
                    {t(FORMAT_LABEL_KEYS[fmt])}
                  </Text>
                  <Text style={[styles.chipRatio, on && styles.chipRatioOn]} numberOfLines={1}>
                    {VERSE_FORMATS[fmt].ratio}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          <View style={styles.tabRow}>
            <View style={styles.tabGroup}>
              <TouchableOpacity
                onPress={() => switchToTab('scenic')}
                activeOpacity={0.85}
                style={[styles.tabPill, bgTab === 'scenic' && styles.tabPillOn]}
                accessibilityRole="button"
                accessibilityState={{ selected: bgTab === 'scenic' }}
              >
                <Text style={[styles.tabLabel, bgTab === 'scenic' && styles.tabLabelOn]}>
                  {t('shareVerse.tab.scenic')}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => switchToTab('jesus')}
                activeOpacity={0.85}
                style={[styles.tabPill, bgTab === 'jesus' && styles.tabPillOn]}
                accessibilityRole="button"
                accessibilityState={{ selected: bgTab === 'jesus' }}
              >
                <Text style={[styles.tabLabel, bgTab === 'jesus' && styles.tabLabelOn]}>
                  {t('shareVerse.tab.illustrations')}
                </Text>
              </TouchableOpacity>
            </View>
            {bgTab === 'jesus' ? (
              <TouchableOpacity
                onPress={cycleJesusPage}
                activeOpacity={0.8}
                style={styles.moreBtn}
                accessibilityRole="button"
              >
                <Feather name="refresh-cw" size={12} color={ROSE} />
                <Text style={styles.moreLabel}>
                  {`${t('shareVerse.tab.more')} · ${jesusPage + 1}/${SHARE_JESUS_PAGE_COUNT}`}
                </Text>
              </TouchableOpacity>
            ) : null}
          </View>

          <View style={[styles.grid, { gap: GRID_GAP }]}>
            {tiles.map(tile => {
              const isPhoto = tile.key === PHOTO;
              const isSel = bgKey === tile.key && !!tile.source;
              // The photo tile picks when empty or already chosen (re-pick);
              // with a photo in it and another tile chosen, a tap just selects.
              const onPress = isPhoto && (!tile.source || isSel) ? pickPhoto : () => setBgKey(tile.key);
              return (
                <TouchableOpacity
                  key={tile.key}
                  onPress={onPress}
                  activeOpacity={0.85}
                  style={[styles.tile, { width: tileW, height: tileW }, isSel && styles.tileSelected, isPhoto && !tile.source && styles.tileEmpty]}
                  accessibilityRole="button"
                  accessibilityLabel={isPhoto ? t('shareVerse.bg.yourPhoto') : undefined}
                  accessibilityState={{ selected: isSel }}
                >
                  {tile.source ? (
                    <Image source={tile.source} style={StyleSheet.absoluteFillObject} resizeMode="cover" resizeMethod="resize" />
                  ) : (
                    <View style={styles.tileEmptyInner}>
                      <Feather name="plus" size={18} color={ROSE} />
                      <Text style={styles.tileEmptyLabel} numberOfLines={2}>{t('shareVerse.bg.yourPhoto')}</Text>
                    </View>
                  )}
                  {isSel && (
                    <View style={styles.tileCheck}>
                      <Svg width={12} height={12} viewBox="0 0 24 24">
                        <Path d="M5 12 L10 17 L19 7" stroke="#FFFFFF" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" fill="none" />
                      </Svg>
                    </View>
                  )}
                  {isPhoto && !!tile.source && (
                    <View style={styles.tileEdit}>
                      <Feather name="edit-2" size={10} color="#FFFFFF" />
                    </View>
                  )}
                </TouchableOpacity>
              );
            })}
          </View>

          <View style={styles.appRow}>
            {busy ? (
              <View style={styles.busyRow}>
                <ActivityIndicator color={ROSE} />
                <Text style={styles.busyText}>{t('shareVerse.busy')}</Text>
              </View>
            ) : (
              <>
                <AppButton label="Facebook"  brand="#1877F2" onPress={() => shareSelected('facebook')}  glyph={<FacebookGlyph />} />
                <AppButton label="WhatsApp"  brand="#25D366" onPress={() => shareSelected('whatsapp')}  glyph={<WhatsAppGlyph />} />
                <AppButton label="Instagram" brand="#E1306C" onPress={openInstagramPicker} glyph={<InstagramGlyph />} />
                <AppButton label={t('shareVerse.btn.save')}  brand="rgba(30,27,46,0.85)" onPress={downloadCard} glyph={<Feather name="download" size={20} color="#fff" />} />
                <AppButton label={t('shareVerse.btn.share')} brand={ROSE} onPress={shareMore} glyph={<Feather name="share" size={20} color="#fff" />} />
              </>
            )}
          </View>

          {/* The off-screen full-resolution canvas — captured on demand at exact
              pixel dimensions (`meta.w` × `meta.h`). */}
          <View style={styles.offscreen} pointerEvents="none">
            <ViewShot
              key={canvasKey}
              ref={r => { canvasRef.current = r; }}
              options={{
                format: CAPTURE_FORMAT,
                quality: CAPTURE_QUALITY,
                result: 'tmpfile',
                width: meta.w,
                height: meta.h,
              }}
              // Opaque backing: JPEG has no alpha, so any transparent pixel
              // (a rounded corner, an image that fails to load) flattens to
              // BLACK in the shared file. Same fix as the badge card.
              style={{ width: meta.w, height: meta.h, backgroundColor: '#FFFFFF' }}
            >
              <VerseCardArt
                format={selected}
                reference={reference}
                text={text}
                width={meta.w}
                bgSource={cardBg}
                layout={cardLayout}
                onBgLoadEnd={() => { readyKeyRef.current = canvasKey; }}
              />
            </ViewShot>
          </View>

          {/* The one `entering=` left in this file, and deliberately: it is a
              transient confirmation INSIDE the sheet, so if the Modal drops it
              the cost is an unseen toast — never a touch shield. */}
          {toast && (
            <Animated.View entering={safeEntering(FadeIn.duration(160))} style={styles.toast}>
              <Text style={styles.toastText}>{toast}</Text>
            </Animated.View>
          )}
        </Animated.View>
      </GestureDetector>

      {/* Instagram Feed/Story picker — an IN-VIEW overlay, not a second Modal:
          we are already inside one, and a nested Modal is a separate Android
          window with all of §2's traps. Backdrop tap cancels. */}
      {igPicker && (
        <View style={styles.igOverlay}>
          <TouchableOpacity style={StyleSheet.absoluteFillObject} activeOpacity={1} onPress={() => setIgPicker(false)} />
          <View style={styles.igCard}>
            <Text style={styles.igTitle}>{t('shareVerse.ig.title')}</Text>
            <View style={styles.igRow}>
              <TouchableOpacity style={styles.igOption} activeOpacity={0.85} onPress={() => shareInstagram('feed')}>
                <View style={styles.igDisc}><IgFeedGlyph /></View>
                <Text style={styles.igLabel}>{t('shareVerse.ig.feed')}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.igOption} activeOpacity={0.85} onPress={() => shareInstagram('stories')}>
                <View style={styles.igDisc}><IgStoryGlyph /></View>
                <Text style={styles.igLabel}>{t('shareVerse.ig.story')}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      )}
    </View>
  );
}

// Feed: the classic grid. Story: the broken story ring with a plus — both
// drawn, monochrome white, matching the house vectors-over-emoji rule.
function IgFeedGlyph() {
  return (
    <Svg width={22} height={22} viewBox="0 0 24 24">
      <Path
        d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z"
        stroke="#FFFFFF" strokeWidth={1.8} strokeLinejoin="round" fill="none"
      />
    </Svg>
  );
}
function IgStoryGlyph() {
  return (
    <Svg width={22} height={22} viewBox="0 0 24 24">
      {/* dashed story ring */}
      <Path
        d="M12 3 A9 9 0 0 1 21 12 A9 9 0 0 1 12 21 A9 9 0 0 1 3 12"
        stroke="#FFFFFF" strokeWidth={1.8} strokeLinecap="round" fill="none" strokeDasharray="4.7 3"
      />
      <Path d="M12 8.5v7M8.5 12h7" stroke="#FFFFFF" strokeWidth={1.8} strokeLinecap="round" />
    </Svg>
  );
}

function AppButton({ label, brand, glyph, onPress }: { label: string; brand: string; glyph: React.ReactNode; onPress: () => void }) {
  return (
    <TouchableOpacity onPress={onPress} activeOpacity={0.85} style={styles.appBtn}>
      <View style={[styles.appGlyph, { backgroundColor: brand }]}>{glyph}</View>
      <Text style={styles.appLabel} numberOfLines={1}>{label}</Text>
    </TouchableOpacity>
  );
}

function FacebookGlyph() {
  return (
    <Svg width={20} height={20} viewBox="0 0 24 24">
      <Path fill="#FFFFFF" d="M22 12c0-5.523-4.477-10-10-10S2 6.477 2 12c0 4.991 3.657 9.128 8.438 9.878v-6.987H7.898V12h2.54V9.797c0-2.506 1.493-3.89 3.777-3.89 1.094 0 2.238.195 2.238.195v2.46H15.19c-1.243 0-1.628.771-1.628 1.562V12h2.773l-.443 2.891h-2.33v6.987C18.343 21.128 22 16.991 22 12z" />
    </Svg>
  );
}

function WhatsAppGlyph() {
  return (
    <Svg width={20} height={20} viewBox="0 0 24 24">
      <Path fill="#FFFFFF" d="M.057 24l1.687-6.163a11.867 11.867 0 0 1-1.587-5.946C.16 5.335 5.495 0 12.05 0a11.817 11.817 0 0 1 8.413 3.488 11.824 11.824 0 0 1 3.48 8.414c-.003 6.557-5.338 11.892-11.893 11.892a11.9 11.9 0 0 1-5.688-1.448L.057 24zm6.597-3.807c1.676.995 3.276 1.591 5.392 1.592 5.448 0 9.886-4.434 9.889-9.885.002-5.462-4.415-9.89-9.881-9.892-5.452 0-9.887 4.434-9.889 9.884a9.86 9.86 0 0 0 1.595 5.404l-.999 3.648 3.893-.751zm11.387-5.464c-.074-.124-.272-.198-.57-.347-.297-.149-1.758-.868-2.031-.967-.272-.099-.47-.149-.669.149-.198.297-.768.967-.941 1.165-.173.198-.347.223-.644.074-.297-.149-1.255-.462-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.297-.347.446-.521.151-.172.2-.296.3-.495.099-.198.05-.372-.025-.521-.075-.149-.669-1.611-.916-2.206-.242-.579-.487-.501-.669-.51l-.57-.01c-.198 0-.52.074-.792.372s-1.04 1.016-1.04 2.479 1.065 2.876 1.213 3.074c.149.198 2.095 3.2 5.076 4.487.709.306 1.263.489 1.694.626.712.226 1.36.194 1.872.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413z" />
    </Svg>
  );
}

function InstagramGlyph() {
  return (
    <Svg width={20} height={20} viewBox="0 0 24 24">
      <G fill="#FFFFFF">
        <Path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163C8.741 0 8.333.014 7.053.072 2.695.272.273 2.69.073 7.052.014 8.333 0 8.741 0 12c0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98C8.333 23.986 8.741 24 12 24c3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98C15.668.014 15.259 0 12 0z" />
        <Path d="M12 5.838a6.162 6.162 0 1 0 0 12.324 6.162 6.162 0 0 0 0-12.324zM12 16a4 4 0 1 1 0-8 4 4 0 0 1 0 8z" />
        <Path d="M18.406 4.155a1.44 1.44 0 1 0 0 2.881 1.44 1.44 0 0 0 0-2.881z" />
      </G>
    </Svg>
  );
}

const styles = StyleSheet.create({
  overlay: { ...StyleSheet.absoluteFillObject, justifyContent: 'flex-end', zIndex: 200 },
  sheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingHorizontal: P + 4,
    paddingTop: 14,
  },
  handle: {
    width: 40, height: 5, borderRadius: 3,
    backgroundColor: 'rgba(30,27,46,0.16)',
    alignSelf: 'center', marginBottom: 14,
  },
  title: { fontSize: 22, fontWeight: '700', color: TXT, textAlign: 'center', marginBottom: 6 },     // +10%
  desc: { fontSize: 14, color: TXTSUB, textAlign: 'center', lineHeight: 21, marginBottom: 16 },     // +10%
  // The preview box keeps one height across the three sizes (the card
  // re-fits inside it), so switching Square → Story never reflows the sheet.
  previewBox: { alignItems: 'center', justifyContent: 'center', marginBottom: 14 },
  previewFrame: { borderRadius: 18, overflow: 'hidden', backgroundColor: 'rgba(30,27,46,0.06)' },
  // Full-bleed horizontal scroll strip with matching inner horizontal padding.
  // Never use `justifyContent: 'center'` on a horizontal ScrollView's
  // contentContainerStyle — on Android/Yoga, centering overflowing content pushes
  // the first item to negative X so BOTH left and right edges clip out of bounds.
  chipsScroll: {
    flexGrow: 0,
    marginBottom: 10,
    marginHorizontal: -(P + 4),
    overflow: 'hidden',
  },
  chips: {
    flexGrow: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: P + 4,
  },
  tabRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
    minHeight: 30,
  },
  tabGroup: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  tabPill: {
    height: 28,
    paddingHorizontal: 12,
    borderRadius: 14,
    backgroundColor: 'rgba(30,27,46,0.06)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabPillOn: { backgroundColor: ROSE },
  tabLabel: { fontSize: 12.5, fontFamily: FONTS.latoBold, fontWeight: '700', color: TXTSUB },
  tabLabelOn: { color: '#FFFFFF' },
  moreBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 28,
    paddingHorizontal: 10,
    borderRadius: 14,
    backgroundColor: 'rgba(230,63,105,0.08)',
  },
  moreLabel: { fontSize: 12, fontFamily: FONTS.latoBold, fontWeight: '700', color: ROSE },
  chip: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 1,
    minHeight: 44,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: 'rgba(30,27,46,0.12)',
    backgroundColor: '#FFFFFF',
  },
  chipOn: { borderColor: ROSE, backgroundColor: 'rgba(230,63,105,0.08)' },
  chipLabel: { fontSize: 12.5, lineHeight: 16, fontWeight: '700', color: TXT },
  chipLabelOn: { color: ROSE },
  chipRatio: { fontSize: 12, lineHeight: 15, fontWeight: '600', color: TXTSUB },
  chipRatioOn: { color: ROSE, opacity: 0.85 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginBottom: 12 },
  tile: {
    borderRadius: 12, overflow: 'hidden',
    borderWidth: 2, borderColor: 'transparent',          // the rose ring is the only mark of the chosen one
    backgroundColor: 'rgba(30,27,46,0.06)',
  },
  tileSelected: { borderColor: ROSE },
  tileEmpty: { borderColor: 'rgba(230,63,105,0.45)', borderStyle: 'dashed', backgroundColor: 'rgba(230,63,105,0.05)' },
  tileEmptyInner: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 4, paddingHorizontal: 4 },
  tileEmptyLabel: { fontSize: 12, fontWeight: '700', color: ROSE, textAlign: 'center', fontFamily: FONTS.latoBold },
  tileCheck: {
    position: 'absolute', top: 5, right: 5,
    width: 20, height: 20, borderRadius: 10,
    backgroundColor: ROSE,
    alignItems: 'center', justifyContent: 'center',
  },
  tileEdit: {
    position: 'absolute', bottom: 5, right: 5,
    width: 20, height: 20, borderRadius: 10,
    backgroundColor: 'rgba(30,27,46,0.55)',
    alignItems: 'center', justifyContent: 'center',
  },
  // App-button row. `marginHorizontal: -10` extends the row 10 px wider
  // than the rest of the sheet content on each side — the user found the
  // default sheet padding too tight around these 5 buttons. minHeight
  // dropped from 78 → 62 and padding tightened so the row stops
  // hogging vertical space.
  appRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
    paddingTop: 6,
    paddingBottom: 0,
    marginHorizontal: -10,
    borderTopWidth: 1,
    borderTopColor: 'rgba(30,27,46,0.06)',
    minHeight: 62,
  },
  busyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  busyText: { color: TXTSUB, fontSize: 15, fontWeight: '600' },                    // +10%
  appBtn: { alignItems: 'center', gap: 6, paddingVertical: 8, flex: 1, paddingHorizontal: 1 },
  appGlyph: {
    width: 42, height: 42, borderRadius: 21,                                       // 44 → 42 — 5 buttons in the row need tighter glyphs to fit "Download" + "Instagram" on small phones without truncation
    alignItems: 'center', justifyContent: 'center',
  },
  appLabel: { fontSize: 12, fontWeight: '600', color: TXT }, // 12.5 → 11.5 (single-line labels in a 5-button row) → 12: the app-wide floor (owner 2026-09-29)
  // Mounted but completely off-screen — kept in the tree so view-shot can capture it.
  offscreen: { position: 'absolute', left: -10000, top: -10000, opacity: 0 },

  // Toast pinned to the bottom of the sheet for action confirmations.
  toast: {
    position: 'absolute',
    bottom: 16,
    alignSelf: 'center',
    backgroundColor: 'rgba(30,27,46,0.92)',
    borderRadius: 20,
    paddingHorizontal: 18, paddingVertical: 10,
  },
  toastText: { color: '#fff', fontSize: 14, fontWeight: '600' },

  // ── Instagram Feed/Story picker ──
  igOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(20,12,24,0.45)',
    alignItems: 'center', justifyContent: 'center',
    paddingHorizontal: 44,
  },
  igCard: {
    alignSelf: 'stretch',
    backgroundColor: '#FFFFFF', borderRadius: 20,
    paddingTop: 20, paddingBottom: 18, paddingHorizontal: 18,
  },
  igTitle: { fontSize: 17, fontWeight: '700', color: TXT, textAlign: 'center', marginBottom: 16 },
  igRow: { flexDirection: 'row', justifyContent: 'center', gap: 26 },
  igOption: { alignItems: 'center', width: 84 },
  igDisc: {
    width: 54, height: 54, borderRadius: 27,
    backgroundColor: '#E1306C',
    alignItems: 'center', justifyContent: 'center',
    marginBottom: 8,
  },
  igLabel: { fontSize: 13.5, fontWeight: '600', color: TXT },
});
