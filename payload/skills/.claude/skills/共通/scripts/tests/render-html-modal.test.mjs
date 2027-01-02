#!/usr/bin/env node
// 目的: render-html.js が書いたテスト仕様書の、モーダルの形(上に貼り付くヘッダーの帯、横幅いっぱいの見出し、端と欄の名前の列の幅が揃う 3 つの表、期待結果の分け方)と、実施した環境の出し方と、実行前の行の空欄を、ブラウザで開いて確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 見本の JSON(このフォルダの 見本の JSON/ か black-box-samples/ の *.json)、../render-html.js、../shared/まとめ.sql/テストケース.sql、./visual-check.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わるときに消す)
// 終了コード: 0 はすべて合格か、ブラウザを起動できないので飛ばした(飛ばしたことは標準出力に「飛ばした」と出す)。0 でないときは不合格がある
// 流し方: node --test scripts/tests/render-html-modal.test.mjs(ブラウザの起動はサンドボックスの外で行う。NODE_PATH に playwright-core の置き場、PLAYWRIGHT_BROWSERS_PATH にブラウザの置き場を入れる)
// このファイルは、designing-black-box-test-cases と automating-e2e-test-execution の scripts/tests に、同じ字で置く
import '../../../共通/scripts/tests/テストの準備.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import { launch, loadPlaywright } from './visual-check.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const skill = path.join(here, '..', '..');
const { validate: validateRules, assignIdentities } = createRequire(import.meta.url)('./テストケースの確かめ.js');
// 見本を書き換えた JSON でも、識別の食い違いでなく、書き換えた中身だけを見るため、識別を作り直してから確かめる
const fresh = (o) => { const c = JSON.parse(JSON.stringify(o)); if (Array.isArray(c['テストケース'])) { const ids = assignIdentities(c['テストケース'], 'テストケース'); c['テストケース'].forEach((t, i) => { t['識別'] = ids[i]; }); } return c; };
const validate = (o) => { const c = JSON.parse(JSON.stringify(o)); if (Array.isArray(c['テストケース'])) { const ids = assignIdentities(c['テストケース'], 'テストケース'); c['テストケース'].forEach((t, i) => { t['識別'] = ids[i]; }); } return validateRules(c); };
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'render-modal-'));
const pw = loadPlaywright();
let browser = null;
let why = pw ? '' : 'Playwright がない(NODE_PATH に playwright-core の置き場を入れる)';
if (pw) { try { browser = await launch(pw); } catch (e) { why = 'ブラウザを起動できない(' + e.message + ')'; } }
const skip = browser ? false : '飛ばした: ' + why;
if (skip) console.log(skip);
test.after(async () => { if (browser) await browser.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

const LONG_TARGET = '画面：会員の一覧の項目「生年月日(開始)」と「生年月日(終了)」の入力チェックと並び替えの確かめ';
const NOT_RUN = { 結果: '実行前', 実際の結果: [], 判定: '', 実施日: '', 実施者: '', 実施した環境: '', 証跡: [], 保留の理由: '', 修正の提案: [] };
const SAMPLE_DIR = ['見本の JSON', 'black-box-samples'].map((d) => path.join(here, d)).find((d) => fs.existsSync(d));
const samples = fs.readdirSync(SAMPLE_DIR).filter((n) => n.endsWith('.json')).map((n) => path.join(SAMPLE_DIR, n))
  .map((p) => { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) { return null; } }).filter((d) => d && validate(d).length === 0);
// 結果入りの見本(実施した環境が空でない行を持つ)を元にする
const base = samples.find((d) => d.テストケース.some((c) => c.結果.実施した環境));
const clone = (o) => JSON.parse(JSON.stringify(o));
// 長い対象を持つ、先頭の行を実行前にし、2 行目に「chromium 120.0 / e2e 1.2.3」の環境を持たせた見本
function longTargetDoc() {
  const d = clone(base);
  d.テストケース[0].対象 = LONG_TARGET;
  d.テストケース[0].結果 = clone(NOT_RUN);
  d.テストケース.slice(1).forEach((c) => { if (c.結果.結果 !== '実行前') c.結果.実施した環境 = 'chromium 120.0 / e2e 1.2.3'; });
  assert.deepEqual(validate(d), []);
  return d;
}
let n = 0;
const render = (doc) => {
  const j = path.join(tmp, 'in' + ++n + '.json'), h = path.join(tmp, 'out' + n + '.html');
  fs.writeFileSync(j, JSON.stringify(fresh(doc)));
  const r = spawnSync(process.execPath, [path.join(here, '..', '../../共通/scripts/shared/HTMLを作る.mjs'), path.join(here, '..', 'shared/テスト仕様書/画面.json'), j, h], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return { html: fs.readFileSync(h, 'utf8'), url: pathToFileURL(h).href };
};

test('結果入りの見本が、1 つ以上ある', () => { assert.ok(base); });

// 架空の期待結果。手順 1 は名前が 5 つ続く文と、続く文の 2 文。手順 2 は名前が 3 つだけ続く文。手順 3 は名前を持たない 2 文
const EXP = [
  '「得意先コード」「得意先名」「担当者」「締め日」「支払日」が、すべて空になっている。画面の上に「保存しました。」と出る。',
  '「件名」、「本文」、「宛先」が入っている。',
  '一覧に 3 行が出る。合計の欄に 0 円と出る。',
];
// 長い対象を持ち、手順を 15 個にし、手順 1〜3 に EXP の期待結果を持たせた見本(中身を下へ動かせるように)
function manyStepsDoc() {
  const d = longTargetDoc();
  const c = d.テストケース[0];
  c.手順 = EXP.map((e, i) => ({ 手順: '架空の操作 ' + (i + 1) + ' を行う。', 期待結果: e }));
  for (let i = 4; i <= 15; i++) c.手順.push({ 手順: '架空の操作 ' + i + ' を行う。', 期待結果: '架空の結果 ' + i + ' が出る。' });
  assert.deepEqual(validate(d), []);
  return d;
}
// 見える字から、「」と、空白と、「、」を除いた字(分けたあとと元の期待結果を比べるため)
const bare = (s) => s.replace(/[「」、\s]/g, '');

for (const w of [1280, 375]) {
  test('幅 ' + w + 'px: 帯に ID と工程と操作のボタンを置き、見出しは帯の下で横幅いっぱい、中身を下へ動かしても帯が残り、横にはみ出さず、実行前の行の実施日と実施者とブラウザが空', { skip }, async () => {
    const d = manyStepsDoc();
    const { url } = render(d);
    const ctx = await browser.newContext({ viewport: { width: w, height: 600 } });
    const page = await ctx.newPage();
    await page.goto(url);
    await page.evaluate((id) => { location.hash = id; }, d.テストケース[0].ID);
    await page.waitForTimeout(50);
    const m = await page.evaluate(() => {
      const q = (s) => document.querySelector('#mbody ' + s);
      const r = (e) => e.getBoundingClientRect();
      const body = document.getElementById('mbody'), bs = getComputedStyle(body);
      const inner = body.clientWidth - parseFloat(bs.paddingLeft) - parseFloat(bs.paddingRight);
      const band = q('.mtop'), title = q('.m-title');
      const lines = ['.m-result', '.m-date', '.m-who', '.m-env'].map((k) => { const e = q(k); return { k, h: r(e).height, lh: parseFloat(getComputedStyle(e).lineHeight) || 24, text: e.textContent.trim() }; });
      // 帯の中の要素(ID、工程、ボタン、件数)が、互いに重ならないか
      const parts = [...band.querySelectorAll('.m-id, .m-stage, button, .pos')].map(r);
      const overlap = parts.some((a, i) => parts.some((b, j) => j > i && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1));
      const titleW = r(title).width, titleBelow = r(title).top >= r(band).bottom - 1;
      body.scrollTop = body.scrollHeight;
      return { inner, titleW, titleBelow, bandText: band.textContent, tools: band.querySelectorAll('button').length, lines, overlap,
        scrolled: body.scrollTop, bandTop: r(band).top, bodyTop: r(body).top, bandH: r(band).height, dlgOver: body.scrollWidth - body.clientWidth };
    });
    assert.ok(m.titleBelow, '見出しは、帯の下にある(ボタンと同じ段にない)');
    assert.ok(m.titleW >= m.inner - 1, '見出しの幅 ' + m.titleW + ' が、モーダルの内側の幅 ' + m.inner + ' いっぱいでない');
    assert.ok(m.tools >= 3 && m.bandText.includes(d.テストケース[0].ID) && m.bandText.includes(d.工程), '帯に、ID と工程と、前へ、次へ、閉じるがある');
    assert.ok(!m.overlap, '帯の中の要素が重なる');
    for (const l of m.lines) assert.ok(l.h <= l.lh * 1.5, l.k + ' が 1 行で出ない(高さ ' + l.h + 'px)');
    assert.deepEqual(m.lines.filter((l) => l.k !== '.m-result').map((l) => l.text), ['', '', ''], '実行前の行の実施日、実施者、ブラウザは空');
    assert.ok(m.scrolled > 0, '中身が下へ動いた(動かないと、帯が残るかを確かめられない)');
    assert.ok(Math.abs(m.bandTop - m.bodyTop) <= 1 && m.bandH > 0, '中身を下へ動かしたあとも、帯がモーダルの上にある(帯の上端 ' + m.bandTop + '、モーダルの中身の上端 ' + m.bodyTop + ')');
    assert.ok(m.dlgOver <= 1, 'モーダルの中身が、横に ' + m.dlgOver + 'px はみ出す');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'ページが横にはみ出す');
    assert.equal(await page.evaluate(() => document.querySelectorAll('.tc-row .c-date, .tc-row .c-tester, .tc-row .c-method').length), 0, '一覧に、実施方法、実施日、実施者の列を書かない');
    // モーダルの本文に、実施日か実施者の「なし」がないことを確かめる
    assert.ok(!/実施(日|者)\s*なし/.test(await page.evaluate(() => document.querySelector('#mbody').innerText)), '「なし」と出さない');
    await ctx.close();
  });
}

test('幅 1280px: 上の欄の表、手順と期待結果の表、結果の記録の表の、左端と右端と、欄の名前の列(No. の列)の幅が揃う', { skip }, async () => {
  const d = manyStepsDoc();
  const { url } = render(d);
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  await page.goto(url);
  await page.evaluate((id) => { location.hash = id; }, d.テストケース[0].ID);
  await page.waitForTimeout(50);
  const t = await page.evaluate(() => ['table.mfields', 'table.steps', 'table.mrec'].map((s) => {
    const e = document.querySelector('#mbody ' + s), r = e.getBoundingClientRect();
    const first = e.querySelector('tbody tr > :first-child').getBoundingClientRect();
    return { s, left: Math.round(r.left), right: Math.round(r.right), key: Math.round(first.width) };
  }));
  // 結果の行の 4 つの値(結果の印、実施日、実施者、ブラウザ)は、同じ段に、同じ幅の 4 つの列で並ぶ
  const meta = await page.evaluate(() => [...document.querySelectorAll('#mbody .mmeta > div')].map((e) => { const r = e.getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left) }; }));
  await ctx.close();
  assert.equal(meta.length, 4, '結果の行の値は 4 つ');
  assert.ok(meta.every((m) => m.top < meta[0].bottom && meta[0].top < m.bottom), '結果の行の 4 つの値が、同じ段に並ばない');
  const gaps = meta.slice(1).map((m, i) => m.left - meta[i].left);
  assert.ok(gaps.every((g) => g > 0 && Math.abs(g - gaps[0]) <= 1), '結果の行の 4 つの値が、同じ幅の列に並ばない(左端の間 ' + gaps.join('、') + 'px)');
  assert.equal(t.length, 3);
  for (const x of t.slice(1)) {
    assert.ok(Math.abs(x.left - t[0].left) <= 1 && Math.abs(x.right - t[0].right) <= 1, x.s + ' の左端と右端(' + x.left + '〜' + x.right + ')が、上の欄の表(' + t[0].left + '〜' + t[0].right + ')と揃わない');
    assert.ok(Math.abs(x.key - t[0].key) <= 1, x.s + ' の 1 列目の幅 ' + x.key + ' が、上の欄の表の欄の名前の列の幅 ' + t[0].key + ' と揃わない');
  }
});

test('期待結果は、文ごとに 1 行にし、「」で囲んだ名前が 4 つ以上続く文だけを「次の <個数> 個」の行と名前の箇条書きに分け、字を変えない', () => {
  const d = manyStepsDoc();
  const { html } = render(d);
  // 先頭のテストケースの ID を小文字で持つ template を取り出す
  const tpl = html.match(new RegExp('<template id="[^"]*' + d.テストケース[0].ID.toLowerCase() + '"[^>]*>[\\s\\S]*?</template>'))[0];
  // 手順の表の各行の 3 列目(期待結果)の中身を取り出す
  const cells = [...tpl.match(/<table class="tbl steps">[\s\S]*?<\/table>/)[0].matchAll(/<tr><td class="mono dim">\d+<\/td><td>[\s\S]*?<\/td><td>([\s\S]*?)<\/td><\/tr>/g)].map((x) => x[1]);
  assert.equal(cells.length, 15, '手順の表は、手順と同じ 15 行');
  // タグを消し、&quot; などの 4 つの実体参照を元の字に戻して比べる
  const text = (s) => s.replace(/<[^>]+>/g, '').replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  // 期待結果の行ごとに、頭の文と名前の箇条書きを分けて取り出す
  const lines = (cell) => [...cell.matchAll(/<div class="exp-line[^"]*">([\s\S]*?)<\/div>/g)].map((x) => ({ head: text(x[1].replace(/<ul class="exp-names">[\s\S]*?<\/ul>/, '')), names: [...(x[1].match(/<ul class="exp-names">([\s\S]*?)<\/ul>/) || ['', ''])[1].matchAll(/<li>([\s\S]*?)<\/li>/g)].map((y) => text(y[1])), after: /^<div class="exp-line after-list">/.test(x[0]) }));
  // 手順 1: 「次の 5 個」の行と 5 つの箇条書き、そのあとの文は点線で区切った 2 行目
  const one = lines(cells[0]);
  assert.deepEqual(one.map((l) => l.head), ['次の 5 個が、すべて空になっている。', '画面の上に「保存しました。」と出る。']);
  assert.deepEqual(one[0].names, ['得意先コード', '得意先名', '担当者', '締め日', '支払日']);
  assert.deepEqual(one.map((l) => l.after), [false, true], '箇条書きのあとの文に、点線の区切りを付ける');
  // 手順 2: 3 つしか続かないので分けない。手順 3: 2 文なので 2 行
  assert.deepEqual(lines(cells[1]).map((l) => [l.head, l.names.length]), [[EXP[1], 0]]);
  assert.deepEqual(lines(cells[2]).map((l) => [l.head, l.names.length]), [['一覧に 3 行が出る。', 0], ['合計の欄に 0 円と出る。', 0]]);
  // 分けたあとの字をつなぐと、「次の <個数> 個」を名前に戻せば、元の期待結果と同じ字になる
  EXP.forEach((e, i) => {
    const joined = lines(cells[i]).map((l) => l.names.length ? l.head.replace('次の ' + l.names.length + ' 個', l.names.join('')) : l.head).join('');
    assert.equal(bare(joined), bare(e), '手順 ' + (i + 1) + ' の字が、元の期待結果と違う');
  });
});

test('帯の工程は札で出し、見出し「結果の記録」は、手順と期待結果の表のあと、結果の記録の表の上に置く', () => {
  const d = manyStepsDoc();
  const { html } = render(d);
  // 先頭のテストケースの ID を小文字で持つ template を取り出す
  const tpl = html.match(new RegExp('<template id="[^"]*' + d.テストケース[0].ID.toLowerCase() + '"[^>]*>[\\s\\S]*?</template>'))[0];
  // 帯の header の中に、工程の札があることを確かめる
  assert.ok(/<header class="mtop">[\s\S]*<span class="m-stage">/.test(tpl.match(/<header class="mtop">[\s\S]*?<\/header>/)[0]), '帯の中に工程の札がある');
  const head = tpl.indexOf('<h3>結果の記録</h3>');
  assert.ok(head > tpl.indexOf('<table class="tbl steps">') && head < tpl.indexOf('<table class="kv mrec">'), '見出し「結果の記録」の位置');
  // 工程の札の style が、1px の実線の枠を持つことを確かめる
  assert.ok(/<style>[\s\S]*\.m-stage\{[^}]*border:1px solid/.test(html), '工程の札は線で囲む');
});

test('実施した環境の 1 行は、集計の箱の下に出て、E2E のパッケージはモーダルの詳しい記録の中だけに出る', () => {
  const { html } = render(longTargetDoc());
  // 実施した環境の 1 行の字を取り出す
  const line = html.match(/<p class="note" data-env-line>([^<]*)<\/p>/);
  assert.ok(line, '環境の行がある');
  assert.equal(line[1], '実施した環境: chromium 120.0 / e2e 1.2.3');
  assert.ok(html.indexOf('data-env-line') > html.indexOf('消化率は、'), '数え方の説明の 1 行の下');
  assert.ok(html.indexOf('data-env-line') < html.indexOf('data-filter') || html.indexOf('data-env-line') < html.indexOf('class="filters"'), '絞り込みのボタンの上');
  // e2e の版を持つテストケースの template を選ぶ
  const tpl = html.match(/<template id="[^"]+-tc-\d+"[^>]*>[\s\S]*?<\/template>/g).find((t) => t.includes('e2e 1.2.3'));
  assert.ok(tpl, 'e2e の版は、モーダルの中にある');
  // 詳しい記録の外に版が出ていないかを見るため、details とタグを消す
  const outside = tpl.replace(/<details class="more">[\s\S]*?<\/details>/, '').replace(/<[^>]+>/g, '');
  assert.ok(!outside.includes('e2e 1.2.3'), '詳しい記録の外に、E2E のパッケージを出さない');
  assert.ok(tpl.includes('<dt>ブラウザ</dt>') && !tpl.includes('<dt>実施した環境</dt>'));
});

test('行によってブラウザが違うときは、「行ごとに違う」と出し、結果の入った行が無いときは、環境の行を出さない', () => {
  const d = longTargetDoc();
  const run = d.テストケース.filter((c) => c.結果.実施した環境);
  assert.ok(run.length >= 2, '見本に、結果の入った行が 2 行ある');
  run[1].結果.実施した環境 = 'firefox 121.0 / e2e 1.2.3';
  const { html } = render(d);
  // 環境が行ごとに違うときの 1 行が出ることを確かめる
  assert.match(html, /data-env-line>実施した環境: 行ごとに違う\(モーダルのブラウザの欄を見る\)<\/p>/);
  const none = clone(d);
  none.テストケース.forEach((c) => { c.結果 = clone(NOT_RUN); });
  const r = render(none);
  assert.ok(!r.html.includes('data-env-line'), '結果の入った行が無いときは出さない');
  // 結果のない HTML で、実施日と実施者の欄に「なし」がないことを確かめる
  assert.ok(!/実施(日|者)<\/dt><dd[^>]*>なし/.test(r.html), 'モーダルの実施日と実施者に「なし」を出さない');
});
