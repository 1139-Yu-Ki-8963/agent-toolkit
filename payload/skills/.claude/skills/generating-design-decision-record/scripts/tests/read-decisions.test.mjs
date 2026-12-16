#!/usr/bin/env node
// 目的: read-decisions.mjs が、値の行と部品の行を読み、呼び出しの誤りを終了コード 2 にすることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の read-decisions.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'read-decisions.mjs');
const D = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'read-decisions-'));
after(() => fs.rmSync(D, { recursive: true, force: true }));

test('値の行と部品の行を読む', () => {
  const file = path.join(D, 'r.md');
  fs.writeFileSync(file, '## 値\n- D1: 主の色(colors.primary)は `#111111` とする。根拠: a.css:1 `x`(使われた回数 3)。決めた日: 2026-01-01。\n## 部品\n- D2: button の部品 G001は、`button.btn`(基本) のどれかの作りにしなければならない(画面専用: なし)。根拠: a.html:1 `y`。決めた日: 2026-01-01。\n');
  const r = spawnSync(process.execPath, [script, file], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const j = JSON.parse(r.stdout);
  assert.equal(j.values[0].count, 3);
  assert.deepEqual(j.parts[0].builds, [{ build: 'button.btn', kind: '基本' }]);
  assert.equal(spawnSync(process.execPath, [script]).status, 2);
});

import { codeSpan, parseDecisions, readSpans } from '../read-decisions.mjs';

test('codeSpan と readSpans は、逆引用符と閉じ括弧を含む作りを往復できる', () => {
  for (const b of ['button.btn', 'button.w-[calc(1px)]', 'a`b', '`a', 'a`', 'a``b']) {
    const spans = readSpans(`${codeSpan(b)}(基本)`);
    assert.equal(spans.length, 1, b);
    assert.equal(spans[0].text, b);
    assert.equal(spans[0].after, '(基本)');
  }
});

test('閉じ括弧か逆引用符を含む作りでも、画面専用と使わないの区分を読み分ける', () => {
  const line = (a, b, c) => `## 部品\n\n- D1: button の部品 G001は、${codeSpan(a)}(基本) のどれかの作りにしなければならない(画面専用: ${codeSpan(b)}、使わない: ${codeSpan(c)})。根拠: x:1。決めた日: 2026-01-10。\n`;
  for (const [a, b, c] of [['button.a', 'button.w-[calc(1px)]', 'button.c'], ['button.a', 'button.b', 'button.w-[calc(1px)]'], ['button.a', 'b`x', 'c``y']]) {
    const j = parseDecisions(line(a, b, c));
    assert.deepEqual(j.parts[0].builds, [{ build: a, kind: '基本' }, { build: b, kind: '画面専用' }, { build: c, kind: '使わない' }]);
  }
  const none = parseDecisions('## 部品\n\n- D1: a の部品 G001は、使う作りがない(画面専用: なし、使わない: `a.x`)。根拠: x:1。決めた日: 2026-01-10。\n');
  assert.deepEqual(none.parts[0].builds, [{ build: 'a.x', kind: '使わない' }]);
});
