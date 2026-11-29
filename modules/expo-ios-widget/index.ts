// JS wrapper for the native ExpoIosWidget module (writes today's verse payload
// into the shared App Group UserDefaults and triggers WidgetKit reload).
//
// Uses requireOptionalNativeModule so older iOS dev clients built before this
// module was added degrade to a silent no-op instead of crashing.
import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo-modules-core';

const Native = Platform.OS === 'ios' ? requireOptionalNativeModule('ExpoIosWidget') : null;

export const IOS_WIDGET_APP_GROUP = 'group.com.holy.bible.kjv.audio.prayer';

export function isIosWidgetBridgeAvailable(): boolean {
  return !!Native?.setVersePayload;
}

export async function syncIosVerseWidget(payloadJson: string): Promise<boolean> {
  if (Platform.OS !== 'ios' || !Native?.setVersePayload) return false;
  try {
    return await Native.setVersePayload(payloadJson);
  } catch {
    return false;
  }
}
