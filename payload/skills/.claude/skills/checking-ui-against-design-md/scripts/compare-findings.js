#!/usr/bin/env node
// 目的: 前の回の指摘の一覧の JSON と今の回のまとめた指摘を突き合わせて、直った、範囲の外、直さないと決めた、規則が消えた、新しく出た、残っているに分け、番号を付ける。前の回と今の回の file をプロジェクトのフォルダからの相対パスにそろえ、指摘の鍵の一覧(match_keys。ないときは鍵 1 つ)のどれかが重なる指摘を同じ指摘とする。前の回の 2 件が 1 件にまとまったときは previous_numbers に番号を残し、1 件が 2 件に分かれたときはどちらも残っているとして、2 件目の split_from に前の回の番号を残す。前の回にあって今回ない指摘は、規則が消えた(今の DESIGN.md にない規則。related_rules の規則も見る)、範囲の外(今回照合していないファイルか URL)、直さないと決めた(直さないと決めた箇所の一覧.json の同じファイルの同じ引用に、同じ規則で当たる)、直さないと決めた箇所への別の決まりの指摘(同じファイルの同じ引用で、規則が違う。status と、前に直さないと決めた規則 not_fix_rule と理由 not_fix_reason を付ける)、直ったの順に 1 つに分け、直ったには、ほかの 3 つに当たらない指摘だけを入れる。直した行.json の target が前の回の一覧の JSON と同じときに限り、新しく出た指摘に fixed_line(行の範囲が直した行と 1 行でも重なれば true。file のない画面の指摘は false)を付け、new_on_fixed_lines と new_on_other_lines に番号を分ける。同じときは、前の回の指摘のうち、今回見つからず、範囲の外、直さないと決めた、規則が消えたのどれにも当たらず、fixed_numbers にもない指摘を、「直った」にせず、前の回の番号のまま「残っている」にして not_found_again: true を付ける(照合者が今回見落としただけのことがあるため)
// 引数: --previous "<前の回の一覧の JSON>" --results "<結果のフォルダ>" --out "<突き合わせた結果の JSON>" --design "<DESIGN.md のパス>" [--root "<プロジェクトのフォルダ>"] [--not-fix "<直さないと決めた箇所の一覧.json>"] [--checked "<照合した画面のファイル>"]... [--url "<画面の URL>"]... "<まとめた指摘の JSON>"
// 読むもの: <前の回の一覧の JSON>、<結果のフォルダ> の下の調べ直しの結果.json、<DESIGN.md のパス>、<直さないと決めた箇所の一覧.json>、<まとめた指摘の JSON>、前の回の一覧と同じフォルダか <結果のフォルダ> の 直した行.json(fixing-ui-against-design-md が書く。あるときだけ)
// 書くもの: <突き合わせた結果の JSON>。標準出力に、分けた番号と残りの件数の JSON。止まったときは、標準出力に誤りの 1 行と、標準エラーに「理由: 」「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は正常。2 は呼び出しの誤りか、ファイルを読めない
const fs = require("fs");
const path = require("path");
const { keyOf, readDesign, toRel } = require("./merge-findings.js");
// 止まるときは、前からの標準出力の 1 行に加えて、標準エラーに「理由: 」「ユーザーが次にすること: 」で始まる 2 行を出す(進め役 next.mjs と実行者が、中止の表示に写す)。
const stopWith = (line) => { console.log(line); console.error(`理由: ${line}。`); console.error(`ユーザーが次にすること: 前の回の一覧の json を確かめてから、もう一度依頼する。`); };

function readArray(file) {
  const data = JSON.parse(fs.readFileSync(file, "utf8"));
  if (!Array.isArray(data)) throw new Error(`${file} が指摘の配列でない`);
  return data;
}

function squash(text) {
  // 直さないと決めた箇所の一覧の引用と指摘の quote を、空白の並びによらず比べるため、空白の連なりを 1 つの空白にする。
  return String(text ?? "").replace(/[ \t\r\n]+/g, " ").trim();
}

function samePath(a, b) {
  const x = String(a).split(path.sep).join("/");
  const y = String(b).split(path.sep).join("/");
  // 照合したファイルが絶対パスで、指摘のファイルが相対パスでも合わせるため、片方がもう片方の後ろの部分と一致すれば同じファイルとする。
  return x === y || x.endsWith("/" + y) || y.endsWith("/" + x);
}

// 直さないと決めた箇所の一覧.json(配列。1 件は 指摘の番号、ファイル、行、引用、規則、理由)を読む。ファイルがないときと空のときは 0 件とする。
function readNotFix(file) {
  if (!file || !fs.existsSync(file)) return [];
  const text = fs.readFileSync(file, "utf8");
  if (text.trim() === "") return [];
  const data = JSON.parse(text);
  if (!Array.isArray(data)) throw new Error(`${file} が配列でない`);
  const rows = data.map((e) => ({ file: e.ファイル ? String(e.ファイル) : "", quote: squash(e.引用), rule: String(e.規則 ?? ""), reason: String(e.理由 ?? "") }));
  return rows;
}

// 直した行.json を、前の回の一覧と同じフォルダか結果のフォルダから読む。target が前の回の一覧の JSON と同じものだけを使う。
function readFixedRecord(previousFile, resultsDir, root) {
  const dirs = [...new Set([path.dirname(path.resolve(previousFile)), path.resolve(resultsDir)])];
  for (const d of dirs) {
    const file = path.join(d, "直した行.json");
    if (!fs.existsSync(file)) continue;
    let rec;
    try { rec = JSON.parse(fs.readFileSync(file, "utf8")); } catch { continue; }
    if (!rec || typeof rec.target !== "string" || path.resolve(rec.target) !== path.resolve(previousFile)) continue;
    const files = (Array.isArray(rec.files) ? rec.files : []).map((x) => ({ file: toRel(x.file || x.path || "", root), lines: Array.isArray(x.lines) ? x.lines : [] }));
    return { numbers: new Set(Array.isArray(rec.fixed_numbers) ? rec.fixed_numbers : []), files };
  }
  return null;
}

// 指摘の行の範囲が、直した行の範囲と 1 行でも重なるか。file のない画面の指摘は重ならない。
function onFixedLines(f, record) {
  if (!record || !f.file) return false;
  const end = f.line_end ?? f.line;
  return record.files.some((x) => samePath(x.file, f.file) && x.lines.some(([a, b]) => f.line <= b && a <= end));
}

function maxNumber(resultsDir, previous) {
  // 新しく出た指摘の番号が、どの回の番号とも重ならないようにするため、結果のフォルダの下のすべての回の json の番号の最も大きい数を探す。
  let max = Math.max(0, ...previous.map((f) => f.number || 0));
  const files = [path.join(resultsDir, "指摘の一覧.json")];
  for (const d of fs.existsSync(resultsDir) ? fs.readdirSync(resultsDir) : []) {
    if (/^調べ直し-\d+$/.test(d)) files.push(path.join(resultsDir, d, "調べ直しの結果.json"));
  }
  for (const f of files) {
    if (fs.existsSync(f)) max = Math.max(max, ...readArray(f).map((x) => x.number || 0));
  }
  return max;
}

function keysOf(f) {
  // match_keys を持たない古い一覧も突き合わせるため、match_keys がないときは鍵 1 つの一覧にする。
  return Array.isArray(f.match_keys) && f.match_keys.length > 0 ? f.match_keys : [keyOf(f)];
}

function rulesOf(f) {
  return [{ id: f.rule_id, viewpoint: f.rule_viewpoint }, ...(f.related_rules || []).map((r) => ({ id: r.rule_id, viewpoint: r.rule_viewpoint }))];
}

function reasonGone(f, scope) {
  // 直っていない指摘を「直った」に入れないため、規則が消えた、範囲の外、直さないと決めたの順に見て、どれにも当たらない指摘だけを直ったとする。
  const rules = rulesOf(f);
  if (!rules.some((r) => scope.ruleIds.has(r.id))) return { why: "rule_removed" };
  const inRange = "url" in f ? scope.urls.includes(f.url) : scope.checked.some((c) => samePath(c, f.file));
  // 今回照合していないファイルの指摘は、直ったかが分からないため、範囲の外とする。
  if (!inRange) return { why: "out_of_range" };
  // fixing-ui-against-design-md は、写真の指摘の直さない行の引用を「<url> の <photo_area>」の形で書くため、同じ形の引用を作る。
  const photoQuote = "url" in f && f.photo_area ? squash(`${f.url} の ${f.photo_area}`) : null;
  // 同じファイルの同じ引用(空白の並びを 1 つにそろえて比べる)なら、規則が違っても直さないと決めた箇所に当てる。
  const hit = (r) => (photoQuote ? r.quote === photoQuote : r.quote !== "" && r.file !== "" && samePath(r.file, f.file) && squash(f.quote) === r.quote);
  const sameRule = (row) => rules.some((x) => row.rule === x.id);
  const rows = scope.notFix.filter(hit);
  if (rows.length === 0) return { why: "fixed" };
  const same = rows.find(sameRule);
  if (same) return { why: "not_fix", row: same };
  return { why: "not_fix_other_rule", row: rows[0] };
}

// 直さないと決めた箇所と同じファイルの同じ引用で、規則が違う指摘の status の値。
const OTHER_RULE_STATUS = "直さないと決めた箇所への、別の決まりの指摘";

function compare(previous, current, startNumber, scope) {
  const used = new Set();
  const matched = current.map((g) => {
    const gk = new Set(keysOf(g));
    const p = previous.find((f) => !used.has(f) && keysOf(f).some((k) => gk.has(k)));
    // 前の回の 1 件を、今の回の 2 件に当てないため、当てた指摘を記録する。
    if (p) used.add(p);
    return p || null;
  });
  // 違う規則の指摘を 1 件にまとめるかは回ごとの案で変わるので、鍵が重なる指摘は、1 対 1 で当たらなくても直っていないとする。
  const shares = (f, g) => { const gk = new Set(keysOf(g)); return keysOf(f).some((k) => gk.has(k)); };
  const gone = { fixed: [], out_of_range: [], not_fix: [], not_fix_other_rule: [], rule_removed: [] };
  const notFound = [];
  // 前の回の 2 件が今の回で 1 件にまとまったときは、まとめた指摘に、当たらなかった前の回の番号を残す。
  const absorbed = new Map();
  for (const f of previous) {
    if (used.has(f)) continue;
    const i = current.findIndex((g) => shares(f, g));
    if (i < 0) {
      const { why, row } = reasonGone(f, scope);
      // 直した行の記録が前の回の一覧に当たるときは、直した番号にない指摘を「直った」にせず、前の回の番号のまま残っているにする。
      if (why === "fixed" && scope.record && !scope.record.numbers.has(f.number)) notFound.push(f);
      else if (why === "not_fix_other_rule") gone[why].push({ ...f, status: OTHER_RULE_STATUS, not_fix_rule: row.rule, not_fix_reason: row.reason });
      else gone[why].push(f);
    }
    else absorbed.set(i, [...(absorbed.get(i) || []), f.number]);
  }
  let next = startNumber;
  const remaining = [];
  const added = [];
  current.forEach(({ previous_numbers, split_from, ...f }, i) => {
    const old = matched[i];
    const more = absorbed.has(i) ? { previous_numbers: absorbed.get(i) } : {};
    // 前の回の 1 件が今の回で 2 件に分かれたときの 2 件目は、新しい番号を付けて残っているとし、どの番号から分かれたかを split_from に残す。
    const origin = old ? null : previous.find((p) => shares(p, f));
    const from = f.number;
    if (old) remaining.push({ ...f, ...more, from, number: old.number, status: "残っている" });
    else if (origin) remaining.push({ ...f, ...more, from, number: ++next, split_from: origin.number, status: "残っている" });
    else added.push({ ...f, from, number: ++next, status: "新しく出た", fixed_line: onFixedLines(f, scope.record) });
  });
  // same_place_numbers は今の回のまとめの番号を指すので、付け直した番号に置き換える。
  const renumber = new Map([...remaining, ...added].map((f) => [f.from, f.number]));
  const clean = ({ from, same_place_numbers, ...f }) => {
    const same = (same_place_numbers || []).map((n) => renumber.get(n)).filter((n) => n !== undefined);
    return same.length > 0 ? { ...f, same_place_numbers: same } : f;
  };
  // 見つからなかった指摘は、前の回の項目から、前の回だけの印と番号の対応を除いて残す。
  const kept = notFound.map(({ status, previous_numbers, split_from, same_place_numbers, fixed_line, from, ...f }) => ({ ...f, status: "残っている", not_found_again: true }));
  const newOnes = added.map(clean);
  return { ...gone, remaining: [...remaining.map(clean), ...kept], new: newOnes, new_on_fixed_lines: newOnes.filter((f) => f.fixed_line).map((f) => f.number), new_on_other_lines: newOnes.filter((f) => !f.fixed_line).map((f) => f.number) };
}

function parseArgs(argv) {
  const a = { previous: null, results: null, out: null, current: null, design: null, notFix: null, root: null, checked: [], urls: [] };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--previous") a.previous = argv[++i];
    else if (argv[i] === "--results") a.results = argv[++i];
    else if (argv[i] === "--out") a.out = argv[++i];
    else if (argv[i] === "--design") a.design = argv[++i];
    else if (argv[i] === "--not-fix") a.notFix = argv[++i];
    else if (argv[i] === "--root") a.root = argv[++i];
    else if (argv[i] === "--checked") a.checked.push(argv[++i]);
    else if (argv[i] === "--url") a.urls.push(argv[++i]);
    else a.current = argv[i];
  }
  if (!a.previous || !a.results || !a.out || !a.current || !a.design) throw new Error("--previous、--results、--out、--design と、今の回のまとめた指摘のファイルが要る");
  return a;
}

function main() {
  try {
    const a = parseArgs(process.argv.slice(2));
    const root = a.root ? path.resolve(a.root) : null;
    // 前の回が絶対パスで書いた一覧も今の回と突き合わせられるようにするため、file をプロジェクトのフォルダからの相対パスにそろえる。
    const rel = (list) => list.map((f) => ({ ...f, file: toRel(f.file, root) }));
    // 前の回の一覧の「直さないと決めた箇所への、別の決まりの指摘」は、残る指摘でも直す指摘でもないので、突き合わせの相手にしない。
    const previous = rel(readArray(a.previous).filter((f) => f.status !== OTHER_RULE_STATUS));
    const current = rel(readArray(a.current));
    const scope = { ruleIds: new Set(readDesign(a.design).map((r) => r.id)), checked: a.checked, urls: a.urls, notFix: readNotFix(a.notFix), record: readFixedRecord(a.previous, a.results, root) };
    const r = compare(previous, current, maxNumber(a.results, previous), scope);
    fs.writeFileSync(a.out, JSON.stringify(r, null, 2));
    const nums = (list) => list.map((f) => f.number);
    console.log(JSON.stringify({
      fixed: nums(r.fixed),
      out_of_range: nums(r.out_of_range),
      not_fix: nums(r.not_fix),
      not_fix_other_rule: nums(r.not_fix_other_rule),
      rule_removed: nums(r.rule_removed),
      new: nums(r.new),
      new_on_fixed_lines: r.new_on_fixed_lines,
      new_on_other_lines: r.new_on_other_lines,
      remaining: nums(r.remaining),
      remaining_count: r.remaining.length + r.new.length,
    }));
  } catch (e) {
    stopWith(`呼び出しの誤り: ${e.message}`);
    process.exit(2);
  }
}

if (require.main === module) main();
module.exports = { compare, maxNumber, readNotFix, OTHER_RULE_STATUS };
