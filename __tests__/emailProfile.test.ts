import { isStrictRegion, mergeEmailProfile, type EmailProfile } from '../src/services/emailProfile';
import { MERGERS } from '../src/services/progressMerge';

describe('emailProfile — strict regions', () => {
  test('EU / UK / CA / BR opt in; US and unknown handled as the spec says', () => {
    expect(isStrictRegion('DE')).toBe(true);
    expect(isStrictRegion('gb')).toBe(true);
    expect(isStrictRegion('CA')).toBe(true);
    expect(isStrictRegion('BR')).toBe(true);
    expect(isStrictRegion('US')).toBe(false);
    expect(isStrictRegion('MX')).toBe(false);
    expect(isStrictRegion(null)).toBe(true);      // conservative when unknown
    expect(isStrictRegion('')).toBe(true);
  });
});

describe('emailProfile — merge', () => {
  const older: EmailProfile = { email: 'a@x.com', timezone: 'Europe/Berlin', consent: { habit: true, badge: true, at: 100, source: 'signup_form', textVersion: 'v1' } };
  const newer: EmailProfile = { email: 'a@x.com', timezone: 'America/Sao_Paulo', country: 'BR', consent: { habit: false, badge: false, marketing: 'denied', at: 200, source: 'preference_center', textVersion: 'v1' } };

  test('device facts prefer local; the newer consent wins either way', () => {
    expect(mergeEmailProfile(older, newer)).toEqual({ email: 'a@x.com', timezone: 'Europe/Berlin', country: 'BR', consent: newer.consent });
    expect(mergeEmailProfile(newer, older)).toEqual({ email: 'a@x.com', timezone: 'America/Sao_Paulo', country: 'BR', consent: newer.consent });
    expect(mergeEmailProfile(null, newer)).toEqual(newer);
    expect(mergeEmailProfile(older, null)).toEqual(older);
    expect(mergeEmailProfile(null, null)).toBeNull();
  });

  test('is wired into the cloud-backup mergers under email:profile:v1', () => {
    const merger = MERGERS['email:profile:v1'];
    expect(merger).toBeDefined();
    const merged = JSON.parse(merger(JSON.stringify(older), JSON.stringify(newer)) as string) as EmailProfile;
    expect(merged.consent?.at).toBe(200);
    expect(merged.timezone).toBe('Europe/Berlin');
    // Malformed remote → local survives untouched.
    expect(merger(JSON.stringify(older), 'not json')).toBe(JSON.stringify(older));
    expect(merger(undefined, JSON.stringify(newer))).toBe(JSON.stringify(newer));
  });
});
