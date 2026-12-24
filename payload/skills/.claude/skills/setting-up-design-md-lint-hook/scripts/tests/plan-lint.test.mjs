#!/usr/bin/env node
// 目的: plan-lint.mjs が、種類から入れる lint とパッケージを決め、すでにあるパッケージと対応外を分けることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: scripts/plan-lint.mjs
// 書くもの: $TMPDIR の下の一時フォルダ(終わりに消す)
// 終了コード: 0 は全件合格、1 は不合格あり
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { plan, TABLE } from '../plan-lint.mjs';
import { AJV_SKIP } from './ajv-skip.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const table = TABLE;
const det = (kinds, extra = {}) => ({ 種類: kinds.map((名前) => ({ 名前, 件数: 1 })), 対応外: [], すでにあるパッケージ: {}, tailwind: { 版: 'なし', entryのCSS: null }, ...extra });

test('scss は stylelint と postcss-scss を入れる', () => {
  const p = plan(det(['scss']), table);
  assert.deepEqual(p.ツール.map((t) => t.名前), ['stylelint']);
  assert.deepEqual(p.入れるパッケージ.map((x) => x.名前), ['postcss-scss', 'stylelint']);
  assert.equal(p.入れるパッケージの引数, 'postcss-scss@4.0.9 stylelint@18.2.0');
});

test('html は stylelint と htmlhint と postcss-html を入れる', () => {
  const p = plan(det(['html']), table);
  assert.deepEqual(p.ツール.map((t) => t.名前), ['stylelint', 'htmlhint']);
  assert.ok(p.入れるパッケージ.some((x) => x.名前 === 'postcss-html'));
});

test('規則の仕分け結果に style 属性の規則がなければ htmlhint が外れ、あれば入る', () => {
  const m = (写し先, 答え) => ({ 規則: [{ 写し先, 答え }] });
  for (const none of [m('color', 'はい'), m('inline-style', 'いいえ'), { 規則: [] }]) {
    const p = plan(det(['html']), table, none);
    assert.deepEqual(p.ツール.map((t) => t.名前), ['stylelint']);
    assert.ok(!p.入れるパッケージ.some((x) => x.名前 === 'htmlhint'));
    assert.deepEqual(p.対応外, []);
  }
  const p = plan(det(['html']), table, m('inline-style', 'はい'));
  assert.deepEqual(p.ツール.map((t) => t.名前), ['stylelint', 'htmlhint']);
  assert.ok(p.入れるパッケージ.some((x) => x.名前 === 'htmlhint'));
});

test('すでにあるパッケージは入れず、すでにあるパッケージに出す', () => {
  const p = plan(det(['css'], { すでにあるパッケージ: { stylelint: '^16.0.0' } }), table);
  assert.deepEqual(p.入れるパッケージ, []);
  assert.equal(p.すでにあるパッケージ[0].版の指定, '^16.0.0');
  assert.equal(p.すでにあるパッケージ[0].確かめた版, '18.2.0');
});

test('対応外の種類には lint を入れない', () => {
  const p = plan(det(['jsx-tsx'], { 対応外: [{ 種類: 'jsx-tsx', 理由: 'x' }] }), table);
  assert.deepEqual(p.ツール, []);
  assert.deepEqual(p.入れるパッケージ, []);
  assert.equal(p.対応外.length, 1);
});

test('Tailwind v4 の TSX は eslint 一式を入れ、tailwindcss は入れない', () => {
  const p = plan(det(['jsx-tsx'], { tailwind: { 版: '4', entryのCSS: 'a.css' } }), table);
  assert.deepEqual(p.入れるパッケージ.map((x) => x.名前), ['eslint', 'eslint-plugin-better-tailwindcss', 'typescript-eslint']);
});

test('lint を入れられる種類が 0 件のとき、終了コード 5 で理由を標準エラーに出す', { skip: AJV_SKIP }, async () => {
  const { spawnSync } = await import('node:child_process');
  const os = await import('node:os');
  const d = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'pl-'));
  try {
    const f = path.join(d, 'd.json');
    fs.writeFileSync(f, JSON.stringify(det(['jsx-tsx'], { プロジェクト: '/sample', 'DESIGN.md': true, 対応外: [{ 種類: 'jsx-tsx', 理由: 'Tailwind v4 を使わない' }] })));
    const r = spawnSync(process.execPath, [path.join(HERE, '..', 'plan-lint.mjs'), f, '-', path.join(d, 'p.json')], { encoding: 'utf8' });
    assert.equal(r.status, 5);
    assert.match(r.stderr, /^理由: /);
    assert.match(r.stderr, /ユーザーが次にすること: /);
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test('計画の JSON を渡したパスに書き、終了コード 0 で終わる', { skip: AJV_SKIP }, async (t) => {
  const { spawnSync } = await import('node:child_process');
  const os = await import('node:os');
  const d = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'pl-'));
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  fs.writeFileSync(path.join(d, 'd.json'), JSON.stringify(det(['css'], { プロジェクト: '/sample', 'DESIGN.md': true })));
  const r = spawnSync(process.execPath, [path.join(HERE, '..', 'plan-lint.mjs'), path.join(d, 'd.json'), '-', path.join(d, 'p.json')], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(fs.readFileSync(path.join(d, 'p.json'), 'utf8')).入れるパッケージの引数, 'stylelint@18.2.0');
});
