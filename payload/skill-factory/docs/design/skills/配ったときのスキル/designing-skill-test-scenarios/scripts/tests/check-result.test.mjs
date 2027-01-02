#!/usr/bin/env node
// 目的: check-result.mjs が、step 3-2、3-4、4-7 の結果を、形と閉じた選択肢と件数と根拠の引用で確かめ、全文でない前提の状況、正常系のシナリオが通さない phase、「決まらない」のときに、リファレンスと SKILL.md が決めた中止の 2 行と終了コード 1 を出し、合うときに 0 を出すことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の check-result.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-result-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
let k = 0;
const dir = (files) => {
  const d = path.join(tmp, `case-${++k}`);
  fs.mkdirSync(d);
  for (const [n, v] of Object.entries(files)) fs.writeFileSync(path.join(d, n), typeof v === 'string' ? v : JSON.stringify(v));
  return d;
};
const run = (step, d) => spawnSync(process.execPath, [path.join(here, '..', 'check-result.mjs'), step, d], { encoding: 'utf8' });

const PLAN = '# 計画\n### ログ\n- パス: a.log\n- 中身: 次のとおり\n### 写し\n- パス: b.md\n- 中身: SKILL.md の 3 行(写し)\n';
const SEE = { 見る中身の組: [
  { 前提の状況: 'ログ', パス: 'a.log', 行: 4, 見る範囲: [{ 行: 4, 文: '- 中身: 次のとおり' }] },
  { 前提の状況: '写し', パス: 'b.md', 行: 7, 見る範囲: [{ 行: 7, 文: '- 中身: SKILL.md の 3 行(写し)' }] },
] };
const judge = (a, b) => ({ 判定: [
  { 前提の状況: 'ログ', 行: 4, 全文か: a, 根拠: { ファイル: 'plan.md', 行: 4, 引用: '次のとおり' } },
  { 前提の状況: '写し', 行: 7, 全文か: b, 根拠: { ファイル: 'plan.md', 行: 7, 引用: '3 行(写し)' } },
] });
const files32 = (j) => ({ '読んだテスト計画書.md': PLAN, 'シナリオの一覧.json': SEE, '前提の状況の判定.json': j });

test('3-2: すべて全文なら 0、全文でない組と決まらない組は中止、形の外れも中止', () => {
  assert.equal(run('3-2', dir(files32(judge('はい', 'はい')))).status, 0);
  const r = run('3-2', dir(files32(judge('はい', 'いいえ'))));
  assert.equal(r.status, 1);
  assert.equal(r.stderr, '理由: 前提の状況 写し の中身が、置くファイルの全文でなく、ファイルの説明か元のファイルとの差分で書かれている。\nユーザーが次にすること: テスト計画書の章「前提の状況として置くファイルとコマンド」の中身を、ファイルの全文か、「- 元のファイル:」の行と変える箇所の組の形に直してから、もう一度実行する。\n');
  assert.match(run('3-2', dir(files32(judge('決まらない', 'はい')))).stderr, /^理由: 前提の状況 ログ の中身が、置くファイルの全文かを決められない。/);
  const bad = judge('はい', 'はい');
  bad['判定'][0]['根拠']['引用'] = 'ない文';
  bad['判定'].pop();
  const r2 = run('3-2', dir(files32(bad)));
  assert.equal(r2.status, 1);
  assert.match(r2.stderr, /件数 1 が、.*件数 2 と違う、判定の 1 件目の根拠の引用が、4 行目の文字にない/);
});

const SKILL = '# x\n## phase 1 読み込み\n## phase 2 入力\n## phase 3 承認\n## phase 4 修正\n';
const files34 = (rows, passes) => {
  const d = dir({ 'シナリオの表の値.json': { シナリオ: [{ シナリオの番号: 'S1', 実施する範囲: '正常系だけ', '通す phase': passes }, { シナリオの番号: 'S2', 実施する範囲: '全件', '通す phase': '4' }] } });
  fs.writeFileSync(path.join(d, 'SKILL.md'), SKILL);
  fs.writeFileSync(path.join(d, '読んだテスト計画書.json'), JSON.stringify({ 'テスト対象のスキルの SKILL.md': path.join(d, 'SKILL.md') }));
  fs.writeFileSync(path.join(d, '正常系の phase の判定.json'), JSON.stringify({ 'phase の一覧': rows.map(([p, v]) => ({ phase: p, 正常系で除くか: v, 根拠: { ファイル: 'SKILL.md', 行: Number(p) + 1, 引用: `## phase ${p}` } })) }));
  return d;
};

test('3-4: 除く phase のほかをすべて通すなら 0、足りない phase と決まらないは中止', () => {
  assert.equal(run('3-4', files34([['1', 'いいえ'], ['2', 'いいえ'], ['3', 'いいえ'], ['4', 'はい']], '1、2、3')).status, 0);
  const r = run('3-4', files34([['1', 'いいえ'], ['2', 'いいえ'], ['3', 'いいえ'], ['4', 'いいえ']], '1、2'));
  assert.equal(r.status, 1);
  assert.equal(r.stderr, '理由: 正常系のシナリオ S1 の通す phase が、phase 3、4 を持たない。\nユーザーが次にすること: designing-skill-test-cases でテスト計画書を作り直し、最初に流すケースと同じ操作で phase 3、4 の合格の条件を期待する結果に持つテストケースを持たせてから、もう一度実行する。\n');
  assert.match(run('3-4', files34([['1', 'いいえ'], ['2', '決まらない']], '1、2')).stderr, /^理由: テスト対象のスキルの phase 2 が、正常系で除く phase かを決められない。/);
  assert.match(run('3-4', files34([['1', 'たぶん']], '1')).stderr, /選択肢\(はい、いいえ、決まらない\)にない/);
});

const reject = (text, a, b, c, q) => ({ '却下の理由の判定.json': { 却下の理由: text, 正常系だけを指すか: a, '1 回の実行で終わるすべてを指すか': b, 全件を指すか: c, 根拠: { 引用: q } } });

test('4-7: はいがちょうど 1 つなら範囲を標準出力に出し、決まらない、はいが 0 か 2 以上のときは中止', () => {
  const r = run('4-7', dir(reject('中止で終わるシナリオも流したい', 'いいえ', 'はい', 'いいえ', '中止で終わるシナリオも')));
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, '1 回の実行で終わるすべて\n');
  const r2 = run('4-7', dir(reject('異常系も流したい', 'いいえ', '決まらない', '決まらない', '異常系')));
  assert.equal(r2.status, 1);
  assert.equal(r2.stderr, '理由: 却下の理由「異常系も流したい」は、実施する範囲の 3 つの値のどれも指さない。\nユーザーが次にすること: 実施するケースの番号を依頼の文に書いて、もう一度実行する。\n');
  assert.match(run('4-7', dir(reject('前提の状況を変えたい', 'いいえ', 'いいえ', 'いいえ', '前提'))).stderr, /どれも指さない/);
  assert.match(run('4-7', dir(reject('1 本だけか全部', 'はい', 'いいえ', 'はい', '1 本'))).stderr, /どれも指さない/);
  assert.match(run('4-7', dir(reject('x', 'たぶん', 'いいえ', 'いいえ', 'y'))).stderr, /正常系だけを指すか」の値「たぶん」.*、欄「根拠」の引用が/);
});

test('step の番号の誤りは 2、結果のファイルがないときは中止', () => {
  assert.equal(run('9-9', tmp).status, 2);
  assert.equal(run('4-7', dir({})).status, 1);
});
