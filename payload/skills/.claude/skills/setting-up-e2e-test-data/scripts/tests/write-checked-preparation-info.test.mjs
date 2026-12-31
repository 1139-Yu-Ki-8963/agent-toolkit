#!/usr/bin/env node
// 目的: build-preparation-info.mjs --checked が、下書きが形に合わないときは 1 で何も書かず、合うときは違う書く先だけを書き、verified が通れば 0(工程を渡さないときは verified に「-」を渡す)、--after-try-fix で 5、verified が通らなければ 6、作れないときは 2 と「理由: 」の行で終わるかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の build-preparation-info.mjs --checked、assets/準備情報.json(形に合う準備情報の見本)
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(偽の build-preparation-info と準備の検査、e2e のフォルダ。終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '../../共通/scripts/build-preparation-info.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'write-checked-preparation-info-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const e2e = path.join(tmp, 'e2e');
const draft = path.join(tmp, '準備情報.json');
// 偽の build-preparation-info: --compare では FAKE_SHAPE なら形の違反で 1、FAKE_BROKEN なら 2、ほかは今の中身と下書きを比べた 2 行と警告を出す。比べないときは HTML を書く。
const builder = path.join(tmp, 'builder.cjs');
fs.writeFileSync(builder, [
  'const fs = require("fs"); const path = require("path");',
  'const a = process.argv.slice(2);',
  'if (process.env.FAKE_BROKEN) { console.error("eta がない"); process.exit(2); }',
  'if (a[0] === "--compare") {',
  '  if (process.env.FAKE_SHAPE) { console.error("meta.version: 形に合わない"); console.error("問題あり: 1 件"); process.exit(1); }',
  '  const e2e = a[3]; const info = path.join(e2e, "info/準備情報.json"); const html = path.join(e2e, "reports/準備情報.html");',
  '  const d = fs.readFileSync(a[2], "utf8");',
  '  console.log((fs.existsSync(info) ? (fs.readFileSync(info, "utf8") === d ? "同じ" : "違う") : "ない") + ": " + info);',
  '  console.log((fs.existsSync(html) ? (fs.readFileSync(html, "utf8") === "<html>" + d ? "同じ" : "違う") : "ない") + ": " + html);',
  '  console.log("警告: 根拠のファイル src/x.ts がない");',
  '  process.exit(0);',
  '}',
  'const e2e = a[0]; fs.mkdirSync(path.join(e2e, "reports"), { recursive: true });',
  'fs.writeFileSync(path.join(e2e, "reports/準備情報.html"), "<html>" + fs.readFileSync(path.join(e2e, "info/準備情報.json"), "utf8"));',
].join('\n'));
// 偽の準備の検査: verified の引数を印に残し、FAKE_VERIFIED_FAIL なら 1、FAKE_VERIFIED_BROKEN なら 2。
const checker = path.join(tmp, 'checker.cjs');
fs.writeFileSync(checker, [
  'require("fs").writeFileSync(require("path").join(process.env.FAKE_LOG), process.argv.slice(3).join(" ") + "|" + process.cwd());',
  'if (process.env.FAKE_VERIFIED_BROKEN) { console.error("呼び出しの誤り"); process.exit(2); }',
  'if (process.env.FAKE_VERIFIED_FAIL) { console.error("データ.requiredData tc-1: 状態が合わない"); console.error("問題あり: verified 1 件"); process.exit(1); }',
  'console.log("問題なし: verified");',
].join('\n'));
// 書いた準備情報は形で確かめられるので、下書きと今のファイルは、形に合う見本から作る
const sample = JSON.parse(fs.readFileSync(path.join(path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), '..', 'assets', '準備情報.json'), 'utf8'));
const withTime = (t) => JSON.stringify({ ...sample, meta: { ...sample.meta, resultsAt: t } });
const log = path.join(tmp, 'log.txt');
const run = (args, env = {}) => spawnSync(process.execPath, [script, '--checked', ...args], { encoding: 'utf8', env: { ...process.env, PREP_INFO_BUILDER: builder, E2E_SETUP_CHECKER: checker, FAKE_LOG: log, ...env } });
const fresh = (current) => {
  fs.rmSync(e2e, { recursive: true, force: true });
  fs.mkdirSync(path.join(e2e, 'info'), { recursive: true });
  if (current !== undefined) fs.writeFileSync(path.join(e2e, 'info', '準備情報.json'), current);
  fs.writeFileSync(draft, withTime('今の時刻'));
};

test('形に合わないときは 1 で、違反を出し、何も書かない', () => {
  fresh(withTime('前の時刻'));
  const r = run([draft, e2e, '結合', '/srv/md.md'], { FAKE_SHAPE: '1' });
  assert.equal(r.status, 1, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout)['準備情報の形の違反'], ['meta.version: 形に合わない']);
  assert.equal(fs.readFileSync(path.join(e2e, 'info', '準備情報.json'), 'utf8'), withTime('前の時刻'));
});

test('工程と元の md を渡したときは、違う書く先を書き、verified が通れば 0 で、元の md を verified に渡す', () => {
  fresh(withTime('前の時刻'));
  const r = run([draft, e2e, '結合', '/srv/md.md']);
  assert.equal(r.status, 0, r.stderr);
  const j = JSON.parse(r.stdout);
  assert.deepEqual(j['書く先の比べた結果'].map((x) => [x['パス'], x['結果'], x['この実行で書いた']]), [['info/準備情報.json', '違う', true], ['reports/準備情報.html', 'ない', true]]);
  assert.deepEqual(j['警告'], ['根拠のファイル src/x.ts がない']);
  const wrote = JSON.parse(fs.readFileSync(path.join(e2e, 'info', '準備情報.json'), 'utf8'));
  assert.equal(wrote.meta.resultsAt, '今の時刻');
  assert.ok(wrote['プロジェクトが持つ部品'].every((x) => x.識別 && x.番号));
  const [vargs, cwd] = fs.readFileSync(log, 'utf8').split('|');
  assert.equal(vargs, 'verified info/準備情報.json 結合 work/results/setup/report.json work/results/prep/report.json /srv/md.md');
  assert.equal(fs.realpathSync(cwd), fs.realpathSync(e2e));
});

test('中身が同じ書く先は書かず、工程を渡さないときは verified に「-」を渡して 0、--after-try-fix は 5', () => {
  fresh(withTime('今の時刻'));
  fs.mkdirSync(path.join(e2e, 'reports'));
  fs.writeFileSync(path.join(e2e, 'reports', '準備情報.html'), `<html>${withTime('今の時刻')}`);
  const r = run([draft, e2e]);
  assert.equal(r.status, 0, r.stderr);
  assert.ok(JSON.parse(r.stdout)['書く先の比べた結果'].every((x) => x['結果'] === '同じ' && !x['この実行で書いた']));
  assert.equal(fs.readFileSync(log, 'utf8').split('|')[0], 'verified info/準備情報.json - work/results/setup/report.json work/results/prep/report.json');
  assert.equal(run([draft, e2e, '結合', '/srv/md.md', '--after-try-fix']).status, 5);
  assert.equal(run([draft, e2e, '--after-try-fix']).status, 5);
});

test('verified が通らないときは 6 と違反、作れないときと verified を実行できないときは 2 と理由', () => {
  fresh(withTime('前の時刻'));
  const r = run([draft, e2e, '結合', '/srv/md.md'], { FAKE_VERIFIED_FAIL: '1' });
  assert.equal(r.status, 6, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout)['準備の確かめの違反'], ['データ.requiredData tc-1: 状態が合わない']);
  const b = run([draft, e2e], { FAKE_BROKEN: '1' });
  assert.equal(b.status, 2);
  // 準備情報を作れないという理由の行を確かめるため
  assert.match(b.stderr, /^理由: E2E テスト準備情報を作れない\(eta がない\)/m);
  const v = run([draft, e2e], { FAKE_VERIFIED_BROKEN: '1' });
  assert.equal(v.status, 2);
  // 結果と準備情報が合うかを確かめられないという理由の行を確かめるため
  assert.match(v.stderr, /^理由: 準備の確かめの結果と準備情報が合うかを確かめられない/m);
  // ユーザーが次にすることの行が出ることを確かめるため
  assert.match(v.stderr, /^ユーザーが次にすること: /m);
  assert.equal(run([draft]).status, 2);
  // 工程だけで元の md を渡さないときと、引数が多いときも、呼び出しの誤りとするため
  assert.equal(run([draft, e2e, '結合']).status, 2);
  assert.equal(run([draft, e2e, '結合', '/srv/md.md', 'x']).status, 2);
});
