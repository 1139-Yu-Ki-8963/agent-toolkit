#!/usr/bin/env node
// 目的: check-nodes.mjs が、承認のノードの表の「無い」「食い違い」の指摘の抜けと、照らし合わせの行の抜けを見つけることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../check-nodes.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const scripts = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-nodes-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const put = (name, text) => { fs.writeFileSync(path.join(tmp, name), typeof text === 'string' ? text : JSON.stringify(text)); };
const node = (script, ...args) => spawnSync(process.execPath, [path.join(scripts, script), ...args], { encoding: 'utf8', cwd: tmp });

test('承認のノードの表は、「無い」「食い違い」の行に指摘がないとき終了コード 1 になる', () => {
  const node1 = { ノード: '課長', 順の位置: '1', 分かれる条件: '—', 差戻し先: '申請者', 引戻し: '許可', 取止め: '不許可', 否認: '—', 保留: '—', 代理: '—', 根拠: 'wf.md:3' };
  const row = (対象, 業務の資料, 指摘 = '') => ({ ノード: '課長', 対象, 業務の資料, 指摘 });
  put('承認のノードの表.json', { ノード: [node1], 照らし合わせ: [row('引戻し', '無い'), row('差戻し先', 'ある')] });
  assert.ok(node('check-nodes.mjs', tmp).stderr.includes('指摘がない'));
  put('指摘.json', { 指摘: [{ key: '指-1' }] });
  put('承認のノードの表.json', { ノード: [node1], 照らし合わせ: [row('引戻し', '食い違い', '指-1'), row('差戻し先', 'ある')] });
  assert.equal(node('check-nodes.mjs', tmp).status, 0);
  put('承認のノードの表.json', { ノード: [node1], 照らし合わせ: [row('差戻し先', 'ある')] });
  assert.equal(node('check-nodes.mjs', tmp).status, 1);
});

test('承認のノードの表は、否認か保留が「許可」で照らし合わせの行が無いとき終了コード 1 になる', () => {
  fs.rmSync(path.join(tmp, '指摘.json'), { force: true });
  for (const k of ['否認', '保留']) {
    const n = { ノード: '課長', 順の位置: '1', 分かれる条件: '—', 差戻し先: '—', 引戻し: '—', 取止め: '—', 否認: '—', 保留: '—', 代理: '—', 根拠: 'wf.md:3', [k]: '許可' };
    put('承認のノードの表.json', { ノード: [n], 照らし合わせ: [] });
    const r = node('check-nodes.mjs', tmp);
    assert.equal(r.status, 1);
    assert.ok(r.stderr.includes(k), r.stderr);
    put('承認のノードの表.json', { ノード: [n], 照らし合わせ: [{ ノード: '課長', 対象: k, 業務の資料: 'ある', 指摘: '' }] });
    assert.equal(node('check-nodes.mjs', tmp).status, 0);
  }
});
