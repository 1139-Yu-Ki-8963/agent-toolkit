#!/usr/bin/env node
// 目的: 判定者の答えを候補ごとに数え、2 人の答えが割れた候補だけの指示文を作り、3 人目の答えがあれば多数で決める
// 引数: --tmp "<一時フォルダ>"
// 読むもの: <一時フォルダ>/ずれの候補の一覧.json、<一時フォルダ>/判定者の答え-1.json、判定者の答え-2.json、判定者の答え-3.json(あるときだけ)
// 書くもの: <一時フォルダ>/決まった候補の一覧.json か、<一時フォルダ>/割れた候補の指示文.md
// 終了コード: 0 は決まり、指摘が 1 件以上ある。6 は答えが割れた候補があり、3 人目の答えがない。7 は決まり、指摘が 0 件。1 は、答えの形か番号が合わない。2 は呼び出しの誤り(1 と 2 は、標準エラーに「理由: 」と「ユーザーが次にすること: 」)
import fs from 'node:fs';
import path from 'node:path';
import { promptFor } from './make-judge-prompt.mjs';
import { TempError, isMain, parseArgs, readChecked, runMain, writeChecked } from './temp-json.mjs';

function answersOf(file, numbers) {
  const got = readChecked('判定者の答え', file, '判定者の返り値を取り直すために、もう一度依頼する').判定;
  const wrong = [...numbers.filter((n) => got.filter((x) => x.番号 === n).length !== 1).map((n) => `番号 ${n} の答えが 1 件でない`), ...got.filter((x) => !numbers.includes(x.番号)).map((x) => `番号 ${x.番号} は、判定する候補にない`)];
  if (wrong.length > 0) throw new TempError(`${path.basename(file)} の番号が合わない(${wrong.join('、')})`, '判定者の返り値を取り直すために、もう一度依頼する', 1);
  return new Map(got.map((x) => [x.番号, x]));
}

// answers は、判定者ごとの 番号 → 答え。2 件以上そろった答えを返し、そろわないときは null を返す
export function majority(votes) {
  return ['はい', 'いいえ', '決まらない'].find((a) => votes.filter((v) => v.答え === a).length >= 2) ?? null;
}

export function settle(candidates, first, second, third) {
  const out = { 指摘: [], 人が決める件: [], 対象外: [] };
  const split = [];
  for (const c of candidates) {
    const votes = [first, second, third].map((m) => m?.get(c.番号)).filter(Boolean);
    const got = majority(votes);
    if (got === null && !third) { split.push(c); continue; }
    if (got === 'はい') out.指摘.push(c.番号);
    else if (got === 'いいえ') out.対象外.push({ 番号: c.番号, 指紋: c.指紋, 理由: votes.find((v) => v.答え === 'いいえ').理由 });
    else out.人が決める件.push(c.番号);
  }
  return { out, split };
}

function main() {
  const { tmp } = parseArgs(process.argv.slice(2), 'node scripts/settle-judgement.mjs --tmp "<一時フォルダ>"', ['tmp']);
  const { 候補 } = readChecked('ずれの候補の一覧', path.join(tmp, 'ずれの候補の一覧.json'));
  const numbers = 候補.map((c) => c.番号);
  const file = (n) => path.join(tmp, `判定者の答え-${n}.json`);
  const [first, second] = [1, 2].map((n) => answersOf(file(n), numbers));
  const { split } = settle(候補, first, second, null);
  const third = split.length > 0 && fs.existsSync(file(3)) ? answersOf(file(3), split.map((c) => c.番号)) : null;
  if (split.length > 0 && !third) {
    fs.writeFileSync(path.join(tmp, '割れた候補の指示文.md'), promptFor(split, tmp));
    console.log(`答えが割れた候補: ${split.map((c) => c.番号).join('、')}`);
    return 6;
  }
  const { out } = settle(候補, first, second, third ?? new Map());
  writeChecked('決まった候補の一覧', path.join(tmp, '決まった候補の一覧.json'), out);
  console.log(`指摘: ${out.指摘.join('、') || 'なし'}。人が決める件: ${out.人が決める件.join('、') || 'なし'}。ずれでない: ${out.対象外.map((x) => x.番号).join('、') || 'なし'}`);
  return out.指摘.length + out.人が決める件.length > 0 ? 0 : 7;
}

if (isMain(import.meta.url)) runMain(main);
