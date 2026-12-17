#!/usr/bin/env node
// 目的: step 3-2 で、実行者が決めた部品の候補の JSON が、形のファイルに合い、引用がそのファイルのその行にあるかを確かめ、1 段目で集めた部品と重なる候補(同じファイルの同じ行、または同じ作りの名前)などを外し、残った候補に番号を付けて書く
// 引数: "<部品の候補の JSON のパス>" "<プロジェクトのフォルダ>" "<結果のフォルダ>"
// 読むもの: <部品の候補の JSON のパス>、<結果のフォルダ>/画面の見た目の現状調査結果.json、その調べた範囲のファイル、references/部品の候補.schema.json と部品の候補.つながり.json
// 書くもの: <部品の候補の JSON のパス> と同じフォルダの 確かめた部品の候補.json({"候補": [{"番号", "名前", "ファイル", "行", "引用", "部品と見た理由"}], "外した候補": [{"名前", "理由"}]}。書いた直後に、形のファイルで確かめる)。標準出力に {"確かめに合った候補の件数", "外した候補の件数"} の 1 行の JSON。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は確かめた(外した候補があってもよい)。1 は候補の JSON が形のファイルかつながりの一覧に合わない(直して、もう一度実行する)。2 は呼び出しの誤りか、読めないか書けない
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parsePartName } from './group-parts.mjs';
import { run as checkShape } from './check-shape.mjs';
import { run as checkLinks } from './check-links.mjs';
import { CHECKED_SCHEMA } from './choice-lib.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REF = path.join(HERE, '..', 'references');
export const CANDIDATE_SCHEMA = path.join(REF, '部品の候補.schema.json');
export const CANDIDATE_LINKS = path.join(REF, '部品の候補.つながり.json');

const keyOf = (p) => JSON.stringify([p.タグ, p.種類の属性 ?? null, [...p.クラス].sort()]);

// 候補を、残す候補と外す候補に分ける。形とつながり(引用が行にあること)は、呼ぶ前に確かめ済みとする。
export function screen(data, project, inv) {
  const listed = new Set(inv.調べた範囲.ファイル.map((f) => f.パス));
  const taken = new Set(inv.部品.flatMap((p) => p.出現.map((o) => `${o.ファイル}:${o.行}`)));
  const takenKeys = new Set(inv.部品.map(keyOf));
  const kept = [];
  const dropped = [];
  for (const c of data.候補) {
    const drop = (reason) => dropped.push({ 名前: c.名前, 理由: reason });
    if (!listed.has(c.ファイル)) { drop('ファイルが調べた範囲にない'); continue; }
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
  const fix = 'リファレンスの「結果の形」の章のとおりに、候補の JSON を直してから、同じコマンドをもう一度実行する。';
  const shape = checkShape(CANDIDATE_SCHEMA, argv[0]);
  if (shape.code === 2) return stop(2, `候補の JSON を読めない(${shape.lines.join('、')})。`, '部品の候補の JSON を決まった形で書き直してから、もう一度実行する。');
  if (shape.code === 1) return stop(1, `部品の候補の JSON の形が違う(${shape.lines.slice(0, 20).join('、')})。`, fix);
  const links = checkLinks(CANDIDATE_LINKS, argv[0], argv[1]);
  if (links.code === 2) return stop(2, `つながりを確かめられない(${links.lines.join('、')})。`, 'プロジェクトのフォルダのパスを確かめてから、もう一度実行する。');
  if (links.code === 1) return stop(1, `部品の候補の引用が、そのファイルのその行にない(${links.lines.slice(0, 20).join('、')})。`, fix);
  let data;
  let inv;
  try {
    data = JSON.parse(fs.readFileSync(argv[0], 'utf8'));
    inv = JSON.parse(fs.readFileSync(path.join(argv[2], '画面の見た目の現状調査結果.json'), 'utf8'));
  } catch (e) {
    return stop(2, `候補の JSON か画面の見た目の現状調査結果.json を読めない(${String(e.message).split('\n')[0]})。`, '部品の候補の JSON を決まった形で書き直してから、もう一度実行する。');
  }
  try {
    const result = screen(data, path.resolve(argv[1]), inv);
    const out = path.join(path.dirname(argv[0]), '確かめた部品の候補.json');
    fs.writeFileSync(out, JSON.stringify(result, null, 2) + '\n');
    const after = checkShape(CHECKED_SCHEMA, out);
    if (after.code !== 0) return stop(2, `書いた確かめた部品の候補.json が形のファイルに合わない(${after.lines.slice(0, 3).join('、')})。`, 'もう一度実行する。');
    process.stdout.write(JSON.stringify({ 確かめに合った候補の件数: result.候補.length, 外した候補の件数: result.外した候補.length }) + '\n');
    return 0;
  } catch (e) {
    return stop(2, `check-component-candidates.mjs が止まった(${String(e?.message ?? e).split('\n')[0]})。`, '一時フォルダとプロジェクトの権限を確かめてから、もう一度実行する。');
  }
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) process.exitCode = main(process.argv.slice(2));
