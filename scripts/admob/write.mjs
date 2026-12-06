#!/usr/bin/env node
// Safe AdMob Write API (v1beta) helper for Her Bible.
//
// Safety rules baked in:
//   1. DRY-RUN BY DEFAULT — prints the exact before/after diff and payload;
//      nothing mutates AdMob unless `--apply` is explicitly passed.
//   2. AUTO-BACKUP — every `--apply` first saves the current remote object to
//      `~/.config/herbible-admob/snapshots/` before issuing PATCH/POST.
//
// Supported commands:
//   node scripts/admob/write.mjs set-floor \
//     --group <mediationGroupId> --line <lineId> --ecpm <usd> [--apply]
//
//   node scripts/admob/write.mjs set-line-state \
//     --group <mediationGroupId> --line <lineId> --state <ENABLED|DISABLED> [--apply]
//
//   node scripts/admob/write.mjs patch-group \
//     --group <mediationGroupId> --file <patch.json> --mask <updateMask> [--apply]
import fs from 'node:fs';
import path from 'node:path';
import { CONFIG_DIR, DEFAULT_PUBLISHER_ID, admobFetch } from './lib.mjs';

function parseArgs(argv) {
  const cmd = argv[2];
  const flags = {};
  for (let i = 3; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const k = a.slice(2);
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) {
        flags[k] = true;
      } else {
        flags[k] = next;
        i++;
      }
    }
  }
  return { cmd, flags };
}

function savePreWriteBackup(label, obj) {
  const snapDir = path.join(CONFIG_DIR, 'snapshots');
  fs.mkdirSync(snapDir, { recursive: true, mode: 0o700 });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const out = path.join(snapDir, `prewrite-${label}-${stamp}.json`);
  fs.writeFileSync(out, JSON.stringify(obj, null, 2) + '\n', { mode: 0o600 });
  return out;
}

function usdToMicros(usdStr) {
  const n = Number(usdStr);
  if (!Number.isFinite(n) || n < 0) throw new Error(`Invalid --ecpm value: ${usdStr}`);
  return String(Math.round(n * 1_000_000));
}

const { cmd, flags } = parseArgs(process.argv);
const pub = flags.publisher || DEFAULT_PUBLISHER_ID;
const apply = Boolean(flags.apply);

if (!cmd || cmd === '--help' || cmd === '-h') {
  console.log(`Her Bible AdMob Write API helper (dry-run by default; pass --apply to write)

Commands:
  set-floor      --group <id> --line <lineId> --ecpm <usd> [--apply]
  set-line-state --group <id> --line <lineId> --state <ENABLED|DISABLED> [--apply]
  patch-group    --group <id> --file <patch.json> --mask <updateMask> [--apply]
`);
  process.exit(0);
}

const groupId = flags.group;
if (!groupId) throw new Error('Missing required flag: --group <mediationGroupId>');

const groupResource = `v1beta/accounts/${pub}/mediationGroups/${groupId}`;
const current = await admobFetch(groupResource);

if (cmd === 'set-floor' || cmd === 'set-line-state') {
  const lineId = flags.line;
  if (!lineId) throw new Error('Missing required flag: --line <lineId>');
  const lines = current.mediationGroupLines || {};
  const existingLine = lines[lineId];
  if (!existingLine) {
    throw new Error(
      `Line "${lineId}" not found in group ${groupId}. Available lines: ${Object.keys(lines).join(', ')}`,
    );
  }

  const nextLine = structuredClone(existingLine);
  if (cmd === 'set-floor') {
    if (flags.ecpm == null) throw new Error('Missing required flag: --ecpm <usd>');
    nextLine.cpmMode = 'MANUAL';
    nextLine.cpmMicros = usdToMicros(flags.ecpm);
  } else {
    const st = String(flags.state || '').toUpperCase();
    if (st !== 'ENABLED' && st !== 'DISABLED') {
      throw new Error(`--state must be ENABLED or DISABLED (got "${flags.state}")`);
    }
    nextLine.state = st;
  }

  console.log(`Group : ${current.displayName} (${groupId})`);
  console.log(`Line  : ${existingLine.displayName || lineId} (${lineId})`);
  console.log(`Before: state=${existingLine.state}, cpmMode=${existingLine.cpmMode}, cpmMicros=${existingLine.cpmMicros}`);
  console.log(`After : state=${nextLine.state}, cpmMode=${nextLine.cpmMode}, cpmMicros=${nextLine.cpmMicros}`);

  const patchBody = {
    mediationGroupLines: {
      ...lines,
      [lineId]: nextLine,
    },
  };

  if (!apply) {
    console.log('\n[DRY-RUN] No changes sent to AdMob. Re-run with --apply to commit.');
    process.exit(0);
  }

  const backupPath = savePreWriteBackup(`group-${groupId}`, current);
  console.log(`\n📦 Pre-write backup saved: ${backupPath}`);
  const updated = await admobFetch(`${groupResource}?updateMask=mediation_group_lines`, {
    method: 'PATCH',
    body: patchBody,
  });
  console.log(`✅ Updated mediation group ${updated.mediationGroupId} (${updated.displayName})`);
  process.exit(0);
}

if (cmd === 'patch-group') {
  if (!flags.file || !flags.mask) {
    throw new Error('patch-group requires --file <patch.json> and --mask <updateMask>');
  }
  const patchBody = JSON.parse(fs.readFileSync(flags.file, 'utf8'));
  console.log(`Group     : ${current.displayName} (${groupId})`);
  console.log(`UpdateMask: ${flags.mask}`);
  console.log(`Payload   :\n${JSON.stringify(patchBody, null, 2)}`);
  if (!apply) {
    console.log('\n[DRY-RUN] No changes sent to AdMob. Re-run with --apply to commit.');
    process.exit(0);
  }
  const backupPath = savePreWriteBackup(`group-${groupId}`, current);
  console.log(`\n📦 Pre-write backup saved: ${backupPath}`);
  const updated = await admobFetch(`${groupResource}?updateMask=${encodeURIComponent(flags.mask)}`, {
    method: 'PATCH',
    body: patchBody,
  });
  console.log(`✅ Patched mediation group ${updated.mediationGroupId} (${updated.displayName})`);
  process.exit(0);
}

throw new Error(`Unknown command: ${cmd}`);
