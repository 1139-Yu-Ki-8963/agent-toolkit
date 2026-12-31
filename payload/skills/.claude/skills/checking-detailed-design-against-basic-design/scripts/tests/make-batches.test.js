#!/usr/bin/env node
// 目的: make-batches.js が、架空の資料から決めた出力と終了コードを出し、合わない入力を見つけるかを確かめる。
// 引数: なし
// 読むもの: なし
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
'use strict';
require('../../../共通/scripts/tests/テストの準備.js');
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const script = path.join(__dirname, '..', '../../共通/scripts/shared', '書き出す.mjs');
const template = path.join(__dirname, '..', '..', 'references', '判定の委任.md');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'make-batches-test-'));
const failures = [];
const check = (ok, message) => { if (!ok) failures.push('失敗: ' + message); };
const record = (id, viewpoint, state) => ({ id: id, viewpoint: viewpoint, viewpoints: viewpoint ? [viewpoint] : [], file: 'docs/基本設計/会員登録.md', start: Number(id.slice(1)), end: Number(id.slice(1)), phrase: 'x', state: state || '切り出せた', reason: '', text: '| 項目' + id + ' | $& <機能の名前> |' });
const run = (dir) => spawnSync(process.execPath, [script, '決まり/まとめ.sql/make-batches.sql', 'dir:=' + dir, 'template:=' + template, 'feature:=会員登録', 'repo:=/repo', 'form:=' + dir + '/形のファイル.md', 'size:=2'], { encoding: 'utf8' });
const write = (dir, records) => {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, '記載の一覧.json'), JSON.stringify(records));
  fs.writeFileSync(path.join(dir, '資料の一覧.json'), JSON.stringify([
    { file: 'docs/詳細設計/会員登録処理.md', side: '詳細設計', readable: true, excluded: '' },
    { file: 'docs/詳細設計/ログイン処理.md', side: '詳細設計', readable: true, excluded: '別の機能の文書' },
    { file: 'docs/詳細設計/画面遷移.png', side: '詳細設計', readable: false, excluded: '' },
    { file: 'docs/基本設計/会員登録.md', side: '基本設計', readable: true, excluded: '' },
    { file: 'docs/詳細設計/A_会員登録DB.md', side: '詳細設計', readable: true, excluded: '' }
  ]));
};

try {
  const one = path.join(tmp, 'one');
  write(one, [record('r1', '1'), record('r2', '5'), record('r3', '', '判定できない'), record('r4', '9'), record('r5', '1')]);
  const first = run(one);
  check(first.status === 0, '正しい呼び出しの終了コードが 0 でない(' + first.status + first.stderr + ')');
  check(first.stdout.includes('組の数: 2') && first.stdout.includes('詳細設計の資料: 2 件'), '標準出力が組の数と詳細設計の資料の件数を持たない(' + first.stdout + ')');
  const batches = JSON.parse(fs.readFileSync(path.join(one, '組の一覧.json'), 'utf8'));
  check(JSON.stringify(batches.map((batch) => batch.ids)) === JSON.stringify([['r1', 'r2'], ['r4', 'r5']]), '組が、記載の一覧の順の 2 件ずつでない(状態「判定できない」を除く)');
  const text = fs.readFileSync(path.join(one, '判定の依頼-001.txt'), 'utf8');
  check(text.includes('2 組のうちの 1 組目') && text.includes('判定する記載(2 件)'), '指示文が組の番号と件数を持たない');
  check(text.includes('- docs/詳細設計/A_会員登録DB.md\n- docs/詳細設計/会員登録処理.md'), '詳細設計の資料の一覧が、読める詳細設計のファイルの全部を名前の順に持たない');
  check(!text.includes('ログイン処理') && !text.includes('画面遷移') && !text.includes('docs/基本設計/会員登録.md\n- '), '詳細設計の資料の一覧が、除いたファイルか読めない資料か基本設計のファイルを持つ');
  check(text.includes('記載: r1\n- 基本設計の場所: docs/基本設計/会員登録.md の 1〜1 行目\n- 原文:\n| 項目r1 | $& <機能の名前> |'), '記載の塊が、原文をそのまま持たない');
  check(!/基本設計で決めること:|詳細設計で引き継ぐ先:|領域:/.test(text), '指示文が観点の値を持つ');
  const other = path.join(tmp, 'other');
  write(other, [record('r1', '2'), record('r2', ''), record('r3', '', '判定できない'), record('r4', '7'), record('r5', '3')]);
  run(other);
  check(fs.readFileSync(path.join(other, '判定の依頼-001.txt'), 'utf8').replace(/other/g, 'one') === text, '観点だけが違う記載の一覧で、指示文が変わる');
  const texts = [1, 2, 3].map(() => { run(one); return fs.readFileSync(path.join(one, '判定の依頼-002.txt'), 'utf8'); });
  check(texts.every((value) => value === texts[0]), '同じ入力で 3 回流して、指示文が変わる');
  const empty = path.join(tmp, 'empty');
  write(empty, [record('r1', '1', '判定できない')]);
  const none = run(empty);
  check(none.status === 0 && JSON.parse(fs.readFileSync(path.join(empty, '組の一覧.json'), 'utf8')).length === 0, '切り出せた記載が 0 件のとき、組の一覧が空にならない');
  const noArgs = spawnSync(process.execPath, [script, '決まり/まとめ.sql/make-batches.sql'], { encoding: 'utf8' });
  check(noArgs.status === 2, '引数がないときの終了コードが 2 でない');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}

if (failures.length) {
  process.stdout.write(failures.join('\n') + '\n');
  process.exit(1);
}
process.stdout.write('make-batches.js のテスト: すべて合格\n');
