#!/usr/bin/env node
// 目的: 対象のスキル.json の各スキルが持つ skill-data-check の写しが、正本と 1 字も違わないかをバイト比較で確かめ、違う写しを 1 行ずつ出す
// 引数: なし。環境変数 SKILL_DATA_CHECK_DIR で、正本のフォルダを替えられる
// 読むもの: <正本のフォルダ>/対象のスキル.json と、正本と各スキルのフォルダの scripts の 4 本とそのテストと tests/ajv-skip.mjs
// 書くもの: なし(標準出力に食い違う写しの一覧を出す)
// 終了コード: 0 は、すべて同じ(0 本のスキルでも 0)。1 は、食い違う写しか、写しがないスキルがある。2 は、対象のスキル.json を読めない
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const NAMES = ['check-shape', 'check-links', 'fingerprint', 'load-ajv'];
export const DEFAULT_FILES = [...NAMES.flatMap((n) => [`scripts/${n}.mjs`, `scripts/tests/${n}.test.mjs`]), 'scripts/tests/ajv-skip.mjs'];

export function expandHome(p) {
  return p.startsWith('~/') ? path.join(os.homedir(), p.slice(2)) : p;
}

export function run(dir) {
  let list;
  try { list = JSON.parse(fs.readFileSync(path.join(dir, '対象のスキル.json'), 'utf8')); }
  catch (e) { return { code: 2, lines: [`読めない: ${e.message}。直し方: 正本のフォルダの 対象のスキル.json を確かめる`] }; }
  if (!list || !Array.isArray(list.スキル)) {
    return { code: 2, lines: ['読めない: 対象のスキル.json に スキル の配列がない。直し方: { "スキル": [] } の形にする'] };
  }
  const lines = [];
  for (const e of list.スキル) {
    if (!e || typeof e.名前 !== 'string' || typeof e.正本 !== 'string') {
      return { code: 2, lines: ['読めない: スキルの要素に 名前 か 正本 がない。直し方: 要素に 名前 と 正本 を足す'] };
    }
    const files = Array.isArray(e.写すファイル) ? e.写すファイル : DEFAULT_FILES;
    const skillDir = expandHome(e.正本);
    for (const rel of files) {
      let src, dst;
      try { src = fs.readFileSync(path.join(dir, rel)); }
      catch { lines.push(`${e.名前}: 正本のフォルダに ${rel} がない`); continue; }
      try { dst = fs.readFileSync(path.join(skillDir, rel)); }
      catch { lines.push(`${e.名前}: ${rel} の写しがない`); continue; }
      if (!src.equals(dst)) lines.push(`${e.名前}: ${rel} が正本と違う`);
    }
  }
  return { code: lines.length ? 1 : 0, lines, total: list.スキル.length };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dir = process.env.SKILL_DATA_CHECK_DIR || path.join(HERE, '..');
  const r = run(dir);
  if (r.code === 2) console.error(r.lines.join('\n'));
  else if (r.lines.length) console.log(r.lines.join('\n'));
  else console.log(`${r.total} 本の写しは、すべて同じ`);
  process.exit(r.code);
}
