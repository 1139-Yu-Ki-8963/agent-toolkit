#!/usr/bin/env node
// 目的: fingerprint.mjs の指摘の識別コードが、空白と区切りの違いで変わらず、compare が 4 つの状態と古い記録を出し、入力の違いで 1 か 2 になるかを確かめる
// 引数: なし
// 読むもの: ../fingerprint.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '../../共通/scripts/fingerprint.mjs');
const { fileQuote } = await import(pathToFileURL(script).href);
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'fingerprint-'));
const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
const w = (name, v) => { const p = path.join(tmp, name); fs.writeFileSync(p, typeof v === 'string' ? v : JSON.stringify(v)); return p; };
const res = (fp, ruleId, text, level = 'warning') => ({ ruleId, level, message: { text }, partialFingerprints: { 'fileQuote/v1': fp } });
const sarif = (...results) => ({ version: '2.1.0', runs: [{ results }] });
try {
  const a = fileQuote('docs\\a.md', '  りんごを  買う　');
  // 指紋は、作り方の名前と版のあとに、16 進数の 32 字
  assert.match(a, /^fileQuote\/v1:[0-9a-f]{32}$/, '指紋の形');
  assert.equal(a, fileQuote('docs/a.md', 'りんごを 買う'), '空白と区切りの違いで変わらない');
  assert.notEqual(a, fileQuote('docs/b.md', 'りんごを 買う'), 'ファイルが違えば変わる');
  const cli = run('make', 'docs/a.md', 'りんごを 買う');
  assert.equal(cli.status, 0); assert.equal(cli.stdout.trim(), a, 'make の出力');

  const prev = w('前.json', sarif(res('f1', 'R1', 'あ'), res('f2', 'R1', 'い'), res('f3', 'R2', 'う')));
  const cur = w('今.json', sarif(res('f1', 'R1', 'あ'), res('f2', 'R9', 'い'), res('f4', 'R3', 'え')));
  const rec = w('記録.json', { 記録: [{ 指紋: 'f1', 理由: 'ア', 決めた日: '2026-12-01' }, { 指紋: 'f3', 理由: 'イ', 決めた日: '2026-12-02' }] });
  const r = run('compare', prev, cur, rec);
  assert.equal(r.status, 0, 'compare は差があっても 0');
  const out = JSON.parse(r.stdout);
  const st = Object.fromEntries(out.指摘.map((x) => [x.指紋, x.状態]));
  assert.deepEqual(st, { f1: '変わらない', f2: '変わった', f4: '新しく出た', f3: 'なくなった' });
  assert.deepEqual(out.古い記録.map((x) => x.指紋), ['f3'], '古い記録');
  assert.equal(JSON.parse(run('compare', prev, cur).stdout).古い記録.length, 0, '記録なし');

  const noFp = w('指紋なし.json', sarif({ ruleId: 'R1', message: { text: 'あ' } }));
  const n = run('compare', prev, noFp);
  assert.equal(n.status, 1, '指紋がない');
  assert.ok(n.stderr.includes('/runs/0/results/0/partialFingerprints/fileQuote~1v1') && n.stderr.includes('直し方'), n.stderr);
  assert.equal(run('compare', prev, w('版違い.json', { version: '2.0.0', runs: [] })).status, 2, 'version の違い');
  assert.equal(run('compare', prev, path.join(tmp, 'ない.json')).status, 2, '読めない');
  assert.equal(run('compare', prev, cur, w('記録の形.json', { 記録: [{ 指紋: 'f1' }] })).status, 1, '記録の形の違い');
  assert.equal(run('compare', prev).status, 2, '引数が足りない');
  assert.equal(run().status, 2, '引数なし');
  assert.ok(run('foo').stderr.includes('直し方'), '引数の誤りの文');
  console.log('fingerprint.test.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
