#!/usr/bin/env node
// 目的: make-sample.mjs が、見本のフォルダに書き換え後の規約の一式とスキルのファイルと設計書を書いて 0 で終わり、2 回流して同じ中身になり、引数がないときに 2 で終わるかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の make-sample.mjs と、それが流すスクリプト、見本/ の下のファイル
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', 'make-sample.mjs');
const root = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'make-sample-')));
after(() => fs.rmSync(root, { recursive: true, force: true }));

const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
const snapshot = (d) => Object.fromEntries(walk(d).map((f) => [path.relative(d, f), fs.readFileSync(f, 'utf8')]));

test('見本のフォルダに、観点を直した規約の一式と、参照を直したスキルと、決定の記録の行を追加した設計書を書き、2 回流して同じ中身になる', () => {
  const a = path.join(root, 'a');
  const b = path.join(root, 'b');
  const r = spawnSync(process.execPath, [script, a], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(spawnSync(process.execPath, [script, b]).status, 0);
  const sa = snapshot(a);
  assert.deepEqual(sa, snapshot(b));
  assert.match(sa['規約の一式/skill-writing-rule/skill-writing-rule.md'], /### 規則2-2:SKILL\.md の使わない語/);
  assert.match(sa['スキル/summarizing-logs/SKILL.md'], /規則「SKILL\.md の使わない語」/);
  assert.match(sa['設計書/スキル作成の規約の設計書.md'], /\| 2026-12-09 \| .+ \| 決定 \|\n$/);
});

test('引数がないときは 2 で終わる', () => {
  assert.equal(spawnSync(process.execPath, [script]).status, 2);
});
