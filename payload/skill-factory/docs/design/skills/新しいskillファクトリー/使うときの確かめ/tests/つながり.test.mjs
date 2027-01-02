#!/usr/bin/env node
// 目的: check-links.mjs の終了コードが、番号と引用がつながるときに 0、つながらないときに 1、つながりの一覧の形の違いと引数の誤りで 2 になり、外れの行が場所と直し方を持つかを確かめる
// 引数: なし
// 読むもの: ../check-links.mjs と、load-ajv.mjs が読む ../../.tools/node_modules(環境変数 SKILL_DATA_CHECK_TOOLS があるときは、そのフォルダ)の Ajv 一式
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import test from 'node:test';
import { AJV_SKIP } from './ajv-skip.mjs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '確かめる.mjs');
test('check-links.mjs は、番号と引用がつながるときに 0、つながらないときに 1、つながりの一覧の形の違いと引数の誤りで 2 を返し、外れの行が場所と直し方を持つ', { skip: AJV_SKIP }, () => {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-links-'));
  const run = (...args) => spawnSync(process.execPath, [script, 'つながり', ...args], { encoding: 'utf8' });
  const w = (name, v) => { const p = path.join(tmp, name); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, typeof v === 'string' ? v : JSON.stringify(v)); return p; };
  try {
    const base = path.join(tmp, '基準');
    w('基準/決まり.md', '規則 R-1 は、名前を付ける。\n規則 R-10 は、別の規則。\n  空白   が  多い   行。\n');
    w('基準/項目.json', { 項目: [{ 番号: 'A1' }, { 番号: 'A2' }] });
    const links = w('つながり.json', {
      つながり: [
        { 種類: '番号', 配列: '/指摘', 欄: '規則番号', 先のファイル: '決まり.md', 先の形式: 'text' },
        { 種類: '番号', 配列: '/参照', 欄: '項目番号', 先のファイル: '項目.json', 先の形式: 'json', 先の欄: '/項目/*/番号' },
        { 種類: '引用', 配列: '/根拠', ファイルの欄: 'ファイル', 行の欄: '行', 引用の欄: '引用' },
      ],
    });
    const good = w('合う.json', {
      指摘: [{ 規則番号: 'R-1' }], 参照: [{ 項目番号: 'A2' }],
      根拠: [{ ファイル: '決まり.md', 行: 1, 引用: '名前を付ける' }, { ファイル: '決まり.md', 行: 3, 引用: '空白 が 多い' }],
    });
    assert.equal(run(links, good, base).status, 0, 'つながるとき');
    const bad = w('外れ.json', {
      指摘: [{ 規則番号: 'R-2' }, { 規則番号: 'R-' }], 参照: [{ 項目番号: 'A9' }],
      根拠: [{ ファイル: '決まり.md', 行: 9, 引用: 'x' }, { ファイル: 'ない.md', 行: 1, 引用: 'x' }, { ファイル: '決まり.md', 行: 1, 引用: '別の文' }],
    });
    const r = run(links, bad, base);
    assert.equal(r.status, 1, '外れるとき');
    const lines = r.stderr.trim().split('\n');
    assert.equal(lines.length, 6, '全件を出す: ' + r.stderr);
    // 1 行が、JSON の中の場所(「/」で始まる)と直し方の両方を持つ
    for (const l of lines) assert.match(l, /^\/[^:]*: .*直し方: /, '場所と直し方: ' + l);
    assert.ok(r.stderr.includes('/指摘/1/規則番号:'), '語として数えない(R- は R-1 の一部)');
    assert.ok(r.stderr.includes('/根拠/0/行:') && r.stderr.includes('/根拠/1/ファイル:') && r.stderr.includes('/根拠/2/引用:'), '引用の外れの場所');
    // 引用のファイルが絶対パスで、基準フォルダの外にあるとき(設計書を別のフォルダに置くとき)
    const far = w('離れた設計書/注文.md', '注文は、店長が承認する。\n');
    const quote = (ファイル, 行, 引用) => w('絶対.json', { 指摘: [], 参照: [], 根拠: [{ ファイル, 行, 引用 }] });
    assert.equal(run(links, quote(far, 1, '店長が承認する'), base).status, 0, '基準フォルダの外の絶対パスも、あるファイルはある');
    assert.match(run(links, quote(far, 1, '店員が承認する'), base).stderr, /引用がない/, '絶対パスでも、引用を確かめる');
    assert.match(run(links, quote(far, 9, '店長が承認する'), base).stderr, /9 行がない/, '絶対パスでも、行を確かめる');
    assert.match(run(links, quote(path.join(tmp, '離れた設計書', 'ない.md'), 1, 'x'), base).stderr, /がない/, '絶対パスのファイルが本当にないとき');
    assert.match(run(links, quote('../離れた設計書/注文.md', 1, '店長が承認する'), base).stderr, /がない/, '相対パスでは、基準フォルダの外を読まない');
    const noArr = run(links, w('配列なし.json', { 指摘: 1 }), base);
    assert.equal(noArr.status, 1, '配列でないとき');
    assert.ok(noArr.stderr.includes('/参照:') && noArr.stderr.includes('/指摘:'), '配列の外れの場所');
    // 終了コード 2 の文は、理由の行と次にすることの行の、ちょうど 2 行とする
    const two = (r, words) => { assert.equal(r.status, 2, r.stderr); assert.match(r.stderr, /^理由: [^\n]+。\nユーザーが次にすること: [^\n]+\n$/); for (const x of words) assert.ok(r.stderr.includes(x), `${x}: ${r.stderr}`); };
    // 必須の欄が 4 つない一覧は、外れが 2 件以上になる。それでも理由の行は 1 行
    const shape = run(w('形違い.json', { つながり: [{ 種類: '番号' }] }), good, base);
    two(shape, ['つながりの一覧の形が違う', '一覧の欄を内蔵の形に合わせる']);
    assert.ok(shape.stderr.split('つながりの一覧の形が違う').length > 2, '外れの全件を理由の行に持つ: ' + shape.stderr);
    two(run(links, path.join(tmp, 'ない.json'), base), ['確かめる JSON', 'ない.json']);
    two(run(links, good, path.join(tmp, 'ない基準')), ['基準フォルダ', 'フォルダのパスを直す']);
    two(run(links, good), ['引数が 3 つでない', 'node 確かめる.mjs つながり']);
    // Ajv 一式がないとき。load-ajv.mjs の 1 行の文も、2 行に分かれる
    two(spawnSync(process.execPath, [script, 'つながり', links, good, base], { encoding: 'utf8', env: { ...process.env, SKILL_DATA_CHECK_TOOLS: path.join(tmp, 'ない') } }), ['Ajv を入れていない', '前提ツールのインストールを行う']);
    console.log('check-links.test.mjs: すべて合格');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
