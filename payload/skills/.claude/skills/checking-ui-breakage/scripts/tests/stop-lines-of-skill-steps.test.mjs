#!/usr/bin/env node
// 目的: SKILL.md の step が「ほか → 中止(理由と次にすることは、スクリプトが標準エラーに出す)」で中止するスクリプトのうち、使い方の誤りと記入の確かめの止まり方で中止の 2 行を出すように直したもの(決まり/まとめ.sql/check-facts.sql、check-db-kit.js、make-items.js、list-items-and-make-values.js、make-switch.js)が、0 でない終了コードのときに、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行を出すことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の 決まり/まとめ.sql/check-facts.sql、check-db-kit.js、make-items.js、list-items-and-make-values.js、make-switch.js
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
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
const RULES = fileURLToPath(new URL('../決まり/まとめ.sql/check-facts.sql', import.meta.url));
// 中止の 2 行が、この順に標準エラーにあるか
const twoLines = (r) => /^理由: .+\nユーザーが次にすること: .+$/m.test(r.stderr);

test('使い方の誤りで、終了コード 2 と中止の 2 行を出す', () => {
  for (const [name, args] of [['../../共通/scripts/shared/書き出す.mjs', [RULES]], ['../../共通/scripts/shared/書き出す.mjs', [RULES, '種類:=ない種類', '記入:=x', 'tmp:=x']], ['../../共通/scripts/shared/順に動かす.mjs', ['check-db-kit']], ['make-items.js', []], ['../../共通/scripts/shared/順に動かす.mjs', ['list-items-and-make-values']], ['make-switch.js', []]]) {
    const r = run(name, ...args);
    assert.equal(r.status, 2, name);
    assert.ok(twoLines(r), `${name}: ${r.stderr}`);
  }
});

test('決まり/まとめ.sql/check-facts.sql は、記入の答えが決まらないときに終了コード 6 と、決まらない場所を理由に持つ中止の 2 行を出す', () => {
  const file = path.join(tmp, 'overwrite.json');
  fs.writeFileSync(file, JSON.stringify({ answer: '決まらない' }));
  const r = run('../../共通/scripts/shared/書き出す.mjs', RULES, '種類:=overwrite', '記入:=' + file, 'tmp:=' + tmp);
  assert.equal(r.status, 6, r.stdout + r.stderr);
  assert.match(r.stdout, /^決まらない: /m);
  assert.ok(twoLines(r), r.stderr);
  assert.match(r.stderr, /^理由: 記入の答えが決まらない\(決まらない: /m);
});

test('決まり/まとめ.sql/check-facts.sql は、記入が形に外れたときに終了コード 1 と中止の 2 行を出す', () => {
  const file = path.join(tmp, 'overwrite-bad.json');
  fs.writeFileSync(file, JSON.stringify({ wrong: 1 }));
  const r = run('../../共通/scripts/shared/書き出す.mjs', RULES, '種類:=overwrite', '記入:=' + file, 'tmp:=' + path.join(tmp, 'other'));
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.match(r.stdout, /^外れ: /m);
  assert.match(r.stderr, /^理由: 記入が確かめに外れた\(外れ: /m);
  assert.ok(twoLines(r), r.stderr);
});
