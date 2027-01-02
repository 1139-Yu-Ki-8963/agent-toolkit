// 目的: write-shared.mjs が、読めない引数で終了コード 2 になり、何も書き出さないことを確かめる。 引数: なし。 読むもの: 上のフォルダ。 書くもの: 一時フォルダ(終わる前に消す)。 終了コード: 0 はすべて合格
import test from 'node:test'; import assert from 'node:assert/strict';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { spawnSync } from 'node:child_process'; import { fileURLToPath } from 'node:url';
const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'write-shared.mjs');
test('引数の誤りは 2 で、書き出さない', () => {
  const cwd = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'kakidashi-'));
  try {
    for (const args of [[], ['--check'], ['ない'], ['.', '--chek'], ['.', '--check', 'x']]) assert.equal(spawnSync(process.execPath, [script, ...args], { cwd, encoding: 'utf8' }).status, 2, args.join(' '));
    assert.deepEqual(fs.readdirSync(cwd), []);
  } finally { fs.rmSync(cwd, { recursive: true, force: true }); }
});
