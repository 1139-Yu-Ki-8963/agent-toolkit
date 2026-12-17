#!/usr/bin/env node
// 目的: step 3-2 で、実行者が決めた部品の候補の JSON が決まった形かを確かめ、引用がそのファイルのその行にない候補と、1 段目で集めた部品と重なる候補(同じファイルの同じ行、または同じ作りの名前)を外し、残った候補に番号を付けて書く
// 引数: "<部品の候補の JSON のパス>" "<プロジェクトのフォルダ>" "<結果のフォルダ>"
// 読むもの: <部品の候補の JSON のパス>、<結果のフォルダ>/画面の見た目の現状調査結果.json、その調べた範囲のファイル
// 書くもの: <部品の候補の JSON のパス> と同じフォルダの 確かめた部品の候補.json({"候補": [{"番号", "名前", "ファイル", "行", "引用", "部品と見た理由"}], "外した候補": [{"名前", "理由"}]})。標準出力に {"確かめに合った候補の件数", "外した候補の件数"} の 1 行の JSON。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は確かめた(外した候補があってもよい)。1 は候補の JSON の形が違う。2 は呼び出しの誤りか、読めないか書けない
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parsePartName } from './group-parts.mjs';

export const KEYS = ['名前', 'ファイル', '行', '引用', '部品と見た理由'];

const decode = (buf) => {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { return new TextDecoder('shift_jis').decode(buf); }
};

// 形の違いを、直す箇所の文で返す。違いがなければ空の配列。
export function shapeProblems(data) {
  const out = [];
  if (!data || typeof data !== 'object' || Array.isArray(data) || Object.keys(data).join() !== '候補' || !Array.isArray(data.候補)) return ['最上位の欄が「候補」の配列だけでない'];
  data.候補.forEach((c, i) => {
    const where = `候補 ${i + 1} 件目`;
    if (!c || typeof c !== 'object' || [...Object.keys(c)].sort().join() !== [...KEYS].sort().join()) { out.push(`${where} の欄が ${KEYS.join('、')} と違う`); return; }
    if (typeof c.名前 !== 'string' || parsePartName(c.名前) === null) out.push(`${where} の名前が「タグ[type=値].クラス.クラス」の形でない`);
    if (typeof c.ファイル !== 'string' || c.ファイル === '') out.push(`${where} のファイルが文字列でない`);
    if (!Number.isInteger(c.行) || c.行 < 1) out.push(`${where} の行が 1 以上の整数でない`);
    if (typeof c.引用 !== 'string' || c.引用.trim() === '') out.push(`${where} の引用が文字列でない`);
    if (typeof c.部品と見た理由 !== 'string' || c.部品と見た理由.trim() === '') out.push(`${where} の部品と見た理由が文字列でない`);
  });
  return out;
}

const keyOf = (p) => JSON.stringify([p.タグ, p.種類の属性 ?? null, [...p.クラス].sort()]);

// 候補を、残す候補と外す候補に分ける。
export function screen(data, project, inv) {
  const listed = new Set(inv.調べた範囲.ファイル.map((f) => f.パス));
  const taken = new Set(inv.部品.flatMap((p) => p.出現.map((o) => `${o.ファイル}:${o.行}`)));
  const takenKeys = new Set(inv.部品.map(keyOf));
  const lineCache = new Map();
  const kept = [];
  const dropped = [];
  for (const c of data.候補) {
    const drop = (reason) => dropped.push({ 名前: c.名前, 理由: reason });
    if (!listed.has(c.ファイル)) { drop('ファイルが調べた範囲にない'); continue; }
    if (!lineCache.has(c.ファイル)) lineCache.set(c.ファイル, decode(fs.readFileSync(path.join(project, c.ファイル))).split(/\r?\n/));
    const lines = lineCache.get(c.ファイル);
    const want = c.引用.split(/\r?\n/);
    if (!want.every((w, i) => (lines[c.行 - 1 + i] ?? '').includes(w))) { drop('引用がそのファイルのその行にない'); continue; }
    const parsed = parsePartName(c.名前);
    if (taken.has(`${c.ファイル}:${c.行}`)) { drop('1 段目で集めた部品と同じ場所'); continue; }
    if (takenKeys.has(keyOf(parsed))) { drop('1 段目で集めた部品と同じ作りの名前'); continue; }
    if (kept.some((k) => k.ファイル === c.ファイル && k.行 === c.行)) { drop('同じ場所の候補が前にある'); continue; }
    kept.push({ 番号: kept.length + 1, ...c });
  }
  return { 候補: kept, 外した候補: dropped };
}

function main(argv) {
  const stop = (code, reason, next) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`); return code; };
  if (argv.length !== 3 || argv.some((a) => !a)) return stop(2, 'check-component-candidates.mjs の引数が 3 つでない。', 'node "<SKILL.md があるフォルダ>/scripts/check-component-candidates.mjs" "<部品の候補の JSON のパス>" "<プロジェクトのフォルダ>" "<結果のフォルダ>" の形で、もう一度実行する。');
  let data;
  let inv;
  try {
    data = JSON.parse(fs.readFileSync(argv[0], 'utf8'));
    inv = JSON.parse(fs.readFileSync(path.join(argv[2], '画面の見た目の現状調査結果.json'), 'utf8'));
  } catch (e) {
    return stop(2, `候補の JSON か画面の見た目の現状調査結果.json を読めない(${String(e.message).split('\n')[0]})。`, '部品の候補の JSON を決まった形で書き直してから、もう一度実行する。');
  }
  const bad = shapeProblems(data);
  if (bad.length) return stop(1, `部品の候補の JSON の形が違う(${bad.slice(0, 5).join('、')}${bad.length > 5 ? `ほか ${bad.length - 5} 件` : ''})。`, 'リファレンスの「結果の形」の章のとおりに書き直してから、もう一度実行する。');
  try {
    const result = screen(data, path.resolve(argv[1]), inv);
    fs.writeFileSync(path.join(path.dirname(argv[0]), '確かめた部品の候補.json'), JSON.stringify(result, null, 2) + '\n');
    process.stdout.write(JSON.stringify({ 確かめに合った候補の件数: result.候補.length, 外した候補の件数: result.外した候補.length }) + '\n');
    return 0;
  } catch (e) {
    return stop(2, `check-component-candidates.mjs が止まった(${String(e?.message ?? e).split('\n')[0]})。`, '一時フォルダとプロジェクトの権限を確かめてから、もう一度実行する。');
  }
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) process.exitCode = main(process.argv.slice(2));
