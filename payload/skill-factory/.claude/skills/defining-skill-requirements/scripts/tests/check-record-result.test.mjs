#!/usr/bin/env node
// 目的: check-record-result.mjs が、リファレンスの出力の例の聞き取りの記録を持つ結果を通し、欄の抜け、選択肢の外の値、章の抜け、step 5-2 の「事実確認まで」を終了コード 1 で、「決まらない」を終了コード 5 で、理由とユーザーが次にすることの 2 行を出して止めるかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の check-record-result.mjs と、references/ の調査と語の定義.md の出力の例と、聞き取りの記録の結果.schema.jsonと、ajv-skip.mjs が読む Ajv 一式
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

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', 'check-record-result.mjs');
// 改行の書き方(LF と CRLF)が違うリファレンスでも、行の文字が同じなら同じ行として探せるようにする
const refLines = fs.readFileSync(path.join(here, '..', '..', 'references', '調査と語の定義.md'), 'utf8').split(/\r?\n/);
const at = refLines.indexOf('出力の例(聞き取りの記録.md):');
const open = refLines.findIndex((l, i) => i > at && l === '```text');
const close = refLines.findIndex((l, i) => i > open && l === '```');
const example = refLines.slice(open + 1, close).join('\n') + '\n';

const check = (result, step) => {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-record-result-'));
  try {
    const file = path.join(tmp, 'r.json');
    fs.writeFileSync(file, typeof result === 'string' ? result : JSON.stringify(result));
    return spawnSync(process.execPath, [script, file, step], { encoding: 'utf8' });
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
};
// 出力の例の章「進んだ段階」の値だけを、テストごとの値に置き換えて、ほかの章は例のまま使う
const ok = (stage, choice = '書く') => ({ 聞き取りの内容: example.replace(/## 進んだ段階\n\n[^\n]+/, `## 進んだ段階\n\n${stage}`), 聞き取りの記録の書き換えの有無: choice });

test('出力の例の聞き取りの記録を持つ結果は終了コード 0 で、書き換えの有無を出す', { skip: AJV_SKIP }, () => {
  assert.ok(at >= 0 && open > at && close > open);
  let r = check(ok('事実確認まで', '変更なし'), '6-3');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, '変更なし\n');
  r = check(ok('判定まで'), '5-2');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, '書く\n');
});

test('欄の抜けと余分な欄と選択肢の外の値は終了コード 1', { skip: AJV_SKIP }, () => {
  for (const bad of [{ 聞き取りの内容: example }, { ...ok('判定まで'), 余分: 1 }, ok('判定まで', 'たぶん書く'), '{', []]) {
    const r = check(bad, '7-3');
    assert.equal(r.status, 1);
    assert.match(r.stderr, /^理由: .*\nユーザーが次にすること: /);
  }
});

test('章が抜けた聞き取りの内容と、step 5-2 の「事実確認まで」は終了コード 1', { skip: AJV_SKIP }, () => {
  const noAnswer = ok('判定まで');
  noAnswer['聞き取りの内容'] = noAnswer['聞き取りの内容'].replace('## 答え', '## こたえ');
  let r = check(noAnswer, '9-2');
  assert.equal(r.status, 1);
  assert.match(r.stderr, /章「答え」/);
  r = check(ok('事実確認まで'), '5-2');
  assert.equal(r.status, 1);
  assert.match(r.stderr, /進んだ段階/);
});

test('「決まらない」は終了コード 5 で止まる', { skip: AJV_SKIP }, () => {
  const r = check(ok('判定まで', '決まらない'), '6-3');
  assert.equal(r.status, 5);
  assert.match(r.stderr, /^理由: step 6-3 で、聞き取りの記録を書き換えるかが決まらない。\nユーザーが次にすること: /);
});

test('引数の誤りは終了コード 2', () => {
  assert.equal(spawnSync(process.execPath, [script]).status, 2);
  assert.equal(spawnSync(process.execPath, [script, 'a.json', '8-1']).status, 2);
});
