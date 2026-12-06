// Shared config, OAuth token refresh, and HTTP helpers for Her Bible's AdMob
// Write API CLI tools (zero third-party dependencies — Node 20+ built-ins only).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(__dirname, '..', '..');
export const CONFIG_DIR = path.join(os.homedir(), '.config', 'herbible-admob');
export const DEFAULT_PUBLISHER_ID = process.env.ADMOB_PUBLISHER_ID || 'pub-4656643588243987';

export const ADMOB_SCOPES = [
  'https://www.googleapis.com/auth/admob.monetization',
  'https://www.googleapis.com/auth/admob.readonly',
  'https://www.googleapis.com/auth/admob.report',
];

export function resolveClientSecretPath() {
  const candidates = [
    process.env.ADMOB_CLIENT_SECRET,
    path.join(CONFIG_DIR, 'client_secret.json'),
    path.join(REPO_ROOT, 'client_secret.json'),
  ].filter(Boolean);
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error(
    `client_secret.json not found. Place it at:\n  ${path.join(CONFIG_DIR, 'client_secret.json')}\n  (or ${path.join(REPO_ROOT, 'client_secret.json')})`,
  );
}

export function resolveTokenPath() {
  return process.env.ADMOB_TOKEN_PATH || path.join(CONFIG_DIR, 'token.json');
}

export function loadClientCredentials() {
  const secretPath = resolveClientSecretPath();
  const raw = JSON.parse(fs.readFileSync(secretPath, 'utf8'));
  const cfg = raw.installed || raw.web;
  if (!cfg?.client_id || !cfg?.client_secret) {
    throw new Error(`Invalid OAuth JSON at ${secretPath}: missing installed.client_id / client_secret`);
  }
  return {
    secretPath,
    clientId: cfg.client_id,
    clientSecret: cfg.client_secret,
    authUri: cfg.auth_uri || 'https://accounts.google.com/o/oauth2/v2/auth',
    tokenUri: cfg.token_uri || 'https://oauth2.googleapis.com/token',
  };
}

export function saveToken(tokenObj) {
  const tokenPath = resolveTokenPath();
  fs.mkdirSync(path.dirname(tokenPath), { recursive: true, mode: 0o700 });
  fs.writeFileSync(tokenPath, JSON.stringify(tokenObj, null, 2) + '\n', { mode: 0o600 });
  try { fs.chmodSync(tokenPath, 0o600); } catch {}
  return tokenPath;
}

export async function getAccessToken() {
  const tokenPath = resolveTokenPath();
  if (!fs.existsSync(tokenPath)) {
    throw new Error(`No token found at ${tokenPath}. Run:\n  node scripts/admob/auth.mjs`);
  }
  const token = JSON.parse(fs.readFileSync(tokenPath, 'utf8'));
  const now = Date.now();
  if (token.access_token && typeof token.expiry_date === 'number' && token.expiry_date - now > 60_000) {
    return token.access_token;
  }
  if (!token.refresh_token) {
    throw new Error(`Token at ${tokenPath} is expired and has no refresh_token. Re-run:\n  node scripts/admob/auth.mjs`);
  }
  const { clientId, clientSecret, tokenUri } = loadClientCredentials();
  const body = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    refresh_token: token.refresh_token,
    grant_type: 'refresh_token',
  });
  const res = await fetch(tokenUri, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body,
  });
  const data = await res.json();
  if (!res.ok || !data.access_token) {
    throw new Error(`Failed to refresh AdMob token (${res.status}): ${JSON.stringify(data)}\nRe-run: node scripts/admob/auth.mjs`);
  }
  const updated = {
    ...token,
    access_token: data.access_token,
    token_type: data.token_type || token.token_type || 'Bearer',
    scope: data.scope || token.scope,
    expiry_date: now + Number(data.expires_in || 3600) * 1000,
    refreshed_at: new Date(now).toISOString(),
  };
  saveToken(updated);
  return updated.access_token;
}

export async function admobFetch(apiPath, { method = 'GET', body, accessToken } = {}) {
  const tok = accessToken || (await getAccessToken());
  const url = apiPath.startsWith('http') ? apiPath : `https://admob.googleapis.com/${apiPath.replace(/^\/+/, '')}`;
  const res = await fetch(url, {
    method,
    headers: {
      authorization: `Bearer ${tok}`,
      ...(body != null ? { 'content-type': 'application/json' } : {}),
    },
    ...(body != null ? { body: typeof body === 'string' ? body : JSON.stringify(body) } : {}),
  });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch {}
  if (!res.ok) {
    const err = new Error(`AdMob API ${method} ${apiPath} failed (${res.status}): ${text.slice(0, 600)}`);
    err.status = res.status;
    err.body = json ?? text;
    throw err;
  }
  return json;
}

export async function admobListAll(apiPath, listKey) {
  const items = [];
  let pageToken = '';
  const sep = apiPath.includes('?') ? '&' : '?';
  for (let i = 0; i < 50; i++) {
    const url = pageToken ? `${apiPath}${sep}pageSize=100&pageToken=${encodeURIComponent(pageToken)}` : `${apiPath}${sep}pageSize=100`;
    const data = await admobFetch(url);
    if (Array.isArray(data?.[listKey])) items.push(...data[listKey]);
    if (!data?.nextPageToken) break;
    pageToken = data.nextPageToken;
  }
  return items;
}
