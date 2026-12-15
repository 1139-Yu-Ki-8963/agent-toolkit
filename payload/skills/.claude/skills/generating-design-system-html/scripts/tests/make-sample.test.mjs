#!/usr/bin/env node
// 目的: make-sample.mjs が、見本のフォルダに架空のプロジェクトと HTML を、流すたびに同じ中身で書くことと、引数の誤りで終了コード 2 になることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の make-sample.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeFixture } from '../make-sample.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'dsh-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const run = (name, ...a) => spawnSync(process.execPath, [path.join(HERE, '..', name), ...a], { encoding: 'utf8' });
let n = 0;
const fixture = () => writeFixture(path.join(tmp, 'p' + (++n)));
// 架空のプロジェクトで HTML を作り、HTML の文と、プロジェクトのフォルダを返す。
const build = (p = fixture()) => {
  const out = path.join(p, 'design-system-results', 'x');
  fs.mkdirSync(out, { recursive: true });
  const r = run('build-html.mjs', p, out, '2026-01-15 09:00');
  return { p, out, r, html: r.status === 0 ? fs.readFileSync(path.join(out, 'デザインシステム.html'), 'utf8') : '' };
};
const srcdocs = (html) => [...html.matchAll(/srcdoc="([^"]*)"/g)].map((m) => m[1].replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&'));

test('架空のプロジェクトと HTML を、2 回とも同じ中身で書く', () => {
  const [a, b] = ['a', 'b'].map((d) => path.join(tmp, d));
  assert.equal(run('make-sample.mjs', a).status, 0);
  assert.equal(run('make-sample.mjs', b).status, 0);
  const f = (d) => fs.readFileSync(path.join(d, 'project', 'design-system-results', '2026-01-15-0900', 'デザインシステム.html'), 'utf8');
  assert.equal(f(a), f(b));
  assert.equal(fs.readFileSync(path.join(a, 'project', 'design-system-results', '2026-01-15-0900', '.gitignore'), 'utf8'), '*\n');
});

test('チャットに出す完了の報告の見本を書く', () => {
  const d = path.join(tmp, 'c');
  assert.equal(run('make-sample.mjs', d).status, 0);
  const text = fs.readFileSync(path.join(d, '完了の報告.txt'), 'utf8');
  assert.match(text, /^\*\*デザインシステムの HTML の作成 が完了しました\*\*\n- 結果のフォルダ: /);
  assert.match(text, /デザインシステム\.html\n$/);
});

test('引数がないときは、終了コード 2', () => {
  assert.equal(run('make-sample.mjs').status, 2);
});
