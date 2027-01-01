#!/usr/bin/env node
// 目的: merge-findings.mjs が、2 人の指摘を鍵で 1 件にまとめて行の順に並べ、指摘なしを出し、決めた形でない返り値で止まるかを確かめる
// 引数: なし
// 読むもの: 1 つ上の merge-findings.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const script = path.join(import.meta.dirname, '..', 'merge-findings.mjs');
const HEAD = '## 指摘\n| ファイル:行 | 根拠 | 引用 | 違反の内容 | 直し方の案 |\n|---|---|---|---|---|\n';
const merge = (t, one, two) => {
  const dir = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'merge-findings-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.writeFileSync(path.join(dir, '対象のファイルの一覧.json'), JSON.stringify({ 対象のファイルの一覧: ['a.md', 'b.md'] }));
  for (const [n, text] of [[1, one], [2, two]]) if (text !== null) fs.writeFileSync(path.join(dir, `レビュアーの返り値-${n}.md`), text);
  return spawnSync(process.execPath, [script, dir], { encoding: 'utf8' });
};

test('1 人だけの指摘も残し、同じ鍵は先の行で 1 件にし、行の番号の順に並べる', (t) => {
  const r = merge(t, `${HEAD}| a.md:10 | r.md 主語 | 確かめる | 1 人目 | 案 1 |\n| b.md:1 | r.md 主語 | x \\| y | 内容 | 案 |\n`, `${HEAD}| a.md:10 | r.md 主語 | 確かめる | 2 人目 | 案 2 |\n| a.md:2 | r.md 語 | それ | 内容 | 案 |\n| a.md:10 | r.md 語 | 確かめる | 内容 | 案 |\n`);
  assert.equal(r.status, 0, r.stderr);
  const rows = r.stdout.split('\n').filter((l) => /^\| [ab]\.md/.test(l));
  assert.deepEqual(rows, ['| a.md:2 | r.md 語 | それ | 内容 | 案 |', '| a.md:10 | r.md 主語 | 確かめる | 1 人目 | 案 1 |', '| a.md:10 | r.md 語 | 確かめる | 内容 | 案 |', '| b.md:1 | r.md 主語 | x \\| y | 内容 | 案 |']);
  assert.ok(r.stdout.startsWith('## 指摘の一覧\n') && r.stdout.includes('\n比べたファイル: 2 件\n指摘: 4 件\n'), r.stdout);
});

test('2 人とも指摘なしのときは、「指摘なし」の 1 行を出す', (t) => {
  const r = merge(t, '指摘なし\n', '指摘なし');
  assert.equal(r.stdout, '## 指摘の一覧\n指摘なし\n\n比べたファイル: 2 件\n指摘: 0 件\n');
});

test('読めないファイル、形の違う返り値、ない返り値で止まる', (t) => {
  for (const [bad, word] of [['読めないファイル: a.md', '読めないファイル: a.md'], ['問題ありません', '形でない'], [`${HEAD}| a.md:1 | r.md 主語 | x |\n`, '形でない'], [HEAD, '形でない'], [null, '読めない']]) {
    const r = merge(t, '指摘なし', bad);
    assert.equal(r.status, 2, r.stdout);
    assert.match(r.stderr, /^理由: .*\nユーザーが次にすること: /);
    assert.ok(r.stderr.includes(word), r.stderr);
  }
  assert.equal(spawnSync(process.execPath, [script]).status, 2, '引数がないときは 2');
});
