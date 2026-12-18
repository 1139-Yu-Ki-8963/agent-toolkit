#!/usr/bin/env node
// 目的: 写真の確かめの結果を確定する。判定「崩れている」の指摘の番号を含むファイル(直したあとに画面を開けなかったときは、書いたすべてのファイル)を、書く前に取っておいた元のファイルに戻し、直した行.json から戻したファイルと番号を除き、写真を結果のフォルダの 直しの写真/<日時>/ に写して、写真の一覧.json に戻した番号とファイルと写真の保存先を書く。写真の確かめをしていないときは、何もしない
// 引数: "<一時フォルダのパス>"
// 読むもの: <一時フォルダのパス>/写真の一覧.json、写真の判定.json、直しの案.json、元のファイルの一覧.json、元のファイル/、写真/、直しの案の folder の直した行.json
// 書くもの: 戻したファイル(判定「崩れている」のファイルだけ)、直しの案の folder の 直した行.json(戻した分を除く)、<直しの案の folder>/直しの写真/<日時>/、<一時フォルダのパス>/写真の一覧.json。標準出力に 1 行の JSON。止まるときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は確定した(写真の確かめをしていないときと、戻すファイルが 0 件のときを含む)。2 は呼び出しの誤りか、読めない、戻せない
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { run as checkShape } from './check-shape.mjs';
import { fixedNumbers } from './check-photo-judgement.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const stamp = (d = new Date()) => {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
};

// 元に戻す番号と、戻すファイルを決める。直したあとに開けなかった画面があるときは、直したすべての番号を戻す
export function decideRevert(list, judgement, plan) {
  const fixed = fixedNumbers(plan);
  const brokenAfter = list.画面.some((s) => !s.後の写真);
  const bad = new Set(brokenAfter ? fixed : (judgement?.判定 ?? []).filter((j) => j.判定 === '崩れている').flatMap((j) => j.指摘の番号));
  // 戻すファイルが持つほかの番号も戻すので、その番号を持つほかのファイルも戻すために、増えなくなるまで繰り返す
  let files = [];
  for (let n = -1; n !== files.length;) {
    n = files.length;
    files = (plan.files ?? []).filter((f) => f.status === '書く' && (f.fixes ?? []).some((x) => bad.has(x.number)));
    files.forEach((f) => (f.fixes ?? []).forEach((x) => bad.add(x.number)));
  }
  const numbers = [...new Set(files.flatMap((f) => (f.fixes ?? []).map((x) => x.number)))].sort((a, b) => a - b);
  return { files, numbers };
}

export function settle(tmp, now = new Date()) {
  const listPath = path.join(tmp, '写真の一覧.json');
  const list = JSON.parse(fs.readFileSync(listPath, 'utf8'));
  const planPath = path.join(tmp, '直しの案.json');
  const plan = JSON.parse(fs.readFileSync(planPath, 'utf8'));
  if (!list.確かめる || fixedNumbers(plan).length === 0) return { 元に戻した番号: [], 元に戻したファイル: [] };
  let judgement = null;
  if (fs.existsSync(path.join(tmp, '写真の判定.json'))) judgement = JSON.parse(fs.readFileSync(path.join(tmp, '写真の判定.json'), 'utf8'));
  const { files, numbers } = decideRevert(list, judgement, plan);
  if (files.length > 0) {
    const backups = JSON.parse(fs.readFileSync(path.join(tmp, '元のファイルの一覧.json'), 'utf8'));
    for (const f of files) {
      const b = backups.find((x) => x.path === f.path);
      if (!b) throw new Error(`${f.path} の元のファイルがない`);
      fs.copyFileSync(b.backup, f.path);
    }
    const record = path.join(plan.folder, '直した行.json');
    if (fs.existsSync(record)) {
      const rec = JSON.parse(fs.readFileSync(record, 'utf8'));
      rec.files = rec.files.filter((x) => !files.some((f) => f.path === x.path));
      rec.fixed_numbers = rec.fixed_numbers.filter((n) => !numbers.includes(n));
      const candidate = path.join(tmp, '直した行の候補.json');
      fs.writeFileSync(candidate, `${JSON.stringify(rec, null, 2)}\n`);
      const shape = checkShape(path.join(HERE, '..', 'references', '直した行.schema.json'), candidate);
      if (shape.code !== 0) throw new Error(`直した行.json の中身が形に合わない(${shape.lines.slice(0, 2).join('、')})`);
      fs.writeFileSync(record, `${JSON.stringify(rec, null, 2)}\n`);
    }
  }
  const saveDir = path.join(plan.folder, '直しの写真', stamp(now));
  fs.mkdirSync(saveDir, { recursive: true });
  for (const s of list.画面) for (const p of [s.前の写真, s.後の写真]) if (p && fs.existsSync(path.join(tmp, p))) fs.copyFileSync(path.join(tmp, p), path.join(saveDir, path.basename(p)));
  list.元に戻した番号 = numbers;
  list.元に戻したファイル = files.map((f) => f.path);
  list.写真の保存先 = saveDir.split(path.sep).join('/');
  fs.writeFileSync(listPath, `${JSON.stringify(list, null, 2)}\n`);
  const shape = checkShape(path.join(HERE, '..', 'references', '写真の一覧.schema.json'), listPath);
  if (shape.code !== 0) throw new Error(`写真の一覧.json が形に合わない(${shape.lines.slice(0, 2).join('、')})`);
  return { 元に戻した番号: numbers, 元に戻したファイル: list.元に戻したファイル };
}

function main(argv) {
  const stop = (code, reason, next) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`); return code; };
  if (argv.length !== 1) return stop(2, 'settle-photo-check.mjs の引数が 1 つでない。', 'node "<SKILL.md があるフォルダ>/scripts/settle-photo-check.mjs" "<一時フォルダのパス>" の形で、もう一度実行する。');
  try {
    process.stdout.write(`${JSON.stringify(settle(argv[0]))}\n`);
    return 0;
  } catch (e) {
    return stop(2, `写真の確かめの結果を確定できない(${String(e?.message ?? e).split('\n')[0]})`, '一時フォルダの 写真の一覧.json、写真の判定.json、元のファイルの一覧.json と、直したファイルの権限を確かめてから、もう一度実行する。');
  }
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) process.exitCode = main(process.argv.slice(2));
