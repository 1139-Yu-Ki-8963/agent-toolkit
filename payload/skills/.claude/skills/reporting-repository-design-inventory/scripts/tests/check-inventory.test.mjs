#!/usr/bin/env node
// 目的: check-inventory.mjs が、正しい画面の見た目の現状調査結果.json を通し、形(欄の抜けと余り、型、id の形、種類の属性、出どころ)、つながり(CSS 変数と外の読み込みの引用)、回数、引用、sha256、id と内容の番号の重なり、部品と見た理由と出どころの食い違いの違いを、同じく外れとして見つけることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の check-inventory.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import { AJV_SKIP } from './ajv-skip.mjs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkAll } from '../check-inventory.mjs';
import { collect } from '../collect-inventory.mjs';
import { buildFindings, FINDINGS_KEY } from '../usage-table.mjs';
import { writeFixture, writeMechanismFixture } from '../make-sample.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'rdi-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const p = writeFixture(path.join(tmp, 'p'));
const inv = () => collect(p, '2026-01-15T09:00');
let n = 0;
// 画面の見た目の現状調査結果 a を結果のフォルダに書き、確かめの全件を返す。
const check = (a, project = p) => {
  const dir = path.join(tmp, `r${n++}`);
  fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir, '画面の見た目の現状調査結果.json'), JSON.stringify(a));
  return checkAll(project, dir);
};

test('集めたままの画面の見た目の現状調査結果.json は合う', { skip: AJV_SKIP }, () => assert.deepEqual(check(inv()), { code: 0, lines: [] }));

test('回数と引用の違いを見つける', { skip: AJV_SKIP }, () => {
  const a = inv();
  a.部品[0].回数 += 1;
  a.値.色[0].出現[0].引用 = 'ない文';
  a[FINDINGS_KEY] = buildFindings(a);
  assert.equal(check(a).lines.length, 2);
});

test('集めたあとにファイルを変えると、sha256 の違いを見つける', { skip: AJV_SKIP }, () => {
  const a = inv();
  fs.appendFileSync(path.join(p, 'src/order.html'), '\n');
  assert.ok(check(a).lines.some((m) => m.includes('sha256')));
});

test('種類の属性の型と値の id の重なりを見つける(型は形のファイル、重なりは確かめ)', { skip: AJV_SKIP }, () => {
  const a = inv();
  a.部品[0].種類の属性 = 3;
  const shape = check(a);
  assert.equal(shape.code, 1);
  assert.ok(shape.lines.some((x) => x.includes('/部品/0/種類の属性')));
  const b = inv();
  b.値.色[1].id = b.値.色[0].id;
  assert.ok(check(b).lines.some((x) => x.includes('id')));
});

test('実行者が見つけ人が認めた部品は、部品と見た理由を持ち、ほかの部品は持たない', { skip: AJV_SKIP }, () => {
  const d = writeMechanismFixture(writeFixture(path.join(tmp, 'mech')));
  const r = collect(d, '2026-01-15T09:00');
  assert.deepEqual(check(r, d), { code: 0, lines: [] });
  r.部品[0].部品と見た理由 = 'x';
  assert.ok(check(r, d).lines.some((x) => x.includes('部品と見た理由')));
  r.部品[0].出どころ = 'ほか';
  assert.ok(check(r, d).lines.some((x) => x.includes('/部品/0/出どころ')));
});

test('形の外れ(欄の抜け、余りの欄、id の形、内容の番号の書式)を、欄の場所つきで見つける', { skip: AJV_SKIP }, () => {
  const a = inv();
  delete a.調べた範囲.内容の番号の作り方;
  a.余り = 1;
  a.部品[0].id = 'X1';
  a.値.色[0].内容の番号 = 'x';
  const r = check(a);
  assert.equal(r.code, 1);
  for (const at of ['/調べた範囲/内容の番号の作り方', '/余り', '/部品/0/id', '/値/色/0/内容の番号']) assert.ok(r.lines.some((x) => x.startsWith(at)), at);
});

test('つながり(CSS 変数と外の読み込みの引用が、そのファイルのその行にあること)の外れを見つける', { skip: AJV_SKIP }, () => {
  const a = inv();
  a.CSS変数[0].引用 = 'ない文';
  a.外部.読み込み[0].行 = 99;
  const r = check(a);
  assert.ok(r.lines.some((x) => x.startsWith('/CSS変数/0/引用')));
  assert.ok(r.lines.some((x) => x.startsWith('/外部/読み込み/0')));
});

test('内容の番号の重なりと、中身から作った番号との違い、部品のまとまりと組の id の違いを見つける', { skip: AJV_SKIP }, () => {
  const a = inv();
  a.部品[1].内容の番号 = a.部品[0].内容の番号;
  a.部品のまとまり[0].変種 = [a.部品[0].id];
  a.組.push({ id: 'P900', 部品: ['C001', 'C999'], 重なり: [], 答え: 'はい', 理由: 'x' });
  const r = check(a).lines.join('\n');
  assert.match(r, /内容の番号.+重なる/);
  assert.match(r, /作った番号と違う/);
  assert.match(r, /変種が、部品の id と 1 回ずつ対応しない/);
  assert.match(r, /組 P900 の部品の id がない/);
});

test('保留の引用が行にないことを見つけ、行が 0 の保留(読めないファイル)は見ない', { skip: AJV_SKIP }, () => {
  const a = inv();
  const h = a.保留.find((x) => x.行 >= 1);
  h.引用 = 'ない文';
  a.保留.push({ 種類: '読めないファイル', 何が: 'big.css', ファイル: 'big.css', 行: 0, 引用: '', なぜ: '2 MB を超える', 人が渡すもの: 'x', 回数: 1 });
  const r = check(a);
  assert.equal(r.lines.filter((x) => x.includes('保留')).length, 1);
});

test('複数の行にわたる部品の引用は合う', { skip: AJV_SKIP }, () => {
  const d = path.join(tmp, 'multi');
  fs.mkdirSync(d);
  fs.writeFileSync(path.join(d, 'a.html'), '<button\n  class="x">a</button>\n');
  const r = collect(d, '2026-01-15T09:00');
  assert.ok(r.部品[0].出現[0].引用.includes('\n'));
  assert.deepEqual(check(r, d), { code: 0, lines: [] });
});

test('コマンドは、合うとき 0、合わないとき 1(標準エラーの 2 行)、引数がないとき 2', { skip: AJV_SKIP }, () => {
  const dir = path.join(tmp, 'cmd');
  fs.mkdirSync(dir);
  const a = inv();
  fs.writeFileSync(path.join(dir, '画面の見た目の現状調査結果.json'), JSON.stringify(a));
  const run = (...x) => spawnSync(process.execPath, [path.join(HERE, '..', 'check-inventory.mjs'), ...x], { encoding: 'utf8' });
  assert.equal(run(p, dir).status, 0);
  a.部品[0].回数 += 1;
  fs.writeFileSync(path.join(dir, '画面の見た目の現状調査結果.json'), JSON.stringify(a));
  const bad = run(p, dir);
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /^理由: .+\nユーザーが次にすること: .+/);
  assert.equal(run().status, 2);
});

test('値の使いみちごとの見つかり方が、値と部品から計算し直した結果と違うときと、項目がないときを見つける', { skip: AJV_SKIP }, () => {
  const a = inv();
  a[FINDINGS_KEY][0].判定 = '案件の中で決まっている';
  assert.ok(check(a).lines.some((x) => x.includes(FINDINGS_KEY)));
  const b = inv();
  delete b[FINDINGS_KEY];
  const r = check(b);
  assert.equal(r.code, 1);
  assert.ok(r.lines.some((x) => x.includes(FINDINGS_KEY)));
  const c = inv();
  c[FINDINGS_KEY][0].余り = 1;
  assert.ok(check(c).lines.some((x) => x.startsWith(`/${FINDINGS_KEY}/0/余り`)));
});
