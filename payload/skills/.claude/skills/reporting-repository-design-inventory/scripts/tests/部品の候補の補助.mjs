#!/usr/bin/env node
// 目的: 決まり/まとめ.sql/部品の候補の確かめ.sql、決まり/まとめ.sql/部品の候補.sql、決まり/まとめ.sql/調査結果の確かめ.sql のテストが使う部品として、候補の識別、決まりの実行、確かめの外れの全件、答えの文からの承認を作る
// 引数: なし(部品。実行しない)
// 読むもの: 1 つ上の 3 つの決まり、shared/書き出す.mjs、shared/確かめる.mjs
// 書くもの: 関数 approve に渡した結果のフォルダの 部品の候補の選択.json と、一覧と同じフォルダの 候補への答え-<組>.txt
// 終了コード: なし
// このスキルのテストで使うスクリプト
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { judgeSync } from '../../../共通/scripts/shared/確かめる.mjs';

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const sha = (x) => crypto.createHash('sha256').update(x).digest('hex');
export const candidateId = (c) => `c-${sha([c.ファイル, c.行, c.引用, c.名前].join('\n')).slice(0, 16)}`;
export const contentHash = (c) => sha([c.名前, c.ファイル, c.行, c.引用, c.部品と見た理由].join('\n'));
// コマンドの形で、決まりを 1 つ実行する
export const run = (sql, 動作, args, options = {}) => spawnSync(process.execPath, [path.join(DIR, '../../共通/scripts/shared', '書き出す.mjs'), sql, `動作:=${動作}`, ...args], { encoding: 'utf8', ...options });
export const choose = (動作, list, results, ...more) => run('決まり/まとめ.sql/部品の候補.sql', 動作, [`確かめた:=${list}`, `結果:=${results}`, ...more]);
// 決まりの問題と出す物を、コマンドを通さずに得る
export const judge = (sql, values) => judgeSync({ rules: path.join(DIR, sql), inputs: Object.fromEntries(Object.entries({ スキルのフォルダ: path.resolve(DIR, '..'), ...values }).map(([k, v]) => [k, { 値: v }])) });
// 調査結果の確かめの、外れの全件
export function checkAll(project, results) {
  const r = judge('決まり/まとめ.sql/調査結果の確かめ.sql', { 動作: '調査結果', プロジェクト: project, 結果: results });
  return { code: r.問題[0]?.終了 ?? 0, lines: r.出す物.外れ, ...(r.問題.length && { next: r.問題[0].直し方 }) };
}
// 組ごとの答えの文を書いて、承認を 1 つ追記する
export function approve(results, list, answers, day = '2026-01-15') {
  answers.forEach((t, i) => fs.writeFileSync(path.join(path.dirname(list), `候補への答え-${i + 1}.txt`), t));
  const r = choose('選択', list, results, `日:=${day}`);
  if (r.status !== 0) throw new Error(r.stderr);
}
