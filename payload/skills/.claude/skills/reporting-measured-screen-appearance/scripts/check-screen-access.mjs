#!/usr/bin/env node
// 目的: 画面の権限.json(AI が決めた、画面ごとの権限のグループと根拠)が、形のファイルに合い、引用がアプリのリポジトリのファイルの行にあり、依頼のすべての画面を 1 回ずつ持ち、権限のグループが準備情報の権限のグループのどれかであり、根拠の引用が 1 行の文字列で、根拠がその画面の候補の行にあり、引用とつながりの行が候補の行のものと同じであることを確かめる
// 引数: "<アプリのリポジトリ>" "<一時フォルダのパス>" "<画面のパス>"...
// 読むもの: <一時フォルダのパス>/画面の権限.json と 権限の材料.json、画面の権限.json の引用が指すアプリのリポジトリの文書、references/ の 画面の権限.schema.json、画面の権限.つながり.json、権限の材料.schema.json(temp-json.mjs 経由)
// 書くもの: なし(外れを 1 件 1 行で標準エラーに出す。外れたときと中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行)
// 終了コード: 0 は合う。1 は 画面の権限.json に外れた箇所があるか、JSON として読めない。2 は呼び出しの誤りか、権限の材料.json か Ajv 一式を読めない
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { quoteProblems, readTemp, TempError } from './temp-json.mjs';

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
    // 引用は、文書の 1 行と 1 字ずつ比べるので、改行を持つ引用を外れにする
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

function main(argv) {
  const stop = (code, reason, next) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`); return code; };
  const [project, temp, ...screens] = argv;
  if (!project || !temp || screens.length === 0) return stop(2, 'check-screen-access.mjs の引数が足りない。', 'node "<SKILL.md があるフォルダ>/scripts/check-screen-access.mjs" "<アプリのリポジトリ>" "<一時フォルダのパス>" "<画面のパス>"... の形で、もう一度実行する。');
  const file = path.join(temp, '画面の権限.json');
  let materials;
  let access;
  try { materials = readTemp('権限の材料', path.join(temp, '権限の材料.json')); } catch (e) { if (e instanceof TempError) return stop(2, e.reason, e.next); throw e; }
  const wrong = (lines) => { for (const l of lines) process.stderr.write(`${l}\n`); return stop(1, `画面の権限.json が確かめに外れた(${lines.length} 件。上の行)。`, '上の行を確かめてから、もう一度依頼する。'); };
  // 画面の権限.json は実行者が書くので、読めないか形が違うときは、中止でなく書き方の誤り(終了コード 1)にする。
  try { access = readTemp('画面の権限', file); } catch (e) {
    if (!(e instanceof TempError)) throw e;
    if (e.kind === 'tool') return stop(2, e.reason, e.next);
    return wrong(e.kind === 'shape' ? e.lines : [`/: ${e.reason}直し方: 形のファイル 画面の権限.schema.json の形の JSON を書く`]);
  }
  const list = [...quoteProblems('画面の権限', access, project), ...problems(access, materials, screens)];
  return list.length ? wrong(list) : 0;
}

if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
