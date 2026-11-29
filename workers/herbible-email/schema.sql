-- Her Bible email — Cloudflare D1 schema (01-integration-spec.md §1).
-- Apply: npx wrangler d1 execute herbible-email --remote --file=schema.sql
-- Every statement is idempotent so re-running is safe.

CREATE TABLE IF NOT EXISTS user_email_profile (
  user_id            TEXT PRIMARY KEY,           -- Firebase UID
  email              TEXT NOT NULL,
  email_verified     INTEGER NOT NULL DEFAULT 1, -- provider sign-ins arrive verified; magic link IS the verification
  is_apple_relay     INTEGER NOT NULL DEFAULT 0,
  first_name         TEXT,
  locale             TEXT NOT NULL DEFAULT 'en', -- follows the app's uilang, never the browser
  timezone           TEXT NOT NULL DEFAULT 'UTC',
  country_code       TEXT,
  consent_marketing  TEXT NOT NULL DEFAULT 'pending', -- granted / denied / pending
  consent_habit      TEXT NOT NULL DEFAULT 'pending', -- true / false / pending
  consent_badge      TEXT NOT NULL DEFAULT 'pending',
  consent_updated_at INTEGER,                    -- newest of: app consent record, preference centre, unsubscribe
  paused_until       INTEGER,
  sunset_state       TEXT NOT NULL DEFAULT 'active', -- active / throttled / suspended
  last_engaged_at    INTEGER,
  hard_bounced       INTEGER NOT NULL DEFAULT 0,
  complained         INTEGER NOT NULL DEFAULT 0,
  unsubscribe_token  TEXT NOT NULL UNIQUE,       -- long random; never the uid or an email hash
  signed_up_at       INTEGER,                    -- first time the backup doc was seen
  last_backup_at     INTEGER,                    -- Firestore updatedAt of the last snapshot we read
  last_app_open_at   INTEGER,                    -- derived from the backup's activity dates
  plan_started       INTEGER NOT NULL DEFAULT 0, -- any plan day ever completed (welcome #2 suppression)
  created_at         INTEGER NOT NULL,
  updated_at         INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_profile_locale ON user_email_profile(locale, timezone);
CREATE INDEX IF NOT EXISTS ix_profile_signed_up ON user_email_profile(signed_up_at);
-- Covering timezone lookup + ORDER BY updated_at ASC for distinctTimezones()
-- and profilesInTimezones(). Without a timezone-leading index every cron tick
-- full-scanned user_email_profile and hit Cloudflare D1's 5M daily rows_read cap.
CREATE INDEX IF NOT EXISTS ix_profile_tz_updated ON user_email_profile(timezone, updated_at);

-- Append-only; never delete (CASL / LGPD evidence — the exact text she agreed to).
CREATE TABLE IF NOT EXISTS email_consent_log (
  id                   TEXT PRIMARY KEY,
  user_id              TEXT NOT NULL,
  created_at           INTEGER NOT NULL,
  channel              TEXT NOT NULL,   -- marketing / habit / badge
  action               TEXT NOT NULL,   -- granted / revoked
  source               TEXT NOT NULL,   -- signup_form / soft_ask_after_first_plan / preference_center / unsubscribe_link / one_click
  consent_text_shown   TEXT,
  consent_text_version TEXT,
  ip                   TEXT,
  user_agent           TEXT
);
CREATE INDEX IF NOT EXISTS ix_consent_user ON email_consent_log(user_id, created_at);

-- One row per send ATTEMPT — suppressed candidates included, with the reason.
CREATE TABLE IF NOT EXISTS email_send_log (
  id                 TEXT PRIMARY KEY,
  user_id            TEXT NOT NULL,
  email_id           TEXT NOT NULL,
  locale             TEXT NOT NULL,
  subject_variant    TEXT,
  category           TEXT NOT NULL,
  scheduled_at       INTEGER,
  sent_at            INTEGER,
  esp_message_id     TEXT,
  status             TEXT NOT NULL,     -- queued / sent / delivered / bounced / dropped / suppressed / deferred
  opened_at          INTEGER,
  first_clicked_at   INTEGER,
  suppressed_reason  TEXT,
  idempotency_key    TEXT,
  local_ymd          TEXT               -- the reader's local calendar day, for the daily cap
);
-- Replay safety: (user, email, key) can only ever be sent once. NULL keys are
-- distinct in SQLite, so suppressed rows without a key never collide.
CREATE UNIQUE INDEX IF NOT EXISTS ux_send_idem ON email_send_log(user_id, email_id, idempotency_key);
CREATE INDEX IF NOT EXISTS ix_send_user_time ON email_send_log(user_id, sent_at);
CREATE INDEX IF NOT EXISTS ix_send_esp ON email_send_log(esp_message_id);

-- Badge tiering is CONFIG, never code (spec §1.4).
CREATE TABLE IF NOT EXISTS badge_email_config (
  badge_id                 TEXT PRIMARY KEY,
  email_tier               TEXT NOT NULL,   -- S / A / B / C / none
  rarity_percent           REAL,
  milestone_stat_line_key  TEXT,
  hero_image_template      TEXT
);

-- The ESP's daily allowance (Brevo free: 300/day) as a shared counter.
CREATE TABLE IF NOT EXISTS send_budget (
  day   TEXT PRIMARY KEY,   -- UTC YYYY-MM-DD (Brevo resets its quota on UTC days)
  sent  INTEGER NOT NULL DEFAULT 0
);

-- Cursor state for the incremental Firestore scan and other singletons.
CREATE TABLE IF NOT EXISTS scan_state (
  k  TEXT PRIMARY KEY,
  v  TEXT NOT NULL
);
