#!/usr/bin/env node
// 目的: read-component-tags.mjs が、開発標準の文書から部品の仕組みのタグの名前を読み取り、読めないときと 0 件のときに理由を出すことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の read-component-tags.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readDocument, tagsFromText } from '../read-component-tags.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'rdi-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('見出しの語を持つ段落の、バッククォートで囲んだ名前を読み取る', () => {
  assert.deepEqual(tagsFromText('# 開発標準\n\n部品の仕組みのタグは、次の 2 つ。\n\n- `ui_button`\n- `<ui_input>`\n\n`div` は普通のタグ。\n'), ['ui_button', 'ui_input']);
});

test('「-」か「:」を持つ独自のタグを、開始タグの形で書いた例から読み取る', () => {
  assert.deepEqual(tagsFromText('例: `<x-button type="primary" class="btn-main"/>` と <x-input></x-input>。普通の <div class="a"> は読まない'), ['x-button', 'x-input']);
});

test('普通の HTML のタグの名前は、読み取らない', () => {
  assert.deepEqual(tagsFromText('独自タグ: `button`、`table`'), []);
});

test('文書を読めるときは、理由が null', () => {
  const f = path.join(tmp, 'std.md');
  fs.writeFileSync(f, '部品の仕組みのタグ: `ui_card`\n');
  assert.deepEqual(readDocument(f), { パス: f, 読み取ったタグ: ['ui_card'], 読み取れない理由: null });
});

test('文書がないときと、名前が 0 件のときは、理由を出す', () => {
  assert.match(readDocument(path.join(tmp, 'ない.md')).読み取れない理由, /文書がない/);
  const f = path.join(tmp, 'empty.md');
  fs.writeFileSync(f, '# 開発標準\n\nボタンは青にする。\n');
  const r = readDocument(f);
  assert.deepEqual(r.読み取ったタグ, []);
  assert.match(r.読み取れない理由, /名前が書かれていない/);
});

test('Shift_JIS の文書も読む', () => {
  const f = path.join(tmp, 'sjis.txt');
  fs.writeFileSync(f, Buffer.from([0x95, 0x94, 0x95, 0x69, 0x0a, ...Buffer.from('<x-menu class="m">\n')]));
  assert.deepEqual(readDocument(f).読み取ったタグ, ['x-menu']);
});

test('コマンドは、標準出力に JSON を 1 行出す。引数がないときは終了コード 2', () => {
  const f = path.join(tmp, 'std2.md');
  fs.writeFileSync(f, '独自タグ: `ui_card`\n');
  const r = spawnSync(process.execPath, [path.join(HERE, '..', 'read-component-tags.mjs'), f], { encoding: 'utf8' });
  assert.equal(r.status, 0);
  assert.deepEqual(JSON.parse(r.stdout).読み取ったタグ, ['ui_card']);
  assert.equal(spawnSync(process.execPath, [path.join(HERE, '..', 'read-component-tags.mjs')]).status, 2);
});
