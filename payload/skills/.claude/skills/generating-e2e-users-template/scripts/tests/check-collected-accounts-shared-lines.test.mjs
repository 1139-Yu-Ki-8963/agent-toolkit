#!/usr/bin/env node
// 目的: check-collected-accounts.mjs が、同じ ID の行を 2 つ持つ宣言したファイルで、区分の欄を決めた文の行と見出しの行を両方の件の根拠に入れた結果(文の行を 1 つ目の根拠に置く)を、重なりとせずに終了コード 0 で通し、同じアカウントの行を 2 回書いた結果は終了コード 1 にすることと、読むファイルの一覧(読むファイルの一覧.json)のファイルを、accounts の根拠にも outsideDeclared の根拠にも noAccountFiles にも書かなかった結果を終了コード 1 にし、noAccountFiles に足すと終了コード 0 にすることを、架空のリポジトリで確かめる
// 引数: なし
// 読むもの: 1 つ上の check-collected-accounts.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', 'check-collected-accounts.mjs');
const root = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-collected-shared-test-'));
const repo = path.join(root, 'repo');
const work = path.join(root, 'work');
const run = (result) => {
  fs.writeFileSync(path.join(work, '集めたアカウントの結果.json'), JSON.stringify(result));
  return spawnSync(process.execPath, [script, path.join(work, '集めたアカウントの結果.json'), repo], { encoding: 'utf8' });
};
try {
  fs.mkdirSync(path.join(repo, 'docs'), { recursive: true });
  fs.mkdirSync(work);
  // 宣言したファイル。同じ ID の行が 2 つ(店舗ごと)あり、区分の欄(呼び名)を決めた文の行が表の前にある
  fs.writeFileSync(path.join(repo, 'docs', '利用者.md'), [
    '# 利用者',
    'ログインに使う利用者は、この表に載っているものだけ',
    '呼び名は、テストケースの「だれ:」で利用者を指す名前です。',
    '| ログイン名 | 役職名 | 呼び名 | 権限 | 店舗 |',
    '|---|---|---|---|---|',
    '| ten-a | 店長 | 店長A | viewer | 北店 |',
    '| ten-a | 店長 | 店長A | viewer | 南店 |',
    '| ten-b | 店長 | 店長B | viewer | 北店 |',
    '',
  ].join('\n'));
  fs.writeFileSync(path.join(repo, 'docs', 'seed.json'), ['[', '  {"loginId": "extra-user", "role": "viewer"}', ']', ''].join('\n'));
  fs.writeFileSync(path.join(repo, 'docs', '手順.md'), ['# 手順', '画面を開いてから、ログインする。', ''].join('\n'));
  const sentence = { path: 'docs/利用者.md', line: 3, quote: '呼び名は、テストケースの「だれ:」で利用者を指す名前です。' };
  const header = { path: 'docs/利用者.md', line: 4, quote: '呼び名' };
  const row = (line, id, title, store) => ({ id, permission: 'viewer', belong: store, assignments: [], status: null, title, titleField: '呼び名', active: '有効', evidence: [sentence, header, { path: 'docs/利用者.md', line, quote: `| ${id} | 店長 | ${title} | viewer | ${store} |` }] });
  const outside = { id: 'extra-user', permission: 'viewer', belong: null, assignments: [], status: null, active: '有効', evidence: [{ path: 'docs/seed.json', line: 2, quote: '"loginId": "extra-user", "role": "viewer"' }] };
  const base = {
    accounts: [row(6, 'ten-a', '店長A', '北店'), row(7, 'ten-a', '店長A', '南店'), row(8, 'ten-b', '店長B', '北店')],
    declared: { path: 'docs/利用者.md', line: 2, quote: 'ログインに使う利用者は、この表に載っているものだけ' },
    outsideDeclared: [outside],
  };

  // N: 区分の欄を決めた文の行と見出しの行は、多くの件が共有するので、重なりに数えない
  let r = run(base);
  assert.equal(r.status, 0, `同じ ID の 2 つの行が、区分の欄を決めた文の行と見出しの行を共有しても 0(${r.stderr})`);
  // 同じアカウントの行を 2 回書いた結果は、今のとおり 1
  r = run({ ...base, accounts: [...base.accounts, row(6, 'ten-a', '店長A', '北店')] });
  assert.equal(r.status, 1, '同じアカウントの行を 2 回書いた結果は 1');
  assert.ok(r.stderr.includes('docs/利用者.md:6 から') && r.stderr.includes('重ねて書いている'), `重なったアカウントの行の場所を出す(${r.stderr})`);

  // P: 読むファイルの一覧のファイルを、どこにも書かなかった結果は 1
  fs.writeFileSync(path.join(work, '読むファイルの一覧.json'), JSON.stringify({ files: ['docs/seed.json', 'docs/利用者.md', 'docs/手順.md'], notSelected: [], tables: [] }));
  r = run(base);
  assert.equal(r.status, 1, '読むファイルの 1 つをどこにも書かなかった結果は 1');
  assert.ok(r.stderr.includes('読むファイル docs/手順.md が'), `どこにも書かなかったファイルのパスを出す(${r.stderr})`);
  r = run({ ...base, outsideDeclared: [] });
  assert.equal(r.status, 1, '宣言したファイルの外の行を省いた結果は 1');
  assert.ok(r.stderr.includes('読むファイル docs/seed.json が'), `外の行を省いたファイルのパスを出す(${r.stderr})`);
  // アカウントの行を持たないファイルの一覧に足すと 0
  r = run({ ...base, noAccountFiles: ['docs/手順.md'] });
  assert.equal(r.status, 0, `アカウントの行を持たないファイルの一覧に足すと 0(${r.stderr})`);
  // アカウントの行を引くファイルと、読むファイルの一覧にないファイルは、この一覧に入れられない
  r = run({ ...base, noAccountFiles: ['docs/手順.md', 'docs/seed.json'] });
  assert.equal(r.status, 1, 'アカウントの行を引くファイルを一覧に入れると 1');
  r = run({ ...base, noAccountFiles: ['docs/手順.md', 'docs/ない.md'] });
  assert.equal(r.status, 1, '読むファイルの一覧にないファイルを一覧に入れると 1');
  console.log('check-collected-accounts-shared-lines.test.mjs: すべて合格');
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}
