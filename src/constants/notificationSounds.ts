import AsyncStorage from '@react-native-async-storage/async-storage';

// Curated notification reminder chimes — all freshly sourced from Mixkit under
// the Mixkit Sound Effects Free License (see docs/audio-licenses.md).
//
// Android 8+ locks a channel's sound on creation, so each custom sound gets
// its own Notifee channel id. iOS reads the bundled `.caf` directly by filename.

export type NotificationSoundId = 'default' | 'harp_gentle' | 'chime_peace' | 'piano_amen';

export interface NotificationSoundOption {
  id: NotificationSoundId;
  labelKey: string;
  descKey: string;
  /** Android raw resource name (without extension) under res/raw/. */
  androidRaw: string | null;
  /** Android Notifee channel id dedicated to this sound. */
  androidChannelId: string;
  /** iOS bundle sound filename (with .caf extension) or 'default'. */
  iosSound: string;
  /** Bundled MP3 require handle for instant in-app preview (null for system default). */
  previewAsset: number | null;
}

export const NOTIFICATION_SOUNDS: readonly NotificationSoundOption[] = [
  {
    id: 'default',
    labelKey: 'notifSound.default.label',
    descKey: 'notifSound.default.desc',
    androidRaw: null,
    androidChannelId: 'her-bible.daily.rich',
    iosSound: 'default',
    previewAsset: null,
  },
  {
    id: 'harp_gentle',
    labelKey: 'notifSound.harp.label',
    descKey: 'notifSound.harp.desc',
    androidRaw: 'notif_harp_gentle',
    androidChannelId: 'her-bible.daily.rich.harp_v1',
    iosSound: 'notif_harp_gentle.caf',
    previewAsset: require('../../assets/sounds/notif_harp_gentle.mp3'),
  },
  {
    id: 'chime_peace',
    labelKey: 'notifSound.chime.label',
    descKey: 'notifSound.chime.desc',
    androidRaw: 'notif_chime_peace',
    androidChannelId: 'her-bible.daily.rich.chime_v1',
    iosSound: 'notif_chime_peace.caf',
    previewAsset: require('../../assets/sounds/notif_chime_peace.mp3'),
  },
  {
    id: 'piano_amen',
    labelKey: 'notifSound.piano.label',
    descKey: 'notifSound.piano.desc',
    androidRaw: 'notif_piano_amen',
    androidChannelId: 'her-bible.daily.rich.piano_v1',
    iosSound: 'notif_piano_amen.caf',
    previewAsset: require('../../assets/sounds/notif_piano_amen.mp3'),
  },
];

const SOUND_KEY = 'notif:sound:v1';
let currentSound: NotificationSoundId = 'default';
const listeners = new Set<() => void>();

export function soundOptionFor(id: NotificationSoundId): NotificationSoundOption {
  return NOTIFICATION_SOUNDS.find(s => s.id === id) ?? NOTIFICATION_SOUNDS[0];
}

export function getNotificationSound(): NotificationSoundId {
  return currentSound;
}

export function subscribeNotificationSound(cb: () => void): () => void {
  listeners.add(cb);
  return () => { listeners.delete(cb); };
}

export async function hydrateNotificationSound(): Promise<NotificationSoundId> {
  try {
    const raw = await AsyncStorage.getItem(SOUND_KEY);
    if (raw && NOTIFICATION_SOUNDS.some(s => s.id === raw)) {
      currentSound = raw as NotificationSoundId;
      listeners.forEach(fn => { try { fn(); } catch {} });
    }
  } catch { /* fallback to default */ }
  return currentSound;
}

export async function setNotificationSound(id: NotificationSoundId): Promise<void> {
  currentSound = id;
  listeners.forEach(fn => { try { fn(); } catch {} });
  try {
    await AsyncStorage.setItem(SOUND_KEY, id);
  } catch { /* non-critical */ }
}

export function resetNotificationSoundCache(): void {
  currentSound = 'default';
  listeners.forEach(fn => { try { fn(); } catch {} });
}

export function __resetNotificationSoundForTest(): void {
  currentSound = 'default';
}
