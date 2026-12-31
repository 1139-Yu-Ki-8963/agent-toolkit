#!/usr/bin/env node
// 目的: write-prep-templates.mjs が、一覧の JSON がないときに空を返し、追加したパスを 1 回だけ控えることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の write-prep-templates.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { AJV_SKIP } from './ajv-skip.mjs';
import { readWritten, addWritten } from '../../../共通/scripts/write-prep-templates.mjs';

const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'written-files-list-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('ないときは空で、追加したパスを 1 回だけ控える', { skip: AJV_SKIP }, () => {
  const list = path.join(tmp, 'list.json');
  assert.deepEqual(readWritten(list), []);
  addWritten(list, ['a.ts', 'b.ts']);
  addWritten(list, ['a.ts', 'c.ts']);
  assert.deepEqual(readWritten(list), ['a.ts', 'b.ts', 'c.ts']);
});

test('一覧の JSON が、空でない文字列の配列でないときは、理由の 2 行を出して 2 で終わる', { skip: AJV_SKIP }, () => {
  const list = path.join(tmp, 'bad.json');
  const mod = new URL('../../../共通/scripts/write-prep-templates.mjs', import.meta.url).href;
  for (const bad of ['{}', '["a", 1]', '["a", ""]', '壊れた']) {
    fs.writeFileSync(list, bad);
    const r = spawnSync(process.execPath, ['--input-type=module', '-e', `import(${JSON.stringify(mod)}).then((m) => m.readWritten(${JSON.stringify(list)}))`], { encoding: 'utf8' });
    assert.equal(r.status, 2, bad);
    assert.match(r.stderr, /^理由: .*\nユーザーが次にすること: /, bad);
  }
});
