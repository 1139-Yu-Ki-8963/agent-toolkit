#!/usr/bin/env node
// 目的: SKILL.md の step が「ほか → 中止(理由と次にすることは、スクリプトが標準エラーに出す)」で中止するスクリプトのうち、使い方の誤りと記入の確かめの止まり方で中止の 2 行を出すように直したもの(facts.js、check-db-kit.js、make-items.js、list-items-and-make-values.js、make-switch.js)が、0 でない終了コードのときに、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行を出すことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の facts.js、check-db-kit.js、make-items.js、list-items-and-make-values.js、make-switch.js
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const scripts = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'stop-lines-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const run = (name, ...args) => spawnSync(process.execPath, [path.join(scripts, name), ...args], { encoding: 'utf8', cwd: tmp });
// 中止の 2 行が、この順に標準エラーにあるか
const twoLines = (r) => /^理由: .+\nユーザーが次にすること: .+$/m.test(r.stderr);

test('使い方の誤りで、終了コード 2 と中止の 2 行を出す', () => {
  for (const [name, args] of [['facts.js', []], ['facts.js', ['--form', 'ない種類']], ['check-db-kit.js', []], ['make-items.js', []], ['list-items-and-make-values.js', []], ['make-switch.js', []]]) {
    const r = run(name, ...args);
    assert.equal(r.status, 2, name);
    assert.ok(twoLines(r), `${name}: ${r.stderr}`);
  }
});

test('facts.js は、記入の答えが決まらないときに終了コード 3 と、決まらない場所を理由に持つ中止の 2 行を出す', () => {
  const file = path.join(tmp, 'overwrite.json');
  fs.writeFileSync(file, JSON.stringify({ answer: '決まらない' }));
  const r = run('facts.js', 'overwrite', file, '--tmp', tmp);
  assert.equal(r.status, 3, r.stdout + r.stderr);
  assert.match(r.stdout, /^決まらない: /m);
  assert.ok(twoLines(r), r.stderr);
  assert.match(r.stderr, /^理由: 記入の答えが決まらない\(決まらない: /m);
});

test('facts.js は、記入が形に外れたときに終了コード 1 と中止の 2 行を出す', () => {
  const file = path.join(tmp, 'overwrite-bad.json');
  fs.writeFileSync(file, JSON.stringify({ wrong: 1 }));
  const r = run('facts.js', 'overwrite', file, '--tmp', path.join(tmp, 'other'));
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.match(r.stdout, /^外れ: /m);
  assert.match(r.stderr, /^理由: 記入が確かめに外れた\(外れ: /m);
  assert.ok(twoLines(r), r.stderr);
});
