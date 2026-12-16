#!/usr/bin/env node
// 目的: check-placed-sentences.mjs が、規則に振り分けた文が下書きの出典か入れなかった決まりにちょうど 1 回あるときは通し、どこにもない文か 2 回ある文が 1 つでもあると止めること、run-checks.mjs がこの点で検査を通さないことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の check-placed-sentences.mjs、run-checks.mjs、scripts/tests/sample/ の下書き
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { unplaced } from '../check-placed-sentences.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const D = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-placed-'));
after(() => fs.rmSync(D, { recursive: true, force: true }));

const sentence = (n, text) => ({ key: `1:${n}`, file: 'a.md', line: n, text });
const candidates = { sentences: [sentence(1, '- ツールバーは画面の題名の直下に置く。'), sentence(2, '<b>必ず</b>  `<button>` を使う。'), sentence(3, '影は使わない。'), sentence(4, '背景です。')] };
const sel = { 文: { '1:1': '規則', '1:2': '規則', '1:3': '規則', '1:4': '決まりでない' } };
const DRAFT = '- 出典: S1 「ツールバーは画面の題名の直下に置く。」\n- 出典: S1 parts/button.md 「必ず `<button>` を使う。」\n';
const EXCLUDED = '- 決まりの引用: 「影は使わない。」\n';

test('出典、採らなかった決まり、入れなかった決まりの引用に 1 回ずつあれば通る', () => {
  assert.deepEqual(unplaced(candidates, sel, DRAFT, EXCLUDED), []);
  const other = DRAFT.replace('- 出典: S1 「ツール', '- 採らなかった決まり: S2 「ツール').replace('置く。」', '置く。」(採らなかった理由: 別の決まり)');
  assert.deepEqual(unplaced(candidates, sel, other, EXCLUDED), []);
});

test('どこにもない文と、2 回ある文を返す', () => {
  assert.deepEqual(unplaced(candidates, sel, DRAFT, '').map((u) => [u.line, u.found]), [[3, 0]]);
  assert.deepEqual(unplaced(candidates, sel, DRAFT, `${EXCLUDED}- 決まりの引用: ツールバーは画面の題名の直下に置く。\n`).map((u) => [u.line, u.found]), [[1, 2]]);
});

test('同じ文が 2 つあるときは、2 回を求める', () => {
  const twice = { sentences: [sentence(1, '影は使わない。'), sentence(2, '影は使わない。')] };
  const both = { 文: { '1:1': '規則', '1:2': '規則' } };
  assert.equal(unplaced(twice, both, '', EXCLUDED)[0].found, 1);
  assert.deepEqual(unplaced(twice, both, '- 出典: S1 「影は使わない。」\n', EXCLUDED), []);
});

// 結果のフォルダに候補と選択を、一時フォルダに「影は使わない。」の引用を持たない下書きを書く。
function setup(name) {
  const result = path.join(D, name, 'result');
  const tmp = path.join(D, name, 'tmp');
  for (const d of [result, tmp]) fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(result, '決定の候補.json'), JSON.stringify(candidates));
  fs.writeFileSync(path.join(result, '決定の選択.json'), JSON.stringify(sel));
  const draft = path.join(tmp, 'DESIGN.mdの下書き.md');
  fs.writeFileSync(draft, `${fs.readFileSync(path.join(HERE, 'sample', 'DESIGN.mdの下書き.md'), 'utf8')}${DRAFT}`);
  return { result, tmp, draft };
}

test('規則に振り分けた文が 1 つでもどこにもないと、コマンドは終了コード 1', () => {
  const { result, draft } = setup('command');
  const r = spawnSync(process.execPath, [path.join(HERE, '..', 'check-placed-sentences.mjs'), result, draft], { encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.equal(JSON.parse(r.stdout).unplaced[0].text, '影は使わない。');
});

test('決定の候補か選択がないと、コマンドは 0 件で通さずに終了コード 2', () => {
  const { result, draft } = setup('gone');
  fs.rmSync(path.join(result, '決定の選択.json'));
  const r = spawnSync(process.execPath, [path.join(HERE, '..', 'check-placed-sentences.mjs'), result, draft], { encoding: 'utf8' });
  assert.equal(r.status, 2);
  assert.match(r.stderr, /^理由: .+\nユーザーが次にすること: /);
});

test('入れなかった決まりに振り分けた文の引用を 1 つ消すと、止まる', () => {
  const c = { sentences: [sentence(1, '影は使わない。'), sentence(2, '角は丸めない。')] };
  const s = { 文: { '1:1': '入れなかった決まり', '1:2': '入れなかった決まり' } };
  const both = '- 決まりの引用: 「影は使わない。」\n- 決まりの引用: 「角は丸めない。」\n';
  assert.deepEqual(unplaced(c, s, '', both), []);
  const lost = unplaced(c, s, '', '- 決まりの引用: 「影は使わない。」\n');
  assert.deepEqual(lost.map((u) => [u.line, u.found, u.kind]), [[2, 0, '入れなかった決まり']]);
  assert.equal(unplaced(c, s, '', `${both}- 決まりの引用: 「角は丸めない。」\n`)[0].found, 2);
});

test('コマンドは、入れなかった決まりの引用が 1 つ足りないと終了コード 1', () => {
  const { result, tmp } = setup('excluded');
  fs.writeFileSync(path.join(result, '決定の候補.json'), JSON.stringify({ sentences: [sentence(1, '影は使わない。'), sentence(2, '角は丸めない。')] }));
  fs.writeFileSync(path.join(result, '決定の選択.json'), JSON.stringify({ 文: { '1:1': '入れなかった決まり', '1:2': '入れなかった決まり' } }));
  const draft = path.join(tmp, 'd.md');
  const excluded = path.join(tmp, 'e.md');
  fs.writeFileSync(draft, '');
  fs.writeFileSync(excluded, '- 決まりの引用: 「影は使わない。」\n- 決まりの引用: 「角は丸めない。」\n');
  const run = () => spawnSync(process.execPath, [path.join(HERE, '..', 'check-placed-sentences.mjs'), result, draft, excluded], { encoding: 'utf8' });
  assert.equal(run().status, 0);
  fs.writeFileSync(excluded, '- 決まりの引用: 「影は使わない。」\n');
  const r = run();
  assert.equal(r.status, 1);
  assert.equal(JSON.parse(r.stdout).unplaced[0].text, '角は丸めない。');
});

const TOOLS = path.join(HERE, '..', '..', '.tools');
const HAS_TOOLS = fs.existsSync(path.join(TOOLS, 'node_modules', '@google', 'design.md', 'dist', 'linter', 'index.js'));

test('道具があるときは、run-checks が、どこにもない文で検査を通さない', { skip: !HAS_TOOLS }, () => {
  const { result, tmp } = setup('run-checks');
  const r = spawnSync(process.execPath, [path.join(HERE, '..', 'run-checks.mjs'), '--tools', TOOLS, '--tmp', tmp, '--result', result, '--last'], { encoding: 'utf8' });
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /unplaced a\.md:3 影は使わない。\(引用にある回数 0\)/);
});

test('入れなかった決まりの引用は、頭の出典を外して比べ、1 行の 2 つの引用は 2 回と数える', () => {
  const c = { sentences: [sentence(1, '影は使わない。'), sentence(2, '角は丸めない。')] };
  const s = { 文: { '1:1': '入れなかった決まり', '1:2': '入れなかった決まり' } };
  assert.deepEqual(unplaced(c, s, '', '- 決まりの引用: S1 parts/a.md 「影は使わない。」\n- 決まりの引用: S2 「角は丸めない。」\n'), []);
  assert.deepEqual(unplaced(c, s, '', '- 決まりの引用: 「影は使わない。」「角は丸めない。」\n'), []);
  const lost = unplaced(c, s, '', '- 決まりの引用: 「影は使わない。」\n');
  assert.deepEqual(lost.map((u) => [u.line, u.found, u.kind]), [[2, 0, '入れなかった決まり']]);
  const lostFromPair = unplaced(c, s, '', '- 決まりの引用: S1 parts/a.md 「影は使わない。」\n');
  assert.deepEqual(lostFromPair.map((u) => [u.line, u.found]), [[2, 0]]);
});
