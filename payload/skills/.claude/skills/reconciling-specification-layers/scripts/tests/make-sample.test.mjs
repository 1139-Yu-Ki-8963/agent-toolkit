#!/usr/bin/env node
// 目的: make-sample.mjs が、見本のフォルダの 仕様管理/ に spec.db、spec.sql、仕様管理票.html、検査の指摘.sarif.json を書き、何度流しても同じ中身で、日時と乱数と一時フォルダのパスを持たず、見本が承認のあとの変更と孤立を持ち、引数の誤りと、仕様管理/ が既にあるときに何も消さずに、「理由:」と「ユーザーが次にすること: 」で始まる 2 行を標準エラーに出して、終了コード 2 になることを確かめる
// 引数: なし
// 読むもの: ../make-sample.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { SCRIPTS } from './pipeline-helper.mjs';
import { tmpDir } from './ledger-fixture.mjs';
import test from 'node:test';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';

// Ajv を使う処理を通るので、.tools/ に Ajv 一式がそろわないときは飛ばす
test('make-sample', { skip: AJV_SKIP }, async () => {
const tmp = tmpDir('make-sample-');
try {
  const run = (...args) => spawnSync(process.execPath, [path.join(SCRIPTS, 'make-sample.mjs'), ...args], { encoding: 'utf8' });
  const a = run(path.join(tmp, 'a'));
  assert.equal(a.status, 0, a.stderr);
  assert.equal(run(path.join(tmp, 'b')).status, 0);
  const names = ['spec.db', 'spec.sql', '仕様管理票.html', '検査の指摘.sarif.json'];
  for (const n of names) assert.ok(fs.readFileSync(path.join(tmp, 'a', '仕様管理', n)).equals(fs.readFileSync(path.join(tmp, 'b', '仕様管理', n))), `${n} は、流すたびに同じ中身`);
  const sql = fs.readFileSync(path.join(tmp, 'a', '仕様管理', 'spec.sql'), 'utf8');
  assert.ok(sql.includes("INSERT INTO requirement VALUES('REQ-0001'"));
  assert.ok(sql.includes('2026-01-01T00:00:00.000Z'), '日時は決まった値');
  assert.ok(!sql.includes(tmp), '一時フォルダのパスを持たない');
  const html = fs.readFileSync(path.join(tmp, 'a', '仕様管理', '仕様管理票.html'), 'utf8');
  assert.ok(html.includes('要確認 6 件(仕様 9 件)'), html);
  assert.ok(fs.readFileSync(path.join(tmp, 'a', '総合テストが対象外', '仕様管理票.html'), 'utf8').includes('この工程のファイルがないため、対象外'));
  const chat = fs.readFileSync(path.join(tmp, 'a', '検査の結果の表示.txt'), 'utf8');
  assert.ok(chat.startsWith('**仕様管理票を検査しました**') && chat.includes('要確認の件数: 6 件') && !chat.includes(tmp), chat);
  assert.ok(html.includes('承認のあとに変わった'), '見本は、承認のあとの変更を持つ');
  const sarif = JSON.parse(fs.readFileSync(path.join(tmp, 'a', '仕様管理', '検査の指摘.sarif.json'), 'utf8')).runs[0].results;
  assert.ok(sarif.some((r) => r.ruleId === 'spec-drift') && sarif.some((r) => r.ruleId === 'spec-orphan') && sarif.some((r) => r.ruleId === 'spec-gap'), '見本は、抜け、孤立、ずれを持つ');
  const bad = run();
  assert.equal(bad.status, 2);
  const errLines = bad.stderr.trim().split('\n');
  assert.equal(errLines.length, 2, '失敗の標準エラーは 2 行');
  assert.ok(errLines[0].startsWith('理由: ') && errLines[1].startsWith('ユーザーが次にすること: '));
  assert.equal(run(path.join(tmp, 'c'), 'x').status, 2);
  // 仕様管理/ が既にあるときは、何も消さずに、2 行を標準エラーに出して終了コード 2 で止まる
  const before = fs.readFileSync(path.join(tmp, 'a', '仕様管理', 'spec.db'));
  fs.writeFileSync(path.join(tmp, 'a', '仕様管理', '手で置いたファイル.txt'), 'x');
  const again = run(path.join(tmp, 'a'));
  assert.equal(again.status, 2);
  const againLines = again.stderr.trim().split('\n');
  assert.equal(againLines.length, 2, '既にあるときの標準エラーは 2 行');
  assert.ok(againLines[0].startsWith('理由: ') && againLines[1].startsWith('ユーザーが次にすること: '));
  assert.ok(fs.existsSync(path.join(tmp, 'a', '仕様管理', '手で置いたファイル.txt')), '何も消さない');
  assert.ok(fs.readFileSync(path.join(tmp, 'a', '仕様管理', 'spec.db')).equals(before), 'spec.db を変えない');
  // 見本のフォルダを作れないとき(同じ名前のファイルの下)は、理由と次にすることを出して終了コード 5 で終わり、一時フォルダを残さない
  const file = path.join(tmp, 'ファイル');
  fs.writeFileSync(file, 'x');
  const own = path.join(tmp, '一時');
  fs.mkdirSync(own);
  const cannot = spawnSync(process.execPath, [path.join(SCRIPTS, 'make-sample.mjs'), path.join(file, '下')], { encoding: 'utf8', env: { ...process.env, TMPDIR: own } });
  assert.equal(cannot.status, 5, cannot.stderr);
  const cannotLines = cannot.stderr.trim().split('\n');
  assert.equal(cannotLines.length, 2, '書けないときの標準エラーは 2 行');
  assert.ok(cannotLines[0].startsWith('理由: ') && cannotLines[1].startsWith('ユーザーが次にすること: '));
  assert.deepEqual(fs.readdirSync(own), [], '一時フォルダを残さない');
  console.log('make-sample.test.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
});
