#!/usr/bin/env node
// 目的: make-sample.mjs が、見本のフォルダに指摘の一覧.json、指摘の一覧.html、調べ終わりの文.txt を書き、2 回流して同じ中身になることと、引数がないときに終了コード 2 で止まることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の make-sample.mjs と、それが流すスクリプト
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'make-sample.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'make-sample-test-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const run = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8' });
// 2 回の中身を同じ順で比べるため、名前の順に並べる。
const files = (d) => fs.readdirSync(d).sort().map((n) => [n, fs.readFileSync(path.join(d, n), 'utf8')]);

test('見本を書き、2 回流して同じ中身になる', { skip: AJV_SKIP }, () => {
  const a = path.join(tmp, 'a');
  assert.equal(run(a).status, 0);
  // 書いた順によらず、同じ集まりかを比べるため、並べ替える。
  assert.deepEqual(fs.readdirSync(a).sort(), ['指摘の一覧-2件を選んだ状態.html', '指摘の一覧-今後も直さないの状態.html', '指摘の一覧-値が空の状態.html', '指摘の一覧.html', '指摘の一覧.json', '調べ終わりの文.txt'].sort());
  assert.match(fs.readFileSync(path.join(a, '調べ終わりの文.txt'), 'utf8'), /^調べ終わりました。指摘は 3 件です。一覧のファイル: \/work\/ui-check-results\/my-app\/2026-12-04-1030\/指摘の一覧\.html\n/);
  // 見本の一覧は SARIF 2.1.0 で、一時フォルダのパスを含まない
  const json = fs.readFileSync(path.join(a, '指摘の一覧.json'), 'utf8');
  assert.equal(JSON.parse(json).version, '2.1.0');
  assert.equal(json.includes('make-sample-'), false);
  assert.equal(run(a).status, 0);
  const first = files(a);
  assert.equal(run(a).status, 0);
  assert.deepEqual(files(a), first);
});

test('引数がないときは、終了コード 2 と標準エラーの 2 行', { skip: AJV_SKIP }, () => {
  const r = run();
  assert.equal(r.status, 2);
  assert.match(r.stderr, /^理由: .+\nユーザーが次にすること: .+/);
});
