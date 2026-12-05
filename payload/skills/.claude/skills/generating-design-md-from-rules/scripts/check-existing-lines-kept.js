#!/usr/bin/env node
// 既にある DESIGN.md の行が、DESIGN.md の下書きに、同じ順で一字一句残っているかを確かめる(step 4-14)。
// 終了コード 0 すべて残っている、1 消えたか変わった行がある、2 呼び出しの誤り。
const fs = require("fs");

function splitLines(text) {
  return text.replace(/\r\n/g, "\n").replace(/\n$/, "").split("\n");
}

function missingLines(existing, draft) {
  const n = existing.length;
  const m = draft.length;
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
    console.log("呼び出しの誤り: 既にある DESIGN.md のパスと DESIGN.md の下書きのパスの 2 つが要る");
    process.exit(2);
  }
  let existing;
  let draft;
  try {
    existing = splitLines(fs.readFileSync(existingPath, "utf8"));
    draft = splitLines(fs.readFileSync(draftPath, "utf8"));
  } catch (e) {
    console.log(`呼び出しの誤り: ファイルを読めない: ${e.message.split("\n")[0]}`);
    process.exit(2);
  }
  const missing = missingLines(existing, draft);
  console.log(JSON.stringify({ existingLines: existing.length, missing }));
  process.exit(missing.length === 0 ? 0 : 1);
}

if (require.main === module) main();
module.exports = { splitLines, missingLines };
