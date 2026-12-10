#!/usr/bin/env node
// 目的: final-output-values.js のテスト。点検の道ごと(ブラウザ側のプロジェクトがあるときとないとき、API、DB、作る範囲が短いとき)に、最終出力の見分け方の値の 7 行が、前の版の step 8-1 の手順に書いていた道ごとのコマンドの値と一字ずつ同じになることと、呼び出しの誤りで終了コード 2 になることを、架空の値で確かめる。
// 引数: なし(node で直接実行する)
// 読むもの: scripts/final-output-values.js
// 書くもの: なし
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
'use strict';
const assert = require('assert');
const { spawnSync } = require('child_process');
const path = require('path');
const test = require('node:test');

const SCRIPT = path.join(__dirname, '..', 'final-output-values.js');

function run(over = {}) {
  const a = {
    '--tools-dir': '/s/skill/.tools', '--route': 'ブラウザ側', '--write-to': 'src', '--data-file': 'src/data/members.list.js',
    '--project': 'プロジェクトがある', '--report-dir': 'e2e/reports', '--component': '会員の一覧', '--kit-dir': 'e2e', ...over,
  };
  const args = Object.entries(a).filter(([, v]) => v !== null).flat();
  return spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8' });
}
const lines = (r) => r.stdout.split('\n').filter(Boolean);

test('ブラウザ側でプロジェクトがあるときは、ふだんのデータのファイルの最後の「.」で名前と拡張子に分ける', () => {
  const r = run();
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(lines(r), [
    'SKILL.md があるフォルダの実体=/s/skill', '書く先のパス=src', 'ふだんのデータのファイルの名前=members.list', '拡張子=js',
    'レポートの置き場=e2e/reports', '部品の名前=会員の一覧', '準備の一式のフォルダ=なし',
  ]);
});

test('ブラウザ側でプロジェクトがないときは、部品の名前と js にする', () => {
  const r = run({ '--project': 'プロジェクトがない', '--data-file': 'なし' });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(lines(r), [
    'SKILL.md があるフォルダの実体=/s/skill', '書く先のパス=src', 'ふだんのデータのファイルの名前=会員の一覧', '拡張子=js',
    'レポートの置き場=e2e/reports', '部品の名前=会員の一覧', '準備の一式のフォルダ=なし',
  ]);
});

test('API の道は、書く先のパスとデータと準備の一式を「なし」にする', () => {
  const r = run({ '--route': 'API', '--write-to': 'なし', '--data-file': 'なし' });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(lines(r), [
    'SKILL.md があるフォルダの実体=/s/skill', '書く先のパス=なし', 'ふだんのデータのファイルの名前=なし', '拡張子=なし',
    'レポートの置き場=e2e/reports', '部品の名前=会員の一覧', '準備の一式のフォルダ=なし',
  ]);
});

test('DB の道は、確定した入力の書く先のパスがあっても「なし」にし、準備の一式のフォルダを持つ', () => {
  const r = run({ '--route': 'DB', '--write-to': 'e2e/work/worst-case', '--data-file': 'なし' });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(lines(r), [
    'SKILL.md があるフォルダの実体=/s/skill', '書く先のパス=なし', 'ふだんのデータのファイルの名前=なし', '拡張子=なし',
    'レポートの置き場=e2e/reports', '部品の名前=会員の一覧', '準備の一式のフォルダ=e2e',
  ]);
});

test('作る範囲が短いときは、確定した入力のレポートの置き場「なし」をそのまま出す', () => {
  const r = run({ '--report-dir': 'なし' });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(lines(r).includes('レポートの置き場=なし'));
});

test('呼び出しの誤りは終了コード 2 になる', () => {
  assert.equal(run({ '--route': 'ほか' }).status, 2, '知らない点検の道');
  assert.equal(run({ '--tools-dir': '/s/skill/tools' }).status, 2, '/.tools で終わらないツールのフォルダのパス');
  assert.equal(run({ '--data-file': 'なし' }).status, 2, 'ブラウザ側でプロジェクトがあり、ふだんのデータのファイルがない');
  assert.equal(run({ '--kit-dir': null }).status, 2, '引数が足りない');
});
