#!/usr/bin/env node
// 目的: 決まり/check-html.sql が、見本の画面の決めた値と基本の作りと点線の囲みと、外を読む参照と、トークンと部品の作りと規則の画面を確かめ、外れたときに点を出すことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の 決まり/check-html.sql と make-sample.mjs と build-html.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkHtml, externalReferences } from './html-points.mjs';
import { documentOf } from '../build-html.mjs';
import { writeProject } from '../make-sample.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const D = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'test-check-html-'));
after(() => fs.rmSync(D, { recursive: true, force: true }));
const project = path.join(D, 'p');
fs.mkdirSync(project, { recursive: true });
writeProject(project);
const good = AJV_SKIP ? '' : documentOf(project, '2026-12-04 10:30').html;

test('作った HTML は、点が 0 件', { skip: AJV_SKIP }, () => {
  assert.deepEqual(checkHtml(good, project), []);
});

test('決めた値の変数が見本の画面にないときと、基本の作りのクラスがないときは、点として出す', { skip: AJV_SKIP }, () => {
  const noVar = good.replace('--ds-colors-primary:#1A5FB4', '--ds-colors-primary:#000000');
  assert.ok(checkHtml(noVar, project).some((x) => /決めた値 colors.primary\(#1A5FB4\)が見本の画面にない/.test(x)));
  const noClass = good.replace(/class=&quot;btn&quot; type=&quot;button&quot; data-ds-role=&quot;search-submit&quot;/, 'type=&quot;button&quot; data-ds-role=&quot;search-submit&quot;');
  assert.ok(checkHtml(noClass, project).some((x) => /部品の使いみち search-submit のクラスが基本の作り/.test(x)), checkHtml(noClass, project).join('\n'));
});

test('決めていない部品の点線の囲みがないときは、点として出す', { skip: AJV_SKIP }, () => {
  const noMark = good.replace(/data-ds-mark=&quot;決めていない&quot;/g, 'data-x=&quot;1&quot;');
  assert.ok(checkHtml(noMark, project).some((x) => /状態「決めていない」の部品に点線の囲みが出ていない/.test(x)));
});

test('決めていない部品の要素が 1 つでも data-undecided を欠くときと、決めた部品に付くときは、点として出す', { skip: AJV_SKIP }, () => {
  const one = good.replace(' data-undecided=&quot;一覧のセル&quot;', '');
  assert.notEqual(one, good);
  assert.ok(checkHtml(one, project).some((x) => /に data-undecided="一覧のセル" がない/.test(x)), checkHtml(one, project).join('\n'));
  const wrong = good.replace('data-undecided=&quot;一覧のセル&quot;', 'data-undecided=&quot;ボタン&quot;');
  assert.ok(checkHtml(wrong, project).some((x) => /に data-undecided="一覧のセル" がない/.test(x)));
  const extra = good.replace('data-ds-role=&quot;search-submit&quot;', 'data-ds-role=&quot;search-submit&quot; data-undecided=&quot;ボタン&quot;');
  assert.ok(checkHtml(extra, project).some((x) => /部品の使いみち search-submit の要素に、状態と合わない data-undecided/.test(x)));
});

test('外の仕組みの CSS で決まる部品の要素が data-external-style を欠くときは、点として出す', { skip: AJV_SKIP }, () => {
  const p = path.join(D, 'ext');
  fs.mkdirSync(p, { recursive: true });
  writeProject(p);
  const j = path.join(p, 'design-inventory-results/2026-01-10-0900/画面の見た目の現状調査結果.json');
  const inv = JSON.parse(fs.readFileSync(j, 'utf8'));
  inv.クラス.btn = { ...inv.クラス.btn, 定義がある: false };
  fs.writeFileSync(j, JSON.stringify(inv));
  const html = documentOf(p, '2026-12-04 10:30').html;
  assert.deepEqual(checkHtml(html, p), []);
  const one = html.replace(' data-external-style=&quot;ボタン&quot;', '');
  assert.notEqual(one, html);
  assert.ok(checkHtml(one, p).some((x) => /に data-external-style="ボタン" がない/.test(x)), checkHtml(one, p).join('\n'));
});

test('部品の要素が 1 つ消えたときは、数が合わない点として出す', { skip: AJV_SKIP }, () => {
  // 見本の画面から、部品 1 つを消した HTML を作る。
  const gone = good.replace(/&lt;td data-ds-role=&quot;td-text&quot;.*?&lt;\/td&gt;/, '');
  assert.notEqual(gone, good);
  assert.ok(checkHtml(gone, project).some((x) => /部品の使いみち td-text の要素が \d+ 個ある/.test(x)), checkHtml(gone, project).join('\n'));
});

test('見本の画面が 1 枚目にないときと、iframe がないときは、点として出す', { skip: AJV_SKIP }, () => {
  assert.ok(checkHtml(good.replace('<section id="ch-screen"', '<section id="ch-x"'), project).some((x) => /1 枚目の章が見本の画面/.test(x)));
  assert.ok(checkHtml(good.replace('data-sample-screen', 'data-x'), project).some((x) => /iframe がない/.test(x)));
});

test('外を読む参照は、srcdoc の中も含めて数える', { skip: AJV_SKIP }, () => {
  assert.equal(externalReferences('<link rel="stylesheet" href="a.css">').length >= 1, true);
  assert.equal(externalReferences('<a href="#x">a</a><img src="data:image/png;base64,AA"><div style="background:url(#a)"></div>').length, 0);
  assert.ok(externalReferences('<iframe srcdoc="&lt;img src=&quot;http://example.com/a.png&quot;&gt;"></iframe>').length >= 1);
});

test('コマンドは、合格のとき 0、外れたとき 1、引数の誤りのとき 2 を返す', { skip: AJV_SKIP }, () => {
  const S = [path.join(HERE, '..', '../../共通/scripts/shared', '書き出す.mjs'), '決まり/check-html.sql', '--事実', 'build-html.mjs'];
  const f = path.join(D, 'ok.html');
  fs.writeFileSync(f, good);
  assert.equal(spawnSync(process.execPath, [...S, `HTML:=${f}`, `プロジェクト:=${project}`], { encoding: 'utf8' }).status, 0);
  const g = path.join(D, 'bad.html');
  fs.writeFileSync(g, good.replace('--ds-colors-primary:#1A5FB4', '--ds-colors-primary:#000000'));
  const bad = spawnSync(process.execPath, [...S, `HTML:=${g}`, `プロジェクト:=${project}`], { encoding: 'utf8' });
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /^理由: HTML の確かめに合わない点が/);
  assert.equal(spawnSync(process.execPath, S, { encoding: 'utf8' }).status, 2);
});

test('決めた値の変数を、見本の画面の CSS が使っていないときは、点として出す', { skip: AJV_SKIP }, () => {
  // 決めた値を使わない見本の画面を作る。
  const unused = good.replace(/var\(--ds-colors-primary,/g, 'var(--ds-colors-other,');
  assert.ok(checkHtml(unused, project).some((x) => /決めた値 colors.primary を、見本の画面の CSS が使っていない/.test(x)));
});

test('「決めた」の印がないとき、印の文が決めた部品の中身と違うとき、描けない決めた部品の段落が違うときは、点として出す', { skip: AJV_SKIP }, () => {
  const noMark = good.replace(/data-ds-mark=&quot;決めた&quot;/g, 'data-x=&quot;1&quot;');
  assert.ok(checkHtml(noMark, project).some((x) => /状態「決めた」の部品に実線の囲みが出ていない/.test(x)), checkHtml(noMark, project).join('\n'));
  const wrongText = good.replace('基本の作り button.btn)', '基本の作り button.zzz)');
  assert.ok(checkHtml(wrongText, project).some((x) => /「決めた」の印「決めた: ボタン\(button G001、D3、基本の作り button.btn\)」が見本の画面に 0 個ある/.test(x)), checkHtml(wrongText, project).join('\n'));
  const noPara = good.replace('描けない決めた部品: x-widget G003(D5)', '描けない決めた部品: なし');
  assert.ok(checkHtml(noPara, project).some((x) => /data-screen-not-drawn/.test(x)), checkHtml(noPara, project).join('\n'));
});
