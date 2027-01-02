#!/usr/bin/env node
// 目的: write-scenario-table.mjs が、章「シナリオテストの表」を雛形の形で作って末尾に追加した中身を書く中身に作ること、既にある章を、後ろの章を残して置き換えること、テスト計画書(最終出力の置き場)には書かないこと、今の中身と同じときに書く中身を作らずに終了コード 3 を出すこと、読んだ中身と同じときに書き換えの有無を「変更なし」にすること、前の実行の書く中身を消すこと、案の実施する範囲と実施するケースの番号で流すかを決めること、読めないときと引数の誤りの終了コードを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の write-scenario-table.mjs、2 つ上の assets/シナリオテストの表の雛形.md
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
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'write-scenario-table-')));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const scenario = (no, cases, range, extra = {}) => ({ シナリオの番号: `S${no}`, 流す順: no, 含むケース: cases, '通す phase': '1、2', 終わり方: '最終出力まで', 前提の状況: 'なし', 依頼の文: 'a \\| b', 回答: 'なし', 実行の回数: '1', 実施する範囲: range, ...extra });
let k = 0;
const setup = (original, selected = 'すべて') => {
  const d = path.join(tmp, `case-${++k}`);
  fs.mkdirSync(d);
  const plan = path.join(d, 'plan.md');
  fs.writeFileSync(plan, original);
  fs.writeFileSync(path.join(d, '読んだテスト計画書.md'), original);
  fs.writeFileSync(path.join(d, '読んだテスト計画書.json'), JSON.stringify({ テスト計画書のパス: plan, 最初に流すケース: '3' }));
  fs.writeFileSync(path.join(d, '実施するケースの番号.json'), JSON.stringify({ 実施するスキルを流して確かめるケースの番号: selected }));
  fs.writeFileSync(path.join(d, 'シナリオの表の値.json'), JSON.stringify({ シナリオ: [scenario(1, ['3'], '正常系だけ'), scenario(2, ['4', '5'], '1 回の実行で終わるすべて')] }));
  fs.writeFileSync(path.join(d, '正常系の phase の判定.json'), JSON.stringify({ 'phase の一覧': [{ phase: '4', 正常系で除くか: 'はい' }, { phase: '1', 正常系で除くか: 'いいえ' }, { phase: '3', 正常系で除くか: 'はい' }] }));
  return { d, plan };
};
const run = (d, ...a) => spawnSync(process.execPath, [path.join(here, '..', 'write-scenario-table.mjs'), d, ...a], { encoding: 'utf8' });
const content = (d) => path.join(d, '書く中身', 'テスト計画書.md');
const TABLE = (r2) => [
  '## シナリオテストの表', '',
  '| シナリオの番号 | 流す順 | 流すか | 流さない理由 | 含むケース | 通す phase | 終わり方 | 前提の状況 | 依頼の文 | 回答 | 実行の回数 |',
  '|---|---|---|---|---|---|---|---|---|---|---|',
  '| S1 | 1 | 流す | なし | 3 | 1、2 | 最終出力まで | なし | a \\| b | なし | 1 |',
  `| S2 | 2 | ${r2} | 4、5 | 1、2 | 最終出力まで | なし | a \\| b | なし | 1 |`,
  '', '- 正常系で除いた phase: 3、4',
].join('\n');

test('章がないときは、中身のない行 1 行のあとに追加した中身を書く中身に作り、テスト計画書には書かずに書く一覧を出す', () => {
  const original = '# テスト計画書\n\n## 合否と中断の基準\n- 最初に流すケース: 3\n';
  const { d, plan } = setup(original);
  const r = run(d);
  assert.equal(r.status, 0, r.stderr);
  const out = JSON.parse(r.stdout);
  assert.deepEqual(out, { 書く一覧: [{ 書く先: plan, 中身のパス: content(d), 既にある: true }], 変更なし: [], 書き換えの有無: '書いた' });
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(d, '書く一覧.json'), 'utf8')), out);
  assert.equal(fs.readFileSync(content(d), 'utf8'), `${original}\n${TABLE('流さない | 実施する範囲 正常系だけ に含まれていない')}\n`);
  // 最終出力の置き場(テスト計画書)は、スクリプトが書かないので、元の中身のまま
  assert.equal(fs.readFileSync(plan, 'utf8'), original);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(d, 'シナリオの流すか.json'), 'utf8'))['案の実施する範囲'], '正常系だけ');
});

test('今の中身と同じときは、書く中身と書く一覧を作らず、前の実行の書く中身も消して終了コード 3', () => {
  const { d, plan } = setup('# テスト計画書\n');
  assert.equal(run(d).status, 0);
  fs.copyFileSync(content(d), plan);
  const before = fs.statSync(plan).mtimeMs;
  const r = run(d);
  assert.equal(r.status, 3, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout), { 書く一覧: [], 変更なし: [plan], 書き換えの有無: '書いた' });
  assert.equal(fs.existsSync(path.join(d, '書く中身')), false);
  assert.equal(fs.existsSync(path.join(d, '書く一覧.json')), false);
  assert.equal(fs.statSync(plan).mtimeMs, before);
});

test('既にある章は、後ろの章を残して置き換え、読んだ中身と同じなら「変更なし」', () => {
  const original = `# 計画\n\n## シナリオテストの表\n\n古い表\n\n\`\`\`\n## 中\n\`\`\`\n\n## 後ろ\n\n後ろの文\n`;
  const { d, plan } = setup(original);
  const r = run(d, '1 回の実行で終わるすべて');
  assert.equal(r.status, 0, r.stderr);
  const made = fs.readFileSync(content(d), 'utf8');
  assert.equal(made, `# 計画\n\n${TABLE('流す | なし')}\n\n## 後ろ\n\n後ろの文\n`);
  assert.equal(fs.readFileSync(plan, 'utf8'), original);
  fs.writeFileSync(path.join(d, '読んだテスト計画書.md'), made);
  fs.writeFileSync(plan, 'やり直しの前に書いた中身\n');
  const r2 = run(d, '1 回の実行で終わるすべて');
  assert.equal(r2.status, 0, r2.stderr);
  assert.equal(JSON.parse(r2.stdout)['書き換えの有無'], '変更なし');
  assert.equal(fs.readFileSync(content(d), 'utf8'), made);
  assert.equal(fs.readFileSync(plan, 'utf8'), 'やり直しの前に書いた中身\n');
});

test('テスト計画書のパスが相対パスのときも、書く先は絶対パス', () => {
  const { d } = setup('# 計画\n');
  const json = path.join(d, '読んだテスト計画書.json');
  fs.writeFileSync(json, JSON.stringify({ テスト計画書のパス: 'plan.md', 最初に流すケース: '3' }));
  const r = spawnSync(process.execPath, [path.join(here, '..', 'write-scenario-table.mjs'), d], { encoding: 'utf8', cwd: d });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(r.stdout)['書く一覧'][0]['書く先'], path.join(d, 'plan.md'));
});

test('実施するケースの番号の一覧のときは、その番号か最初に流すケースを含むシナリオを流す', () => {
  const { d } = setup('# 計画\n', ['5']);
  assert.equal(run(d, '正常系だけ').status, 0);
  assert.match(fs.readFileSync(content(d), 'utf8'), /\| S2 \| 2 \| 流す \| なし \|/);
});

test('今のテスト計画書を読めないときは中止し、範囲の誤りは 2', () => {
  const { d, plan } = setup('# 計画\n');
  fs.rmSync(plan);
  fs.mkdirSync(plan);
  const r = run(d);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^理由: .*plan\.md を読めない。\nユーザーが次にすること: ファイルの権限を確かめてから、もう一度実行する。/);
  assert.equal(run(d, '半分').status, 2);
});
