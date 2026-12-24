#!/usr/bin/env node
// 目的: check-result.mjs が、形に合う結果を通し、欄の抜け、形にない欄、閉じた選択肢の外の値、件数の外れ、欄「決まらない」、文脈になかった章、phase の一覧との食い違い、下書きの章の抜けを、理由とユーザーが次にすることの 2 行で止め、引数の誤りで終了コード 2 になるかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の check-result.mjs と、見本の 構成の案の下書き.md、references/ の形のファイル、ajv-skip.mjs が読む Ajv 一式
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
const script = path.join(here, '..', 'check-result.mjs');
const sampleDraft = fs.readFileSync(path.join(here, '見本', '構成の案の下書き.md'), 'utf8');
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

const phase = (n) => ({ 番号: String(n), 名前: `phase ${n}`, 作業の番号: 'なし', 'phase の入力': 'なし', 'phase の出力': 'なし' });
const phases = { 'phase の一覧': [phase(1), phase(2)], 開始時の入力の表: [{ 項目: 'ログのパス', 入力の種類: 'ユーザーのチャット入力', 必須か任意か: '必須', 受け取り方: '依頼の文面', 読み取れないときの動作: '聞き取る(step 2-2)' }], 最終出力の表: [{ 名前: '点検の報告', 出力の種類: 'チャットへの表示(成果物の表示)', 見分け方: '見出し「点検の報告」', '0 件でもよいか': 'いいえ' }], name: 'checking-logs', 題名: 'ログの点検', description: 'ログを点検する。' };
const step = (s, kind = '固定の手順') => ({ step: s, 名前: 'x', 種別: kind, 流れのパターン: '直列', 入力: 'なし', 出力: 'なし', 中止の条件: 'なし', 中止の理由: 'なし', ユーザーが次にすること: 'なし', 中止までの成果物: 'なし', 選択肢: 'なし', 行き先: 'なし', '1 件の定義': 'なし', '0 件のときの動き': 'なし', 決めた値: 'なし', 使うリファレンスの章: 'なし' });
const steps = { 'step の一覧': [step('1-1'), step('2-1', 'AI による推論'), step('2-2')], 付属のファイルの一覧: [{ パス: 'references/ログの点検の基準.md', 種類: '判定の基準', 内容: 'x', 章の本文: 'なし' }] };
const others = { 'phase の一覧.json': phases };

test('形に合う結果は終了コード 0', { skip: AJV_SKIP }, () => {
  for (const [s, n, v, o] of [
    ['2-5', '文脈になかった章の一覧.json', { 文脈になかった章の一覧: [] }],
    ['4-1', 'phase の一覧.json', phases],
    ['5-1', 'step の一覧.json', steps, others],
    ['5-2', '受け渡す値と中間成果物の表.json', { 受け渡す値の表: [{ 名前: '行', '出す step': '2-1', '使う step': '2-2', 中身: '行の一覧' }], 中間成果物の表: [] }],
    ['5-3', '合格の条件.json', { 合格の条件: [{ phase: '1', 条件の一覧: ['a'] }, { phase: '2', 条件の一覧: ['b'] }] }, others],
    ['7-1', '構成の案の下書き.md', sampleDraft],
    ['8-1', '写す値の一覧.json', { 写す値の一覧: [{ 番号: '1', 値の名前: '目的', 値: 'x', 構成の案の置き場: '章 1' }] }],
  ]) {
    const r = run(s, n, v, o);
    assert.equal(r.status, 0, `${s}: ${r.stderr}`);
  }
});

test('欄の抜け、形にない欄、閉じた選択肢の外の値、件数の外れ、JSON でない中身は止める', { skip: AJV_SKIP }, () => {
  stopped(run('4-1', 'phase の一覧.json', { ...phases, 'phase の一覧': [] }));
  stopped(run('4-1', 'phase の一覧.json', { ...phases, 余分: '1' }));
  stopped(run('4-1', 'phase の一覧.json', { ...phases, 'phase の一覧': [phase(2)] }));
  stopped(run('5-1', 'step の一覧.json', { ...steps, 'step の一覧': [step('1-1', '推論')] }, others));
  stopped(run('5-2', '受け渡す値と中間成果物の表.json', { 受け渡す値の表: [] }));
  stopped(run('2-5', '文脈になかった章の一覧.json', { 文脈になかった章の一覧: ['知らない章'] }));
  stopped(run('5-3', '合格の条件.json', '{'));
  stopped(run('8-1', '写す値の一覧.json', { 写す値の一覧: [] }));
});

test('欄「決まらない」と、文脈になかった章と、phase の一覧との食い違いと、下書きの章の抜けは止める', { skip: AJV_SKIP }, () => {
  const r = run('4-1', 'phase の一覧.json', { 決まらない: '作業の順が読めない' });
  stopped(r, 5);
  assert.match(r.stderr, /決まらない/);
  const c = run('2-5', '文脈になかった章の一覧.json', { 文脈になかった章の一覧: ['雛形の「雛形の本文」の章'] });
  stopped(c, 5);
  assert.match(c.stderr, /規約集の一式\(雛形の「雛形の本文」の章\)が読み込まれていない/);
  stopped(run('5-1', 'step の一覧.json', { ...steps, 'step の一覧': [step('1-1'), step('2-2')] }, others));
  stopped(run('5-1', 'step の一覧.json', { ...steps, 'step の一覧': [step('1-1')] }, others));
  stopped(run('5-3', '合格の条件.json', { 合格の条件: [{ phase: '1', 条件の一覧: ['a'] }] }, others));
  stopped(run('5-3', '合格の条件.json', { 合格の条件: [{ phase: '1', 条件の一覧: ['a'] }, { phase: '2', 条件の一覧: ['b'] }] }));
  stopped(run('5-3', '合格の条件.json', { 合格の条件: [{ phase: '1', 条件の一覧: ['a'] }, { phase: '2', 条件の一覧: ['b'] }, { phase: '3', 条件の一覧: ['c'] }] }, others));
  const d = run('7-1', '構成の案の下書き.md', sampleDraft.replace('## 7. 受け渡す値\n', ''));
  stopped(d);
  assert.match(d.stderr, /章「## 7\. 受け渡す値」がない/);
});

test('引数の誤りは終了コード 2', () => {
  assert.equal(spawnSync(process.execPath, [script], { encoding: 'utf8' }).status, 2);
  assert.equal(spawnSync(process.execPath, [script, '9-9', 'a.json'], { encoding: 'utf8' }).status, 2);
});
