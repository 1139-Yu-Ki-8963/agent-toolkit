#!/usr/bin/env node
// 目的: ユーザーが承認した直しを、承認した中身のハッシュと一緒に、直しの承認の記録に 1 件追記する部品と、記録のパスを決める部品
// 引数: なし(import して approvalFile(プロジェクトのフォルダ)、appendApproval(一時フォルダ, 直しの案, 承認した直しの配列)、readRecord(ファイル) を使う)
// 読むもの: <一時フォルダのパス>/選んだ指摘.json、<プロジェクトのフォルダ>/ui-check-results/整列の直しの承認の記録.json(あるとき)
// 書くもの: <プロジェクトのフォルダ>/ui-check-results/整列の直しの承認の記録.json
// 終了コード: 0(直接実行したときは、何もせずに終わる)。読めないか書けないときは、呼び出し元に誤りを投げる
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { readChecked, writeChecked } from './checked-json.js';
import sarif from './sarif-findings.js';

const NAME = '整列の直しの承認の記録';
export const approvalFile = (project) => path.join(project, 'ui-check-results', `${NAME}.json`);
export const readRecord = (file) => readChecked(file, NAME, { next: `${file} の外れの行の欄を直してから、もう一度依頼する。` });

export function appendApproval(tmp, draft, approved) {
  const chosen = readChecked(path.join(tmp, '選んだ指摘.json'), '選んだ指摘');
  const file = approvalFile(chosen.project);
  const rows = fs.existsSync(file) ? readRecord(file).記録 : [];
  const body = {
    画面のパス: chosen.screen,
    直す番号: [...new Set(draft.files.filter((f) => f.status === '書く').flatMap((f) => f.fixes.map((x) => x.number)))].sort((a, b) => a - b),
    直さない番号: chosen.skip.map((x) => x.number),
    ファイル: approved.map((a) => ({ ファイル: path.relative(chosen.project, a.path).split(path.sep).join('/'), 直す前のハッシュ: a.before, 直しの組のハッシュ: a.edits })),
  };
  // 前の件は書き換えず、番号は最後の件の次にする。識別は、同じ承認なら同じ値になるように、承認した中身だけから作る
  const row = { 番号: `B${String(rows.length + 1).padStart(3, '0')}`, 識別: crypto.createHash('sha256').update(JSON.stringify(body)).digest('hex'), 承認した日: sarif.today(), ...body };
  fs.mkdirSync(path.dirname(file), { recursive: true });
  writeChecked(file, { 記録: [...rows, row] }, NAME);
  return file;
}
