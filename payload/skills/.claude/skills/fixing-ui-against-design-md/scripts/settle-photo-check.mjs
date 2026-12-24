#!/usr/bin/env node
// 目的: 写真の確かめの結果を確定する。判定「崩れている」の指摘の番号を含むファイル(直したあとに画面を開けなかったときは、書いたすべてのファイル)を、書く前に取っておいた元のファイルに戻し、直した行.json から戻したファイルと、戻した番号の件(番号と指紋と規則の件と、番号だけの前の形の件)を除き、写真を結果のフォルダの 直しの写真/<日時>/ に写して、写真の一覧.json に戻した番号とファイルと写真の保存先を書く。写真の確かめをしていないときは、何もしない。戻すファイルが持つほかの番号も戻すので、その番号を持つほかのファイルも戻す。写しと記録をすべて読んで形を確かめてから戻し、戻した直後に読み直して、元の中身とバイト単位で同じかを確かめる(step 3-11)
// 引数: "<一時フォルダのパス>"
// 読むもの: <一時フォルダのパス>/写真の一覧.json、写真の判定.json、直しの案.json、元のファイルの一覧.json、元のファイル/、写真/、直しの案の folder の直した行.json と、その target の一覧(指紋と規則を持つ件があるときだけ)。つながりの確かめのための references/直した行.つながり.json。形の確かめのための references/ の 写真の一覧.schema.json、写真の判定.schema.json、直しの案.schema.json、元のファイルの一覧.schema.json、直した行.schema.json(check-shape.mjs が、.tools/node_modules の Ajv 一式と一緒に読む)。部品の check-photo-judgement.mjs(fixedNumbers)、checked-json.js、verify-data.js
// 書くもの: 戻したファイル(判定「崩れている」のファイルだけ)、直しの案の folder の 直した行.json(戻した分を除く)、その形を確かめるための <一時フォルダのパス>/直した行の候補.json、<直しの案の folder>/直しの写真/<日時>/、<一時フォルダのパス>/写真の一覧.json。標準出力に {"元に戻した番号", "元に戻したファイル"} の 1 行の JSON(戻す前から中身が元と同じで、書かなかったファイルがあるときは、欄「変更がないファイル」も持つ)。止まるときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は確定した(写真の確かめをしていないときと、戻すファイルが 0 件のときを含む)。2 は呼び出しの誤りか、読む JSON が形に合わないか、直した行.json の件が一覧の指摘とつながらないか、読めないか、戻せないか、想定していない誤り
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fixedNumbers } from './check-photo-judgement.mjs';
import V from './verify-data.js';
import { Trouble, failure, mustFit, onUnexpected, readChecked, stop, writeBytes, writeChecked } from './checked-json.js';

// 直した行の件が、target の一覧の同じ 1 件の指摘を、番号と指紋と規則で指すことを確かめる
function mustLink(rec, file) {
  const r = V.fixedLinks(rec);
  if (r.code !== 0) throw new Trouble(2, `${file} の直した指摘が、一覧 ${rec.target} の指摘とつながらない。`, `${rec.target} が直しのあとに変わっていないかを確かめ、${file} の外れの行の欄を直してから、もう一度実行する。`, r.lines);
}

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
  // 戻した番号を、直しの報告で読みやすいように小さい順に並べる
  const numbers = [...new Set(files.flatMap((f) => (f.fixes ?? []).map((x) => x.number)))].sort((a, b) => a - b);
  return { files, numbers };
}

export function settle(tmp, now = new Date()) {
  const listPath = path.join(tmp, '写真の一覧.json');
  const list = readChecked(listPath, '写真の一覧', { next: 'step 3-9 の写真の撮り直しから、もう一度実行する。' });
  const planPath = path.join(tmp, '直しの案.json');
  const plan = readChecked(planPath, '直しの案', { next: 'step 3-2 から、もう一度返事をする。' });
  if (!list.確かめる || fixedNumbers(plan).length === 0) return { 元に戻した番号: [], 元に戻したファイル: [] };
  let judgement = null;
  if (fs.existsSync(path.join(tmp, '写真の判定.json'))) judgement = readChecked(path.join(tmp, '写真の判定.json'), '写真の判定', { next: 'step 3-10 の写真の判定から、もう一度実行する。' });
  const { files, numbers } = decideRevert(list, judgement, plan);
  // 戻す前から中身が元と同じで、書かなかったファイル
  const unchanged = [];
  if (files.length > 0) {
    const backupList = path.join(tmp, '元のファイルの一覧.json');
    const backups = readChecked(backupList, '元のファイルの一覧', { next: `書いた画面のファイル(${files.map((f) => f.path).join('、')})を、手で元に戻す。` });
    const record = path.join(plan.folder, '直した行.json');
    // 途中のファイルで止まらないように、写しと記録をすべて読んでから戻す
    const rec = fs.existsSync(record) ? readChecked(record, '直した行', { next: `${record} の外れの行の欄を直してから、もう一度実行する。` }) : null;
    if (rec) mustLink(rec, record);
    const originals = files.map((f) => {
      const b = backups.find((x) => x.path === f.path);
      if (!b) throw new Trouble(2, `${backupList} に、${f.path} の元のファイルがない。`, `${f.path} を、手で元に戻してから、もう一度実行する。`);
      try { return [f.path, fs.readFileSync(b.backup)]; } catch (e) { throw new Trouble(2, `${f.path} の元のファイルの写し ${b.backup} を読めない(${e.code})。`, `写しの権限を確かめるか、${f.path} を手で元に戻してから、もう一度実行する。`); }
    });
    for (const [file, body] of originals) if (!writeBytes(file, body)) unchanged.push(file);
    if (rec) {
      rec.files = rec.files.filter((x) => !files.some((f) => f.path === x.path));
      rec.fixed_numbers = rec.fixed_numbers.filter((x) => !numbers.includes(typeof x === 'object' ? x.number : x));
      // 形に外れた記録で、前の記録を置き換えないために、一時フォルダの候補を形とつながりで確かめてから書く
      const candidate = path.join(tmp, '直した行の候補.json');
      const body = `${JSON.stringify(rec, null, 2)}\n`;
      writeBytes(candidate, body);
      mustFit(candidate, '直した行');
      mustLink(rec, candidate);
      if (!writeBytes(record, body)) unchanged.push(record);
    }
  }
  const saveDir = path.join(plan.folder, '直しの写真', stamp(now));
  fs.mkdirSync(saveDir, { recursive: true });
  for (const s of list.画面) for (const p of [s.前の写真, s.後の写真]) if (p && fs.existsSync(path.join(tmp, p))) fs.copyFileSync(path.join(tmp, p), path.join(saveDir, path.basename(p)));
  list.元に戻した番号 = numbers;
  list.元に戻したファイル = files.map((f) => f.path);
  list.写真の保存先 = saveDir.split(path.sep).join('/');
  writeChecked(listPath, list, '写真の一覧', { next: 'step 3-9 の写真の撮り直しから、もう一度実行する。' });
  return { 元に戻した番号: numbers, 元に戻したファイル: list.元に戻したファイル, ...(unchanged.length ? { 変更がないファイル: unchanged } : {}) };
}

function main(argv) {
  if (argv.length !== 1 || !argv[0]) stop(2, 'settle-photo-check.mjs の引数が 1 つでない。', 'node "<SKILL.md があるフォルダ>/scripts/settle-photo-check.mjs" "<一時フォルダのパス>" の形で、もう一度実行する。');
  try {
    process.stdout.write(`${JSON.stringify(settle(argv[0]))}\n`);
  } catch (e) {
    const t = failure(e, 'settle-photo-check.mjs');
    stop(t.code, `写真の確かめの結果を確定できない(${t.reason})。`, t.next, t.lines);
  }
}

if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  onUnexpected('settle-photo-check.mjs');
  main(process.argv.slice(2));
}
