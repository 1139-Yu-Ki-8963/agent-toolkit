#!/usr/bin/env node
// 目的: テストの架空の入力(scripts/tests/見本/ の、架空のスキル summarizing-logs のテスト計画書、判定の記録、実行の記録、step 3-1 の直しの案の見本)で、step 2-4、2-5、2-6、3-2 のスクリプトを順に流し、step 3-3 が一時フォルダに作った書く中身を写して、直したテスト計画書の見本を書く
// 引数: "<見本のフォルダ>"
// 読むもの: <このスキルのフォルダ>/scripts/tests/見本/ の下のファイルと、流すスクリプトが読むもの(../testing-skill-with-template/references/テストの実行の仕方.md、references/ の形のファイルとつながりの一覧、load-ajv.mjs が読む Ajv 一式)
// 書くもの: <見本のフォルダ>/skills/summarizing-logs/tests/テスト計画書.md(直したテスト計画書)。流す間だけ、<見本のフォルダ>/skills/summarizing-logs/tests/2026-12-09-1030/ に判定の記録と実行の記録を置き、終わる前に消す。環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 は書いた。1 は流したスクリプトが、決めた終了コード(step 3-3 は 4、ほかは 0)で終わらなかった。2 は引数の誤り
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { FILES, usage, readJson, writeJson } from './lib-plan.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const [outArg] = process.argv.slice(2);
if (!outArg) {
  usage('node scripts/make-sample.mjs "<見本のフォルダ>"');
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
  const run = (name, want, ...args) => {
    const r = spawnSync(process.execPath, [path.join(here, name), ...args], { encoding: 'utf8', cwd: out });
    if (r.status !== want) throw new Error(`${name} が、終了コード ${want} でなく ${r.status ?? r.signal} で終わった。${r.stderr}`);
  };
  run('read-judgment-record.mjs', 0, tmp, 'skills/summarizing-logs/tests/2026-12-09-1030/判定の記録.md', '1、3、5', 'ユーザーのチャット入力にない');
  run('read-test-plan.mjs', 0, tmp);
  run('read-run-records.mjs', 0, tmp);
  fs.copyFileSync(path.join(src, FILES.kinds), path.join(tmp, FILES.kinds));
  // 期待の根拠のファイルは絶対パスで持つ決まりなので、見本の山かっこを、このスキルのフォルダの中の見本のスキルのパスに替える
  writeJson(tmp, FILES.fix, JSON.parse(fs.readFileSync(path.join(src, FILES.fix), 'utf8').replaceAll('<テスト対象のスキルのフォルダの絶対パス>', path.join(src, 'summarizing-logs'))));
  run('write-test-plan.mjs', 4, tmp);
  // write-test-plan.mjs はテスト計画書に書かず、書く中身を一時フォルダに作るので、step 4-1 の実行者の代わりに書く一覧のとおりに写す
  for (const { 書くパス: target, 一時フォルダの中のパス: staged } of readJson(tmp, FILES.list)['書く一覧']) fs.copyFileSync(staged, target);
  process.stdout.write(`書いた: ${path.join(tests, 'テスト計画書.md')}\n`);
} catch (e) {
  code = 1;
  console.error(`見本を作れない: ${e.message}`);
  console.error(`直し方: 上の行が指すスクリプトか、${src} の見本のファイルを直してから、もう一度実行する。`);
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
  fs.rmSync(runDir, { recursive: true, force: true });
}
process.exit(code);
