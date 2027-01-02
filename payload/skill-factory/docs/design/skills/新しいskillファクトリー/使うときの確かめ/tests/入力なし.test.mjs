// 目的: どの決まりの .sql も、入力を渡さないと合格にならず、終了コード 2 で止まることを確かめる。 引数: なし。 読むもの: 上のフォルダの 確かめる.mjs と .sql。 書くもの: なし。 終了コード: 0 はすべて合格
import test from 'node:test'; import assert from 'node:assert/strict';
import fs from 'node:fs'; import path from 'node:path'; import { spawnSync } from 'node:child_process'; import { fileURLToPath } from 'node:url';
const here = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
// 前提ツールの版.sql は、確かめる.mjs の「前提ツール」の呼び方が使う
for (const f of fs.readdirSync(here).filter((f) => f.endsWith('.sql') && f !== '前提ツールの版.sql')) test(`${f} は、入力がないと 2`, () => assert.equal(spawnSync(process.execPath, [path.join(here, '確かめる.mjs'), path.join(here, f)], { encoding: 'utf8' }).status, 2));
