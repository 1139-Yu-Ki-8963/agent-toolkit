#!/usr/bin/env node
// 目的: 架空の文書と、レビュアーの架空の返り値で merge-findings.mjs を実行し、指摘の一覧の見本を書く
// 引数: "<見本のフォルダ>"
// 読むもの: なし(架空の入力は、このスクリプトの中に持つ)
// 書くもの: <見本のフォルダ>/指摘の一覧.txt。環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 は書いた。1 は merge-findings.mjs が 0 でない終了コードで終わった。2 は引数の誤り
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const [out] = process.argv.slice(2);
if (!out) {
  console.error('理由: 見本のフォルダを渡していない。\nユーザーが次にすること: node scripts/make-sample.mjs "<見本のフォルダ>" の形で、もう一度実行する。'); process.exit(2);
}
const HEAD = '## 指摘\n| ファイル:行 | 根拠 | 引用 | 違反の内容 | 直し方の案 |\n|---|---|---|---|---|\n';
const SUBJECT = '| docs/申請の手順.md:5 | text-writing-rule.md 文には主語を書く | 保存の前に内容を確かめる。 | 誰が確かめるのかが分からない | 担当者は、保存の前に内容を確かめる。 |\n';
const VAGUE = '| docs/申請の手順.md:12 | text-writing-rule.md 抽象的な言葉の代わりに、何をどうするかを書く | きちんと確かめる | 何を、どう確かめるのかが分からない | 名前の欄が空でないことを確かめる |\n';
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'checking-text-sample-'));
try {
  fs.mkdirSync(out, { recursive: true });
  const put = (name, text) => fs.writeFileSync(path.join(tmp, name), text);
  put('レビュアーの返り値-1.md', HEAD + VAGUE + SUBJECT);
  put('レビュアーの返り値-2.md', HEAD + SUBJECT);
  put('対象のファイルの一覧.json', JSON.stringify({ 対象のファイルの一覧: ['docs/申請の手順.md'] }));
  const r = spawnSync(process.execPath, [path.join(path.dirname(fileURLToPath(import.meta.url)), 'merge-findings.mjs'), tmp], { encoding: 'utf8' });
  // 止まったときは、merge-findings.mjs が出した理由を見せて、0 でない終了コードで終わる
  if (r.status !== 0) throw new Error(`merge-findings.mjs が終了コード ${r.status} で終わった(${r.stderr.split('\n')[0]})`);
  fs.writeFileSync(path.join(out, '指摘の一覧.txt'), r.stdout);
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
