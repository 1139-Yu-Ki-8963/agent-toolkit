#!/usr/bin/env node
// 目的: DESIGN.md の、確かめる場所が「コード」か「コードと画面」の規則の違反の例の逆引用符の中のコードから、CSS の書き方と、React の style のオブジェクトの書き方(キャメルケースの名前、引用符で囲んだ値、単位 px のない数)の両方に当たる検索の形を作り、画面のファイルの 1 行ごとに当てる
// 引数: --design "<DESIGN.md のパス>" --out "<書く JSON のパス>" "<画面のファイルのパス>"...
// 読むもの: <DESIGN.md のパス>、画面のファイル
// 書くもの: <書く JSON のパス>(規則の番号、ファイル、行、行の文の組の配列)。止まったときは、標準出力に誤りの 1 行と、標準エラーに「理由: 」「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は正常(当たった箇所が 0 件のときも 0)。2 は呼び出しの誤りか、ファイルを読めない
const fs = require("fs");
const { readDesign } = require("./merge-findings.js");
// 止まるときは、前からの標準出力の 1 行に加えて、標準エラーに「理由: 」「ユーザーが次にすること: 」で始まる 2 行を出す(進め役 next.mjs と実行者が、中止の表示に写す)。
const stopWith = (line) => { console.log(line); console.error(`理由: ${line}。`); console.error(`ユーザーが次にすること: スキルのフォルダに scripts/search-violation-examples.js があるかと、DESIGN.md と画面のファイルを読めるかを確かめてから、もう一度依頼する。`); };

// 違反の例の値の 16 進の色を、どの 16 進の色にも当たる形にするため、16 進の色の語を見分ける。
const HEX = /^#[0-9a-f]{3,8}$/i;

function esc(text) {
  // 違反の例の括弧や点を、正規表現の記号でなく文字として探すため、記号の前に逆スラッシュを足す。
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function valuePattern(value) {
  // CSS の書き方と style のオブジェクトの書き方で、引用符のあるなしが違っても当てるため、語の前後の引用符を除く。
  const tokens = value.trim().split(/\s+/).map((t) => t.replace(/^['"]|['"]$/g, "")).filter((t) => t !== "");
  return tokens.map((t) => {
    // 違反の例の色は例で、画面のファイルに直に書かれた色は別の値のことが多いため、どの 16 進の色にも当てる。
    if (HEX.test(t)) return "#[0-9A-Fa-f]{3,8}\\b";
    // React の style のオブジェクトは単位 px を書かない数(borderRadius: 8)で書くため、px のない数にも当てる。
    if (/^-?\d+(?:\.\d+)?px$/.test(t)) return `${esc(t.slice(0, -2))}(?:px)?`;
    return esc(t);
  // 値の後ろに語の続き(英数字、点、%、ハイフン)が来る行に当てないため(0 が 0.5 に当たらないようにするため)、末尾に否定の先読みを足す。
  }).join("['\"]?\\s+['\"]?") + "(?![\\w.%-])";
}

function patternsOf(bad) {
  const out = [];
  // 逆引用符の外の文は説明なので、逆引用符の中のコードだけを検索の形にする。
  for (const m of String(bad ?? "").matchAll(/`([^`]+)`/g)) {
    const code = m[1];
    const decls = [...code.matchAll(/(?<![\w-])([a-z][a-z-]*)\s*:\s*([^;]+);?/g)];
    if (decls.length === 0) {
      // 空白のあるなしで書き方が分かれても当てるため、空白の連なりを 0 個以上の空白にする。
      out.push(new RegExp(code.trim().split(/\s+/).map(esc).join("\\s*"), "i"));
      continue;
    }
    for (const d of decls) {
      const v = valuePattern(d[2]);
      // React の style のオブジェクトの名前の書き方に当てるため、border-radius を borderRadius のようにキャメルケースにする。
      const camel = d[1].replace(/-([a-z])/g, (_, c) => c.toUpperCase());
      // 名前の前が英数字かハイフンの行(background-color と backgroundColor の中の color)に当てないため、後読みを付ける。
      out.push(new RegExp(`(?<![\\w-])${esc(d[1])}\\s*:\\s*['"\`]?${v}`, "i"));
      if (camel !== d[1]) out.push(new RegExp(`(?<![\\w-])${esc(camel)}\\s*:\\s*['"\`]?${v}`));
    }
  }
  return out;
}

function search(rules, files) {
  // 画面だけで確かめる規則をコードで探さないため、確かめる場所に「コード」を含む規則だけを選ぶ。
  const targets = rules.filter((r) => /コード/.test(r.where)).map((r) => ({ id: r.id, res: patternsOf(r.bad) })).filter((t) => t.res.length > 0);
  const hits = [];
  for (const file of files) {
    fs.readFileSync(file, "utf8").split(/\r?\n/).forEach((text, i) => {
      for (const t of targets) if (t.res.some((re) => re.test(text))) hits.push({ rule_id: t.id, file, line: i + 1, text: text.trim().slice(0, 200) });
    });
  }
  return hits;
}

function parseArgs(argv) {
  const a = { design: null, out: null, files: [] };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--design") a.design = argv[++i];
    else if (argv[i] === "--out") a.out = argv[++i];
    else a.files.push(argv[i]);
  }
  if (!a.design || !a.out || a.files.length === 0) throw new Error("--design、--out と、画面のファイルが 1 つ以上要る");
  return a;
}

function main() {
  try {
    const a = parseArgs(process.argv.slice(2));
    const hits = search(readDesign(a.design), [...new Set(a.files)]);
    fs.writeFileSync(a.out, JSON.stringify(hits, null, 2));
    console.log(`当たった: ${hits.length} 件`);
  } catch (e) {
    stopWith(`呼び出しの誤り: ${e.message}`);
    process.exit(2);
  }
}

if (require.main === module) main();
module.exports = { patternsOf, search };
