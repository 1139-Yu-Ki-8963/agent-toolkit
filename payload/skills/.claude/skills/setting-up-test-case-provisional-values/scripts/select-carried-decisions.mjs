#!/usr/bin/env node
// 目的: 前の回の決めた記録のうち、仮が節に残り未決で、中身のハッシュが今と同じ行を、使える決定として一時フォルダに書く
// 引数: <テストケースの JSON のパス> <出力先のフォルダ> <一時フォルダのパス>
// 読むもの: テストケースの JSON、<出力先のフォルダ>/決めた記録-<工程>.json(なければ JSON があるフォルダの同名のファイル)
// 書くもの: <一時フォルダ>/使える決定の一覧.json(形は ../references/使える決定の一覧.schema.json。書いた直後に確かめる)
// 終了コード: 0 正常、1 記録が読めないか形に外れる・書いた使える決定の一覧が形に外れる(Ajv で確かめる)、2 引数の誤り

import { existsSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { run as checkShape } from './check-shape.mjs';
import { fail, readJson, provisionalRows, isDecided, contentHash, checkFileShape } from './hash-provisional.mjs';

const [jsonPath, outDir, tmp] = process.argv.slice(2);
if (!jsonPath || !outDir || !tmp) fail('引数が足りない', '<テストケースの JSON> <出力先のフォルダ> <一時フォルダ> を渡す', 2);

const json = readJson(jsonPath);
const name = `決めた記録-${json['工程']}.json`;
const candidates = [`${outDir}/${name}`, `${dirname(jsonPath)}/${name}`];
const recordPath = candidates.find((p) => existsSync(p));

const usable = [];
const unusable = [];

if (recordPath) {
  const rec = readJson(recordPath);
  const shape = checkShape(fileURLToPath(new URL('../references/決めた記録.schema.json', import.meta.url)), recordPath);
  if (shape.code !== 0) {
    fail(`決めた記録の形に外れる: ${shape.lines.join(' / ')}(${recordPath})`, '決めた記録のファイルを確かめる');
  }
  const list = rec['決めた記録'];
  const rows = provisionalRows(json);
  const byNum = new Map();
  for (const r of list) {
    if (!byNum.has(r['仮の番号'])) byNum.set(r['仮の番号'], []);
    byNum.get(r['仮の番号']).push(r);
  }
  // 使える決定の一覧を仮の番号の小さい順に固定するため、番号の差で並べ替える。
  for (const [n, recs] of [...byNum].sort((a, b) => a[0] - b[0])) {
    const row = rows.find((x) => x['番号'] === n);
    if (!row || isDecided(row)) {
      unusable.push({ '仮の番号': n, '理由': '節に残っていない' });
      continue;
    }
    const hash = contentHash(json, n);
    // 同じ中身のハッシュの記録が 2 件以上あるときは、番号が最も大きい記録を使うため、番号の降順に並べる。
    const match = recs.filter((r) => r['中身のハッシュ'] === hash).sort((a, b) => (a['番号'] < b['番号'] ? 1 : -1))[0];
    if (match) {
      usable.push({ '仮の番号': n, '決めた値': match['決めた値'], '決めた人': match['決めた人'], '決めた日': match['決めた日'] });
    } else {
      unusable.push({ '仮の番号': n, '理由': 'ハッシュが違う' });
    }
  }
}

writeFileSync(`${tmp}/使える決定の一覧.json`, JSON.stringify({ '版': '1', '使える決定': usable, '使えなかった': unusable }, null, 2) + '\n');
checkFileShape('使える決定の一覧', `${tmp}/使える決定の一覧.json`);
process.stdout.write(JSON.stringify({
  '使える決定の件数': usable.length,
  '使えなかった件数': unusable.length,
  '前の回の記録': recordPath || '前の回の記録なし',
}) + '\n');
