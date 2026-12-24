#!/usr/bin/env node
// 目的: decide-rule-source.mjs が、雛形の一覧の行の形でルールの場所の種類(ファイル、フォルダ、URL、雛形の ZIP のファイル、展開したフォルダ、トップの URL)を見分け、雛形の元の ZIP と同じものだけ雛形を使うか作り直さないと決め、違う ZIP とトップの URL では中止し、名前の違う展開したフォルダはほかの文書と同じに読むことを、架空の雛形の行を持つ一覧と、実物の雛形の一覧で、source-<番号>.json と終了コードで確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の decide-rule-source.mjs、read-existing-design.mjs、template-list.mjs、step-json.mjs と、assets/雛形の一覧.json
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
import { existingDesign } from './step-json.mjs';
import { decide, kindOf } from '../decide-rule-source.mjs';
import { readTemplates } from '../template-list.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'decide-rule-source.mjs');
const D = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'decide-source-'));
after(() => fs.rmSync(D, { recursive: true, force: true }));
const none = { 出典: [] };

// 架空の雛形の行を 2 つ持つ一覧。行の数によらずに動くことを確かめる。
const SAMPLE = {
  題名: '見本のデザインシステム',
  'ZIP の名前の形': 'sample-ds-\\d{8}\\.zip',
  'ZIP の名前': 'sample-ds-20260101.zip',
  'ZIP の場所': 'https://example.com/ds/sample-ds-20260101.zip',
  sha256: 'aaaa',
  'トップの URL の形': '^https://example.com/ds/?$',
  'リソースの URL': 'https://example.com/ds/resources/',
};
const OTHER = { ...SAMPLE, 題名: '別の見本', 'ZIP の名前の形': 'other-kit-v\\d{3}\\.zip', 'ZIP の名前': 'other-kit-v002.zip', 'ZIP の場所': 'https://example.org/kit/other-kit-v002.zip', sha256: 'bbbb', 'トップの URL の形': '^https://example.org/kit/?$', 'リソースの URL': 'https://example.org/kit/files/' };
const LIST = [SAMPLE, OTHER];
const same = { 出典: [{ id: 'S1', title: 'x', location: SAMPLE['ZIP の場所'], version: SAMPLE.sha256 }] };

test('場所の種類と、当たった雛形の一覧の行を見分ける', () => {
  fs.mkdirSync(path.join(D, 'sample-ds-20260101'));
  fs.mkdirSync(path.join(D, 'docs'));
  fs.writeFileSync(path.join(D, 'a.md'), 'x');
  fs.writeFileSync(path.join(D, SAMPLE['ZIP の名前']), 'zip');
  fs.writeFileSync(path.join(D, OTHER['ZIP の名前']), 'zip');
  assert.deepEqual(kindOf('https://example.com/ds/', LIST), { kind: 'トップの URL', row: SAMPLE });
  assert.deepEqual(kindOf('https://example.com/ds', LIST), { kind: 'トップの URL', row: SAMPLE });
  assert.deepEqual(kindOf('https://example.org/kit/', LIST), { kind: 'トップの URL', row: OTHER });
  assert.equal(kindOf('https://example.com/ds/foundations/', LIST).kind, 'URL');
  assert.equal(kindOf(path.join(D, 'sample-ds-20260101'), LIST).kind, 'ZIP を展開したフォルダ');
  assert.equal(kindOf(path.join(D, SAMPLE['ZIP の名前']), LIST).kind, 'ZIP のファイル');
  assert.equal(kindOf(path.join(D, OTHER['ZIP の名前']), LIST).row, OTHER);
  assert.equal(kindOf(path.join(D, SAMPLE['ZIP の名前']), []).kind, 'ファイル');
  assert.equal(kindOf(path.join(D, 'docs'), LIST).kind, 'フォルダ');
  assert.equal(kindOf(path.join(D, 'a.md'), LIST).kind, 'ファイル');
  assert.throws(() => kindOf(path.join(D, 'ない'), LIST), (e) => e.code === 1 && /がない/.test(e.reason));
});

test('ZIP のファイルは、名前と sha256 が雛形の元と同じときだけ雛形を使い、既にある出典の行と同じなら作り直さない', async () => {
  const zip = path.join(D, SAMPLE['ZIP の名前']);
  const r = await decide(zip, none, { templates: LIST, sha: () => SAMPLE.sha256 });
  assert.deepEqual([r.雛形, r.状態, r.出典の場所, r.version, r.題名], ['使う', '雛形を使う', SAMPLE['ZIP の場所'], SAMPLE.sha256, '見本のデザインシステム']);
  assert.equal((await decide(zip, same, { templates: LIST, sha: () => SAMPLE.sha256 })).雛形, '作り直さない');
  await assert.rejects(() => decide(zip, none, { templates: LIST, sha: () => 'ffff' }), (e) => e.code === 1 && /雛形の元の ZIP/.test(e.reason) && /展開/.test(e.next));
  fs.writeFileSync(path.join(D, 'sample-ds-20250101.zip'), 'zip');
  await assert.rejects(() => decide(path.join(D, 'sample-ds-20250101.zip'), none, { templates: LIST, sha: () => SAMPLE.sha256 }), (e) => e.code === 1 && /sample-ds-20260101\.zip/.test(e.reason));
});

test('展開したフォルダは、名前が雛形の元の ZIP と同じときだけ雛形を使い、違うときはほかの文書と同じに読む', async () => {
  assert.equal((await decide(path.join(D, 'sample-ds-20260101'), none, { templates: LIST })).雛形, '使う');
  fs.mkdirSync(path.join(D, 'sample-ds-20270101'));
  const r = await decide(path.join(D, 'sample-ds-20270101'), none, { templates: LIST });
  assert.deepEqual([r.雛形, r.種類], ['使わない', 'ZIP を展開したフォルダ']);
});

test('トップの URL は、最新の ZIP の名前が雛形の元と同じときだけ雛形を使い、違うときと読めないときは中止する', async () => {
  const top = 'https://example.com/ds/';
  let asked = null;
  assert.equal((await decide(top, none, { templates: LIST, latest: async (url) => { asked = url; return SAMPLE['ZIP の名前']; } })).雛形, '使う');
  assert.equal(asked, SAMPLE['リソースの URL']);
  await assert.rejects(() => decide(top, none, { templates: LIST, latest: async () => 'sample-ds-29991231.zip' }), (e) => e.code === 1 && /見本のデザインシステムの最新の ZIP/.test(e.reason));
  await assert.rejects(() => decide(top, none, { templates: LIST, latest: async () => null }), (e) => e.code === 1 && /読めない/.test(e.reason));
  assert.equal((await decide('https://example.net/rule/', none, { templates: LIST })).雛形, '使わない');
});

test('実物の雛形の一覧を読み、一覧の行の ZIP の名前と展開したフォルダとトップの URL を、その行の雛形と見分ける', { skip: AJV_SKIP }, async () => {
  const rows = readTemplates();
  assert.ok(rows.length >= 1);
  for (const t of rows) {
    // ZIP の名前から .zip を除き、展開したフォルダの名前にする
    const dir = path.join(D, 'real', t['ZIP の名前'].replace(/\.zip$/, ''));
    fs.mkdirSync(dir, { recursive: true });
    const r = await decide(dir, none);
    assert.deepEqual([r.雛形, r.題名, r.出典の場所, r.version], ['使う', t.題名, t['ZIP の場所'], t.sha256]);
    assert.equal(kindOf(t['ZIP の場所'], rows).kind, 'URL');
  }
});

test('コマンドは、source-<番号>.json を書き、雛形を使うときは終了コード 5、使わないときは 0、場所がないときは 1、引数の誤りは 2', { skip: AJV_SKIP }, () => {
  const tmp = path.join(D, 'tmp');
  fs.mkdirSync(tmp);
  fs.writeFileSync(path.join(tmp, '既にある DESIGN.md.json'), JSON.stringify(existingDesign()));
  const run = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8' });
  const plain = run(path.join(D, 'a.md'), tmp, '1');
  assert.equal(plain.status, 0, plain.stderr);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(tmp, 'source-1.json'), 'utf8')), { 番号: 1, 場所: path.join(D, 'a.md'), 種類: 'ファイル', 雛形: '使わない' });
  const real = readTemplates()[0];
  // ZIP の名前から .zip を除き、展開したフォルダの名前にする
  const dir = run(path.join(D, 'real', real['ZIP の名前'].replace(/\.zip$/, '')), tmp, '2');
  assert.equal(dir.status, 5, dir.stderr);
  assert.equal(JSON.parse(fs.readFileSync(path.join(tmp, 'source-2.json'), 'utf8')).状態, '雛形を使う');
  const missing = run(path.join(D, 'ない.md'), tmp, '3');
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /^理由: .+\nユーザーが次にすること: .+/);
  assert.equal(run(D).status, 2);
});
