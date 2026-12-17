#!/usr/bin/env node
// 目的: step 3-4 で、人が入れると答えた部品の候補を、画面の見た目の現状調査結果.json の部品に、出どころ「実行者が見つけ人が認めた」と部品と見た理由を付けて追加し、組、同じ部品かが決まらない組の保留、部品のまとまり、部品の総数を作り直す
// 引数: "<結果のフォルダ>" "<確かめた部品の候補.json のパス>" "<入れる候補の番号。「1,3」の形。入れないときは空文字>"
// 読むもの: <結果のフォルダ>/画面の見た目の現状調査結果.json、<確かめた部品の候補.json のパス>
// 書くもの: <結果のフォルダ>/画面の見た目の現状調査結果.json(入れる候補が 1 件以上あるときだけ)。標準出力に {"入れた候補の件数", "部品の総数"} の 1 行の JSON。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は入れた(0 件を含む)。1 は番号が確かめた候補にない。2 は呼び出しの誤りか、読めないか書けない
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { groupParts, parsePartName, UNDECIDED_KIND } from './group-parts.mjs';

export const SOURCE_FOUND = '実行者が見つけ人が認めた';

// 番号の文字列を、番号の配列にする。数字でない部分は区切りとする。
export const numbersIn = (text) => [...new Set((String(text).match(/\d+/g) ?? []).map(Number))].sort((a, b) => a - b);

// 画面の見た目の現状調査結果の inv に、選んだ候補を部品として追加する。
export function addComponents(inv, candidates, chosen) {
  const byKey = new Map();
  let next = inv.部品.length;
  for (const c of candidates.filter((x) => chosen.includes(x.番号))) {
    const p = parsePartName(c.名前);
    const key = JSON.stringify([p.タグ, p.種類の属性, p.クラス]);
    if (!byKey.has(key)) {
      next++;
      byKey.set(key, { id: `C${String(next).padStart(3, '0')}`, タグ: p.タグ, 種類の属性: p.種類の属性, クラス: p.クラス, 回数: 0, 出現: [], 出どころ: SOURCE_FOUND, 部品と見た理由: c.部品と見た理由 });
    }
    const part = byKey.get(key);
    part.回数++;
    part.出現.push({ ファイル: c.ファイル, 行: c.行, 引用: c.引用 });
  }
  if (byKey.size === 0) return inv;
  inv.部品.push(...byKey.values());
  const g = groupParts(inv.部品);
  inv.組 = g.組;
  inv.部品のまとまり = g.部品のまとまり;
  inv.保留 = [...inv.保留.filter((h) => h.種類 !== UNDECIDED_KIND), ...g.保留];
  inv.調べた範囲.部品の総数 = inv.部品.length;
  return inv;
}

function main(argv) {
  const stop = (code, reason, next) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`); return code; };
  if (argv.length !== 3 || !argv[0] || !argv[1]) return stop(2, 'add-components.mjs の引数が 3 つでない。', 'node "<SKILL.md があるフォルダ>/scripts/add-components.mjs" "<結果のフォルダ>" "<確かめた部品の候補.json のパス>" "<入れる候補の番号>" の形で、もう一度実行する。');
  const file = path.join(argv[0], '画面の見た目の現状調査結果.json');
  let inv;
  let candidates;
  try {
    inv = JSON.parse(fs.readFileSync(file, 'utf8'));
    candidates = JSON.parse(fs.readFileSync(argv[1], 'utf8')).候補;
  } catch (e) {
    return stop(2, `画面の見た目の現状調査結果.json か確かめた部品の候補.json を読めない(${String(e.message).split('\n')[0]})。`, 'パスと中身を確かめてから、もう一度実行する。');
  }
  const chosen = numbersIn(argv[2]);
  const missing = chosen.filter((n) => !candidates.some((c) => c.番号 === n));
  if (missing.length) return stop(1, `入れる候補の番号 ${missing.join('、')} が、確かめた候補にない(番号は 1 から ${candidates.length})。`, '候補の番号を選び直してから、もう一度実行する。');
  try {
    addComponents(inv, candidates, chosen);
    if (chosen.length > 0) fs.writeFileSync(file, JSON.stringify(inv, null, 2) + '\n');
    process.stdout.write(JSON.stringify({ 入れた候補の件数: chosen.length, 部品の総数: inv.部品.length }) + '\n');
    return 0;
  } catch (e) {
    return stop(2, `add-components.mjs が止まった(${String(e?.message ?? e).split('\n')[0]})。`, '結果のフォルダの権限を確かめてから、もう一度実行する。');
  }
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) process.exitCode = main(process.argv.slice(2));
