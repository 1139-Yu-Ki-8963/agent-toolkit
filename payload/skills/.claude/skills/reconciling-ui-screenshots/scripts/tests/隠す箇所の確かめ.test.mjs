#!/usr/bin/env node
// 目的: 決まり/隠す箇所の確かめ.sql が、合う記入で masks.json を書いて 0、答えの抜け、引用の違い、危ないセレクタで 1、答えが「いいえ」か「決まらない」のとき 3、材料がないとき 2 で終わるかを確かめる
// 引数: なし
// 読むもの: なし
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import { writeJson } from '../見た目の差.mjs';
import { fullItem, fullResult } from './fixtures.mjs';
import { checkMasks } from './check-masks-run.mjs';

const mask = (o = {}) => ({ url: '/clock', selector: '#t', file: 'src/clock.html', line: 2, quote: 'new Date()', ...o });

test('決まり/隠す箇所の確かめ.sql は、終了コードで直せる外れと中止を分け、合うときだけ masks.json を書く', { skip: AJV_SKIP }, () => {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-masks-'));
  try {
    const repo = path.join(tmp, 'repo');
    fs.mkdirSync(path.join(repo, 'src'), { recursive: true });
    fs.writeFileSync(path.join(repo, 'src', 'clock.html'), '<p id="t"></p>\n<script>t.textContent = new Date().toISOString()</script>\n');
    const work = path.join(tmp, 'work');
    const unstable = fullResult([fullItem(1, '安定しない', { url: '/clock' }), fullItem(2, '同じ', { url: '/x' })], '基準を作る');
    const run = () => checkMasks(work, repo);
    assert.equal(run().status, 2);
    writeJson(path.join(work, 'result', '結果.json'), unstable);
    writeJson(path.join(work, 'masks-answer.json'), { answers: [{ url: '/clock', answer: 'はい' }], masks: [mask()] });
    let r = run();
    assert.equal(r.status, 0, r.stderr);
    assert.ok(fs.existsSync(path.join(work, 'masks.json')));
    fs.rmSync(path.join(work, 'masks.json'));
    writeJson(path.join(work, 'masks-answer.json'), { answers: [{ url: '/clock', answer: 'はい' }], masks: [mask({ quote: 'new Date(1)' })] });
    r = run();
    assert.equal(r.status, 1);
    assert.match(r.stdout, /引用がない/);
    writeJson(path.join(work, 'masks-answer.json'), { answers: [{ url: '/clock', answer: '決まらない' }], masks: [] });
    r = run();
    assert.equal(r.status, 3);
    assert.match(r.stdout, /安定しない画面 \/clock\(決まらない\)/);
    assert.ok(!fs.existsSync(path.join(work, 'masks.json')));
    // 隠す箇所を決めて合った回数が 2 回に達すると、3 回目は、記入を確かめずに中止する。
    writeJson(path.join(work, 'masks-answer.json'), { answers: [{ url: '/clock', answer: 'はい' }], masks: [mask()] });
    assert.equal(run().status, 0, '2 回目に合う');
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(work, 'masks-rounds.json'), 'utf8')), { rounds: 2 });
    r = run();
    assert.equal(r.status, 3);
    assert.match(r.stdout, /隠す箇所を 2 回決めても/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('安定しない画面すべてへの答えと、答えと隠す箇所の食い違いと、危ないセレクタを外れにする', { skip: AJV_SKIP }, () => {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-masks-'));
  try {
    fs.mkdirSync(path.join(tmp, 'src'));
    fs.writeFileSync(path.join(tmp, 'src', 'clock.html'), '1\nnew Date()\n');
    writeJson(path.join(tmp, 'result', '結果.json'), fullResult([fullItem(1, '安定しない', { url: '/clock' })], '基準を作る'));
    for (const [answers, masks, want] of [
      [[], [], /への答えが 0 件/],
      [[{ url: '/clock', answer: 'はい' }, { url: '/x', answer: 'いいえ' }], [mask()], /\/x は安定しない画面でない/],
      [[{ url: '/clock', answer: 'はい' }], [], /隠す箇所がない/],
      [[{ url: '/clock', answer: 'いいえ' }], [mask()], /答えが「いいえ」なのに/],
      [[{ url: '/clock', answer: 'はい' }], [mask({ selector: 'a{color:red}' })], /CSS の規則を壊す文字/],
    ]) {
      writeJson(path.join(tmp, 'masks-answer.json'), { answers, masks });
      const r = checkMasks(tmp, tmp);
      assert.equal(r.status, 1, r.stdout + r.stderr);
      assert.match(r.stdout, want);
      assert.ok(!fs.existsSync(path.join(tmp, 'masks.json')));
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
