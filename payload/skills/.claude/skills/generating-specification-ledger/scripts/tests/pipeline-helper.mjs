#!/usr/bin/env node
// 目的: スキルのスクリプトのテストが使う部品。小さい見本(貸出業務)の文書、コード、テストを一時のフォルダに書き、スクリプトを子のプロセスで流して、作業中の spec.db を、解析、番号の振り、番号でつなぐのどこまで進めた状態にする
// 引数: なし(import して使う。直接実行すると何もせず終了コード 0 で終わる)
// 読むもの: ../ のスクリプト
// 書くもの: 呼び出し側が渡したフォルダの下の見本のファイルと作業中の spec.db
// 終了コード: 0 は正常
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isMain } from '../ledger-db.mjs';
import { writeLoanSample } from './ledger-fixture.mjs';

export const SCRIPTS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export const NOW = '2026-01-01T00:00:00.000Z';
// スクリプトを引数なしの環境で子のプロセスとして流す。日時と承認した人は決まった値にする
export function runScript(name, args = [], env = {}) {
  return spawnSync(process.execPath, [path.join(SCRIPTS, name), ...args], { encoding: 'utf8', env: { ...process.env, SPEC_LEDGER_NOW: NOW, SPEC_LEDGER_APPROVER: 'テストの承認者', ...env } });
}
export const inputArgs = (root) => ['--docs', path.join(root, 'docs'), '--code', path.join(root, 'src'), '--tests', path.join(root, 'tests')];
// 小さい見本を root に書き、作業フォルダ work を、stage(parse、assign、link)まで進める
export function prepare(root, work, stage = 'link') {
  writeLoanSample(root);
  const steps = [['parse-sources.mjs', [work, ...inputArgs(root)]], ['assign-spec-numbers.mjs', [work]], ['link-by-number.mjs', [work]]];
  const upto = { parse: 1, assign: 2, link: 3 }[stage];
  for (const [name, args] of steps.slice(0, upto)) {
    const r = runScript(name, args);
    if (r.status !== 0) throw new Error(`${name} が終了コード ${r.status}: ${r.stderr}`);
  }
}
if (isMain(import.meta.url)) process.exit(0);
