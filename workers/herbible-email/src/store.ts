// Persistence behind one interface: `D1Store` in production, `MemoryStore` for
// the cron/route tests (and `wrangler dev` without a database). Every query the
// Worker runs lives here — the cron and the routes never see SQL.
import type { Category, D1Database } from './types';

export type ConsentValue = 'granted' | 'denied' | 'pending';
export type ToggleValue = 'true' | 'false' | 'pending';

export interface ProfileRow {
  user_id: string;
  email: string;
  email_verified: number;
  is_apple_relay: number;
  first_name: string | null;
  locale: string;
  timezone: string;
  country_code: string | null;
  consent_marketing: ConsentValue;
  consent_habit: ToggleValue;
  consent_badge: ToggleValue;
  consent_updated_at: number | null;
  paused_until: number | null;
  sunset_state: 'active' | 'throttled' | 'suspended';
  last_engaged_at: number | null;
  hard_bounced: number;
  complained: number;
  unsubscribe_token: string;
  signed_up_at: number | null;
  last_backup_at: number | null;
  last_app_open_at: number | null;
  plan_started: number;
  created_at: number;
  updated_at: number;
}

export interface SendLogRow {
  id: string;
  user_id: string;
  email_id: string;
  locale: string;
  subject_variant: string | null;
  category: Category;
  scheduled_at: number | null;
  sent_at: number | null;
  esp_message_id: string | null;
  status: 'sent' | 'suppressed' | 'deferred' | 'error' | 'delivered' | 'bounced' | 'dropped';
  suppressed_reason: string | null;
  idempotency_key: string | null;
  local_ymd: string | null;
}

export interface ConsentRow {
  id: string;
  user_id: string;
  created_at: number;
  channel: 'marketing' | 'habit' | 'badge';
  action: 'granted' | 'revoked';
  source: string;
  consent_text_shown: string | null;
  consent_text_version: string | null;
  ip: string | null;
  user_agent: string | null;
}

export interface SendCounts { today: number; last7d: number; last30d: number }
export interface NotDecided {
  emailId: string;
  keySuffixes: string[];
  signedUpMin?: number;
  signedUpMax?: number;
}

export interface Store {
  getProfile(uid: string): Promise<ProfileRow | null>;
  getProfileByToken(token: string): Promise<ProfileRow | null>;
  getProfileByEmail(email: string): Promise<ProfileRow | null>;
  upsertProfile(row: Partial<ProfileRow> & { user_id: string }, now: number): Promise<void>;
  distinctTimezones(): Promise<string[]>;
  // `notDecided` skips readers who already have a send-log row for
  // (emailId, user_id + suffix) — how a slot pages through a big zone without
  // re-reading the readers it has already served.
  profilesInTimezones(zones: string[], limit: number, notDecided?: NotDecided): Promise<ProfileRow[]>;
  // Non-transactional sends only — what the frequency caps count.
  sendCounts(uid: string, localYmd: string, now: number): Promise<SendCounts>;
  // Any decided row (sent OR suppressed) for this (user, email, key).
  hasDecided(uid: string, emailId: string, idempotencyKey: string): Promise<boolean>;
  logSend(row: SendLogRow): Promise<'inserted' | 'duplicate'>;
  updateSendByEspId(espId: string, patch: Partial<SendLogRow>): Promise<SendLogRow | null>;
  budgetSent(dayUtc: string): Promise<number>;
  budgetIncrement(dayUtc: string, n: number): Promise<void>;
  getState(k: string): Promise<string | null>;
  setState(k: string, v: string): Promise<void>;
  appendConsent(row: ConsentRow): Promise<void>;
}

export function newId(): string {
  return crypto.randomUUID();
}

// 32 bytes of randomness, URL-safe. Never derived from the uid or the email
// (spec §1.1): the token IS the authorisation for the one-click unsubscribe.
export function newUnsubscribeToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

const PROFILE_COLS: (keyof ProfileRow)[] = [
  'user_id', 'email', 'email_verified', 'is_apple_relay', 'first_name', 'locale', 'timezone', 'country_code',
  'consent_marketing', 'consent_habit', 'consent_badge', 'consent_updated_at', 'paused_until', 'sunset_state',
  'last_engaged_at', 'hard_bounced', 'complained', 'unsubscribe_token', 'signed_up_at', 'last_backup_at',
  'last_app_open_at', 'plan_started', 'created_at', 'updated_at',
];

const DAY = 86_400_000;

export class D1Store implements Store {
  constructor(private db: D1Database) {}

  getProfile(uid: string): Promise<ProfileRow | null> {
    return this.db.prepare('SELECT * FROM user_email_profile WHERE user_id = ?').bind(uid).first<ProfileRow>();
  }
  getProfileByToken(token: string): Promise<ProfileRow | null> {
    return this.db.prepare('SELECT * FROM user_email_profile WHERE unsubscribe_token = ?').bind(token).first<ProfileRow>();
  }
  getProfileByEmail(email: string): Promise<ProfileRow | null> {
    return this.db.prepare('SELECT * FROM user_email_profile WHERE email = ? LIMIT 1').bind(email.toLowerCase()).first<ProfileRow>();
  }

  async upsertProfile(row: Partial<ProfileRow> & { user_id: string }, now: number): Promise<void> {
    const existing = await this.getProfile(row.user_id);
    if (!existing) {
      const full: ProfileRow = {
        user_id: row.user_id, email: row.email ?? '', email_verified: row.email_verified ?? 1,
        is_apple_relay: row.is_apple_relay ?? 0, first_name: row.first_name ?? null,
        locale: row.locale ?? 'en', timezone: row.timezone ?? 'UTC', country_code: row.country_code ?? null,
        consent_marketing: row.consent_marketing ?? 'pending', consent_habit: row.consent_habit ?? 'pending',
        consent_badge: row.consent_badge ?? 'pending', consent_updated_at: row.consent_updated_at ?? null,
        paused_until: row.paused_until ?? null, sunset_state: row.sunset_state ?? 'active',
        last_engaged_at: row.last_engaged_at ?? null, hard_bounced: row.hard_bounced ?? 0, complained: row.complained ?? 0,
        unsubscribe_token: row.unsubscribe_token ?? newUnsubscribeToken(), signed_up_at: row.signed_up_at ?? null,
        last_backup_at: row.last_backup_at ?? null, last_app_open_at: row.last_app_open_at ?? null,
        plan_started: row.plan_started ?? 0, created_at: now, updated_at: now,
      };
      const cols = PROFILE_COLS;
      await this.db.prepare(
        `INSERT INTO user_email_profile (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`,
      ).bind(...cols.map(c => full[c] ?? null)).run();
      return;
    }
    const patchCols = PROFILE_COLS.filter(c => c !== 'user_id' && c !== 'created_at' && row[c] !== undefined);
    if (!patchCols.length) return;
    const sets = [...patchCols.map(c => `${c} = ?`), 'updated_at = ?'];
    await this.db.prepare(`UPDATE user_email_profile SET ${sets.join(', ')} WHERE user_id = ?`)
      .bind(...patchCols.map(c => row[c] ?? null), now, row.user_id).run();
  }

  async distinctTimezones(): Promise<string[]> {
    const r = await this.db.prepare('SELECT DISTINCT timezone AS tz FROM user_email_profile').all<{ tz: string }>();
    return r.results.map(x => x.tz);
  }

  async profilesInTimezones(zones: string[], limit: number, notDecided?: NotDecided): Promise<ProfileRow[]> {
    if (!zones.length || limit <= 0) return [];
    // Chunk `zones` into <=60 per D1 query so SQLite/D1's 100-bind-parameter
    // limit can NEVER throw even if readers span 100+ IANA timezones!
    const out: ProfileRow[] = [];
    const CHUNK = 60;
    for (let offset = 0; offset < zones.length && out.length < limit; offset += CHUNK) {
      const slice = zones.slice(offset, offset + CHUNK);
      const binds: unknown[] = [...slice];
      let sql = `SELECT * FROM user_email_profile p WHERE p.timezone IN (${slice.map(() => '?').join(',')}) AND p.email != ''`;
      if (notDecided?.signedUpMin != null) {
        sql += ' AND p.signed_up_at >= ?';
        binds.push(notDecided.signedUpMin);
      }
      if (notDecided?.signedUpMax != null) {
        sql += ' AND p.signed_up_at <= ?';
        binds.push(notDecided.signedUpMax);
      }
      for (const suffix of notDecided?.keySuffixes ?? []) {
        sql += ' AND NOT EXISTS (SELECT 1 FROM email_send_log l WHERE l.user_id = p.user_id AND l.email_id = ? AND l.idempotency_key = p.user_id || ?)';
        binds.push(notDecided?.emailId, suffix);
      }
      sql += ' ORDER BY p.updated_at ASC LIMIT ?';
      binds.push(limit - out.length);
      const r = await this.db.prepare(sql).bind(...binds).all<ProfileRow>();
      out.push(...r.results);
    }
    return out;
  }

  async sendCounts(uid: string, localYmd: string, now: number): Promise<SendCounts> {
    const r = await this.db.prepare(
      `SELECT
         SUM(CASE WHEN local_ymd = ? THEN 1 ELSE 0 END) AS today,
         SUM(CASE WHEN sent_at >= ? THEN 1 ELSE 0 END) AS last7d,
         SUM(CASE WHEN sent_at >= ? THEN 1 ELSE 0 END) AS last30d
       FROM email_send_log
       WHERE user_id = ? AND category != 'transactional' AND status IN ('sent','delivered')`,
    ).bind(localYmd, now - 7 * DAY, now - 30 * DAY, uid).first<{ today: number | null; last7d: number | null; last30d: number | null }>();
    return { today: Number(r?.today ?? 0), last7d: Number(r?.last7d ?? 0), last30d: Number(r?.last30d ?? 0) };
  }

  async hasDecided(uid: string, emailId: string, idempotencyKey: string): Promise<boolean> {
    const r = await this.db.prepare(
      'SELECT 1 AS x FROM email_send_log WHERE user_id = ? AND email_id = ? AND idempotency_key = ? LIMIT 1',
    ).bind(uid, emailId, idempotencyKey).first<{ x: number }>();
    return !!r;
  }

  async logSend(row: SendLogRow): Promise<'inserted' | 'duplicate'> {
    const cols: (keyof SendLogRow)[] = ['id', 'user_id', 'email_id', 'locale', 'subject_variant', 'category', 'scheduled_at', 'sent_at', 'esp_message_id', 'status', 'suppressed_reason', 'idempotency_key', 'local_ymd'];
    const res = await this.db.prepare(
      `INSERT OR IGNORE INTO email_send_log (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`,
    ).bind(...cols.map(c => row[c] ?? null)).run();
    return (res.meta?.changes ?? 1) > 0 ? 'inserted' : 'duplicate';
  }

  async updateSendByEspId(espId: string, patch: Partial<SendLogRow>): Promise<SendLogRow | null> {
    const row = await this.db.prepare('SELECT * FROM email_send_log WHERE esp_message_id = ? LIMIT 1').bind(espId).first<SendLogRow>();
    if (!row) return null;
    const cols = (Object.keys(patch) as (keyof SendLogRow)[]).filter(c => c !== 'id' && patch[c] !== undefined);
    if (cols.length) {
      await this.db.prepare(`UPDATE email_send_log SET ${cols.map(c => `${c} = ?`).join(', ')} WHERE id = ?`)
        .bind(...cols.map(c => patch[c] ?? null), row.id).run();
    }
    return { ...row, ...patch };
  }

  async budgetSent(dayUtc: string): Promise<number> {
    const r = await this.db.prepare('SELECT sent FROM send_budget WHERE day = ?').bind(dayUtc).first<{ sent: number }>();
    return Number(r?.sent ?? 0);
  }
  async budgetIncrement(dayUtc: string, n: number): Promise<void> {
    await this.db.prepare(
      'INSERT INTO send_budget (day, sent) VALUES (?, ?) ON CONFLICT(day) DO UPDATE SET sent = sent + excluded.sent',
    ).bind(dayUtc, n).run();
  }

  async getState(k: string): Promise<string | null> {
    const r = await this.db.prepare('SELECT v FROM scan_state WHERE k = ?').bind(k).first<{ v: string }>();
    return r?.v ?? null;
  }
  async setState(k: string, v: string): Promise<void> {
    await this.db.prepare('INSERT INTO scan_state (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v').bind(k, v).run();
  }

  async appendConsent(row: ConsentRow): Promise<void> {
    const cols: (keyof ConsentRow)[] = ['id', 'user_id', 'created_at', 'channel', 'action', 'source', 'consent_text_shown', 'consent_text_version', 'ip', 'user_agent'];
    await this.db.prepare(`INSERT INTO email_consent_log (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`)
      .bind(...cols.map(c => row[c] ?? null)).run();
  }
}

// In-memory twin with the same semantics (including the unique idempotency
// index). Used by the tests and by `wrangler dev` smoke runs.
export class MemoryStore implements Store {
  profiles = new Map<string, ProfileRow>();
  sends: SendLogRow[] = [];
  consents: ConsentRow[] = [];
  budget = new Map<string, number>();
  state = new Map<string, string>();

  async getProfile(uid: string) { return this.profiles.get(uid) ?? null; }
  async getProfileByToken(token: string) { return [...this.profiles.values()].find(p => p.unsubscribe_token === token) ?? null; }
  async getProfileByEmail(email: string) { return [...this.profiles.values()].find(p => p.email === email.toLowerCase()) ?? null; }
  async upsertProfile(row: Partial<ProfileRow> & { user_id: string }, now: number) {
    const existing = this.profiles.get(row.user_id);
    if (existing) {
      for (const [k, v] of Object.entries(row)) if (v !== undefined && k !== 'created_at') (existing as unknown as Record<string, unknown>)[k] = v;
      existing.updated_at = now;
      return;
    }
    this.profiles.set(row.user_id, {
      user_id: row.user_id, email: row.email ?? '', email_verified: row.email_verified ?? 1, is_apple_relay: row.is_apple_relay ?? 0,
      first_name: row.first_name ?? null, locale: row.locale ?? 'en', timezone: row.timezone ?? 'UTC', country_code: row.country_code ?? null,
      consent_marketing: row.consent_marketing ?? 'pending', consent_habit: row.consent_habit ?? 'pending', consent_badge: row.consent_badge ?? 'pending',
      consent_updated_at: row.consent_updated_at ?? null, paused_until: row.paused_until ?? null, sunset_state: row.sunset_state ?? 'active',
      last_engaged_at: row.last_engaged_at ?? null, hard_bounced: row.hard_bounced ?? 0, complained: row.complained ?? 0,
      unsubscribe_token: row.unsubscribe_token ?? newUnsubscribeToken(), signed_up_at: row.signed_up_at ?? null,
      last_backup_at: row.last_backup_at ?? null, last_app_open_at: row.last_app_open_at ?? null, plan_started: row.plan_started ?? 0,
      created_at: now, updated_at: now,
    });
  }
  async distinctTimezones() { return [...new Set([...this.profiles.values()].map(p => p.timezone))]; }
  async profilesInTimezones(zones: string[], limit: number, notDecided?: NotDecided) {
    const decided = (p: ProfileRow) => (notDecided?.keySuffixes ?? []).some(suffix =>
      this.sends.some(l => l.user_id === p.user_id && l.email_id === notDecided?.emailId && l.idempotency_key === p.user_id + suffix));
    const inWindow = (p: ProfileRow) => {
      if (notDecided?.signedUpMin != null && (p.signed_up_at == null || p.signed_up_at < notDecided.signedUpMin)) return false;
      if (notDecided?.signedUpMax != null && (p.signed_up_at == null || p.signed_up_at > notDecided.signedUpMax)) return false;
      return true;
    };
    return [...this.profiles.values()].filter(p => zones.includes(p.timezone) && p.email !== '' && inWindow(p) && !decided(p)).slice(0, limit);
  }
  async sendCounts(uid: string, localYmd: string, now: number) {
    const rows = this.sends.filter(s => s.user_id === uid && s.category !== 'transactional' && (s.status === 'sent' || s.status === 'delivered'));
    return {
      today: rows.filter(s => s.local_ymd === localYmd).length,
      last7d: rows.filter(s => (s.sent_at ?? 0) >= now - 7 * DAY).length,
      last30d: rows.filter(s => (s.sent_at ?? 0) >= now - 30 * DAY).length,
    };
  }
  async hasDecided(uid: string, emailId: string, key: string) {
    return this.sends.some(s => s.user_id === uid && s.email_id === emailId && s.idempotency_key === key);
  }
  async logSend(row: SendLogRow) {
    if (row.idempotency_key && this.sends.some(s => s.user_id === row.user_id && s.email_id === row.email_id && s.idempotency_key === row.idempotency_key)) return 'duplicate' as const;
    this.sends.push({ ...row });
    return 'inserted' as const;
  }
  async updateSendByEspId(espId: string, patch: Partial<SendLogRow>) {
    const row = this.sends.find(s => s.esp_message_id === espId);
    if (!row) return null;
    Object.assign(row, patch);
    return row;
  }
  async budgetSent(day: string) { return this.budget.get(day) ?? 0; }
  async budgetIncrement(day: string, n: number) { this.budget.set(day, (this.budget.get(day) ?? 0) + n); }
  async getState(k: string) { return this.state.get(k) ?? null; }
  async setState(k: string, v: string) { this.state.set(k, v); }
  async appendConsent(row: ConsentRow) { this.consents.push({ ...row }); }
}
