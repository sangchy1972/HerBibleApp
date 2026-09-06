// Shared types for the email Worker. Deliberately self-contained: the Worker is
// type-checked by the App's root `tsc` (no @cloudflare/workers-types), so the
// handful of Cloudflare runtime shapes we touch are declared here as the
// minimal structural subset we actually call.

export type Locale = 'en' | 'es' | 'pt' | 'fr' | 'de' | 'zh-Hans' | 'zh-Hant';
export const LOCALES: readonly Locale[] = ['en', 'es', 'pt', 'fr', 'de', 'zh-Hans', 'zh-Hant'];

export type Category = 'transactional' | 'habit' | 'badge' | 'content' | 'lifecycle';

export interface CopyBrand {
  name: string;
  icon_url: string;
  icon_alt: string;
  has_own_edition: boolean;
  translation_code: string;
  translation_name: string;
  tagline: string;
  sender_name_tx: string;
  sender_name_marketing: string;
  company_legal_name: string;
  company_address: string;
}

// One email's copy: `_category` / `_priority` are metadata; every other key is a
// user-facing string that may carry {{variables}}. Key ORDER is the block order.
export interface CopyEmail {
  _category: Category;
  _priority: number;
  _note?: string;
  [key: string]: string | number | undefined;
}

export interface CopyPack {
  _meta: { locale: string; version: string; updated: string };
  brand: CopyBrand;
  common: Record<string, string>;
  prefs: Record<string, string>;      // preference centre / unsubscribe / go pages
  emails: Record<string, CopyEmail>;
}

// ── Cloudflare D1, the subset we use ─────────────────────────────────────────
export interface D1Result<T = unknown> { results: T[]; success: boolean }
export interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = unknown>(column?: string): Promise<T | null>;
  all<T = unknown>(): Promise<D1Result<T>>;
  run(): Promise<{ success: boolean; meta?: { changes?: number } }>;
}
export interface D1Database {
  prepare(sql: string): D1PreparedStatement;
  batch<T = unknown>(statements: D1PreparedStatement[]): Promise<D1Result<T>[]>;
}

export interface Env {
  DB: D1Database;
  // Secrets (wrangler secret put) — never in wrangler.toml, never in git.
  BREVO_API_KEY: string;
  FIREBASE_SERVICE_ACCOUNT_JSON: string;
  WEBHOOK_SECRET: string;
  // Plain vars (wrangler.toml [vars]).
  PUBLIC_BASE_URL: string;
  FROM_ADDRESS: string;
  REPLY_TO: string;
  ASSET_BASE: string;
  DAILY_SEND_BUDGET: string;
  WEEKLY_CAP: string;
  FIREBASE_PROJECT_ID: string;
  WELCOME_PLAN_SLUG?: string;
  IOS_STORE_URL: string;
  ANDROID_STORE_URL: string;
  SCAN_LIMIT?: string;
  MAX_SENDS_PER_RUN?: string;
  DEVOTIONAL_START_YMD?: string;   // unset = the weekly devotional never fires
  HERO_READY?: string;             // "1" once the hero watercolours are on the CDN
  SEND_ALLOWLIST?: string;         // launch gate: comma-separated addresses; empty = everyone
  ANDROID_CERT_SHA256?: string;    // Play App Signing cert fingerprint(s) for assetlinks.json
}
