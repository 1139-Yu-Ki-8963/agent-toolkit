#!/usr/bin/env node
// 目的: write-decisions.mjs が、読み直せる決定の記録を書き、次の回は D 番号と前の行を保ち、選びを外した決定を消し、ほかの章を残し、版の合わない選択では中止することを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の write-decisions.mjs、build-choices.mjs、choices.mjs、read-decisions.mjs、make-sample.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeFixture, proposedSelection } from '../make-sample.mjs';
import { build } from '../build-choices.mjs';
import { canonical, fnv } from '../choices.mjs';
import { parseDecisions } from '../read-decisions.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'write-decisions.mjs');
const D = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'write-decisions-'));
after(() => fs.rmSync(D, { recursive: true, force: true }));

test('決定の記録の下書きと、次の回の番号', () => {
  const project = writeFixture(path.join(D, 'p'));
  const result = path.join(D, 'result');
  fs.mkdirSync(result);
  const run = (date) => spawnSync(process.execPath, [script, project, result, date], { encoding: 'utf8' });
  const save = (sel) => { sel['確かめの印'] = fnv(canonical(sel)); fs.writeFileSync(path.join(result, '決定の選択.json'), JSON.stringify(sel)); };
  const record = () => fs.readFileSync(path.join(result, 'DESIGN.mdの決定の記録.md'), 'utf8');
  const keep = () => fs.writeFileSync(path.join(project, 'DESIGN.mdの決定の記録.md'), record());

  build(project, '', result);
  save(proposedSelection(result));
  let r = run('2026-01-20');
  assert.equal(r.status, 0, r.stderr);
  const d = parseDecisions(record());
  assert.deepEqual(d.values.map((v) => [v.id, v.role, v.token, v.value, v.count]), [['D1', '主の色', 'colors.primary', '#1A5FB4', 3], ['D2', '主の色の上の文字の色', 'colors.on-primary', '#FFFFFF', 2]]);
  assert.deepEqual(d.parts.map((p) => [p.id, p.group, p.builds.map((b) => `${b.kind}:${b.build}`)]), [['D3', 'G001', ['基本:button.btn', '変種:button.btn.btn-small', '変種:button.btn.order-only', '変種:button.ext-only']]]);
  assert.match(d.values[0].evidence, /^css\/main\.css:2 /);
  const summary = JSON.parse(fs.readFileSync(path.join(result, '決定.json'), 'utf8'));
  assert.match(summary['部品'][0]['規則の塊'], /^### Components-<規則の番号>: button の部品 G001 は、/);

  fs.writeFileSync(path.join(project, 'DESIGN.mdの決定の記録.md'), `${record()}\n## メモ\n\n残す文\n`);
  build(project, '', result);
  save(proposedSelection(result));
  run('2026-02-01');
  assert.equal(record(), fs.readFileSync(path.join(project, 'DESIGN.mdの決定の記録.md'), 'utf8'));

  const sel = proposedSelection(result);
  sel['値'] = { 'colors.border': '1' };
  save(sel);
  r = run('2026-02-01');
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(parseDecisions(record()).values.map((v) => [v.id, v.token, v.value]), [['D4', 'colors.border', '#000000']]);
  assert.match(record(), /残す文/);
  keep();

  fs.writeFileSync(path.join(result, '決定の選択.json'), JSON.stringify({ ...sel, 版: 'x' }));
  assert.equal(run('2026-02-02').status, 1);
});
