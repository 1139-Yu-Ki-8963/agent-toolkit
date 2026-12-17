#!/usr/bin/env node
// 目的: render-html.js が書いたテスト仕様書の、モーダルの頭の 3 段(題と道具、横幅いっぱいの対象、結果の札と実施日と実施者とブラウザ)と、実施した環境の出し方と、実行前の行の空欄を、ブラウザで開いて確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../../samples/*.json、../render-html.js、../check-test-cases-json.js、./visual-check.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わるときに消す)
// 終了コード: 0 はすべて合格か、ブラウザを起動できないので飛ばした(飛ばしたことは標準出力に「飛ばした」と出す)。0 でないときは不合格がある
// 流し方: node --test scripts/tests/render-html-modal.test.mjs(ブラウザの起動はサンドボックスの外で行う。NODE_PATH に playwright-core の置き場、PLAYWRIGHT_BROWSERS_PATH にブラウザの置き場を入れる)
// このファイルは、designing-black-box-test-cases と automating-e2e-test-execution の scripts/tests に、同じ字で置く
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
const { validate } = createRequire(import.meta.url)('../check-test-cases-json.js');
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
const samples = fs.readdirSync(path.join(here, 'black-box-samples')).filter((n) => n.endsWith('.json')).map((n) => path.join(here, 'black-box-samples', n))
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
  fs.writeFileSync(j, JSON.stringify(doc));
  const r = spawnSync(process.execPath, [path.join(here, '..', 'render-html.js'), j, h], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return { html: fs.readFileSync(h, 'utf8'), url: pathToFileURL(h).href };
};

test('結果入りの見本が、1 つ以上ある', () => { assert.ok(base); });

for (const w of [1280, 375]) {
  test('幅 ' + w + 'px: モーダルの 2 段目の対象が横幅いっぱい、3 段目の 4 つの値が 1 行、実行前の行の実施日と実施者とブラウザが空', { skip }, async () => {
    const d = longTargetDoc();
    const { url } = render(d);
    const ctx = await browser.newContext({ viewport: { width: w, height: 900 } });
    const page = await ctx.newPage();
    await page.goto(url);
    await page.evaluate((id) => { location.hash = id; }, d.テストケース[0].ID);
    await page.waitForTimeout(50);
    const m = await page.evaluate(() => {
      const q = (s) => document.querySelector('#mbody ' + s);
      const body = document.getElementById('mbody'), bs = getComputedStyle(body);
      const inner = body.clientWidth - parseFloat(bs.paddingLeft) - parseFloat(bs.paddingRight);
      const row = q('.mobj').getBoundingClientRect();
      const lines = ['.m-result', '.m-date', '.m-who', '.m-env'].map((k) => { const e = q(k); return { k, h: e.getBoundingClientRect().height, lh: parseFloat(getComputedStyle(e).lineHeight) || 24, text: e.textContent.trim() }; });
      const tools = q('.mtools');
      const top = q('.mtop').getBoundingClientRect(), mm = q('.mmeta').getBoundingClientRect(), obj = q('.mobj').getBoundingClientRect();
      return { inner, rowW: row.width, targetW: q('.m-target').getBoundingClientRect().width, lines, hasTools: !!tools && tools.querySelectorAll('button').length >= 3, order: top.bottom <= obj.top + 1 && obj.bottom <= mm.top + 1 };
    });
    assert.ok(m.rowW >= m.inner - 1, '対象の行の幅 ' + m.rowW + ' が、モーダルの内側の幅 ' + m.inner + ' いっぱいでない');
    assert.ok(m.targetW > m.inner * 0.5, '対象の値が、横幅の半分より狭い(' + m.targetW + 'px)');
    for (const l of m.lines) assert.ok(l.h <= l.lh * 1.5, l.k + ' が 1 行で出ない(高さ ' + l.h + 'px)');
    assert.ok(m.hasTools, '1 段目に、前へ、次へ、閉じるの道具がある');
    assert.ok(m.order, '1 段目、2 段目、3 段目の順に並ぶ');
    assert.deepEqual(m.lines.filter((l) => l.k !== '.m-result').map((l) => l.text), ['', '', ''], '実行前の行の実施日、実施者、ブラウザは空');
    assert.equal(await page.evaluate(() => document.querySelector('#mbody .m-env').closest('header').textContent.includes('実施した環境')), false, 'モーダルの頭に「実施した環境」の欄がない');
    // 一覧の、実行前の行の実施日と実施者の欄
    const cells = await page.evaluate((id) => { const r = document.querySelector('.tc-row[data-case$="' + id.toLowerCase() + '"]'); return [r.querySelector('.c-date').textContent.trim(), r.querySelector('.c-tester').textContent.trim()]; }, d.テストケース[0].ID);
    assert.deepEqual(cells, ['', ''], '一覧の実行前の行の実施日と実施者は空');
    assert.ok(!/実施(日|者)\s*なし/.test(await page.evaluate(() => document.querySelector('#mbody').innerText)), '「なし」と出さない');
    await ctx.close();
  });
}

test('実施した環境の 1 行は、集計の箱の下に出て、E2E の道具はモーダルの詳しい記録の中だけに出る', () => {
  const { html } = render(longTargetDoc());
  const line = html.match(/<p class="note" data-env-line>([^<]*)<\/p>/);
  assert.ok(line, '環境の行がある');
  assert.equal(line[1], '実施した環境: chromium 120.0 / e2e 1.2.3');
  assert.ok(html.indexOf('data-env-line') > html.indexOf('消化率は、'), '数え方の説明の 1 行の下');
  assert.ok(html.indexOf('data-env-line') < html.indexOf('data-filter') || html.indexOf('data-env-line') < html.indexOf('class="filters"'), '絞り込みのボタンの上');
  const tpl = html.match(/<template id="[^"]+-tc-\d+"[^>]*>[\s\S]*?<\/template>/g).find((t) => t.includes('e2e 1.2.3'));
  assert.ok(tpl, 'e2e の版は、モーダルの中にある');
  const outside = tpl.replace(/<details class="more">[\s\S]*?<\/details>/, '').replace(/<[^>]+>/g, '');
  assert.ok(!outside.includes('e2e 1.2.3'), '詳しい記録の外に、E2E の道具を出さない');
  assert.ok(tpl.includes('<dt>ブラウザ</dt>') && !tpl.includes('<dt>実施した環境</dt>'));
});

test('行によってブラウザが違うときは、「行ごとに違う」と出し、結果の入った行が無いときは、環境の行を出さない', () => {
  const d = longTargetDoc();
  const run = d.テストケース.filter((c) => c.結果.実施した環境);
  assert.ok(run.length >= 2, '見本に、結果の入った行が 2 行ある');
  run[1].結果.実施した環境 = 'firefox 121.0 / e2e 1.2.3';
  const { html } = render(d);
  assert.match(html, /data-env-line>実施した環境: 行ごとに違う\(モーダルのブラウザの欄を見る\)<\/p>/);
  const none = clone(d);
  none.テストケース.forEach((c) => { c.結果 = clone(NOT_RUN); });
  const r = render(none);
  assert.ok(!r.html.includes('data-env-line'), '結果の入った行が無いときは出さない');
  assert.ok(!/実施(日|者)<\/dt><dd[^>]*>なし/.test(r.html), 'モーダルの実施日と実施者に「なし」を出さない');
});
