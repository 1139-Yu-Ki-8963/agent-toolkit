#!/usr/bin/env node
// 目的: 出力先のフォルダの scripts/tests/ の直下の実行可能なファイルを 1 件ずつ引数なしで node で実行し、終了コードと標準出力の「失敗:」で始まる行を集め、すべて 0 かを確かめる(step 5-1)
// 引数: "<出力先のフォルダ>"
// 読むもの: <出力先のフォルダ>/scripts/tests/ の直下のファイルの一覧と、実行したテストの出力
// 書くもの: 標準出力に、テストごとの「<テストのパス>: 終了コード <値>」の行。止まるときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 はすべてのテストの終了コードが 0。1 は終了コードが 0 でないテストがあるか、実行可能なテストがない(scripts/tests/check-final-outputs.test.mjs は、出力先のフォルダに同じ中身があるか、step 4-5 が書き、step 4-6 が実行可能にするので、テストは常に 1 件以上ある)。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const stop = (code, reason, next) => {
  console.error(`理由: ${reason}`);
  console.error(`ユーザーが次にすること: ${next}`);
  process.exit(code);
};

const args = process.argv.slice(2);
if (args.length !== 1 || !args[0]) {
  stop(2, 'テストを実行するスクリプトの引数が、"<出力先のフォルダ>" の 1 つでない。', 'node "<SKILL.md があるフォルダ>/scripts/run-skill-tests.mjs" "<出力先のフォルダ>" の形で、もう一度実行する。');
}
const dir = `${args[0].replace(/\/$/, '')}/scripts/tests`;
let tests = [];
try {
  tests = fs.readdirSync(dir, { withFileTypes: true })
    // 実行可能なファイルは、権限のどれかに実行の印(0o111)を持つファイルとする。
    .filter((e) => e.isFile() && (fs.statSync(path.join(dir, e.name)).mode & 0o111) !== 0)
    .map((e) => `${dir}/${e.name}`)
    .sort();
} catch { tests = []; }
if (tests.length === 0) {
  stop(1, `${dir}/ に実行可能なテストがない。`, 'step 4-5 で全スキル共通のスクリプトのテストを書き、step 4-6 で実行可能にしたかを確かめてから、もう一度実行する。');
}
const failed = [];
const failLines = [];
for (const t of tests) {
  const r = spawnSync(process.execPath, [t], { encoding: 'utf8' });
  const status = r.status ?? 1;
  console.log(`${t}: 終了コード ${status}`);
  if (status !== 0) {
    failed.push(t);
    failLines.push(...String(r.stdout ?? '').split('\n').filter((l) => l.startsWith('失敗:')));
  }
}
if (failed.length > 0) {
  stop(1, `テスト ${failed.join('、')} が失敗した(${failLines.length > 0 ? failLines.join('、') : 'なし'})。`, 'スクリプトとテストを確かめてから、もう一度実行する。');
}
