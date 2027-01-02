#!/usr/bin/env node
// 目的: 架空のスキル summarizing-logs と、検証者の架空の返り値で compose-findings-list.mjs を実行し、最終出力の結果の JSON と、指摘の一覧の見本を書く
// 引数: "<見本のフォルダ>"
// 読むもの: なし(架空の入力は、このスクリプトの中に持つ)
// 書くもの: <見本のフォルダ>/結果の JSON.txt、<見本のフォルダ>/指摘の一覧.txt。環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 は書いた。1 は compose-findings-list.mjs が 0 でない終了コードで終わった。2 は引数の誤り
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const [out] = process.argv.slice(2);
if (!out) {
  console.error('理由: 見本のフォルダを渡していない。\nユーザーが次にすること: node scripts/make-sample.mjs "<見本のフォルダ>" の形で、もう一度実行する。'); process.exit(2);
}
const RULE = '## 規約の突き合わせ\n| 規則 | ファイル:行 | 違反の内容 | 直し方の案 |\n|---|---|---|---|\n| 規則「中止の文の形」 | SKILL.md:42 | 中止の文が、ユーザーが次にすることを持たない | 「ユーザーが次にすること: 」の行を追加する |\n';
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'checking-skill-sample-'));
try {
  const skill = path.join(tmp, 'summarizing-logs');
  const work = path.join(tmp, 'work');
  for (const d of [skill, work]) fs.mkdirSync(d);
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(skill, 'SKILL.md'), '# ログの要約\n');
  const put = (name, text) => fs.writeFileSync(path.join(work, name), text);
  for (const n of [1, 2, 3]) put(`検証者の返り値-${n}.md`, RULE);
  put('DB の指摘.md', '| スキル管理 DB | 作る step のない最終出力 | skills/summarizing-logs/SKILL.md | ログの要約のファイル |\n');
  put('対象のスキル.json', JSON.stringify({ 対象のスキルのフォルダ: skill, 対象のファイルの一覧: [path.join(skill, 'SKILL.md')], 突き合わせを始めた日時: '2026-12-09-1030', スキルの中身のハッシュ値: '0123456789ab' }));
  const file = path.join(out, '結果の JSON.txt');
  fs.rmSync(file, { force: true });
  const r = spawnSync(process.execPath, [path.join(path.dirname(fileURLToPath(import.meta.url)), 'compose-findings-list.mjs'), work, file], { encoding: 'utf8' });
  if (r.status !== 0) {
    process.stderr.write(`compose-findings-list.mjs が終了コード ${r.status} で終わった(${r.stderr.split('\n')[0]})\n`);
    process.exitCode = 1;
  } else fs.writeFileSync(path.join(out, '指摘の一覧.txt'), r.stdout);
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
