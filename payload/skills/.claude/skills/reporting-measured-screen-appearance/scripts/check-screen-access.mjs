#!/usr/bin/env node
// 目的: 画面の権限.json(AI が決めた、画面ごとの権限のグループと根拠)が、依頼のすべての画面を 1 回ずつ持ち、権限のグループが準備情報の権限のグループのどれかであり、根拠の引用が 1 行の文字列で、根拠がその画面の候補の行にあり、引用とつながりの行が候補の行のものと同じであることを確かめる(形とファイルの行の確かめは、check-shape.mjs と check-links.mjs が行う)
// 引数: "<画面の権限.json>" "<権限の材料.json>" "<画面のパス>"...
// 読むもの: 引数の 2 ファイル
// 書くもの: なし(外れを 1 件 1 行で標準エラーに出す)
// 終了コード: 0 は合う。1 は外れ。2 は呼び出しの誤りか、読めない
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { run as checkShape } from './check-shape.mjs';

// 外れの一覧を返す。空のとき合格
export function problems(access, materials, screens) {
  const out = [];
  const groups = new Set(materials.権限のグループ.map((g) => g.名前));
  const seen = new Map();
  for (const s of access.判定した画面) seen.set(s.画面のパス, (seen.get(s.画面のパス) ?? 0) + 1);
  for (const s of access.決まらない画面) seen.set(s.画面のパス, (seen.get(s.画面のパス) ?? 0) + 1);
  for (const sc of screens) {
    const n = seen.get(sc) ?? 0;
    if (n === 0) out.push(`画面 ${sc} が、判定した画面にも決まらない画面にもない。直し方: 判定した画面か決まらない画面に 1 件書く`);
    if (n > 1) out.push(`画面 ${sc} が ${n} 回ある。直し方: 1 件にする`);
  }
  for (const k of seen.keys()) if (!screens.includes(k)) out.push(`依頼にない画面 ${k} がある。直し方: 消す`);
  const lines = new Map(materials.画面ごとの候補の行.map((c) => [c.画面のパス, c.候補]));
  access.判定した画面.forEach((s, i) => {
    if (!groups.has(s.権限のグループ)) out.push(`/判定した画面/${i}/権限のグループ「${s.権限のグループ}」が、準備情報の権限のグループ(${[...groups].join('、') || 'なし'})にない。直し方: 準備情報の権限のグループの名前にする。決まらないときは、決まらない画面に移す`);
    if (/\n/.test(s.引用)) out.push(`/判定した画面/${i}/引用が複数行である。直し方: 1 行だけを引用する`);
    const found = (lines.get(s.画面のパス) ?? []).find((c) => c.ファイル === s.ファイル && c.行 === s.行);
    if (!found) {
      out.push(`/判定した画面/${i} の根拠(${s.ファイル}:${s.行})が、権限の材料.json の候補の行にない。直し方: 候補の行から選ぶ。候補の行がない画面は、決まらない画面に移す`);
      return;
    }
    if (s.引用 !== found.引用) out.push(`/判定した画面/${i}/引用が、権限の材料.json の候補の行の引用と違う。直し方: 候補の行の引用を 1 字も変えずに写す`);
    (s.つながりの行 ?? []).forEach((l, j) => {
      if (!(found.つながりの行 ?? []).some((x) => x.ファイル === l.ファイル && x.行 === l.行 && x.引用 === l.引用)) out.push(`/判定した画面/${i}/つながりの行/${j} が、その候補の行のつながりの行にない。直し方: 権限の材料.json のつながりの行を 1 字も変えずに写す`);
    });
  });
  return out;
}

// 一時フォルダの JSON を、形のファイル(references/)で確かめる。外れたときは、外れの行を持つ Error を投げる
function mustFit(schemaName, file) {
  const r = checkShape(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'references', `${schemaName}.schema.json`), file);
  if (r.code !== 0) throw new Error(`${path.basename(file)} が形のファイル ${schemaName}.schema.json に合わない(${r.lines.slice(0, 3).join('、')})`);
}

function main(argv) {
  const [accessPath, materialsPath, ...screens] = argv;
  if (!accessPath || !materialsPath || screens.length === 0) { process.stderr.write('引数が足りない。node check-screen-access.mjs "<画面の権限.json>" "<権限の材料.json>" "<画面のパス>"... の形で実行してください。\n'); return 2; }
  let access;
  let materials;
  try { mustFit('権限の材料', materialsPath); } catch (e) { process.stderr.write(`${e.message}。直し方: step 4-1 を行い直す\n`); return 2; }
  try { access = JSON.parse(fs.readFileSync(accessPath, 'utf8')); materials = JSON.parse(fs.readFileSync(materialsPath, 'utf8')); } catch (e) { process.stderr.write(`読めない: ${String(e.message).split('\n')[0]}。直し方: 2 つのファイルのパスと JSON の形を確かめる\n`); return 2; }
  const list = problems(access, materials, screens);
  for (const p of list) process.stderr.write(`${p}\n`);
  if (list.length) process.stderr.write('理由: 画面の権限.json が確かめに外れた(上の行)。\nユーザーが次にすること: 上の行の直し方に沿って、画面の権限.json を直す。\n');
  return list.length ? 1 : 0;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) process.exitCode = main(process.argv.slice(2));
