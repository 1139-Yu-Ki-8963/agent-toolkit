#!/usr/bin/env node
// render-html.js のテスト。原文に <、&、引用符、改行を含む場合を確かめる。一時ファイルは TMPDIR の下(なければ /tmp)に作り、終了時に消す。
'use strict';
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const script = path.join(__dirname, '..', 'render-html.js');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'render-html-test-'));
const failures = [];
const check = (ok, message) => { if (!ok) failures.push('失敗: ' + message); };
const write = (name, value) => fs.writeFileSync(path.join(tmp, name), JSON.stringify(value));

try {
  write('観点と資料の場所.json', [
    { id: 'v1', area: '画面', deliverable: '画面入出力項目一覧', element: '必須: 入力が必須かどうか', target: '入力チェックの処理', basic: [{ file: 'docs/基本設計.md', heading: '入力項目' }], detailed: [{ file: 'docs/詳細設計.md', heading: '入力チェック' }] },
    { id: 'v2', area: '帳票', deliverable: '帳票一覧', element: '帳票名: 帳票の名前', target: '帳票の出力の処理', basic: [], detailed: [] }
  ]);
  write('記載の一覧.json', [
    { id: 'i1', viewpoint: 'v1', file: 'docs/基本設計.md', start: 3, end: 4, phrase: '氏名', state: '切り出せた', reason: '', text: '氏名 <姓> & "名"\n\'必須\'' },
    { id: 'i2', viewpoint: 'v1', file: 'docs/基本設計.md', start: 9, end: 9, phrase: '電話', state: '判定できない', reason: '照合する語句「電話」が 9〜9 行目にない', text: '' },
    { id: 'i3', viewpoint: 'v1', file: 'docs/基本設計.md', start: 5, end: 5, phrase: 'メール', state: '切り出せた', reason: '', text: 'メール' }
  ]);
  write('判定の結果.json', [
    { id: 'i1', verdict: '引き継がれている', votes: '引き継がれている 3 人', reason: '詳細設計に同じ必須の決まりがある', detailed: { file: 'docs/詳細設計.md', start: 10, end: 12 } },
    { id: 'i3', verdict: '引き継がれていない', votes: '引き継がれていない 2 人、判定できない 1 人', reason: '詳細設計にメールの項目がない', detailed: null }
  ]);
  const out = path.join(tmp, '結果.html');
  const run = spawnSync(process.execPath, [script, '--dir', tmp, '--feature', '会員登録', '--repo', '/example/repo', '--started', '2026-01-02-0304', '--out', out], { encoding: 'utf8' });
  check(run.status === 0, '正しい呼び出しの終了コードが 0 でない(' + run.status + ' ' + run.stderr + ')');
  const html = fs.readFileSync(out, 'utf8');
  check(html.includes('<pre class="basic-text">氏名 &lt;姓&gt; &amp; &quot;名&quot;\n&#39;必須&#39;</pre>'), '基本設計の原文が逃がした形で入っていない');
  check(html.includes('docs/詳細設計.md の 10〜12 行目'), '詳細設計の場所が中身の言葉で書かれていない');
  check(/data-id="i3">[\s\S]*?<td>引き継がれていない<\/td>[\s\S]*?<td>なし<\/td>/.test(html), '詳細設計の場所がない判定の場所が「なし」にならない');
  check(!html.includes('<姓>'), '原文の < がそのまま入っている');
  check((html.match(/<tr class="viewpoint" /g) || []).length === 2, '観点の行が 2 件でない');
  check((html.match(/<tr class="item" /g) || []).length === 3, '記載の行が 3 件でない');
  check(html.includes('data-result="基本設計に書かれていない"'), '記載のない観点が「基本設計に書かれていない」にならない');
  check(/data-id="i2">[\s\S]*?<td>判定できない<\/td>/.test(html), '切り出せなかった記載が「判定できない」にならない');
  check(html.includes('引き継がれている 1 件、引き継がれていない 1 件、判定できない 1 件'), '判定ごとの件数が合わない');
  check(html.includes('docs/基本設計.md の 3〜4 行目'), '場所が中身の言葉で書かれていない');
  check(html.includes('2026-01-02 03:04'), '突き合わせた日時が読める形でない');
  const noArgs = spawnSync(process.execPath, [script], { encoding: 'utf8' });
  check(noArgs.status === 2, '引数がないときの終了コードが 2 でない');
  fs.rmSync(path.join(tmp, '判定の結果.json'));
  const missing = spawnSync(process.execPath, [script, '--dir', tmp, '--feature', '会員登録', '--repo', '/example/repo', '--started', '2026-01-02-0304', '--out', out], { encoding: 'utf8' });
  check(missing.status === 2, 'JSON がないときの終了コードが 2 でない');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}

if (failures.length) {
  process.stdout.write(failures.join('\n') + '\n');
  process.exit(1);
}
process.stdout.write('render-html.js のテスト: すべて合格\n');
