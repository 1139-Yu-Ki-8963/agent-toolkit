#!/usr/bin/env node
// 目的: step 4-2 で、DESIGN.md の規則(「(消した規則)」を除く)ごとの番号、節、見出しの行の番号、規則の文、重さ、確かめる場所、合格の例、違反の例と、front matter のトークンの値と、DESIGN.md の形に合わない点を読み、JSON に書く。front matter がない、規則が 0 件、規則の見出しの形が違う、規則の番号の頭の語と節の見出しの最初の語が違うときは中止する
// 引数: "<DESIGN.md のパス>" "<書く JSON のパス>"
// 読むもの: <DESIGN.md のパス>、references/ の形のファイル(DESIGN.mdの規則の一覧.schema.json)と、形の確かめの決まり(共通の 決まり/まとめ.sql/DESIGN.mdの形の確かめ.sql)
// 書くもの: <書く JSON のパス>({"rules": [{"id", "section", "section_title", "line", "text", "weight", "where", "pass_example", "fail_example", "scope"(行「決まりの対象」の値。行がないときは「なし」)}], "tokens": {"colors", "typography", "rounded", "spacing", "components", "motion"}, "mismatches": [<合わない点の 1 文>]})。標準出力の最後の行に要約の JSON({"規則の数", "合わない点の数"})。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は書いた。1 は DESIGN.md の形と違うので中止した(中止の 4 つの条件と、front matter に読めない行があるとき)。2 は呼び出しの誤りか、DESIGN.md を読めないか、JSON を書けないか、思わぬ誤りで止まった
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { judgeSync } from '../../共通/scripts/shared/確かめる.mjs';
import { StopError, reportStop, writeShaped } from './json-files.mjs';
import { parseFrontMatter, splitFrontMatter, tokensOf, readRuleBlocks } from '../../共通/scripts/design-md-parse.mjs';
import { 直接か } from '../../共通/scripts/shared/動作を選ぶ.mjs';

export { stripComment, parseFrontMatter, splitFrontMatter, tokensOf } from '../../共通/scripts/design-md-parse.mjs';

const RULES = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../共通/scripts/決まり/まとめ.sql/DESIGN.mdの形の確かめ.sql');
// 規則の塊から読む行の頭の語。「決まりの対象」は、あるときだけ持つ
const BLOCK_ROWS = ['出典', '重さ', '確かめる場所', '合格の例', '違反の例', '決まりの対象'];
const DELETED = '(消した規則)';

// DESIGN.md の文から、規則とトークンと合わない点を読む。形の確かめは 共通の 決まり/まとめ.sql/DESIGN.mdの形の確かめ.sql が行い、中止する点があるときは StopError を投げる
export function readDesign(text) {
  // 行の番号を、改行が CRLF のファイルでも同じにする。
  const fileLines = text.split(/\r?\n/);
  const judged = (設計) => {
    const r = judgeSync({ rules: RULES, inputs: { 設計: { 中身: 設計 } } });
    if (r.問題.length > 0) throw new StopError(r.問題[0].終了, r.問題[0].理由, r.問題[0].直し方);
    return r.出す物.合わない点;
  };
  const fm = splitFrontMatter(fileLines);
  if (!fm) return judged({ 頭なし: true });
  let front;
  try {
    front = parseFrontMatter(fm.lines, 2);
  } catch (e) {
    return judged({ 読めない: e.message });
  }
  const { headings, heads, rules: blocks } = readRuleBlocks(fileLines, fm.bodyStart, { rowNames: BLOCK_ROWS, deleted: DELETED });
  // 出典の引用は、規則の一覧に入れない
  const rules = blocks.map(({ quote, ...b }) => b);
  const mismatches = judged({ front, 見出し: headings, 規則の見出し: heads, 規則: rules });
  return { rules: rules.map(({ rows, ...r }) => r), tokens: tokensOf(front), mismatches };
}

function main(argv) {
  try {
    if (argv.length !== 2) throw new StopError(2, 'read-design-md.mjs の引数が 2 つでない', 'node "<SKILL.md があるフォルダ>/scripts/read-design-md.mjs" "<DESIGN.md のパス>" "<書く JSON のパス>" の形で、もう一度実行する。');
    const [design, out] = argv;
    let text;
    try {
      text = fs.readFileSync(design, 'utf8');
    } catch (e) {
      throw new StopError(2, `DESIGN.md ${design} を読めない(${e.code ?? e.message})`, 'そのファイルの権限を確かめてから、もう一度依頼する。');
    }
    const result = readDesign(text);
    writeShaped(out, 'DESIGN.mdの規則の一覧', result, 'step 4-2 の read-design-md.mjs');
    process.stdout.write(JSON.stringify({ 規則の数: result.rules.length, 合わない点の数: result.mismatches.length }) + '\n');
    return 0;
  } catch (e) {
    return reportStop(e, 'read-design-md.mjs');
  }
}

if (直接か(import.meta.url)) process.exitCode = main(process.argv.slice(2));
