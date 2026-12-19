#!/usr/bin/env node
// render-html.js のテスト。原文の切り出しと見せ方、4 つの画面とその順、まとめの結論と重い順の上位と点検した設計書、同じ文の場所のファイルのパス、画面の文のファイル名、折り返しとカードの形、0 件の観点の案内、ファイルの名前、形が違う JSON での失敗を確かめる。
// 使い方: node render-html.test.js(終了コード 0 はすべて合格、1 は不合格あり)
'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { extractQuote, statementLines, parseLines, topOf, verdictOf, shortPaths, quoteHtml } = require('../render-html.js');

const SCRIPT = path.join(__dirname, '..', 'render-html.js');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir() || '/tmp', 'render-html-test-'));
let failed = 0;
function t(name, fn) {
  try { fn(); process.stdout.write('合格: ' + name + '\n'); } catch (e) { failed++; process.stdout.write('不合格: ' + name + '(' + e.message + ')\n'); }
}
const run = (json, cwd) => spawnSync(process.execPath, [SCRIPT, json, 'out'], { cwd, encoding: 'utf8' });

const DOC = ['# 架空の設計書', '', '## 3. 処理', '- 社員が申請する。上長が承認する。', '金額が大きいときは、', '部長も承認する。', '| No. | 区画 | 年度 |', '|---|---|---|', '| 1 | 東 | 申請の年度とする。 |'].join('\n');
fs.writeFileSync(path.join(tmp, 'doc.md'), DOC); fs.mkdirSync(path.join(tmp, 'out'));

try {
  t('箇条書きの記号を除き、2 つ目の文を切り出す', () => assert.strictEqual(extractQuote(DOC, 4, null, 2), '上長が承認する。'));
  t('2 行にわたる文を、改行を除いてつなぐ', () => assert.strictEqual(extractQuote(DOC, 5, 6, 1), '金額が大きいときは、部長も承認する。'));
  t('表の行は、行の全体を切り出す', () => assert.strictEqual(extractQuote(DOC, 9, null, 1), '| 1 | 東 | 申請の年度とする。 |'));
  t('括弧とかぎ括弧の中の句点で、文を区切らない', () => assert.strictEqual(extractQuote('上限は 20 件とする(暫定。別の検討を待つ)。「締め日。」を守る。', 1, null, 2), '「締め日。」を守る。'));
  t('記載の行は、空の行、見出し、表の区切りの行を除いた行とする', () => assert.deepStrictEqual([...statementLines(DOC)], [4, 5, 6, 7, 9]));
  t('行の番号の範囲を、番号の集まりにする', () => { assert.deepStrictEqual([...parseLines('3-5,8')], [3, 4, 5, 8]); assert.strictEqual(parseLines('3 から 5'), null); });
  t('ない行と、ない文は、null を返す', () => { assert.strictEqual(extractQuote(DOC, 99, null, 1), null); assert.strictEqual(extractQuote(DOC, 4, null, 3), null); });
  t('重い順は、矛盾、不足、曖昧、推測依存の順で、上から 5 件とする', () => assert.deepStrictEqual(topOf(['推測依存', '曖昧', '不足', '矛盾', '曖昧', '不足', '矛盾'].map(c => ({ category: c }))), [3, 6, 2, 5, 1]));
  t('画面の文では、フルパスをファイル名にし、ファイル名が同じファイルはフルパスのままにする', () => { assert.strictEqual(shortPaths('/w/docs/部品A.md の 57 行目と /w/docs/部品B.md の 3 行目', ['/w/docs/部品A.md', '/w/docs/部品B.md']), '部品A.md の 57 行目と 部品B.md の 3 行目'); assert.strictEqual(shortPaths('/w/a/x.md と /w/b/x.md', ['/w/a/x.md', '/w/b/x.md']), '/w/a/x.md と /w/b/x.md'); });
  t('表の行の原文は、「|」を区切りの記号にし、「`」を出さない', () => { assert.strictEqual(quoteHtml('| 1 | `東` | 年度 |'), '1<span class="sep">｜</span>東<span class="sep">｜</span>年度'); assert.strictEqual(quoteHtml('`ok` を返す。'), 'ok を返す。'); });
  t('指摘が 0 件のときだけ「渡せる」とする', () => { assert.strictEqual(verdictOf(0), '渡せる'); assert.strictEqual(verdictOf(3), '渡せない(指摘が 3 件ある)'); });

  const data = {
    stage: '基本設計', targets: ['doc.md'], upstreams: [], checked: [{ file: 'doc.md', count: 5, lines: '4-7,9' }],
    items: [{ name: '機能', mark: '△', missing: '画面の操作(入るはずの章は、' + path.join(tmp, 'doc.md') + ' の「3. 処理」)', places: 'doc.md の「3. 処理」の 4 行目' }],
    findings: [
      { file: 'doc.md', heading: '3. 処理', line: 5, endLine: 6, sentence: 1, otherLines: [9], category: '曖昧', viewpoint: '境界値', problem: '「大きい」が 1 通りに読めない(10 万円以上か、より多いか)。そのため、承認の分かれ目の実装と、境目の金額のテストの期待結果が 1 通りに決まらない。', guess: '金額の境目を AI が決める。', fix: '金額と「以上」かを書く。' },
      { file: 'doc.md', heading: '設計書の全体', line: null, category: '不足', viewpoint: '条件の網羅性', problem: '異常とする条件がどこにも書かれていない。そのため、異常のときの処理の実装と、異常のテストの期待結果が 1 通りに決まらない。', guess: '異常の条件を AI が決める。', fix: '章「例外・異常系」を追加する。' },
    ],
  };
  fs.writeFileSync(path.join(tmp, 'r.json'), JSON.stringify(data));
  const r = run('r.json', tmp);
  t('終了コード 0 で、出力先のフォルダに、日時を付けた名前の HTML を書く', () => {
    assert.strictEqual(r.status, 0, r.stderr);
    assert.match(r.stdout, /^書いた: out[\/\\]AIへの入力の点検の結果-\d{8}-\d{6}\.html\(指摘 2 件\)/);
  });
  const out = fs.readdirSync(path.join(tmp, 'out')).find(f => /\.html$/.test(f));
  const html = out ? fs.readFileSync(path.join(tmp, 'out', out), 'utf8') : '';
  t('4 つの画面の題を、まとめ、工程の項目の有無、指摘の一覧、点検の条件の順に持つ', () => { const at = ['1. まとめ', '2. 工程の項目の有無', '3. 指摘の一覧', '4. 点検の条件'].map(s => html.indexOf('<h2>' + s + '</h2>')); assert.ok(at.every(n => n >= 0), String(at)); assert.deepStrictEqual([...at].sort((a, b) => a - b), at); });
  t('観点のボタンを、「3. 指摘の一覧」のボタンのすぐ下に置く', () => assert.ok(html.includes('3. 指摘の一覧</button><button type="button" class="vpt" aria-expanded="false" aria-controls="vps">観点で絞る(18)</button><div class="vps" id="vps">')));
  t('まとめに、「渡せない」と、重い順の上位(不足、曖昧の順)を置く', () => { assert.ok(html.includes('<strong id="verdict">渡せない(指摘が 2 件ある)</strong>(上流の設計書と要件がないので、設計書の間の矛盾と追跡可能性は判定できない)')); assert.deepStrictEqual([...html.matchAll(/<tr class="top" [^>]*data-i="(\d+)"/g)].map(x => x[1]), ['1', '0']); });
  t('同じ文のほかの行の場所に、ファイルのパスを付ける', () => assert.ok(html.includes('doc.md の「3. 処理」の 5 行目(同じ文: doc.md の 9 行目)')));
  t('工程の項目の「足りない要素」の欄も、フルパスでなくファイル名で出す', () => assert.ok(html.includes('<td>画面の操作(入るはずの章は、doc.md の「3. 処理」)</td>')));
  t('分類のラベルと「<数> 行目」を折り返さず、表に最小の幅を持たせない', () => { assert.ok(html.includes('.cat,.nw{white-space:nowrap}')); assert.ok(html.includes('<span class="nw">5 行目</span>')); assert.doesNotMatch(html, /\.t-(finds|items|top|cond|sum)\{min-width/); });
  t('幅 719px 以下では、観点のメニューを畳み、押すと開く', () => { assert.ok(html.includes('.vps{display:none}.vps.open{display:flex}')); assert.ok(html.includes("V.classList.toggle('open',o)")); });
  t('幅 719px 以下では、表の行をカードにし、セルの前に列の名前を出す', () => assert.ok(html.includes('.t-finds td:nth-child(4)::before{content:"AI が読むときの問題"}')));
  t('まとめに、点検した設計書の本数と、ファイル名ごとの指摘の件数を出す', () => { assert.ok(html.includes('<h3>点検した設計書(1 本)</h3>')); assert.ok(html.includes('<td>doc.md</td><td class="n">2</td>')); });
  t('明るい表示と暗い表示の切り替えの JS を <head> の中に持つ', () => assert.ok(html.slice(0, html.indexOf('</head>')).includes("localStorage.getItem('so-theme')")));
  t('0 件の観点を押したときの案内の要素を持つ',() => assert.ok(html.includes('<p class="empty" id="empty" hidden></p>')));
  t('原文の欄に、切り出した文と「なし(書かれていない)」を置く', () => {
    assert.ok(html.includes('<td class="q" data-i="0">金額が大きいときは、部長も承認する。</td>'));
    assert.ok(html.includes('<td class="q" data-i="1">なし(書かれていない)</td>'));
  });
  t('上流がないときは、観点「追跡可能性」の件数を「判定できない」と出す', () => assert.ok(html.includes('data-vp="追跡可能性" data-label="不足(追跡可能性)" data-count="判定できない"')));
  t('まとめの件数と合計を持つ', () => { assert.ok(html.includes('<td class="n" data-c="曖昧">1</td>')); assert.ok(html.includes('<td class="n" data-c="合計">2</td>')); });

  fs.writeFileSync(path.join(tmp, 'bad.json'), JSON.stringify(Object.assign({}, data, { findings: [Object.assign({}, data.findings[0], { line: 99, endLine: null })] })));
  t('原文を切り出せないときは、終了コード 2 で「失敗:」を出す', () => { const b = run('bad.json', tmp); assert.strictEqual(b.status, 2); assert.match(b.stderr, /^失敗: /); });
  t('引数がないときは、終了コード 2', () => assert.strictEqual(spawnSync(process.execPath, [SCRIPT], { encoding: 'utf8' }).status, 2));
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
