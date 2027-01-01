#!/usr/bin/env node
// 目的: 決まり/まとめ.sql/check-html.sql が、架空の資料から決めた出力と終了コードを出し、合わない入力を見つけるかを確かめる。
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
const renderScript = path.join(__dirname, '..', '../../共通/scripts/shared', 'HTMLを作る.mjs');
// 一時フォルダと --名前 値 の並びを、HTMLを作る.mjs の引数(定義、記載の一覧、出力、ほかの 4 つの JSON、名前:=値)にする
const renderArgs = (list) => {
  const a = {};
  for (let i = 0; i < list.length; i += 2) a[list[i].slice(2)] = list[i + 1];
  const names = { repo: 'repo', feature: 'feature', request: 'request', started: 'started', 'specified-basic': '指定基本', 'specified-detailed': '指定詳細', 'specified-decision': '指定決定' };
  return [renderScript, path.join(__dirname, '..', '..', 'assets', '突き合わせの結果.json'), path.join(a.dir, '記載の一覧.json'), a.out, '--yes',
    ...[['観点', '観点と資料の場所'], ['判定', '判定の結果'], ['余分', '基本設計に無い仕様'], ['引用', '引用の場所']].map(([k, f]) => k + '=' + path.join(a.dir, f + '.json')),
    ...Object.entries(names).filter(([k]) => a[k] !== undefined).map(([k, n]) => n + ':=' + a[k])];
};
const cutter = path.join(__dirname, '..', '../../共通/scripts/shared', '書き出す.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'check-html-test-'));
const repo = path.join(tmp, 'repo');
const dir = path.join(tmp, 'work');
const failures = [];
const check = (ok, message) => { if (!ok) failures.push('失敗: ' + message); };
const write = (name, value) => fs.writeFileSync(path.join(dir, name), JSON.stringify(value));
const node = (args) => spawnSync(process.execPath, args, { encoding: 'utf8' });
const html = path.join(dir, '結果.html');
const runCheck = () => node([script, '決まり/まとめ.sql/check-html.sql', 'dir:=' + dir, 'repo:=' + repo, 'html:=' + html, 'feature:=会員登録']);

try {
  fs.mkdirSync(path.join(repo, 'docs'), { recursive: true });
  fs.mkdirSync(dir);
  fs.writeFileSync(path.join(repo, 'docs', '基本設計.md'), '# 入力項目\n| 氏名 <姓> & "名" | 必須 | 20 桁まで |\n| メール | 必須 |\n| 住所 | 任意 |\n| 電話 | 任意 |\n');
  fs.writeFileSync(path.join(repo, 'docs', '詳細設計.md'), '# 入力チェック\n| 氏名 | 必須 | 30 桁まで |\n| 確認の画面へ進む |\n| 電話 | 任意 |\n');
  fs.writeFileSync(path.join(repo, 'docs', '議事録.md'), '# 決定\n- 住所の扱いは暫定とし、決まり次第反映する\n- メールの必須は外すと決めた\n');
  write('観点と資料の場所.json', [
    { id: 'v1', area: '画面', deliverable: '画面入出力項目一覧', element: '必須: 入力が必須かどうか', target: '入力チェックの処理', scope: '対象', scopeReason: '', basic: [{ file: 'docs/基本設計.md', heading: '入力項目', readable: true }], detailed: [{ file: 'docs/詳細設計.md', heading: '入力チェック', readable: true }, { file: 'docs/画面.xlsx', heading: '', readable: false }] },
    { id: 'v2', area: '画面', deliverable: '画面入出力項目一覧', element: '入力桁数: 入力できる文字の数', target: '入力チェックの処理', scope: '対象', scopeReason: '', basic: [{ file: 'docs/基本設計.md', heading: '入力項目', readable: true }], detailed: [{ file: 'docs/詳細設計.md', heading: '入力チェック', readable: true }] },
    { id: 'v3', area: '帳票', deliverable: '帳票一覧', element: '帳票名: 帳票の名前', target: '帳票の出力の処理', scope: '対象外', scopeReason: '基本設計の資料に帳票がない', basic: [], detailed: [] }
  ]);
  write('記載の場所.json', [
    { id: 'i1', viewpoint: 'v1', viewpoints: ['v1', 'v2'], file: 'docs/基本設計.md', start: 2, end: 2, phrase: '氏名' },
    { id: 'i3', viewpoint: 'v1', viewpoints: ['v1'], file: 'docs/基本設計.md', start: 3, end: 3, phrase: 'メール' },
    { id: 'i4', viewpoint: 'v1', viewpoints: ['v1'], file: 'docs/基本設計.md', start: 4, end: 4, phrase: '住所' },
    { id: 'i5', viewpoint: 'v1', viewpoints: ['v1'], file: 'docs/基本設計.md', start: 9, end: 9, phrase: '年齢' },
    { id: 'i6', viewpoint: 'v1', viewpoints: ['v1'], file: 'docs/基本設計.md', start: 5, end: 5, phrase: '電話' }
  ]);
  const cutItems = node([cutter, '決まり/まとめ.sql/cut-source.sql', '場所=' + path.join(dir, '記載の場所.json'), 'フォルダ:=' + repo, '先:=' + path.join(dir, '記載の一覧.json')]);
  check(cutItems.status === 0, '記載の原文を切り出せない(' + cutItems.stderr + ')');
  write('判定の結果.json', [
    { id: 'i1', verdict: '不一致', severity: '中', reason: '詳細設計では氏名の桁数の決まりが違う' },
    { id: 'i3', verdict: '不一致', severity: '重大', reason: '詳細設計にメールの必須の決まりがない' },
    { id: 'i4', verdict: '不一致', severity: '軽', reason: '詳細設計に住所の任意の決まりがない' },
    { id: 'i5', verdict: '判定できない', severity: 'なし', reason: '突き合わせる語句「年齢」が 9〜9 行目にない' },
    { id: 'i6', verdict: '一致', severity: 'なし', reason: '詳細設計に電話を任意とする決まりがある' }
  ]);
  write('基本設計に無い仕様.json', [{ id: 'e1', viewpoint: 'v1', searched: '基本設計の入力項目の見出しを探し、なかった。' }]);
  write('引用の場所.json', [
    { id: 'i1/詳細設計/1', owner: 'i1', kind: '詳細設計', file: 'docs/詳細設計.md', start: 2, end: 2, phrase: '30 桁' },
    { id: 'i3/決定の記録/1', owner: 'i3', kind: '決定の記録', file: 'docs/議事録.md', start: 3, end: 3, phrase: 'メールの必須' },
    { id: 'i4/決定の記録/1', owner: 'i4', kind: '決定の記録', file: 'docs/議事録.md', start: 2, end: 2, phrase: '暫定' },
    { id: 'i6/詳細設計/1', owner: 'i6', kind: '詳細設計', file: 'docs/詳細設計.md', start: 4, end: 4, phrase: '電話' },
    { id: 'e1/基本設計に無い仕様/1', owner: 'e1', kind: '基本設計に無い仕様', file: 'docs/詳細設計.md', start: 3, end: 3, phrase: '確認の画面' },
    { id: 'docs/会員登録レイアウト.pptx' + '/読めない資料', owner: 'docs/会員登録レイアウト.pptx', kind: '読めない資料', file: 'docs/会員登録レイアウト.pptx', side: '詳細設計' }
  ]);
  const rendered = node(renderArgs(['--dir', dir, '--feature', '会員登録', '--request', '会員登録の基本設計と詳細設計を突き合わせて', '--repo', repo, '--started', '2026-01-02-0304', '--out', html]));
  check(rendered.status === 0, 'テストの HTML を書けない(' + rendered.stderr + ')');
  const original = rendered.status === 0 ? fs.readFileSync(html, 'utf8') : '';
  check(original.includes('<article class="diff" data-id="i1" data-items="i1" data-kind="内容が違う" data-severity="中">'), 'テストの HTML で、2 つの観点を持つ記載が 1 件の差分になっていない');
  check(original.includes('<tr class="total" data-values="5,1,4,1">'), 'テストの HTML の合計の行が、基本設計の仕様 5、一致 1、不一致 4、確かめられない 1 でない');
  const ok = runCheck();
  check(ok.status === 0 && ok.stdout.includes('記載 5 件') && ok.stdout.includes('差分 4 件') && ok.stdout.includes('原文の欄 7 個'), '一致する HTML の終了コードが 0 でないか、記載 6 件、差分 4 件と原文の欄 7 個を比べていない(' + ok.stdout + ok.stderr + ')');
  const variant = (changed) => {
    check(changed !== original, '変えたはずの HTML が元の HTML と同じ');
    fs.writeFileSync(html, changed);
    const result = runCheck();
    fs.writeFileSync(html, original);
    return result;
  };
  const expect = (changed, text, message) => {
    const result = variant(changed);
    check(result.status === 1 && result.stdout.includes(text), message + '(終了コード ' + result.status + ': ' + result.stdout + result.stderr + ')');
  };
  expect(original.replace('<h2>差分の一覧</h2>', '<h2>差分</h2>'), '章の見出し', '章の見出しを変えた HTML で章の指摘にならない');
  expect(original.replace('<h2>確かめられなかった仕様</h2>', '<h2>人の決定で違っている仕様</h2><h2>確かめられなかった仕様</h2>'), '章の見出し', '旧の章を追加した HTML で章の指摘にならない');
  expect(original.replace('<th>不一致</th>', '<th>差分</th>'), 'の列が', '件数の表の列の名前を変えた HTML で列の指摘にならない');
  expect(original.replace('<th>基本設計の仕様</th>', '<th>基本設計の仕様</th><th>詳細設計の仕様</th>'), 'の列が', '旧の列を追加した HTML で列の指摘にならない');
  expect(original.replace(/<tr class="total" data-values="(\d+),/, (found, value) => '<tr class="total" data-values="' + (Number(value) + 1) + ','), '合計の行', '合計の行の件数を変えた HTML で合計の指摘にならない');
  expect(original.replace(/data-values="5,1,4,1"/g, 'data-values="4,1,4,1"'), '記載の一覧.json の記載の数 5 と違う', '基本設計の仕様の合計を記載の数と違えた HTML で件数の指摘にならない');
  expect(original.replace(/data-values="5,1,4,1"/g, 'data-values="6,1,4,1"'), '和と違う', '基本設計の仕様の合計を一致、不一致、確かめられないの和と違えた HTML で和の指摘にならない');
  expect(original.replace(/data-kind="一致" data-value="(\d+)"/, (found, value) => 'data-kind="一致" data-value="' + (Number(value) + 1) + '"'), '一致の枠', '一致の枠の件数を変えた HTML で指摘にならない');
  expect(original.replace(/data-kind="不一致" data-value="(\d+)"/, (found, value) => 'data-kind="不一致" data-value="' + (Number(value) + 1) + '"'), '不一致の枠', '不一致の枠の件数を変えた HTML で指摘にならない');
  expect(original.replace(/(data-kind="結果" data-value="\d+">)[^<]*/, '$1完全一致'), '結果の枠', '結果の枠を変えた HTML で指摘にならない');
  expect(original.replace(/<article class="diff"[\s\S]*?<\/article>/, ''), '差分の一覧は', '差分を消した HTML で差分の件数の指摘にならない');
  expect(original.replace(/<article class="diff" data-id="e1"[\s\S]*?<\/article>/, ''), '基本設計に無い差分', '基本設計に無い差分を消した HTML で指摘にならない');
  expect(original.replace(/<article class="unknown"[\s\S]*?<\/article>/, ''), '確かめられないの合計', '確かめられなかった仕様を消した HTML で指摘にならない');
  const groups = original.match(/<details class="group" data-group="(重大|中)"[\s\S]*?<\/details>/g) || [];
  check(groups.length === 2, 'テストの HTML に重大と中のまとまりがない');
  if (groups.length === 2) expect(original.replace(groups[0], '@@').replace(groups[1], groups[0]).replace('@@', groups[1]), 'の順でない', '差分のまとまりの並びを入れ替えた HTML で並びの指摘にならない');
  expect(original.replace('<li>docs/会員登録レイアウト.pptx</li>', ''),'インプットの資料の一覧「読めない」', '読めなかった資料の一覧の行を消した HTML で資料の一覧の指摘にならない');
  expect(original.replace(/\n- 番号: 1\n/, '\n'), 'AI に渡す材料', 'AI に渡す材料の差分を消した HTML で指摘にならない');
  expect(original.replace('&amp; &quot;名&quot;', '&amp; 名'), 'docs/基本設計.md の 2〜2 行目の原文の欄が、元のファイルの行と違う', '基本設計の原文を変えた HTML で原文の指摘にならない');
  expect(original.replace('メールの必須は外すと決めた', 'メールの必須は残すと決めた'), 'docs/議事録.md の 3〜3 行目の原文の欄が、元のファイルの行と違う', '不一致の決定の記録の原文を変えた HTML で指摘にならない');
  expect(original.replace('<pre class="source" data-kind="詳細設計"></pre>', '<pre class="source" data-kind="詳細設計">要約した文</pre>'), '場所を持たない原文の欄に文がある', '場所を持たない原文の欄に文を入れた HTML で指摘にならない');
  expect(original.replace(/<ul class="files" data-kind="読めない" data-count="(\d+)">/, (found, value) => '<ul class="files" data-kind="読めない" data-count="' + (Number(value) + 1) + '"><li>docs/関係ない.png</li>'), '読めなかった資料 docs/関係ない.png が、観点に振り分けた資料でも', '観点に振り分けず、名前に機能の名前を持たず、指定もしていない読めない資料を並べた HTML で指摘にならない');

  const quotesBase = JSON.parse(fs.readFileSync(path.join(dir, '引用の場所.json'), 'utf8'));
  const viewpointsBase = JSON.parse(fs.readFileSync(path.join(dir, '観点と資料の場所.json'), 'utf8'));
  const withBasic = (extra) => viewpointsBase.map((viewpoint) => viewpoint.id === 'v1' ? Object.assign({}, viewpoint, { basic: viewpoint.basic.concat(extra) }) : viewpoint);
  const fixture = (name, viewpointsValue, quotesValue, extraArgs) => {
    const work = path.join(tmp, name);
    fs.mkdirSync(work);
    for (const file of ['記載の一覧.json', '判定の結果.json', '基本設計に無い仕様.json']) fs.copyFileSync(path.join(dir, file), path.join(work, file));
    fs.writeFileSync(path.join(work, '観点と資料の場所.json'), JSON.stringify(viewpointsValue));
    fs.writeFileSync(path.join(work, '引用の場所.json'), JSON.stringify(quotesValue));
    const page = path.join(work, '結果.html');
    const made = node(renderArgs(['--dir', work, '--feature', '会員登録', '--request', '会員登録の基本設計と詳細設計を突き合わせて', '--repo', repo, '--started', '2026-01-02-0304', '--out', page].concat(extraArgs || [])));
    const run = () => node([script, '決まり/まとめ.sql/check-html.sql', 'dir:=' + work, 'repo:=' + repo, 'html:=' + page, 'feature:=会員登録']);
    return { work: work, page: page, made: made, text: made.status === 0 ? fs.readFileSync(page, 'utf8') : '', run: run };
  };

  const blocked = fixture('blocked', withBasic([{ file: 'docs/画面.png', heading: '', readable: false }]), quotesBase.concat([{ id: 'docs/画面.png' + '/読めない資料', owner: 'docs/画面.png', kind: '読めない資料', file: 'docs/画面.png', side: '基本設計' }]));
  check(blocked.made.status === 0, '読めない基本設計の資料がある観点のテストの HTML を書けない(' + blocked.made.stderr + ')');
  check(blocked.text.includes('<article class="unknown" data-id="e1" data-items="e1" data-kind="詳細設計にだけある仕様">') && blocked.text.includes('<tr class="total" data-values="5,1,3,2">'), 'テストの HTML で、読めない基本設計の資料がある観点の詳細設計にだけある仕様が確かめられないに数えられていない');
  const blockedOk = blocked.run();
  check(blockedOk.status === 0 && blockedOk.stdout.includes('確かめられなかった仕様 2 件') && blockedOk.stdout.includes('読めなかった資料 3 件'), '詳細設計にだけある仕様が確かめられないに入った HTML の終了コードが 0 でないか、件数の式が合わない(' + blockedOk.stdout + blockedOk.stderr + ')');
  const blockedVariant = (changed, text, message) => {
    fs.writeFileSync(blocked.page, changed);
    const result = blocked.run();
    fs.writeFileSync(blocked.page, blocked.text);
    check(result.status === 1 && result.stdout.includes(text), message + '(終了コード ' + result.status + ': ' + result.stdout + result.stderr + ')');
  };
  blockedVariant(blocked.text.replace('理由: 基本設計の資料 docs/画面.png を読めないので、', '理由: 基本設計の資料を読めないので、'), '確かめられなかった仕様 e1 の理由に、読めなかった資料 docs/画面.png の名前がない', '確かめられない理由から読めなかった資料の名前を消した HTML で指摘にならない');
  blockedVariant(blocked.text.replace(/data-values="5,1,3,2"/g, 'data-values="6,1,3,2"'), '和と違う', '基本設計の仕様の合計を、基本設計の側の確かめられないを含めた和と違えた HTML で和の指摘にならない');
  fs.writeFileSync(path.join(blocked.work, '観点と資料の場所.json'), JSON.stringify(viewpointsBase));
  fs.writeFileSync(path.join(blocked.work, '引用の場所.json'), JSON.stringify(quotesBase.concat([{ id: 'docs/画面.png' + '/読めない資料', owner: 'docs/画面.png', kind: '読めない資料', file: 'docs/画面.png', side: '詳細設計', specified: true }])));
  const unblocked = blocked.run();
  check(unblocked.status === 1 && unblocked.stdout.includes('詳細設計にだけある仕様 e1 は、すべての観点には読めない基本設計の資料が当たらないので基本設計に無い差分に入るはずなのに、ない'), '読めない基本設計の資料がないのに確かめられないに入れた HTML で指摘にならない(' + unblocked.stdout + unblocked.stderr + ')');
  fs.writeFileSync(path.join(blocked.work, '引用の場所.json'), JSON.stringify(quotesBase.concat([{ id: 'docs/画面.png' + '/読めない資料', owner: 'docs/画面.png', kind: '読めない資料', file: 'docs/画面.png' }])));
  const noSide = blocked.run();
  check(noSide.status === 1 && noSide.stdout.includes('の side が「undefined」で、基本設計、詳細設計、共通のどれでもない'), '読めない資料の行が side を持たないときに指摘にならない(' + noSide.stdout + noSide.stderr + ')');

  const nfdSheet = 'docs/会員登録_基本設計.xlsx'.normalize('NFD');
  const byName = fixture('blocked-name', viewpointsBase, quotesBase.concat([{ id: nfdSheet + '/読めない資料', owner: nfdSheet, kind: '読めない資料', file: nfdSheet, side: '共通' }]));
  check(byName.made.status === 0 && byName.text.includes('<tr class="total" data-values="5,1,3,2">'), 'NFD の名前で機能の名前を持つ共通の読めない資料があるテストの HTML の合計の行が、確かめられないを 2 件持たない(' + byName.made.stderr + ')');
  const byNameOk = byName.run();
  check(byNameOk.status === 0, 'NFD の名前で機能の名前を持つ読めない資料を並べ、詳細設計にだけある仕様を確かめられないにした HTML で指摘が出る(' + byNameOk.stdout + byNameOk.stderr + ')');
  fs.writeFileSync(byName.page, byName.text.replace(/<article class="unknown" data-id="e1"[\s\S]*?<\/article>/, ''));
  const byNameMissing = byName.run();
  check(byNameMissing.status === 1 && byNameMissing.stdout.includes('詳細設計にだけある仕様 e1 は、すべての観点に読めない基本設計の資料 ' + nfdSheet + ' が当たるので確かめられなかった仕様に入るはずなのに、ない'), '確かめられないはずの詳細設計にだけある仕様を消した HTML で指摘にならない(' + byNameMissing.stdout + ')');

  const bySpecified = fixture('specified', viewpointsBase, quotesBase.concat([{ id: 'docs/指定/図.png' + '/読めない資料', owner: 'docs/指定/図.png', kind: '読めない資料', file: 'docs/指定/図.png', side: '詳細設計', specified: true }]), ['--specified-detailed', 'docs/指定']);
  const bySpecifiedOk = bySpecified.run();
  check(bySpecified.made.status === 0 && bySpecifiedOk.status === 0 && bySpecifiedOk.stdout.includes('読めなかった資料 3 件') && bySpecified.text.includes('<article class="diff" data-id="e1"'), '依頼で指定した詳細設計の読めない資料を並べた HTML で指摘が出るか、詳細設計にだけある仕様が基本設計に無い差分にならない(' + bySpecifiedOk.stdout + bySpecifiedOk.stderr + bySpecified.made.stderr + ')');
  fs.writeFileSync(path.join(bySpecified.work, '引用の場所.json'), JSON.stringify(quotesBase.concat([{ id: 'docs/指定/図.png' + '/読めない資料', owner: 'docs/指定/図.png', kind: '読めない資料', file: 'docs/指定/図.png', side: '詳細設計' }])));
  const notSpecified = bySpecified.run();
  check(notSpecified.status === 1 && notSpecified.stdout.includes('読めなかった資料 docs/指定/図.png が、観点に振り分けた資料でも'), '指定していない読めない資料を並べた HTML で指摘にならない(' + notSpecified.stdout + ')');
  check(node([script, '決まり/まとめ.sql/check-html.sql', 'dir:=' + dir, 'repo:=' + repo, 'html:=' + html]).status === 2, '--feature がないときの終了コードが 2 でない');

  const mergedQuotes = quotesBase.filter((entry) => entry.kind !== '決定の記録').concat([{ id: 'i1/詳細設計/2', owner: 'i1', kind: '詳細設計', file: 'docs/詳細設計.md', start: 3, end: 3, phrase: '確認の画面' }, { id: 'i1/詳細設計/3', owner: 'i1', kind: '詳細設計', file: 'docs/詳細設計.md', start: 2, end: 2, phrase: '氏名' }]);
  const merged = fixture('merged', viewpointsBase, mergedQuotes, ['--specified-basic', 'docs/基本設計.md', '--specified-detailed', 'docs/詳細設計.md']);
  const mergedOk = merged.run();
  check(merged.made.status === 0 && merged.text.includes('<ul class="files" data-kind="決定の記録" data-count="0"><li>依頼で指定していないので、読んでいない</li></ul>') && /data-id="i1" data-items="i1"[\s\S]*?data-start="2"[\s\S]*?data-start="3"/.test(merged.text) && mergedOk.status === 0, '記載が 2 つの詳細設計の場所を持たないか、決定の記録を指定しない一覧で指摘が出る(' + merged.made.stderr + mergedOk.stdout + ')');
  check(((merged.text.match(/<article class="diff" data-id="i1"[\s\S]*?<\/article>/) || [''])[0].match(/data-start="2" data-end="2">/g) || []).length === 2, '同じ詳細設計の行を 2 組持つ記載の詳細設計の原文の枠が 1 つにならない(基本設計と詳細設計の 2 行目の枠の 2 つでない)');
  fs.writeFileSync(merged.page, merged.text.replace(/(<div class="side"><span class="where">詳細設計 詳細設計\.md の 3〜3 行目<\/span><pre[^>]*>[^<]*<\/pre><\/div>)/, '$1$1'));
  const twiceShown = merged.run();
  check(twiceShown.status === 1 && twiceShown.stdout.includes('差分 i1 が、同じ場所の原文の枠を 2 つ以上持つ(詳細設計 docs/詳細設計.md 3 3)'), '同じ場所の原文の枠を 2 つ持つ HTML で指摘にならない(' + twiceShown.stdout + ')');
  fs.writeFileSync(merged.page, merged.text.replace(/<div class="side"><span class="where">詳細設計 詳細設計\.md の 3〜3 行目<\/span><pre[^>]*>[^<]*<\/pre><\/div>/, ''));
  const droppedPlace = merged.run();
  check(droppedPlace.status === 1 && droppedPlace.stdout.includes('差分 i1 が、記載 i1 の詳細設計の場所 docs/詳細設計.md の 3〜3 行目 を持たない'), '記載の 2 つ目の詳細設計の場所を落とした HTML で指摘にならない(' + droppedPlace.stdout + ')');

  const specifiedRow ={ id: 'docs/基本設計/入力項目定義.xlsx/読めない資料', owner: 'docs/基本設計/入力項目定義.xlsx', kind: '読めない資料', file: 'docs/基本設計/入力項目定義.xlsx', side: '基本設計', specified: true };
  const v2Specified = viewpointsBase.map((viewpoint) => viewpoint.id === 'v2' ? Object.assign({}, viewpoint, { basic: viewpoint.basic.concat([{ file: specifiedRow.file, heading: '', readable: false }]) }) : viewpoint);
  const assignedSpecified = fixture('assigned-specified', v2Specified, quotesBase.concat([specifiedRow]), ['--specified-basic', 'docs/基本設計']);
  const assignedOk = assignedSpecified.run();
  check(assignedSpecified.made.status === 0 && assignedSpecified.text.includes('<article class="diff" data-id="e1"') && assignedOk.status === 0, '別の観点に振り分けた指定の読めない資料があるとき、詳細設計にだけある仕様が基本設計に無い差分にならないか、指摘が出る(' + assignedSpecified.made.stderr + assignedOk.stdout + ')');
  fs.writeFileSync(path.join(assignedSpecified.work, '観点と資料の場所.json'), JSON.stringify(viewpointsBase));
  const unassigned = assignedSpecified.run();
  check(unassigned.status === 1 && unassigned.stdout.includes('詳細設計にだけある仕様 e1 は、すべての観点に読めない基本設計の資料 docs/基本設計/入力項目定義.xlsx が当たるので確かめられなかった仕様に入るはずなのに、ない'), 'どの観点にも振り分けなかった指定の読めない資料があるのに、基本設計に無い差分に入れた HTML で指摘にならない(' + unassigned.stdout + ')');

  const sheetRow ={ id: 'docs/画面.png/読めない資料', owner: 'docs/画面.png', kind: '読めない資料', file: 'docs/画面.png', side: '基本設計' };
  const v2Blocked = viewpointsBase.map((viewpoint) => viewpoint.id === 'v2' ? Object.assign({}, viewpoint, { basic: viewpoint.basic.concat([{ file: 'docs/画面.png', heading: '', readable: false }]) }) : viewpoint);
  const multi = fixture('viewpoints', v2Blocked, quotesBase.concat([sheetRow]));
  const extrasPath = path.join(multi.work, '基本設計に無い仕様.json');
  fs.writeFileSync(extrasPath, JSON.stringify([{ id: 'e1', viewpoint: 'v1', viewpoints: ['v1', 'v2'], searched: '基本設計の入力項目の見出しを探し、なかった。' }]));
  const remade = node(renderArgs(['--dir', multi.work, '--feature', '会員登録', '--request', '会員登録の基本設計と詳細設計を突き合わせて', '--repo', repo, '--started', '2026-01-02-0304', '--out', multi.page]));
  const multiText = remade.status === 0 ? fs.readFileSync(multi.page, 'utf8') : '';
  const multiOk = multi.run();
  const partialNote = '(観点 画面 / 画面入出力項目一覧 / 入力桁数 の基本設計の資料 docs/画面.png を読めないので、その観点では基本設計に元の記載があるかを確かめられない)';
  check(remade.status === 0 && multiText.includes('<article class="diff" data-id="e1" data-items="e1" data-kind="基本設計に無い"') && multiText.includes(partialNote) && multiOk.status === 0, '一部の観点だけが読めない基本設計の資料を持つ詳細設計にだけある仕様が、添え書きを持つ基本設計に無い差分にならないか、指摘が出る(' + remade.stderr + multiOk.stdout + multiOk.stderr + ')');
  fs.writeFileSync(multi.page, multiText.replace(partialNote, ''));
  const noNote = multi.run();
  fs.writeFileSync(multi.page, multiText);
  check(noNote.status === 1 && noNote.stdout.includes('基本設計に無い差分 e1 の理由に、観点 画面 / 画面入出力項目一覧 / 入力桁数 の読めなかった資料の添え書きがない'), '一部の観点の読めない資料の添え書きを消した HTML で指摘にならない(' + noNote.stdout + ')');
  fs.writeFileSync(extrasPath, JSON.stringify([{ id: 'e1', viewpoint: 'v2', viewpoints: ['v2'], searched: '基本設計の入力項目の見出しを探し、なかった。' }]));
  const allBlocked = multi.run();
  check(allBlocked.status === 1 && allBlocked.stdout.includes('詳細設計にだけある仕様 e1 は、すべての観点に読めない基本設計の資料 docs/画面.png が当たるので確かめられなかった仕様に入るはずなのに、ない'), 'すべての観点に読めない資料が当たる JSON で、基本設計に無い差分に入れた HTML が指摘にならない(' + allBlocked.stdout + ')');
  fs.writeFileSync(path.join(multi.work, '引用の場所.json'), JSON.stringify(quotesBase.concat([sheetRow, sheetRow])));
  const repeatedId = multi.run();
  check(repeatedId.status === 1 && repeatedId.stdout.includes('引用の場所.json の id docs/画面.png/読めない資料 が 2 つ以上の行で重なる'), '引用の場所.json の id が重なるときに指摘にならない(' + repeatedId.stdout + ')');
  fs.writeFileSync(path.join(multi.work, '引用の場所.json'), JSON.stringify(quotesBase.concat([Object.assign({}, sheetRow, { id: '/読めない資料', owner: '' })])));
  const emptyOwner = multi.run();
  check(emptyOwner.status === 1 && emptyOwner.stdout.includes('docs/画面.png の owner か id が'), '読めない資料の行の owner が空の文字列のときに指摘にならない(' + emptyOwner.stdout + ')');

  fs.writeFileSync(path.join(repo, 'docs', '詳細設計.md'), '# 入力チェック\n| 氏名 | 任意 | 30 桁まで |\n| 確認の画面へ進む |\n| 電話 | 任意 |\n');
  const sourceChanged = runCheck();
  check(sourceChanged.status === 1 && sourceChanged.stdout.includes('docs/詳細設計.md の 2〜2 行目'), '元のファイルが変わったときに詳細設計の原文の指摘にならない');
  check(node([script, '決まり/まとめ.sql/check-html.sql']).status === 2, '引数がないときの終了コードが 2 でない');
  check(node([script, '決まり/まとめ.sql/check-html.sql', 'dir:=' + dir, 'repo:=' + repo]).status === 2, '--html がないときの終了コードが 2 でない');
  fs.writeFileSync(path.join(dir, '基本設計に無い仕様.json'), '{');
  check(runCheck().status === 2, 'JSON として読めないときの終了コードが 2 でない');
  fs.writeFileSync(path.join(dir, '基本設計に無い仕様.json'), '{}');
  check(runCheck().status === 2, 'JSON が配列でないときの終了コードが 2 でない');
  fs.rmSync(html);
  check(runCheck().status === 2, 'HTML がないときの終了コードが 2 でない');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}

if (failures.length) {
  process.stdout.write(failures.join('\n') + '\n');
  process.exit(1);
}
process.stdout.write('決まり/まとめ.sql/check-html.sql のテスト: すべて合格\n');
