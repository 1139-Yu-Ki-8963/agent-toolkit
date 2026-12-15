#!/usr/bin/env node
// 目的: reply-mark.mjs の listVersion が一覧の JSON のバイトの sha256 の先頭 12 桁を返し、selectionKey が並び順と重なりによらない文字列を返し、fnv が 16 進 8 桁を返して中身が変わると値も変わることと、HTML に埋める BROWSER_MARK の関数が Node の関数と同じ値を返すことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の reply-mark.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { listVersion, selectionKey, fnv, BROWSER_MARK } from '../reply-mark.mjs';

test('listVersion は sha256 の先頭 12 桁を返す', () => {
  assert.equal(listVersion(Buffer.from('[]')), '4f53cda18c2b');
});

test('selectionKey は並び順と重なりによらない', () => {
  assert.equal(selectionKey([3, 1, 1], [5], { 9: 2, 2: 1 }), 'fix:1,3;skip:5;plans:2=1,9=2');
  assert.equal(selectionKey([], [], {}), 'fix:;skip:;plans:');
});

test('fnv は 16 進 8 桁を返し、中身が変わると値も変わる', () => {
  assert.match(fnv('abc'), /^[0-9a-f]{8}$/);
  assert.equal(fnv(''), '811c9dc5');
  assert.notEqual(fnv('fix:1;skip:;plans:'), fnv('fix:2;skip:;plans:'));
});

test('BROWSER_MARK の関数は ES5 で、Node の関数と同じ値を返す', async () => {
  assert.doesNotMatch(BROWSER_MARK, /=>|\bconst\b|\blet\b|`/);
  const dir = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'reply-mark-'));
  try {
    const file = path.join(dir, 'browser-mark.mjs');
    fs.writeFileSync(file, `${BROWSER_MARK}\nexport { selectionKey, fnv };\n`);
    const b = await import(pathToFileURL(file).href);
    for (const [fix, skip, plans] of [[[2, 1], [3], { 4: 1 }], [[], [], {}], [[10, 9, 9], [1], { 9: 2, 10: 1 }]]) {
      assert.equal(b.selectionKey(fix, skip, plans), selectionKey(fix, skip, plans));
      assert.equal(b.fnv(selectionKey(fix, skip, plans)), fnv(selectionKey(fix, skip, plans)));
    }
    assert.equal(b.fnv('日本語'), fnv('日本語'));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
