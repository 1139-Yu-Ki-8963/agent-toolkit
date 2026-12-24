#!/usr/bin/env node
// 目的: step 3-8 で、人が選んだ部品の候補(結果のフォルダの 部品の候補の選択.json の、候補ごとの、中身のハッシュが合う最後の答えが「入れる」の候補)を、画面の見た目の現状調査結果.json の部品に、出どころ「実行者が見つけ人が認めた」と部品と見た理由を付けて追加し、組、同じ部品かが決まらない組の保留、部品のまとまり、部品の総数、値の使いみちごとの見つかり方、中身から作る番号を作り直す
// 引数: "<結果のフォルダ>" "<確かめた部品の候補.json のパス>"
// 読むもの: <結果のフォルダ>/画面の見た目の現状調査結果.json(読む直前に形のファイルで確かめる)、<結果のフォルダ>/部品の候補の選択.json(読む直前に形のファイルで確かめる)、<確かめた部品の候補.json のパス>、その候補が挙げるプロジェクトのファイル、references/画面の見た目の現状調査結果.schema.json(inventory-file.mjs 経由)、references/部品の候補の選択.schema.json と 部品の候補の選択.つながり.json と 確かめた部品の候補.schema.json と 確かめた部品の候補.つながり.json(choice-lib.mjs 経由)、assets/値の使いみちの表.json と references/値の使いみちの表.schema.json(usage-table.mjs 経由)
// 書くもの: <結果のフォルダ>/画面の見た目の現状調査結果.json(入れる候補が 1 件以上あるときだけ。書いた直後に形のファイルで確かめる)。標準出力に、終了コード 0 のときは {"入れた候補の件数", "部品の総数"}、1 と 5 のときは {"聞く候補の件数", "聞く候補の番号", "質問の文の一覧"(組、質問の文、答えの文のパス)}(使える答えがない候補の分だけ)の 1 行の JSON。0 でないときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は入れた(0 件を含む)。1 と 5 は使える答えがない候補がある(1 は 4 件以下、5 は 5 件以上。中身が変わった候補の答えは使わず、その候補だけを聞き直す)。2 は呼び出しの誤りか、読むファイルを読めないか形に合わないか、書けない
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { groupParts, parsePartName, UNDECIDED_KIND } from './group-parts.mjs';
import { addContentIds } from './content-id.mjs';
import { INVENTORY_NAME, InventoryError, readInventory, writeInventory } from './inventory-file.mjs';
import { approvalState, askCode, askOutput, ChoiceError, questionsOf, readChecked } from './choice-lib.mjs';
import { buildFindings, FINDINGS_KEY } from './usage-table.mjs';
import { AssetError } from './read-asset.mjs';

export const SOURCE_FOUND = '実行者が見つけ人が認めた';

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
  // 部品が増えたので、関係する部品を含む値の使いみちごとの見つかり方を作り直す。
  inv[FINDINGS_KEY] = buildFindings(inv);
  return addContentIds(inv);
}

function main(argv) {
  const stop = (code, reason, next) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`); return code; };
  if (argv.length !== 2 || argv.some((a) => !a)) return stop(2, 'add-components.mjs の引数が 2 つでない。', 'node "<SKILL.md があるフォルダ>/scripts/add-components.mjs" "<結果のフォルダ>" "<確かめた部品の候補.json のパス>" の形で、もう一度実行する。');
  const file = path.join(argv[0], INVENTORY_NAME);
  try {
    const inv = readInventory(file);
    const checked = readChecked(argv[1], inv.調べた範囲.プロジェクトのフォルダ);
    const { list } = checked;
    const { chosen, pending } = approvalState(argv[0], checked);
    if (pending.length > 0) {
      process.stdout.write(JSON.stringify(askOutput(pending, questionsOf(pending, argv[1], argv[0], list.length))) + '\n');
      return stop(askCode(pending), `今の中身に合う答えがない部品の候補がある(${pending.length} 件)。`, '挙がった候補を部品に入れるかを、もう一度答える。');
    }
    addComponents(inv, list, chosen);
    if (chosen.length > 0) writeInventory(file, inv);
    process.stdout.write(JSON.stringify({ 入れた候補の件数: chosen.length, 部品の総数: inv.部品.length }) + '\n');
    return 0;
  } catch (e) {
    if (e instanceof InventoryError) return stop(2, e.reason, e.next);
    if (e instanceof ChoiceError) return stop(e.code, e.reason, e.next);
    if (e instanceof AssetError) return stop(2, e.reason, e.next);
    return stop(2, `add-components.mjs が止まった(${String(e?.message ?? e).split('\n')[0]})。`, '結果のフォルダの権限を確かめてから、もう一度実行する。');
  }
}

if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
