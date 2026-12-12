#!/usr/bin/env node
// 目的: このスキルの全スキル共通の決まりと、全スキル共通のスクリプトとそのテストの 3 本を、出力先のフォルダの同じパスに写す。
// 引数: "<出力先のフォルダ>"
// 読むもの: このスキルの references/全スキル共通の決まり.md、scripts/check-final-outputs.mjs、scripts/tests/check-final-outputs.test.mjs
// 書くもの: <出力先のフォルダ> の下の references/全スキル共通の決まり.md、scripts/check-final-outputs.mjs、scripts/tests/check-final-outputs.test.mjs
// 終了コード: 0 は 3 本を写した。2 は引数の誤りか、写せない
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const [out] = process.argv.slice(2);
if (!out || process.argv.length !== 3) {
  console.error('引数が 1 個でない。node scripts/copy-common-files.mjs "<出力先のフォルダ>" の形で実行してください。');
  process.exit(2);
}
const skillDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const files = ['references/全スキル共通の決まり.md', 'scripts/check-final-outputs.mjs', 'scripts/tests/check-final-outputs.test.mjs'];
try {
  for (const rel of files) {
    const to = path.join(out, rel);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.copyFileSync(path.join(skillDir, rel), to);
    if (rel.endsWith('.mjs')) fs.chmodSync(to, 0o755);
  }
} catch (e) {
  console.error(`${out} に全スキル共通のファイルを写せない(${e.message})。出力先のフォルダに書けるかを確かめてから実行してください。`);
  process.exit(2);
}
