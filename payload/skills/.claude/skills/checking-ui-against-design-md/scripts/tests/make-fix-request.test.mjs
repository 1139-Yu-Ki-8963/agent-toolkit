#!/usr/bin/env node
// 目的: make-fix-request.mjs が、番号なしのとき、選択のファイルがなければ終了コード 3 と利用者に頼む 1 行、一覧の版か確かめの印が違えば 1、合えば 0 と依頼の文を出し、番号ありのとき、新しく出て fixed_line が true の番号だけを渡せて、選択のファイルを書き、同じ中身の 2 回目は「(変更なし)」、違う中身のファイルがあれば 1、数字でない引数は 2 になることを確かめる(例の値は架空)
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の make-fix-request.mjs と reply-mark.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { listVersion, selectionKey, fnv } from '../reply-mark.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'make-fix-request.mjs');
const base = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'make-fix-request-')));
after(() => fs.rmSync(base, { recursive: true, force: true }));
const run = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8' });
const TWO = /^理由: [^\n]+\nユーザーが次にすること: [^\n]+\n$/;
let n = 0;
const makeResults = (rounds = []) => {
  const dir = path.join(base, `r${++n}`);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, '指摘の一覧.json'), JSON.stringify([{ number: 1 }, { number: 2 }]));
  for (const [round, list] of rounds) {
    fs.mkdirSync(path.join(dir, `調べ直し-${round}`));
    fs.writeFileSync(path.join(dir, `調べ直し-${round}`, '調べ直しの結果.json'), JSON.stringify(list));
  }
  return dir;
};
const selection = (dir, name, fix, skip, plans, mark) => {
  const bytes = fs.readFileSync(path.join(dir, `${name}.json`));
  const sel = { 一覧: `${name}.json`, 一覧の版: listVersion(bytes), fix, skip, plans, 確かめの印: mark ?? fnv(selectionKey(fix, skip.map((s) => s.number), plans)) };
  fs.writeFileSync(path.join(dir, '直す指摘の選択.json'), JSON.stringify(sel));
  return sel;
};

test('番号なしで選択のファイルがないと、終了コード 3 で、HTML の場所と保存の仕方の 1 行を出す', () => {
  const dir = makeResults();
  const r = run(dir);
  assert.equal(r.status, 3);
  assert.equal(r.stdout, `${dir}/指摘の一覧.html の「直す指摘を選ぶ」で直す指摘を選び、「選んだ結果を保存」で、同じフォルダに 直す指摘の選択.json を保存してから、「直して」と頼んでください。\n`);
});

test('番号なしで、一覧の版か確かめの印が違うと終了コード 1、合うと 0 で依頼の文を出す', () => {
  const dir = makeResults();
  const sel = selection(dir, '指摘の一覧', [2, 1], [{ number: 3, reason: 'x' }], { 1: 2 });
  const ok = run(dir);
  assert.equal(ok.status, 0, ok.stderr);
  assert.equal(ok.stdout, `${dir} の指摘を直して。\n`);
  fs.writeFileSync(path.join(dir, '直す指摘の選択.json'), JSON.stringify({ ...sel, 確かめの印: '00000000' }));
  let r = run(dir);
  assert.equal(r.status, 1);
  assert.match(r.stderr, TWO);
  fs.writeFileSync(path.join(dir, '直す指摘の選択.json'), JSON.stringify({ ...sel, 一覧の版: 'aaaaaaaaaaaa' }));
  r = run(dir);
  assert.equal(r.status, 1);
  assert.match(r.stderr, TWO);
  assert.match(r.stderr, /一覧の版\(aaaaaaaaaaaa\)が、直す対象の一覧 .+ の版\(.+\)と合わない。/);
});

test('番号なしで、「一覧」がない選択のファイルと、「一覧」の名前が違う選択のファイルは、一覧の名前が違う理由を出す', () => {
  const dir = makeResults();
  const sel = selection(dir, '指摘の一覧', [1], [], {});
  const { 一覧, ...noName } = sel;
  fs.writeFileSync(path.join(dir, '直す指摘の選択.json'), JSON.stringify(noName));
  let r = run(dir);
  assert.equal(r.status, 1);
  assert.match(r.stderr, TWO);
  assert.match(r.stderr, /直す指摘の選択\.json の一覧の名前\(なし\)が、直す対象の一覧の名前\(指摘の一覧\.json\)と違う。/);
  assert.ok(!r.stderr.includes('一覧の版'), r.stderr);
  fs.writeFileSync(path.join(dir, '直す指摘の選択.json'), JSON.stringify({ ...sel, 一覧: '調べ直しの結果.json' }));
  r = run(dir);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /一覧の名前\(調べ直しの結果\.json\)が、直す対象の一覧の名前\(指摘の一覧\.json\)と違う。/);
});

test('直す対象の一覧は、調べ直しの回の数が最も大きいもので、10 回目を 2 回目より新しいとする', () => {
  const dir = makeResults([[2, [{ number: 1 }]], [10, [{ number: 5 }]]]);
  assert.equal(run(dir).stdout.includes('調べ直し-10/調べ直しの結果.html'), true);
});

test('番号ありは、新しく出て fixed_line が true の番号だけを渡せ、選択のファイルを書く', () => {
  const dir = makeResults([[2, [{ number: 1, status: '残っている' }, { number: 4, status: '新しく出た', fixed_line: true }, { number: 5, status: '新しく出た', fixed_line: false }, { number: 6, status: '新しく出た', fixed_line: true }]]]);
  let r = run(dir, '6', '4');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, `${dir} の指摘を直して。\n`);
  const sel = JSON.parse(fs.readFileSync(path.join(dir, '調べ直し-2', '直す指摘の選択.json'), 'utf8'));
  assert.deepEqual(sel.fix, [4, 6]);
  assert.deepEqual(sel.skip, []);
  assert.deepEqual(sel.plans, {});
  assert.equal(sel.勧める案で, true);
  assert.equal(sel.選んだもの, 'checking-ui-against-design-md の step 9-3');
  assert.equal(sel.一覧, '調べ直しの結果.json');
  assert.equal(sel.確かめの印, fnv(selectionKey([4, 6], [], {})));
  // 書いた選択のファイルは、番号なしの確かめにも合う
  assert.equal(run(dir).status, 0);
  // 同じ中身の 2 回目
  r = run(dir, '4', '6');
  assert.equal(r.status, 0);
  assert.equal(r.stderr, '(変更なし)\n');
  // 渡せない番号
  for (const bad of ['1', '5', '9']) {
    r = run(dir, bad);
    assert.equal(r.status, 1, bad);
    assert.match(r.stderr, TWO);
  }
});

test('番号ありで、違う中身の選択のファイルがあると、書き換えずに終了コード 1', () => {
  const dir = makeResults([[2, [{ number: 4, status: '新しく出た', fixed_line: true }]]]);
  const file = path.join(dir, '調べ直し-2', '直す指摘の選択.json');
  fs.writeFileSync(file, '{"fix":[1]}');
  const r = run(dir, '4');
  assert.equal(r.status, 1);
  assert.match(r.stderr, TWO);
  assert.equal(fs.readFileSync(file, 'utf8'), '{"fix":[1]}');
});

test('数字でない引数と、一覧がないフォルダは終了コード 2', () => {
  const dir = makeResults();
  for (const args of [[dir, 'x'], [dir, '1.5'], [], [path.join(base, 'ない')]]) {
    const r = run(...args);
    assert.equal(r.status, 2, args.join(' '));
    assert.match(r.stderr, TWO);
  }
});
