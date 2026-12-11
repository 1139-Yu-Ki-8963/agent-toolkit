#!/usr/bin/env node
// 目的: assets/fill-users-env.mjs の --each が、isTTY と setRawMode を持つ擬似の画面の入力の流れに 3 人分のパスワードと改行を一度に流し込んでも(改行が \n のときと \r\n のときと、1 字ずつ届くときと、矢印キーを途中で押したときと、括弧付き貼り付けで貼ったとき)、3 人とも打った字と同じ期待の値で secrets/users.env に書き、画面への出力にパスワードの字を出さないことを、架空の値で確かめる。本物の端末では流さない。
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
    // 矢印キー(CSI の ESC [ D と、SS3 の ESC O C)を途中で押しても、値は打った字と同じ
    ['矢印キーを途中で押す', (t) => t.type(expected.map((p, k) => `${p.slice(0, 2)}${k % 2 === 0 ? '\u001b[D' : '\u001bOC'}${p.slice(2)}\n`).join('')), true],
    // 括弧付き貼り付けの記号(ESC [200~ と ESC [201~)は除き、中身を値にする
    ['括弧付き貼り付けで 1 人ずつ貼る', (t) => { for (const p of expected) t.type(`\u001b[200~${p}\u001b[201~\r`); }],
    // 制御の並びが、届いた字の塊の境目で切れても、並び全体を読み飛ばす
    ['括弧付き貼り付けと矢印キーが 1 字ずつ届く', (t) => { for (const ch of expected.map((p) => `\u001b[200~${p}\u001b[201~\u001b[1;5A\n`).join('')) t.type(ch); }, true],
    // 単独で押した Esc キー(ESC のあとの字が別の塊で届く)は、ESC だけを捨て、あとの字を値に入れる
    ['Esc キーを単独で押す', (t) => { for (const p of expected) { t.type(`${p.slice(0, 2)}\u001b`); t.type(`${p.slice(2)}\n`); } }],
    // Delete キー(ESC [3~)は、値に入れずに、使えないキーと知らせる
    ['Delete キーを途中で押す', (t) => t.type(expected.map((p) => `${p.slice(0, 1)}\u001b[3~${p.slice(1)}\n`).join('')), 'key'],
    // Esc キーを押した直後に [ と 1 字を打つと、並びとして読み飛ばし、直前の字が入っていない可能性を知らせる。知らせのとおりに Backspace で消して打ち直すと、値は打ち直した字と同じ
    ['Esc キーの直後に [ を打って打ち直す', (t) => { for (const p of expected) { t.type(`${p.slice(0, 2)}\u001b`); t.type('[x'); t.type(`\u007f\u007f${p.slice(0, 2)}${p.slice(2)}\n`); } }, 'key'],
    // Esc キーの直後に [ と数字だけを打って Enter を押しても、Enter で入力を終え、知らせを出す(続けて正しい値を入れ直す)
    ['Esc キーの直後に [ と数字を打って Enter を押す', (t) => { for (const p of expected) { t.type(`${p.slice(0, 2)}\u001b[12\n`); } }, 'key', 'cut'],
  ];
  for (const [i, [name, feed, arrows, cut]] of cases.entries()) {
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
    // cut のケースは、並びに飲まれた字を除いた、Enter の前の 2 字を期待の値にする
    for (const a of three.accounts) assert.equal(env[`E2E_USER_${a.name}_PASSWORD`], cut ? pwById.get(a.id).slice(0, 2) : pwById.get(a.id), `${a.id} のパスワードを期待の値で書く(${name})`);
    assert.ok(!expected.some((p) => err.text.includes(p) || out.text.includes(p)), `画面への出力にパスワードの字が出ない(${name})`);
    assert.equal((err.text.match(/のパスワード\(画面に出ません\)/g) || []).length, 3, `3 人分の質問を出す(${name})`);
    assert.equal(tty.raw, false, `終わったあとは raw mode を戻す(${name})`);
    assert.equal(err.text.includes(mod.ARROW_NOTICE), arrows === true, `矢印キーを受けたときだけ、矢印キーは使えないと知らせる(${name})`);
    assert.equal(err.text.includes(mod.KEY_NOTICE), arrows === 'key', `編集のキーを受けたときだけ、使えないキーと知らせる(${name})`);
    if (arrows) assert.ok(err.text.includes('直前の字が入っていない可能性がある。Backspace で消してから打ち直す。'), `並びを読み飛ばしたときは、直前の字が入っていない可能性を知らせる(${name})`);
  }
  console.log('fill-users-env.test.mjs: すべて合格(擬似の画面の入力で確かめた。本物の端末では流していない)');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
