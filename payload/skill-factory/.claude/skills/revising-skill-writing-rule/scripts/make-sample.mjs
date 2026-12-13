#!/usr/bin/env node
// 目的: テストの架空の入力(scripts/tests/見本/ の架空の規約の一式、スキル summarizing-logs、設計書と、規則「SKILL.md の語と行の繰り返し」の観点を直す結果の JSON)で find-rule-set.mjs、find-references.mjs、apply-change.mjs を流し、apply-change.mjs が作った書く中身を書く先に写して、最終出力の見本(書き換え後の規約の一式、書き換え後のスキルのファイル、設計書の決定の記録)を見本のフォルダに書く。guide.html の章「skill出力の見本」に使う
// 引数: "<見本のフォルダ>"
// 読むもの: scripts/tests/見本/入力/ の下のファイル、scripts/tests/見本/結果/ の 3 つの JSON
// 書くもの: <見本のフォルダ>/ の下に、入力の写しを書き換えた規約の一式、スキル、設計書。環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 は書いた。1 は流したスクリプトのどれかが 0 でない終了コードで終わった。2 は引数の誤り
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const sample = path.join(here, 'tests', '見本');
const [out] = process.argv.slice(2);
if (!out) {
  console.error('引数が足りない。node scripts/make-sample.mjs "<見本のフォルダ>" の形で実行してください。');
  process.exit(2);
}

fs.mkdirSync(out, { recursive: true });
fs.cpSync(path.join(sample, '入力'), out, { recursive: true });
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'revising-skill-writing-rule-sample-'));
try {
  for (const f of fs.readdirSync(path.join(sample, '結果'))) fs.copyFileSync(path.join(sample, '結果', f), path.join(tmp, f));
  const run = (script, ...args) => {
    const r = spawnSync(process.execPath, [path.join(here, script), ...args], { cwd: out, encoding: 'utf8' });
    if (r.status !== 0) {
      console.error(`${script} が終了コード ${r.status} で終わった。${(r.stderr || r.stdout).trim()}`);
      process.exit(1);
    }
  };
  run('find-rule-set.mjs', tmp, '規約の一式', 'スキル');
  run('find-references.mjs', tmp);
  run('apply-change.mjs', tmp, '設計書/スキル作成の規約の設計書.md', '--承認');
  // スキルの実行では実行者がファイルを書くツールで書く書く中身を、見本では、このスクリプトが書く先に写す
  for (const x of JSON.parse(fs.readFileSync(path.join(tmp, '書き換えの結果.json'), 'utf8')).書く一覧) fs.copyFileSync(x.中身, x.書く先);
  console.log(`見本を書いた: ${out}`);
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
