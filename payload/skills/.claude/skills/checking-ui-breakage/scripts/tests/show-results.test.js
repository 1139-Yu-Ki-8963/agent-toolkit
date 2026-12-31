#!/usr/bin/env node
// 目的: 決まり 決まり/まとめ.sql/show-results.sql のテスト。作る範囲が「すべての流れ」のときに崩れの一覧を出し、準備の一式が前の形のときに新しい形へ移す手順の塊を追加し、一時フォルダに adapter-unasked.txt があるときに準備情報にアダプタの記録を追加する方法の塊を追加し、作る範囲が短く準備の一式が前の形でないときは何も出さず、入力を読めないときは標準エラーの「理由: 」「ユーザーが次にすること: 」の 2 行と終了コード 2 になることを、架空の値で確かめる。
// 引数: なし(node で直接実行する)
// 読むもの: ../共通/scripts/shared/書き出す.mjs と scripts/決まり/まとめ.sql/show-results.sql
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
'use strict';
require('../../../共通/scripts/tests/テストの準備.js');
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const test = require('node:test');

const SCRIPT = path.join(__dirname, '..', '../../共通/scripts/shared', '書き出す.mjs');
const LINE = '書いた: /x/report.html(直すところ 11 件、決めてほしいこと 2 件、問題がなかった値 6 件)';

function setup(input) {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'show-results-test-'));
  fs.writeFileSync(path.join(tmp, 'confirmed-input.json'), JSON.stringify({
    '対象のパス': 'src/会員の一覧.tsx', '書く先のパス': 'なし', 'レポートの置き場': 'e2e/reports', '作る範囲': 'すべての流れ', '点検の道': 'DB',
    'ふだんのデータのファイルのパス': 'なし', 'プロジェクトの有無': 'プロジェクトがある', '部品の名前': '会員の一覧', '準備の一式のフォルダ': 'e2e',
    '準備の一式の形': '新しい形', '移す手順': [], 'アダプタの置き場': 'e2e/screens/会員の一覧', ...input,
  }));
  fs.writeFileSync(path.join(tmp, 'report-line.txt'), LINE + '\n');
  return tmp;
}
const run = (tmp) => spawnSync(process.execPath, [SCRIPT, '決まり/まとめ.sql/show-results.sql', 'tmp:=' + tmp], { encoding: 'utf8' });

test('すべての流れのときは崩れの一覧だけを出し、準備の一式が前の形のときは移す手順の塊を後ろに追加する', () => {
  const tmp = setup({});
  try {
    const r = run(tmp);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout, '**崩れの一覧**\n- 直すところ: 11 件\n- 決めてほしいこと: 2 件\n- 問題がなかった値: 6 件\n- 崩れのレポート: e2e/reports/会員の一覧.崩れのレポート.html\n- 直し方: 崩れのレポートの最初の画面「直す崩れを選ぶ」でチェックを入れ、できた文をチャットに貼る\n');
    fs.writeFileSync(path.join(tmp, 'confirmed-input.json'), JSON.stringify({ ...JSON.parse(fs.readFileSync(path.join(tmp, 'confirmed-input.json'), 'utf8')), '準備の一式の形': '前の形', '移す手順': [{ from: 'e2e/準備情報.json', to: 'e2e/info/準備情報.json' }] }));
    const old = run(tmp);
    assert.equal(old.status, 0, old.stderr);
    assert.match(old.stdout, /^\*\*崩れの一覧\*\*\n[\s\S]*\n\n\*\*準備の一式を新しい形へ移す手順\*\*\n- 一式のフォルダ: e2e\n- e2e\/準備情報\.json → e2e\/info\/準備情報\.json\n/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('一時フォルダに adapter-unasked.txt があるときは、崩れの一覧のあとに、準備情報にアダプタの記録を追加する方法の塊を追加する', () => {
  const tmp = setup({});
  try {
    const block = '**準備情報にアダプタの記録を追加する方法**\n- 追加しなかったもの: e2e/screens/会員の一覧/adapter.ts\n- 追加する方法: 依頼の文に「既にあるアダプタと記録と準備情報を上書きする」と書いて、同じ依頼をもう一度実行する\n';
    fs.writeFileSync(path.join(tmp, 'adapter-unasked.txt'), block);
    const r = run(tmp);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout, '**崩れの一覧**\n- 直すところ: 11 件\n- 決めてほしいこと: 2 件\n- 問題がなかった値: 6 件\n- 崩れのレポート: e2e/reports/会員の一覧.崩れのレポート.html\n- 直し方: 崩れのレポートの最初の画面「直す崩れを選ぶ」でチェックを入れ、できた文をチャットに貼る\n\n' + block);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('作る範囲が短く、準備の一式が前の形でないときは何も出さない', () => {
  const tmp = setup({ '作る範囲': '点検用のデータと切り替えだけ', '点検の道': 'ブラウザ側', 'レポートの置き場': 'なし' });
  try {
    fs.rmSync(path.join(tmp, 'report-line.txt'));
    const r = run(tmp);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout, '');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('report-line.txt がないすべての流れと、引数の誤りは、標準エラーの 2 行と終了コード 2 になる', () => {
  const tmp = setup({});
  try {
    fs.rmSync(path.join(tmp, 'report-line.txt'));
    const r = run(tmp);
    assert.equal(r.status, 2);
    assert.match(r.stderr, /^理由: 崩れの一覧の文面を作れない\(.*\)。\nユーザーが次にすること: 標準エラーの理由を確かめてから、もう一度実行する。\n$/);
    const bad = spawnSync(process.execPath, [SCRIPT, '決まり/まとめ.sql/show-results.sql'], { encoding: 'utf8' });
    assert.equal(bad.status, 2);
    assert.match(bad.stderr, /^理由: 引数が/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
