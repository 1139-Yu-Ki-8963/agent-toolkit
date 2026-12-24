#!/usr/bin/env node
// 目的: 画面の権限.json(AI が決めた、画面ごとの権限のグループと根拠)が、依頼のすべての画面を 1 回ずつ持ち、権限のグループが準備情報の権限のグループのどれかであり、根拠の引用が 1 行の文字列で、その画面のパスを持つ文書の行であることを確かめる(形とファイルの行の確かめは、check-shape.mjs と check-links.mjs が行う)
// 引数: "<画面の権限.json>" "<権限の材料.json>" "<画面のパス>"...
// 読むもの: 引数の 2 ファイル、references/権限の材料.schema.json
// 書くもの: なし。標準エラーに、外れを 1 件 1 行と、「理由: 」と「ユーザーが次にすること: 」で始まる 2 行(2 行は、終了コード 1 と 2 のとき)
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
    // つながりの確かめ(check-links.mjs)は、文書の 1 行ずつに引用を探すため、改行を持つ引用は、正しくても見つからない。直し方を「1 行だけ」と示せるように、ここで先に見つける
    if (/\n/.test(s.引用)) out.push(`/判定した画面/${i}/引用が複数行である。直し方: 1 行だけを引用する`);
    if (!String(s.引用).includes(s.画面のパス)) out.push(`/判定した画面/${i}/引用が、画面のパス ${s.画面のパス} を持たない。直し方: その画面のパスを持つ行を引用する。ない画面は、決まらない画面に移す`);
    const cand = lines.get(s.画面のパス) ?? [];
    if (cand.length > 0 && !cand.some((c) => c.ファイル === s.ファイル && c.行 === s.行)) out.push(`/判定した画面/${i} の根拠(${s.ファイル}:${s.行})が、権限の材料.json の候補の行にない。直し方: 候補の行から選ぶ`);
  });
  return out;
}

// 一時フォルダの JSON を、形のファイル(references/)で確かめる。外れたときは、外れの行を持つ Error を投げる
function mustFit(schemaName, file) {
  const r = checkShape(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'references', `${schemaName}.schema.json`), file);
  if (r.code !== 0) throw new Error(`${path.basename(file)} が形のファイル ${schemaName}.schema.json に合わない(${r.lines.slice(0, 3).join('、')})`);
}

// 終了コード 2 で止まるときの 2 行
const stop2 = (reason, next) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`); return 2; };

function check(argv) {
  const [accessPath, materialsPath, ...screens] = argv;
  if (!accessPath || !materialsPath || screens.length === 0) return stop2('check-screen-access.mjs の引数が足りない。', 'node "<SKILL.md があるフォルダ>/scripts/check-screen-access.mjs" "<画面の権限.json>" "<権限の材料.json>" "<画面のパス>"... の形で、もう一度実行する。');
  let access;
  let materials;
  try { mustFit('権限の材料', materialsPath); } catch (e) { return stop2(`${e.message}。`, '権限の材料を集める photograph-screens.mjs prepare の step を行い直してから、もう一度実行する。'); }
  try { access = JSON.parse(fs.readFileSync(accessPath, 'utf8')); materials = JSON.parse(fs.readFileSync(materialsPath, 'utf8')); } catch (e) { return stop2(`画面の権限.json か権限の材料.json を読めない(${String(e.message).split('\n')[0]})。`, '2 つのファイルのパスと JSON の形を確かめてから、もう一度実行する。'); }
  const list = problems(access, materials, screens);
  for (const p of list) process.stderr.write(`${p}\n`);
  if (list.length) process.stderr.write('理由: 画面の権限.json が確かめに外れた(上の行)。\nユーザーが次にすること: 上の行の直し方に沿って、画面の権限.json を直す。\n');
  return list.length ? 1 : 0;
}

function main(argv) {
  // 画面の権限.json の欄が足りないときのような想定外の誤りも、2 行で止める
  try { return check(argv); } catch (e) { return stop2(`check-screen-access.mjs が思わぬ誤りで止まった(${String(e?.message ?? e).split('\n')[0]})。`, '画面の権限.json を、形のファイル 画面の権限.schema.json の形に直してから、もう一度実行する。'); }
}

if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
