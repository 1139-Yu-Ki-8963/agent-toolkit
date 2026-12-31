#!/usr/bin/env node
// 目的: 決まり/順に動かす.json の行 read-rule-documents が、ルールの場所の 1 件ごとに 4 つのスクリプトを順に実行し、終了コード 5 の件は残りを飛ばして次の件へ進み、中止の件で理由を出して止まることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の shared/順に動かす.mjs、決まり/順に動かす.json、決まり/まとめ.sql/read-existing-design.sql、決まり/まとめ.sql/decide-rule-source.sql、read-rule-document.js、決まり/まとめ.sql/compare-existing-source.sql、決まり/まとめ.sql/classify-sentences.sql、同じフォルダの sample/
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', '../../共通/scripts/shared', '順に動かす.mjs');
const row = 'read-rule-documents';
const D = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'read-rule-documents-')));
after(() => fs.rmSync(D, { recursive: true, force: true }));
const node = (file, ...args) => spawnSync(process.execPath, [file, ...args], { encoding: 'utf8' });

// 子のスクリプトの代わりに、名前ごとに決めた結果を返す偽のスクリプトを置いて、行を流す
let count = 0;
const fake = (results, ...args) => {
  const dir = path.join(D, `fake-${++count}`, 'skill');
  fs.mkdirSync(dir, { recursive: true });
  // 決まりを動かす 3 手は、同じ 書き出す.mjs を呼ぶので、決まりの名前で見分ける
  const found = Object.fromEntries(['ページ', '決まり/まとめ.sql/decide-rule-source.sql', 'read-rule-document.js', '決まり/まとめ.sql/compare-existing-source.sql', '決まり/まとめ.sql/classify-sentences.sql'].map((n) => [n, { status: 0, stdout: '{}', stderr: '', ...results[n] }]));
  fs.mkdirSync(path.join(dir, 'shared'));
  for (const name of ['../../共通/scripts/shared/書き出す.mjs', 'read-rule-document.js']) {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    fs.writeFileSync(path.join(dir, name), `const name = ${JSON.stringify(name)} === '../../共通/scripts/shared/書き出す.mjs' ? process.argv[2] : process.argv[2] === '--雛形のページ' ? 'ページ' : ${JSON.stringify(name)};\nconst x = ${JSON.stringify(found)}[name];\nprocess.getBuiltinModule('fs').appendFileSync(${JSON.stringify(path.join(dir, 'calls.jsonl'))}, JSON.stringify([name, ...process.argv.slice(2).filter((a) => /^(場所:=|一時:=|番号:=)|^[^=]*$/.test(a) && !/^--|\\.sql$|^fetch-/.test(a))]) + '\\n');\nprocess.stdout.write(x.stdout); process.stderr.write(x.stderr); process.exitCode = x.status;\n`);
  }
  const r = spawnSync(process.execPath, [script, row, ...args], { encoding: 'utf8', env: { ...process.env, RUN_STEPS_SCRIPTS_DIR: dir } });
  // 件ごとの最初の手は、雛形のページを取る手。ほかの手と分けて返す
  const all = fs.readFileSync(path.join(dir, 'calls.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  const called = all.filter((c) => c[0] !== 'ページ');
  all.forEach((c, i) => assert.equal(c[0] === '決まり/まとめ.sql/decide-rule-source.sql', all[i - 1]?.[0] === 'ページ', '見分けの直前にだけ、ページを取る'));
  return { r, called, pages: all.filter((c) => c[0] === 'ページ'), rows: r.status === 0 ? JSON.parse(r.stdout).ルールの文書 : null };
};

test('4 つのスクリプトを順に実行し、最後の状態を返す', () => {
  const f = fake({ '決まり/まとめ.sql/decide-rule-source.sql': { stdout: '{"雛形":"使わない"}' }, '決まり/まとめ.sql/compare-existing-source.sql': { stdout: '{"雛形":"使わない","状態":"新規"}' } }, '/p', '/t', '/a.md', '/b.md');
  assert.deepEqual(f.rows, [{ 番号: 1, 場所: '/a.md', 雛形: '使わない', 状態: '新規' }, { 番号: 2, 場所: '/b.md', 雛形: '使わない', 状態: '新規' }]);
  assert.deepEqual(f.pages, [['ページ', '/a.md', '/t', '1'], ['ページ', '/b.md', '/t', '2']]);
  assert.deepEqual(f.called.slice(4), [['決まり/まとめ.sql/decide-rule-source.sql', '場所:=/b.md', '一時:=/t', '番号:=2'], ['read-rule-document.js', '/b.md', '/p', '/t', '2'], ['決まり/まとめ.sql/compare-existing-source.sql', '番号:=2'], ['決まり/まとめ.sql/classify-sentences.sql', '一時:=/t', '番号:=2']]);
});

test('雛形を使う件は文書を読まず、作り直さない件は文を振り分けない', () => {
  const template = fake({ '決まり/まとめ.sql/decide-rule-source.sql': { status: 5, stdout: '{"雛形":"使う","状態":"雛形を使う"}' } }, '/p', '/t', '/a.zip');
  assert.deepEqual(template.rows, [{ 番号: 1, 場所: '/a.zip', 雛形: '使う', 状態: '雛形を使う' }]);
  assert.equal(template.called.length, 1);
  const same = fake({ '決まり/まとめ.sql/decide-rule-source.sql': { stdout: '{"雛形":"使わない"}' }, '決まり/まとめ.sql/compare-existing-source.sql': { status: 5, stdout: '{"雛形":"使わない","状態":"作り直さない"}' } }, '/p', '/t', '/a.md');
  assert.equal(same.rows[0].状態, '作り直さない');
  assert.equal(same.called.length, 3);
});

test('中止の件は、何件目のどの場所かと、子のスクリプトの理由を持って止まる', () => {
  const f = fake({ '決まり/まとめ.sql/decide-rule-source.sql': { stdout: '{"雛形":"使わない"}' }, 'read-rule-document.js': { status: 2, stderr: '理由: 読めない。\nユーザーが次にすること: 直す。\n' } }, '/p', '/t', '/a.md');
  assert.equal(f.r.status, 2);
  assert.equal(f.r.stderr, '理由: ルールの文書 1 件目(/a.md)で止まった。読めない。\nユーザーが次にすること: 直す。\n');
  assert.equal(f.called.length, 2);
  const silent = fake({ '決まり/まとめ.sql/decide-rule-source.sql': { status: 7 } }, '/p', '/t', '/a.md');
  assert.equal(silent.r.status, 2);
  assert.match(silent.r.stderr, /shared\/書き出す\.mjs が、理由を出さずに終わった\(終了コード 7\)/);
});

test('2 件のルールの文書を番号順に読み、件ごとの振り分けを書く。ない場所は終了コード 1、引数の不足は 2 で止まる', () => {
  const project = path.join(D, 'project');
  const tmp = path.join(D, 'tmp');
  fs.mkdirSync(project);
  fs.mkdirSync(tmp);
  assert.equal(node(path.join(here, '..', '../../共通/scripts/shared', '書き出す.mjs'), '決まり/まとめ.sql/read-existing-design.sql', `プロジェクト:=${project}`, `一時:=${tmp}`).status, 0);
  const docs = ['button', 'color'].map((n) => path.join(here, 'sample', `${n}.md`));
  const r = node(script, row, project, tmp, ...docs);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout).ルールの文書.map((x) => [x.番号, x.場所, x.雛形, x.状態]), [[1, docs[0], '使わない', '新規'], [2, docs[1], '使わない', '新規']]);
  for (const n of [1, 2]) assert.ok(JSON.parse(fs.readFileSync(path.join(tmp, `振り分け-${n}.json`), 'utf8')).文.length > 0);
  const missing = node(script, row, project, tmp, docs[0], path.join(D, 'ない.md'));
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /^理由: ルールの文書 2 件目\(.*ない\.md\)で止まった。.+\nユーザーが次にすること: .+\n$/);
  assert.equal(node(script, row, project, tmp).status, 2);
});
