#!/usr/bin/env node
// 目的: check-extracted-rules.mjs が、決まりの取り出しの結果の JSON の選択肢、空の欄、引用の有無、重さの食い違い、「決まらない」、トークンの定義と Overview の文の形と引用、1 行でない欄を見つけ、合う結果で終了コード 0 を返すことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の check-extracted-rules.mjs、step-json.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AJV_SKIP } from './ajv-skip.mjs';
import { ruleDocumentJson } from './step-json.mjs';
import { problems, coverage } from '../check-extracted-rules.mjs';

const S = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'check-extracted-rules.mjs');
const D = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'test-check-extracted-'));
after(() => fs.rmSync(D, { recursive: true, force: true }));

const doc = {
  texts: [{ file: 'button.md', text: '# ボタン\n\n- 主ボタンは、原則として 1 画面に 1 つとします。\n- 本文のテキストには、Ink-900 を使用します。\n' }],
  sentences: [{ file: 'button.md', line: 3, text: '- 主ボタンは、原則として 1 画面に 1 つとします。', weight: 'できれば直す', words: ['原則'] }],
};
const rule = (o = {}) => ({ 置く節: 'Components', 規則の文: '主ボタンは、1 つの画面に 1 つとする', 引用: '主ボタンは、原則として 1 画面に 1 つとします。', 重さ: 'できれば直す', 確かめる場所: '画面', 合格の例: '主ボタン 1 つの画面', 違反の例: '主ボタンが 3 つの画面', トークン: [], ...o });
const ok = { 規則: [rule(), rule({ 置く節: 'Colors', 引用: '本文のテキストには、Ink-900 を使用します。', 重さ: '直す', 確かめる場所: 'コード' })], 入れなかった決まり: [], 食い違う決まりの組: [], トークンの定義: [], 'Overview の文': [] };

test('合う結果は、外れた箇所が 0 件', () => {
  assert.deepEqual(problems(ok, doc), []);
});

test('すべての候補が、規則か入れなかった決まりか決まりでない文にないと外れる', () => {
  const c = (番号, text, weight = '') => ({ 番号, file: 'button.md', line: 番号, text, weight });
  const d = { ...doc, candidates: [c(1, '主ボタンは、原則として 1 画面に 1 つとします。', 'できれば直す'), c(2, '本文のテキストには、Ink-900 を使用します。'), c(3, '権限のない操作は画面仕様に明記する。'), c(4, 'このページは色の説明です。')] };
  const make = (extra = {}) => ({ 規則: [rule({ 番号: [1] }), rule({ 置く節: 'Colors', 引用: '本文のテキストには、Ink-900 を使用します。', 重さ: '直す', 確かめる場所: 'コード', 番号: [2] })], 入れなかった決まり: [{ 引用: '権限のない操作は画面仕様に明記する。', 理由: 'x', 番号: [3] }], 食い違う決まりの組: [], 決まりでない: [{ 番号: 4, 理由: '背景・由来' }], ...extra });
  assert.deepEqual(coverage(make(), d), []);
  assert.match(coverage(make({ 入れなかった決まり: [] }), d).join(), /どの欄にもない番号が 1 件ある\(3\)/);
  assert.match(coverage(make({ 決まりでない: [{ 番号: 4, 理由: '不要' }] }), d).join(), /理由「不要」/);
  assert.match(coverage(make({ 規則: [], 決まりでない: [{ 番号: 4, 理由: '例' }, { 番号: 1, 理由: '例' }, { 番号: 2, 理由: '例' }] }), d).join(), /強さの語を持つ/);
  assert.match(coverage(make({ 決まりでない: [{ 番号: 4, 理由: '例' }, { 番号: 9, 理由: '例' }] }), d).join(), /ない番号 9/);
  assert.match(coverage(make({ 入れなかった決まり: [{ 引用: '権限のない操作は画面仕様に明記する。', 理由: 'x', 番号: [3, 4] }], 決まりでない: [] }), d).join(), /番号 4 の文が、引用にも追加の引用にもない/);
  assert.deepEqual(coverage(make({ 入れなかった決まり: [{ 引用: '権限のない操作は画面仕様に明記する。', 追加の引用: ['このページは色の説明です。'], 理由: 'x', 番号: [3, 4] }], 決まりでない: [] }), d), []);
});

test('規則 1 件が 2 文を持つと外れ、採らなかった側の文は持てる', () => {
  const c = (番号, text) => ({ 番号, file: 'a.md', line: 番号, text, weight: '' });
  const d = { candidates: [c(1, '主の色は青とする。'), c(2, '主の色は赤とする。')] };
  const make = (組) => ({ 規則: [rule({ 引用: '主の色は青とする。', 追加の引用: ['主の色は赤とする。'], 番号: [1, 2] })], 入れなかった決まり: [], 食い違う決まりの組: 組, 決まりでない: [] });
  assert.match(coverage(make([]), d).join(), /規則 1 が 2 文を持つ/);
  assert.deepEqual(coverage(make([{ 勧める側の引用: '主の色は青とする。', 採らなかった側の引用: '主の色は赤とする。', 理由: 'x' }]), d), []);
});

test('選択肢にない値と「決まらない」と空の欄を見つける', () => {
  const p = problems({ ...ok, 規則: [rule({ 置く節: 'Colours', 確かめる場所: '決まらない', 違反の例: '' })] }, doc);
  assert.equal(p.length, 3);
});

test('本文にない引用と、強さの語で決まる重さと違う重さを見つける', () => {
  assert.equal(problems({ ...ok, 規則: [rule({ 引用: 'ない文。' })] }, doc).length, 2);
  assert.equal(problems({ ...ok, 規則: [rule({ 重さ: '直す' })] }, doc).length, 1);
});

test('外れたときは終了コード 1 と中止の 2 行、読めないときは 2', { skip: AJV_SKIP }, () => {
  const r = path.join(D, 'rules-1.json');
  const d = path.join(D, 'rule-1.json');
  // 決まりの対象は、元の文から決まらず、人も書き入れなかったときに空になるので、空の値も通す。
  const full = (o) => rule({ 決まりの対象: '', 例文の出どころ: '実行者が書いた', 番号: [1], ...o });
  const write = (規則) => fs.writeFileSync(r, JSON.stringify({ ...ok, 規則, 決まりでない: [] }));
  fs.writeFileSync(d, JSON.stringify(ruleDocumentJson({ ...doc, candidates: [{ 番号: 1, file: 'button.md', line: 3, text: doc.sentences[0].text, weight: 'できれば直す', 見出し: ['ボタン'], 表: false, 章の見出し: 'ボタン', 決まりの対象: '' }] })));
  write([full()]);
  const good = spawnSync(process.execPath, [S, r, d], { encoding: 'utf8' });
  assert.equal(good.status, 0, good.stderr);
  write([full({ 重さ: '決まらない' })]);
  const bad = spawnSync(process.execPath, [S, r, d], { encoding: 'utf8' });
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /^理由: .*\nユーザーが次にすること: /);
  assert.equal(spawnSync(process.execPath, [S, path.join(D, 'none.json'), d]).status, 2);
});

test('引用は、HTML のタグと文字の参照、リンクの記法、改行の違いを外して照らす', () => {
  const html = { texts: [{ file: 'https://example.com/rule/', text: '<p>ボタンは<strong>原則として</strong>\n1 つ &amp; 青にする。<a href="x">詳しく</a></p>' }], sentences: [] };
  const r = { 規則: [rule({ 引用: 'ボタンは原則として 1 つ & 青にする。詳しく', 重さ: '直す' })], 入れなかった決まり: [], 食い違う決まりの組: [], トークンの定義: [], 'Overview の文': [] };
  assert.deepEqual(problems(r, html), []);
  const md = { texts: [{ file: 'a.md', text: '- 色は[色の決まり](color.md)の\n  とおりにする。' }], sentences: [] };
  assert.deepEqual(problems({ 規則: [rule({ 引用: '色は色の決まりのとおりにする。', 重さ: '直す' })], 入れなかった決まり: [], 食い違う決まりの組: [], トークンの定義: [], 'Overview の文': [] }, md), []);
});

test('名前の参照と数の参照を戻し、表にない名前の参照は 1 字か 2 字に当てる', () => {
  const html = { texts: [{ file: 'https://example.com/rule/', text: '<p>押す場所は 44&times;44 CSS px、44&#215;44、44&#xD7;44 以上にし、&Aring;の文字と&fjlig;も使う。</p>' }], sentences: [] };
  const q = '押す場所は 44×44 CSS px、44×44、44×44 以上にし、Åの文字とfjも使う。';
  assert.deepEqual(problems({ 規則: [rule({ 引用: q, 重さ: '直す' })], 入れなかった決まり: [], 食い違う決まりの組: [], トークンの定義: [], 'Overview の文': [] }, html), []);
});

test('単独の * と _ の強調の記号を外して比べる', () => {
  const md = { texts: [{ file: 'a.md', text: '- 本文は *必ず* 黒にし、_原則_ として太字にしない。' }], sentences: [] };
  assert.deepEqual(problems({ 規則: [rule({ 引用: '本文は 必ず 黒にし、原則 として太字にしない。', 重さ: '直す' })], 入れなかった決まり: [], 食い違う決まりの組: [], トークンの定義: [], 'Overview の文': [] }, md), []);
});

test('タグを消すのは 1 行の中で閉じるものだけで、< だけを持つ文は、次の行の > までを消さない', () => {
  const md = { texts: [{ file: 'a.md', text: '- 幅が 320px < 画面の幅のとき、余白を 16px にする。\n- 見出しは 24px > 本文にする。' }], sentences: [] };
  assert.deepEqual(problems({ 規則: [rule({ 引用: '幅が 320px < 画面の幅のとき、余白を 16px にする。', 重さ: '直す' })], 入れなかった決まり: [], 食い違う決まりの組: [], トークンの定義: [], 'Overview の文': [] }, md), []);
});

test('図や画像だけの決まりの引用(図「<説明>」(<ファイル>)の形)は、alt が空でも本文と照らさない', () => {
  const md = { texts: [{ file: 'a.md', text: '![](button-layout.png)\n' }], sentences: [] };
  const r = { 規則: [rule({ 引用: '図「ボタンの並びの良い例と悪い例」(button-layout.png)', 重さ: '直す' }), rule({ 引用: '図「」(button-layout.png)', 重さ: '直す' })], 入れなかった決まり: [], 食い違う決まりの組: [], トークンの定義: [], 'Overview の文': [] };
  assert.deepEqual(problems(r, md), []);
});

test('属性の途中で改行したタグも消し、< だけを持つ文は消さない', () => {
  const html = { texts: [{ file: 'https://example.com/rule/', text: '<p>ボタンは<a\n  href="/x">リンク</a>を必ず置く。</p>\n<p>幅が 320px < 画面の幅のとき、余白を 16px にする。</p>\n<p>見出しは 24px > 本文にする。</p>' }], sentences: [] };
  const r = { 規則: [rule({ 引用: 'ボタンはリンクを必ず置く。', 重さ: '直す' }), rule({ 引用: '幅が 320px < 画面の幅のとき、余白を 16px にする。', 重さ: '直す' })], 入れなかった決まり: [], 食い違う決まりの組: [], トークンの定義: [], 'Overview の文': [] };
  assert.deepEqual(problems(r, html), []);
});

test('参照の形のリンク、エスケープ、2 行にまたがるタグの違いを照らさない', () => {
  const md = { texts: [{ file: 'a.md', text: '- 色は[基準][wcag]に合わせる。\n- 余白は 8px\\*n にする。\n\n[wcag]: https://example.com/wcag\n' }], sentences: [] };
  const r = { 規則: [rule({ 引用: '色は基準に合わせる。', 重さ: '直す' }), rule({ 引用: '余白は 8px*n にする。', 重さ: '直す' })], 入れなかった決まり: [], 食い違う決まりの組: [], トークンの定義: [], 'Overview の文': [] };
  assert.deepEqual(problems(r, md), []);
  const html = { texts: [{ file: 'https://example.com/rule/', text: '<p>本文は<span\n class="x"\n>黒</span>にする。</p>' }], sentences: [] };
  assert.deepEqual(problems({ 規則: [rule({ 引用: '本文は黒にする。', 重さ: '直す' })], 入れなかった決まり: [], 食い違う決まりの組: [], トークンの定義: [], 'Overview の文': [] }, html), []);
});

test('照らし方を緩めても、本文にない引用は外れる', () => {
  const md = { texts: [{ file: 'a.md', text: '- 本文は黒にする。\n' }], sentences: [] };
  assert.equal(problems({ 規則: [rule({ 引用: '本文は白にする。', 重さ: '直す' })], 入れなかった決まり: [], 食い違う決まりの組: [], トークンの定義: [], 'Overview の文': [] }, md).length, 1);
});

test('画像の説明の文(Markdown の画像の記法と img の alt)から写した引用と、地の文の a<b … > の引用を照らす', () => {
  const pass = (text, q) => assert.deepEqual(problems({ 規則: [rule({ 引用: q, 重さ: '直す' })], 入れなかった決まり: [], 食い違う決まりの組: [], トークンの定義: [], 'Overview の文': [] }, { texts: [{ file: 'a.md', text }], sentences: [] }), []);
  pass('![ボタンの並びの良い例と悪い例](button-layout.png)', 'ボタンの並びの良い例と悪い例');
  pass('<p><img src="b.png" alt="ボタンの並び"></p>', 'ボタンの並び');
  pass('<p><img src="b.png" alt=""></p>', '<img src="b.png" alt="">');
  pass('![](b.png)', '![](b.png)');
  pass('- 幅は a<b となるように置き、c>d のときは詰める。', '幅は a<b となるように置き、c>d のときは詰める。');
});

test('短い強さの語の行は、それを文字の一部に持つ長い引用の重さに当てない', () => {
  const d = { texts: [{ file: 'a.md', text: '- **Do**\n- Documents should use 8px spacing.\n' }], sentences: [{ file: 'a.md', line: 1, text: '- **Do**', weight: '直す', words: ['Do'] }, { file: 'a.md', line: 2, text: '- Documents should use 8px spacing.', weight: 'できれば直す', words: ['should'] }] };
  assert.deepEqual(problems({ 規則: [rule({ 引用: 'Documents should use 8px spacing.', 重さ: 'できれば直す' })], 入れなかった決まり: [], 食い違う決まりの組: [], トークンの定義: [], 'Overview の文': [] }, d), []);
});

test('同じ文が強さの語を持つ行と持たない行の両方にあるときは、どちらの重さでも通す', () => {
  const d = { texts: [{ file: 'a.md', text: '- 推奨: 余白は 8px にする。\n\n余白は 8px にする。\n' }], sentences: [{ file: 'a.md', line: 1, text: '- 推奨: 余白は 8px にする。', weight: 'できれば直す', words: ['推奨'] }] };
  const p = (w) => problems({ 規則: [rule({ 引用: '余白は 8px にする。', 重さ: w })], 入れなかった決まり: [], 食い違う決まりの組: [], トークンの定義: [], 'Overview の文': [] }, d);
  assert.deepEqual(p('直す'), []);
  assert.deepEqual(p('できれば直す'), []);
});

test('トークンの定義は、名前の形、重なり、値、本文にある引用を確かめ、規則のトークンは名前の形を確かめる', () => {
  const t = (o = {}) => ({ 名前: 'colors.text', 値: '#1A1A1C', 引用: '本文のテキストには、Ink-900 を使用します。', ...o });
  const run = (tokens) => problems({ ...ok, トークンの定義: tokens }, doc);
  assert.deepEqual(run([t()]), []);
  assert.match(run([t({ 名前: 'color.text' })]).join(), /トークンの名前の形でない/);
  assert.match(run([t(), t()]).join(), /名前 colors.text が重なっている/);
  assert.match(run([t({ 値: '' })]).join(), /「値」が、空か改行を持つ/);
  assert.match(run([t({ 引用: 'ない文。' })]).join(), /引用「ない文。」が、ルールの文書の本文にない/);
  assert.match(problems({ ...ok, 規則: [rule({ トークン: ['text'] })] }, doc).join(), /トークン "text" が、トークンの名前の形/);
  assert.deepEqual(problems({ ...ok, 規則: [rule({ トークン: ['components.button-primary.backgroundColor', 'typography.body-md.fontSize'] })] }, doc), []);
});

test('Overview の文は、3 件までで、本文にある引用だけを持つ', () => {
  const o = (引用) => ({ 引用 });
  assert.deepEqual(problems({ ...ok, 'Overview の文': [o('主ボタンは、原則として 1 画面に 1 つとします。')] }, doc), []);
  assert.match(problems({ ...ok, 'Overview の文': [o('ない文。')] }, doc).join(), /Overview の文 1 の引用「ない文。」が、ルールの文書の本文にない/);
  const many = Array(4).fill(o('主ボタンは、原則として 1 画面に 1 つとします。'));
  assert.match(problems({ ...ok, 'Overview の文': many }, doc).join(), /4 件ある\(3 件までにする\)/);
});

test('規則の文、引用、例が改行を持つと外れる(決定の記録の 1 行に書けないため)', () => {
  assert.match(problems({ ...ok, 規則: [rule({ 合格の例: 'a\nb' })] }, doc).join(), /「合格の例」が改行を持つ/);
});

test('欄「トークンの定義」と「Overview の文」がないと外れる', () => {
  const { トークンの定義, ...rest } = ok;
  assert.match(problems(rest, doc).join(), /欄「トークンの定義」が配列でない/);
});

test('リンク越しに実行しても、外れを見つけて終了コード 1 になる', () => {
  fs.symlinkSync(path.dirname(S), path.join(D, 'link'));
  fs.writeFileSync(path.join(D, 'link-bad.json'), JSON.stringify({ ...ok, 規則: [rule({ 規則の文: '' })] }));
  fs.writeFileSync(path.join(D, 'link-doc.json'), JSON.stringify(doc));
  const r = spawnSync(process.execPath, [path.join(D, 'link', path.basename(S)), path.join(D, 'link-bad.json'), path.join(D, 'link-doc.json')], { encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^理由: 決まりの取り出しの結果が、決めた形と合わない/);
});
