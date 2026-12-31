#!/usr/bin/env node
// 目的: find-inputs.mjs が、決定の記録と画面の見た目の現状調査結果.json と css を確かめ、決定の記録がないときは generating-design-decision-record を先に流す案内で、sha256 が今のファイルと違うときは reporting-repository-design-inventory を流し直す案内で止まることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の find-inputs.mjs と make-sample.mjs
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
import { findCss, findInputs, InputStop } from '../find-inputs.mjs';
import { writeProject } from '../make-sample.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const D = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'test-find-inputs-'));
after(() => fs.rmSync(D, { recursive: true, force: true }));
const project = (name) => { const p = path.join(D, name); fs.mkdirSync(p, { recursive: true }); writeProject(p); return p; };
const stopOf = (p) => { try { findInputs(p); return null; } catch (e) { assert.ok(e instanceof InputStop); return e; } };

test('入力がそろうプロジェクトでは、決定の記録と画面の見た目の現状調査結果.json と css のパスと版を出す', { skip: AJV_SKIP }, () => {
  const p = project('ok');
  const r = findInputs(p);
  assert.equal(r.paths.決定の記録, `${p}/DESIGN.mdの決定の記録.json`);
  assert.match(r.paths['画面の見た目の現状調査結果.json'], /design-inventory-results\/2026-01-10-0900\/画面の見た目の現状調査結果.json$/);
  assert.deepEqual(r.paths.css, [`${p}/css/main.css`]);
  assert.match(r.paths.版.決定の記録, /^[0-9a-f]{12}$/);
});

test('決定の記録がないときは、generating-design-decision-record を先に流す案内で止まる', () => {
  const p = project('norecord');
  fs.rmSync(path.join(p, 'DESIGN.mdの決定の記録.json'));
  const e = stopOf(p);
  assert.match(e.reason, /決定の記録 .* がない/);
  assert.match(e.next, /generating-design-decision-record を先に流して/);
});

test('決めた形と合わない決定の記録のときも、generating-design-decision-record の案内で止まる', () => {
  const p = project('badrecord');
  const f = path.join(p, 'DESIGN.mdの決定の記録.json');
  fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace('"規則の番号の最大"', '"余計な項目"'));
  assert.match(stopOf(p).next, /generating-design-decision-record/);
});

test('画面のファイルの sha256 が変わったときは、reporting-repository-design-inventory を流し直す案内で止まる', { skip: AJV_SKIP }, () => {
  const p = project('changed');
  fs.appendFileSync(path.join(p, 'src', 'order.html'), '<p>変えた</p>\n');
  const e = stopOf(p);
  assert.match(e.reason, /sha256 が今の画面のファイルと違う\(src\/order.html\)/);
  assert.match(e.next, /reporting-repository-design-inventory で画面の見た目の現状調査を流し直し/);
});

test('画面のファイルを追加したときは、追加されたファイルの名前を出して、調べ直しの案内で止まる', { skip: AJV_SKIP }, () => {
  const p = project('added');
  fs.writeFileSync(path.join(p, 'src', 'new.html'), '<p>追加した画面</p>\n');
  fs.writeFileSync(path.join(p, 'src', 'new.test.js'), '// 画面のファイルに数えない\n');
  fs.mkdirSync(path.join(p, 'docs'), { recursive: true });
  fs.writeFileSync(path.join(p, 'docs', 'sample.html'), '<p>外すフォルダ</p>\n');
  const e = stopOf(p);
  assert.match(e.reason, /追加されたファイル: src\/new\.html。消えたファイル: なし/);
  assert.match(e.next, /reporting-repository-design-inventory で画面の見た目の現状調査を流し直し/);
});

test('画面のファイルを消したときは、消えたファイルの名前を出して止まる', { skip: AJV_SKIP }, () => {
  const p = project('removed');
  fs.rmSync(path.join(p, 'src', 'order.html'));
  const e = stopOf(p);
  assert.match(e.reason, /追加されたファイル: なし。消えたファイル: src\/order\.html/);
  assert.match(e.next, /reporting-repository-design-inventory で画面の見た目の現状調査を流し直し/);
});

test('調べたときに読めなかった画面のファイル(保留の「読めないファイル」)は、追加されたファイルに数えない', { skip: AJV_SKIP }, () => {
  const p = project('unreadable');
  fs.writeFileSync(path.join(p, 'src', 'bin.js'), 'x\0y');
  const j = path.join(p, 'design-inventory-results/2026-01-10-0900/画面の見た目の現状調査結果.json');
  const inv = JSON.parse(fs.readFileSync(j, 'utf8'));
  inv.保留 = [...(inv.保留 ?? []), { id: 'H900', 内容の番号: 'h-0000000000000000', 種類: '読めないファイル', 何が: 'src/bin.js', ファイル: 'src/bin.js', 行: 0, 引用の番号: [], なぜ: '文字として読めない', 人が渡すもの: 'なし', 回数: 1 }];
  fs.writeFileSync(j, JSON.stringify(inv));
  assert.equal(stopOf(p), null);
});

test('画面の見た目の現状調査結果がないとき、css が見つからないときは止まる', { skip: AJV_SKIP }, () => {
  const p = project('noinv');
  fs.rmSync(path.join(p, 'design-inventory-results'), { recursive: true });
  assert.match(stopOf(p).next, /reporting-repository-design-inventory/);
  const q = project('nocss');
  const j = path.join(q, 'design-inventory-results/2026-01-10-0900/画面の見た目の現状調査結果.json');
  const inv = JSON.parse(fs.readFileSync(j, 'utf8'));
  inv.外部.読み込み[0].先 = '/css/ない.css';
  fs.writeFileSync(j, JSON.stringify(inv));
  assert.match(stopOf(q).reason, /css \/css\/ない.css/);
});

test('findCss は、読み込んだファイルのフォルダ、プロジェクトのフォルダ、パスの末尾の一致の順に探す', () => {
  const p = project('css');
  assert.equal(findCss(p, 'src/order.html', '/css/main.css'), path.join(p, 'css', 'main.css'));
  assert.equal(findCss(p, 'src/order.html', 'main.css?v=1'), path.join(p, 'css', 'main.css'));
  assert.equal(findCss(p, 'src/order.html', 'ない.css'), null);
});

test('コマンドは、終了コード 0 で JSON を、1 で中止の 2 行を、引数の誤りで 2 を返す', { skip: AJV_SKIP }, () => {
  const S = path.join(HERE, '..', 'find-inputs.mjs');
  const p = project('cmd');
  const ok = spawnSync(process.execPath, [S, p], { encoding: 'utf8' });
  assert.equal(ok.status, 0);
  assert.deepEqual(Object.keys(JSON.parse(ok.stdout)), ['決定の記録', '画面の見た目の現状調査結果.json', 'css', '版']);
  fs.rmSync(path.join(p, 'DESIGN.mdの決定の記録.json'));
  const ng = spawnSync(process.execPath, [S, p], { encoding: 'utf8' });
  assert.equal(ng.status, 1);
  assert.match(ng.stderr, /^理由: .*\nユーザーが次にすること: /);
  assert.equal(spawnSync(process.execPath, [S], { encoding: 'utf8' }).status, 2);
});
