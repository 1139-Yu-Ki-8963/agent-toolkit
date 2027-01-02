#!/usr/bin/env node
// 目的: check-state-values.mjs が、2 つの対応表に合う値と画面ごとのキーの値の組に合う値で終了コード 0、キーがないか型が違う値と、組が表に合わない値で終了コード 1 と中止の 2 行、読めない JSON で 1、引数の誤りで 2 になることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の check-state-values.mjs と lib-state.mjs、../assets/state.json の雛形.json
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { TEMPLATE_PATH, templateLayout } from '../lib-state.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'check-state-values.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-state-values-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const file = path.join(tmp, 'state.json のキーの値.json');
const run = (values) => {
  fs.writeFileSync(file, typeof values === 'string' ? values : JSON.stringify(values));
  return spawnSync(process.execPath, [script, file], { encoding: 'utf8' });
};

const stages = ['要件定義書', '分割設計書', '構成の案', 'SKILL.md', '突き合わせの指摘の一覧', 'テスト計画書', 'シナリオテストの表', '判定の記録'];
// 段階 1 の承認待ちの値。雛形のキーをすべて持ち、使わないキーは null
const base = () => ({
  ...Object.fromEntries(templateLayout(fs.readFileSync(TEMPLATE_PATH, 'utf8')).keys.map((k) => [k, null])),
  workName: 'ログの要約',
  stage: 1,
  artifacts: stages.map((name, i) => ({ stage: i + 1, name, status: i === 0 ? '承認待ち' : '未着手' })),
  figures: [],
  documentPath: '要件定義書.md',
  decision: { question: '要件定義書の下書きを承認しますか。', choices: ['承認する(推奨)', 'やめる'], replies: [] },
  downloads: [],
});

test('2 つの対応表と、画面ごとのキーの値の組に合う値は 0', () => {
  assert.equal(run(base()).status, 0);
  // 段階 5 の指摘の一覧は、必須のキー findings と checkRound を持つ
  const s = { ...base(), stage: 5, screen: '指摘の一覧', decision: null, findings: { total: 0, byKind: [], items: [], ending: '段階 6 へ進む' }, checkRound: { round: 1, limit: 3 } };
  const r = run(s);
  assert.equal(r.status, 0, r.stderr);
});

test('キーがないか、型が違う値は 1 で、合わなかったキーを理由に持つ', () => {
  const s = base();
  delete s.install;
  s.stage = 9;
  const r = run(s);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^理由: 画面の状態の値が、キーの名前と型の対応表に合わない\(合わなかったキー: install、stage。/);
  assert.match(r.stderr, /\nユーザーが次にすること: 合わなかった値を対応表の型に直してから、もう一度実行する。\n$/);
  assert.equal(run({ ...base(), extraKey: 1 }).status, 1);
  assert.equal(run({ ...base(), approvalSheet: {} }).status, 1);
  assert.equal(run({ ...base(), decision: { question: 'q', choices: ['a'], replies: ['b'] } }).status, 1);
});

test('画面ごとのキーの値の組に合わない値は 1 で、組の表を理由に持つ', () => {
  // 画面 4 は、questions が必須(items は 1 件以上)
  const r = run({ ...base(), screen: '画面 4', decision: null });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^理由: 画面の状態の値の組が、画面ごとのキーの値の組の表に合わない\(screen「画面 4」: questions が「必須\(`items` は 1 件以上\)」に合わない/);
  // 段階 5 の指摘の一覧で、必須のキー checkRound が null
  const r2 = run({ ...base(), stage: 5, screen: '指摘の一覧', decision: null, findings: { total: 0, byKind: [], items: [], ending: null } });
  assert.equal(r2.status, 1);
  assert.match(r2.stderr, /必須のキー checkRound が null/);
  // 段階 2 の成果物の承認は、stage が 2 のときだけ skills を必須のキーに持つ
  const r3 = run({ ...base(), stage: 2, screen: '成果物の承認', summaryCard: [{ name: '切り方', value: '1 本' }] });
  assert.equal(r3.status, 1);
  assert.match(r3.stderr, /必須のキー skills が null/);
});

test('読めない JSON は 1、引数がないときと 2 つあるときは 2', () => {
  assert.equal(run('{').status, 1);
  assert.equal(spawnSync(process.execPath, [script]).status, 2);
  assert.equal(spawnSync(process.execPath, [script, file, file]).status, 2);
});
