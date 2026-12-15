#!/usr/bin/env node
// 目的: save-check-record.mjs が、一時フォルダの中身のうち SKILL.md の最終出力の表の「照合の記録」の行に並べた名前だけを(フォルダを含めて)照合の記録に写し、表にない名前を写さず、写してから一時フォルダを消すことと、一時フォルダがないときに終了コード 2 と標準エラーの 2 行で止まることを確かめる。表の名前がすべて写ることも確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の save-check-record.mjs、2 つ上の SKILL.md
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { recordNames } from '../save-check-record.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', 'save-check-record.mjs');
const skillMd = path.join(here, '..', '..', 'SKILL.md');
const base = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'save-check-record-'));
after(() => fs.rmSync(base, { recursive: true, force: true }));
const run = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8' });

test('表の「照合の記録」の行の名前を、すべて読む', () => {
  const names = recordNames(fs.readFileSync(skillMd, 'utf8'));
  for (const n of ['照合', '測った値.json', '下調べで当たった箇所.json', 'CSSの変数.json', 'まとめた指摘.json', '外した指摘.json', '突き合わせた結果.json', '勧める案.json', '確定した入力.json', '画面のファイルと当てる節の組.json', '進め役の値.json', 'DESIGN.mdの規則の一覧.json', '照合の束の一覧.json', '指示文', '一覧の中身.md']) assert.ok(names.includes(n), n);
});

test('表の名前がすべて写り、表にない名前は写らず、一時フォルダが消える', () => {
  const names = recordNames(fs.readFileSync(skillMd, 'utf8'));
  const tmp = path.join(base, 't');
  fs.mkdirSync(tmp, { recursive: true });
  for (const n of names) {
    if (!n.includes('.')) { fs.mkdirSync(path.join(tmp, n)); fs.writeFileSync(path.join(tmp, n, '1-1.json'), '[]'); } else fs.writeFileSync(path.join(tmp, n), 'x');
  }
  fs.writeFileSync(path.join(tmp, '余分なファイル.json'), '[]');
  fs.mkdirSync(path.join(tmp, '余分なフォルダ'));
  const dest = path.join(base, 'r', '照合の記録');
  const r = run(tmp, dest);
  assert.equal(r.status, 0, r.stderr);
  for (const n of names) assert.ok(fs.existsSync(path.join(dest, n)), `${n} が写っていない`);
  assert.ok(fs.existsSync(path.join(dest, '照合', '1-1.json')));
  assert.equal(fs.existsSync(path.join(dest, '余分なファイル.json')), false);
  assert.equal(fs.existsSync(path.join(dest, '余分なフォルダ')), false);
  assert.equal(fs.existsSync(tmp), false);
});

test('表にある名前が一時フォルダになくても、あるものだけを写す', () => {
  const tmp = path.join(base, 'u');
  fs.mkdirSync(tmp, { recursive: true });
  fs.writeFileSync(path.join(tmp, 'まとめた指摘.json'), '[]');
  const dest = path.join(base, 'r2', '照合の記録');
  assert.equal(run(tmp, dest).status, 0);
  assert.deepEqual(fs.readdirSync(dest), ['まとめた指摘.json']);
});

test('一時フォルダがないときは、終了コード 2 と標準エラーの 2 行', () => {
  const r = run(path.join(base, 'ない'), path.join(base, 'd'));
  assert.equal(r.status, 2);
  assert.match(r.stderr, /^理由: .+\nユーザーが次にすること: .+/);
});
