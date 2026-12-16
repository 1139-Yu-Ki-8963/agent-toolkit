#!/usr/bin/env node
// 目的: テストの架空の入力(scripts/tests/見本/ の、架空のスキル summarizing-logs のテスト計画書と、step 3-2 と 3-4 の結果の見本)で、read-test-plan.mjs、read-case-numbers.mjs、make-scenarios.mjs、make-scenario-values.mjs、write-scenario-table.mjs を順に流し、write-scenario-table.mjs が出した書く一覧のとおりに書く中身を写して、最終出力の見本(章「シナリオテストの表」を追加したテスト計画書)を書く。日時と乱数を持たないので、流すたびに同じ中身になる。guide.html の章「skill出力の見本」に使う
// 引数: "<見本のフォルダ>"
// 読むもの: このスクリプトと同じフォルダのスクリプトと、tests/見本/ の テスト計画書.md、前提の状況の判定.json、正常系の phase の判定.json
// 書くもの: <見本のフォルダ>/skills/summarizing-logs/tests/テスト計画書.md、環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 は見本を書いた。2 は引数の誤り。ほかは流したスクリプトが止まった
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const [out, ...extra] = process.argv.slice(2);
if (!out || extra.length > 0) {
  console.error('使い方: node scripts/make-sample.mjs "<見本のフォルダ>"。見本を書くフォルダを 1 つ渡してください。');
  process.exit(2);
}
const sample = path.join(here, 'tests', '見本');
const outDir = path.join(out, 'skills', 'summarizing-logs', 'tests');
const plan = path.join(outDir, 'テスト計画書.md');
// 見本は、流すたびに章を追加する前のテスト計画書から作り直すので、毎回同じ中身になる
fs.mkdirSync(outDir, { recursive: true });
fs.copyFileSync(path.join(sample, 'テスト計画書.md'), plan);
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'designing-skill-test-scenarios-sample-'));
let code = 0;
try {
  const run = (name, ...args) => {
    const r = spawnSync(process.execPath, [path.join(here, name), ...args], { stdio: ['ignore', 'pipe', 'inherit'], encoding: 'utf8' });
    if (r.status !== 0 && !(name === 'write-scenario-table.mjs' && r.status === 3)) throw Object.assign(new Error(name), { status: r.status ?? 1 });
    return r.stdout;
  };
  run('read-test-plan.mjs', plan, tmp);
  run('read-case-numbers.mjs', tmp, 'すべて');
  run('make-scenarios.mjs', tmp);
  fs.copyFileSync(path.join(sample, '前提の状況の判定.json'), path.join(tmp, '前提の状況の判定.json'));
  run('make-scenario-values.mjs', tmp);
  fs.copyFileSync(path.join(sample, '正常系の phase の判定.json'), path.join(tmp, '正常系の phase の判定.json'));
  // write-scenario-table.mjs は書く中身を一時フォルダに作るところまでなので、見本では、書く一覧のとおりに書く中身を見本のフォルダへ写す
  const { 書く一覧: list } = JSON.parse(run('write-scenario-table.mjs', tmp, '正常系だけ'));
  for (const f of list) fs.copyFileSync(f['中身のパス'], f['書く先']);
} catch (e) {
  code = e.status ?? 1;
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
process.exit(code);
