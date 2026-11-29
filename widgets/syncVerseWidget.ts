import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { requestWidgetUpdate } from 'react-native-android-widget';
import { WIDGET_VERSE_KEY, VERSE_WIDGET_NAMES, buildVerseWidgetElement, type WidgetVerseCache } from './widget-task-handler';
import { syncIosVerseWidget } from '../modules/expo-ios-widget';

// Persists today's verse payload and refreshes any pinned widget instance so
// it reflects the latest content immediately (rather than waiting for the OS's
// periodic tick). Swallows all errors so widget sync never breaks the app.
//
// Android pushes to every registered size variant (verseOfDay / Wide / Small);
// iOS writes the shared App Group UserDefaults and triggers WidgetKit reload.
export async function syncVerseWidget(cache: WidgetVerseCache): Promise<void> {
  if (Platform.OS === 'ios') {
    await syncIosVerseWidget(JSON.stringify(cache));
    return;
  }
  if (Platform.OS !== 'android') return;
  try {
    await AsyncStorage.setItem(WIDGET_VERSE_KEY, JSON.stringify(cache));
  } catch {}
  await Promise.all(
    VERSE_WIDGET_NAMES.map(async (widgetName) => {
      try {
        await requestWidgetUpdate({
          widgetName,
          renderWidget: (info) => buildVerseWidgetElement(cache, { width: info.width, height: info.height }),
        });
      } catch {}
    }),
  );
}
