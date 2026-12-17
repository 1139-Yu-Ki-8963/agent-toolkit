#!/usr/bin/env node
// 目的: step 3-9 で、人が選んだ部品の候補(結果のフォルダの 部品の候補の選択.json の、版が合う最後の承認)を、画面の見た目の現状調査結果.json の部品に、出どころ「実行者が見つけ人が認めた」と部品と見た理由を付けて追加し、組、同じ部品かが決まらない組の保留、部品のまとまり、部品の総数、値の使いみちごとの見つかり方、中身から作る番号を作り直す
// 引数: "<結果のフォルダ>" "<確かめた部品の候補.json のパス>"
// 読むもの: <結果のフォルダ>/画面の見た目の現状調査結果.json(読む直前に形のファイルで確かめる)、<結果のフォルダ>/部品の候補の選択.json、<確かめた部品の候補.json のパス>
// 書くもの: <結果のフォルダ>/画面の見た目の現状調査結果.json(入れる候補が 1 件以上あるときだけ。書いた直後に形のファイルで確かめる)。標準出力に {"入れた候補の件数", "部品の総数"} の 1 行の JSON。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は入れた(0 件を含む)。1 は選択のファイルが合わない(read-choice.mjs と同じ理由)。2 は呼び出しの誤りか、読めないか書けない
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { groupParts, parsePartName, UNDECIDED_KIND } from './group-parts.mjs';
import { addContentIds } from './content-id.mjs';
import { run as checkShape } from './check-shape.mjs';
import { ChoiceError, readApproval, readChecked } from './choice-lib.mjs';
import { buildFindings, FINDINGS_KEY } from './usage-table.mjs';

export const SOURCE_FOUND = '実行者が見つけ人が認めた';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const INVENTORY_SCHEMA = path.join(HERE, '..', 'references', '画面の見た目の現状調査結果.schema.json');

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
  const file = path.join(argv[0], '画面の見た目の現状調査結果.json');
  const shape = checkShape(INVENTORY_SCHEMA, file);
  if (shape.code !== 0) return stop(2, `${file} が形のファイルに合わない(${shape.lines.slice(0, 3).join('、')})。`, 'step 3-1 を行い直してから、もう一度実行する。');
  try {
    const inv = JSON.parse(fs.readFileSync(file, 'utf8'));
    const chosen = readApproval(argv[0], argv[1]);
    const { list } = readChecked(argv[1]);
    addComponents(inv, list, chosen);
    if (chosen.length > 0) {
      fs.writeFileSync(file, JSON.stringify(inv, null, 2) + '\n');
      const after = checkShape(INVENTORY_SCHEMA, file);
      if (after.code !== 0) return stop(2, `書いた ${file} が形のファイルに合わない(${after.lines.slice(0, 3).join('、')})。`, 'step 3-1 を行い直してから、もう一度実行する。');
    }
    process.stdout.write(JSON.stringify({ 入れた候補の件数: chosen.length, 部品の総数: inv.部品.length }) + '\n');
    return 0;
  } catch (e) {
    if (e instanceof ChoiceError) return stop(e.code, e.reason, e.next);
    return stop(2, `add-components.mjs が止まった(${String(e?.message ?? e).split('\n')[0]})。`, '結果のフォルダの権限を確かめてから、もう一度実行する。');
  }
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) process.exitCode = main(process.argv.slice(2));
