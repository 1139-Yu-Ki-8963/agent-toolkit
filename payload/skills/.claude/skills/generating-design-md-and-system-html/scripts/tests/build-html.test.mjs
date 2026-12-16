#!/usr/bin/env node
// 目的: build-html.mjs が、1 枚目の見本の画面と、2 枚目からの概要、色、文字、余白と角と影と動き、値を入れていない項目、部品ごとの画面、部品に結び付かない規則、保留の部品を持つ、外のファイルを読まない 1 ファイルの HTML を書き、見本の画面の部品から部品の説明へ移れることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の build-html.mjs と make-sample.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { documentOf } from '../build-html.mjs';
import { writeProject } from '../make-sample.mjs';
import { build } from '../build-design-md.mjs';
import { checkHtml, externalReferences } from '../check-html.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const D = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'test-build-html-'));
after(() => fs.rmSync(D, { recursive: true, force: true }));
const project = path.join(D, 'p');
fs.mkdirSync(project, { recursive: true });
writeProject(project);
const r = documentOf(project, '2026-12-04 10:30');
const unesc = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
const screenDoc = unesc(r.html.match(/data-sample-screen srcdoc="([^"]*)"/)[1]);

test('概要の章は、画面の見た目の現状調査結果の部品の仕組みのタグを出す(ないときは「なし」)', () => {
  assert.match(r.html, /data-mechanism-tags>なし</);
});

test('1 枚目の章は見本の画面で、2 枚目から一覧の章が続く', () => {
  const ids = [...r.html.matchAll(/<section id="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(ids.slice(0, 7), ['ch-screen', 'ch-overview', 'ch-colors', 'ch-typography', 'ch-spacing', 'ch-omitted', 'part-D3']);
  assert.deepEqual(ids.slice(-2), ['ch-unbound', 'ch-hold']);
  assert.match(r.html, /show\('ch-screen'\)/);
});

test('見本の画面に、決めた値の変数と部品の基本の作りが出て、決めていない部品に点線の囲みが出る', () => {
  assert.match(screenDoc, /--ds-colors-primary:#1A5FB4/);
  assert.match(screenDoc, /--ds-colors-on-primary:#FFFFFF/);
  assert.match(screenDoc, /<button class="btn" type="button" data-ds-role="search-submit" data-ds-state="決めた" data-ds-part="D3">検索<\/button>/);
  assert.match(screenDoc, /data-ds-mark="決めていない">決めていない: [^<]+</);
  assert.match(r.html, /<p>決定の記録の値と、部品の基本の作りで描いた.*「見た目は外の仕組みの CSS で決まる」の点線の囲みを置いています。<\/p>/);
  assert.match(screenDoc, /\.btn\{background:#1A5FB4/);
});

test('見本の画面の部品から、部品の説明へ移れる(章の移動のボタンと、画面の中のクリックの通知)', () => {
  assert.match(r.html, /data-goto="part-D3"/);
  assert.match(screenDoc, /parent\.postMessage\(\{dsPart:/);
  assert.match(r.html, /window\.addEventListener\('message'/);
  assert.match(r.html, /<section id="part-D3"/);
});

test('見本の画面の枠は、読み込んだあとに測った中身の高さになる', () => {
  assert.match(screenDoc, /postMessage\(\{dsHeight:[\s\S]*addEventListener\('load',h\)/);
  assert.match(r.html, /e\.source===frame\.contentWindow/);
  assert.match(r.html, /frame\.style\.height=/);
  assert.doesNotMatch(r.html, /iframe\.screen\{height:560px/);
  assert.match(r.html, /sandbox="allow-scripts" title="見本の画面"/);
});

test('HTML は外のファイルを読まず、確かめのスクリプトを通る', () => {
  assert.deepEqual(externalReferences(r.html), []);
  assert.deepEqual(checkHtml(r.html, project), []);
});

test('コマンドは、結果のフォルダに HTML を書き、入力がないときは中止の 2 行を出す', () => {
  const S = path.join(HERE, '..', 'build-html.mjs');
  const out = path.join(D, 'out');
  fs.mkdirSync(out);
  const ok = spawnSync(process.execPath, [S, project, out, '2026-12-04 10:30'], { encoding: 'utf8' });
  assert.equal(ok.status, 0, ok.stderr);
  assert.ok(fs.existsSync(path.join(out, 'デザインシステム.html')));
  const bare = path.join(D, 'bare');
  fs.mkdirSync(bare);
  const ng = spawnSync(process.execPath, [S, bare, out, 'x'], { encoding: 'utf8' });
  assert.equal(ng.status, 1);
  assert.match(ng.stderr, /generating-design-decision-record を先に流して/);
  assert.equal(spawnSync(process.execPath, [S], { encoding: 'utf8' }).status, 2);
});

test('部品の仕組みのタグの部品は、見本の画面で外の仕組みの CSS の点線の囲みを持ち、部品の画面は種類の属性が当たる部品の見本になる', () => {
  const p = path.join(D, 'mech');
  fs.mkdirSync(p, { recursive: true });
  writeProject(p);
  const recFile = path.join(p, 'DESIGN.mdの決定の記録.md');
  const rec = fs.readFileSync(recFile, 'utf8')
    .replace(/(- D3: .*\n)/, '$1- D4: x_select の部品 G002は、`x_select[kind=main].sel-main`(基本) のどれかの作りにしなければならない(画面専用: なし、使わない: なし)。根拠: src/shop.erb:1 `<x_select kind="main" class="sel-main"/>`。決めた日: 2026-12-04。\n')
    .replace('## 消す規則', '### Components-03: x_select の部品 G002 のうち、クラス `sel-main` をすべて持つ要素は、`x_select[kind=main].sel-main`(基本) のどれかの作りにする\n- 出典: S3 「D4: x_select の部品 G002」\n- 重さ: 直す\n- 確かめる場所: コード\n- 合格の例: `<x_select class="sel-main">`\n- 違反の例: `<x_select style="color:red">`\n- トークン: なし\n- 番号の由来: 部品の決定 D4\n\n## 消す規則')
    .replace('- Components: 2', '- Components: 3');
  fs.writeFileSync(recFile, rec);
  fs.writeFileSync(path.join(p, 'DESIGN.md'), build({ recordText: rec, existingText: null, templateText: null }).text);
  const j = path.join(p, 'design-inventory-results/2026-01-10-0900/画面の見た目の現状調査結果.json');
  const inv = JSON.parse(fs.readFileSync(j, 'utf8'));
  inv.部品.push({ id: 'C006', タグ: 'x_select', クラス: ['sel-main'], 回数: 1, 出現: [{ ファイル: 'src/shop.erb', 行: 1, 引用: '<x_select kind="main" class="sel-main"/>' }], 仕組みのタグ: true, 種類の属性: { kind: 'main' } });
  inv.部品.push({ id: 'C007', タグ: 'x_select', クラス: ['sel-main'], 回数: 1, 出現: [{ ファイル: 'src/shop.erb', 行: 2, 引用: '<x_select kind="sub" class="sel-main"/>' }], 仕組みのタグ: true, 種類の属性: { kind: 'sub' } });
  inv.クラス['sel-main'] = { 回数: 2, ファイルの数: 1, 定義がある: true };
  fs.writeFileSync(j, JSON.stringify(inv, null, 2));
  const h = documentOf(p, '2026-12-04 10:30').html;
  const doc = unesc(h.match(/data-sample-screen srcdoc="([^"]*)"/)[1]);
  assert.match(doc, /<x_select class="sel-main" kind="main" data-ds-role="search-select" data-ds-state="見た目は外の仕組みの CSS で決まる" data-ds-part="D4"/);
  assert.match(doc, /data-ds-mark="見た目は外の仕組みの CSS で決まる"/);
  const part = h.match(/<section id="part-D4"[\s\S]*?<\/section>/)[0];
  assert.match(part, /data-build-id="D4\|x_select\[kind=main\].sel-main" data-kind="基本" data-state="見本"/);
  assert.match(unesc(part), /kind="main"/);
  assert.doesNotMatch(unesc(part), /kind="sub"/);
  assert.deepEqual(checkHtml(h, p), []);
});
