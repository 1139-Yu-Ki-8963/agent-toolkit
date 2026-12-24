#!/usr/bin/env node
// 目的: check-pairs.mjs が、正しい組で画面のファイルの数を出すことと、形の違いで終了コード 1、当てる節が決まらないファイルと 0 件のときに終了コード 5 と 2 行、読めないときと呼び出しの誤りで終了コード 2 と 2 行を出すことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の check-pairs.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { AJV_SKIP } from './ajv-skip.mjs';
import { fullInput } from './helper.mjs';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'check-pairs.mjs');
const root = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-pairs-'));
after(() => fs.rmSync(root, { recursive: true, force: true }));
const a = path.join(root, 'a.tsx');
const b = path.join(root, 'b.tsx');
fs.writeFileSync(a, 'x');
fs.writeFileSync(b, 'x');
let n = 0;
const run = (pairs, input = fullInput({ 調べる範囲: 'src/pages' })) => {
  const tmp = path.join(root, `t${++n}`);
  fs.mkdirSync(tmp);
  if (input !== null) fs.writeFileSync(path.join(tmp, '確定した入力.json'), JSON.stringify(input));
  if (pairs !== null) fs.writeFileSync(path.join(tmp, '画面のファイルと当てる節の組.json'), typeof pairs === 'string' ? pairs : JSON.stringify(pairs));
  return spawnSync(process.execPath, [script, tmp], { encoding: 'utf8' });
};
const stop = (r, code, reason, next) => {
  assert.equal(r.status, code, r.stderr);
  const lines = r.stderr.trim().split('\n');
  assert.equal(lines.length, 2, r.stderr);
  assert.ok(lines[0].startsWith('理由: ') && lines[0].includes(reason), lines[0]);
  assert.ok(lines[1].startsWith('ユーザーが次にすること: ') && lines[1].includes(next), lines[1]);
};

test('正しい組は、画面のファイルの数を出す', { skip: AJV_SKIP }, () => {
  const r = run([{ file: a, sections: ['Colors', 'Components'] }, { file: b, sections: ['Accessibility'] }]);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout.trim().split('\n').at(-1)), { 画面のファイルの数: 2 });
});

test('形が違う件と点を、1 行の理由に並べる', { skip: AJV_SKIP }, () => {
  stop(run({ file: a }), 1, '画面のファイルと当てる節の組の形が違う(/: 値の型が array でない', 'step 5-2');
  // 欄の抜け、空、決まった値の外、重なりは、形のファイルが見つける
  const s = run([{ sections: ['Colors'] }, { file: '', sections: ['Colors'] }, { file: a, sections: [] }, { file: a, sections: ['Color'] }]);
  stop(s, 1, '画面のファイルと当てる節の組の形が違う(', 'step 5-2');
  for (const at of ['/0/file: 必須の欄がない', '/1/file: ', '/2/sections: ', '/3/sections/0']) assert.ok(s.stderr.split('\n')[0].includes(at), `${at} がない: ${s.stderr}`);
  stop(run([{ file: b, sections: ['Colors', 'Colors'] }]), 1, '/0/sections: ', 'step 5-2');
  const r = run([
    { file: 'src/a.tsx', sections: ['Colors'] },
    { file: path.join(root, 'ない.tsx'), sections: ['Colors'] },
    { file: a, sections: ['Colors'] },
    { file: a, sections: ['Colors'] },
  ]);
  stop(r, 1, '画面のファイルと当てる節の組の形が違う(', 'step 5-2');
  const reason = r.stderr.split('\n')[0];
  for (const part of ['1 件目の file「src/a.tsx」が絶対パスでない', '2 件目の file', 'のファイルがない', '4 件目の file', '3 件目と重なる']) assert.ok(reason.includes(part), `${part} がない: ${reason}`);
});

test('当てる節が決まらないファイルがあるときは中止する', { skip: AJV_SKIP }, () => {
  const r = run([{ file: a, sections: ['Colors'] }, { file: b, undecided: '部品を描くかが読めない' }]);
  stop(r, 5, `画面のファイル ${b} に当てる DESIGN.md の節が決まらない(部品を描くかが読めない)。`, '調べる範囲を、当てる節が決まる画面のファイルに絞って、もう一度依頼する。');
});

test('0 件のときは、調べる範囲を添えて中止する', { skip: AJV_SKIP }, () => {
  stop(run([]), 5, '範囲の中に、画面のファイルがありません。範囲: src/pages', '画面のファイルがある範囲を書いて、もう一度依頼する。');
});

test('読めないときと呼び出しの誤りは、終了コード 2', { skip: AJV_SKIP }, () => {
  stop(run(null), 2, '画面のファイルと当てる節の組.json を JSON として読めない', 'step 5-2');
  stop(run('[{'), 2, 'を JSON として読めない', 'step 5-2');
  stop(run([], null), 2, '確定した入力.json を読めない(ENOENT)', 'step 2-4');
  stop(spawnSync(process.execPath, [script], { encoding: 'utf8' }), 2, '引数が 1 つでない', 'もう一度実行する');
});

test('節を見出しの名前で書いた組は、頭の語にそろえて書き直す', { skip: AJV_SKIP }, () => {
  const r = run([{ file: a, sections: ['## Elevation & Depth', 'colors'] }, { file: b, sections: ['Shapes'] }]);
  assert.equal(r.status, 0, r.stderr);
  const saved = JSON.parse(fs.readFileSync(path.join(root, `t${n}`, '画面のファイルと当てる節の組.json'), 'utf8'));
  assert.deepEqual(saved, [{ file: a, sections: ['Elevation', 'Colors'] }, { file: b, sections: ['Shapes'] }]);
});

test('2 つの節を 1 つの値に書いたものと、ない名前は、そのまま外れにして書き直さない', { skip: AJV_SKIP }, () => {
  for (const bad of ['Colors & Typography', 'Depth', 'Depth & Elevation']) {
    const pairs = [{ file: a, sections: [bad, 'Elevation & Depth'] }];
    const r = run(pairs);
    stop(r, 1, '/0/sections/0', 'step 5-2');
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root, `t${n}`, '画面のファイルと当てる節の組.json'), 'utf8')), pairs);
  }
});
