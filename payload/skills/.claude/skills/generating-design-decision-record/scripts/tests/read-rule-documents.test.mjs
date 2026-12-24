#!/usr/bin/env node
// 目的: read-rule-documents.mjs が、ルールの場所の 1 件ごとに 4 つのスクリプトを順に実行し、終了コード 5 の件は残りを飛ばして次の件へ進み、中止の件で理由を出して止まることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の read-rule-documents.mjs、read-existing-design.mjs、decide-rule-source.mjs、read-rule-document.js、compare-existing-source.mjs、classify-sentences.mjs、同じフォルダの sample/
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
import { processOne } from '../read-rule-documents.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', 'read-rule-documents.mjs');
const D = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'read-rule-documents-')));
after(() => fs.rmSync(D, { recursive: true, force: true }));
const node = (file, ...args) => spawnSync(process.execPath, [file, ...args], { encoding: 'utf8' });

// 子のスクリプトの代わりに、名前ごとに決めた結果を返す
const fake = (results) => {
  const called = [];
  return { called, run: (name, args) => { called.push([name, ...args]); return { status: 0, stdout: '{}', stderr: '', ...results[name] }; } };
};

test('4 つのスクリプトを順に実行し、最後の状態を返す', () => {
  const f = fake({ 'decide-rule-source.mjs': { stdout: '{"雛形":"使わない"}' }, 'compare-existing-source.mjs': { stdout: '{"雛形":"使わない","状態":"新規"}' } });
  assert.deepEqual(processOne('/p', '/t', '/a.md', 2, f.run), { row: { 番号: 2, 場所: '/a.md', 雛形: '使わない', 状態: '新規' } });
  assert.deepEqual(f.called, [['decide-rule-source.mjs', '/a.md', '/t', '2'], ['read-rule-document.js', '/a.md', '/p', '/t', '2'], ['compare-existing-source.mjs', '/t', '2'], ['classify-sentences.mjs', '/t', '2']]);
});

test('雛形を使う件は文書を読まず、作り直さない件は文を振り分けない', () => {
  const template = fake({ 'decide-rule-source.mjs': { status: 5, stdout: '{"雛形":"使う","状態":"雛形を使う"}' } });
  assert.deepEqual(processOne('/p', '/t', '/a.zip', 1, template.run).row, { 番号: 1, 場所: '/a.zip', 雛形: '使う', 状態: '雛形を使う' });
  assert.equal(template.called.length, 1);
  const same = fake({ 'decide-rule-source.mjs': { stdout: '{"雛形":"使わない"}' }, 'compare-existing-source.mjs': { status: 5, stdout: '{"雛形":"使わない","状態":"作り直さない"}' } });
  assert.equal(processOne('/p', '/t', '/a.md', 1, same.run).row.状態, '作り直さない');
  assert.equal(same.called.length, 3);
});

test('中止の件は、何件目のどの場所かと、子のスクリプトの理由を持って止まる', () => {
  const f = fake({ 'decide-rule-source.mjs': { stdout: '{"雛形":"使わない"}' }, 'read-rule-document.js': { status: 2, stderr: '理由: 読めない。\nユーザーが次にすること: 直す。\n' } });
  assert.deepEqual(processOne('/p', '/t', '/a.md', 3, f.run), { code: 2, reason: 'ルールの文書 3 件目(/a.md)で止まった。読めない。', next: '直す。' });
  assert.equal(f.called.length, 2);
  const silent = processOne('/p', '/t', '/a.md', 1, () => ({ status: null, stdout: '', stderr: '' }));
  assert.equal(silent.code, 2);
  assert.match(silent.reason, /decide-rule-source\.mjs が、理由を出さずに終わった/);
});

test('2 件のルールの文書を番号順に読み、件ごとの振り分けを書く。ない場所は終了コード 1、引数の不足は 2 で止まる', { skip: AJV_SKIP }, () => {
  const project = path.join(D, 'project');
  const tmp = path.join(D, 'tmp');
  fs.mkdirSync(project);
  fs.mkdirSync(tmp);
  assert.equal(node(path.join(here, '..', 'read-existing-design.mjs'), project, tmp).status, 0);
  const docs = ['button', 'color'].map((n) => path.join(here, 'sample', `${n}.md`));
  const r = node(script, project, tmp, ...docs);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout).ルールの文書.map((x) => [x.番号, x.場所, x.雛形, x.状態]), [[1, docs[0], '使わない', '新規'], [2, docs[1], '使わない', '新規']]);
  for (const n of [1, 2]) assert.ok(JSON.parse(fs.readFileSync(path.join(tmp, `振り分け-${n}.json`), 'utf8')).文.length > 0);
  const missing = node(script, project, tmp, docs[0], path.join(D, 'ない.md'));
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /^理由: ルールの文書 2 件目\(.*ない\.md\)で止まった。.+\nユーザーが次にすること: .+\n$/);
  assert.equal(node(script, project, tmp).status, 2);
});
