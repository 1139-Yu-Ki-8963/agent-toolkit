#!/usr/bin/env node
// 目的: 決まり/まとめ.sql/check-users.sql が、ID から users.env の名前を作り、同じ名前の 2 つ目から _2 を付けるかと、表の定義と列の並びを持たない INSERT が別のファイルにあるときに、read-masked.mjs の出力と同じ字で引用を比べるかと、利用者の結果の JSON を読めないとき、決まり/まとめ.sql/show-users.sql で一時フォルダの 書く先.json を読めないとき、引数がないときに 2 で終わるかを確かめる。
// 引数: なし
// 読むもの: 1 つ上の scripts/決まり/まとめ.sql/check-users.sql と ../共通/scripts/read-masked.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const scripts = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const sql = (...args) => spawnSync(process.execPath, [path.join(scripts, '../../共通/scripts/shared', '書き出す.mjs'), ...args], { encoding: 'utf8' });
const run = (file, repo, tmp) => sql('決まり/まとめ.sql/check-users.sql', '--形', '一覧=../references/読むファイルの一覧.schema.json:2', '--事実', 'list-account-files.mjs', `結果=${file}`, `repo:=${repo}`, `一覧=${path.join(tmp, '読むファイルの一覧.json')}`, `先:=${path.join(tmp, '利用者の一覧.json')}`);
const put = (file, value) => fs.writeFileSync(file, JSON.stringify(value));
assert.equal(sql('決まり/まとめ.sql/check-users.sql').status, 2, '引数がないときは 2');
const root = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-users-test-'));
try {
  assert.equal(run(path.join(root, 'ない.json'), root, root).status, 2, '利用者の結果の JSON を読めないときは 2');
  // 表の定義と、列の並びを持たない INSERT を、別のファイルに置く。伏せる値は、流すたびに同じ架空の字を計算して作る
  const value = createHash('sha256').update('check-users').digest('hex').slice(0, 12);
  fs.writeFileSync(path.join(root, 'schema.sql'), 'CREATE TABLE users (\n  login_id text,\n  label text,\n  password text\n);\n');
  fs.writeFileSync(path.join(root, 'seed.sql'), `INSERT INTO users VALUES ('ten-a', '店長', '${value}');\n`);
  // 伏せる値と同じ字が、パスワードの語のない別のファイルにもある
  fs.writeFileSync(path.join(root, 'note.md'), `ten-b 副店長 ${value}\nten_a 店員\nx 係\n`);
  const files = ['schema.sql', 'seed.sql', 'note.md'];
  const shown = spawnSync(process.execPath, [path.join(scripts, '../../共通/scripts/read-masked.mjs'), ...files.map((f) => path.join(root, f))], { encoding: 'utf8' }).stdout;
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
  put(path.join(root, '結果.json'), { ...result, users: [...result.users, { path: 'note.md', line: 2, idQuote: 'ten_a', roleQuote: '店員' }, { path: 'note.md', line: 3, idQuote: 'x', roleQuote: '係' }] });
  put(path.join(root, '読むファイルの一覧.json'), { files, notSelected: [] });
  const r = run(path.join(root, '結果.json'), root, root);
  assert.equal(r.status, 0, `読んだ字のとおりの引用は、外れにしない(${r.stderr})`);
  const text = fs.readFileSync(path.join(root, '利用者の一覧.json'), 'utf8');
  assert.ok(!`${r.stdout}${r.stderr}${text}`.includes(value), '出力と利用者の一覧は、伏せた値を持たない');
  assert.deepEqual(JSON.parse(text).users.map((u) => u.name), ['TEN_A', 'TEN_B', 'TEN_A_2', 'X'], 'users.env の名前は ID から作り、同じ名前の 2 つ目から _2 を付ける');
  // 先頭に BOM を持つ読むファイルの一覧は、行を読めない外れ(1)でなく、読めない一覧として止まる
  fs.writeFileSync(path.join(root, '読むファイルの一覧.json'), `\uFEFF${JSON.stringify({ files, notSelected: [] }, null, 2)}`);
  const b = run(path.join(root, '結果.json'), root, root);
  assert.equal(b.status, 2, `BOM を持つ読むファイルの一覧は 2(${b.stderr})`);
  assert.match(b.stderr, /^理由: .*読むファイルの一覧\.json を読めない\([^\n]*\nユーザーが次にすること: .+\n$/);
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}
assert.equal(sql('決まり/まとめ.sql/show-users.sql', '--形', '書く先=../references/書く先.schema.json:2', `書く先=${path.join(scripts, 'ない', '書く先.json')}`).status, 2, '決まり/まとめ.sql/show-users.sql で一時フォルダの書く先.json を読めないときは 2');
console.log('check-users.test.mjs: すべて合格');
