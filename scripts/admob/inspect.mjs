#!/usr/bin/env node
// Read-only AdMob v1 + v1beta (Write API) verification & mediation snapshot tool.
//
// Usage:
//   node scripts/admob/inspect.mjs            # verify account, apps, ad units & mediation groups
//   node scripts/admob/inspect.mjs --export   # also save a timestamped JSON snapshot to ~/.config/herbible-admob/snapshots/
import fs from 'node:fs';
import path from 'node:path';
import {
  ADMOB_SCOPES,
  CONFIG_DIR,
  DEFAULT_PUBLISHER_ID,
  admobFetch,
  admobListAll,
  loadClientCredentials,
  resolveTokenPath,
} from './lib.mjs';

const doExport = process.argv.includes('--export');
const pub = DEFAULT_PUBLISHER_ID;

const { clientId } = loadClientCredentials();
const gcpProjectNumber = clientId.split('-')[0] || '(unknown)';

// Inspect locally stored scopes (never prints token secrets)
const tokenPath = resolveTokenPath();
const tokenMeta = fs.existsSync(tokenPath) ? JSON.parse(fs.readFileSync(tokenPath, 'utf8')) : {};
const grantedScopes = String(tokenMeta.scope || '')
  .split(/\s+/)
  .filter(Boolean);
const missingScopes = ADMOB_SCOPES.filter((s) => !grantedScopes.includes(s));

console.log(`Checking AdMob API access for accounts/${pub} ...`);
console.log(`  GCP Project Number : ${gcpProjectNumber}`);
console.log(`  Granted Scopes     : ${grantedScopes.length ? grantedScopes.join(', ') : '(none)'}`);
if (missingScopes.length) {
  console.log(`  ⚠️  Missing Scopes  : ${missingScopes.join(', ')}`);
}
console.log('');

const accountsResp = await admobFetch('v1/accounts');
const allAccounts = accountsResp?.account || [];
console.log(`✔ v1/accounts OK (${allAccounts.length} accessible account${allAccounts.length === 1 ? '' : 's'}):`);
for (const a of allAccounts) {
  console.log(`  - ${a.name} (${a.currencyCode}, ${a.reportingTimeZone})`);
}

const account = allAccounts.find((a) => a.name === `accounts/${pub}`) || (await admobFetch(`v1/accounts/${pub}`));

async function probe(label, fn) {
  try {
    const res = await fn();
    console.log(`✔ ${label}: OK (${Array.isArray(res) ? res.length : 'yes'})`);
    return { ok: true, data: res };
  } catch (err) {
    const status = err.status || 'err';
    const msg = err.body?.error?.message || err.message;
    console.log(`✖ ${label}: FAILED (${status}) — ${msg}`);
    return { ok: false, status, error: msg, data: [] };
  }
}

console.log('\nProbing v1beta endpoints:');
const appsRes = await probe('v1beta/apps', () => admobListAll(`v1beta/accounts/${pub}/apps`, 'apps'));
const adUnitsRes = await probe('v1beta/adUnits', () => admobListAll(`v1beta/accounts/${pub}/adUnits`, 'adUnits'));
const adSourcesRes = await probe('v1beta/adSources', () => admobListAll(`v1beta/accounts/${pub}/adSources`, 'adSources'));

let mappingsRes = { ok: false, status: 'skipped', data: [] };
if (adUnitsRes.ok && adUnitsRes.data.length > 0) {
  const sampleUnit = adUnitsRes.data[0];
  // sampleUnit.name is "accounts/pub-.../adUnits/1234567890"
  mappingsRes = await probe(`v1beta/adUnitMappings (sample: ${sampleUnit.displayName})`, () =>
    admobListAll(`v1beta/${sampleUnit.name}/adUnitMappings`, 'adUnitMappings'),
  );
}

const groupsRes = await probe('v1beta/mediationGroups (Write API)', () =>
  admobListAll(`v1beta/accounts/${pub}/mediationGroups`, 'mediationGroups'),
);

// Probe 1-day v1 mediationReport (read-only)
const today = new Date();
const yesterday = new Date(today.getTime() - 24 * 3600 * 1000);
const toDateObj = (d) => ({ year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() });
const reportRes = await probe('v1/mediationReport:generate', () =>
  admobFetch(`v1/accounts/${pub}/mediationReport:generate`, {
    method: 'POST',
    body: {
      reportSpec: {
        dateRange: { startDate: toDateObj(yesterday), endDate: toDateObj(yesterday) },
        dimensions: ['PLATFORM'],
        metrics: ['ESTIMATED_EARNINGS', 'IMPRESSIONS'],
      },
    },
  }),
);

const apps = appsRes.data;
const adUnits = adUnitsRes.data;
const adSources = adSourcesRes.data;
const mediationGroups = groupsRes.data;

if (apps.length) {
  console.log('\nApps:');
  for (const a of apps) {
    console.log(`  - ${a.manualAppInfo?.displayName || a.linkedAppInfo?.displayName || a.appId} [${a.platform}] (${a.appId}) state=${a.appApprovalState || '-'}`);
  }
}

if (adUnits.length) {
  console.log(`\nAd Units (${adUnits.length}):`);
  for (const u of adUnits) {
    console.log(`  - ${u.displayName} [${u.adFormat}] (${u.adUnitId}) app=${u.appId}`);
  }
}

if (mediationGroups.length) {
  console.log(`\nMediation Groups (${mediationGroups.length}):`);
  for (const g of mediationGroups) {
    const lines = g.mediationGroupLines ? Object.keys(g.mediationGroupLines).length : 0;
    const geos = g.targeting?.targetedRegionCodes?.join(',') || 'ALL';
    console.log(`  - [${g.state}] ${g.displayName} | ${g.targeting?.platform}/${g.targeting?.format} | geos=${geos} | lines=${lines} | id=${g.mediationGroupId}`);
  }
}

if (!groupsRes.ok && groupsRes.status === 403) {
  console.log('\n⚠️  v1beta/mediationGroups returned 403 PERMISSION_DENIED.');
  if (missingScopes.length) {
    console.log(`   Cause: missing OAuth scope(s): ${missingScopes.join(', ')}. Re-run: node scripts/admob/auth.mjs`);
  } else {
    console.log('   All 3 OAuth scopes ARE granted, so this is a Google server-side allowlist / role gate:');
    console.log(`   1. Publisher ID       : ${pub}`);
    console.log(`   2. GCP Project Number : ${gcpProjectNumber}`);
    console.log('   AdMob Mediation / Write API (v1beta mediationGroups, adUnits.create, adUnitMappings) is');
    console.log('   allowlisted by Google per Publisher ID + GCP Project Number (and requires AdMob Admin role).');
    console.log('   Check with your Google AM whether Write API was allowlisted on THIS project number or another GCP project.');
  }
}

if (doExport) {
  const snapDir = path.join(CONFIG_DIR, 'snapshots');
  fs.mkdirSync(snapDir, { recursive: true, mode: 0o700 });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const outPath = path.join(snapDir, `admob-${pub}-${stamp}.json`);
  fs.writeFileSync(
    outPath,
    JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        gcpProjectNumber,
        account,
        apps,
        adUnits,
        adSourcesCount: adSources.length,
        mediationGroups,
        mediationGroupsStatus: groupsRes.ok ? 'OK' : `ERROR_${groupsRes.status}`,
      },
      null,
      2,
    ) + '\n',
    { mode: 0o600 },
  );
  console.log(`\n📦 Snapshot saved to: ${outPath}`);
}
