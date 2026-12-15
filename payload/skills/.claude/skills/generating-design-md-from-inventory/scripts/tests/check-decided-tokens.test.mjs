#!/usr/bin/env node
// 目的: check-decided-tokens.mjs が、決めた値と部品の作りを持つ下書きを通し、足りない点を出して終了コード 1 にし、呼び出しの誤りを終了コード 2 にすることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の check-decided-tokens.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'check-decided-tokens.mjs');
const D = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-decided-'));
after(() => fs.rmSync(D, { recursive: true, force: true }));
const run = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8' });

const DECISIONS = {
  値: [{ id: 'D1', token: 'colors.primary', value: '#1A5FB4' }, { id: 'D2', token: 'elevation.card', value: '0 1px 3px #000000' }],
  部品: [{ id: 'D3', group: 'G001', builds: [{ build: 'button.btn', kind: '基本' }] }],
};
const DRAFT = '---\nversion: alpha\ncolors:\n  primary: "#1A5FB4"\n---\n## Elevation & Depth\n### Elevation-01: 影は `0 1px 3px #000000` とする\n## Components\n### Components-01: button の部品 G001 は、`button.btn` の作りにする\n';

test('決定を持つ下書きと、持たない下書き', () => {
  const draft = path.join(D, 'draft.md');
  const json = path.join(D, '決定.json');
  fs.writeFileSync(json, JSON.stringify(DECISIONS));
  fs.writeFileSync(draft, DRAFT);
  let r = run(draft, json);
  assert.equal(r.status, 0, r.stdout);
  fs.writeFileSync(draft, DRAFT.replace('"#1A5FB4"', '"#000000"').replace('G001', 'G002').replace(/0 1px 3px/, '0 2px'));
  r = run(draft, json);
  assert.equal(r.status, 1);
  assert.equal(JSON.parse(r.stdout).undecided.length, 3);
  assert.equal(run(draft).status, 2);
  assert.equal(run(draft, path.join(D, 'ない')).status, 2);
});
