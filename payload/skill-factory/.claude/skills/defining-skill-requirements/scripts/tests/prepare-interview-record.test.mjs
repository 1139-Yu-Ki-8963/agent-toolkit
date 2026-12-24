#!/usr/bin/env node
// 目的: prepare-interview-record.mjs が、結果の JSON の欄「聞き取りの内容」を一時フォルダの書く中身/聞き取りの記録.md に作り、書くパスと一時フォルダの中のパスの組の一覧を出し、要件定義書の出力先のフォルダに何も書かないかと、前の書く中身を消すかと、読めない JSON と引数の誤りで止まるかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の prepare-interview-record.mjs と references/聞き取りの記録の結果.schema.jsonと、ajv-skip.mjs が読む Ajv 一式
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

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'prepare-interview-record.mjs');
const withTmp = (fn) => {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'prepare-interview-record-'));
  try { fn(tmp); } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
};

test('欄「聞き取りの内容」を書く中身/聞き取りの記録.md に作り、組の一覧を出し、出力先のフォルダには書かない', { skip: AJV_SKIP }, () => withTmp((tmp) => {
  const json = path.join(tmp, 'r.json');
  const text = '# 聞き取りの記録\n\n## 進んだ段階\n\n判定まで\n';
  fs.writeFileSync(json, JSON.stringify({ 聞き取りの内容: text, 聞き取りの記録の書き換えの有無: '書く' }));
  const work = path.join(tmp, 'work');
  fs.mkdirSync(path.join(work, '書く中身'), { recursive: true });
  fs.writeFileSync(path.join(work, '書く中身', '要件定義書.md'), '前の step の中身\n');
  const out = path.join(tmp, 'out', 'a');
  const r = spawnSync(process.execPath, [script, json, `${out}/`, work], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const inTmp = `${work}/書く中身/聞き取りの記録.md`;
  assert.deepEqual(JSON.parse(r.stdout), [{ 書くパス: `${out}/聞き取りの記録.md`, 一時フォルダの中のパス: inTmp, 末尾の改行: 'あり' }]);
  assert.equal(fs.readFileSync(inTmp, 'utf8'), text);
  assert.deepEqual(fs.readdirSync(path.join(work, '書く中身')), ['聞き取りの記録.md']);
  assert.equal(fs.existsSync(path.join(tmp, 'out')), false);
}));

test('末尾に改行のない中身は、欄「末尾の改行」を「なし」にする', { skip: AJV_SKIP }, () => withTmp((tmp) => {
  const json = path.join(tmp, 'r.json');
  fs.writeFileSync(json, JSON.stringify({ 聞き取りの内容: '# 聞き取りの記録', 聞き取りの記録の書き換えの有無: '書く' }));
  const r = spawnSync(process.execPath, [script, json, path.join(tmp, 'out'), tmp], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(r.stdout)[0]['末尾の改行'], 'なし');
  assert.equal(fs.readFileSync(path.join(tmp, '書く中身', '聞き取りの記録.md'), 'utf8'), '# 聞き取りの記録');
}));

test('形に外れる結果は、外れの欄を出して終了コード 1 で、書く中身を作らない', { skip: AJV_SKIP }, () => withTmp((tmp) => {
  const json = path.join(tmp, 'r.json');
  fs.writeFileSync(json, '{}');
  const r = spawnSync(process.execPath, [script, json, path.join(tmp, 'out'), tmp], { encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /\/聞き取りの内容: 必須の欄がない/);
  assert.match(r.stderr, /^理由: .*\nユーザーが次にすること: /);
  assert.equal(fs.existsSync(path.join(tmp, '書く中身')), false);
}));

test('引数の誤りは終了コード 2', () => {
  assert.equal(spawnSync(process.execPath, [script, 'a.json', 'out']).status, 2);
});
