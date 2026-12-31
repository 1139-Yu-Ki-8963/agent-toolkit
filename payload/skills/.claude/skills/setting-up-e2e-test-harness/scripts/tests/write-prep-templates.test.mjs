#!/usr/bin/env node
// 目的: write-prep-templates.mjs が、雛形から準備のファイルを書いて JSON を出し、前からあり中身が違うスキルが作り直すファイルで終了コード 4 を返し、--yes とこの実行で書いたファイルでは書き、e2e のフォルダがないときに中止することを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の write-prep-templates.mjs と write-prep-templates.mjs と assets/ の雛形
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
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '../../共通/scripts/write-prep-templates.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'write-prep-templates-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const run = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8' });
const SHAPE = '実行のたびに立てて止める';

test('初めては全部を書き、部品の行を JSON に入れ、工程を渡さないときは cases/ を書かない', { skip: AJV_SKIP }, () => {
  const e2e = path.join(tmp, 'app1', 'e2e'); fs.mkdirSync(e2e, { recursive: true });
  const r = run(e2e, SHAPE, path.join(tmp, 'list1.json'));
  assert.equal(r.status, 0, r.stderr);
  const out = JSON.parse(r.stdout);
  assert.ok(out.written.includes('package.json'));
  assert.ok(out.written.includes('lib/準備の確かめ.e2e.ts'));
  assert.ok(!fs.existsSync(path.join(e2e, 'cases')), '工程を渡さないときは cases/ を書かない');
  assert.ok(out.parts.some((p) => p.file === 'lib/users.mjs'));
  assert.ok(fs.existsSync(path.join(e2e, 'lib/services/db.ts')));
});

test('前からあり中身が違うファイルは 4 で書かず、--yes で書き、この実行で書いたファイルは聞かない', { skip: AJV_SKIP }, () => {
  const e2e = path.join(tmp, 'app2', 'e2e'); fs.mkdirSync(e2e, { recursive: true });
  const runList = path.join(tmp, 'list2.json');
  assert.equal(run(e2e, SHAPE, runList).status, 0);
  fs.writeFileSync(path.join(e2e, 'package.json'), '{}\n');
  assert.equal(run(e2e, SHAPE, runList).status, 0, 'この実行で書いたファイルは聞かない');
  fs.writeFileSync(path.join(e2e, 'package.json'), '{}\n');
  const next = path.join(tmp, 'list3.json');
  let r = run(e2e, SHAPE, next);
  // 上書きの対象の package.json が出ることを確かめるため
  assert.equal(r.status, 4); assert.match(r.stdout, /^上書き: package.json$/m);
  assert.equal(fs.readFileSync(path.join(e2e, 'package.json'), 'utf8'), '{}\n');
  r = run(e2e, SHAPE, next, '--yes');
  assert.equal(r.status, 0, r.stderr);
  assert.notEqual(fs.readFileSync(path.join(e2e, 'package.json'), 'utf8'), '{}\n');
});

test('e2e のフォルダがないときと引数の誤りは 2 で、理由の行を出す', () => {
  const r = run(path.join(tmp, 'ない', 'e2e'), SHAPE, path.join(tmp, 'l.json'));
  // 雛形と比べられないという理由と、次にすることの行が出るのを確かめるため
  assert.equal(r.status, 2); assert.match(r.stderr, /^理由: 準備のファイルを雛形と比べられない/m); assert.match(r.stderr, /^ユーザーが次にすること: /m);
  assert.equal(run().status, 2);
  assert.equal(run(path.join(tmp, 'app1', 'e2e'), SHAPE).status, 2);
});
