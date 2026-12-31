#!/usr/bin/env node
// 目的: make-sample.mjs が、見本のフォルダに users.env とユーザーがすること.txt を書き、2 回流して同じ中身になるかと、引数がないときに 2 で終わるか、途中のスクリプトが止まったときと、見本のフォルダに書けないときに、一時フォルダを消して 2 で終わるか、一時フォルダを作れないときに 2 で終わるかを確かめる。
// 引数: なし
// 読むもの: 1 つ上の scripts/make-sample.mjs と、確かめる.mjs が読む Ajv 一式
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';

// Ajv を使うスクリプトを通るので、Ajv 一式がそろわないときは飛ばす
test('make-sample.mjs の動き', { skip: AJV_SKIP }, () => {
  const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'make-sample.mjs');
  const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
  const root = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'make-sample-test-'));
  try {
    const out = path.join(root, 'sample');
    let r = run(out);
    assert.equal(r.status, 0, `見本を書く(${r.stderr})`);
    const envFile = path.join(out, 'library-app', 'e2e', 'secrets', 'users.env');
    const env = fs.readFileSync(envFile, 'utf8');
    assert.ok(env.includes('E2E_USER_ADMIN_ID=admin') && env.includes('E2E_USER_STAFF_PASSWORD=\n'), 'users.env に利用者ごとの 3 行を書き、PASSWORD は空');
    const frame = fs.readFileSync(path.join(out, 'ユーザーがすること.txt'), 'utf8');
    assert.ok(frame.startsWith('━━ ここから、') && frame.includes(envFile), 'ユーザーがすること.txt は、枠で始まり、users.env のパスを持つ');
    assert.equal(run(out).status, 0, '同じフォルダにもう一度流しても 0');
    assert.equal(fs.readFileSync(path.join(out, 'ユーザーがすること.txt'), 'utf8'), frame, '同じフォルダに 2 回流して、ユーザーがすること.txt が同じ');
    const second = path.join(root, 'sample2');
    assert.equal(run(second).status, 0, '2 回目も 0');
    assert.equal(fs.readFileSync(path.join(second, 'library-app', 'e2e', 'secrets', 'users.env'), 'utf8'), env, '2 回流して users.env が同じ');
    assert.equal(run().status, 2, '引数がないときは 2');
    // users.env を置くフォルダの親と同じ名前のファイルを先に置き、途中のスクリプトを止める
    const broken = path.join(root, 'sample3');
    const work = path.join(root, 'work');
    fs.mkdirSync(path.join(broken, 'library-app'), { recursive: true });
    fs.mkdirSync(work);
    fs.writeFileSync(path.join(broken, 'library-app', 'e2e'), '');
    r = spawnSync(process.execPath, [script, broken], { encoding: 'utf8', env: { ...process.env, TMPDIR: work } });
    assert.ok(r.status === 2 && r.stderr.includes('で終わった('), `途中のスクリプトが止まったときは 2(${r.status} ${r.stderr})`);
    assert.deepEqual(fs.readdirSync(work), [], '途中で止まっても、一時フォルダを消す');
    // ファイルの下にはフォルダを作れないので、見本のフォルダと一時フォルダに書けない状態になる
    const file = path.join(root, 'file');
    fs.writeFileSync(file, '');
    r = spawnSync(process.execPath, [script, path.join(file, 'sample')], { encoding: 'utf8', env: { ...process.env, TMPDIR: work } });
    assert.ok(r.status === 2 && r.stderr.startsWith('見本を書けない(') && r.stderr.includes('確かめてから'), `見本のフォルダに書けないときは 2(${r.status} ${r.stderr})`);
    assert.deepEqual(fs.readdirSync(work), [], '見本のフォルダに書けないときも、一時フォルダを消す');
    r = spawnSync(process.execPath, [script, path.join(root, 'sample4')], { encoding: 'utf8', env: { ...process.env, TMPDIR: file } });
    assert.ok(r.status === 2 && r.stderr.startsWith('見本を書けない('), `一時フォルダを作れないときは 2(${r.status} ${r.stderr})`);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
