import { TriggerType, RepeatFrequency, AlarmType, type TimestampTrigger } from '@notifee/react-native';

// The one place a Notifee timestamp trigger is shaped (owner 2026-09-16 —
// reminders were "not arriving on the lock screen").
//
// `exact` = Android lets this app schedule exact alarms (SCHEDULE_EXACT_ALARM:
// pre-granted below Android 14, a user grant from 14 on — notifeeReminders.
// exactAlarmAllowed reads it). Then the trigger rides AlarmManager, exact even
// in Doze. Otherwise the `alarmManager` key is OMITTED, which makes Notifee
// schedule through WorkManager: inexact (Doze can hold it for minutes,
// occasionally longer) but it EXISTS. With the key present and no permission
// Notifee refuses to create the trigger at all — that is what silently emptied
// the entire reminder set (both daily reminders, both extras, all eight verse
// banners) on Android 14+, where the grant is denied by default.
export function timestampTrigger(when: number, repeat: boolean, exact: boolean): TimestampTrigger {
  return {
    type: TriggerType.TIMESTAMP,
    timestamp: when,
    ...(repeat ? { repeatFrequency: RepeatFrequency.DAILY } : {}),
    ...(exact ? { alarmManager: { type: AlarmType.SET_EXACT_AND_ALLOW_WHILE_IDLE } } : {}),
  };
}
