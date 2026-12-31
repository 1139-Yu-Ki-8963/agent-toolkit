#!/usr/bin/env node
// 目的: build-html.mjs が、1 枚目の見本の画面と、2 枚目からの概要、色、文字、余白と角と影と動き、値を入れていない項目、部品ごとの画面、部品に結び付かない規則、保留の部品を持つ、外のファイルを読まない 1 ファイルの HTML を書き、見本の画面の部品から部品の説明へ移れることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の build-html.mjs と make-sample.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import スキル from '../../../共通/scripts/スキル.js';
import { test, after } from 'node:test';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bindRule, documentOf } from '../build-html.mjs';
import { writeProject } from '../make-sample.mjs';
import { groupId, partId } from '../../../共通/scripts/content-id.mjs';
import { addContentIds } from '../../../共通/scripts/content-id.mjs';
import { addRecordIds } from '../../../共通/scripts/record-ids.mjs';
import { readInventory, writeInventory } from '../../../共通/scripts/inventory-file.mjs';
import { build } from '../build-design-md.mjs';
import { checkHtml, externalReferences } from './html-points.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const D = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'test-build-html-'));
after(() => fs.rmSync(D, { recursive: true, force: true }));
const project = path.join(D, 'p');
fs.mkdirSync(project, { recursive: true });
writeProject(project);
const r = AJV_SKIP ? { html: '' } : documentOf(project, '2026-12-04 10:30');
const unesc = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
// 見本の画面は、iframe の srcdoc にエスケープして入っている。
const screenDoc = AJV_SKIP ? '' : unesc(r.html.match(/data-sample-screen srcdoc="([^"]*)"/)[1]);

test('概要の章は、画面の見た目の現状調査結果の部品のうち、仕組みのタグが真の部品のタグを出す(ないときは「なし」)', { skip: AJV_SKIP }, () => {
  assert.match(r.html, /data-mechanism-tags>x-widget</);
});

test('1 枚目の章は見本の画面で、2 枚目から一覧の章が続く', { skip: AJV_SKIP }, () => {
  // 画面の並びを、section の順で確かめる。
  const ids = [...r.html.matchAll(/<section id="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(ids.slice(0, 7), ['ch-screen', 'ch-overview', 'ch-colors', 'ch-typography', 'ch-spacing', 'ch-omitted', 'part-D3']);
  assert.deepEqual(ids.slice(-2), ['ch-unbound', 'ch-hold']);
  assert.match(r.html, /show\('ch-screen'\)/);
});

test('見本の画面に、決めた値の変数と部品の基本の作りが出て、決めていない部品に点線の囲みが出る', { skip: AJV_SKIP }, () => {
  assert.match(screenDoc, /--ds-colors-primary:#1A5FB4/);
  assert.match(screenDoc, /--ds-colors-on-primary:#FFFFFF/);
  assert.match(screenDoc, /<button class="btn" type="button" data-ds-role="search-submit" data-ds-state="決めた" data-ds-part="D3">検索<\/button>/);
  assert.match(screenDoc, /data-ds-mark="決めていない">決めていない: [^<]+</);
  assert.match(r.html, /<p>決定の記録の値と、部品の基本の作りで描いた.*「見た目は外の仕組みの CSS で決まる」の点線の囲みを置いています。<\/p>/);
  assert.match(screenDoc, /\.btn\{background:#1A5FB4/);
});

test('見本の画面に、決めた部品の同じタグの最初の要素の横へ「決めた」の実線の囲みが 1 つ出て、描けない決めた部品が説明の段落に挙がる', { skip: AJV_SKIP }, () => {
  // 「決めた」の印の文だけを集める。
  const marks = [...screenDoc.matchAll(/<span class="ds-mark" data-ds-mark="決めた">([^<]*)<\/span>/g)].map((m) => m[1]);
  assert.deepEqual(marks, ['決めた: ボタン(button G001、D3、基本の作り button.btn)']);
  assert.match(screenDoc, /\.ds-mark\[data-ds-mark="決めた"\]\{border:1px solid #15803d/);
  assert.match(r.html, /<p data-screen-not-drawn>見本の画面に描けない決めた部品: x-widget G003\(D5\)<\/p>/);
  assert.match(r.html, /決めた部品の同じタグの最初の要素の横には、「決めた」の実線の囲みを置いています/);
});

test('見本の画面の部品から、部品の説明へ移れる(章の移動のボタンと、画面の中のクリックの通知)', { skip: AJV_SKIP }, () => {
  assert.match(r.html, /data-goto="part-D3"/);
  assert.match(screenDoc, /parent\.postMessage\(\{dsPart:/);
  assert.match(r.html, /window\.addEventListener\('message'/);
  assert.match(r.html, /<section id="part-D3"/);
});

test('見本の画面の枠は、読み込んだあとに測った中身の高さになる', { skip: AJV_SKIP }, () => {
  assert.match(screenDoc, /postMessage\(\{dsHeight:[\s\S]*addEventListener\('load',h\)/);
  assert.match(r.html, /e\.source===frame\.contentWindow/);
  assert.match(r.html, /frame\.style\.height=/);
  assert.doesNotMatch(r.html, /iframe\.screen\{height:560px/);
  assert.match(r.html, /sandbox="allow-scripts" title="見本の画面"/);
});

test('HTML は外のファイルを読まず、確かめのスクリプトを通る', { skip: AJV_SKIP }, () => {
  assert.deepEqual(externalReferences(r.html), []);
  assert.deepEqual(checkHtml(r.html, project), []);
});

test('HTML は、<head> の中の <style> のあとに、明るい表示と暗い表示の切り替えの JS(../共通/assets/skill-output-theme.js)を 1 回だけ持つ', { skip: AJV_SKIP }, () => {
  const theme = `</style>\n<script>${fs.readFileSync(スキル.part(path.join(HERE, '..', '..', 'assets', 'skill-output-theme.js')), 'utf8')}</script></head>`;
  assert.equal(r.html.split(theme).length - 1, 1);
});

test('コマンドは、結果のフォルダに HTML を書き、入力がないときは中止の 2 行を出す', { skip: AJV_SKIP }, () => {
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

test('部品の仕組みのタグの部品は、見本の画面で外の仕組みの CSS の点線の囲みを持ち、部品の画面は種類の属性が当たる部品の見本になる', { skip: AJV_SKIP }, () => {
  const p = path.join(D, 'mech');
  fs.mkdirSync(p, { recursive: true });
  writeProject(p);
  const recFile = path.join(p, 'DESIGN.mdの決定の記録.json');
  const j0 = JSON.parse(fs.readFileSync(recFile, 'utf8'));
  const selMain = partId({ タグ: 'x-select', 種類の属性: 'main', クラス: ['sel-main'] });
  const selSub = partId({ タグ: 'x-select', 種類の属性: 'sub', クラス: ['sel-main'] });
  j0.部品.push({ 決定の番号: 'D6', タグ: 'x-select', まとまりの内容の番号: groupId([selMain, selSub]), 作り: [{ 作りの名前: 'x-select[type=main].sel-main', タグ: 'x-select', 種類の属性: 'main', クラス: ['sel-main'], 区分: '基本', 別のまとまりに移った: false, 部品の内容の番号: selMain }], 根拠: null, 決めた日: '2026-12-04' });
  j0.規則.push({ 頭の語: 'Components', 番号: 5, 見出し: 'Components-05', 規則の文: 'x-select の部品 G004 のうち、クラス `sel-main` をすべて持つ要素は、`x-select[type=main].sel-main`(基本) のどれかの作りにする', 出典: { '文書の id': 'S3', ファイル: null, 行: null, 文: 'D6: x-select の部品 G004' }, 重さ: '直す', 確かめる場所: 'コード', 合格の例: '`<x-select type="main" class="sel-main">`', 違反の例: '`<x-select type="main" class="sel-main" style="color:red">`', トークン: [], 番号の由来: '部品の決定 D6', 採らなかった決まり: [] });
  j0.規則の番号の最大.Components = 5;
  const rec = `${JSON.stringify(addRecordIds(j0), null, 2)}\n`;
  fs.writeFileSync(recFile, rec);
  fs.writeFileSync(path.join(p, 'DESIGN.md'), build({ recordText: rec, existingText: null, templateText: null }).text);
  const j = path.join(p, 'design-inventory-results/2026-01-10-0900/画面の見た目の現状調査結果.json');
  const inv = readInventory(j);
  inv.部品.push({ id: 'C007', 内容の番号: selMain, タグ: 'x-select', 種類の属性: 'main', クラス: ['sel-main'], 回数: 1, 出現: [{ ファイル: 'src/shop.erb', 行: 1, 引用: '<x-select type="main" class="sel-main"/>' }], 出どころ: 'スクリプトが集めた', 仕組みのタグ: true });
  inv.部品.push({ id: 'C008', 内容の番号: selSub, タグ: 'x-select', 種類の属性: 'sub', クラス: ['sel-main'], 回数: 1, 出現: [{ ファイル: 'src/shop.erb', 行: 2, 引用: '<x-select type="sub" class="sel-main"/>' }], 出どころ: 'スクリプトが集めた', 仕組みのタグ: true });
  inv.部品のまとまり.push({ id: 'G004', 内容の番号: groupId([selMain, selSub]), タグ: 'x-select', 回数: 2, 変種: ['C007', 'C008'] });
  // 引用が指すファイルを書き、調べた範囲に入れる。
  const erb = '<x-select type="main" class="sel-main"/>\n<x-select type="sub" class="sel-main"/>\n';
  fs.writeFileSync(path.join(p, 'src/shop.erb'), erb);
  inv.調べた範囲.ファイル.push({ パス: 'src/shop.erb', sha256: crypto.createHash('sha256').update(erb).digest('hex') });
  inv.クラス['sel-main'] = { 回数: 2, ファイルの数: 1, 定義がある: true };
  writeInventory(j, addContentIds(inv));
  const h = documentOf(p, '2026-12-04 10:30').html;
  // 見本の画面は、iframe の srcdoc にエスケープして入っている。
  const doc = unesc(h.match(/data-sample-screen srcdoc="([^"]*)"/)[1]);
  assert.match(doc, /<x-select class="sel-main" type="main" data-ds-role="search-select" data-ds-state="見た目は外の仕組みの CSS で決まる" data-ds-part="D6"/);
  assert.match(doc, /data-ds-mark="見た目は外の仕組みの CSS で決まる"/);
  // 部品 D6 の画面の中だけを見る。
  const part = h.match(/<section id="part-D6"[\s\S]*?<\/section>/)[0];
  assert.match(part, /data-build-id="D6\|x-select\[type=main\].sel-main" data-kind="基本" data-state="見本"/);
  assert.match(unesc(part), /type="main"/);
  assert.doesNotMatch(unesc(part), /type="sub"/);
  assert.deepEqual(checkHtml(h, p), []);
});

test('出典の引用が「D<番号>: 」で始まる規則は、文にまとまりの番号がなくても、その決定の部品に結び付く。引用の決定が部品でないときは、合格の例の開きタグで結び付ける', () => {
  const parts = [{ id: 'D3', group: 'G001', builds: [{ build: 'button.btn' }] }, { id: 'D4', group: 'G002', builds: [{ build: 'input[type=text]' }] }];
  const rule = (quote, text = '決めた作りにする') => ({ quote, text, pass_example: '`<button class="btn">`' });
  assert.equal(bindRule(rule('D4: 部品「入力」'), parts).part.id, 'D4');
  assert.equal(bindRule(rule('D4: 部品「入力」', 'button の部品 G001 は、決めた作りにする'), parts).part.id, 'D4');
  assert.deepEqual([bindRule(rule('ボタンの決まり。'), parts).part.id, bindRule(rule('D9: ボタンの画面に出た見た目'), parts).build], ['D3', 'button.btn']);
});
