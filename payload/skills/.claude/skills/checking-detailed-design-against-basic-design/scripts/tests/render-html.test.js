#!/usr/bin/env node
// render-html.js のテスト。7 つの章、依頼の文、引用の場所の切り出し、5 つの区分、重さ、差分の並びと種類、決定の記録、読めない資料、基本設計に無い仕様、原文の逃がし、件数、完全一致、引数の誤りを確かめる。一時ファイルは TMPDIR の下(なければ /tmp)に作り、終了時に消す。
'use strict';
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const script = path.join(__dirname, '..', 'render-html.js');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'render-html-test-'));
const failures = [];
const check = (ok, message) => { if (!ok) failures.push('失敗: ' + message); };
const write = (name, value) => fs.writeFileSync(path.join(tmp, name), JSON.stringify(value));
const cut = (id, viewpoint, start, text) => ({ id: id, viewpoint: viewpoint, file: 'docs/基本設計.md', start: start, end: start, phrase: 'x', state: '切り出せた', reason: '', text: text });
const quote = (owner, kind, file, start, phrase) => ({ id: owner + '/' + kind, owner: owner, kind: kind, file: file, start: start, end: start, phrase: phrase });
const repo = path.join(tmp, 'repo');
const lines = (map) => Array.from({ length: 30 }, (_, i) => map[i + 1] || '行 ' + (i + 1)).join('\n') + '\n';
const out = path.join(tmp, '結果.html');
const request = '会員登録の基本設計と詳細設計を突き合わせて\n2 行目: 画面の資料も見て\n3 行目: 共通のルールも見て\n4 行目: <b>太字</b> & 記号';
const base = ['--dir', tmp, '--feature', '会員登録', '--repo', repo, '--started', '2026-01-02-0304', '--out', out];
const run = (extra) => spawnSync(process.execPath, [script].concat(base, extra || ['--request', request]), { encoding: 'utf8' });
const ids = (html, name) => [...html.matchAll(new RegExp('<article class="' + name + '" data-id="([^"]*)"', 'g'))].map((found) => found[1]).join(',');

try {
  fs.mkdirSync(path.join(repo, 'docs'), { recursive: true });
  fs.writeFileSync(path.join(repo, 'docs', '詳細設計.md'), lines({ 10: '氏名 必須', 12: '氏名 30 桁まで', 20: '確認の画面へ進む' }));
  fs.writeFileSync(path.join(repo, 'docs', '議事録.md'), lines({ 3: '電話は任意にする', 5: '住所は暫定' }));
  write('観点と資料の場所.json', [
    { id: 'v1', area: '画面', deliverable: '画面入出力項目一覧', element: '必須: 入力が必須かどうか', target: '入力チェックの処理', scope: '対象', scopeReason: '', basic: [{ file: 'docs/基本設計.md', heading: '入力項目', readable: true }, { file: 'docs/画面.png', heading: '', readable: false }], detailed: [{ file: 'docs/詳細設計.md', heading: '入力チェック', readable: true }] },
    { id: 'v2', area: '画面', deliverable: '画面遷移', element: '遷移: 画面の移り方', target: '画面の遷移の制御', scope: '対象', scopeReason: '', basic: [{ file: 'docs/基本設計.md', heading: '画面の流れ', readable: true }], detailed: [{ file: 'docs/詳細設計.md', heading: '遷移', readable: true }] },
    { id: 'v3', area: '帳票', deliverable: '帳票一覧', element: '帳票ID／名称: 帳票を見分ける名前', target: '帳票の出力の処理', scope: '対象外', scopeReason: '会員登録の基本設計の資料に帳票がない', basic: [], detailed: [] }
  ]);
  write('記載の一覧.json', [
    cut('i1', 'v1', 1, '氏名 必須'),
    cut('i2', 'v1', 2, '電話'),
    cut('i3', 'v1', 3, 'メール <必須> & "半角"\n\'重複不可\''),
    cut('i4', 'v1', 4, '住所'),
    { id: 'i5', viewpoint: 'v1', file: 'docs/基本設計.md', start: 9, end: 9, phrase: '年齢', state: '判定できない', reason: '照合する語句「年齢」が 9〜9 行目にない', text: '' },
    cut('i6', 'v1', 6, '性別'),
    cut('i7', 'v1', 7, '職業'),
    cut('i8', 'v1', 8, '氏名 20 桁まで'),
    cut('i9', 'v2', 9, '完了の画面へ進む'),
    cut('i10', 'v1', 10, '生年月日')
  ]);
  write('判定の結果.json', [
    { id: 'i1', verdict: '引き継がれている', severity: 'なし', reason: '詳細設計に同じ必須の決まりがある' },
    { id: 'i2', verdict: '人の決定で変えた', severity: 'なし', reason: '議事録で任意に変えた' },
    { id: 'i3', verdict: '引き継がれていない・違う', severity: '重大', reason: '詳細設計にメールの必須の決まりがない' },
    { id: 'i4', verdict: '先送りのまま', severity: 'なし', reason: '議事録に暫定とある' },
    { id: 'i6', verdict: '人の決定で変えた', severity: 'なし', reason: '決定の記録を示した' },
    { id: 'i7', verdict: '引き継がれている', severity: 'なし', reason: '詳細設計に職業の項目がある' },
    { id: 'i8', verdict: '引き継がれていない・違う', severity: '中', reason: '詳細設計では氏名が 30 桁まで' },
    { id: 'i9', verdict: '引き継がれていない・違う', severity: '軽', reason: '詳細設計に完了の画面への遷移がない' }
  ]);
  write('基本設計に無い仕様.json', [{ id: 'e1', viewpoint: 'v2', searched: '基本設計の画面の流れの見出しを探し、なかった。' }, { id: 'e2', viewpoint: 'v1', searched: '基本設計のメッセージの見出しを探し、なかった。' }]);
  write('引用の場所.json', [
    quote('i1', '詳細設計', 'docs/詳細設計.md', 10, '氏名 必須'),
    quote('i2', '決定の記録', 'docs/議事録.md', 3, '電話は任意にする'),
    quote('i4', '決定の記録', 'docs/議事録.md', 5, '住所は暫定'),
    quote('i7', '詳細設計', 'docs/詳細設計.md', 99, '職業'),
    quote('i8', '詳細設計', 'docs/詳細設計.md', 12, '30 桁'),
    quote('e1', '基本設計に無い仕様', 'docs/詳細設計.md', 20, '確認の画面へ進む'),
    quote('e2', '基本設計に無い仕様', 'docs/詳細設計.md', 10, 'メール'),
    { id: '/読めない資料/1', owner: '', kind: '読めない資料', file: 'docs/画面.png' },
    { id: '/読めない資料/2', owner: '', kind: '読めない資料', file: 'docs/レイアウト.xlsx' }
  ]);
  const ok = run();
  check(ok.status === 0, '正しい呼び出しの終了コードが 0 でない(' + ok.status + ' ' + ok.stderr + ')');
  const html = ok.status === 0 ? fs.readFileSync(out, 'utf8') : '';
  const chapters = [...html.matchAll(/<h2>([^<]*)<\/h2>/g)].map((found) => found[1]);
  check(chapters.join('|') === '突き合わせの条件とインプット|ひと目で分かる結果|仕様の件数と差分の件数|差分の一覧|人の決定で違っている仕様|確かめられなかった仕様|AI に渡す材料', '7 つの章がこの順に並ばない(' + chapters.join('、') + ')');
  check(!/網羅|まとめ|資料が見つからない観点|基本設計に書かれていない観点/.test(html), '旧の章か旧の件数の名前が残っている');
  const escapedRequest = '会員登録の基本設計と詳細設計を突き合わせて\n2 行目: 画面の資料も見て\n3 行目: 共通のルールも見て\n4 行目: &lt;b&gt;太字&lt;/b&gt; &amp; 記号';
  check(html.includes('<p class="request">' + escapedRequest + '</p>'), '依頼の文が 3 行で切る欄に、逃がした形で入っていない');
  check(html.includes('<details class="full"><summary>依頼の文の全文を見る</summary><pre>' + escapedRequest + '</pre></details>'), '依頼の文の全文を開いて見る欄がない');
  check(/\.request\{[^}]*-webkit-line-clamp:3/.test(html), '依頼の文を 3 行で切る見た目がない');
  check(html.includes('2026-01-02 03:04'), '突き合わせた日時が読める形でない');
  check(html.includes('<ul class="files" data-kind="基本設計" data-count="1"><li>docs/基本設計.md</li></ul>'), '基本設計としてインプットした資料の一覧が読める資料だけを持たない');
  check(html.includes('<ul class="files" data-kind="詳細設計" data-count="1"><li>docs/詳細設計.md</li></ul>'), '詳細設計としてインプットした資料の一覧が合わない');
  check(html.includes('<ul class="files" data-kind="決定の記録" data-count="1"><li>docs/議事録.md</li></ul>'), '決定の記録の一覧が合わない');
  check(html.includes('<ul class="files" data-kind="読めない" data-count="2"><li>docs/画面.png</li><li>docs/レイアウト.xlsx</li></ul>'), '読めなかった資料の一覧に読めない資料が出ない');
  check(html.includes('data-kind="結果" data-value="9">不一致 5 件<'), '結果の枠が「不一致 5 件」でないか、件数が不一致と確かめられないの和でない');
  check(html.includes('data-kind="一致" data-value="1">1 件<'), '一致の枠の件数が合わない');
  check(html.includes('data-kind="不一致" data-value="5">5 件<') && html.includes('詳細設計に無い 2 件、内容が違う 1 件、基本設計に無い 2 件'), '不一致の枠の件数か内訳が合わない');
  check(html.includes('<th>工程成果物</th><th>基本設計の仕様</th><th>詳細設計の仕様</th><th>一致</th><th>不一致</th><th>人の決定</th><th>確かめられない</th>'), '件数の表の列が決めた順でない');
  check(html.includes('<tr class="count" data-name="画面 / 画面入出力項目一覧" data-values="9,3,1,3,2,4">'), '画面入出力項目一覧の件数の行が合わない');
  check(html.includes('<tr class="count" data-name="画面 / 画面遷移" data-values="1,1,0,2,0,0">'), '画面遷移の件数の行が合わない');
  check(html.includes('<tr class="total" data-values="10,4,1,5,2,4">'), '合計の行が合わない');
  check(!html.includes('帳票一覧'), '対象外の観点が件数の表に出ている');
  const groups = [...html.matchAll(/<details class="group" data-group="([^"]*)"( open)?>/g)].map((found) => found[1] + (found[2] ? '(開)' : ''));
  check(groups.join(',') === '重大(開),中,軽,基本設計に無い,人の決定,確かめられない', '差分のまとまりが重さの順に並ばないか、重大だけが開いていない(' + groups.join(',') + ')');
  check(ids(html, 'diff') === 'i3,i8,i9,e1,e2', '差分が重大、中、軽、基本設計に無いの順に並ばない(' + ids(html, 'diff') + ')');
  check(html.includes('<article class="diff" data-id="i3" data-kind="詳細設計に無い" data-severity="重大">'), '詳細設計の原文がない差分が「詳細設計に無い」と重さ「重大」を持たない');
  check(html.includes('<article class="diff" data-id="i8" data-kind="内容が違う" data-severity="中">'), '詳細設計の原文がある差分が「内容が違う」にならない');
  check(html.includes('<article class="diff" data-id="i9" data-kind="詳細設計に無い" data-severity="軽">'), '重さ「軽」の差分がない');
  check(html.includes('<article class="diff" data-id="e1" data-kind="基本設計に無い" data-severity="なし">'), '基本設計に無い仕様が差分にならない');
  check(html.includes('<pre class="source" data-kind="基本設計" data-file="docs/基本設計.md" data-start="3" data-end="3">メール &lt;必須&gt; &amp; &quot;半角&quot;\n&#39;重複不可&#39;</pre>'), '基本設計の原文が逃がした形で、場所を持って入っていない');
  check(/data-id="i3"[\s\S]*?<span class="where">詳細設計 なし<\/span><pre class="source" data-kind="詳細設計"><\/pre>/.test(html), '詳細設計に無い差分の詳細設計の欄が「なし」と空の原文にならない');
  check(html.includes('<pre class="source" data-kind="詳細設計" data-file="docs/詳細設計.md" data-start="12" data-end="12">氏名 30 桁まで</pre>'), '内容が違う差分の詳細設計の原文が切り出されていない');
  check(html.includes('<pre class="source" data-kind="詳細設計" data-file="docs/詳細設計.md" data-start="20" data-end="20">確認の画面へ進む</pre>'), '基本設計に無い仕様の詳細設計の原文が切り出されていない');
  check(/data-id="e2"[\s\S]*?<pre class="source" data-kind="詳細設計"><\/pre><\/div><\/div><p class="reason">理由: 基本設計のメッセージの見出しを探し、なかった。\(詳細設計の原文を切り出せない: 照合する語句「メール」が 10〜10 行目にない\)<\/p>/.test(html), '照合する語句がない引用の原文の欄が空にならないか、理由が添わない');
  check(/data-id="e1"[\s\S]*?<span class="where">基本設計 なし<\/span><pre class="source" data-kind="基本設計"><\/pre>/.test(html), '基本設計に無い仕様の基本設計の欄が「なし」にならない');
  check(!/<article class="(diff|human|unknown)" data-id="i1"/.test(html), '一致した記載が差分か人の決定か確かめられないに出ている');
  check(ids(html, 'human') === 'i2,i4', '人の決定で違っている仕様が i2、i4 でない(' + ids(html, 'human') + ')');
  check(html.includes('<article class="human" data-id="i2" data-verdict="人の決定で変えた">') && html.includes('<article class="human" data-id="i4" data-verdict="先送りのまま">'), '人の決定の判定が「人の決定で変えた」と「先送りのまま」を持たない');
  check(html.includes('決定の記録 docs/議事録.md の 5〜5 行目</span><pre class="source" data-kind="決定の記録" data-file="docs/議事録.md" data-start="5" data-end="5">住所は暫定</pre>'), '先送りのままの決定の記録の場所と原文が入っていない');
  check(html.includes('<summary>2 件(不一致には数えない)</summary>'), '人の決定の件数の見出しが合わない');
  check(ids(html, 'unknown') === 'i5,i6,i7,i10', '確かめられなかった仕様が i5、i6、i7、i10 でない(' + ids(html, 'unknown') + ')');
  check(/data-id="i5"[\s\S]*?理由: 照合する語句「年齢」が 9〜9 行目にない/.test(html), '基本設計の原文を切り出せない記載が切り出しの理由で「判定できない」にならない');
  check(/data-id="i6"[\s\S]*?理由: 決定の記録の場所がない/.test(html), '決定の記録の場所がない「人の決定で変えた」が「判定できない」にならない');
  check(/data-id="i7"[\s\S]*?理由: 詳細設計の場所 docs\/詳細設計.md の 99〜99 行目 を切り出せない/.test(html), '行の範囲がファイルの外の詳細設計の場所が「判定できない」にならない');
  check(/data-id="i10"[\s\S]*?理由: 判定の結果がない/.test(html), '判定の結果がない記載が「判定できない」にならない');
  const material = html.match(/<pre id="material">([\s\S]*?)<\/pre>/);
  const materialText = material ? material[1] : '';
  check((materialText.match(/^- 番号: /gm) || []).length === 5, 'AI に渡す材料の差分が 5 件でない');
  check(materialText.startsWith('機能: 会員登録\n基本設計の資料: docs/基本設計.md\n詳細設計の資料: docs/詳細設計.md\n'), 'AI に渡す材料の先頭が機能と資料を持たない');
  check(materialText.includes('基本設計: docs/基本設計.md の 3〜3 行目「メール &lt;必須&gt; &amp; &quot;半角&quot; / &#39;重複不可&#39;」'), 'AI に渡す材料の基本設計の原文が 1 行につないだ逃がした形でない');
  check(/#material\{[^}]*max-height/.test(html) && /\.files\{[^}]*max-height/.test(html) && /pre\.source\{[^}]*max-height/.test(html), '資料の一覧、原文、AI に渡す材料が高さの上限を持たない');
  check(/\.scroll\{overflow-x:auto\}/.test(html) && html.includes('<div class="scroll"><table>'), '件数の表が横にスクロールする枠に入っていない');
  check(/overflow-wrap:anywhere/.test(html), '長い文を折り返す指定がない');

  const same = path.join(tmp, 'same');
  fs.mkdirSync(same);
  for (const name of ['観点と資料の場所.json', '引用の場所.json']) fs.copyFileSync(path.join(tmp, name), path.join(same, name));
  fs.writeFileSync(path.join(same, '記載の一覧.json'), JSON.stringify([cut('i1', 'v1', 1, '氏名 必須')]));
  fs.writeFileSync(path.join(same, '判定の結果.json'), JSON.stringify([{ id: 'i1', verdict: '引き継がれている', severity: 'なし', reason: '同じ決まりがある' }]));
  fs.writeFileSync(path.join(same, '基本設計に無い仕様.json'), '[]');
  const sameOut = path.join(same, '結果.html');
  const sameRun = spawnSync(process.execPath, [script, '--dir', same, '--feature', '会員登録', '--request', request, '--repo', repo, '--started', '2026-01-02-0304', '--out', sameOut], { encoding: 'utf8' });
  check(sameRun.status === 0, '差分のない呼び出しの終了コードが 0 でない(' + sameRun.stderr + ')');
  const sameHtml = sameRun.status === 0 ? fs.readFileSync(sameOut, 'utf8') : '';
  check(sameHtml.includes('<div class="card ok"><span class="label">結果</span><span class="value" data-kind="結果" data-value="0">完全一致<'), '不一致と確かめられないが 0 件の結果が「完全一致」にならない');
  check(sameHtml.includes('<p>差分はない。</p>') && sameHtml.includes('差分はない</pre>'), '差分のない差分の一覧と AI に渡す材料が「差分はない」にならない');

  const noArgs = spawnSync(process.execPath, [script], { encoding: 'utf8' });
  check(noArgs.status === 2, '引数がないときの終了コードが 2 でない');
  check(run([]).status === 2, '--request がないときの終了コードが 2 でない');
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
