#!/usr/bin/env node
// 目的: このスキルが書くスキルのフォルダの見本(架空のスキル summarizing-logs の SKILL.md、全スキル共通の決まり、全スキル共通のスクリプトとそのテスト)を見本のフォルダに書き、check-final-outputs.mjs で最終出力の表と合うかを確かめる。
// 引数: "<見本のフォルダ>"
// 読むもの: このスキルの SKILL.md、references/全スキル共通の決まり.md、scripts/check-final-outputs.mjs、scripts/tests/check-final-outputs.test.mjs
// 書くもの: <見本のフォルダ>/skills/summarizing-logs/ の下の SKILL.md、references/全スキル共通の決まり.md、scripts/check-final-outputs.mjs、scripts/tests/check-final-outputs.test.mjs
// 終了コード: 0 は見本を書き、最終出力の表と合った。1 は見本が最終出力の表と合わない。2 は引数の誤りか、見本を書けない
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const [out] = process.argv.slice(2);
if (!out || process.argv.length !== 3) {
  console.error('引数が 1 個でない。node scripts/make-sample.mjs "<見本のフォルダ>" の形で実行してください。');
  process.exit(2);
}
const skillDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const target = path.join(out, 'skills', 'summarizing-logs');
const sample = [
  '---',
  'name: summarizing-logs',
  'description: ログファイルを読み、エラーと警告を抜き出して、要約をチャットに表示する。発動する場面は、保存されたログファイル 1 本の中身を、その場で調べるとき。発動しない場面は、ログファイルを書き換えるとき。',
  '---',
  '',
  '# ログの要約',
  '',
  '## 全体像',
  '',
  '- 目的: ログファイルのエラーと警告をまとめ、何がどれだけ起きているかを一目で分かるようにする。',
  '',
];
try {
  fs.mkdirSync(path.join(target, 'references'), { recursive: true });
  fs.mkdirSync(path.join(target, 'scripts', 'tests'), { recursive: true });
  fs.writeFileSync(path.join(target, 'SKILL.md'), sample.join('\n'));
  fs.copyFileSync(path.join(skillDir, 'references', '全スキル共通の決まり.md'), path.join(target, 'references', '全スキル共通の決まり.md'));
  fs.copyFileSync(path.join(skillDir, 'scripts', 'check-final-outputs.mjs'), path.join(target, 'scripts', 'check-final-outputs.mjs'));
  fs.copyFileSync(path.join(skillDir, 'scripts', 'tests', 'check-final-outputs.test.mjs'), path.join(target, 'scripts', 'tests', 'check-final-outputs.test.mjs'));
  for (const f of ['scripts/check-final-outputs.mjs', 'scripts/tests/check-final-outputs.test.mjs']) fs.chmodSync(path.join(target, f), 0o755);
} catch (e) {
  console.error(`見本を ${target} に書けない(${e.message})。見本のフォルダに書けるかを確かめてから実行してください。`);
  process.exit(2);
}
const r = spawnSync(process.execPath, [path.join(skillDir, 'scripts', 'check-final-outputs.mjs'), path.join(skillDir, 'SKILL.md'), out, '出力先のフォルダ=skills/summarizing-logs'], { encoding: 'utf8' });
process.stderr.write(r.stderr || '');
process.exit(r.status === 0 ? 0 : 1);
