#!/usr/bin/env node
// One-time Desktop OAuth 2.0 + PKCE login for AdMob Write API.
//
// Usage:
//   node scripts/admob/auth.mjs             # opens default browser automatically
//   node scripts/admob/auth.mjs --no-open   # prints URL to paste into a specific Chrome profile
import crypto from 'node:crypto';
import http from 'node:http';
import { execFile } from 'node:child_process';
import { ADMOB_SCOPES, loadClientCredentials, resolveTokenPath, saveToken } from './lib.mjs';

const noOpen = process.argv.includes('--no-open');
const { secretPath, clientId, clientSecret, authUri, tokenUri } = loadClientCredentials();

function base64url(buf) {
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

const codeVerifier = base64url(crypto.randomBytes(32));
const codeChallenge = base64url(crypto.createHash('sha256').update(codeVerifier).digest());
const state = base64url(crypto.randomBytes(16));

const server = http.createServer();

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const { port } = server.address();
const redirectUri = `http://127.0.0.1:${port}/oauth2callback`;

const authUrl = new URL(authUri);
authUrl.searchParams.set('client_id', clientId);
authUrl.searchParams.set('redirect_uri', redirectUri);
authUrl.searchParams.set('response_type', 'code');
authUrl.searchParams.set('scope', ADMOB_SCOPES.join(' '));
authUrl.searchParams.set('access_type', 'offline');
authUrl.searchParams.set('prompt', 'consent');
authUrl.searchParams.set('state', state);
authUrl.searchParams.set('code_challenge', codeChallenge);
authUrl.searchParams.set('code_challenge_method', 'S256');
authUrl.searchParams.set('login_hint', 'Sangchy1972@gmail.com');

console.log(`Loaded OAuth client from: ${secretPath}`);
console.log(`Listening for callback on: ${redirectUri}\n`);
console.log('1) Sign in with your AdMob Admin Google account (Sangchy1972@gmail.com)');
console.log('2) If Google warns "App not verified", click Advanced -> Go to AdMob Write API Ops (unsafe)');
console.log('3) Check ALL 3 AdMob permission checkboxes and click Continue.\n');
console.log('Authorization URL (copy into Chrome if needed):\n' + authUrl.toString() + '\n');

if (!noOpen && process.platform === 'darwin') {
  execFile('open', [authUrl.toString()], () => {});
}

const timeout = setTimeout(() => {
  console.error('\nTimed out after 5 minutes waiting for OAuth callback.');
  server.close();
  process.exit(1);
}, 5 * 60_000);

server.on('request', async (req, res) => {
  try {
    const reqUrl = new URL(req.url || '/', `http://127.0.0.1:${port}`);
    if (reqUrl.pathname !== '/oauth2callback') {
      res.writeHead(404);
      res.end('Not found');
      return;
    }
    const err = reqUrl.searchParams.get('error');
    if (err) {
      res.writeHead(400, { 'content-type': 'text/html; charset=utf-8' });
      res.end(`<h2>Authorization failed: ${err}</h2><p>Return to terminal for details.</p>`);
      console.error(`\nOAuth error returned by Google: ${err}`);
      clearTimeout(timeout);
      server.close();
      process.exit(1);
    }
    if (reqUrl.searchParams.get('state') !== state) {
      res.writeHead(400, { 'content-type': 'text/plain' });
      res.end('State mismatch');
      return;
    }
    const code = reqUrl.searchParams.get('code');
    if (!code) {
      res.writeHead(400, { 'content-type': 'text/plain' });
      res.end('Missing authorization code');
      return;
    }

    const tokenRes = await fetch(tokenUri, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
        code_verifier: codeVerifier,
      }),
    });
    const tokenData = await tokenRes.json();
    if (!tokenRes.ok || !tokenData.access_token) {
      res.writeHead(500, { 'content-type': 'text/html; charset=utf-8' });
      res.end('<h2>Token exchange failed</h2><p>Check terminal output.</p>');
      console.error('\nToken exchange failed:', tokenRes.status, tokenData);
      clearTimeout(timeout);
      server.close();
      process.exit(1);
    }

    const now = Date.now();
    const savedPath = saveToken({
      access_token: tokenData.access_token,
      refresh_token: tokenData.refresh_token,
      token_type: tokenData.token_type || 'Bearer',
      scope: tokenData.scope,
      expiry_date: now + Number(tokenData.expires_in || 3600) * 1000,
      obtained_at: new Date(now).toISOString(),
    });

    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end(
      '<!doctype html><html><body style="font-family:-apple-system,sans-serif;padding:40px;max-width:520px;margin:auto">' +
      '<h2>AdMob Write API authorized</h2>' +
      '<p>Token saved locally. You can close this tab and return to your terminal.</p>' +
      '</body></html>',
    );

    console.log(`✅ Authorized! Token saved (chmod 600) to:\n   ${savedPath}`);
    console.log(`   refresh_token present: ${Boolean(tokenData.refresh_token)}`);
    console.log(`   scopes granted: ${tokenData.scope || '(none)'}`);
    console.log('\nNext step — verify live API access:');
    console.log('   node scripts/admob/inspect.mjs');

    clearTimeout(timeout);
    server.close();
  } catch (e) {
    console.error('\nUnexpected OAuth callback error:', e);
    try {
      res.writeHead(500);
      res.end('Internal error');
    } catch {}
    clearTimeout(timeout);
    server.close();
    process.exit(1);
  }
});
