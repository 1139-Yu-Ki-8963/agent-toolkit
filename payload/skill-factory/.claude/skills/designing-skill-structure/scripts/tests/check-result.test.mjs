#!/usr/bin/env node
// 目的: check-result.mjs が、形に合う結果を通し、step 8-1 で質問の件数を出し、欄の抜け、件数の外れ、欄「決まらない」、切り方の案の 0 件、一覧にない選んだ案を、理由とユーザーが次にすることの 2 行で止めるかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の check-result.mjs と references/ の形のファイルと、ajv-skip.mjs が読む Ajv 一式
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

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'check-result.mjs');
const run = (step, name, result, others = {}) => {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-result-'));
  try {
    for (const [n, v] of Object.entries(others)) fs.writeFileSync(path.join(tmp, n), JSON.stringify(v));
    const file = path.join(tmp, name);
    fs.writeFileSync(file, typeof result === 'string' ? result : JSON.stringify(result));
    return spawnSync(process.execPath, [script, step, file], { encoding: 'utf8' });
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
};
const stopped = (r, code = 1) => {
  assert.equal(r.status, code, r.stderr);
  // 使う人が、理由と直し方を 1 行ずつ読めるように、標準エラーが 2 行だけであることを確かめる
  assert.match(r.stderr, /^理由: .+\nユーザーが次にすること: .+\n$/);
};
const plan = { 番号: '1', 名前: '成果物ごとに 1 本', 切る候補: '作業 1 と作業 2 の間', 切る所: '作業 1 と作業 2 の間', スキルの一覧: '新規 1: a(作業 1)、新規 2: b(作業 2)', 根拠: '規則「1 つのスキルが扱う場面と目的は 1 つ」' };
const draft = ['# 議事録の整理のスキルの分割設計書', '', '要件定義書: output/要件定義書.md', '', '## 1. 選んだ切り方と根拠', '## 2. 作業と受け持つスキルの対応', '## 3. 新しく作るスキル', '## 4. スキルの間の受け渡し', '## 5. 質問への答えの一覧', '## 6. 値の出どころ', '## 7. 切り方の案の一覧', ''].join('\n');

test('形に合う結果は終了コード 0 で、step 8-1 では質問の件数を出す', { skip: AJV_SKIP }, () => {
  assert.equal(run('4-1', '作業の流れの表.json', { 作業の流れの表: [{ 番号: '1', 作業: '議事録を書く', 入力: ['文字起こし'], 出力: ['議事録'] }] }).status, 0);
  assert.equal(run('5-1', '集めた既にあるスキルの一覧.json', { 組の一覧: [], 既にあるスキルとの重なり: 'なし', 調べた範囲: 'skills/' }).status, 0);
  assert.equal(run('6-1', '切り方の案の一覧.json', { 切り方の案の一覧: [plan] }).status, 0);
  assert.equal(run('6-2', '選んだ案.json', { 選んだ案: plan }, { '切り方の案の一覧.json': { 切り方の案の一覧: [plan] } }).status, 0);
  assert.equal(run('7-1', '分割設計書の下書き.json', { 分割設計書の下書き: draft }).status, 0);
  assert.equal(run('9-1', '受け渡しの見本の一覧.json', { 受け渡しの見本の一覧: [{ パス: 'output/テストの見本/議事録.md', 中身: '# 議事録' }] }).status, 0);
  const r = run('8-1', '質問の一覧.json', { 質問の一覧: [{ 番号: '1', 章と項目: '章 3 の受け持つ受け手', 質問の文: '受け手を教えてください。' }] });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, '1\n');
});

test('欄の抜け、形にない欄、件数の外れ、JSON でない中身は止める', { skip: AJV_SKIP }, () => {
  stopped(run('4-1', '作業の流れの表.json', { 作業の流れの表: [] }));
  stopped(run('5-2', '重なるスキルの一覧.json', { 重なるスキルの一覧: [{ スキルの名前: 'a' }] }));
  stopped(run('5-3', '関係するスキルの一覧.json', { 関係するスキルの一覧: [], 余分: 1 }));
  stopped(run('6-1', '切り方の案の一覧.json', { 切り方の案の一覧: [plan, plan, plan, plan] }));
  stopped(run('8-3', '書く下書き.json', { 書く下書き: draft.replace('## 5. 質問への答えの一覧\n', '') }));
  stopped(run('7-2', '受け渡しの指摘の一覧.json', '{'));
});

test('欄「決まらない」と切り方の案の 0 件は 5 で、一覧にない選んだ案は 1 で止める', { skip: AJV_SKIP }, () => {
  const r = run('5-2', '重なるスキルの一覧.json', { 重なるスキルの一覧: [], 決まらない: '答えが食い違う' });
  stopped(r, 5);
  assert.match(r.stderr, /決まらない/);
  const z = run('6-1', '切り方の案の一覧.json', { 切り方の案の一覧: [] });
  stopped(z, 5);
  assert.match(z.stderr, /切り方の案がない/);
  stopped(run('6-2', '選んだ案.json', { 選んだ案: { ...plan, 番号: '2' } }, { '切り方の案の一覧.json': { 切り方の案の一覧: [plan] } }));
});

test('作業の流れの表にない重なる作業の番号は、番号の名前を出して止める', { skip: AJV_SKIP }, () => {
  const at = (n) => run('5-2', '重なるスキルの一覧.json', { 重なるスキルの一覧: [{ スキルの名前: 'a', 'SKILL.md のパス': 'skills/a/SKILL.md', description: '書く', 重なる作業の番号: [n] }] }, { '作業の流れの表.json': { 作業の流れの表: [{ 番号: '1', 作業: '議事録を書く', 入力: ['文字起こし'], 出力: ['議事録'] }] } });
  assert.equal(at('1').status, 0, at('1').stderr);
  stopped(at('9'));
  assert.match(at('9').stderr, /9/);
});

test('引数の誤りは終了コード 2', () => {
  assert.equal(spawnSync(process.execPath, [script, '3-1', 'x.json'], { encoding: 'utf8' }).status, 2);
});

test('書く下書きの章 5 の行の数は、前からある行の数と質問の件数の和とする', { skip: AJV_SKIP }, () => {
  const rows = (n) => draft.replace('## 5. 質問への答えの一覧', ['## 5. 質問への答えの一覧', '', '| 質問の番号 | 質問 | 答え |', '|---|---|---|', ...Array.from({ length: n }, (_, i) => `| ${i + 1} | 受け手 | 参加者 |`), ''].join('\n'));
  const q = { 番号: '1', 章と項目: '章 3', 質問の文: '受け手を教えてください。' };
  const at = (step, before, questions, after) => (step === '8-3'
    ? run('8-3', '書く下書き.json', { 書く下書き: rows(after) }, { '分割設計書の下書き.json': { 分割設計書の下書き: rows(before) }, '質問の一覧.json': { 質問の一覧: Array(questions).fill(q) } })
    : run('8-1', '質問の一覧.json', { 質問の一覧: [] }, { '分割設計書の下書き.json': { 分割設計書の下書き: rows(before) }, '書く下書き.json': { 書く下書き: rows(after) } }));
  assert.equal(at('8-3', 0, 4, 4).status, 0);
  assert.equal(at('8-3', 2, 1, 3).status, 0);
  assert.equal(at('8-1', 0, 0, 0).status, 0);
  stopped(at('8-3', 0, 4, 8));
  stopped(at('8-1', 0, 0, 1));
});
