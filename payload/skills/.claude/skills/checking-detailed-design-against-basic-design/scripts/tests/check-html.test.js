#!/usr/bin/env node
// check-html.js のテスト。架空のリポジトリから cut-source.js と render-html.js で書いた HTML を確かめ、章の見出し、列、件数、差分、差分の並び、原文を変えた HTML と、元のファイルが変わったときが指摘になるかを見る。一時ファイルは TMPDIR の下(なければ /tmp)に作り、終了時に消す。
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
  fs.writeFileSync(path.join(repo, 'docs', '基本設計.md'), '# 入力項目\n| 氏名 <姓> & "名" | 必須 | 20 桁まで |\n| メール | 必須 |\n| 住所 | 任意 |\n| 電話 | 任意 |\n');
  fs.writeFileSync(path.join(repo, 'docs', '詳細設計.md'), '# 入力チェック\n| 氏名 | 必須 | 30 桁まで |\n| 確認の画面へ進む |\n| 電話 | 任意 |\n');
  fs.writeFileSync(path.join(repo, 'docs', '議事録.md'), '# 決定\n- 住所の扱いは暫定とし、決まり次第反映する\n');
  write('観点と資料の場所.json', [
    { id: 'v1', area: '画面', deliverable: '画面入出力項目一覧', element: '必須: 入力が必須かどうか', target: '入力チェックの処理', scope: '対象', scopeReason: '', basic: [{ file: 'docs/基本設計.md', heading: '入力項目', readable: true }], detailed: [{ file: 'docs/詳細設計.md', heading: '入力チェック', readable: true }, { file: 'docs/画面.xlsx', heading: '', readable: false }] },
    { id: 'v2', area: '帳票', deliverable: '帳票一覧', element: '帳票名: 帳票の名前', target: '帳票の出力の処理', scope: '対象外', scopeReason: '基本設計の資料に帳票がない', basic: [], detailed: [] }
  ]);
  write('記載の場所.json', [
    { id: 'i1', viewpoint: 'v1', file: 'docs/基本設計.md', start: 2, end: 2, phrase: '氏名' },
    { id: 'i2', viewpoint: 'v1', file: 'docs/基本設計.md', start: 3, end: 3, phrase: 'メール' },
    { id: 'i3', viewpoint: 'v1', file: 'docs/基本設計.md', start: 4, end: 4, phrase: '住所' },
    { id: 'i4', viewpoint: 'v1', file: 'docs/基本設計.md', start: 9, end: 9, phrase: '年齢' },
    { id: 'i5', viewpoint: 'v1', file: 'docs/基本設計.md', start: 5, end: 5, phrase: '電話' }
  ]);
  const cutItems = node([cutter, '--base', repo, '--in', path.join(dir, '記載の場所.json'), '--out', path.join(dir, '記載の一覧.json')]);
  check(cutItems.status === 0, '記載の原文を切り出せない(' + cutItems.stderr + ')');
  write('判定の結果.json', [
    { id: 'i1', verdict: '引き継がれていない・違う', severity: '中', reason: '詳細設計では氏名が 30 桁まで' },
    { id: 'i2', verdict: '引き継がれていない・違う', severity: '重大', reason: '詳細設計にメールの必須の決まりがない' },
    { id: 'i3', verdict: '先送りのまま', severity: 'なし', reason: '議事録に暫定とある' },
    { id: 'i4', verdict: '判定できない', severity: 'なし', reason: '照合する語句「年齢」が 9〜9 行目にない' },
    { id: 'i5', verdict: '引き継がれている', severity: 'なし', reason: '詳細設計に電話を任意とする決まりがある' }
  ]);
  write('基本設計に無い仕様.json', [{ id: 'e1', viewpoint: 'v1', searched: '基本設計の入力項目の見出しを探し、なかった。' }]);
  write('引用の場所.json', [
    { id: 'i1/詳細設計', owner: 'i1', kind: '詳細設計', file: 'docs/詳細設計.md', start: 2, end: 2, phrase: '30 桁' },
    { id: 'i3/決定の記録', owner: 'i3', kind: '決定の記録', file: 'docs/議事録.md', start: 2, end: 2, phrase: '暫定' },
    { id: 'i5/詳細設計', owner: 'i5', kind: '詳細設計', file: 'docs/詳細設計.md', start: 4, end: 4, phrase: '電話' },
    { id: 'e1/基本設計に無い仕様', owner: 'e1', kind: '基本設計に無い仕様', file: 'docs/詳細設計.md', start: 3, end: 3, phrase: '確認の画面' }
  ]);
  const rendered = node([render, '--dir', dir, '--feature', '会員登録', '--request', '会員登録の基本設計と詳細設計を突き合わせて', '--repo', repo, '--started', '2026-01-02-0304', '--out', html]);
  check(rendered.status === 0, 'テストの HTML を書けない(' + rendered.stderr + ')');
  const ok = runCheck();
  check(ok.status === 0 && ok.stdout.includes('差分 3 件') && ok.stdout.includes('原文の欄 6 個'), '一致する HTML の終了コードが 0 でないか、差分 3 件と原文の欄 6 個を比べていない(' + ok.stdout + ok.stderr + ')');
  const original = rendered.status === 0 ? fs.readFileSync(html, 'utf8') : '';
  const variant = (changed) => {
    check(changed !== original, '変えたはずの HTML が元の HTML と同じ');
    fs.writeFileSync(html, changed);
    const result = runCheck();
    fs.writeFileSync(html, original);
    return result;
  };
  const renamed = variant(original.replace('<h2>差分の一覧</h2>', '<h2>差分</h2>'));
  check(renamed.status === 1 && renamed.stdout.includes('章の見出し'), '章の見出しを変えた HTML で終了コード 1 と章の指摘にならない');
  const column = variant(original.replace('<th>不一致</th>', '<th>差分</th>'));
  check(column.status === 1 && column.stdout.includes('の列が'), '件数の表の列の名前を変えた HTML で列の指摘にならない');
  const total = variant(original.replace(/<tr class="total" data-values="(\d+),/, (found, value) => '<tr class="total" data-values="' + (Number(value) + 1) + ','));
  check(total.status === 1 && total.stdout.includes('合計の行'), '合計の行の件数を変えた HTML で件数の指摘にならない');
  const card = variant(original.replace(/data-kind="不一致" data-value="(\d+)"/, (found, value) => 'data-kind="不一致" data-value="' + (Number(value) + 1) + '"'));
  check(card.status === 1 && card.stdout.includes('不一致の枠'), '不一致の枠の件数を変えた HTML で件数の指摘にならない');
  const result = variant(original.replace(/(data-kind="結果" data-value="\d+">)[^<]*/, '$1完全一致'));
  check(result.status === 1 && result.stdout.includes('結果の枠'), '結果の枠を変えた HTML で指摘にならない');
  const dropped = variant(original.replace(/<article class="diff"[\s\S]*?<\/article>/, ''));
  check(dropped.status === 1 && dropped.stdout.includes('差分の一覧は'), '差分を消した HTML で差分の件数の指摘にならない');
  const extra = variant(original.replace(/<article class="diff" data-id="e1"[\s\S]*?<\/article>/, ''));
  check(extra.status === 1 && extra.stdout.includes('基本設計に無い差分'), '基本設計に無い差分を消した HTML で指摘にならない');
  const groups = original.match(/<details class="group" data-group="(重大|中)"[\s\S]*?<\/details>/g) || [];
  const swapped = groups.length === 2 ? variant(original.replace(groups[0], '@@').replace(groups[1], groups[0]).replace('@@', groups[1])) : { status: -1, stdout: '' };
  check(swapped.status === 1 && swapped.stdout.includes('の順でない'), '差分のまとまりの並びを入れ替えた HTML で並びの指摘にならない');
  const material = variant(original.replace(/\n- 番号: 1\n/, '\n'));
  check(material.status === 1 && material.stdout.includes('AI に渡す材料'), 'AI に渡す材料の差分を消した HTML で指摘にならない');
  const textChanged = variant(original.replace('&amp; &quot;名&quot;', '&amp; 名'));
  check(textChanged.status === 1 && textChanged.stdout.includes('docs/基本設計.md の 2〜2 行目の原文の欄が、元のファイルの行と違う'), '基本設計の原文を変えた HTML で終了コード 1 と原文の指摘にならない');
  const decisionChanged = variant(original.replace('住所の扱いは暫定とし', '住所の扱いは決着とし'));
  check(decisionChanged.status === 1 && decisionChanged.stdout.includes('docs/議事録.md の 2〜2 行目'), '決定の記録の原文を変えた HTML で指摘にならない');
  const filled = variant(original.replace('<pre class="source" data-kind="詳細設計"></pre>', '<pre class="source" data-kind="詳細設計">要約した文</pre>'));
  check(filled.status === 1 && filled.stdout.includes('場所を持たない原文の欄に文がある'), '場所を持たない原文の欄に文を入れた HTML で指摘にならない');
  fs.writeFileSync(path.join(repo, 'docs', '詳細設計.md'), '# 入力チェック\n| 氏名 | 任意 | 30 桁まで |\n| 確認の画面へ進む |\n| 電話 | 任意 |\n');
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
