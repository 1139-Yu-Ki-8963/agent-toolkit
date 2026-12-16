#!/usr/bin/env node
// 目的: 既にある DESIGN.md の行が、DESIGN.md の下書きに、同じ順で一字一句残っているかを、順を保つ部分列で比べ、残っていない行(消えたか変わった行)を JSON の 1 行で出す
// 引数: "<既にある DESIGN.md のパス>" "<DESIGN.md の下書きのパス>"
// 読むもの: 引数の 2 つのファイル
// 書くもの: 標準出力に JSON の 1 行(existingLines は既にある行の数、missing は残っていない行の、1 から数えた line と text)。呼び出しの誤りのときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 はすべて残っている。1 は消えたか変わった行がある。2 は呼び出しの誤りか、ファイルを読めない
const fs = require("fs");

function splitLines(text) {
  // OS の改行の違いと末尾の空行で違いを出さないため、改行を \n にそろえ、末尾の改行を 1 つ除く。
  return text.replace(/\r\n/g, "\n").replace(/\n$/, "").split("\n");
}

function missingLines(existing, draft) {
  const n = existing.length;
  const m = draft.length;
  // 同じ行が何度も出ても、数と順で比べるため、順を保つ部分列の長さの表を作る。
  const dp = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i][j] = existing[i] === draft[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const missing = [];
  let i = 0;
  let j = 0;
  while (i < n) {
    if (j < m && existing[i] === draft[j]) {
      i++;
      j++;
    // 下書きの行を飛ばしても部分列が短くならないときは、下書きに追加した行として飛ばす。
    } else if (j < m && dp[i][j + 1] >= dp[i + 1][j]) {
      j++;
    } else {
      missing.push({ line: i + 1, text: existing[i] });
      i++;
    }
  }
  return missing;
}

function main() {
  const [existingPath, draftPath, extra] = process.argv.slice(2);
  if (!existingPath || !draftPath || extra !== undefined) {
    console.error("理由: 呼び出しの誤り: 既にある DESIGN.md のパスと DESIGN.md の下書きのパスの 2 つが要る");
    console.error("ユーザーが次にすること: 既にある DESIGN.md と DESIGN.md の下書きのパスがあり、読めるかを確かめてから、もう一度実行する。");
    process.exit(2);
  }
  let existing;
  let draft;
  try {
    existing = splitLines(fs.readFileSync(existingPath, "utf8"));
    draft = splitLines(fs.readFileSync(draftPath, "utf8"));
  } catch (e) {
    console.error(`理由: 呼び出しの誤り: ファイルを読めない: ${e.message.split("\n")[0]}`);
    console.error("ユーザーが次にすること: 既にある DESIGN.md と DESIGN.md の下書きのパスがあり、読めるかを確かめてから、もう一度実行する。");
    process.exit(2);
  }
  const missing = missingLines(existing, draft);
  console.log(JSON.stringify({ existingLines: existing.length, missing }));
  process.exit(missing.length === 0 ? 0 : 1);
}

if (require.main === module) main();
module.exports = { splitLines, missingLines };
