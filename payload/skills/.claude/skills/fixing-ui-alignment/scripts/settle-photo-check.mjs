#!/usr/bin/env node
// 目的: 写真の確かめの結果を確定する。判定「崩れている」の指摘の番号を含むファイル(直す前に開けた画面を、直したあとに開けなかったときは、書いたすべてのファイル)を、書く前に取っておいた元のファイルに戻し、直した行.json から戻したファイルと、戻した番号の件(番号と指紋と規則の件と、番号だけの前の形の件)を除き、写真の一覧.json に戻した番号とファイルを書く。写真の確かめをしていないときは、何もしない。戻すファイルが持つほかの番号も戻すので、その番号を持つほかのファイルも戻す。写しと記録をすべて読んで形を確かめ、直しを書いたあとに中身が変わったファイルがないときだけ戻し、戻した直後に読み直して、元の中身とバイト単位で同じかを確かめる
// 引数: "<一時フォルダのパス>"
// 読むもの: <一時フォルダのパス>/写真の一覧.json、写真の判定.json、直しの案.json、元のファイルの一覧.json、元のファイル/、直しの案の folder の直した行.json と、その target の一覧(指紋と規則を持つ件があるときだけ)。つながりの確かめのための references/直した行.つながり.json。形の確かめのための references/ の 写真の一覧.schema.json、写真の判定.schema.json、直しの案.schema.json、元のファイルの一覧.schema.json、直した行.schema.json(check-shape.mjs が、.tools/node_modules の Ajv 一式と一緒に読む)。部品の check-photo-judgement.mjs(fixedNumbers)、checked-json.js、verify-data.js
// 書くもの: 戻したファイル(判定「崩れている」のファイルだけ)、直しの案の folder の 直した行.json(戻した分を除く)、その形を確かめるための <一時フォルダのパス>/直した行の候補.json、<一時フォルダのパス>/写真の一覧.json。標準出力に {"元に戻した番号", "元に戻したファイル"} の 1 行の JSON(戻す前から中身が元と同じで、書かなかったファイルがあるときは、欄「変更がないファイル」も持つ)。止まるときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は確定し、戻したファイルがない(写真の確かめをしていないときを含む)。5 は確定し、1 つ以上のファイルを元に戻した(画面に反映し直す)。2 は呼び出しの誤りか、読む JSON が形に合わないか、直した行.json の件が一覧の指摘とつながらないか、読めないか、戻せないか、想定していない誤り
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { fixedNumbers } from './check-photo-judgement.mjs';
import V from './verify-data.js';
import { Trouble, failure, mustFit, onUnexpected, readChecked, stop, writeBytes, writeChecked } from './checked-json.js';

// 直した行の件が、target の一覧の同じ 1 件の指摘を、番号と指紋と規則で指すことを確かめる
function mustLink(rec, file) {
  const r = V.fixedLinks(rec);
  if (r.code !== 0) throw new Trouble(2, `${file} の直した指摘が、一覧 ${rec.target} の指摘とつながらない。`, `${rec.target} が直しのあとに変わっていないかを確かめ、${file} の外れの行の欄を直してから、もう一度実行する。`, r.lines);
}

// 元に戻す番号と、戻すファイルを決める。直す前に開けて、直したあとに開けなかった画面があるときは、直したすべての番号を戻す
export function decideRevert(list, judgement, draft) {
  const fixed = fixedNumbers(draft);
  const brokenAfter = list.直したあとに開けなかった画面.length > 0;
  const bad = new Set(brokenAfter ? fixed : (judgement?.判定 ?? []).filter((j) => j.判定 === '崩れている').flatMap((j) => j.指摘の番号));
  // 戻すファイルが持つほかの番号も戻すので、その番号を持つほかのファイルも戻すために、増えなくなるまで繰り返す
  let files = [];
  for (let n = -1; n !== files.length;) {
    n = files.length;
    files = (draft.files ?? []).filter((f) => f.status === '書く' && (f.fixes ?? []).some((x) => bad.has(x.number)));
    files.forEach((f) => (f.fixes ?? []).forEach((x) => bad.add(x.number)));
  }
  // 戻した番号を、直しの報告で読みやすいように小さい順に並べる
  const numbers = [...new Set(files.flatMap((f) => (f.fixes ?? []).map((x) => x.number)))].sort((a, b) => a - b);
  return { files, numbers };
}

export function settle(tmp) {
  const listPath = path.join(tmp, '写真の一覧.json');
  const list = readChecked(listPath, '写真の一覧', { next: 'もう一度返事をする。' });
  const planPath = path.join(tmp, '直しの案.json');
  const draft = readChecked(planPath, '直しの案', { next: '直しの案を作り直す所から、もう一度依頼する。' });
  if (!list.確かめる || fixedNumbers(draft).length === 0) return { 元に戻した番号: [], 元に戻したファイル: [] };
  let judgement = null;
  if (fs.existsSync(path.join(tmp, '写真の判定.json'))) judgement = readChecked(path.join(tmp, '写真の判定.json'), '写真の判定', { next: '写真の判定から、もう一度実行する。' });
  const { files, numbers } = decideRevert(list, judgement, draft);
  // 戻す前から中身が元と同じで、書かなかったファイル
  const unchanged = [];
  if (files.length > 0) {
    const backupList = path.join(tmp, '元のファイルの一覧.json');
    const backups = readChecked(backupList, '元のファイルの一覧', { next: `書いた画面のファイル(${files.map((f) => f.path).join('、')})を、手で元に戻す。` });
    const record = path.join(draft.folder, '直した行.json');
    // 途中のファイルで止まらないように、写しと記録をすべて読んでから戻す
    const rec = fs.existsSync(record) ? readChecked(record, '直した行', { next: `${record} の外れの行の欄を直してから、もう一度実行する。` }) : null;
    if (rec) mustLink(rec, record);
    const originals = files.map((f) => {
      const b = backups.find((x) => x.path === f.path);
      if (!b) throw new Trouble(2, `${backupList} に、${f.path} の元のファイルがない。`, `${f.path} を、手で元に戻してから、もう一度実行する。`);
      let original;
      try { original = fs.readFileSync(b.backup); } catch (e) { throw new Trouble(2, `${f.path} の元のファイルの写し ${b.backup} を読めない(${e.code})。`, `写しの権限を確かめるか、${f.path} を手で元に戻してから、もう一度実行する。`); }
      // 直しを書いたあとに人が直した中身は、元に戻す処理で消さないように、書いた中身のままのファイルだけを戻す
      const now = fs.readFileSync(f.path);
      if (b.written && !now.equals(original) && crypto.createHash('sha256').update(now).digest('hex') !== b.written) throw new Trouble(2, `${f.path} の中身が、直しを書いたあとに変わっているので、元に戻さない。`, `${f.path} と ${b.backup} を比べて、残す中身を決めて手で直してから、もう一度依頼する。`);
      return [f.path, original];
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
  list.元に戻した番号 = numbers;
  list.元に戻したファイル = files.map((f) => f.path);
  writeChecked(listPath, list, '写真の一覧', { next: 'もう一度返事をする。' });
  return { 元に戻した番号: numbers, 元に戻したファイル: list.元に戻したファイル, ...(unchanged.length ? { 変更がないファイル: unchanged } : {}) };
}

function main(argv) {
  if (argv.length !== 1 || !argv[0]) stop(2, 'settle-photo-check.mjs の引数が 1 つでない。', 'node "<SKILL.md があるフォルダ>/scripts/settle-photo-check.mjs" "<一時フォルダのパス>" の形で、もう一度実行する。');
  try {
    const r = settle(argv[0]);
    process.stdout.write(`${JSON.stringify(r)}\n`);
    if (r.元に戻したファイル.length > 0) stop(5, `写真の確かめで、${r.元に戻したファイル.join('、')} を元に戻した。`, '元に戻した中身を画面に反映し直すので、することはない。');
  } catch (e) {
    const t = failure(e, 'settle-photo-check.mjs');
    stop(t.code, `写真の確かめの結果を確定できない(${t.reason})。`, t.next, t.lines);
  }
}

if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  onUnexpected('settle-photo-check.mjs');
  main(process.argv.slice(2));
}
