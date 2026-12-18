#!/usr/bin/env node
// 目的: スクリプトのテストが使う部品。見本の貸出業務の文書を一時フォルダに写し、このスキルのスクリプトを順に流して仕様のトレーサビリティを作る
// 引数: なし(import して使う)
// 読むもの: tests/loan-sample/、tests/make-sample-input/
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(呼んだテストが消す)
// 終了コード: 該当なし(import して使う部品)
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const HERE = path.dirname(fileURLToPath(import.meta.url));
export const SCRIPTS = path.join(HERE, '..');
export const INPUT = path.join(HERE, 'make-sample-input');
export const sh = (name, args = [], env = {}) => spawnSync(process.execPath, [path.join(SCRIPTS, name), ...args], { encoding: 'utf8', env: { ...process.env, LEDGER_NOW: '2026-12-18T10:00:00', ...env } });
export const must = (r, what = '') => { if (r.status !== 0) throw new Error(`${what} 終了コード ${r.status}: ${r.stderr}`); return r; };
export const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));

// 作業のフォルダ(root)の下に、文書(base)、一時フォルダ(tmp)、出力先(out)を作る
export function mkWork() {
  const root = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'ledger-test-'));
  const base = path.join(root, 'docs');
  fs.cpSync(path.join(HERE, 'loan-sample'), base, { recursive: true });
  const out = path.join(root, '仕様のトレーサビリティ');
  return { root, base, out, tmp: null, cleanup: () => fs.rmSync(root, { recursive: true, force: true }) };
}

export const docArgs = ['--要件', '要件', '--基本設計', '基本設計', '--詳細設計', '詳細設計'];

// 設定を写し、文書を読み、番号でつなぎ、対象を出す(step 3 から 5-1 まで)。前の回の設定を使えるときは使う
export function firstHalf(w, prevDir = 'なし') {
  w.tmp = fs.mkdtempSync(path.join(w.root, 't-'));
  const reuse = sh('reuse-config.mjs', [prevDir, w.base, w.tmp, ...docArgs]);
  if (reuse.status !== 0) fs.writeFileSync(path.join(w.tmp, '文書の読み方の設定.json'), fs.readFileSync(path.join(INPUT, '文書の読み方の設定.json'), 'utf8').replace('<基準のフォルダ>', w.base));
  must(sh('check-reading-config.mjs', [path.join(w.tmp, '文書の読み方の設定.json')]), 'check-reading-config');
  must(sh('build-entries.mjs', [w.tmp, prevDir]), 'build-entries');
  must(sh('link-by-number.mjs', [w.tmp]), 'link-by-number');
  return JSON.parse(must(sh('find-targets.mjs', [w.tmp, prevDir]), 'find-targets').stdout);
}

// 対象の案を、見本の案(1 組目)にする。見本の案がない対象は、すべて「人が決める」にする
export function plan(w, fixed = true) {
  for (const n of fs.readdirSync(w.tmp).map((f) => /^案の材料-(\d+)\.json$/.exec(f)).filter(Boolean).map((m) => Number(m[1]))) {
    if (fixed) fs.copyFileSync(path.join(INPUT, `案-${n}.json`), path.join(w.tmp, `案-${n}.json`));
    else fs.writeFileSync(path.join(w.tmp, `案-${n}.json`), JSON.stringify({ 版: '1', 組の番号: n, つながりの案: [], 下流に無い: [], 人が決める: readJson(path.join(w.tmp, `案の材料-${n}.json`)).対象.map((t) => ({ 上流のキー: t.キー })) }));
  }
}

// 候補を集め、答えの文を書き、結果を作り、仕様のトレーサビリティを書く(step 5-4 から 7-1 まで)。answer が null のときは、聞かない
export function secondHalf(w, prevDir, stamp, answer = 'すべて承認') {
  must(sh('collect-proposals.mjs', [w.tmp]), 'collect-proposals');
  const ask = sh('decide-ask-mode.mjs', [w.tmp]);
  if (ask.status === 0) {
    for (const g of readJson(path.join(w.tmp, '聞いた組の一覧.json')).聞いた組) fs.writeFileSync(path.join(w.tmp, `使う人の答えの文-${g.組の番号}.txt`), `決めた人: 鈴木\n${answer}\n`);
    must(sh('make-approvals.mjs', [w.tmp, '名乗りなし', '--日', '2026-12-18']), 'make-approvals');
  }
  const r = must(sh('write-ledger.mjs', [w.tmp, w.out, prevDir, '--日時', stamp]), 'write-ledger');
  return JSON.parse(r.stdout).仕様のトレーサビリティのフォルダ;
}

export function build(w, prevDir, stamp, answer, fixed = true) {
  firstHalf(w, prevDir);
  plan(w, fixed);
  return secondHalf(w, prevDir, stamp, answer);
}
