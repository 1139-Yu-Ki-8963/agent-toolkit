#!/usr/bin/env node
// 目的: merge-check-results.mjs が、2 つの返り値の同じ組を 1 件にして先の指摘を使い、答えの番号の指摘を答えの一覧の順に、語の指摘をそのあとに並べるかと、2 つとも指摘が 0 件で「指摘なし」を出すかと、形か答えの番号に外れる返り値を終了コード 5 で、形に外れる材料を 1 で、引数の誤りを 2 で止めるかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の merge-check-results.mjs と、references/ の形のファイルとつながりの一覧と、ajv-skip.mjs が読む Ajv 一式
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { AJV_SKIP } from './ajv-skip.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'merge-check-results.mjs');
const H = '| 答えの番号か語 | 項目 | 足りない記述か 2 通りの読み |\n|---|---|---|\n';
const answer = (番号) => ({ 番号, 質問の文: '問い', 答え: '答え' });
const MATERIAL = { 突き合わせる観点: '観点 1 と観点 2', 下書き: '# 下書き', 答えの一覧: [answer('6-1'), answer('深掘り 1'), answer('7-3')], 語の定義の表: '| 語 |' };
const none = { 答えの指摘: [], 語の指摘: [] };
const run = (a, b, material = MATERIAL) => {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'merge-check-results-'));
  const files = ['1.json', '2.json', '突き合わせの材料.json'].map((f) => path.join(tmp, f));
  try {
    [a, b, material].forEach((v, i) => fs.writeFileSync(files[i], typeof v === 'string' ? v : JSON.stringify(v)));
    return spawnSync(process.execPath, [script, ...files], { encoding: 'utf8' });
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
};

test('同じ組は 1 件にして先の指摘を使い、答えの一覧の順、語と項目の順に並べる', { skip: AJV_SKIP }, () => {
  const r = run(
    { 答えの指摘: [{ 番号: '7-3', 足りない記述: '一人目' }], 語の指摘: [{ 語: '要約', 項目: '範囲', 読みの候補: ['全文', '要点'] }] },
    { 答えの指摘: [{ 番号: '7-3', 足りない記述: '二人目' }, { 番号: '6-1', 足りない記述: '章 1 に\n「a|b」がない' }], 語の指摘: [{ 語: '要約', 項目: '範囲', 読みの候補: ['別', '読み'] }, { 語: '要約', 項目: '何か', 読みの候補: ['紙', 'ファイル'] }] },
  );
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, `${H}| 6-1 | なし | 章 1 に 「a\\|b」がない |\n| 7-3 | なし | 一人目 |\n| 要約 | 何か | 紙、ファイル |\n| 要約 | 範囲 | 全文、要点 |\n`);
});

test('2 つとも指摘が 0 件なら「指摘なし」', { skip: AJV_SKIP }, () => {
  const r = run(none, none);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, '指摘なし\n');
});

test('JSON でない返り値、形に外れる返り値、答えの一覧にない番号は、返り値のファイルと外れの欄を出して終了コード 5', { skip: AJV_SKIP }, () => {
  for (const [bad, where] of [
    ['指摘なし', /2\.json/],
    [{ 答えの指摘: [] }, /2\.json \/語の指摘: 必須の欄がない/],
    [{ 答えの指摘: [], 語の指摘: [{ 語: '要約', 項目: '長さ', 読みの候補: ['a', 'b'] }] }, /2\.json \/語の指摘\/0\/項目: /],
    [{ 答えの指摘: [], 語の指摘: [{ 語: '要約', 項目: '範囲', 読みの候補: ['a'] }] }, /2\.json \/語の指摘\/0\/読みの候補: /],
    [{ 答えの指摘: [{ 番号: '6', 足りない記述: 'x' }], 語の指摘: [] }, /2\.json \/答えの指摘\/0\/番号: 値 6 が /],
  ]) {
    const r = run(none, bad);
    assert.equal(r.status, 5, JSON.stringify(bad));
    assert.match(r.stderr, where);
    assert.match(r.stderr, /^理由: .*\nユーザーが次にすること: /);
  }
});

test('形に外れる材料は終了コード 1', { skip: AJV_SKIP }, () => {
  const r = run(none, none, { 答えの一覧: [answer('6-1')] });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /\/下書き: 必須の欄がない/);
});

test('引数の誤りは終了コード 2', () => {
  assert.equal(spawnSync(process.execPath, [script, 'a']).status, 2);
});
