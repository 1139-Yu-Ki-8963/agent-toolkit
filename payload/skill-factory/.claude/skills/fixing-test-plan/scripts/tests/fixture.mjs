#!/usr/bin/env node
// 目的: このスキルのテストが共通に使う部品として、見本(scripts/tests/見本/)を写した作業フォルダと一時フォルダを作り、スクリプトを作業フォルダで実行する
// 引数: なし(テストが import して使う)
// 読むもの: scripts/tests/見本/ の下のファイル
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(テストの終わりに cleanup で消す)
// 終了コード: なし(import して使う部品で、単独では実行しない)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const scripts = path.join(here, '..');
export const sample = path.join(here, '見本');
// 一時フォルダは、最初の setup の呼び出しで作る(テストのファイルとして単独で実行されたときに、消さないフォルダを残さないため)
let root = null;
export const cleanup = () => { if (root) fs.rmSync(root, { recursive: true, force: true }); };
export const RECORD = 'skills/summarizing-logs/tests/2026-12-09-1030/判定の記録.md';
export const PLAN = 'skills/summarizing-logs/tests/テスト計画書.md';

let n = 0;
// 作業フォルダ(skills/summarizing-logs/ に SKILL.md、references/、tests/テスト計画書.md、tests/2026-12-09-1030/ に判定の記録と実行の記録)と、一時フォルダを作る
export function setup() {
  root ??= fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'fixing-test-plan-test-')));
  const base = path.join(root, `case-${++n}`);
  const work = path.join(base, 'work');
  const tmp = path.join(base, 'tmp');
  const skill = path.join(work, 'skills', 'summarizing-logs');
  const runDir = path.join(skill, 'tests', '2026-12-09-1030');
  fs.mkdirSync(runDir, { recursive: true });
  fs.mkdirSync(path.join(skill, 'references'), { recursive: true });
  fs.mkdirSync(tmp);
  fs.copyFileSync(path.join(sample, 'summarizing-logs', 'SKILL.md'), path.join(skill, 'SKILL.md'));
  fs.copyFileSync(path.join(sample, 'summarizing-logs', 'references', '全スキル共通の決まり.md'), path.join(skill, 'references', '全スキル共通の決まり.md'));
  fs.copyFileSync(path.join(sample, 'テスト計画書.md'), path.join(skill, 'tests', 'テスト計画書.md'));
  for (const f of ['判定の記録.md', 'S1-1-実行の記録.md', 'S3-1-実行の記録.md']) fs.copyFileSync(path.join(sample, f), path.join(runDir, f));
  return { base, work, tmp, skill, runDir };
}

export const run = (c, name, ...args) => spawnSync(process.execPath, [path.join(scripts, name), ...args], { encoding: 'utf8', cwd: c.work, env: { ...process.env, ...(c.env ?? {}) } });
export const readTmp = (c, name) => JSON.parse(fs.readFileSync(path.join(c.tmp, name), 'utf8'));
export const writeTmp = (c, name, v) => fs.writeFileSync(path.join(c.tmp, name), typeof v === 'string' ? v : JSON.stringify(v, null, 2));
// 期待の根拠のファイルは絶対パスで持つ決まりなので、見本の山かっこを、作業フォルダの見本のスキルのパスに替える
export const copySample = (c, name) => fs.writeFileSync(path.join(c.tmp, name), fs.readFileSync(path.join(sample, name), 'utf8').replaceAll('<テスト対象のスキルのフォルダの絶対パス>', c.skill));

// step 2-4 から 2-6 を流し、step 2-8 と 3-1 の結果の見本を一時フォルダに置く
export function prepared(numbers = '1、3、5') {
  const c = setup();
  for (const [name, args] of [['read-judgment-record.mjs', [RECORD, numbers, 'ユーザーのチャット入力にない']], ['read-test-plan.mjs', []], ['read-run-records.mjs', []]]) {
    const r = run(c, name, c.tmp, ...args);
    if (r.status !== 0) throw new Error(`${name}: ${r.stderr}`);
  }
  copySample(c, '種別の表.json');
  copySample(c, '直しの案.json');
  return c;
}
