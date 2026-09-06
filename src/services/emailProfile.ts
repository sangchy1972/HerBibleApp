// The app's half of the email system (workers/herbible-email): ONE backup key,
// `email:profile:v1`, that rides along in the cloud backup so the Worker can
// read it — the address, the device's timezone/country, and the consent
// record with the text version she agreed to. Nothing here talks to any
// server: cloudBackup.ts ships the key on the next background, like every
// other progress key (progressMerge.ts MERGERS carries the merger).
import AsyncStorage from '@react-native-async-storage/async-storage';
import { deviceRegion } from './deviceRegion';

export const EMAIL_PROFILE_KEY = 'email:profile:v1';
export const SOFT_ASK_PENDING_KEY = 'email:softAsk:pending:v1';
export const SOFT_ASK_SHOWN_KEY = 'email:softAsk:shown:v1';
// Bump when the consent wording (signIn.emailConsent.* / emailSoftAsk.*) changes.
export const CONSENT_TEXT_VERSION = 'app-1.6.2';

export type ConsentTri = 'granted' | 'denied' | 'pending';
export interface EmailConsent {
  marketing?: ConsentTri;
  habit?: boolean;
  badge?: boolean;
  at: number;
  source: string;
  textVersion: string;
}
export interface EmailProfile {
  email?: string;
  timezone?: string;
  country?: string;
  consent?: EmailConsent;
}

// Opt-in jurisdictions (spec §2): EU27 + GB CH NO IS LI + CA + BR. An
// unknown country is treated as strict — the conservative default.
export const STRICT_CONSENT_COUNTRIES = new Set([
  'AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR', 'HU', 'IE', 'IT', 'LV', 'LT', 'LU', 'MT', 'NL',
  'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE', 'GB', 'CH', 'NO', 'IS', 'LI', 'CA', 'BR',
]);

export function isStrictRegion(country: string | null | undefined): boolean {
  if (!country) return true;
  return STRICT_CONSENT_COUNTRIES.has(country.toUpperCase());
}

// Device facts win for email/timezone/country (this device is where she is
// now); the consent record with the newer timestamp wins across devices.
export function mergeEmailProfile(local: EmailProfile | null, remote: EmailProfile | null): EmailProfile | null {
  if (!local && !remote) return null;
  const l = local ?? {};
  const r = remote ?? {};
  const consent = (l.consent?.at ?? -1) >= (r.consent?.at ?? -1) ? l.consent : r.consent;
  const out: EmailProfile = {};
  const email = l.email ?? r.email; if (email) out.email = email;
  const timezone = l.timezone ?? r.timezone; if (timezone) out.timezone = timezone;
  const country = l.country ?? r.country; if (country) out.country = country;
  if (consent) out.consent = consent;
  return out;
}

export function deviceTimezone(): string | null {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return typeof tz === 'string' && tz.includes('/') ? tz : null;
  } catch { return null; }
}

export async function readEmailProfile(): Promise<EmailProfile> {
  try {
    const raw = await AsyncStorage.getItem(EMAIL_PROFILE_KEY);
    const parsed = raw ? (JSON.parse(raw) as EmailProfile) : null;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch { return {}; }
}

export async function updateEmailProfile(patch: Partial<EmailProfile>): Promise<void> {
  const current = await readEmailProfile();
  const next: EmailProfile = { ...current };
  for (const [k, v] of Object.entries(patch)) {
    if (v !== undefined && v !== null && v !== '') (next as Record<string, unknown>)[k] = v;
  }
  try { await AsyncStorage.setItem(EMAIL_PROFILE_KEY, JSON.stringify(next)); } catch { /* storage hiccup — next write retries */ }
}

export async function setEmailConsent(
  c: { marketing?: ConsentTri; habit?: boolean; badge?: boolean },
  source: string,
): Promise<void> {
  await updateEmailProfile({ consent: { ...c, at: Date.now(), source, textVersion: CONSENT_TEXT_VERSION } });
}

// Refresh the device facts (and the address when known). Cheap: one storage
// read + write; callers keep it out of the cold-start window.
export async function syncEmailProfileDevice(email?: string | null): Promise<void> {
  await updateEmailProfile({
    email: email ? email.trim().toLowerCase() : undefined,
    timezone: deviceTimezone() ?? undefined,
    country: deviceRegion() ?? undefined,
  });
}
