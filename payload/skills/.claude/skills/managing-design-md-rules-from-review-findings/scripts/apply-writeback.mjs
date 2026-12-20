#!/usr/bin/env node
// 目的: 承認が今の案の内容のハッシュと合う案だけを、決定の記録.json と書き戻しの記録.json に書き、結果の表示の文を標準出力に出す。承認が古い案、未回答の案、却下の案は書かない
// 引数: "<プロジェクトのフォルダ>" "<記録の置き場>" "<書き戻しの案.json>" [--決めた日 <YYYY-MM-DD。既定は今日>]
// 読むもの: 書き戻しの案.json、<記録の置き場>/承認の記録.json、指摘の回の記録.json、書き戻しの記録.json(あるときだけ)、<プロジェクトのフォルダ>/DESIGN.mdの決定の記録.json と design-inventory-results/ の最も新しいフォルダの画面の見た目の現状調査結果.json
// 書くもの: <プロジェクトのフォルダ>/DESIGN.mdの決定の記録.json(書く案があるときだけ)、<記録の置き場>/書き戻しの記録.json(追記だけ)。書く前に、形とつながりを一時ファイルで確かめる。一時ファイルは終わる前に消す
// 終了コード: 0 は書いたか、書く案がなかった。1 は形かつながりの外れ(何も書かない)。2 は引数の誤りか、読めないファイル、画面の見た目の現状調査結果がない
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { StopError, guardLinks, guardShape, main, parseArgs, readShaped, sha256, writeJson } from './common.mjs';

const KIND_TO_LOG = { 規則の追加: '書き戻した', 規則の強化: '書き戻した', 機械へ移す: '移した', 剪定: '剪定した' };

// 決定の記録の写しに、承認した案を反映した新しい記録を返す。元の記録は変えない
export function applyPlansToRecord(record, plans) {
  const next = structuredClone(record);
  for (const p of plans) {
    if (p.種類 === '剪定') {
      next.規則 = next.規則.filter((r) => r.見出し !== p.消す規則);
      if (!next.消す規則.includes(p.消す規則)) next.消す規則.push(p.消す規則);
      continue;
    }
    const rule = structuredClone(p.決定の記録に書く規則);
    const at = next.規則.findIndex((r) => r.見出し === rule.見出し);
    if (at >= 0) next.規則[at] = rule; else next.規則.push(rule);
    next.規則の番号の最大[rule.頭の語] = Math.max(next.規則の番号の最大[rule.頭の語] ?? 0, rule.番号);
  }
  return next;
}

// 最も新しい画面の見た目の現状調査結果のフォルダ(つながりの確かめの基準)を決める
export function inventoryDir(projectDir) {
  const root = path.join(projectDir, 'design-inventory-results');
  const names = fs.existsSync(root) ? fs.readdirSync(root).filter((n) => fs.existsSync(path.join(root, n, '画面の見た目の現状調査結果.json'))).sort() : [];
  if (!names.length) throw new StopError(2, `${root} の下に画面の見た目の現状調査結果.json がない`, 'スキル reporting-repository-design-inventory を流してから、もう一度実行する');
  return path.join(root, names.at(-1));
}

export function apply(projectDir, recordDir, planPath, day) {
  const plan = readShaped('書き戻しの案', planPath, '書き戻しの案');
  const approvalPath = path.join(recordDir, '承認の記録.json');
  const approvals = fs.existsSync(approvalPath) ? readShaped('承認の記録', approvalPath, '承認の記録').承認 : [];
  const status = { 書く: [], 聞き直す: [], 未回答: [], 却下: [] };
  for (const p of plan.案) {
    const mine = approvals.filter((a) => a.案の識別 === p.識別);
    const current = mine.filter((a) => a.内容のハッシュ === p.内容のハッシュ).at(-1);
    if (current) { (current.答え === '承認' ? status.書く : status.却下).push(p); } else if (mine.length) status.聞き直す.push(p); else status.未回答.push(p);
  }
  const lines = ['**書き戻しの結果**'];
  const show = (label, list) => lines.push(`- ${label}: ${list.length === 0 ? 'なし' : list.map((p) => `${p.番号} ${p.種類} ${p.規則の番号}(単位 ${p.単位})`).join('、')}`);
  show('書いた案', status.書く);
  show('承認が古いので聞き直す案', status.聞き直す);
  show('未回答の案', status.未回答);
  show('却下の案', status.却下);
  if (status.書く.length) {
    const recordPath = path.join(projectDir, 'DESIGN.mdの決定の記録.json');
    const next = applyPlansToRecord(readShaped('DESIGN.mdの決定の記録', recordPath, '決定の記録'), status.書く);
    const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'writeback-'));
    try {
      const tmpFile = path.join(tmp, 'DESIGN.mdの決定の記録.json');
      writeJson(tmpFile, next);
      guardShape('DESIGN.mdの決定の記録', tmpFile);
      guardLinks('DESIGN.mdの決定の記録', tmpFile, inventoryDir(projectDir));
    } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
    const wrote = writeJson(recordPath, next);
    lines.push(`- 決定の記録: ${path.relative(projectDir, recordPath)}(${wrote ? '書き換えた' : '変更なし'})`);
    const runsPath = path.join(recordDir, '指摘の回の記録.json');
    const runs = readShaped('指摘の回の記録', runsPath, '指摘の回の記録').回;
    const latest = runs.at(-1);
    const logPath = path.join(recordDir, '書き戻しの記録.json');
    const log = fs.existsSync(logPath) ? readShaped('書き戻しの記録', logPath, '書き戻しの記録') : { 記録: [] };
    for (const p of status.書く) {
      const id = `rec-${sha256(`${p.単位}|${p.種類}|${latest.回の識別}`).slice(0, 16)}`;
      // 同じ状態で 2 回流しても、同じ記録を 2 件にしない
      if (log.記録.some((r) => r.識別 === id)) continue;
      log.記録.push({
        識別: id, 番号: `W${String(log.記録.length + 1).padStart(3, '0')}`, 単位: p.単位,
        種類: KIND_TO_LOG[p.種類], 回の識別: latest.回の識別, 回の日時: latest.日時, 規則の番号: p.規則の番号, 写し先: p.写し先, 移した先: p.移す先, 決めた日: day,
      });
    }
    writeJson(logPath, log);
    guardShape('書き戻しの記録', logPath);
    const next2 = ['generating-design-md-and-system-html'];
    if (status.書く.some((p) => p.種類 === '機械へ移す' || p.種類 === '剪定')) next2.push('setting-up-design-md-lint-hook');
    lines.push(`- 次に流すスキル: ${next2.join("、")}${next2.length > 1 ? "(この順)" : ""}`);
  }
  return lines.join('\n');
}

const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main(() => {
    const { positional, named } = parseArgs(process.argv.slice(2));
    if (positional.length !== 3) throw new StopError(2, '引数が足りない', 'node apply-writeback.mjs "<プロジェクトのフォルダ>" "<記録の置き場>" "<書き戻しの案.json>" の形で実行する');
    const day = named['決めた日']?.[0] ?? today();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new StopError(2, `--決めた日 の値 ${day} が YYYY-MM-DD の形でない`, '日付を YYYY-MM-DD の形で渡す');
    const [projectDir, recordDir, planPath] = positional.map((p) => path.resolve(p));
    console.log(apply(projectDir, recordDir, planPath, day));
  });
}
