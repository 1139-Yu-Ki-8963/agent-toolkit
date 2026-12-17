#!/usr/bin/env node
// 目的: 照合者の返り値の JSON の形(kind が insert の指摘の file がプロジェクトのフォルダの下にあるかと、insert_after が空でないときは、その行が file にちょうど 1 回あるかと、--root があるときは、引用が file の line の行からの行にあるかを含む)と、直し方の案の CSS の変数が CSS の変数の一覧にあるかを検証し、--merged のときは同じ直しの指摘が 2 件ないかも検証する
// 引数: [--root "<プロジェクトのフォルダ>"] [--css-vars "<CSS の変数の一覧の JSON>"] [--merged] [--retried](step 6-6 で、起動し直した照合者の返り値を確かめるときだけ付ける) "<返り値のファイルのパス>"...
// 読むもの: 返り値のファイル、<CSS の変数の一覧の JSON>、kind が insert の指摘の置く先のファイル
// 書くもの: なし(標準エラーに、形の崩れたファイルごとの「<パス>: <欄の場所と理由>。直し方: <直し方>」の行。--retried で形の崩れたファイルがあるときは、標準エラーにさらに「理由: 照合者の返り値が、起動し直しても決めた形と違う(<外れの行を「 / 」で並べた文>)。」と「ユーザーが次にすること: 照合の委任の指示文を確かめてから、もう一度依頼する。」の 2 行。合格のときは、標準出力に「形が合う: <件数> 件」。呼び出しの誤りのときは、標準出力に誤りの 1 行と、標準エラーに「理由: 」「ユーザーが次にすること: 」で始まる 2 行)
// 終了コード: 0 は正常。1 は形の崩れたファイルがある。2 は呼び出しの誤り。3 は形は合い、定義のない CSS の変数を書く案だけがある
const fs = require("fs");
const path = require("path");
// 止まるときは、前からの標準出力の 1 行に加えて、標準エラーに「理由: 」「ユーザーが次にすること: 」で始まる 2 行を出す(手順の進め方 next.mjs と実行者が、中止の表示に写す)。
const stopWith = (line) => { console.log(line); console.error(`理由: ${line}。`); console.error(`ユーザーが次にすること: スキルのフォルダに scripts/check-findings.js があるかと、CSS の変数の一覧を読めるかを確かめてから、もう一度依頼する。`); };

const STRINGS = ["rule_file", "rule_id", "rule_viewpoint", "file", "quote", "rule_quote", "problem", "fix_before", "fix_reason"];
// DESIGN.md の規則を置く 8 つの節の番号の頭の語(## Elevation & Depth の節は Elevation)と、2 桁以上の番号の形だけを、規則の番号として受けるため。
const RULE_ID = /^(Colors|Typography|Layout|Elevation|Shapes|Components|Motion|Accessibility)-\d{2,}$/;
const CHECKED_BY = ["code", "measure", "photo"];
const KINDS = ["replace", "insert"];

function problemOf(item) {
  if (item === null || typeof item !== "object" || Array.isArray(item)) return "指摘がオブジェクトでない";
  for (const k of STRINGS) if (typeof item[k] !== "string") return `${k} が文字列でない`;
  if (!RULE_ID.test(item.rule_id)) return "rule_id が「<番号の頭の語>-<2 桁以上の番号>」の形でない";
  if (!Number.isInteger(item.rule_line) || item.rule_line < 1) return "rule_line が 1 以上の整数でない";
  // 推し量ったファイルの行が決まらない指摘は line を 0 とするため、0 も受ける。
  if (!Number.isInteger(item.line) || item.line < 0) return "line が 0 以上の整数でない";
  if (!Number.isInteger(item.occurrence) || item.occurrence < 1) return "occurrence が 1 以上の整数でない";
  if (typeof item.decision_needed !== "boolean") return "decision_needed が真偽値でない";
  if (!KINDS.includes(item.kind)) return "kind が replace か insert でない";
  if (item.kind === "insert") {
    if (item.file.trim() === "") return "kind が insert の指摘の file が空";
    // 追加する直しは書き換える文を持たないため、fix_before は空の文字列とする。
    if (item.fix_before !== "") return "kind が insert の指摘の fix_before が空の文字列でない";
    if (typeof item.insert_after !== "string") return "kind が insert の指摘の insert_after が文字列でない";
    if (Array.isArray(item.fix_after) ? item.fix_after.some((x) => x.trim() === "") : item.fix_after.trim() === "") return "kind が insert の指摘の fix_after が空";
  }
  if (!Array.isArray(item.checked_by) || item.checked_by.length === 0 || item.checked_by.some((x) => !CHECKED_BY.includes(x))) return "checked_by が code、measure、photo の 1 つ以上の配列でない";
  // 直すスキルは 1 件で 1 か所を直すので、引用の中の 2 つの行に直す前の文がある指摘は、1 か所ずつに分けて返させる。
  const before = item.fix_before.replace(/\r\n/g, "\n").trim();
  if (item.kind === "replace" && before !== "") {
    const quote = item.quote.replace(/\r\n/g, "\n");
    const lines = new Set();
    for (let i = quote.indexOf(before); i >= 0; i = quote.indexOf(before, i + before.length)) lines.add(quote.slice(0, i).split("\n").length);
    if (lines.size > 1) return "quote の中に fix_before が 2 行以上にある。1 か所につき 1 件に分ける";
  }
  if (item.decision_needed) {
    if (!Array.isArray(item.fix_after) || item.fix_after.length < 2 || item.fix_after.some((x) => typeof x !== "string" || x.trim() === "")) return "decision_needed が true なのに fix_after が 2 つ以上の空でない文字列の配列でない";
  } else if (typeof item.fix_after !== "string" || item.fix_after.trim() === "") {
    return "decision_needed が false なのに fix_after が空でない文字列でない";
  }
  // 写真から出した指摘は、画面の指摘なので、url を持つ。
  if ("photo_area" in item && !("url" in item)) return "photo_area を持つ指摘が url を持たない";
  if ("url" in item) {
    if (typeof item.url !== "string" || typeof item.selector !== "string") return "画面の指摘の url か selector が文字列でない";
    // width と photo は、1 つの値でも配列でも受けるため、配列にそろえる。
    const widths = Array.isArray(item.width) ? item.width : [item.width];
    if (widths.length === 0 || widths.some((w) => !Number.isInteger(w))) return "画面の指摘の width が整数か整数の配列でない";
    const photos = Array.isArray(item.photo) ? item.photo : [item.photo];
    if (photos.length === 0 || photos.some((p) => typeof p !== "string")) return "画面の指摘の photo が文字列か文字列の配列でない";
    if (typeof item.file_guessed !== "boolean") return "画面の指摘の file_guessed が真偽値でない";
    if ("photo_area" in item) {
      if (typeof item.photo_area !== "string" || item.photo_area.trim() === "") return "写真の指摘の photo_area が空でない文字列でない";
    // 測った値から出した指摘は、部品のセレクタを鍵に使うため、selector を空にしない。
    } else if (item.selector === "") {
      return "写真の指摘でない画面の指摘の selector が空";
    }
  }
  return null;
}

function squash(text) {
  // 照合者ごとに写した文字列の空白の並びが違っても、同じ文字列とするため、空白の連なりを 1 つの空白にする。
  return String(text ?? "").replace(/[ \t\r\n]+/g, " ").trim();
}

function optionsOf(item) {
  return Array.isArray(item.fix_after) ? item.fix_after : [item.fix_after];
}

function valueKey(option) {
  // セレクタや書き方(CSS か style のオブジェクトか)が違っても、同じ宣言を書く案を同じ案とするため、宣言「名前: 値」を取る。値は、括弧(2 段の入れ子まで)の中のカンマを含めて読み、前後の引用符を除く。「input::placeholder」のようなコロンが続く並びは宣言にしない。
  const re = /(?<![\w-])([A-Za-z][A-Za-z-]*)\s*:\s*['"`]?((?:[^;,'"`{}\n:()]|\((?:[^()]|\([^()]*\))*\))+?)['"`]?\s*(?=[;,}\n]|$)/g;
  // style のオブジェクトの名前(borderRadius)と CSS の名前(border-radius)を同じ組にするため、名前をハイフンの形の小文字にする。
  const pairs = [...String(option ?? "").matchAll(re)].map((m) => `${m[1].replace(/[A-Z]/g, (c) => "-" + c.toLowerCase()).toLowerCase()}:${squash(m[2]).toLowerCase()}`);
  return pairs.length > 0 ? JSON.stringify([...new Set(pairs)].sort()) : null;
}

function optionKey(option) {
  return valueKey(option) ?? squash(option);
}

// 違う規則の案を比べる鍵。属性や要素を持つ案(「<」か「=」がある案)は、宣言が同じでも属性の違いで直る違反が違うので、全文で比べる。
function strictKey(option) {
  return /[<=]/.test(String(option ?? "")) ? squash(option) : optionKey(option);
}

function undefinedVars(option, defined) {
  // 案が変数を加えて使う直しを、定義のない変数としないため、案の中で「--名前:」と定義している名前を集める。
  const own = new Set([...String(option ?? "").matchAll(/(?<![\w-])(--[A-Za-z0-9_-]+)\s*:/g)].map((m) => m[1]));
  const used = new Set([...String(option ?? "").matchAll(/var\(\s*(--[A-Za-z0-9_-]+)/g)].map((m) => m[1]));
  return [...used].filter((v) => !defined.has(v) && !own.has(v));
}

function varProblemOf(item, defined) {
  const options = optionsOf(item);
  for (let k = 0; k < options.length; k++) {
    const u = undefinedVars(options[k], defined);
    if (u.length > 0) return `fix_after の案 ${k + 1} が、定義のない CSS の変数 ${u.join("、")} を書く`;
  }
  return null;
}

function placeKey(f) {
  // 1 つの数で書いた照合者と配列で書いた照合者の指摘を、同じ鍵にするため、幅を小さい順に並べる。
  const widths = (Array.isArray(f.width) ? f.width : [f.width]).slice().sort((a, b) => a - b);
  return JSON.stringify([f.url, widths, f.selector, f.selector ? "" : squash(f.photo_area)]);
}

// 直す前の文がある行。引用と直す前の文のどちらかがもう片方を含むときだけ決まる。
function targetLine(f) {
  const quote = String(f.quote ?? "").replace(/\r\n/g, "\n");
  const before = String(f.fix_before ?? "").replace(/\r\n/g, "\n").trim();
  if (before === "" || !Number.isInteger(f.line)) return null;
  const linesBefore = (text, i) => text.slice(0, i).split("\n").length - 1;
  const inQuote = quote.indexOf(before);
  if (inQuote >= 0) return f.line + linesBefore(quote, inQuote);
  const inBefore = quote.trim() === "" ? -1 : before.indexOf(quote.trim());
  return inBefore >= 0 ? f.line - linesBefore(before, inBefore) : null;
}

// 同じ文を別の行で直す 2 件。1 件にまとめると、片方の行が直らずに残る。
function otherPlace(a, b) {
  const x = targetLine(a);
  const y = targetLine(b);
  // 引用が同じで出現の番号も同じ 2 件は、line の書き違いなので、同じ箇所とする。
  if (squash(a.quote) === squash(b.quote) && a.occurrence === b.occurrence) return false;
  return x !== null && y !== null && x !== y && squash(a.fix_before) === squash(b.fix_before);
}

function sameFix(a, b) {
  if (("url" in a) !== ("url" in b)) return false;
  if (!("url" in a) && otherPlace(a, b)) return false;
  // 案の順と、空白の並びと書き方の違いを、違う直しとしないため、案の鍵を並べ替えた集まりで比べる。
  // 案は、宣言だけでなく全文で比べる(strictKey)。同じオブジェクトを持つだけの違うコードの直しを、同じ直しとしないため。merge-findings.js のまとめ方にそろえる。
  const set = (f) => JSON.stringify(optionsOf(f).map(strictKey).sort());
  if (set(a) !== set(b)) return false;
  if ("url" in a) return placeKey(a) === placeKey(b);
  // 照合者の返り値は line_end を持たないため、line_end がないときは line を行の範囲の終わりとする。
  const end = (f) => (Number.isInteger(f.line_end) ? f.line_end : f.line);
  return a.file === b.file && a.line <= end(b) && b.line <= end(a);
}

function duplicates(findings) {
  const pairs = [];
  for (let i = 0; i < findings.length; i++) {
    for (let j = i + 1; j < findings.length; j++) if (sameFix(findings[i], findings[j])) pairs.push([findings[i].number ?? i + 1, findings[j].number ?? j + 1]);
  }
  return pairs;
}

function readVars(file) {
  const data = JSON.parse(fs.readFileSync(file, "utf8"));
  if (!data || typeof data.vars !== "object" || data.vars === null) throw new Error(`${file} が CSS の変数の一覧の形でない`);
  return new Set(Object.keys(data.vars));
}

function insertProblemOf(item, root) {
  if (item.kind !== "insert") return null;
  const full = path.isAbsolute(item.file) ? item.file : path.join(root || process.cwd(), item.file);
  if (!fs.existsSync(full) || !fs.statSync(full).isFile()) return `kind が insert の指摘の file ${item.file} がない`;
  if (item.insert_after === "") return null;
  // 直しのスキルが、追加する位置を 1 つに決められるようにするため、位置の行が置く先のファイルにちょうど 1 回あるかを数える。
  const hits = fs.readFileSync(full, "utf8").split(/\r?\n/).filter((l) => l === item.insert_after).length;
  return hits === 1 ? null : `insert_after の行が ${item.file} に ${hits} 回ある(1 回であること)`;
}

// 指摘の引用が、そのファイルの line の行から始まる行にあるか。推し量ったファイルの指摘と、引用のない指摘と、kind が insert の指摘は、見ない。一覧の JSON を書く step 8-1 の確かめが、同じ確かめで一覧を止めるので、照合者の返り値の段階で、行の書き違いを直させる
function quoteProblemOf(item, root) {
  if (item.kind === "insert" || !item.file || squash(item.quote) === "" || !(item.line >= 1) || item.file_guessed === true) return null;
  const full = path.isAbsolute(item.file) ? item.file : path.join(root || process.cwd(), item.file);
  if (!fs.existsSync(full) || !fs.statSync(full).isFile()) return null;
  const lines = fs.readFileSync(full, "utf8").split(/\r?\n/);
  const k = String(item.quote).split(/\r?\n/).length;
  if (item.line > lines.length) return `line ${item.line} が ${item.file} の行の数 ${lines.length} を超える。引用の行の番号を直す`;
  return squash(lines.slice(item.line - 1, item.line - 1 + k).join("\n")).includes(squash(item.quote)) ? null : `quote が ${item.file} の ${item.line} 行目からの行にない。line を quote がある行の番号に直す`;
}

function checkFile(file, opts = {}) {
  let data;
  try {
    data = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (e) {
    return { form: fs.existsSync(file) ? "JSON として読めない" : "ファイルがない" };
  }
  if (!Array.isArray(data)) return { form: "指摘の配列でない" };
  for (let i = 0; i < data.length; i++) {
    const p = problemOf(data[i]);
    if (p) return { form: `${i + 1} 件目の ${p}` };
    const ins = insertProblemOf(data[i], opts.root);
    if (ins) return { form: `${i + 1} 件目の ${ins}` };
    const quoted = opts.root ? quoteProblemOf(data[i], opts.root) : null;
    if (quoted) return { form: `${i + 1} 件目の ${quoted}` };
  }
  if (opts.merged) {
    const d = duplicates(data);
    if (d.length > 0) return { form: `同じ直しの指摘が 2 件ある(番号 ${d.map((x) => x.join(" と ")).join("、")})` };
  }
  if (opts.defined) {
    for (let i = 0; i < data.length; i++) {
      const v = varProblemOf(data[i], opts.defined);
      if (v) return { vars: `${i + 1} 件目の ${v}` };
    }
  }
  return {};
}

function parseArgs(argv) {
  const a = { cssVars: null, merged: false, retried: false, root: null, files: [] };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--css-vars") a.cssVars = argv[++i];
    else if (argv[i] === "--merged") a.merged = true;
    else if (argv[i] === "--retried") a.retried = true;
    else if (argv[i] === "--root") a.root = argv[++i];
    else a.files.push(argv[i]);
  }
  if (a.files.length === 0 || (a.cssVars !== null && !a.cssVars)) throw new Error("返り値のファイルのパスが 1 つ以上要る");
  return a;
}

function main() {
  let a;
  let defined = null;
  try {
    a = parseArgs(process.argv.slice(2));
    if (a.cssVars) defined = readVars(a.cssVars);
  } catch (e) {
    stopWith(`呼び出しの誤り: ${e.message}`);
    process.exit(2);
  }
  let broken = 0;
  let varBroken = 0;
  const out = [];
  for (const f of a.files) {
    const r = checkFile(f, { merged: a.merged, defined, root: a.root });
    if (r.form) {
      out.push(`${f}: ${r.form}。直し方: 返り値のファイルのその件の欄を、理由に合わせて直して書き直す`);
      broken++;
    } else if (r.vars) {
      out.push(`${f}: ${r.vars}。直し方: 案の CSS の変数を、CSS の変数の一覧にある名前に直す`);
      varBroken++;
    }
  }
  for (const l of out) console.error(l);
  if (broken > 0) {
    // 起動し直した照合者の返り値も形が崩れたときは、手順の進め方 next.mjs が起動し直しの回数を数え、2 回を超えたときに中止の表示に写す 2 行を出す。
    if (a.retried) {
      console.error(`理由: 照合者の返り値が、起動し直しても決めた形と違う(${out.join(" / ")})。`);
      console.error("ユーザーが次にすること: 照合の委任の指示文を確かめてから、もう一度依頼する。");
    }
    process.exit(1);
  }
  if (varBroken > 0) process.exit(3);
  console.log(`形が合う: ${a.files.length} 件`);
}

if (require.main === module) main();
module.exports = { problemOf, insertProblemOf, checkFile, squash, optionsOf, valueKey, optionKey, strictKey, otherPlace, undefinedVars, varProblemOf, placeKey, sameFix, duplicates };
