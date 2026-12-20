#!/usr/bin/env node
// 目的: check-masks.mjs が、合う記入で masks.json を書いて 0、答えの抜け、引用の違い、危ないセレクタで 1、答えが「いいえ」か「決まらない」のとき 3、材料がないとき 2 で終わるかを確かめる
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
import { coverage } from '../check-masks.mjs';
import { writeJson } from '../vrt-lib.mjs';
import { fullItem, fullResult } from './fixtures.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'check-masks.mjs');
const mask = (o = {}) => ({ url: '/clock', selector: '#t', file: 'src/clock.html', line: 2, quote: 'new Date()', ...o });

test('coverage は、安定しない画面すべてへの答えと、答えと隠す箇所の食い違いと、危ないセレクタを外れにする', () => {
  const ok = { answers: [{ url: '/clock', answer: 'はい' }], masks: [mask()] };
  assert.deepEqual(coverage(ok, ['/clock']), []);
  assert.match(coverage({ answers: [], masks: [] }, ['/clock'])[0], /答えが 0 件/);
  assert.match(coverage(ok, [])[0], /安定しない画面でない/);
  assert.match(coverage({ answers: [{ url: '/clock', answer: 'はい' }], masks: [] }, ['/clock'])[0], /隠す箇所がない/);
  assert.match(coverage({ answers: [{ url: '/clock', answer: 'いいえ' }], masks: [mask()] }, ['/clock'])[0], /答えが「いいえ」なのに/);
  assert.match(coverage({ ...ok, masks: [mask({ selector: 'a{color:red}' })] }, ['/clock']).join(''), /CSS の規則を壊す文字/);
});

test('check-masks.mjs は、終了コードで直せる外れと中止を分け、合うときだけ masks.json を書く', { skip: AJV_SKIP }, () => {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-masks-'));
  try {
    const repo = path.join(tmp, 'repo');
    fs.mkdirSync(path.join(repo, 'src'), { recursive: true });
    fs.writeFileSync(path.join(repo, 'src', 'clock.html'), '<p id="t"></p>\n<script>t.textContent = new Date().toISOString()</script>\n');
    const work = path.join(tmp, 'work');
    const unstable = fullResult([fullItem(1, '安定しない', { url: '/clock' }), fullItem(2, '同じ', { url: '/x' })], '基準を作る');
    const run = () => spawnSync(process.execPath, [script, '--tmp', work, '--repo', repo], { encoding: 'utf8' });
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
    assert.match(r.stderr, /引用がない/);
    writeJson(path.join(work, 'masks-answer.json'), { answers: [{ url: '/clock', answer: '決まらない' }], masks: [] });
    r = run();
    assert.equal(r.status, 3);
    assert.match(r.stderr, /理由: 安定しない画面 \/clock\(決まらない\)/);
    assert.ok(!fs.existsSync(path.join(work, 'masks.json')));
    // 隠す箇所を決めて合った回数が 2 回に達すると、3 回目は、記入を確かめずに中止する。
    writeJson(path.join(work, 'masks-answer.json'), { answers: [{ url: '/clock', answer: 'はい' }], masks: [mask()] });
    assert.equal(run().status, 0, '2 回目に合う');
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(work, 'masks-rounds.json'), 'utf8')), { rounds: 2 });
    r = run();
    assert.equal(r.status, 3);
    assert.match(r.stderr, /隠す箇所を 2 回決めても/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
