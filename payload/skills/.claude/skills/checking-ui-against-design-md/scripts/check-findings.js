#!/usr/bin/env node
// 目的: レビュアーの返り値の JSON(「判定」の配列と「指摘」の配列を持つオブジェクト)の形(判定ごとの答えの値と理由と、「当たる」のときだけ指摘の欄を持つこと、--bundles があるときは、挙げた行のすべてに答えがあり、挙げた行にない行に答えていないこと、変更の組の 2 件目からの変更の before がファイルにあること、直したあとの見た目を持つこと、前の文を消すだけの直しの後の文が空の文字列でよいことを含む。指摘だけの配列は前の形として読む)(kind が insert の指摘の file がプロジェクトのフォルダの下にあるかと、insert_after が空でないときは、その行が file にちょうど 1 回あるかと、--root があるときは、引用が file の line の行からの行にあるかを含む)と、直し方の案の CSS の変数が CSS の変数の一覧にあるかを検証し、--merged のときは同じ直しの指摘が 2 件ないかも検証する。欄の有無、型、空、決まった値は、形のファイルで確かめ、このスクリプトは、欄どうしの関係と、ファイルの中身との食い違いを確かめる。--retried を付けた回に残る、CSS の変数の一覧にない変数を書く案は、あとの merge-findings.js が外す
// 引数: [--root "<プロジェクトのフォルダ>"] [--css-vars "<CSS の変数の一覧の JSON>"] [--bundles "<突き合わせの束の一覧の JSON>"](返り値のファイルの名前「<束の番号>-<レビュアーの番号>.json」の束の挙げた行のすべてに答えがあるかを確かめる) [--merged] [--retried](step 6-6 で、起動し直したレビュアーの返り値を確かめるときだけ付ける) "<返り値のファイルのパス>"...
// 読むもの: 返り値のファイル、<CSS の変数の一覧の JSON>、<突き合わせの束の一覧の JSON>、references/ の形のファイル(レビュアーの返り値.schema.json、まとめた指摘.schema.json、CSSの変数.schema.json、照合の束の一覧.schema.json)、変更の組の before が指すファイル、kind が insert の指摘の置く先のファイル
// 書くもの: なし(標準エラーに、形の崩れたファイルごとの「<パス>: <欄の場所と理由>。直し方: <直し方>」の行。--retried で形の崩れたファイルがあるときは、標準エラーにさらに「理由: レビュアーの返り値が、起動し直しても決めた形と違う(<外れの行を「 / 」で並べた文>)。」と「ユーザーが次にすること: 突き合わせの委任の指示文を確かめてから、もう一度依頼する。」の 2 行。合格のときは、標準出力に「形が合う: <件数> 件」。呼び出しの誤りのときは、標準出力に誤りの 1 行と、標準エラーに「理由: 」「ユーザーが次にすること: 」で始まる 2 行)
// 終了コード: 0 は正常。1 は形の崩れたファイルがある。2 は呼び出しの誤りか、CSS の変数の一覧か突き合わせの束の一覧を読めないか形に合わない。5 は形は合い、定義のない CSS の変数を書く案だけがある
const fs = require("fs");
const path = require("path");

// レビュアーの返り値とまとめた指摘の形(欄の有無、型、空、決まった値)は、references/ の形のファイルで確かめる。このファイルの確かめは、欄どうしの関係と、ファイルの中身との照らし合わせだけを持つ。
const { StopError, shapeProblems, joinProblems, readShaped, reportStopOnBoth } = require("./json-files.mjs");

// 直し方の案の数。決めてもらう指摘は fix_after の配列の長さ、ほかは 1。
const optionCount = (item) => (Array.isArray(item.fix_after) ? item.fix_after.length : 1);

// 変更の組の 2 件目からの変更(other_changes)と、直したあとの見た目(after_look)が、案の数に合うか。after_look は案ごとの文、other_changes は案ごとの変更の配列を持つ(変更が 1 件もない案は空の配列)。どちらも、ないときは受け付ける(ある返り値では、指摘ごとに after_look を要求する lookRequiredOf が別に見る)。
function lookProblemOf(item) {
  const n = optionCount(item);
  if ("after_look" in item && (Array.isArray(item.after_look) !== Array.isArray(item.fix_after) || (Array.isArray(item.after_look) ? item.after_look.length : 1) !== n)) return "after_look が、fix_after と同じ数の空でない文の並び(案が 1 つのときは空でない 1 文)でない";
  if ("other_changes" in item && item.other_changes.length !== n) return "other_changes が、案の数と同じ数の変更の配列を持つ配列でない";
  return null;
}

// 突き合わせる人が返す指摘は、直したあとの見た目を、案ごとに必ず持つ。
function lookRequiredOf(item) {
  return "after_look" in item ? null : "after_look(直したあとの見た目)がない";
}

// 2 件目からの変更の before が、そのファイルに occurrence 番目まであるか。プロジェクトのフォルダ(root)を渡したときだけ見る。
function changeProblemOf(item, root) {
  if (!Array.isArray(item.other_changes)) return null;
  for (const g of item.other_changes) {
    for (const c of g) {
      const full = path.isAbsolute(c.file) ? c.file : path.join(root || process.cwd(), c.file);
      if (!fs.existsSync(full) || !fs.statSync(full).isFile()) return `other_changes の変更の file ${c.file} がない`;
      // 改行が CRLF のファイルでも、同じ文字列として比べるため、LF にそろえる。
      const text = fs.readFileSync(full, "utf8").replace(/\r\n/g, "\n");
      // 改行が CRLF のファイルでも、同じ文字列として比べるため、LF にそろえる。
      const before = c.before.replace(/\r\n/g, "\n");
      let count = 0;
      for (let i = text.indexOf(before); i >= 0; i = text.indexOf(before, i + before.length)) count++;
      if (count < (c.occurrence ?? 1)) return `other_changes の変更の before が ${c.file} に ${c.occurrence ?? 1} 回目まである必要があるのに ${count} 回しかない。before をファイルの文字の並びのとおりに直す`;
    }
  }
  return null;
}

// 指摘 1 件の、欄どうしの関係。形のファイルで確かめたあとの指摘を渡す。
function problemOf(item) {
  if (item.kind === "insert") {
    if (item.file.trim() === "") return "kind が insert の指摘の file が空";
    // 追加する直しは書き換える文を持たないため、fix_before は空の文字列とする。
    if (item.fix_before !== "") return "kind が insert の指摘の fix_before が空の文字列でない";
    if (typeof item.insert_after !== "string") return "kind が insert の指摘の insert_after が文字列でない";
    if (optionsOf(item).some((x) => x.trim() === "")) return "kind が insert の指摘の fix_after が空";
  }
  // 直すスキルは 1 件で 1 か所を直すので、引用の中の 2 つの行に直す前の文がある指摘は、1 か所ずつに分けて返させる。
  const before = item.fix_before.replace(/\r\n/g, "\n").trim();
  if (item.kind === "replace" && before !== "") {
    // 改行が CRLF のファイルでも、同じ文字列として比べるため、LF にそろえる。
    const quote = item.quote.replace(/\r\n/g, "\n");
    const lines = new Set();
    for (let i = quote.indexOf(before); i >= 0; i = quote.indexOf(before, i + before.length)) lines.add(quote.slice(0, i).split("\n").length);
    if (lines.size > 1) return "quote の中に fix_before が 2 行以上にある。1 か所につき 1 件に分ける";
  }
  // 行を消すだけの直しは、後の文を空の文字列にできる(消した行の代わりの指定が別のファイルにあるときは、変更の組の 2 件目からに書く)。追加する直し(insert)は、追加する CSS が空でない。
  const emptyOk = item.kind === "replace" && item.fix_before.trim() !== "";
  const emptyAfter = (x) => x.trim() === "" && !emptyOk;
  if (item.decision_needed) {
    if (!Array.isArray(item.fix_after) || item.fix_after.some(emptyAfter)) return "decision_needed が true なのに fix_after が 2 つ以上の文字列の配列でない(空の文字列は、前の文を消すだけの replace の直しだけ)";
  } else if (Array.isArray(item.fix_after) || emptyAfter(item.fix_after)) {
    return "decision_needed が false なのに fix_after が文字列でない(空の文字列は、前の文を消すだけの replace の直しだけ)";
  }
  const lookBad = lookProblemOf(item);
  if (lookBad) return lookBad;
  // 写真から出した指摘は、画面の指摘なので、url を持つ。
  if ("photo_area" in item && !("url" in item)) return "photo_area を持つ指摘が url を持たない";
  // 画面の指摘は、測った画面の 5 つの欄をそろえて持つ。
  if ("url" in item) {
    const lack = ["selector", "width", "photo", "file_guessed"].filter((k) => !(k in item));
    if (lack.length > 0) return `画面の指摘の ${lack.join("、")} がない`;
    // 測った値から出した指摘は、部品のセレクタを鍵に使うため、selector を空にしない。
    if (!("photo_area" in item) && item.selector === "") return "写真の指摘でない画面の指摘の selector が空";
  }
  return null;
}

function squash(text) {
  // レビュアーごとに写した文字列の空白の並びが違っても、同じ文字列とするため、空白の連なりを 1 つの空白にする。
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
  // 書いた順だけが違う同じ宣言の集まりを、同じ鍵にするため、並べ替える。
  return pairs.length > 0 ? JSON.stringify([...new Set(pairs)].sort()) : null;
}

function optionKey(option) {
  return valueKey(option) ?? squash(option);
}

// 違う規則の案を比べる鍵。属性や要素を持つ案(「<」か「=」がある案)は、宣言が同じでも属性の違いで直る違反が違うので、全文で比べる。
function strictKey(option) {
  // JSX か HTML のタグか代入を持つ案は、宣言だけを比べると違うコードを同じとするので、全文で比べる。
  return /[<=]/.test(String(option ?? "")) ? squash(option) : optionKey(option);
}

function undefinedVars(option, defined) {
  // 案が変数を加えて使う直しを、定義のない変数としないため、案の中で「--名前:」と定義している名前を集める。
  const own = new Set([...String(option ?? "").matchAll(/(?<![\w-])(--[A-Za-z0-9_-]+)\s*:/g)].map((m) => m[1]));
  // 案が使う CSS の変数の名前だけを取り出すため、var( のあとの名前を読む。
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
  // 1 つの数で書いたレビュアーと配列で書いたレビュアーの指摘を、同じ鍵にするため、幅を小さい順に並べる。
  const widths = (Array.isArray(f.width) ? f.width : [f.width]).slice().sort((a, b) => a - b);
  return JSON.stringify([f.url, widths, f.selector, f.selector ? "" : squash(f.photo_area)]);
}

// 直す前の文がある行。引用と直す前の文のどちらかがもう片方を含むときだけ決まる。
function targetLine(f) {
  // 改行が CRLF のファイルでも、同じ文字列として比べるため、LF にそろえる。
  const quote = String(f.quote ?? "").replace(/\r\n/g, "\n");
  // 改行が CRLF のファイルでも、同じ文字列として比べるため、LF にそろえる。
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
  // レビュアーの返り値は line_end を持たないため、line_end がないときは line を行の範囲の終わりとする。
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
  return new Set(Object.keys(readShaped(file, "CSSの変数", "step 5-4 の list-css-vars.js").vars));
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

// 指摘の引用が、そのファイルの line の行から始まる行にあるか。推し量ったファイルの指摘と、引用のない指摘と、kind が insert の指摘は、見ない。一覧の JSON を書く step 8-1 の確かめが、同じ確かめで一覧を止めるので、レビュアーの返り値の段階で、行の書き違いを直させる
function quoteProblemOf(item, root) {
  if (item.kind === "insert" || !item.file || squash(item.quote) === "" || !(item.line >= 1) || item.file_guessed === true) return null;
  const full = path.isAbsolute(item.file) ? item.file : path.join(root || process.cwd(), item.file);
  if (!fs.existsSync(full) || !fs.statSync(full).isFile()) return null;
  // 改行の種類によらず同じ行の番号になるように、CRLF と LF の両方で分ける。
  const lines = fs.readFileSync(full, "utf8").split(/\r?\n/);
  // 改行の種類によらず同じ行の番号になるように、CRLF と LF の両方で分ける。
  const k = String(item.quote).split(/\r?\n/).length;
  if (item.line > lines.length) return `line ${item.line} が ${item.file} の行の数 ${lines.length} を超える。引用の行の番号を直す`;
  return squash(lines.slice(item.line - 1, item.line - 1 + k).join("\n")).includes(squash(item.quote)) ? null : `quote が ${item.file} の ${item.line} 行目からの行にない。line を quote がある行の番号に直す`;
}

// 挙げた行の 1 件を指す鍵。同じ行に 2 つの規則が当たったときも、規則ごとに答えを持つため、規則の番号を入れる。ファイルの区切りは「/」にそろえる。
const VERDICTS = ["当たる", "当たらない", "決まらない"];
function hitKey(ruleId, file, line) {
  // Windows の区切り(\)のパスも、/ の区切りにそろえて出すため。
  return JSON.stringify([String(ruleId), String(file).split(path.sep).join("/"), Number(line)]);
}

// 突き合わせの束の一覧(make-bundles.mjs が書く)から、束の番号ごとの、挙げた行の鍵の集まりを作る。
function expectedFromBundles(bundles) {
  const out = new Map();
  for (const b of bundles) out.set(b.number, new Set(b.hits.map((h) => hitKey(h.rule_id, h.file, h.line))));
  return out;
}

// 返り値の中身が形のファイルに合わない点の一覧。指摘だけの配列(前の形)は、判定が 0 件の返り値として確かめ、場所を配列の中の場所(「/0/quote」)に戻す。
function returnProblems(data) {
  if (!Array.isArray(data)) return shapeProblems("レビュアーの返り値", data);
  return shapeProblems("レビュアーの返り値", { 判定: [], 指摘: data }).map((l) => l.replace(/^\/指摘(?=\/)/, "")); // 書いた人が見る配列には、包むために付けた「/指摘」がないため
}

// 形のファイルに合う返り値の中身を、判定の配列と指摘の配列にする。返り値は {"判定": [...], "指摘": [...]}。判定の「当たる」の件が持つ指摘(finding)は、「指摘」の配列の指摘と同じに扱い、挙げた行の鍵を hit_key に付ける。指摘だけの配列(前の形)は、判定を持たない返り値として読む。
function readReturn(data) {
  if (Array.isArray(data)) return { judgments: [], findings: data, legacy: true };
  const judgments = data["判定"];
  const findings = [];
  for (const j of judgments) if (j.verdict === "当たる" && j.finding) findings.push({ ...j.finding, hit_key: hitKey(j.rule_id, j.file, j.line) });
  findings.push(...data["指摘"]);
  return { judgments, findings, legacy: false };
}

// 判定 1 件の、答えと指摘の欄の関係。「当たる」のときだけ指摘の欄(finding)を持つ。
function judgmentProblemOf(j) {
  if (j.verdict === "当たる") return j.finding ? null : "verdict が「当たる」なのに finding(今の指摘の欄)がない";
  return "finding" in j ? "verdict が「当たる」でないのに finding がある(指摘の欄を返すのは「当たる」のときだけ)" : null;
}

function checkFile(file, opts = {}) {
  let data;
  try {
    data = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (e) {
    return { form: fs.existsSync(file) ? "JSON として読めない" : "ファイルがない" };
  }
  // 形の外れは、直し方の文を外れごとに持つので、1 行に並べて返す。
  const shape = opts.merged ? shapeProblems("まとめた指摘", data) : returnProblems(data);
  if (shape.length > 0) return { shape: joinProblems(shape) };
  const ret = readReturn(data);
  // 挙げた行があるときは、答えの形と、全件に答えがあるかを見る。
  const expected = opts.expectedFor ? opts.expectedFor(file) : null;
  if (expected && ret.legacy && expected.size > 0) return { form: "返り値が、配列「判定」と配列「指摘」を持つオブジェクトでない(挙げた行があるのに、判定を持たない)" };
  for (let i = 0; i < ret.judgments.length; i++) {
    const p = judgmentProblemOf(ret.judgments[i]);
    if (p) return { form: `判定 ${i + 1} 件目の ${p}` };
  }
  if (expected) {
    const answered = new Set(ret.judgments.map((j) => hitKey(j.rule_id, j.file, j.line)));
    const missing = [...expected].filter((k) => !answered.has(k));
    if (missing.length > 0) {
      const shown = missing.slice(0, 3).map((k) => { const [r, f, l] = JSON.parse(k); return `${r} ${f}:${l}`; });
      return { form: `挙げた行 ${expected.size} 件のうち ${missing.length} 件に答えがない(${shown.join("、")}${missing.length > 3 ? " ほか" : ""})。挙げた行の 1 件ずつに「当たる」「当たらない」「決まらない」の判定を返す` };
    }
    const unknown = [...answered].filter((k) => !expected.has(k));
    if (unknown.length > 0) {
      const [r, f, l] = JSON.parse(unknown[0]);
      return { form: `挙げた行にない ${r} ${f}:${l} に答えている。挙げた行の規則の番号、ファイル、行をそのまま写す` };
    }
  }
  const data2 = ret.findings;
  for (let i = 0; i < data2.length; i++) {
    const p = problemOf(data2[i]) || (opts.requireLook ?? !ret.legacy ? lookRequiredOf(data2[i]) : null);
    if (p) return { form: `${i + 1} 件目の ${p}` };
    const ins = insertProblemOf(data2[i], opts.root);
    if (ins) return { form: `${i + 1} 件目の ${ins}` };
    const chg = changeProblemOf(data2[i], opts.root);
    if (chg) return { form: `${i + 1} 件目の ${chg}` };
    const quoted = opts.root ? quoteProblemOf(data2[i], opts.root) : null;
    if (quoted) return { form: `${i + 1} 件目の ${quoted}` };
  }
  data = data2;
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
  const a = { cssVars: null, merged: false, retried: false, root: null, bundles: null, files: [] };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--css-vars") a.cssVars = argv[++i];
    else if (argv[i] === "--bundles") a.bundles = argv[++i];
    else if (argv[i] === "--merged") a.merged = true;
    else if (argv[i] === "--retried") a.retried = true;
    else if (argv[i] === "--root") a.root = argv[++i];
    else a.files.push(argv[i]);
  }
  if (a.files.length === 0 || (a.cssVars !== null && !a.cssVars) || (a.bundles !== null && !a.bundles)) throw new StopError(2, "呼び出しの誤り: 返り値のファイルのパスが 1 つ以上要る", 'node "<SKILL.md があるフォルダ>/scripts/check-findings.js" のあとに、返り値のファイルのパスを 1 つ以上と、値を持つ引数を渡して、もう一度実行する。');
  return a;
}

function check() {
  let defined = null;
  let expectedFor = null;
  const a = parseArgs(process.argv.slice(2));
  if (a.cssVars) defined = readVars(a.cssVars);
  if (a.bundles) {
    const expected = expectedFromBundles(readShaped(a.bundles, "照合の束の一覧", "step 5-5 の make-bundles.mjs"));
    // 返り値の中身は束の番号を持たないため、ファイルの名前「<束の番号>-<レビュアーの番号>.json」から、挙げた行の束を決める
    expectedFor = (file) => { const m = path.basename(file).match(/^(\d+)-\d+\.json$/); return m && expected.has(Number(m[1])) ? expected.get(Number(m[1])) : null; };
  }
  let broken = 0;
  let varBroken = 0;
  const out = [];
  for (const f of a.files) {
    const r = checkFile(f, { merged: a.merged, defined, root: a.root, expectedFor });
    if (r.shape) {
      out.push(`${f}: ${r.shape}`);
      broken++;
    } else if (r.form) {
      out.push(`${f}: ${r.form}。直し方: 返り値のファイルのその件の欄を、理由に合わせて直して書き直す`);
      broken++;
    } else if (r.vars) {
      out.push(`${f}: ${r.vars}。直し方: 案の CSS の変数を、CSS の変数の一覧にある名前に直す`);
      varBroken++;
    }
  }
  for (const l of out) console.error(l);
  if (broken > 0) {
    // 起動し直したレビュアーの返り値も形が崩れたときは、手順の進め方 next.mjs が起動し直しの回数を数え、2 回を超えたときに中止の表示に写す 2 行を出す。
    if (a.retried) {
      console.error(`理由: レビュアーの返り値が、起動し直しても決めた形と違う(${out.join(" / ")})。`);
      console.error("ユーザーが次にすること: 突き合わせの委任の指示文を確かめてから、もう一度依頼する。");
    }
    return 1;
  }
  if (varBroken > 0) return 5;
  console.log(`形が合う: ${a.files.length} 件`);
  return 0;
}

function main() {
  try {
    process.exitCode = check();
  } catch (e) {
    process.exitCode = reportStopOnBoth(e, "check-findings.js");
  }
}

if (require.main === module) main();
module.exports = { problemOf, lookProblemOf, changeProblemOf, returnProblems, readReturn, judgmentProblemOf, hitKey, expectedFromBundles, VERDICTS, insertProblemOf, checkFile, squash, optionsOf, valueKey, optionKey, strictKey, otherPlace, undefinedVars, varProblemOf, placeKey, sameFix, duplicates };
