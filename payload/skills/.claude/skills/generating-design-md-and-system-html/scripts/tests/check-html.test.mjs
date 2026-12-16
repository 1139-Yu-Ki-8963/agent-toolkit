#!/usr/bin/env node
// 目的: check-html.mjs が、見本の画面の決めた値と基本の作りと印と、外を読む参照と、トークンと部品の作りと規則の画面を確かめ、外れたときに点を出すことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の check-html.mjs と make-sample.mjs と build-html.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkHtml, checkScreen, externalReferences } from '../check-html.mjs';
import { documentOf } from '../build-html.mjs';
import { writeProject } from '../make-sample.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const D = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'test-check-html-'));
after(() => fs.rmSync(D, { recursive: true, force: true }));
const project = path.join(D, 'p');
fs.mkdirSync(project, { recursive: true });
writeProject(project);
const good = documentOf(project, '2026-12-04 10:30').html;

test('作った HTML は、点が 0 件', () => {
  assert.deepEqual(checkHtml(good, project), []);
});

test('決めた値の変数が見本の画面にないときと、基本の作りのクラスがないときは、点として出す', () => {
  const noVar = good.replace('--ds-colors-primary:#1A5FB4', '--ds-colors-primary:#000000');
  assert.ok(checkScreen(noVar, project).some((x) => /決めた値 colors.primary\(#1A5FB4\)が見本の画面にない/.test(x)));
  const noClass = good.replace(/class=&quot;btn&quot; type=&quot;button&quot; data-ds-role=&quot;search-submit&quot;/, 'type=&quot;button&quot; data-ds-role=&quot;search-submit&quot;');
  assert.ok(checkScreen(noClass, project).some((x) => /役 search-submit のクラスが基本の作り/.test(x)), checkScreen(noClass, project).join('\n'));
});

test('決めていない部品の印がないときは、点として出す', () => {
  const noMark = good.replace(/data-ds-mark=&quot;決めていない&quot;/g, 'data-x=&quot;1&quot;');
  assert.ok(checkScreen(noMark, project).some((x) => /状態「決めていない」の部品に印が出ていない/.test(x)));
});

test('見本の画面が 1 枚目にないときと、iframe がないときは、点として出す', () => {
  assert.ok(checkScreen(good.replace('<section id="ch-screen"', '<section id="ch-x"'), project).some((x) => /1 枚目の章が見本の画面/.test(x)));
  assert.ok(checkScreen(good.replace('data-sample-screen', 'data-x'), project).some((x) => /iframe がない/.test(x)));
});

test('外を読む参照は、srcdoc の中も含めて数える', () => {
  assert.equal(externalReferences('<link rel="stylesheet" href="a.css">').length >= 1, true);
  assert.equal(externalReferences('<a href="#x">a</a><img src="data:image/png;base64,AA"><div style="background:url(#a)"></div>').length, 0);
  assert.ok(externalReferences('<iframe srcdoc="&lt;img src=&quot;http://example.com/a.png&quot;&gt;"></iframe>').length >= 1);
});

test('コマンドは、合格のとき 0、外れたとき 1、引数の誤りのとき 2 を返す', () => {
  const S = path.join(HERE, '..', 'check-html.mjs');
  const f = path.join(D, 'ok.html');
  fs.writeFileSync(f, good);
  assert.equal(spawnSync(process.execPath, [S, f, project], { encoding: 'utf8' }).status, 0);
  const g = path.join(D, 'bad.html');
  fs.writeFileSync(g, good.replace('--ds-colors-primary:#1A5FB4', '--ds-colors-primary:#000000'));
  const bad = spawnSync(process.execPath, [S, g, project], { encoding: 'utf8' });
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /^理由: HTML の確かめに合わない点が/);
  assert.equal(spawnSync(process.execPath, [S], { encoding: 'utf8' }).status, 2);
});

test('決めた値の変数を、見本の画面の CSS が使っていないときは、点として出す', () => {
  const unused = good.replace(/var\(--ds-colors-primary,/g, 'var(--ds-colors-other,');
  assert.ok(checkScreen(unused, project).some((x) => /決めた値 colors.primary を、見本の画面の CSS が使っていない/.test(x)));
});
