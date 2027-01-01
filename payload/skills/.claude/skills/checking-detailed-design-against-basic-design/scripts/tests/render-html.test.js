#!/usr/bin/env node
// 目的: 結果の HTML の定義(assets/突き合わせの結果.json)が、架空の資料から決めた出力と終了コードを出し、合わない入力を見つけるかを確かめる。
// 引数: なし
// 読むもの: なし
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
'use strict';
require('../../../共通/scripts/tests/テストの準備.js');
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const script = path.join(__dirname, '..', '../../共通/scripts/shared', 'HTMLを作る.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'render-html-test-'));
const failures = [];
const check = (ok, message) => { if (!ok) failures.push('失敗: ' + message); };
const write = (name, value) => fs.writeFileSync(path.join(tmp, name), JSON.stringify(value));
const cut = (id, viewpoint, start, text) => { const list = Array.isArray(viewpoint) ? viewpoint : viewpoint ? [viewpoint] : []; return { id: id, viewpoint: list[0] || '', viewpoints: list, file: 'docs/基本設計.md', start: start, end: start, phrase: 'x', state: '切り出せた', reason: '', text: text }; };
const quote = (owner, kind, file, start, phrase, number) => ({ id: owner + '/' + kind + '/' + (number || 1), owner: owner, kind: kind, file: file, start: start, end: start, phrase: phrase });
const repo = path.join(tmp, 'repo');
const lines = (map) => Array.from({ length: 30 }, (_, i) => map[i + 1] || '行 ' + (i + 1)).join('\n') + '\n';
const out = path.join(tmp, '結果.html');
const request = '会員登録の基本設計と詳細設計を突き合わせて\n2 行目: 画面の資料も見て\n3 行目: 共通のルールも見て\n4 行目: <b>太字</b> & 記号';
const base = ['--dir', tmp, '--feature', '会員登録', '--repo', repo, '--started', '2026-01-02-0304', '--out', out];
// 一時フォルダと --名前 値 の並びを、HTMLを作る.mjs の引数(定義、記載の一覧、出力、ほかの 4 つの JSON、名前:=値)にする
const renderArgs = (list) => {
  const a = {};
  for (let i = 0; i < list.length; i += 2) a[list[i].slice(2)] = list[i + 1];
  const names = { repo: 'repo', feature: 'feature', request: 'request', started: 'started', 'specified-basic': '指定基本', 'specified-detailed': '指定詳細', 'specified-decision': '指定決定' };
  return [script, path.join(__dirname, '..', '..', 'assets', '突き合わせの結果.json'), path.join(a.dir, '記載の一覧.json'), a.out, '--yes',
    ...[['観点', '観点と資料の場所'], ['判定', '判定の結果'], ['余分', '基本設計に無い仕様'], ['引用', '引用の場所']].map(([k, f]) => k + '=' + path.join(a.dir, f + '.json')),
    ...Object.entries(names).filter(([k]) => a[k] !== undefined).map(([k, n]) => n + ':=' + a[k])];
};
const run = (extra) => spawnSync(process.execPath, renderArgs(base.concat(extra || ['--request', request])), { encoding: 'utf8' });
const ids = (html, name) => [...html.matchAll(new RegExp('<article class="' + name + '" data-id="([^"]*)"', 'g'))].map((found) => found[1]).join(',');
const mail = 'メール <必須> & "半角"\n\'重複不可\'';
const required = '画面 / 画面入出力項目一覧 / 必須';
const length = '画面 / 画面入出力項目一覧 / 入力桁数';

try {
  fs.mkdirSync(path.join(repo, 'docs'), { recursive: true });
  fs.writeFileSync(path.join(repo, 'docs', '詳細設計.md'), lines({ 10: '氏名 必須 20 桁', 12: 'メール 半角 100 桁まで', 14: '電話 必須', 20: '確認の画面へ進む' }));
  fs.writeFileSync(path.join(repo, 'docs', '議事録.md'), lines({ 3: '電話は必須にすると決めた', 5: '住所は暫定' }));
  write('観点と資料の場所.json', [
    { id: 'v1', area: '画面', deliverable: '画面入出力項目一覧', element: '必須: 入力が必須かどうか', target: '入力チェックの処理', scope: '対象', scopeReason: '', basic: [{ file: 'docs/基本設計.md', heading: '入力項目', readable: true }], detailed: [{ file: 'docs/詳細設計.md', heading: '入力チェック', readable: true }, { file: 'docs/画面.png', heading: '', readable: false }] },
    { id: 'v2', area: '画面', deliverable: '画面入出力項目一覧', element: '入力桁数: 入力できる文字の数', target: '入力チェックの処理', scope: '対象', scopeReason: '', basic: [{ file: 'docs/基本設計.md', heading: '入力項目', readable: true }], detailed: [{ file: 'docs/詳細設計.md', heading: '入力チェック', readable: true }] },
    { id: 'v3', area: '画面', deliverable: '画面遷移', element: '遷移: 画面の移り方', target: '画面の遷移の制御', scope: '対象', scopeReason: '', basic: [{ file: 'docs/基本設計.md', heading: '画面の流れ', readable: true }], detailed: [{ file: 'docs/詳細設計.md', heading: '遷移', readable: true }] },
    { id: 'v4', area: '帳票', deliverable: '帳票一覧', element: '帳票ID／名称: 帳票を見分ける名前', target: '帳票の出力の処理', scope: '対象外', scopeReason: '会員登録の基本設計の資料に帳票がない', basic: [], detailed: [] }
  ]);
  write('記載の一覧.json', [
    cut('i1', ['v1', 'v2'], 1, '氏名 必須 20 桁'),
    cut('i3', ['v1', 'v2'], 3, mail),
    cut('i6', 'v1', 4, '電話 任意'),
    cut('i7', 'v1', 5, '住所 必須'),
    cut('i8', 'v1', 6, '性別 任意'),
    { id: 'i9', viewpoint: 'v1', viewpoints: ['v1'], file: 'docs/基本設計.md', start: 9, end: 9, phrase: '年齢', state: '判定できない', reason: '突き合わせる語句「年齢」が 9〜9 行目にない', text: '' },
    cut('i10', 'v1', 10, '生年月日'),
    cut('i11', 'v1', 11, '職業'),
    cut('i12', 'v3', 12, '完了の画面へ進む')
  ]);
  write('判定の結果.json', [
    { id: 'i1', verdict: '一致', severity: 'なし', reason: '詳細設計に同じ必須の決まりがある' },
    { id: 'i3', verdict: '不一致', severity: '重大', reason: '詳細設計ではメールが 100 桁までで、氏名の行に必須の決まりがある' },
    { id: 'i6', verdict: '不一致', severity: '中', reason: '詳細設計では電話が必須' },
    { id: 'i7', verdict: '一致', severity: 'なし', reason: '詳細設計に同じ必須の決まりがある' },
    { id: 'i8', verdict: '不一致', severity: '軽', reason: '詳細設計に性別の項目がない' },
    { id: 'i11', verdict: '一致', severity: 'なし', reason: '詳細設計に職業の項目がある' },
    { id: 'i12', verdict: '不一致', severity: '軽', reason: '詳細設計に完了の画面への遷移がない' }
  ]);
  write('基本設計に無い仕様.json', [{ id: 'e1', viewpoint: 'v3', searched: '基本設計の画面の流れの見出しを探し、なかった。' }, { id: 'e2', viewpoint: 'v1', searched: '基本設計のメッセージの見出しを探し、なかった。' }]);
  write('引用の場所.json', [
    quote('i1', '詳細設計', 'docs/詳細設計.md', 10, '氏名 必須'),
    quote('i3', '詳細設計', 'docs/詳細設計.md', 12, '100 桁'),
    quote('i3', '詳細設計', 'docs/詳細設計.md', 10, '必須', 2),
    quote('i6', '詳細設計', 'docs/詳細設計.md', 14, '電話'),
    quote('i6', '決定の記録', 'docs/議事録.md', 3, '電話は必須'),
    quote('i7', '決定の記録', 'docs/議事録.md', 5, '住所は暫定'),
    quote('i8', '決定の記録', 'docs/議事録.md', 7, '保留'),
    quote('i11', '詳細設計', 'docs/詳細設計.md', 99, '職業'),
    quote('e1', '基本設計に無い仕様', 'docs/詳細設計.md', 20, '確認の画面へ進む'),
    quote('e2', '基本設計に無い仕様', 'docs/詳細設計.md', 10, 'メール'),
    { id: 'docs/画面.png' + '/読めない資料', owner: 'docs/画面.png', kind: '読めない資料', file: 'docs/画面.png', side: '詳細設計' },
    { id: 'docs/レイアウト.xlsx' + '/読めない資料', owner: 'docs/レイアウト.xlsx', kind: '読めない資料', file: 'docs/レイアウト.xlsx', side: '詳細設計' }
  ]);
  const ok = run();
  check(ok.status === 0, '正しい呼び出しの終了コードが 0 でない(' + ok.status + ' ' + ok.stderr + ')');
  const html = ok.status === 0 ? fs.readFileSync(out, 'utf8') : '';
  check(html.slice(0, html.indexOf('</head>')).includes("localStorage.getItem('so-theme')"), '明るい表示と暗い表示の切り替えの JS を <head> の中に持たない');
  const chapters = [...html.matchAll(/<h2>([^<]*)<\/h2>/g)].map((found) => found[1]);
  check(chapters.join('|') === '突き合わせの条件とインプット|ひと目で分かる結果|仕様の件数と差分の件数|差分の一覧|確かめられなかった仕様|AI に渡す材料', '6 つの章がこの順に並ばない(' + chapters.join('、') + ')');
  check(!/人の決定|先送り|引き継がれ|詳細設計の仕様|網羅|資料が見つからない観点/.test(html), '旧の区分か旧の章か旧の列の名前が残っている');
  const escapedRequest = '会員登録の基本設計と詳細設計を突き合わせて\n2 行目: 画面の資料も見て\n3 行目: 共通のルールも見て\n4 行目: &lt;b&gt;太字&lt;/b&gt; &amp; 記号';
  check(html.includes('<p class="request">' + escapedRequest + '</p>'), '依頼の文が 3 行で切る欄に、逃がした形で入っていない');
  check(html.includes('<details class="full"><summary>依頼の文の全文を見る</summary><pre tabindex="0" role="group" aria-label="依頼の文の全文">' + escapedRequest + '</pre></details>'), '依頼の文の全文を開いて見る欄がない');
  check(/\.request\{[^}]*-webkit-line-clamp:3/.test(html), '依頼の文を 3 行で切る見た目がない');
  check(html.includes('2026-01-02 03:04'), '突き合わせた日時が読める形でない');
  check(html.includes('<ul class="files" data-kind="基本設計" data-count="1"><li>docs/基本設計.md</li></ul>'), '基本設計としてインプットした資料の一覧が読める資料だけを持たない');
  check(html.includes('<ul class="files" data-kind="詳細設計" data-count="1"><li>docs/詳細設計.md</li></ul>'), '詳細設計としてインプットした資料の一覧が合わない');
  check(html.includes('<ul class="files" data-kind="決定の記録" data-count="1"><li>docs/議事録.md</li></ul>'), '決定の記録の一覧が合わない');
  check(html.includes('<ul class="files" data-kind="読めない" data-count="2"><li>docs/画面.png</li><li>docs/レイアウト.xlsx</li></ul>'), '読めなかった資料の一覧に、観点に振り分けた読めない資料と、引用の場所.json の読めない資料の行が出ない');
  check(html.includes('<div class="meta"><span>依頼で指定した資料</span><span>なし(リポジトリから資料を探した)</span></div>'), '資料を指定しないときの「依頼で指定した資料」が「なし(リポジトリから資料を探した)」にならない');
  check(html.includes('記載は、基本設計の資料の見出しと空行を除く行を、表は 1 行、箇条書きは 1 項目、文は 1 段落ごとに切り出したもので、1 件ずつ数える。'), '記載の切り出し方と 1 件ずつ数えることの文がない');

  check(html.includes('data-kind="結果" data-value="9">不一致 6 件<'), '結果の枠が「不一致 6 件」でないか、件数が不一致と確かめられないの和 9 でない');
  check(html.includes('基本設計の仕様 9 件: 一致 2 件、不一致 4 件、確かめられない 3 件。ほかに、詳細設計にだけある仕様 2 件: 基本設計に無い 2 件、確かめられない 0 件'), '結果の枠の添え書きの件数が、記載の件数でないか、詳細設計にだけある仕様の基本設計に無いと確かめられないに分かれない');
  check(html.includes('data-kind="一致" data-value="2">2 件<'), '一致の枠の件数が 2 件でない');
  check(html.includes('data-kind="不一致" data-value="6">6 件<') && html.includes('詳細設計に無い 2 件、内容が違う 2 件、基本設計に無い 2 件。決定の記録あり 1 件(種類を問わない)'), '不一致の枠の件数か、内訳か、決定の記録ありの件数が合わない');
  check(html.includes('<thead><tr><th>工程成果物</th><th>基本設計の仕様</th><th>一致</th><th>不一致</th><th>確かめられない</th></tr></thead>'), '件数の表の列が 5 つの列とその順でない');
  check(html.includes('<tr class="count" data-name="画面 / 画面入出力項目一覧" data-values="8,2,4,3">'), '画面入出力項目一覧の件数の行が合わない');
  check(html.includes('<tr class="count" data-name="画面 / 画面遷移" data-values="1,0,2,0">'), '画面遷移の件数の行が合わない');
  check(html.includes('<tr class="total" data-values="9,2,6,3"><td>合計</td><td>9</td><td>2</td><td>6</td><td>3</td></tr>'), '合計の行が合わない');
  check(!html.includes('帳票一覧'), '対象外の観点が件数の表に出ている');

  const groups = [...html.matchAll(/<details class="group" data-group="([^"]*)"( open)?>/g)].map((found) => found[1] + (found[2] ? '(開)' : ''));
  check(groups.join(',') === '重大(開),中,軽,基本設計に無い,確かめられない', '差分のまとまりが重さの順に並ばないか、重大だけが開いていない(' + groups.join(',') + ')');
  check(ids(html, 'diff') === 'i3,i6,i8,i12,e1,e2', '差分が重大、中、軽、基本設計に無いの順に並ばない(' + ids(html, 'diff') + ')');
  check(html.includes('<article class="diff" data-id="i3" data-items="i3" data-kind="内容が違う" data-severity="重大">'), '2 つの観点を持つ記載が 1 件の差分にならないか、重さか、詳細設計の原文がある種類「内容が違う」を持たない');
  check(html.includes('<span class="viewpoint">' + required + '、' + length + '</span>'), '2 つの観点を持つ記載の観点が「、」で並ばない');
  check(/data-id="i3"[\s\S]*?<p class="reason">理由: 詳細設計ではメールが 100 桁までで、氏名の行に必須の決まりがある<\/p>/.test(html), '記載の理由が、判定者の理由のとおりでない');
  check(/data-id="i3"[\s\S]*?data-kind="詳細設計" tabindex="0" role="group" aria-label="原文" data-file="docs\/詳細設計.md" data-start="12" data-end="12">メール 半角 100 桁まで<\/pre>[\s\S]*?data-kind="詳細設計" tabindex="0" role="group" aria-label="原文" data-file="docs\/詳細設計.md" data-start="10" data-end="10">氏名 必須 20 桁<\/pre>/.test(html), '2 つの詳細設計の場所を持つ記載が、場所ごとに原文の枠を持たない');
  check(html.includes('<article class="diff" data-id="i6" data-items="i6" data-kind="内容が違う" data-severity="中">'), '決定の記録がある不一致が、不一致の差分にならない');
  check(html.includes('<span class="tag sev">中</span><span class="tag kind">内容が違う</span><span class="tag note">決定の記録あり</span><span class="viewpoint">' + required + '</span>'), '決定の記録がある不一致に「決定の記録あり」の札が付かない');
  check(html.includes('<div class="side"><span class="where">決定の記録 議事録.md の 3〜3 行目</span><pre class="source" data-kind="決定の記録" tabindex="0" role="group" aria-label="原文" data-file="docs/議事録.md" data-start="3" data-end="3">電話は必須にすると決めた</pre></div></div><p class="reason">理由: 詳細設計では電話が必須</p>'), '決定の記録がある不一致に、決定の記録の場所と原文の枠が付かない');
  check((html.match(/決定の記録あり<\/span>/g) || []).length === 1, '「決定の記録あり」の札が、決定の記録がある不一致の 1 件のほかにも付いている');
  check(!html.includes('住所は暫定'), '判定が「一致」の記載の決定の記録が、レポートに出ている');
  check(html.includes('<article class="diff" data-id="i12" data-items="i12" data-kind="詳細設計に無い" data-severity="軽">'), '詳細設計の原文がない差分が「詳細設計に無い」と重さ「軽」を持たない');
  check(/data-id="i12"[\s\S]*?<span class="where">詳細設計 なし<\/span><pre class="source" data-kind="詳細設計"><\/pre>/.test(html), '詳細設計に無い差分の詳細設計の欄が「なし」と空の原文にならない');
  check(html.includes('<article class="diff" data-id="e1" data-items="e1" data-kind="基本設計に無い" data-severity="なし">'), '基本設計に無い仕様が差分にならない');
  check(html.includes('<pre class="source" data-kind="基本設計" tabindex="0" role="group" aria-label="原文" data-file="docs/基本設計.md" data-start="3" data-end="3">メール &lt;必須&gt; &amp; &quot;半角&quot;\n&#39;重複不可&#39;</pre>'), '基本設計の原文が逃がした形で、場所を持って入っていない');
  check(html.includes('<pre class="source" data-kind="詳細設計" tabindex="0" role="group" aria-label="原文" data-file="docs/詳細設計.md" data-start="20" data-end="20">確認の画面へ進む</pre>'), '基本設計に無い仕様の詳細設計の原文が切り出されていない');
  check(/data-id="e2"[\s\S]*?<pre class="source" data-kind="詳細設計"><\/pre><\/div><\/div><p class="reason">理由: 基本設計のメッセージの見出しを探し、なかった。\(詳細設計の原文を切り出せない: 突き合わせる語句「メール」が 10〜10 行目にない\)<\/p>/.test(html), '突き合わせる語句がない引用の原文の欄が空にならないか、理由が添わない');
  check(/data-id="e1"[\s\S]*?<span class="where">基本設計 なし<\/span><pre class="source" data-kind="基本設計"><\/pre>/.test(html), '基本設計に無い仕様の基本設計の欄が「なし」にならない');
  check(!/<article class="(diff|unknown)" data-id="(i1|i7)"/.test(html), '一致した記載が差分か確かめられないに出ている');

  check(ids(html, 'unknown') === 'i9,i10,i11', '確かめられなかった仕様が i9、i10、i11 でない(' + ids(html, 'unknown') + ')');
  check(html.includes('<details class="group" data-group="確かめられない"><summary>3 件</summary>'), '確かめられなかった仕様の件数の見出しが合わない');
  check(/data-id="i8" data-items="i8" data-kind="詳細設計に無い" data-severity="軽">[\s\S]*?理由: [^<]*\(決定の記録の場所 docs\/議事録.md の 7〜7 行目 を切り出せない: 突き合わせる語句「保留」が 7〜7 行目にない\)/.test(html), '決定の記録の場所を切り出せない不一致が、不一致のまま、切り出せないわけを理由に添えた形にならない');
  check(/data-id="i9"[\s\S]*?理由: 突き合わせる語句「年齢」が 9〜9 行目にない/.test(html), '基本設計の原文を切り出せない記載が切り出しの理由で「判定できない」にならない');
  check(/data-id="i10"[\s\S]*?理由: 判定の結果がない/.test(html), '判定の結果がない記載が「判定できない」にならない');
  check(/data-id="i11"[\s\S]*?理由: 詳細設計の場所 docs\/詳細設計.md の 99〜99 行目 を切り出せない/.test(html), '行の範囲がファイルの外の詳細設計の場所が「判定できない」にならない');

  const material = html.match(/<pre id="material"[^>]*>([\s\S]*?)<\/pre>/);
  const materialText = material ? material[1] : '';
  check((materialText.match(/^- 番号: /gm) || []).length === 6, 'AI に渡す材料の差分が 6 件でない');
  check(materialText.startsWith('機能: 会員登録\n基本設計の資料: docs/基本設計.md\n詳細設計の資料: docs/詳細設計.md\n'), 'AI に渡す材料の先頭が機能と資料を持たない');
  check(materialText.includes('  観点: ' + required + '、' + length + '\n'), 'AI に渡す材料の 2 つの観点を持つ記載の観点が「、」で並ばない');
  check(materialText.includes('  詳細設計: docs/詳細設計.md の 12〜12 行目「メール 半角 100 桁まで」、docs/詳細設計.md の 10〜10 行目「氏名 必須 20 桁」\n'), 'AI に渡す材料が、記載の詳細設計の場所のすべてを「、」で並べない');
  check(materialText.includes('基本設計: docs/基本設計.md の 3〜3 行目「メール &lt;必須&gt; &amp; &quot;半角&quot; / &#39;重複不可&#39;」'), 'AI に渡す材料の基本設計の原文が 1 行につないだ逃がした形でない');
  check(materialText.includes('  決定の記録: docs/議事録.md の 3〜3 行目「電話は必須にすると決めた」\n  理由: 詳細設計では電話が必須'), 'AI に渡す材料に、決定の記録の場所と原文の行がない');
  check((materialText.match(/^ {2}決定の記録: なし$/gm) || []).length === 5, 'AI に渡す材料の、決定の記録がない差分の「決定の記録: なし」の行が 5 行でない');
  check(/#material\{[^}]*max-height/.test(html) && /\.files\{[^}]*max-height/.test(html) && /pre\.source\{[^}]*max-height/.test(html), '資料の一覧、原文、AI に渡す材料が高さの上限を持たない');
  check(/\.scroll\{overflow-x:auto\}/.test(html) && html.includes('<div class="scroll"><table>'), '件数の表が横にスクロールする枠に入っていない');
  check(/overflow-wrap:anywhere/.test(html), '長い文を折り返す指定がない');

  const other = (name, items, verdicts) => {
    const dir = path.join(tmp, name);
    fs.mkdirSync(dir);
    for (const file of ['観点と資料の場所.json', '引用の場所.json']) fs.copyFileSync(path.join(tmp, file), path.join(dir, file));
    fs.writeFileSync(path.join(dir, '記載の一覧.json'), JSON.stringify(items));
    fs.writeFileSync(path.join(dir, '判定の結果.json'), JSON.stringify(verdicts));
    fs.writeFileSync(path.join(dir, '基本設計に無い仕様.json'), '[]');
    const file = path.join(dir, '結果.html');
    const result = spawnSync(process.execPath, renderArgs(['--dir', dir, '--feature', '会員登録', '--request', request, '--repo', repo, '--started', '2026-01-02-0304', '--out', file]), { encoding: 'utf8' });
    return { status: result.status, stderr: result.stderr, html: result.status === 0 ? fs.readFileSync(file, 'utf8') : '' };
  };
  const same = other('same', [cut('i1', 'v1', 1, '氏名 必須 20 桁')], [{ id: 'i1', verdict: '一致', severity: 'なし', reason: '同じ決まりがある' }]);
  check(same.status === 0, '差分のない呼び出しの終了コードが 0 でない(' + same.stderr + ')');
  check(same.html.includes('<div class="card ok"><span class="label">結果</span><span class="value" data-kind="結果" data-value="0">完全一致<'), '不一致と確かめられないが 0 件の結果が「完全一致」にならない');
  check(same.html.includes('<p>差分はない。</p>') && same.html.includes('差分はない</pre>'), '差分のない差分の一覧と AI に渡す材料が「差分はない」にならない');
  const unknownOnly = other('unknown', [cut('i1', 'v1', 1, '氏名 必須 20 桁')], [{ id: 'i1', verdict: '判定できない', severity: 'なし', reason: '基本設計の中で食い違う' }]);
  check(unknownOnly.status === 0, '確かめられないだけの呼び出しの終了コードが 0 でない(' + unknownOnly.stderr + ')');
  check(unknownOnly.html.includes('<div class="card ng"><span class="label">結果</span><span class="value" data-kind="結果" data-value="1">不一致 0 件(確かめられない 1 件)<'), '不一致が 0 件で確かめられないがある結果が「不一致 0 件(確かめられない 1 件)」にならない');
  check(unknownOnly.html.includes('<p>差分はない。</p>'), '確かめられないだけのときの差分の一覧が「差分はない。」にならない');

  const flowViewpoint = { id: 'v3', area: '画面', deliverable: '画面遷移', element: '遷移: 画面の移り方', target: '画面の遷移の制御', scope: '対象', scopeReason: '', basic: [{ file: 'docs/基本設計.md', heading: '画面の流れ', readable: true }], detailed: [{ file: 'docs/詳細設計.md', heading: '遷移', readable: true }] };
  const itemViewpoint = (basic) => ({ id: 'v1', area: '画面', deliverable: '画面入出力項目一覧', element: '必須: 入力が必須かどうか', target: '入力チェックの処理', scope: '対象', scopeReason: '', basic: [{ file: 'docs/基本設計.md', heading: '入力項目', readable: true }].concat(basic), detailed: [{ file: 'docs/詳細設計.md', heading: '入力チェック', readable: true }] });
  const extraQuotes = [quote('e1', '基本設計に無い仕様', 'docs/詳細設計.md', 20, '確認の画面へ進む'), quote('e2', '基本設計に無い仕様', 'docs/詳細設計.md', 10, '氏名')];
  const unreadable = (number, file, side, specified) => Object.assign({ id: file + '/読めない資料', owner: file, kind: '読めない資料', file: file, side: side }, specified ? { specified: true } : {});
  const scenario = (name, viewpointsValue, quotesValue, extra, extrasValue) => {
    const dir = path.join(tmp, name);
    fs.mkdirSync(dir);
    const files = { '観点と資料の場所.json': viewpointsValue, '記載の一覧.json': [cut('i1', 'v1', 1, '氏名 必須 20 桁')], '判定の結果.json': [{ id: 'i1', verdict: '一致', severity: 'なし', reason: '同じ決まりがある' }], '基本設計に無い仕様.json': extrasValue || [{ id: 'e1', viewpoint: 'v3', searched: '基本設計の画面の流れの見出しを探し、なかった。' }, { id: 'e2', viewpoint: 'v1', searched: '基本設計のメッセージの見出しを探し、なかった。' }], '引用の場所.json': extraQuotes.concat(quotesValue) };
    for (const file of Object.keys(files)) fs.writeFileSync(path.join(dir, file), JSON.stringify(files[file]));
    const file = path.join(dir, '結果.html');
    const result = spawnSync(process.execPath, renderArgs(['--dir', dir, '--feature', '会員登録', '--request', request, '--repo', repo, '--started', '2026-01-02-0304', '--out', file].concat(extra || [])), { encoding: 'utf8' });
    return { status: result.status, stderr: result.stderr, html: result.status === 0 ? fs.readFileSync(file, 'utf8') : '' };
  };
  const lead = (files) => '理由: 基本設計の資料 ' + files + ' を読めないので、基本設計に元の記載があるかを確かめられない。';

  const byViewpoint = scenario('blocked-viewpoint', [itemViewpoint([{ file: 'docs/画面.png', heading: '', readable: false }]), flowViewpoint], [unreadable(1, 'docs/画面.png', '基本設計')]);
  check(byViewpoint.status === 0, '観点に読めない基本設計の資料がある呼び出しの終了コードが 0 でない(' + byViewpoint.stderr + ')');
  check(ids(byViewpoint.html, 'diff') === 'e1', '読めない基本設計の資料を持たない観点の詳細設計にだけある仕様だけが、基本設計に無い差分にならない(' + ids(byViewpoint.html, 'diff') + ')');
  check(byViewpoint.html.includes('<article class="unknown" data-id="e2" data-items="e2" data-kind="詳細設計にだけある仕様">'), '読めない基本設計の資料を振り分けた観点の詳細設計にだけある仕様が、確かめられなかった仕様にならない');
  check(byViewpoint.html.includes('<span class="where">詳細設計 詳細設計.md の 10〜10 行目</span><pre class="source" data-kind="詳細設計" tabindex="0" role="group" aria-label="原文" data-file="docs/詳細設計.md" data-start="10" data-end="10">氏名 必須 20 桁</pre><p class="reason">' + lead('docs/画面.png') + '基本設計のメッセージの見出しを探し、なかった。</p>'), '確かめられない詳細設計にだけある仕様が、詳細設計の場所と原文と、読めなかった資料の名前で始まる理由を持たない');
  check(byViewpoint.html.includes('<tr class="count" data-name="画面 / 画面入出力項目一覧" data-values="1,1,0,1">') && byViewpoint.html.includes('<tr class="count" data-name="画面 / 画面遷移" data-values="0,0,1,0">') && byViewpoint.html.includes('<tr class="total" data-values="1,1,1,1">'), '確かめられない詳細設計にだけある仕様が、件数の表で不一致でなく確かめられないに数えられない');
  check(byViewpoint.html.includes('data-kind="結果" data-value="2">不一致 1 件<') && byViewpoint.html.includes('ほかに、詳細設計にだけある仕様 2 件: 基本設計に無い 1 件、確かめられない 1 件'), '結果の枠の件数か、詳細設計にだけある仕様の添え書きの件数が合わない');
  check(byViewpoint.html.includes('<details class="group" data-group="確かめられない"><summary>1 件</summary>'), '確かめられなかった仕様の件数の見出しが 1 件でない');

  const nfdSheet = 'docs/会員登録_基本設計.xlsx'.normalize('NFD');
  const nfdDetailed = 'docs/会員登録_詳細設計.xlsx'.normalize('NFD');
  const byName = scenario('blocked-name', [itemViewpoint([]), flowViewpoint], [unreadable(1, nfdSheet, '共通'), unreadable(2, nfdDetailed, '詳細設計')]);
  check(byName.status === 0, '名前に機能の名前を持つ読めない資料がある呼び出しの終了コードが 0 でない(' + byName.stderr + ')');
  check(ids(byName.html, 'diff') === '' && ids(byName.html, 'unknown') === 'e1,e2', 'NFD の名前で機能の名前を持つ共通の置き場の読めない資料があるのに、詳細設計にだけある仕様のすべてが確かめられなかった仕様にならない(' + ids(byName.html, 'unknown') + ')');
  check(byName.html.includes(lead(nfdSheet) + '基本設計の画面の流れの見出しを探し、なかった。</p>'), '理由に、名前に機能の名前を持つ読めない資料の名前がない');
  check(!/<article class="unknown"[^>]*>[\s\S]*?会員登録_詳細設計/.test(byName.html.normalize('NFC')), '詳細設計の置き場の読めない資料が、確かめられない理由に入っている');
  check(byName.html.includes('data-kind="結果" data-value="2">不一致 0 件(確かめられない 2 件)<'), '詳細設計にだけある仕様がすべて確かめられないときの結果の枠が合わない');

  const bySpecified = scenario('blocked-specified', [itemViewpoint([]), flowViewpoint], [unreadable(1, 'docs/基本設計/図.png', '基本設計', true), unreadable(2, 'docs/詳細設計/図.png', '詳細設計', true)], ['--specified-basic', 'docs/基本設計', '--specified-detailed', 'docs/詳細設計.md、docs/詳細設計']);
  check(bySpecified.status === 0, '資料を指定した呼び出しの終了コードが 0 でない(' + bySpecified.stderr + ')');
  check(bySpecified.html.includes('<div class="meta"><span>依頼で指定した資料</span><span>基本設計: docs/基本設計 / 詳細設計: docs/詳細設計.md、docs/詳細設計 / 決定の記録: なし(依頼で指定していないので、読んでいない)</span></div>'), '依頼で指定した資料の行が、指定した資料と、指定しなかった決定の記録を読んでいないことを持たない');
  check(bySpecified.html.includes('<ul class="files" data-kind="決定の記録" data-count="0"><li>依頼で指定していないので、読んでいない</li></ul>'), '資料を指定し、決定の記録を指定しないときの決定の記録の一覧が「依頼で指定していないので、読んでいない」にならない');
  check(ids(bySpecified.html, 'unknown') === 'e1,e2' && bySpecified.html.includes(lead('docs/基本設計/図.png') + '基本設計の画面の流れの見出しを探し、なかった。</p>'), '指定した基本設計の読めない資料があるのに、詳細設計にだけある仕様が確かめられなかった仕様にならないか、理由に資料の名前がない');
  check(!/理由: [^<]*docs\/詳細設計\/図\.png/.test(bySpecified.html), '指定した詳細設計の読めない資料が、確かめられない理由に入っている');
  check(bySpecified.html.includes('<ul class="files" data-kind="読めない" data-count="2">'), '指定した読めない資料がすべて読めなかった資料の一覧に並ばない');

  const noBlocker = scenario('not-blocked', [itemViewpoint([]), flowViewpoint], [unreadable(1, 'docs/詳細設計/会員登録.png', '詳細設計', true), unreadable(2, 'docs/共通/画面.png', '共通')]);
  check(noBlocker.status === 0 && ids(noBlocker.html, 'diff') === 'e1,e2' && ids(noBlocker.html, 'unknown') === '', '詳細設計の置き場の資料と、名前に機能の名前を持たない共通の資料だけのときに、詳細設計にだけある仕様が基本設計に無い差分にならない(' + noBlocker.stderr + ids(noBlocker.html, 'unknown') + ')');

  const multiExtras = [{ id: 'e1', viewpoint: 'v3', viewpoints: ['v3', 'v1'], searched: '基本設計の画面の流れと入力項目の見出しを探し、なかった。' }, { id: 'e2', viewpoint: 'v3', searched: '基本設計のメッセージの見出しを探し、なかった。' }];
  const byViewpoints = scenario('blocked-viewpoints', [itemViewpoint([{ file: 'docs/画面.png', heading: '', readable: false }]), flowViewpoint], [unreadable(1, 'docs/画面.png', '基本設計')], [], multiExtras);
  check(byViewpoints.status === 0, '2 つの観点に当たる詳細設計にだけある仕様の呼び出しの終了コードが 0 でない(' + byViewpoints.stderr + ')');
  check(ids(byViewpoints.html, 'unknown') === '' && ids(byViewpoints.html, 'diff') === 'e1,e2', '一部の観点だけが読めない基本設計の資料を持つ詳細設計にだけある仕様が、基本設計に無い差分のままにならない(' + ids(byViewpoints.html, 'unknown') + ')');
  check(byViewpoints.html.includes('<p class="reason">理由: 基本設計の画面の流れと入力項目の見出しを探し、なかった。(観点 画面 / 画面入出力項目一覧 / 必須 の基本設計の資料 docs/画面.png を読めないので、その観点では基本設計に元の記載があるかを確かめられない)</p>'), '一部の観点だけが読めない資料を持つ差分の理由に、その観点と資料の名前の添え書きがない');
  check(byViewpoints.html.includes('<span class="viewpoint">画面 / 画面遷移 / 遷移、画面 / 画面入出力項目一覧 / 必須</span>'), '2 つの観点に当たる詳細設計にだけある仕様の観点が「、」で並ばない');
  check(byViewpoints.html.includes('<tr class="count" data-name="画面 / 画面遷移" data-values="0,0,2,0">'), '2 つの観点に当たる詳細設計にだけある仕様が、viewpoints の先頭の観点の工程成果物の行で数えられない');
  const flowBlocked = Object.assign({}, flowViewpoint, { basic: flowViewpoint.basic.concat([{ file: 'docs/遷移.png', heading: '', readable: false }]) });
  const allViewpoints = scenario('blocked-all-viewpoints', [itemViewpoint([{ file: 'docs/画面.png', heading: '', readable: false }]), flowBlocked], [unreadable(1, 'docs/画面.png', '基本設計'), unreadable(2, 'docs/遷移.png', '基本設計')], [], multiExtras);
  check(allViewpoints.status === 0 && ids(allViewpoints.html, 'unknown') === 'e1,e2' && allViewpoints.html.includes(lead('docs/遷移.png、docs/画面.png') + '基本設計の画面の流れと入力項目の見出しを探し、なかった。</p>'), 'すべての観点が読めない基本設計の資料を持つ詳細設計にだけある仕様が、確かめられなかった仕様にならないか、理由にすべての資料の名前がない(' + allViewpoints.stderr + ids(allViewpoints.html, 'unknown') + ')');

  const assignedSpecified = scenario('assigned-specified', [itemViewpoint([{ file: 'docs/基本設計/入力項目定義.xlsx', heading: '', readable: false }]), flowViewpoint], [unreadable(1, 'docs/基本設計/入力項目定義.xlsx', '基本設計', true)], ['--specified-basic', 'docs/基本設計']);
  check(assignedSpecified.status === 0 && ids(assignedSpecified.html, 'unknown') === 'e2' && ids(assignedSpecified.html, 'diff') === 'e1', '観点に振り分けた指定の読めない資料が、その観点の詳細設計にだけある仕様だけを確かめられないにしない(' + assignedSpecified.stderr + ids(assignedSpecified.html, 'unknown') + ')');
  const assignedNamed = scenario('assigned-named', [itemViewpoint([{ file: 'docs/会員登録_入力.xlsx', heading: '', readable: false }]), flowViewpoint], [unreadable(1, 'docs/会員登録_入力.xlsx', '共通')]);
  check(assignedNamed.status === 0 && ids(assignedNamed.html, 'unknown') === 'e2' && ids(assignedNamed.html, 'diff') === 'e1', '観点に振り分けた、名前に機能の名前を持つ読めない資料が、その観点の詳細設計にだけある仕様だけを確かめられないにしない(' + assignedNamed.stderr + ids(assignedNamed.html, 'unknown') + ')');

  const splitDir = path.join(tmp, 'split');
  fs.mkdirSync(splitDir);
  const ruleViewpoint = (id, area, deliverableName, element) => ({ id: id, area: area, deliverable: deliverableName, element: element, target: 'x', scope: '対象', scopeReason: '', basic: [{ file: 'docs/基本設計.md', heading: 'x', readable: true }], detailed: [{ file: 'docs/詳細設計.md', heading: 'x', readable: true }] });
  const splitFiles = {
    '観点と資料の場所.json': [itemViewpoint([]), ruleViewpoint('v4', 'システム振舞い', 'システム振舞い共通ルール', 'メッセージ: 表記に使うメッセージ'), ruleViewpoint('v5', '画面', '画面遷移・レイアウト共通ルール', 'エラー表示方法、エラーメッセージ: エラーの出し方')],
    '記載の一覧.json': [cut('a1', [], 1, '改訂の履歴'), cut('a2', ['v4', 'v5'], 5, '行 5'), cut('a3', 'v1', 6, '行 6')],
    '判定の結果.json': [{ id: 'a1', verdict: '一致', severity: 'なし', reason: '決めごとを持たない' }, { id: 'a2', verdict: '一致', severity: 'なし', reason: '同じメッセージがある' }, { id: 'a3', verdict: '不一致', severity: '軽', reason: '必須と桁数が違う' }],
    '基本設計に無い仕様.json': [],
    '引用の場所.json': [quote('a3', '詳細設計', 'docs/詳細設計.md', 10, '氏名'), quote('a3', '詳細設計', 'docs/詳細設計.md', 12, 'メール', 2), quote('a3', '詳細設計', 'docs/詳細設計.md', 10, '必須', 3), quote('a3', '決定の記録', 'docs/議事録.md', 3, '電話', 3), quote('a3', '決定の記録', 'docs/議事録.md', 3, '電話は必須'), quote('a3', '決定の記録', 'docs/議事録.md', 5, '住所は暫定', 2)]
  };
  for (const file of Object.keys(splitFiles)) fs.writeFileSync(path.join(splitDir, file), JSON.stringify(splitFiles[file]));
  const splitOut = path.join(splitDir, '結果.html');
  const split = spawnSync(process.execPath, renderArgs(['--dir', splitDir, '--feature', '会員登録', '--request', request, '--repo', repo, '--started', '2026-01-02-0304', '--out', splitOut]), { encoding: 'utf8' });
  const splitHtml = split.status === 0 ? fs.readFileSync(splitOut, 'utf8') : '';
  check(split.status === 0 && splitHtml.includes('<tr class="count" data-name="観点なし" data-values="1,1,0,0">'), '観点を持たない記載が、件数の表の「観点なし」の行で数えられない(' + split.stderr + ')');
  check(splitHtml.includes('<tr class="count" data-name="システム振舞い / システム振舞い共通ルール" data-values="1,1,0,0">') && !splitHtml.includes('data-name="画面 / 画面遷移・レイアウト共通ルール"') && splitHtml.includes('<tr class="total" data-values="3,2,1,0">'), '2 つの工程成果物の観点を持つ記載が、先頭の観点の工程成果物の行で 1 件として数えられない');
  check(/data-id="a3"[\s\S]*?data-start="10"[\s\S]*?data-start="12"[\s\S]*?決定の記録 議事録.md の 3〜3 行目[\s\S]*?決定の記録 議事録.md の 5〜5 行目/.test(splitHtml), '2 つの詳細設計の場所と 2 つの決定の記録を持つ記載が、場所ごとに原文の枠を持たない');
  const a3Block = (splitHtml.match(/<article class="diff" data-id="a3"[\s\S]*?<\/article>/) || [''])[0];
  check((a3Block.match(/data-kind="詳細設計" tabindex="0" role="group" aria-label="原文" data-file="docs\/詳細設計.md" data-start="10"/g) || []).length === 1 && (a3Block.match(/data-kind="決定の記録" tabindex="0" role="group" aria-label="原文" data-file="docs\/議事録.md" data-start="3"/g) || []).length === 1, '判定者が同じ行を突き合わせる語句だけ変えて 2 組返したときに、原文の枠が 1 つにならない');
  const splitMaterial = (splitHtml.match(/<pre id="material"[^>]*>([\s\S]*?)<\/pre>/) || ['', ''])[1];
  check(splitMaterial.includes('  詳細設計: docs/詳細設計.md の 10〜10 行目「氏名 必須 20 桁」、docs/詳細設計.md の 12〜12 行目「メール 半角 100 桁まで」') && splitMaterial.includes('  決定の記録: docs/議事録.md の 3〜3 行目「電話は必須にすると決めた」、docs/議事録.md の 5〜5 行目「住所は暫定」'), 'AI に渡す材料が、詳細設計の場所と決定の記録のすべてを「、」で並べない');

  const messageViewpoint = Object.assign(ruleViewpoint('v4', 'システム振舞い', 'システム振舞い共通ルール', 'メッセージ: 表記に使うメッセージ'), { basic: [{ file: 'docs/基本設計.md', heading: 'x', readable: true }, { file: 'docs/メッセージ一覧.xlsx', heading: '', readable: false }] });
  const messageFlow = scenario('message-and-flow', [itemViewpoint([]), flowViewpoint, messageViewpoint], [unreadable(1, 'docs/メッセージ一覧.xlsx', '共通')], [], [{ id: 'e1', viewpoint: 'v3', viewpoints: ['v3', 'v4'], searched: '基本設計の画面の流れとメッセージの見出しを探し、なかった。' }]);
  check(messageFlow.status === 0 && ids(messageFlow.html, 'diff') === 'e1' && messageFlow.html.includes('理由: 基本設計の画面の流れとメッセージの見出しを探し、なかった。(観点 システム振舞い / システム振舞い共通ルール / メッセージ の基本設計の資料 docs/メッセージ一覧.xlsx を読めないので、その観点では基本設計に元の記載があるかを確かめられない)</p>'), 'メッセージの観点だけが読めない資料を持つ、遷移とメッセージの観点の詳細設計にだけある仕様が、添え書きを持つ基本設計に無い差分にならない(' + messageFlow.stderr + ids(messageFlow.html, 'unknown') + ')');

  check(scenario('no-side',[itemViewpoint([]), flowViewpoint], [{ id: 'docs/画面.png' + '/読めない資料', owner: 'docs/画面.png', kind: '読めない資料', file: 'docs/画面.png' }]).status === 2, '読めない資料の行が side を持たないときの終了コードが 2 でない');
  check(scenario('wrong-side', [itemViewpoint([]), flowViewpoint], [unreadable(1, 'docs/画面.png', '画面')]).status === 2, '読めない資料の行の side が基本設計、詳細設計、共通のどれでもないときの終了コードが 2 でない');

  const noArgs = spawnSync(process.execPath, [script], { encoding: 'utf8' });
  check(noArgs.status === 2, '引数がないときの終了コードが 2 でない');
  check(run([]).status === 2, '--request がないときの終了コードが 2 でない');
  for (const old of ['引き継がれている', '人の決定で変えた', '先送りのまま', '引き継がれていない・違う']) {
    write('判定の結果.json', [{ id: 'i1', verdict: old, severity: 'なし', reason: 'x' }]);
    check(run().status === 2, '旧の区分の値「' + old + '」を渡したときの終了コードが 2 でない');
  }
  write('判定の結果.json', [{ id: 'i3', verdict: '不一致', severity: 'とても', reason: 'x' }]);
  check(run().status === 2, '重さの値が決まった値でないときの終了コードが 2 でない');
  write('判定の結果.json', [{ id: 'i3', verdict: '不一致', severity: 'なし', reason: 'x' }]);
  check(run().status === 2, '不一致の重さが「なし」のときの終了コードが 2 でない');
  fs.rmSync(path.join(tmp, '引用の場所.json'));
  check(run().status === 2, 'JSON がないときの終了コードが 2 でない');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}

if (failures.length) {
  process.stdout.write(failures.join('\n') + '\n');
  process.exit(1);
}
process.stdout.write('結果の HTML のテスト: すべて合格\n');
