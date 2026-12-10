#!/usr/bin/env node
// 目的: assets/fill-users-env.mjs の --each が、isTTY と setRawMode を持つ擬似の画面の入力の流れに 3 人分のパスワードと改行を一度に流し込んでも(改行が \n のときと \r\n のときと、1 字ずつ届くとき)、3 人とも期待の値で secrets/users.env に書き、画面への出力にパスワードの字を出さないことを、架空の値で確かめる。本物の端末では流さない。
// 引数: なし
// 読むもの: 1 つ上の build-outputs.mjs と merge-accounts.mjs と、それが写す assets/fill-users-env.mjs、このテストと同じフォルダの 見本/集めたアカウントの結果.json と 見本/パスワードの見本.txt(架空の値)
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseEnv } from 'node:util';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { mergeAccounts } from '../merge-accounts.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const sample = path.join(here, '見本');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'fill-users-env-test-'));

// 擬似の画面の入力の流れ。isTTY と setRawMode を持ち、type で渡した字を data の出来事として届ける。
// 本物の標準入力と同じく、止めている間(pause のあと)に届いた字は溜めておき、resume のあとに届ける
class FakeTty extends EventEmitter {
  constructor() { super(); this.isTTY = true; this.raw = false; this.flowing = false; this.queue = []; }
  setRawMode(v) { this.raw = v; return this; }
  setEncoding() { return this; }
  resume() { this.flowing = true; setImmediate(() => this.flush()); return this; }
  pause() { this.flowing = false; return this; }
  type(chunk) { this.queue.push(chunk); this.flush(); }
  flush() { while (this.flowing && this.listenerCount('data') > 0 && this.queue.length > 0) this.emit('data', this.queue.shift()); }
}
// 画面への出力を集める流れ
const sink = () => { const s = { text: '', write(t) { s.text += String(t); return true; } }; return s; };

// 架空のパスワードを、見本のファイルから ID ごとに読む(テストの中にパスワードの字を書かないため)
const given = parseEnv(fs.readFileSync(path.join(sample, 'パスワードの見本.txt'), 'utf8'));
const pwById = new Map();
for (const [k, v] of Object.entries(given)) {
  const m = /^E2E_USER_(.+)_ID$/.exec(k);
  if (m) pwById.set(v, given[`E2E_USER_${m[1]}_PASSWORD`]);
}

try {
  const result = JSON.parse(fs.readFileSync(path.join(sample, '集めたアカウントの結果.json'), 'utf8'));
  const { list } = mergeAccounts(result, null, '2026-01-01 09:00');
  const three = { ...list, accounts: list.accounts.filter((a) => pwById.has(a.id)).slice(0, 3), count: 3 };
  assert.equal(three.accounts.length, 3, '見本から 3 人を選ぶ');
  const expected = three.accounts.map((a) => pwById.get(a.id));

  const cases = [
    ['改行が \\n の 3 人分を一度に流し込む', (t) => t.type(expected.map((p) => `${p}\n`).join(''))],
    ['改行が \\r\\n の 3 人分を一度に流し込む', (t) => t.type(expected.map((p) => `${p}\r\n`).join(''))],
    ['\\r と \\n が別々に届く', (t) => { for (const p of expected) { t.type(`${p}\r`); t.type('\n'); } }],
    ['1 字ずつ届く', (t) => { for (const ch of expected.map((p) => `${p}\n`).join('')) t.type(ch); }],
  ];
  for (const [i, [name, feed]] of cases.entries()) {
    const dir = path.join(tmp, `case-${i}`);
    fs.writeFileSync(path.join(tmp, `list-${i}.json`), JSON.stringify(three));
    const b = spawnSync(process.execPath, [path.join(here, '..', 'build-outputs.mjs'), path.join(tmp, `list-${i}.json`), dir], { encoding: 'utf8' });
    assert.equal(b.status, 0, `build-outputs.mjs が 0 で終わる(${name})`);
    // 写した fill-users-env.mjs を読み込む(読み込んだだけでは動かず、main に擬似の画面を渡して動かす)
    const mod = await import(`${pathToFileURL(path.join(dir, 'fill-users-env.mjs')).href}?case=${i}`);
    const tty = new FakeTty();
    const err = sink();
    const out = sink();
    const done = mod.main(['--each'], { stdin: tty, stderr: err, stdout: out });
    // 最初の質問が出たあとに、まとめて流し込む
    await new Promise((r) => setImmediate(r));
    feed(tty);
    await done;
    const env = parseEnv(fs.readFileSync(path.join(dir, 'secrets', 'users.env'), 'utf8'));
    for (const a of three.accounts) assert.equal(env[`E2E_USER_${a.name}_PASSWORD`], pwById.get(a.id), `${a.id} のパスワードを期待の値で書く(${name})`);
    assert.ok(!expected.some((p) => err.text.includes(p) || out.text.includes(p)), `画面への出力にパスワードの字が出ない(${name})`);
    assert.equal((err.text.match(/のパスワード\(画面に出ません\)/g) || []).length, 3, `3 人分の質問を出す(${name})`);
    assert.equal(tty.raw, false, `終わったあとは raw mode を戻す(${name})`);
  }
  console.log('fill-users-env.test.mjs: すべて合格(擬似の画面の入力で確かめた。本物の端末では流していない)');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
