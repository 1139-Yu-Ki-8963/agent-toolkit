#!/usr/bin/env node
// 目的: run-form.mjs が、記入用紙の用意、続き、登録、同じ理由のくり返し、名前の違い、道具の故障を、終了コードで分けることを確かめる
// 引数: なし
// 読むもの: ../run-form.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 は全部合格。1 は不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '../run-form.mjs');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'run-form-test-'));
process.on('exit', () => fs.rmSync(root, { recursive: true, force: true }));
let n = 0;
// 登録の道具の代わり。answers の順に、終了コードと標準出力を返す
function place(answers) {
  const home = path.join(root, String(n += 1)); const tool = path.join(home, '道具/tools/cloud/form.mjs'); const temp = path.join(home, '一時'); const out = path.join(home, 'skills/summarizing-logs');
  fs.mkdirSync(path.dirname(tool), { recursive: true }); fs.mkdirSync(temp);
  fs.writeFileSync(path.join(home, '答え.json'), JSON.stringify(answers));
  fs.writeFileSync(tool, `import fs from 'node:fs'; const f = ${JSON.stringify(path.join(home, '答え.json'))}; const [a, ...b] = JSON.parse(fs.readFileSync(f, 'utf8')); fs.writeFileSync(f, JSON.stringify(b)); fs.mkdirSync(process.argv[2], { recursive: true }); console.log(a[1]); if (a[0] === 2) console.error('理由: 動かない'); process.exitCode = a[0];`);
  return { home, temp, out, run: (mode, env = { SKILL_FORM_TOOL: tool }) => spawnSync(process.execPath, [script, mode, temp, out], { encoding: 'utf8', env: { ...process.env, ...env } }) };
}
const made = (out) => [0, `登録した。\nスキルのフォルダ: ${out}`];

test('用紙がなければ作り、次の用紙があれば 1、登録できれば 0 を返す', () => {
  const p = place([]); fs.writeFileSync(path.join(p.home, '答え.json'), JSON.stringify([[0, '1 回目の用紙を作った'], [0, '次の用紙: 用紙-2.jsonc'], made(p.out)]));
  assert.equal(p.run('start').status, 0);
  assert.equal(p.run('next').status, 1);
  assert.match(fs.readFileSync(path.join(p.temp, '登録の結果.txt'), 'utf8'), /用紙-2/);
  assert.equal(p.run('next').status, 0);
});
test('前に登録した用紙があれば写し、登録の道具を動かさない', () => {
  const p = place([[2, '']]); const kept = path.join(p.home, '道具/docs/design/skills/記入用紙/summarizing-logs');
  fs.mkdirSync(kept, { recursive: true }); fs.writeFileSync(path.join(kept, '用紙-1.jsonc'), '{}');
  assert.equal(p.run('start').status, 0);
  assert.ok(fs.existsSync(path.join(p.temp, '記入用紙/用紙-1.jsonc')));
});
test('同じ理由で 3 回続けて断られたら止まり、違う理由なら続ける', () => {
  const p = place([[1, 'A'], [1, 'B'], [1, 'B'], [1, 'B']]);
  assert.deepEqual([1, 2, 3, 4].map(() => p.run('next').status), [1, 1, 1, 2]);
});
test('スキルの名前が出力先のフォルダと違えば止まる', () => {
  const r = place([made('/x/other-skill')]).run('next');
  assert.equal(r.status, 2); assert.match(r.stderr, /other-skill/);
});
test('登録の道具が動かないか、見つからなければ、理由を出して止まる', () => {
  const p = place([[2, '']]); const r = p.run('next');
  assert.equal(r.status, 2); assert.match(r.stderr, /理由: 動かない/);
  assert.match(p.run('next', { SKILL_FORM_TOOL: '', HOME: path.join(p.home, '一時') }).stderr, /見つからない/);
});
