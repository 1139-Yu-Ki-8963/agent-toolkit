#!/usr/bin/env node
// 目的: make-sample.mjs が、架空のプロジェクトと画面の見た目の現状調査結果の見本を書くことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の make-sample.mjs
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

const HERE = path.dirname(fileURLToPath(import.meta.url));
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'rdi-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const run = (...a) => spawnSync(process.execPath, [path.join(HERE, '..', 'make-sample.mjs'), ...a], { encoding: 'utf8' });

test('画面の見た目の現状調査結果.json と HTML と完了の報告の見本を書く', { skip: AJV_SKIP }, () => {
  assert.equal(run(tmp).status, 0);
  const out = path.join(tmp, 'project', 'design-inventory-results', '2026-01-15-0900');
  for (const f of ['画面の見た目の現状調査結果.json', '画面の見た目の現状調査結果.html', '.gitignore']) assert.ok(fs.existsSync(path.join(out, f)), f);
  assert.match(fs.readFileSync(path.join(tmp, '完了の報告.txt'), 'utf8'), /が完了しました/);
});

test('引数がないときは、終了コード 2', () => assert.equal(run().status, 2));

test('SKILL.md の最終出力の表で、結果のフォルダにあるのが表のファイルと .gitignore だけであることを確かめ、表にないファイルを見つける', { skip: AJV_SKIP }, () => {
  const sample = fs.mkdtempSync(path.join(tmp, 'final-'));
  assert.equal(run(sample).status, 0);
  const out = path.join(sample, 'project', 'design-inventory-results', '2026-01-15-0900');
  assert.deepEqual(fs.readdirSync(out).sort(), ['.gitignore', '画面の見た目の現状調査結果.html', '画面の見た目の現状調査結果.json', '部品の候補の選択.json']);
  const check = () => spawnSync(process.execPath, [path.join(HERE, '..', 'check-final-outputs.mjs'), path.join(HERE, '..', '..', 'SKILL.md'), sample, `結果のフォルダ=${out}`], { encoding: 'utf8' });
  assert.equal(check().status, 0, check().stderr);
  fs.writeFileSync(path.join(out, '下書き.json'), '{}\n');
  const r = check();
  assert.equal(r.status, 1);
  assert.match(r.stderr, /下書き\.json/);
});
