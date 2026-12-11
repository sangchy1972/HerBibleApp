import { Alert, Linking, Platform } from 'react-native';
import * as Sharing from 'expo-sharing';
import * as MediaLibrary from 'expo-media-library';
import { captureRef } from 'react-native-view-shot';
import { suppressNextHotStart } from './adFrequency';

// Share / save for mystery cards.
//
// Extracted rather than copied into each screen because the draw overlay, the
// collection detail and (later) anything else that shows a card all need the
// identical pipeline, and the permission subtlety below is the kind of thing
// that gets lost in a copy-paste.

/** Same as ShareVerseSheet — jpg at 0.8 is the app's capture setting. */
const CAPTURE_FORMAT = 'jpg' as const;
const CAPTURE_QUALITY = 0.8;
const CAPTURE_MIME = 'image/jpeg';

/** Capture an off-screen node to a temp file, optionally pinned to exact pixel dimensions. */
export async function captureCard(
  node: unknown,
  dims?: { width?: number; height?: number },
): Promise<string> {
  const uri = await captureRef(node as never, {
    format: CAPTURE_FORMAT,
    quality: CAPTURE_QUALITY,
    result: 'tmpfile',
    ...(dims?.width ? { width: dims.width } : null),
    ...(dims?.height ? { height: dims.height } : null),
  });
  return uri.startsWith('file://') ? uri : `file://${uri}`;
}

export type ShareResult = 'shared' | 'cancelled' | 'unavailable' | 'failed';

/**
 * System share sheet.
 *
 * The distinction between the outcomes matters to the caller: `cancelled` is
 * her changing her mind and must stay silent, while `unavailable` and `failed`
 * are the app doing nothing and MUST say so — otherwise she taps share, the
 * screen does not move, and there is no way to tell whether it worked.
 *
 * expo-sharing reports "no provider" by returning false from isAvailableAsync,
 * and a dismissal as a thrown error indistinguishable from a real failure
 * except by its message.
 */
export async function shareCard(
  node: unknown,
  dialogTitle?: string,
  dims?: { width?: number; height?: number },
): Promise<ShareResult> {
  try {
    if (!(await Sharing.isAvailableAsync())) return 'unavailable';
    const uri = await captureCard(node, dims);
    if (Platform.OS === 'android') suppressNextHotStart();
    await Sharing.shareAsync(uri, { mimeType: CAPTURE_MIME, dialogTitle });
    return 'shared';
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return /cancel|dismiss/i.test(msg) ? 'cancelled' : 'failed';
  }
}

/**
 * Save to the photo library.
 *
 * ⚠️ NO PERMISSION REQUEST, deliberately. `saveToLibraryAsync` writes through
 * Android's MediaStore, which needs no read permission on Android 10+, and on
 * iOS triggers the add-only Photos prompt backed by NSPhotoLibraryAddUsageDescription.
 *
 * Requesting READ_MEDIA_IMAGES is what a naive implementation does, and Google
 * Play's Photo & Video Permissions policy rejects it as non-core for a Bible
 * app — the manifest entry is actively stripped by android.blockedPermissions
 * in app.json. Do not add a READ request here.
 *
 * WRITE is another matter (owner 2026-09-24): expo-media-library's
 * saveToLibraryAsync requires WRITE_EXTERNAL_STORAGE on Android 10–12 (API
 * 29–32) and throws PermissionsException without it — every save on those
 * versions failed from the day the permission was stripped, invisibly on the
 * Android 13+ phones we test on. plugins/withWriteStorageMaxSdk.js declares it
 * capped at API 32, and ensureGalleryWriteAccess() below asks for it, write-
 * only, right before a save on those versions. Android 13+ and iOS never see
 * a prompt from it (iOS keeps its add-only Photos prompt).
 */
export async function ensureGalleryWriteAccess(): Promise<boolean> {
  if (Platform.OS !== 'android' || Number(Platform.Version) >= 33) return true;
  try {
    const r = await MediaLibrary.requestPermissionsAsync(true);
    return r.granted || r.status === 'granted';
  } catch {
    return true;   // an odd module state: let the save itself decide, as before
  }
}

/** The denial alert: the platform's own wording never reaches her, and the
 *  one useful action — Settings — is one tap away. */
export function showGalleryDenied(strings: { failTitle: string; tryAgain: string; openSettings?: string; cancel?: string }): void {
  if (strings.openSettings) {
    Alert.alert(strings.failTitle, strings.tryAgain, [
      { text: strings.cancel ?? strings.tryAgain, style: 'cancel' },
      {
        text: strings.openSettings,
        onPress: () => {
          if (Platform.OS === 'android') suppressNextHotStart();
          Linking.openSettings().catch(() => {});
        },
      },
    ]);
  } else {
    Alert.alert(strings.failTitle, strings.tryAgain);
  }
}

export async function saveCard(
  node: unknown,
  onOk: () => void,
  strings: { failTitle: string; tryAgain: string; openSettings?: string; cancel?: string },
  dims?: { width?: number; height?: number },
): Promise<boolean> {
  try {
    if (!(await ensureGalleryWriteAccess())) { showGalleryDenied(strings); return false; }
    const uri = await captureCard(node, dims);
    await MediaLibrary.saveToLibraryAsync(uri);
    onOk();
    return true;
  } catch (e) {
    // NEVER e.message. The platform's own text here is untranslated English
    // ("The operation couldn't be completed…"), and putting it in front of her
    // reads as the app breaking rather than as one save not working.
    Alert.alert(strings.failTitle, strings.tryAgain);
    return false;
  }
}
