#!/usr/bin/env node
// check-html.js のテスト。render-html.js で書いた HTML を確かめる。一時ファイルは TMPDIR の下(なければ /tmp)に作り、終了時に消す。
'use strict';
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const script = path.join(__dirname, '..', 'check-html.js');
const render = path.join(__dirname, '..', 'render-html.js');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'check-html-test-'));
const failures = [];
const check = (ok, message) => { if (!ok) failures.push('失敗: ' + message); };
const write = (name, value) => fs.writeFileSync(path.join(tmp, name), JSON.stringify(value));
const html = path.join(tmp, '結果.html');
const runCheck = () => spawnSync(process.execPath, [script, '--dir', tmp, '--html', html], { encoding: 'utf8' });

try {
  write('観点と資料の場所.json', [
    { id: 'v1', area: '画面', deliverable: '画面入出力項目一覧', element: '必須: 入力が必須かどうか', target: '入力チェックの処理', basic: [{ file: 'docs/基本設計.md', heading: '入力項目' }], detailed: [{ file: 'docs/詳細設計.md', heading: '' }] },
    { id: 'v2', area: '帳票', deliverable: '帳票一覧', element: '帳票名: 帳票の名前', target: '帳票の出力の処理', basic: [], detailed: [] }
  ]);
  write('記載の一覧.json', [
    { id: 'i1', viewpoint: 'v1', file: 'docs/基本設計.md', start: 3, end: 4, phrase: '氏名', state: '切り出せた', reason: '', text: '氏名 <姓> & "名"\n\'必須\'' },
    { id: 'i2', viewpoint: 'v1', file: 'docs/基本設計.md', start: 9, end: 9, phrase: '電話', state: '判定できない', reason: '語句がない', text: '' }
  ]);
  write('判定の結果.json', [{ id: 'i1', verdict: '引き継がれていない', votes: '引き継がれていない 2 人、引き継がれている 1 人', reason: '詳細設計に必須の決まりがない', detailed: null }]);
  const rendered = spawnSync(process.execPath, [render, '--dir', tmp, '--feature', '会員登録', '--repo', '/example/repo', '--started', '2026-01-02-0304', '--out', html], { encoding: 'utf8' });
  check(rendered.status === 0, 'テストの HTML を書けない(' + rendered.stderr + ')');
  const ok = runCheck();
  check(ok.status === 0, '一致する HTML の終了コードが 0 でない(' + ok.stdout + ')');
  const original = fs.readFileSync(html, 'utf8');
  fs.writeFileSync(html, original.replace('&amp; &quot;名&quot;', '&amp; 名'));
  const changed = runCheck();
  check(changed.status === 1 && changed.stdout.includes('基本設計の原文'), '原文を変えた HTML で終了コード 1 と原文の指摘にならない');
  fs.writeFileSync(html, original.replace(/<tr class="item" data-id="i2">[\s\S]*?<\/tr>/, ''));
  const dropped = runCheck();
  check(dropped.status === 1 && dropped.stdout.includes('記載の行'), '記載の行を消した HTML で終了コード 1 と件数の指摘にならない');
  fs.writeFileSync(html, original.replace('data-result="基本設計に書かれていない"', 'data-result="あり"'));
  const notWritten = runCheck();
  check(notWritten.status === 1 && notWritten.stdout.includes('基本設計に書かれていない'), '「基本設計に書かれていない」を消した HTML で指摘にならない');
  const noArgs = spawnSync(process.execPath, [script], { encoding: 'utf8' });
  check(noArgs.status === 2, '引数がないときの終了コードが 2 でない');
  fs.rmSync(html);
  check(runCheck().status === 2, 'HTML がないときの終了コードが 2 でない');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}

if (failures.length) {
  process.stdout.write(failures.join('\n') + '\n');
  process.exit(1);
}
process.stdout.write('check-html.js のテスト: すべて合格\n');
