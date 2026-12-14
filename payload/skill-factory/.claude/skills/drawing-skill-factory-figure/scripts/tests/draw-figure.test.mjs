#!/usr/bin/env node
// 目的: draw-figure.mjs が、図の描き方と図の要素から SVG の中身を一時フォルダに書いて終了コード 0 になり、2 回流して同じ中身を書くことと、図の要素がないときに 1 と中止の 2 行、引数の誤りで 2 になることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の draw-figure.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'draw-figure.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'draw-figure-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const run = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8' });

test('図の要素がないときは 1、置いたあとは 0 で、2 回流して同じ中身', () => {
  fs.writeFileSync(path.join(tmp, '図の描き方.json'), JSON.stringify({ 雛形の章: '判定の結果の図の雛形' }));
  const r1 = run(tmp);
  assert.equal(r1.status, 1);
  assert.match(r1.stderr, /^理由: .*図の要素\.json を読めない.*\nユーザーが次にすること: /s);
  fs.writeFileSync(path.join(tmp, '図の要素.json'), JSON.stringify({
    合計: ['合格', '不合格', '判定できない', '未実施'].map((名前) => ({ 名前, 値: '0' })),
    ケース: [{ 番号: 'TC-01', 実施したか: '未実施', 合否: '', 実行ごとの合否: '', 根拠か未実施の理由: '流さない' }],
  }));
  assert.equal(run(tmp).status, 0);
  const first = fs.readFileSync(path.join(tmp, 'SVG の中身.svg'), 'utf8');
  assert.match(first, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" width="900" height="126"/);
  assert.equal(run(tmp).status, 0);
  assert.equal(fs.readFileSync(path.join(tmp, 'SVG の中身.svg'), 'utf8'), first);
});

test('引数がないときは 2', () => {
  assert.equal(run().status, 2);
});
