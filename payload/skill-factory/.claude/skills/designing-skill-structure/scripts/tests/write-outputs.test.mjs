#!/usr/bin/env node
// 目的: write-outputs.mjs が、書く先に書かずに、ないファイルと中身が違うファイルだけの中身を一時フォルダの書く中身の下に作って書く一覧を出し、中身が同じファイルを一覧に入れず、この実行で書いていない既にあるファイルがあるときは書く一覧を作って終了コード 4 とパスを出すかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の write-outputs.mjs と references/ の形のファイルと、ajv-skip.mjs が読む Ajv 一式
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

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'write-outputs.mjs');
const setup = (fn) => {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'write-outputs-')));
  try {
    const tmp = path.join(root, 'tmp');
    const out = path.join(root, 'out');
    fs.mkdirSync(tmp);
    const plan = path.join(out, '分割設計書.md');
    const sample = path.join(out, 'テストの見本', '議事録.md');
    fs.writeFileSync(path.join(tmp, '書く下書き.json'), JSON.stringify({ 書く下書き: '# 分割設計書\n' }));
    fs.writeFileSync(path.join(tmp, '受け渡しの見本の一覧.json'), JSON.stringify({ 受け渡しの見本の一覧: [{ パス: sample, 中身: '# 議事録\n' }] }));
    const run = (...a) => spawnSync(process.execPath, [script, tmp, plan, ...a], { encoding: 'utf8' });
    const inTmp = (rel) => path.join(tmp, '書く中身', rel);
    // step 9-4 と 9-5 の代わりに、書く一覧のとおりに書き、書いたファイルの一覧に追加する。
    const writeAll = (stdout) => {
      for (const f of JSON.parse(stdout).書く一覧) {
        fs.mkdirSync(path.dirname(f.書く先), { recursive: true });
        fs.copyFileSync(f.中身のパス, f.書く先);
      }
      const rec = path.join(tmp, '書いたファイルの一覧.json');
      const before = fs.existsSync(rec) ? JSON.parse(fs.readFileSync(rec, 'utf8')) : [];
      fs.writeFileSync(rec, JSON.stringify([...before, ...JSON.parse(stdout).書く一覧.map((f) => f.書く先)]));
    };
    fn({ out, plan, sample, run, tmp, inTmp, writeAll });
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
};

test('書く先に書かずに、書く中身を一時フォルダに作り、書く一覧を出す', { skip: AJV_SKIP }, () => setup(({ out, plan, sample, run, tmp, inTmp }) => {
  const r = run();
  assert.equal(r.status, 0, r.stderr);
  const result = JSON.parse(r.stdout);
  assert.deepEqual(result, {
    書く一覧: [
      { 書く先: plan, 中身のパス: inTmp('分割設計書.md'), 既にある: false },
      { 書く先: sample, 中身のパス: inTmp(path.join('テストの見本', '議事録.md')), 既にある: false },
    ],
    変更なし: [],
  });
  assert.equal(fs.existsSync(out), false, '最終出力の置き場に書いていない');
  assert.equal(fs.readFileSync(inTmp(path.join('テストの見本', '議事録.md')), 'utf8'), '# 議事録\n');
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(tmp, '書く一覧.json'), 'utf8')), result);
}));

test('書いたあとに中身が同じなら、書く一覧に入れない', { skip: AJV_SKIP }, () => setup(({ plan, sample, run, writeAll }) => {
  writeAll(run().stdout);
  const r = run();
  assert.equal(r.status, 0);
  assert.deepEqual(JSON.parse(r.stdout), { 書く一覧: [], 変更なし: [plan, sample] });
}));

test('この実行で書いていない既にあるファイルがあるときは、書く一覧を作って終了コード 4 とパスを出す', { skip: AJV_SKIP }, () => setup(({ plan, run, tmp, inTmp }) => {
  fs.mkdirSync(path.dirname(plan), { recursive: true });
  fs.writeFileSync(plan, '前の分割設計書\n');
  const r = run();
  assert.equal(r.status, 4, r.stderr);
  assert.equal(r.stdout, `${plan}\n`);
  assert.equal(JSON.parse(fs.readFileSync(path.join(tmp, '書く一覧.json'), 'utf8')).書く一覧[0].既にある, true);
  assert.equal(fs.readFileSync(plan, 'utf8'), '前の分割設計書\n', '書く先には書かない');
  assert.equal(fs.readFileSync(inTmp('分割設計書.md'), 'utf8'), '# 分割設計書\n');
}));

test('この実行で書いたファイルの中身が変わったときは、聞かずに書く一覧に入れ、前の書く中身を残さない', { skip: AJV_SKIP }, () => setup(({ plan, run, tmp, inTmp, writeAll }) => {
  writeAll(run().stdout);
  fs.writeFileSync(path.join(tmp, '書く下書き.json'), JSON.stringify({ 書く下書き: '# 直した分割設計書\n' }));
  const r = run();
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout).書く一覧.map((f) => f.書く先), [plan]);
  assert.equal(fs.existsSync(inTmp(path.join('テストの見本', '議事録.md'))), false);
}));

test('分割設計書のパスのフォルダの外の見本のパスは止める', { skip: AJV_SKIP }, () => setup(({ out, run, tmp }) => {
  fs.writeFileSync(path.join(tmp, '受け渡しの見本の一覧.json'), JSON.stringify({ 受け渡しの見本の一覧: [{ パス: path.join(out, '..', '外.md'), 中身: 'x\n' }] }));
  const r = run();
  assert.equal(r.status, 1);
  // 使う人が、理由と直し方を 1 行ずつ読めるように、標準エラーが 2 行だけであることを確かめる
  assert.match(r.stderr, /^理由: .+\nユーザーが次にすること: .+\n$/);
}));

test('結果の JSON を読めないときは止め、引数の誤りは終了コード 2', { skip: AJV_SKIP }, () => setup(({ run, tmp }) => {
  fs.rmSync(path.join(tmp, '書く下書き.json'));
  const r = run();
  assert.equal(r.status, 1);
  // 使う人が、理由と直し方を 1 行ずつ読めるように、標準エラーが 2 行だけであることを確かめる
  assert.match(r.stderr, /^理由: .+\nユーザーが次にすること: .+\n$/);
  assert.equal(spawnSync(process.execPath, [script, tmp], { encoding: 'utf8' }).status, 2);
}));
