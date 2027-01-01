#!/usr/bin/env node
// 目的: 決定の選択の承認の記録(結果のフォルダの 承認の記録.json)を、追記だけで残す部品と、一覧の版が今の決定の候補と合う最後の承認を取り出す部品。find-choices.mjs が承認を追記し、write-decisions.mjs が承認を読む
// 引数: なし(部品。実行しない)
// 読むもの: 承認の記録.json(あるときだけ)、references/承認の記録.schema.json(決まり/まとめ.sql/形の行.sql 経由)
// 書くもの: appendApproval が、承認の記録.json に、承認を 1 件追記する(前の承認は書き換えない)
// 終了コード: なし(形が違うときは例外を投げる)
import スキル from '../../共通/scripts/スキル.js';
import fs from 'node:fs';
import path from 'node:path';
import { makeId } from '../../共通/scripts/record-ids.mjs';
import { judgeSync } from '../../共通/scripts/shared/確かめる.mjs';

export const APPROVAL_NAME = '承認の記録.json';
export const LIST_NAME = '決定の候補.json';
const pad2 = (n) => String(n).padStart(2, '0');
export const todayText = (d = new Date()) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;

// 承認の記録が形のファイルに合わないときは、例外を投げる。合否と文は、決まり 決まり/まとめ.sql/形の行.sql が決める
function checkShape(name, file) {
  const { 問題, 出す物 } = judgeSync({ rules: path.join(import.meta.dirname, '決まり/まとめ.sql/形の行.sql'), inputs: { 形: { 値: path.join(import.meta.dirname, '../references/承認の記録.schema.json') }, 道: { 値: file }, 道の字: { 値: JSON.stringify(file) }, 呼び名: { 値: name } } });
  if (問題.length) throw new Error(出す物.文);
}

// 承認の記録の承認の配列。ファイルがないときは、空の配列。形のファイルに合わないときは、外れの行を持つ例外を投げる。
export function readApprovals(result) {
  const file = path.join(result, APPROVAL_NAME);
  if (!fs.existsSync(file)) return [];
  checkShape('承認の記録', file);
  return JSON.parse(fs.readFileSync(file, 'utf8'))['承認'];
}

// 一覧の版が今の決定の候補と合う承認のうち、最後の 1 件。ないときは undefined。
export const latestApproval = (approvals, version) => [...approvals].reverse().find((a) => a['一覧'] === LIST_NAME && a['一覧の版'] === version);

// 承認を 1 件追記する。前の承認は消さず、最後の承認と同じ版と確認用のコードの承認は、重ねて追記しない。追記したかを返す。
export function appendApproval(result, version, mark, date = todayText()) {
  const approvals = readApprovals(result);
  const last = approvals[approvals.length - 1];
  if (last && last['一覧の版'] === version && last['選択の確かめの印'] === mark) return false;
  const next = [...approvals, { 識別: makeId('a-', [version, mark, date]), 番号: `A${String(approvals.length + 1).padStart(3, '0')}`, 一覧: LIST_NAME, 一覧の版: version, 承認した日: date, 選択の確かめの印: mark }];
  const file = path.join(result, APPROVAL_NAME);
  fs.writeFileSync(file, `${JSON.stringify({ 承認: next }, null, 2)}\n`);
  checkShape('書いた承認の記録', file);
  return true;
}
