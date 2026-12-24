#!/usr/bin/env node
// 目的: compare-existing-source.mjs が、読んだルールの文書の出典を、既にある DESIGN.md の出典の行と比べて、新規、版更新、作り直さないに決め、source-<番号>.json に題名、出典の場所、version、状態、既にある番号を追加し、作り直さないときに終了コード 5 を返すことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の compare-existing-source.mjs と decide-rule-source.mjs、step-json.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import { AJV_SKIP } from './ajv-skip.mjs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { existingDesign, ruleDocumentJson } from './step-json.mjs';
import { compare } from '../compare-existing-source.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'compare-existing-source.mjs');
const D = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'compare-source-'));
after(() => fs.rmSync(D, { recursive: true, force: true }));
const existing = { 出典: [{ id: 'S4', title: '色', location: 'docs/color.md', version: 'v1' }] };
const source = { 番号: 1, 場所: '/x/docs/color.md', 種類: 'ファイル', 雛形: '使わない' };

test('出典の行がなければ新規、場所が同じで version が違えば版更新、同じなら作り直さない', () => {
  assert.deepEqual(compare(source, { title: 'ボタン', version: 'v1', source: 'docs/button.md' }, existing), { ...source, 題名: 'ボタン', 出典の場所: 'docs/button.md', version: 'v1', 既にある番号: null, 状態: '新規' });
  const changed = compare(source, { title: '色', version: 'v2', source: 'docs/color.md' }, existing);
  assert.deepEqual([changed.状態, changed.既にある番号], ['版更新', 'S4']);
  assert.equal(compare(source, { title: '色', version: 'v1', source: 'docs/color.md' }, existing).状態, '作り直さない');
  assert.equal(compare({ ...source, 種類: 'URL', 場所: 'https://example.com/r/' }, { title: 'r', version: 'v1' }, existing).出典の場所, 'https://example.com/r/');
});

test('コマンドは、source-<番号>.json に追加し、作り直さないときだけ終了コード 5、読めないときと引数の誤りは 2', { skip: AJV_SKIP }, () => {
  fs.writeFileSync(path.join(D, '既にある DESIGN.md.json'), JSON.stringify(existingDesign({ 出典: [{ id: 'S4', title: '色', location: 'docs/color.md', version: 'a'.repeat(64) }] })));
  fs.writeFileSync(path.join(D, 'source-1.json'), JSON.stringify(source));
  fs.writeFileSync(path.join(D, 'rule-1.json'), JSON.stringify(ruleDocumentJson({ version: 'b'.repeat(64) })));
  const run = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8' });
  assert.equal(run(D, '1').status, 0);
  assert.equal(JSON.parse(fs.readFileSync(path.join(D, 'source-1.json'), 'utf8')).状態, '版更新');
  fs.writeFileSync(path.join(D, 'rule-1.json'), JSON.stringify(ruleDocumentJson()));
  assert.equal(run(D, '1').status, 5);
  fs.writeFileSync(path.join(D, 'rule-1.json'), JSON.stringify({ title: '色' }));
  assert.match(run(D, '1').stderr, /rule-1\.json が、形のファイルと合わない/);
  const bad = run(D, '9');
  assert.equal(bad.status, 2);
  assert.match(bad.stderr, /^理由: .+\nユーザーが次にすること: .+/);
  assert.equal(run(D).status, 2);
});
