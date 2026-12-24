#!/usr/bin/env node
// 目的: check-users.mjs の namesOf が、ID から users.env の名前を作り、同じ名前の 2 つ目から _2 を付けるかと、表の定義と列の並びを持たない INSERT が別のファイルにあるときに、read-masked.mjs の出力と同じ字で引用を比べるかと、利用者の結果の JSON を読めないとき、--show で一時フォルダの 書く先.json を読めないとき、引数がないときに 2 で終わるかを確かめる。
// 引数: なし
// 読むもの: 1 つ上の scripts/check-users.mjs と scripts/read-masked.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkUsers, namesOf } from '../check-users.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'check-users.mjs');
const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
assert.deepEqual(namesOf(['ten-a', 'ten_a', 'x']), ['TEN_A', 'TEN_A_2', 'X'], 'users.env の名前は ID から作り、同じ名前の 2 つ目から _2 を付ける');
assert.equal(run().status, 2, '引数がないときは 2');
const root = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-users-test-'));
try {
  assert.equal(run(path.join(root, 'ない.json'), root, root).status, 2, '利用者の結果の JSON を読めないときは 2');
  // 表の定義と、列の並びを持たない INSERT を、別のファイルに置く。伏せる値は、流すたびに同じ架空の字を計算して作る
  const value = createHash('sha256').update('check-users').digest('hex').slice(0, 12);
  fs.writeFileSync(path.join(root, 'schema.sql'), 'CREATE TABLE users (\n  login_id text,\n  label text,\n  password text\n);\n');
  fs.writeFileSync(path.join(root, 'seed.sql'), `INSERT INTO users VALUES ('ten-a', '店長', '${value}');\n`);
  // 伏せる値と同じ字が、パスワードの語のない別のファイルにもある
  fs.writeFileSync(path.join(root, 'note.md'), `ten-b 副店長 ${value}\n`);
  const files = ['schema.sql', 'seed.sql', 'note.md'];
  const shown = spawnSync(process.execPath, [path.join(path.dirname(script), 'read-masked.mjs'), ...files.map((f) => path.join(root, f))], { encoding: 'utf8' }).stdout;
  // 引用と比べる字を、もとのファイルの行と同じにするため、read-masked.mjs が行の頭に付ける番号とタブを外す
  const rowOf = (word) => shown.split('\n').find((l) => l.includes(word)).replace(/^ *\d+\t/, '');
  assert.ok(rowOf('店長\'').includes('ten-a') && !shown.includes(value), `read-masked.mjs は、ID を残してパスワードを伏せる(${shown})`);
  const result = {
    declared: [], roleColumns: [], outside: [], undecided: [],
    users: [{ path: 'seed.sql', line: 1, idQuote: 'ten-a', roleQuote: '店長' }, { path: 'note.md', line: 1, idQuote: 'ten-b', roleQuote: '副店長' }],
    passwords: [
      { userPath: 'seed.sql', userLine: 1, userIdQuote: 'ten-a', path: 'seed.sql', line: 1, quote: "'ten-a', '店長'" },
      { userPath: 'note.md', userLine: 1, userIdQuote: 'ten-b', path: 'note.md', line: 1, quote: 'ten-b 副店長' },
    ],
  };
  assert.deepEqual(checkUsers(result, root, files).errors, [], '読んだ字のとおりの引用は、外れにしない');
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}
assert.equal(run('--show', path.join(path.dirname(script), 'ない')).status, 2, '--show で一時フォルダの書く先.json を読めないときは 2');
console.log('check-users.test.mjs: すべて合格');
