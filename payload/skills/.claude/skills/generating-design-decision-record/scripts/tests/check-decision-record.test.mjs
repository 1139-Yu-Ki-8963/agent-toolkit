#!/usr/bin/env node
// 目的: check-decision-record.mjs が、見本の決定の記録で終了コード 0 を返し、項目の食い違いと、状態が新規か版更新のルールの文書の強さの語を持つ行が記録の文にないことを見つけて終了コード 1 と中止の 2 行を返し、引数の誤りで 2 になることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の check-decision-record.mjs と make-sample.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import { AJV_SKIP } from './ajv-skip.mjs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeFixture, readRuleDocuments } from '../make-sample.mjs';
import { writePlace } from '../check-data.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', 'check-decision-record.mjs');
const sampleScript = path.join(here, '..', 'make-sample.mjs');
const D = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-decision-record-'));
after(() => fs.rmSync(D, { recursive: true, force: true }));
const R = path.join(D, 'result');
const run = (...a) => spawnSync(process.execPath, [script, ...a, ...(a.length ? ['--result', R] : [])], { encoding: 'utf8' });
// 外れのあとは、スキルが止まるので、もう一度の依頼に案内する
const back = /ユーザーが次にすること: 決定の記録を作るスキルをもう一度依頼し、決定の選択の画面で選び直す/;

test('見本の決定の記録は、食い違いも引用にない行もなく、終了コード 0', { skip: AJV_SKIP }, () => {
  assert.equal(spawnSync(process.execPath, [sampleScript, D]).status, 0);
  const record = path.join(D, 'sample-project', 'DESIGN.mdの決定の記録.json');
  const r = run(record);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout), { problems: [], uncovered: [] });
});

test('--tmp を渡すと、新規のルールの文書の強さの語を持つ行が、記録の引用にないときに終了コード 1', { skip: AJV_SKIP }, () => {
  const project = writeFixture(path.join(D, 'p2'));
  fs.mkdirSync(path.join(project, 'docs'), { recursive: true });
  for (const f of ['button', 'color']) fs.copyFileSync(path.join(here, 'sample', `${f}.md`), path.join(project, 'docs', `${f}.md`));
  const tmp = path.join(D, 'tmp2');
  fs.mkdirSync(tmp);
  assert.equal(readRuleDocuments(project, tmp), null);
  writePlace(tmp, path.join(D, 'sample-project', 'design-inventory-results', '2026-01-10-0900'));
  const record = path.join(D, 'sample-project', 'DESIGN.mdの決定の記録.json');
  const same = run(record, '--tmp', tmp);
  assert.equal(same.status, 0, same.stderr);
  fs.writeFileSync(path.join(tmp, 'rule-1.json'), JSON.stringify({ ...JSON.parse(fs.readFileSync(path.join(tmp, 'rule-1.json'), 'utf8')), sentences: [{ file: 'docs/button.md', line: 9, text: '必ず確認ダイアログを出す。', weight: '直す', words: ['必ず'] }] }));
  const r = run(record, '--tmp', tmp);
  assert.equal(r.status, 1);
  assert.deepEqual(JSON.parse(r.stdout).uncovered, ['docs/button.md:9 「必ず確認ダイアログを出す。」']);
  assert.match(r.stderr, back);
  assert.match(r.stderr, /直す所: 文「必ず確認ダイアログを出す。」/);
  assert.doesNotMatch(r.stderr, /step\s*\d/);
  assert.match(r.stderr, /^理由: .*記録にない行 .*\nユーザーが次にすること: .+/);
});

test('記録の食い違いは、終了コード 1 と中止の 2 行で、引数の誤りと読めない記録は 2', { skip: AJV_SKIP }, () => {
  const record = path.join(D, 'sample-project', 'DESIGN.mdの決定の記録.json');
  const broken = path.join(D, 'broken.json');
  fs.writeFileSync(broken, fs.readFileSync(record, 'utf8').replace('"重さ": "直す"', '"重さ": "大切"'));
  const r = run(broken);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^理由: .*が、形のファイルかつながりの一覧と合わない.*\/規則\/0\/重さ: 値が .*のどれでもない.*\nユーザーが次にすること: .+/);
  assert.match(r.stderr, back);
  assert.doesNotMatch(r.stderr, /step\s*\d/);
  assert.equal(run().status, 2);
  // つながり(値の内容の番号と部品の内容の番号が、画面の見た目の現状調査結果にあること)は、--tmp のときに、一時フォルダの 画面の見た目の現状調査結果の場所.json が指すフォルダで確かめる。
  const tmp = path.join(D, 'tmp3');
  fs.mkdirSync(tmp);
  writePlace(tmp, path.join(D, 'sample-project', 'design-inventory-results', '2026-01-10-0900'));
  assert.equal(run(record, '--tmp', tmp).status, 0, 'つながりが合う見本の記録');
  const dangling = path.join(D, 'dangling.json');
  // 最初の部品の番号と値の番号を、調査の結果にない番号に替える
  fs.writeFileSync(dangling, fs.readFileSync(record, 'utf8').replace(/"部品の内容の番号": "p-[0-9a-f]{16}"/, '"部品の内容の番号": "p-ffffffffffffffff"').replace(/"値の内容の番号": "v-[0-9a-f]{16}"/, '"値の内容の番号": "v-ffffffffffffffff"'));
  const d = run(dangling, '--tmp', tmp);
  assert.equal(d.status, 1);
  assert.match(d.stderr, /\/値\/0\/値の内容の番号: 値 v-ffffffffffffffff が/);
  assert.match(d.stderr, /\/部品\/0\/作り\/0\/部品の内容の番号: 値 p-ffffffffffffffff が/);
  assert.equal(spawnSync(process.execPath, [script, record]).status, 2, '--result がないときは呼び出しの誤り');
  assert.equal(run(path.join(D, 'ない.md')).status, 2);
});
