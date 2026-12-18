#!/usr/bin/env node
// 目的: show-decisions.mjs が、決めた仮と今は決めない仮を、仮の番号の順に仮ごとの塊(見出しと、値、決めた人、決めた日、由来の 4 行。今は決めない仮は値の 1 行)で出し、形に外れる一覧と引数の誤りで止まることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の show-decisions.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AJV_SKIP } from './ajv-skip.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', 'show-decisions.mjs');
const run = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8' });
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'show-decisions-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const w = (name, doc) => { const p = path.join(tmp, name); fs.writeFileSync(p, JSON.stringify(doc)); return p; };

test('show-decisions: 決めた仮と今は決めない仮を、仮の番号の順の塊で出す', { skip: AJV_SKIP }, () => {
  const l = w('a.json', {
    '版': '1',
    '決めた値': [
      { '仮の番号': 7, '決めた値': '「数量を入れてください」', '決めた人': '鈴木', '決めた日': '2026-01-02', '由来': '今回の答え' },
      { '仮の番号': 2, '決めた値': '前の値', '決めた人': '前の人', '決めた日': '2025-12-31', '由来': '前の回の決定' },
    ],
    '今は決めない': [5],
  });
  const r = run(l);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, [
    '**仮-2**', '- 値: 前の値', '- 決めた人: 前の人', '- 決めた日: 2025-12-31', '- 由来: 前の回の決定', '',
    '**仮-5**', '- 値: 今は決めない', '',
    '**仮-7**', '- 値: 「数量を入れてください」', '- 決めた人: 鈴木', '- 決めた日: 2026-01-02', '- 由来: 今回の答え', '',
  ].join('\n'));
});

test('show-decisions: どちらも 0 件のときは、その旨の 1 行を出す', { skip: AJV_SKIP }, () => {
  const r = run(w('b.json', { '版': '1', '決めた値': [], '今は決めない': [] }));
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, '決めた仮も、今は決めない仮もありません。\n');
});

test('show-decisions: 形に外れる一覧は終了コード 1、読めない一覧は 1、引数の誤りは 2', { skip: AJV_SKIP }, () => {
  const bad = run(w('c.json', { '版': '1', '決めた値': [{ '仮の番号': 1 }], '今は決めない': [] }));
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /^理由: .*\nユーザーが次にすること: /);
  assert.equal(run(path.join(tmp, 'ない.json')).status, 1);
  assert.equal(run().status, 2);
});
