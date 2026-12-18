#!/usr/bin/env node
// 目的: take-scenario-parts.js が、シナリオ入りのテストケースの JSON から部分の JSON を書き、--prev にその JSON を渡すと指摘の番号が変わらないことと、単体の JSON では書かずに止まることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../take-scenario-parts.js、../write-test-cases-json.js、./scenario-fixtures.js、../../samples/テストケース-単体.json
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わるときに消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { withCases } = require('./scenario-fixtures.js');

const writer = path.join(__dirname, '..', 'write-test-cases-json.js');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'take-scn-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const put = (name, o) => { const p = path.join(tmp, name); fs.writeFileSync(p, JSON.stringify(o)); return p; };
const casesPart = (J) => ({ テストケース: J.テストケース.map((tc) => JSON.parse(JSON.stringify(tc).replace(/指摘-(\d+)/g, '指摘-新-$1'))) });

test('take-scenario-parts.js: シナリオ入りの JSON から部分を書き、--prev にその JSON を渡すと、指摘の番号が変わらない。単体の JSON は書かずに止まる', () => {
  const src = put('src.json', withCases('結合'));
  const part = path.join(tmp, 'p', 'part.json');
  const take = path.join(__dirname, '..', 'take-scenario-parts.js');
  const t = spawnSync(process.execPath, [take, src, part], { encoding: 'utf8' });
  assert.equal(t.status, 0, t.stderr);
  const out = path.join(tmp, 'again', 'テストケース-結合.json');
  const r = spawnSync(process.execPath, [writer, out, part, put('c-again.json', casesPart(withCases('結合'))), '--prev', src], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const J = JSON.parse(fs.readFileSync(out, 'utf8'));
  assert.deepEqual(J.節.テストベースへの指摘.map((x) => x.番号), [1]);
  assert.deepEqual(J.節.今回の状態.残った指摘, ['指摘-1']);
  const sample = path.join(__dirname, '..', '..', 'samples', 'テストケース-単体.json');
  const s = spawnSync(process.execPath, [take, sample, path.join(tmp, 'x.json')], { encoding: 'utf8' });
  assert.equal(s.status, 1);
  assert.match(s.stderr, /^理由: /m);
  assert.match(s.stderr, /^ユーザーが次にすること: /m);
  assert.equal(fs.existsSync(path.join(tmp, 'x.json')), false);
  assert.equal(spawnSync(process.execPath, [take], { encoding: 'utf8' }).status, 2);
});
