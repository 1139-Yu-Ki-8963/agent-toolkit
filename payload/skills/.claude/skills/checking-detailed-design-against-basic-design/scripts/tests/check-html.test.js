#!/usr/bin/env node
// check-html.js のテスト。架空のリポジトリから cut-source.js と render-html.js で書いた HTML を確かめ、章、列、並び、件数、原文を変えた HTML が指摘になるかを見る。一時ファイルは TMPDIR の下(なければ /tmp)に作り、終了時に消す。
'use strict';
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const script = path.join(__dirname, '..', 'check-html.js');
const render = path.join(__dirname, '..', 'render-html.js');
const cutter = path.join(__dirname, '..', 'cut-source.js');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'check-html-test-'));
const repo = path.join(tmp, 'repo');
const dir = path.join(tmp, 'work');
const failures = [];
const check = (ok, message) => { if (!ok) failures.push('失敗: ' + message); };
const write = (name, value) => fs.writeFileSync(path.join(dir, name), JSON.stringify(value));
const node = (args) => spawnSync(process.execPath, args, { encoding: 'utf8' });
const html = path.join(dir, '結果.html');
const runCheck = () => node([script, '--dir', dir, '--repo', repo, '--html', html]);

try {
  fs.mkdirSync(path.join(repo, 'docs'), { recursive: true });
  fs.mkdirSync(dir);
  fs.writeFileSync(path.join(repo, 'docs', '基本設計.md'), '# 入力項目\n| 氏名 <姓> & "名" | 必須 |\n| メール | 必須 |\n| 住所 | 任意 |\n');
  fs.writeFileSync(path.join(repo, 'docs', '詳細設計.md'), '# 入力チェック\n| 氏名 | 必須 | 20 桁まで |\n| 確認の画面へ進む |\n');
  fs.writeFileSync(path.join(repo, 'docs', '議事録.md'), '# 決定\n- 住所の扱いは暫定とし、決まり次第反映する\n');
  write('観点と資料の場所.json', [
    { id: 'v1', area: '画面', deliverable: '画面入出力項目一覧', element: '必須: 入力が必須かどうか', target: '入力チェックの処理', scope: '対象', scopeReason: '', basic: [{ file: 'docs/基本設計.md', heading: '入力項目', readable: true }], detailed: [{ file: 'docs/詳細設計.md', heading: '入力チェック', readable: true }, { file: 'docs/画面.xlsx', heading: '', readable: false }] },
    { id: 'v2', area: '帳票', deliverable: '帳票一覧', element: '帳票名: 帳票の名前', target: '帳票の出力の処理', scope: '対象外', scopeReason: '基本設計の資料に帳票がない', basic: [], detailed: [] },
    { id: 'v3', area: 'バッチ', deliverable: 'バッチ処理一覧', element: '実行周期: いつ動くか', target: 'ジョブの設定', scope: '対象', scopeReason: '', basic: [], detailed: [] }
  ]);
  write('記載の場所.json', [
    { id: 'i1', viewpoint: 'v1', file: 'docs/基本設計.md', start: 2, end: 2, phrase: '氏名' },
    { id: 'i2', viewpoint: 'v1', file: 'docs/基本設計.md', start: 3, end: 3, phrase: 'メール' },
    { id: 'i3', viewpoint: 'v1', file: 'docs/基本設計.md', start: 4, end: 4, phrase: '住所' },
    { id: 'i4', viewpoint: 'v1', file: 'docs/基本設計.md', start: 9, end: 9, phrase: '年齢' }
  ]);
  const cutItems = node([cutter, '--base', repo, '--in', path.join(dir, '記載の場所.json'), '--out', path.join(dir, '記載の一覧.json')]);
  check(cutItems.status === 0, '記載の原文を切り出せない(' + cutItems.stderr + ')');
  write('判定の結果.json', [
    { id: 'i1', verdict: '引き継がれている', severity: 'なし', reason: '詳細設計に氏名の必須の決まりがある' },
    { id: 'i2', verdict: '引き継がれていない・違う', severity: '重大', reason: '詳細設計にメールの必須の決まりがない' },
    { id: 'i3', verdict: '先送りのまま', severity: 'なし', reason: '議事録に暫定とある' },
    { id: 'i4', verdict: '判定できない', severity: 'なし', reason: '照合する語句「年齢」が 9〜9 行目にない' }
  ]);
  write('基本設計に無い仕様.json', [{ id: 'e1', viewpoint: 'v1', searched: '基本設計の入力項目の見出しを探し、なかった。' }]);
  write('引用の場所.json', [
    { id: 'i1/詳細設計', owner: 'i1', kind: '詳細設計', file: 'docs/詳細設計.md', start: 2, end: 2, phrase: '氏名' },
    { id: 'i3/決定の記録', owner: 'i3', kind: '決定の記録', file: 'docs/議事録.md', start: 2, end: 2, phrase: '暫定' },
    { id: 'e1/基本設計に無い仕様', owner: 'e1', kind: '基本設計に無い仕様', file: 'docs/詳細設計.md', start: 3, end: 3, phrase: '確認の画面' }
  ]);
  const rendered = node([render, '--dir', dir, '--feature', '会員登録', '--repo', repo, '--started', '2026-01-02-0304', '--out', html]);
  check(rendered.status === 0, 'テストの HTML を書けない(' + rendered.stderr + ')');
  const ok = runCheck();
  check(ok.status === 0 && ok.stdout.includes('原文の欄 6 個'), '一致する HTML の終了コードが 0 でないか、原文の欄を 6 個比べていない(' + ok.stdout + ok.stderr + ')');
  const original = fs.readFileSync(html, 'utf8');
  const variant = (changed) => { fs.writeFileSync(html, changed); const result = runCheck(); fs.writeFileSync(html, original); return result; };
  const textChanged = variant(original.replace('&amp; &quot;名&quot;', '&amp; 名'));
  check(textChanged.status === 1 && textChanged.stdout.includes('元のファイルの行と違う'), '基本設計の原文を変えた HTML で終了コード 1 と原文の指摘にならない');
  const decisionChanged = variant(original.replace('住所の扱いは暫定とし', '住所の扱いは決着とし'));
  check(decisionChanged.status === 1 && decisionChanged.stdout.includes('docs/議事録.md の 2〜2 行目'), '決定の記録の原文を変えた HTML で指摘にならない');
  const dropped = variant(original.replace(/<tr class="item" data-id="i4"[\s\S]*?<\/tr>/, ''));
  check(dropped.status === 1 && dropped.stdout.includes('記載の行'), '記載の行を消した HTML で件数の指摘にならない');
  const rows = original.match(/<tr class="item"[\s\S]*?<\/tr>/g);
  const swapped = variant(original.replace(rows[0], '@@').replace(rows[1], rows[0]).replace('@@', rows[1]));
  check(swapped.status === 1 && swapped.stdout.includes('重い順'), '記載の行の並びを入れ替えた HTML で並びの指摘にならない');
  const renamed = variant(original.replace('<h2>網羅</h2>', '<h2>網羅の表</h2>'));
  check(renamed.status === 1 && renamed.stdout.includes('章の見出し'), '章の見出しを変えた HTML で指摘にならない');
  const column = variant(original.replace('<th>重さ</th>', '<th>重要度</th>'));
  check(column.status === 1 && column.stdout.includes('列'), '列の名前を変えた HTML で指摘にならない');
  const summary = variant(original.replace('<td>先送りのまま</td><td>1 件</td>', '<td>先送りのまま</td><td>2 件</td>'));
  check(summary.status === 1 && summary.stdout.includes('まとめの「先送りのまま」'), 'まとめの件数を変えた HTML で指摘にならない');
  const missing = variant(original.replace('<td>資料が見つからない観点</td><td>1 件</td>', '<td>資料が見つからない観点</td><td>2 件</td>'));
  check(missing.status === 1, '対象外を数えた資料が見つからない観点の件数で指摘にならない');
  const extra = variant(original.replace(/<tr class="extra"[\s\S]*?<\/tr>/, ''));
  check(extra.status === 1 && extra.stdout.includes('基本設計に無い仕様の行'), '基本設計に無い仕様の行を消した HTML で指摘にならない');
  fs.writeFileSync(path.join(repo, 'docs', '詳細設計.md'), '# 入力チェック\n| 氏名 | 任意 |\n| 確認の画面へ進む |\n');
  const sourceChanged = runCheck();
  check(sourceChanged.status === 1 && sourceChanged.stdout.includes('docs/詳細設計.md の 2〜2 行目'), '元のファイルが変わったときに詳細設計の原文の指摘にならない');
  check(node([script]).status === 2, '引数がないときの終了コードが 2 でない');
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
