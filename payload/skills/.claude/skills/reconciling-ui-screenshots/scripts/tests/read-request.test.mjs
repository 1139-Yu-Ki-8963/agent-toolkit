#!/usr/bin/env node
// 目的: read-request.mjs が、合う依頼の記入で確定した依頼(既定の値入り)を書いて 0、引用が依頼の文にないときと / で始まらない画面で 1、ファイルがないときに 2 で終わるかを確かめる
// 引数: なし
// 読むもの: なし
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AJV_SKIP } from './ajv-skip.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'read-request.mjs');
const run = (tmp, ...extra) => spawnSync(process.execPath, [script, '--tmp', tmp, ...extra], { encoding: 'utf8' });
const base = () => ({
  repo: { answer: 'ない', quote: 'ない' }, screens: { answers: ['/orders', '/orders/1'], quote: '/orders と /orders/1' },
  mode: { answer: '基準を作る', quote: '基準を作って' }, widths: { answers: [], quote: 'ない' }, schemes: { answers: [], quote: 'ない' }, user: { answer: 'ない', quote: 'ない' },
});

test('read-request.mjs は、合う記入で既定の値を入れて 0、引用違いと画面の形の違いで 1、ファイルがないときに 2 を返す', { skip: AJV_SKIP }, () => {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'read-request-'));
  try {
    assert.equal(run(tmp).status, 2, 'ファイルがないとき');
    fs.writeFileSync(path.join(tmp, 'request.txt'), '注文アプリの /orders と\n/orders/1 の基準を作って');
    fs.writeFileSync(path.join(tmp, 'request.json'), JSON.stringify(base()));
    const ok = run(tmp, '--cwd', '/work/app');
    assert.equal(ok.status, 0, ok.stderr);
    const c = JSON.parse(fs.readFileSync(path.join(tmp, 'confirmed-request.json'), 'utf8'));
    assert.deepEqual(c, { repo: path.resolve('/work/app'), screens: ['/orders', '/orders/1'], mode: '基準を作る', widths: [1280, 375], schemes: ['light'], user: '既定' });
    const bad = base(); bad.mode.quote = '基準を壊して';
    fs.writeFileSync(path.join(tmp, 'request.json'), JSON.stringify(bad));
    const r1 = run(tmp);
    assert.equal(r1.status, 1);
    assert.match(r1.stderr, /mode\.quote: 引用が依頼の文にない/);
    const bad2 = base(); bad2.screens.answers = ['orders'];
    fs.writeFileSync(path.join(tmp, 'request.json'), JSON.stringify(bad2));
    const r2 = run(tmp);
    assert.equal(r2.status, 1);
    assert.match(r2.stderr, /\/ で始まらない/);
    const bad3 = base(); bad3.widths.quote = '幅 400';
    fs.writeFileSync(path.join(tmp, 'request.json'), JSON.stringify(bad3));
    assert.match(run(tmp).stderr, /widths\.quote: 値がないのに引用が「ない」でない/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
