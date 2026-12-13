#!/usr/bin/env node
// 目的: write-fixes.mjs が、直しの案の JSON の status が「書く」のファイルだけを apply-fixes.js で書いて「書いた: 」の行を出すことと、書けないときに終了コード 1、呼び出しと JSON の誤りで終了コード 2 になり、標準エラーに「理由: 」「ユーザーが次にすること: 」の 2 行を出すことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の write-fixes.mjs と apply-fixes.js
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'write-fixes.mjs');
const base = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'write-fixes-'));
after(() => fs.rmSync(base, { recursive: true, force: true }));
const run = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8' });
const twoLines = (r) => assert.match(r.stderr, /^理由: .+\nユーザーが次にすること: .+/m);
const make = (files) => {
  const tmp = fs.mkdtempSync(path.join(base, 'case-'));
  fs.writeFileSync(path.join(tmp, '直しの案.json'), JSON.stringify({ folder: '/r', project: '/p', files: files(tmp), unresolved: [], skip: [], no_recommended: [] }));
  return tmp;
};
const edit = (tmp, name, before, after) => { const e = path.join(tmp, name); fs.writeFileSync(e, JSON.stringify([{ numbers: [1], quote: before, occurrence: 1, before, after }])); return e; };

test('「書く」のファイルだけを書き、「変更なし」のファイルを書かない', () => {
  let a, b;
  const tmp = make((t) => {
    a = path.join(t, 'a.css'); fs.writeFileSync(a, '.a { color: #999; }\n');
    b = path.join(t, 'b.css'); fs.writeFileSync(b, '.b { color: #111; }\n');
    return [{ path: a, status: '書く', edits: edit(t, '直しの組-1.json', 'color: #999;', 'color: #111;') }, { path: b, status: '変更なし', edits: edit(t, '直しの組-2.json', 'color: #999;', 'color: #111;') }];
  });
  const r = run(tmp);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, `書いた: ${a}\n`);
  assert.equal(fs.readFileSync(a, 'utf8'), '.a { color: #111; }\n');
  assert.equal(fs.readFileSync(b, 'utf8'), '.b { color: #111; }\n');
});

test('files が空のときは、何も書かずに 0', () => {
  const r = run(make(() => []));
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, '');
});

test('前の文がなくなったファイルは、終了コード 1 と 2 行', () => {
  const tmp = make((t) => { const a = path.join(t, 'a.css'); fs.writeFileSync(a, '.a { color: #222; }\n'); return [{ path: a, status: '書く', edits: edit(t, '直しの組-1.json', 'color: #999;', 'color: #111;') }]; });
  const r = run(tmp);
  assert.equal(r.status, 1);
  twoLines(r);
});

test('1 つ目を書いて 2 つ目で止まったときは、終了コード 1 で、理由の行が 1 つ目のパスを持つ', () => {
  let a, b;
  const tmp = make((t) => {
    a = path.join(t, 'a.css'); fs.writeFileSync(a, '.a { color: #999; }\n');
    b = path.join(t, 'b.css'); fs.writeFileSync(b, '.b { color: #222; }\n');
    return [{ path: a, status: '書く', edits: edit(t, '直しの組-1.json', 'color: #999;', 'color: #111;') }, { path: b, status: '書く', edits: edit(t, '直しの組-2.json', 'color: #999;', 'color: #111;') }];
  });
  const r = run(tmp);
  assert.equal(r.status, 1);
  twoLines(r);
  assert.equal(fs.readFileSync(a, 'utf8'), '.a { color: #111; }\n');
  assert.match(r.stderr, new RegExp(`^理由: .*それまでに書いたファイル: ${a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'm'));
});

test('引数の誤り、JSON がない、形が違うときは、終了コード 2 と 2 行', () => {
  let r = run();
  assert.equal(r.status, 2);
  twoLines(r);
  r = run(path.join(base, 'ない'));
  assert.equal(r.status, 2);
  twoLines(r);
  const bad = fs.mkdtempSync(path.join(base, 'bad-'));
  fs.writeFileSync(path.join(bad, '直しの案.json'), JSON.stringify({ files: [{ path: 'x', status: 'ほか' }] }));
  r = run(bad);
  assert.equal(r.status, 2);
  twoLines(r);
});
