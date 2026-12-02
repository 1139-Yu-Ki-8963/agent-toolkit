#!/usr/bin/env node
// render-html.js のテスト。引用の場所の切り出し、5 つの区分、重さ、並び、決定の記録、対象外、読めない資料、基本設計に無い仕様、原文の逃がしを確かめる。一時ファイルは TMPDIR の下(なければ /tmp)に作り、終了時に消す。
'use strict';
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const script = path.join(__dirname, '..', 'render-html.js');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'render-html-test-'));
const failures = [];
const check = (ok, message) => { if (!ok) failures.push('失敗: ' + message); };
const write = (name, value) => fs.writeFileSync(path.join(tmp, name), JSON.stringify(value));
const cut = (id, text) => ({ id: id, viewpoint: 'v1', file: 'docs/基本設計.md', start: 1, end: 1, phrase: 'x', state: '切り出せた', reason: '', text: text });
const quote = (owner, kind, file, start, phrase) => ({ id: owner + '/' + kind, owner: owner, kind: kind, file: file, start: start, end: start, phrase: phrase });
const repo = path.join(tmp, 'repo');
const lines = (map) => Array.from({ length: 30 }, (_, i) => map[i + 1] || '行 ' + (i + 1)).join('\n') + '\n';
const out = path.join(tmp, '結果.html');
const run = () => spawnSync(process.execPath, [script, '--dir', tmp, '--feature', '会員登録', '--repo', repo, '--started', '2026-01-02-0304', '--out', out], { encoding: 'utf8' });

try {
  fs.mkdirSync(path.join(repo, 'docs'), { recursive: true });
  fs.writeFileSync(path.join(repo, 'docs', '詳細設計.md'), lines({ 10: '氏名 必須', 20: '確認の画面へ進む' }));
  fs.writeFileSync(path.join(repo, 'docs', '議事録.md'), lines({ 3: '電話は任意にする', 5: '住所は暫定' }));
  write('観点と資料の場所.json', [
    { id: 'v1', area: '画面', deliverable: '画面入出力項目一覧', element: '必須: 入力が必須かどうか', target: '入力チェックの処理', scope: '対象', scopeReason: '', basic: [{ file: 'docs/基本設計.md', heading: '入力項目', readable: true }, { file: 'docs/画面.png', heading: '', readable: false }], detailed: [{ file: 'docs/詳細設計.md', heading: '入力チェック', readable: true }] },
    { id: 'v2', area: '帳票', deliverable: '帳票一覧', element: '帳票ID／名称: 帳票を見分ける名前', target: '帳票の出力の処理', scope: '対象外', scopeReason: '会員登録の基本設計の資料に帳票がない', basic: [], detailed: [] },
    { id: 'v3', area: 'バッチ', deliverable: 'バッチ処理一覧', element: '実行周期: いつ動くか', target: 'ジョブの設定', scope: '対象', scopeReason: '', basic: [], detailed: [] }
  ]);
  write('記載の一覧.json', [
    cut('i1', '氏名 <姓> & "名"\n\'必須\''),
    cut('i2', '電話'),
    cut('i3', 'メール'),
    cut('i4', '住所'),
    { id: 'i5', viewpoint: 'v1', file: 'docs/基本設計.md', start: 9, end: 9, phrase: '年齢', state: '判定できない', reason: '照合する語句「年齢」が 9〜9 行目にない', text: '' },
    cut('i6', '性別'),
    cut('i7', '職業')
  ]);
  write('判定の結果.json', [
    { id: 'i1', verdict: '引き継がれている', severity: 'なし', reason: '詳細設計に同じ必須の決まりがある' },
    { id: 'i2', verdict: '人の決定で変えた', severity: 'なし', reason: '議事録で任意に変えた' },
    { id: 'i3', verdict: '引き継がれていない・違う', severity: '重大', reason: '詳細設計にメールの必須の決まりがない' },
    { id: 'i4', verdict: '先送りのまま', severity: 'なし', reason: '議事録に暫定とある' },
    { id: 'i6', verdict: '人の決定で変えた', severity: 'なし', reason: '決定の記録を示した' },
    { id: 'i7', verdict: '引き継がれている', severity: 'なし', reason: '詳細設計に職業の項目がある' }
  ]);
  write('基本設計に無い仕様.json', [{ id: 'e1', viewpoint: 'v1', searched: '基本設計の入力項目の見出しを探し、なかった。' }, { id: 'e2', viewpoint: 'v1', searched: '基本設計のメッセージの見出しを探し、なかった。' }]);
  write('引用の場所.json', [
    quote('i1', '詳細設計', 'docs/詳細設計.md', 10, '氏名 必須'),
    quote('i2', '決定の記録', 'docs/議事録.md', 3, '電話は任意にする'),
    quote('i4', '決定の記録', 'docs/議事録.md', 5, '住所は暫定'),
    quote('e1', '基本設計に無い仕様', 'docs/詳細設計.md', 20, '確認の画面へ進む'),
    quote('i7', '詳細設計', 'docs/詳細設計.md', 99, '職業'),
    quote('e2', '基本設計に無い仕様', 'docs/詳細設計.md', 10, 'メール')
  ]);
  const ok = run();
  check(ok.status === 0, '正しい呼び出しの終了コードが 0 でない(' + ok.status + ' ' + ok.stderr + ')');
  const html = fs.readFileSync(out, 'utf8');
  const chapters = [...html.matchAll(/<h2>([^<]*)<\/h2>/g)].map((found) => found[1]);
  check(chapters.join('|') === '突き合わせの条件|まとめ|記載ごとの判定|基本設計に無い仕様|網羅', '5 つの章がこの順に並ばない');
  check(html.includes('<th>観点</th><th>基本設計の場所</th><th>基本設計の原文</th><th>判定</th><th>重さ</th><th>詳細設計の場所</th><th>詳細設計の原文</th><th>決定の記録</th><th>判定の理由</th>'), '記載ごとの判定の列が決めた順でない');
  check(html.includes('<th>観点</th><th>対象か</th><th>基本設計の資料</th><th>詳細設計の資料</th><th>読めない資料</th><th>記載の件数</th><th>区分ごとの件数</th>'), '網羅の列が決めた順でない');
  check(!html.includes('判定者の票'), '列「判定者の票」が残っている');
  const order = [...html.matchAll(/<tr class="item" data-id="([^"]*)"/g)].map((found) => found[1]).join(',');
  check(order === 'i3,i4,i5,i6,i7,i2,i1', '記載の行が区分の重い順に並ばない(' + order + ')');
  check(/data-id="i6" data-verdict="判定できない"[\s\S]*?決定の記録の場所がない/.test(html), '決定の記録の場所がない「人の決定で変えた」が「判定できない」にならない');
  check(/data-id="i7" data-verdict="判定できない"[\s\S]*?詳細設計の場所 docs\/詳細設計.md の 99〜99 行目 を切り出せない/.test(html), '行の範囲がファイルの外の詳細設計の場所が「判定できない」にならない');
  check(html.includes('<tr class="extra" data-id="e2"><td>画面 / 画面入出力項目一覧 / 必須</td><td>docs/詳細設計.md の 10〜10 行目</td><td><pre class="source" data-kind="詳細設計"></pre></td><td>基本設計のメッセージの見出しを探し、なかった。(詳細設計の原文を切り出せない: 照合する語句「メール」が 10〜10 行目にない)</td>'), '照合する語句がない引用の原文の欄が空にならないか、理由が添わない');
  check(/data-id="i3" data-verdict="引き継がれていない・違う" data-severity="重大"/.test(html), '重さが行に入っていない');
  check(html.includes('<pre class="source" data-kind="基本設計" data-file="docs/基本設計.md" data-start="1" data-end="1">氏名 &lt;姓&gt; &amp; &quot;名&quot;\n&#39;必須&#39;</pre>'), '基本設計の原文が逃がした形で、場所を持って入っていない');
  check(html.includes('docs/議事録.md の 5〜5 行目<pre class="source" data-kind="決定の記録" data-file="docs/議事録.md" data-start="5" data-end="5">住所は暫定</pre>'), '先送りのままの決定の記録の場所と原文が入っていない');
  check(/data-id="i3"[^>]*>(<td>[\s\S]*?<\/td>){7}<td>なし<\/td>/.test(html), '決定の記録が要らない判定の決定の記録が「なし」にならない');
  check(html.includes('<td>引き継がれていない・違う</td><td>1 件(重大 1 件、中 0 件、軽 0 件)</td>'), 'まとめの重さごとの内訳が合わない');
  check(html.includes('<td>判定できない</td><td>3 件</td>'), 'まとめの判定できないの件数が合わない');
  check(html.includes('<td>人の決定で変えた</td><td>1 件</td>') && html.includes('<td>引き継がれている</td><td>1 件</td>') && html.includes('<td>先送りのまま</td><td>1 件</td>'), 'まとめの区分ごとの件数が合わない');
  check(html.includes('<td>基本設計に無い仕様</td><td>2 件</td>'), 'まとめの基本設計に無い仕様の件数が合わない');
  check(html.includes('<td>資料が見つからない観点</td><td>1 件</td>'), '対象外を数えた、または資料が見つからない観点の件数が合わない');
  check(html.includes('<td>資料はあるが読めない観点</td><td>1 件</td>'), '資料はあるが読めない観点の件数が合わない');
  const summary = [...html.matchAll(/<tr class="summary" data-kind="([^"]*)"/g)].map((found) => found[1]).join('|');
  check(summary === '引き継がれていない・違う|先送りのまま|人の決定で変えた|引き継がれている|判定できない|基本設計に無い仕様|資料が見つからない観点|資料はあるが読めない観点', 'まとめの 8 行が決めた順でない');
  check(html.includes('<td>帳票 / 帳票一覧 / 帳票ID／名称</td><td>対象外(会員登録の基本設計の資料に帳票がない)</td>'), '対象外の観点と理由が網羅に出ない');
  check(html.includes('<td>バッチ / バッチ処理一覧 / 実行周期</td><td>対象</td><td>なし</td><td>なし</td><td>なし</td><td>0 件</td><td>基本設計に書かれていない観点</td>'), '基本設計の資料がない対象の観点が「基本設計に書かれていない観点」にならない');
  check(html.includes('<td>docs/画面.png</td>'), '読めない資料が網羅に出ない');
  check(html.includes('<tr class="extra" data-id="e1"><td>画面 / 画面入出力項目一覧 / 必須</td><td>docs/詳細設計.md の 20〜20 行目</td><td><pre class="source" data-kind="詳細設計" data-file="docs/詳細設計.md" data-start="20" data-end="20">確認の画面へ進む</pre></td>'), '基本設計に無い仕様の行が場所と原文を持たない');
  check(html.includes('2026-01-02 03:04'), '突き合わせた日時が読める形でない');
  const noArgs = spawnSync(process.execPath, [script], { encoding: 'utf8' });
  check(noArgs.status === 2, '引数がないときの終了コードが 2 でない');
  write('判定の結果.json', [{ id: 'i3', verdict: '引き継がれていない・違う', severity: 'とても', reason: 'x' }]);
  check(run().status === 2, '重さの値が決まった値でないときの終了コードが 2 でない');
  write('判定の結果.json', [{ id: 'i3', verdict: '引き継がれていない', severity: 'なし', reason: 'x' }]);
  check(run().status === 2, '判定の値が 5 つの区分にないときの終了コードが 2 でない');
  fs.rmSync(path.join(tmp, '引用の場所.json'));
  check(run().status === 2, 'JSON がないときの終了コードが 2 でない');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}

if (failures.length) {
  process.stdout.write(failures.join('\n') + '\n');
  process.exit(1);
}
process.stdout.write('render-html.js のテスト: すべて合格\n');
