import AsyncStorage from '@react-native-async-storage/async-storage';
import { stampDelivered, hoursSinceDelivered, isStale, clearDelivered, STALE_AFTER_HOURS } from '../src/state/notifDelivery';

// The "has any reminder reached the phone" stamp behind the Notifications
// screen's stale-delivery warning (dev-guide §10).
describe('notifDelivery', () => {
  beforeEach(async () => { await AsyncStorage.clear(); });

  it('answers null before anything was ever delivered — not a verdict', async () => {
    expect(await hoursSinceDelivered()).toBeNull();
    expect(isStale(null)).toBe(false);
  });

  it('measures hours since the stamp', async () => {
    const t0 = Date.UTC(2026, 8, 23, 8, 30);
    await stampDelivered(t0);
    expect(await hoursSinceDelivered(t0 + 2 * 3_600_000)).toBeCloseTo(2, 5);
    expect(await hoursSinceDelivered(t0 - 60_000)).toBe(0);   // a clock set back never goes negative
  });

  it('calls a schedule stale only after the threshold', async () => {
    expect(isStale(STALE_AFTER_HOURS - 0.1)).toBe(false);
    expect(isStale(STALE_AFTER_HOURS)).toBe(true);
    expect(isStale(72)).toBe(true);
  });

  it('forgets the stamp on a permission re-grant — no verdict until the next delivery', async () => {
    await stampDelivered(Date.UTC(2026, 8, 20, 8, 0));
    await clearDelivered();
    expect(await hoursSinceDelivered()).toBeNull();
    expect(isStale(await hoursSinceDelivered())).toBe(false);
  });

  it('treats a corrupted stamp as never delivered', async () => {
    await AsyncStorage.setItem('notif:lastDeliveredAt:v1', 'garbage');
    expect(await hoursSinceDelivered()).toBeNull();
    await AsyncStorage.setItem('notif:lastDeliveredAt:v1', '0');
    expect(await hoursSinceDelivered()).toBeNull();
  });
});
