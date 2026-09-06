#!/usr/bin/env node
// 把一批 daily-verse JSON 的 id 平移到全局唯一号段，day 字段不动。
//
// 为什么需要：线上第一批已占用 m_001–m_060 / e_001–e_060。第二批若沿用同一号段，
// id 就不再是全局唯一的主键——而 id 是存档、收藏、旁白音频的索引键。
//
// 为什么 day 不能跟着改：src/state/DailyVersesContext.tsx 里
//     coverageDays = max(v.day)
//     cycleDay     = ((day - 1) % coverageDays) + 1
//     verses.find(v => v.day === cycleDay && v.segment === segment)
// 这个轮转要求每个文件里的 day 是 1..N 的稠密序列。若第三批写成 day 121–180，
// coverageDays 会变成 180，而 cycleDay 1–120 在文件里找不到对应条目，
// 最终落到 `|| verses[0]` —— 180 天里有 120 天反复显示同一条。所以 day 恒为 1..60。
//
// 号段约定（每批 60 天 = 120 条）：
//   第一批（线上）  m_001–m_060 / e_001–e_060
//   第二批          m_061–m_120 / e_061–e_120     ← --offset 60
//   第三批          m_121–m_180 / e_121–e_180     ← --offset 120
//
// 用法：
//   node renumber_ids.mjs --offset 60 ./verses_en.json ./verses_zh-Hans.json ...
//   node renumber_ids.mjs --offset 60 --dry ./*.json      # 只看不写
//
// 就地改写（原文件先备份成 <name>.bak）。除了 id，其他字段一个都不碰——
// 包括工程侧已经回填的 translations.*.modern.text。

import { readFileSync, writeFileSync, copyFileSync, existsSync } from 'node:fs';

const argv = process.argv.slice(2);
const dry = argv.includes('--dry');
const oi = argv.indexOf('--offset');
if (oi === -1 || !argv[oi + 1]) {
  console.error('用法: node renumber_ids.mjs --offset <N> [--dry] <file...>');
  process.exit(1);
}
const offset = Number(argv[oi + 1]);
if (!Number.isInteger(offset) || offset < 0) {
  console.error(`--offset 必须是非负整数，收到: ${argv[oi + 1]}`);
  process.exit(1);
}
const files = argv.filter((a, i) => !a.startsWith('--') && i !== oi + 1);
if (files.length === 0) { console.error('没有指定文件'); process.exit(1); }

const ID_RE = /^([me])_(\d{3})$/;
let hadError = false;

for (const f of files) {
  if (!existsSync(f)) { console.error(`✗ ${f}: 文件不存在`); hadError = true; continue; }

  let doc;
  try { doc = JSON.parse(readFileSync(f, 'utf8')); }
  catch (e) { console.error(`✗ ${f}: JSON 解析失败 — ${e.message}`); hadError = true; continue; }

  const verses = doc?.verses;
  if (!Array.isArray(verses)) { console.error(`✗ ${f}: 没有 verses 数组`); hadError = true; continue; }

  // 先全量校验，全过了才写——避免改到一半留下半新半旧的文件
  const planned = [];
  for (const v of verses) {
    const m = ID_RE.exec(v.id ?? '');
    if (!m) { console.error(`✗ ${f}: id 形如 m_001 才认得，收到 ${JSON.stringify(v.id)}`); hadError = true; break; }
    const [, seg, numStr] = m;
    const next = Number(numStr) + offset;
    if (next > 999) { console.error(`✗ ${f}: ${v.id} + ${offset} = ${next}，超出三位数`); hadError = true; break; }
    // day 必须保持 1..60 稠密，这里只做提醒不阻断
    planned.push([v, `${seg}_${String(next).padStart(3, '0')}`]);
  }
  if (planned.length !== verses.length) continue;

  const newIds = new Set(planned.map(([, id]) => id));
  if (newIds.size !== planned.length) { console.error(`✗ ${f}: 平移后 id 有重复`); hadError = true; continue; }

  const maxDay = verses.reduce((m, v) => Math.max(m, v.day ?? 0), 0);
  const daySet = new Set(verses.map(v => v.day));
  const denseOk = daySet.size === maxDay && [...daySet].every(d => d >= 1 && d <= maxDay);
  if (!denseOk) console.warn(`⚠ ${f}: day 不是 1..${maxDay} 的稠密序列 —— app 的轮转逻辑会漏天，请检查`);

  const from = planned[0][1], to = planned[planned.length - 1][1];
  if (dry) { console.log(`· ${f}: ${verses.length} 条 ${verses[0].id}→${from} … ${verses[verses.length-1].id}→${to}（未写入）`); continue; }

  copyFileSync(f, `${f}.bak`);
  for (const [v, id] of planned) v.id = id;
  writeFileSync(f, JSON.stringify(doc, null, 2) + '\n', 'utf8');
  console.log(`✓ ${f}: ${verses.length} 条已平移 +${offset}（备份 ${f}.bak）`);
}

process.exit(hadError ? 1 : 0);
