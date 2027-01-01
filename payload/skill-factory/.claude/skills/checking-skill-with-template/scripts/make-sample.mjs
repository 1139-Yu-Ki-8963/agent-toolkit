#!/usr/bin/env node
// 目的: 架空のスキル summarizing-logs と、検証者の架空の返り値で compose-findings-list.mjs を実行し、最終出力の結果の JSON の見本を書く。guide.html の章「出力の例」に使う
// 引数: "<見本のフォルダ>"
// 読むもの: なし(架空の入力は、このスクリプトの中に持つ)
// 書くもの: <見本のフォルダ>/結果.json。環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 は書いた。1 は compose-findings-list.mjs が 0 でない終了コードで終わった。2 は引数の誤り
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const [out] = process.argv.slice(2);
if (!out) {
  process.stderr.write('呼び出しの誤り: node scripts/make-sample.mjs "<見本のフォルダ>" の形で実行してください。\n');
  process.exit(2);
}
const RULE = '## 規約の照合\n| 規則 | ファイル:行 | 違反の内容 | 直し方の案 |\n|---|---|---|---|\n| 規則「中止の文の形」 | SKILL.md:42 | 中止の文が、ユーザーが次にすることを持たない | 「ユーザーが次にすること: 」の行を追加する |\n';
const TPL = '## 雛形の照合\n| 項目 | 雛形の該当行 | 対象の箇所 | 違い |\n|---|---|---|---|\n';
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'checking-skill-sample-'));
try {
  const skill = path.join(tmp, 'summarizing-logs');
  const work = path.join(tmp, 'work');
  for (const d of [skill, work]) fs.mkdirSync(d);
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(skill, 'SKILL.md'), '# ログの要約\n');
  const put = (name, text) => fs.writeFileSync(path.join(work, name), text);
  for (const n of [1, 2, 3]) put(`検証者の返り値-${n}.md`, `${TPL}\n${RULE}`);
  put('写しの指摘.md', '');
  put('スクリプトの指摘.md', '');
  put('手順の進め方の値.json', JSON.stringify({ 照合を始めた日時: '2026-12-09-1030', スキルの中身のハッシュ値: '0123456789ab' }));
  const file = path.join(out, '結果.json');
  fs.rmSync(file, { force: true });
  const r = spawnSync(process.execPath, [path.join(path.dirname(fileURLToPath(import.meta.url)), 'compose-findings-list.mjs'), work, skill, '--result', file], { encoding: 'utf8' });
  if (r.status !== 0) {
    process.stderr.write(`compose-findings-list.mjs が終了コード ${r.status} で終わった(${r.stderr.split('\n')[0]})\n`);
    process.exitCode = 1;
  } else process.stdout.write(`書いた: ${file}\n`);
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
