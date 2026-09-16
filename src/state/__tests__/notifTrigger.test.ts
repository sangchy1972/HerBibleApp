jest.mock('@notifee/react-native', () => ({
  TriggerType: { TIMESTAMP: 0 },
  RepeatFrequency: { DAILY: 1 },
  AlarmType: { SET_EXACT_AND_ALLOW_WHILE_IDLE: 3 },
}));
import { timestampTrigger } from '../notifTrigger';

describe('timestampTrigger', () => {
  it('rides AlarmManager (exact, Doze-proof) when the exact-alarm grant is present', () => {
    const t = timestampTrigger(1000, true, true) as unknown as Record<string, unknown>;
    expect(t.type).toBe(0);
    expect(t.timestamp).toBe(1000);
    expect(t.repeatFrequency).toBe(1);
    expect(t.alarmManager).toEqual({ type: 3 });
  });

  it('omits alarmManager without the grant so Notifee schedules via WorkManager instead of refusing', () => {
    const t = timestampTrigger(1000, true, false) as unknown as Record<string, unknown>;
    expect('alarmManager' in t).toBe(false);
    expect(t.repeatFrequency).toBe(1);
  });

  it('one-shot triggers carry no repeat frequency', () => {
    const t = timestampTrigger(5, false, true) as unknown as Record<string, unknown>;
    expect('repeatFrequency' in t).toBe(false);
  });
});
