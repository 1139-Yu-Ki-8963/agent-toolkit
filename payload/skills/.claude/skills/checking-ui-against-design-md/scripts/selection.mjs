#!/usr/bin/env node
// 目的: 直す指摘の選択.json(承認の記録。追記だけで残す)を読み書きする部品。形は共通の確かめ(check-shape.mjs)で確かめ、承認 1 件の fix と skip の番号が一覧の番号にあることは、つながりの一覧(references/直す指摘の選択.つながり.json)で check-links.mjs に確かめさせる。一覧の版(一覧のバイトの sha256 の 16 進 64 桁)が今の一覧と合う承認のうち、最後の 1 件だけを使う。HTML は、記録 直す指摘の選択.json に、保存したときに、記録にあった承認の後ろへ新しい承認を足した全体を書くので、このスクリプトは、保存したファイルをそのまま読む。make-fix-request.mjs が読み込んで使う
// 引数: なし(部品。実行しない)
// 読むもの: 直す指摘の選択.json、references/直す指摘の選択.schema.json、references/直す指摘の選択.つながり.json
// 書くもの: appendApprovals が書く直す指摘の選択.json、checkApproval の一時フォルダ(終わる前に消す)
// 終了コード: なし(読めないときは Error を投げる)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { run as checkShape } from './check-shape.mjs';
import { run as checkLinks } from './check-links.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const SELECTION = '直す指摘の選択.json';
export const SHAPE_FILE = path.join(HERE, '..', 'references', '直す指摘の選択.schema.json');
export const LINKS_FILE = path.join(HERE, '..', 'references', '直す指摘の選択.つながり.json');

// 形に合うファイルを読む。外れたときは、外れの行を持つ Error を投げる
function readChecked(file) {
  const r = checkShape(SHAPE_FILE, file);
  if (r.code !== 0) {
    const e = new Error(`${file} が直す指摘の選択の形に合わない(${r.lines.join(' / ')})`);
    e.lines = r.lines;
    throw e;
  }
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

// 記録を読む。ファイルがないときは、承認 0 件とする
export function readSelection(file) {
  return fs.existsSync(file) ? readChecked(file) : { 承認: [] };
}

// 一覧の版と一覧の名前が今の一覧と合う承認のうち、最後の 1 件を返す。ないときは null
export function pickApproval(sel, version, name) {
  const ok = sel.承認.filter((a) => a.一覧の版 === version && a.一覧 === name);
  return ok.length > 0 ? ok[ok.length - 1] : null;
}

// 承認を記録の末尾に追記する。同じ中身の承認が既にあるときは追記しない。追記した件数を返す
export function appendApprovals(file, approvals) {
  const sel = readSelection(file);
  let added = 0;
  for (const a of approvals) {
    if (sel.承認.some((x) => JSON.stringify(x) === JSON.stringify(a))) continue;
    sel.承認.push(a);
    added++;
  }
  if (added === 0) return 0;
  fs.writeFileSync(file, `${JSON.stringify(sel, null, 2)}\n`);
  readChecked(file);
  return added;
}

// 承認 1 件を、つながりの一覧で確かめる。承認の fix と skip の番号が、一覧(listFile)の番号にある。案の番号が案の数の中にある
export function checkApproval(approval, listFile) {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-approval-'));
  try {
    fs.copyFileSync(listFile, path.join(tmp, '指摘の一覧.json'));
    const bare = path.join(tmp, '承認.json');
    fs.writeFileSync(bare, JSON.stringify(approval));
    const r = checkLinks(LINKS_FILE, bare, tmp);
    const lines = [...r.lines];
    if (r.code === 2) return r;
    const results = JSON.parse(fs.readFileSync(listFile, 'utf8')).runs[0].results;
    const byNumber = new Map(results.map((x) => [x.properties.number, x]));
    approval.fix.forEach((f, i) => {
      const res = byNumber.get(f.number);
      if (!res || f.plan === undefined) return;
      const options = Array.isArray(res.properties.fix_after) ? res.properties.fix_after.length : 0;
      if (f.plan > options) lines.push(`/fix/${i}/plan: 案の番号 ${f.plan} が、指摘 ${f.number} の案の数 ${options} を超える。直し方: 案の番号を直す`);
    });
    return { code: lines.length ? 1 : 0, lines };
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

// 一覧の Markdown の章「決めてもらうこと」から、勧める案の番号を読む(番号 → 案の番号)。後ろのファイルが、同じ番号の案を上書きする
export function recommendedFromMd(files) {
  const rec = new Map();
  for (const p of files) {
    if (!fs.existsSync(p)) continue;
    let inSection = false;
    let cur = null;
    for (const line of fs.readFileSync(p, 'utf8').split(/\r?\n/)) {
      if (/^## /.test(line)) { inSection = /^## 決めてもらうこと/.test(line); continue; }
      const h = line.match(/^\*\*(\d+)\. /);
      if (inSection && h) { cur = Number(h[1]); continue; }
      const r = line.match(/^- 勧める案と理由: 案 (\d+)。/);
      if (inSection && cur !== null && r) rec.set(cur, Number(r[1]));
    }
  }
  return rec;
}
