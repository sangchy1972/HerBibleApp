// Firestore + Firebase Auth over REST with a service account — no Admin SDK
// (it does not run on Workers). Three calls, all bounded to the free tiers:
//   1. an OAuth token from a self-signed RS256 JWT (cached ~55 min)
//   2. runQuery on `users` for documents whose `updatedAt` moved past the
//      cursor — the incremental scan that keeps Spark's 50k reads/day untouched
//   3. accounts:lookup for the reader's email / display name / providers
import { normalizeLocale } from './copy';

export interface ServiceAccount { client_email: string; private_key: string; project_id?: string }

export interface BackupDoc {
  uid: string;
  updatedAt: number;            // ms
  updatedAtIso: string;         // verbatim, for the next cursor
  schema: number | null;
  payload: string | null;       // the JSON string the app wrote
}

export interface AuthUser {
  uid: string;
  email: string | null;
  emailVerified: boolean;
  displayName: string | null;
  providerIds: string[];
  isAppleRelay: boolean;
  languageCode: string | null;
}

const SCOPES = [
  'https://www.googleapis.com/auth/datastore',
  'https://www.googleapis.com/auth/identitytoolkit',
].join(' ');

function b64url(data: ArrayBuffer | string): string {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : new Uint8Array(data);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function pemToDer(pem: string): ArrayBuffer {
  const body = pem.replace(/-----[A-Z ]+-----/g, '').replace(/\s+/g, '');
  const bin = atob(body);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out.buffer;
}

export function buildJwtClaims(sa: ServiceAccount, nowMs: number, scope: string = SCOPES): Record<string, unknown> {
  const iat = Math.floor(nowMs / 1000);
  return { iss: sa.client_email, scope, aud: 'https://oauth2.googleapis.com/token', iat, exp: iat + 3600 };
}

export async function signJwt(sa: ServiceAccount, claims: Record<string, unknown>): Promise<string> {
  const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const payload = b64url(JSON.stringify(claims));
  const key = await crypto.subtle.importKey('pkcs8', pemToDer(sa.private_key), { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(`${header}.${payload}`));
  return `${header}.${payload}.${b64url(sig)}`;
}

let cached: { token: string; exp: number; email: string } | null = null;

export async function getAccessToken(sa: ServiceAccount, fetchImpl: typeof fetch = fetch, nowMs = Date.now()): Promise<string> {
  if (cached && cached.email === sa.client_email && cached.exp - 60_000 > nowMs) return cached.token;
  const jwt = await signJwt(sa, buildJwtClaims(sa, nowMs));
  const res = await fetchImpl('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: `grant_type=${encodeURIComponent('urn:ietf:params:oauth:grant-type:jwt-bearer')}&assertion=${jwt}`,
  });
  if (!res.ok) throw new Error(`oauth token ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const j = await res.json() as { access_token: string; expires_in: number };
  cached = { token: j.access_token, exp: nowMs + (j.expires_in ?? 3600) * 1000, email: sa.client_email };
  return j.access_token;
}

export function parseServiceAccount(json: string): ServiceAccount {
  const sa = JSON.parse(json) as ServiceAccount;
  if (!sa.client_email || !sa.private_key) throw new Error('service account JSON missing client_email/private_key');
  return sa;
}

// Firestore's typed value envelope → the three fields we read.
export function parseBackupDoc(doc: { name?: string; fields?: Record<string, Record<string, unknown>> } | null | undefined): BackupDoc | null {
  if (!doc?.name || !doc.fields) return null;
  const uid = doc.name.split('/').pop() ?? '';
  const ts = doc.fields.updatedAt?.timestampValue;
  if (!uid || typeof ts !== 'string') return null;
  const ms = Date.parse(ts);
  if (!Number.isFinite(ms)) return null;
  const schemaRaw = doc.fields.schema?.integerValue ?? doc.fields.schema?.doubleValue;
  return {
    uid,
    updatedAt: ms,
    updatedAtIso: ts,
    schema: schemaRaw != null ? Number(schemaRaw) : null,
    payload: typeof doc.fields.payload?.stringValue === 'string' ? (doc.fields.payload.stringValue as string) : null,
  };
}

export function buildScanQuery(sinceIso: string | null, limit: number): Record<string, unknown> {
  const q: Record<string, unknown> = {
    from: [{ collectionId: 'users' }],
    orderBy: [{ field: { fieldPath: 'updatedAt' }, direction: 'ASCENDING' }],
    limit,
  };
  if (sinceIso) {
    q.where = { fieldFilter: { field: { fieldPath: 'updatedAt' }, op: 'GREATER_THAN', value: { timestampValue: sinceIso } } };
  }
  return { structuredQuery: q };
}

export async function queryBackupsSince(
  token: string, projectId: string, sinceIso: string | null, limit: number, fetchImpl: typeof fetch = fetch,
): Promise<BackupDoc[]> {
  const url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents:runQuery`;
  const res = await fetchImpl(url, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify(buildScanQuery(sinceIso, limit)),
  });
  if (!res.ok) throw new Error(`firestore runQuery ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const rows = await res.json() as { document?: { name: string; fields: Record<string, Record<string, unknown>> } }[];
  const out: BackupDoc[] = [];
  for (const r of rows) { const d = parseBackupDoc(r.document); if (d) out.push(d); }
  return out;
}

export function parseAuthLookup(json: unknown, uid: string): AuthUser | null {
  const users = (json as { users?: Record<string, unknown>[] })?.users;
  const u = users?.find(x => x.localId === uid) ?? users?.[0];
  if (!u) return null;
  const email = typeof u.email === 'string' ? u.email.toLowerCase() : null;
  const providers = Array.isArray(u.providerUserInfo)
    ? (u.providerUserInfo as { providerId?: string }[]).map(p => String(p.providerId ?? '')).filter(Boolean)
    : [];
  return {
    uid,
    email,
    emailVerified: u.emailVerified === true,
    displayName: typeof u.displayName === 'string' && u.displayName.trim() ? u.displayName.trim() : null,
    providerIds: providers,
    isAppleRelay: !!email && email.endsWith('@privaterelay.appleid.com'),
    languageCode: typeof u.language === 'string' ? normalizeLocale(u.language) : null,
  };
}

export async function lookupAuthUser(token: string, projectId: string, uid: string, fetchImpl: typeof fetch = fetch): Promise<AuthUser | null> {
  const res = await fetchImpl(`https://identitytoolkit.googleapis.com/v1/projects/${projectId}/accounts:lookup`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ localId: [uid] }),
  });
  if (!res.ok) throw new Error(`accounts:lookup ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return parseAuthLookup(await res.json(), uid);
}

// "Ana Sousa" → "Ana"; a single token or an email-shaped name → null (the
// renderer then drops the greeting name rather than saying "Hi ana123,").
export function firstNameFrom(displayName: string | null | undefined): string | null {
  if (!displayName) return null;
  const first = displayName.trim().split(/\s+/)[0] ?? '';
  if (!first || first.includes('@') || /\d/.test(first) || first.length > 24) return null;
  return first;
}
