#!/usr/bin/env node
// 目的: visual-check.mjs が、共通の見た目の決まりの違反(白い枠の外の見出し、枠の中の枠、コントラストの低い札、「-」だけの値、ファイルの場所、375px の横はみ出し)を見つけ、守っている HTML を通すことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 同じフォルダの visual-check.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わるときに消す)
// 終了コード: 0 はすべて合格か、ブラウザを起動できないので飛ばした(飛ばしたことは標準出力に「飛ばした」と出す)。0 でないときは不合格がある
// 流し方: node --test scripts/tests/visual-check.test.mjs(ブラウザの起動はサンドボックスの外で行う。NODE_PATH に playwright-core の置き場、PLAYWRIGHT_BROWSERS_PATH にブラウザの置き場を入れる)
import '../../../共通/scripts/tests/テストの準備.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { auditFile, launch, loadPlaywright } from './visual-check.mjs';

const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'visual-check-'));
const pw = loadPlaywright();
let browser = null;
let why = pw ? '' : 'Playwright がない(NODE_PATH に playwright-core の置き場を入れる)';
if (pw) { try { browser = await launch(pw); } catch (e) { why = 'ブラウザを起動できない(' + e.message + ')'; } }
const skip = browser ? false : '飛ばした: ' + why;
if (skip) console.log(skip);
test.after(async () => { if (browser) await browser.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

const CSS = `:root{--so-bg:#eef0f3;--so-surface:#fff;--so-line:#9aa1ab;--so-fg:#1f2328}
@media (prefers-color-scheme:dark){:root{--so-bg:#0f1114;--so-surface:#181b20;--so-line:#5a626d;--so-fg:#e6e8eb}}
body{margin:0;background:var(--so-bg);color:var(--so-fg);font:15px sans-serif}
.card{background:var(--so-surface);border:1px solid var(--so-line);border-radius:10px;padding:16px 20px;margin:16px}
.box{border:1px solid var(--so-line);padding:8px}
.pill{display:inline-block;padding:2px 12px;border-radius:999px}`;
let n = 0;
const audit = async (body) => {
  const f = path.join(tmp, 'p' + ++n + '.html');
  fs.writeFileSync(f, '<!doctype html><html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>' + CSS + '</style></head><body>' + body + '</body></html>');
  return auditFile(pw, browser, f);
};
// 指摘の順によらず比べるため、指摘の種類を重ねずに並べる
const kinds = (r) => [...new Set(r.map((x) => x.check))].sort();

test('決まりを守る HTML は、違反 0 件', { skip }, async () => {
  const r = await audit('<section class="card"><h2>見出し</h2><p>文です。</p><ul><li>項目</li></ul><dl><dt>名前</dt><dd>なし</dd></dl><span class="pill" style="color:#1f2328;background:#e6f4ea">合格</span></section>');
  assert.deepEqual(r, []);
});

test('白い枠の外の見出しと文を見つける(明るい表示と暗い表示、幅 1280px と 375px のすべて)', { skip }, async () => {
  const r = await audit('<h2>枠の外の見出し</h2><section class="card"><p>枠の中</p></section>');
  assert.deepEqual(kinds(r), ['白い枠の外']);
  assert.equal(r.length, 4, '2 つの表示 × 2 つの幅で、同じ違反が 4 回出る');
  // 調べた画面の幅を重ねずに取り出し、小さい順にして期待と比べる
  assert.deepEqual([...new Set(r.map((x) => x.width))].sort((a, b) => a - b), [375, 1280]);
  // 調べた配色を重ねずに取り出し、順を固定して期待と比べる
  assert.deepEqual([...new Set(r.map((x) => x.scheme))].sort(), ['dark', 'light']);
});

test('背景の色が白い枠でない箱(表のセルの白)の中だけでは、枠の中とは見なさない', { skip }, async () => {
  const r = await audit('<table style="border-collapse:collapse"><tr><td style="background:var(--so-surface)"><p>表の中の文</p></td></tr></table>');
  assert.deepEqual(kinds(r), ['白い枠の外']);
});

test('白い枠の中の線付きの枠を見つけ、data-so-keep の箱と、行の中の札は見つけない', { skip }, async () => {
  const bad = await audit('<section class="card"><p>外</p><div class="box">内側の箱</div></section>');
  assert.deepEqual(kinds(bad), ['枠の中の枠']);
  const keep = await audit('<section class="card"><p>外</p><div class="box" data-so-keep>目立たせる箱</div></section>');
  assert.deepEqual(keep, []);
  const cell = await audit('<section class="card"><table style="border-collapse:collapse"><tr><td style="border:1px solid var(--so-line)">セル</td></tr></table></section>');
  assert.deepEqual(kinds(cell), ['枠の中の枠(表のセルの縦の線)']);
});

test('状態の札の文字と地のコントラスト比が 4.5 より低いとき見つける', { skip }, async () => {
  const r = await audit('<section class="card"><p>札: <span class="pill" style="color:#9aa1ab;background:#ffffff">不合格</span></p></section>');
  assert.deepEqual(kinds(r), ['札のコントラスト']);
  // 指摘の文に、不合格の値が小数 2 桁で出ることを確かめるため
  assert.match(r[0].text, /不合格 \d\.\d\d/);
});

test('見える文の「-」だけの値と、見出しにつながった「-」と、ファイルの場所を見つけ、詳しい記録の中と pre の中は見つけない', { skip }, async () => {
  const dash = await audit('<section class="card"><dl><dt>実施日</dt><dd>-</dd><dt>別の欄</dt><dd>—</dd></dl><p>判定 -</p></section>');
  assert.deepEqual(kinds(dash), ['「-」だけの値', '見出しにつながった「-」']);
  const place = await audit('<section class="card"><p>設計書 docs/設計/注文.md:88 を見る</p><p>結果は cases/結合/突き合わせ.json にある</p></section>');
  assert.deepEqual(kinds(place), ['ファイルの場所']);
  assert.equal(new Set(place.map((x) => x.text)).size, 2, '2 つの場所を、別々に出す');
  const rec = await audit('<section class="card"><p>本文</p><details><summary>詳しい記録</summary><div>docs/設計/注文.md:88</div></details><pre style="overflow-x:auto;margin:0">node scripts/render-html.js a.json b.html node scripts/render-html.js a.json b.html</pre></section>');
  assert.deepEqual(rec, []);
});

test('幅 375px で横にはみ出す要素を見つけ、overflow-x が auto の箱の中は見つけない', { skip }, async () => {
  const bad = await audit('<section class="card"><p>文</p><div style="width:700px;height:20px;background:#ccc">広い</div></section>');
  assert.ok(kinds(bad).some((k) => k.startsWith('横はみ出し')), kinds(bad).join());
  assert.ok(bad.every((x) => x.width === 375), '1280px では出さない');
  const ok = await audit('<section class="card"><p>文</p><div style="overflow-x:auto"><div style="width:700px;height:20px;background:#ccc">広い</div></div></section>');
  assert.deepEqual(ok, []);
});
