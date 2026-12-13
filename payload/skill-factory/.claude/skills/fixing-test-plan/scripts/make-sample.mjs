#!/usr/bin/env node
// 目的: テストの架空の入力(scripts/tests/見本/ の、架空のスキル summarizing-logs のテスト計画書、判定の記録、実行の記録、step 3-1 の直しの案の見本)で、step 2-4、2-5、2-6、4-1 のスクリプトを順に流し、step 4-1 が一時フォルダに作った書く中身を写して、直したテスト計画書の見本を書く
// 引数: "<見本のフォルダ>"
// 読むもの: <このスキルのフォルダ>/scripts/tests/見本/ の下のファイル
// 書くもの: <見本のフォルダ>/skills/summarizing-logs/tests/テスト計画書.md(直したテスト計画書)。流す間だけ、<見本のフォルダ>/skills/summarizing-logs/tests/2026-12-09-1030/ に判定の記録と実行の記録を置き、終わる前に消す。環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 は書いた。1 は流したスクリプトが 0 でない終了コードで終わった。2 は引数の誤り
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const [outArg] = process.argv.slice(2);
if (!outArg) {
  process.stderr.write('呼び出しの誤り: node scripts/make-sample.mjs "<見本のフォルダ>" の形で実行してください。\n');
  process.exit(2);
}
const out = path.resolve(outArg);
const src = path.join(here, 'tests', '見本');
const tests = path.join(out, 'skills', 'summarizing-logs', 'tests');
const runDir = path.join(tests, '2026-12-09-1030');
fs.mkdirSync(runDir, { recursive: true });
fs.copyFileSync(path.join(src, 'テスト計画書.md'), path.join(tests, 'テスト計画書.md'));
for (const f of ['判定の記録.md', 'S1-1-実行の記録.md', 'S3-1-実行の記録.md']) fs.copyFileSync(path.join(src, f), path.join(runDir, f));
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'fixing-test-plan-sample-'));
let code = 0;
try {
  const run = (name, ...args) => {
    const r = spawnSync(process.execPath, [path.join(here, name), ...args], { encoding: 'utf8', cwd: out });
    if (r.status !== 0) { process.stderr.write(`${name} が終了コード ${r.status} で終わった。\n${r.stderr}`); throw new Error(name); }
  };
  run('read-judgment-record.mjs', tmp, 'skills/summarizing-logs/tests/2026-12-09-1030/判定の記録.md', '1、3、5', 'ユーザーのチャット入力にない');
  run('read-test-plan.mjs', tmp);
  run('read-run-records.mjs', tmp);
  fs.copyFileSync(path.join(src, '直しの案.json'), path.join(tmp, '直しの案.json'));
  run('write-test-plan.mjs', tmp);
  // write-test-plan.mjs はテスト計画書に書かず、書く中身を一時フォルダに作るので、step 4-2 の実行者の代わりに書く一覧のとおりに写す
  for (const { 書くパス: target, 一時フォルダの中のパス: staged } of JSON.parse(fs.readFileSync(path.join(tmp, '書く一覧.json'), 'utf8'))['書く一覧']) fs.copyFileSync(staged, target);
  process.stdout.write(`書いた: ${path.join(tests, 'テスト計画書.md')}\n`);
} catch { code = 1; } finally {
  fs.rmSync(tmp, { recursive: true, force: true });
  fs.rmSync(runDir, { recursive: true, force: true });
}
process.exit(code);
