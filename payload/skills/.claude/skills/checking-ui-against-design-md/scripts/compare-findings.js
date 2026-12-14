#!/usr/bin/env node
// 目的: 前の回の指摘の一覧の JSON と今の回のまとめた指摘を突き合わせて、直った、範囲の外、直さないと決めた、規則が消えた、新しく出た、残っているに分け、番号を付ける。前の回と今の回の file をプロジェクトのフォルダからの相対パスにそろえ、指摘の鍵の一覧(match_keys。ないときは鍵 1 つ)のどれかが重なる指摘を同じ指摘とする。前の回の 2 件が 1 件にまとまったときは previous_numbers に番号を残し、1 件が 2 件に分かれたときはどちらも残っているとして、2 件目の split_from に前の回の番号を残す。前の回にあって今回ない指摘は、規則が消えた(今の DESIGN.md にない規則。related_rules の規則も見る)、範囲の外(今回照合していないファイルか URL)、直さないと決めた(直さないと決めた箇所の一覧の行に当たる)、直ったの順に 1 つに分け、直ったには、ほかの 3 つに当たらない指摘だけを入れる
// 引数: --previous "<前の回の一覧の JSON>" --results "<結果のフォルダ>" --out "<突き合わせた結果の JSON>" --design "<DESIGN.md のパス>" [--root "<プロジェクトのフォルダ>"] [--not-fix "<直さないと決めた箇所の一覧.md>"] [--checked "<照合した画面のファイル>"]... [--url "<画面の URL>"]... "<まとめた指摘の JSON>"
// 読むもの: <前の回の一覧の JSON>、<結果のフォルダ> の下の調べ直しの結果.json、<DESIGN.md のパス>、<直さないと決めた箇所の一覧.md>、<まとめた指摘の JSON>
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

function readNotFix(file) {
  if (!file || !fs.existsSync(file)) return [];
  const rows = [];
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    // 直さないと決めた箇所の一覧の表の行「| `<引用>` | <規則の観点> | <理由> |」から、引用と規則の観点を取るため。
    const m = line.match(/^\|\s*`(.*)`\s*\|\s*(.+?)\s*\|\s*(.*?)\s*\|\s*$/);
    // 一覧の表の中では「|」を「\|」と書くので、引用を「|」に戻してから比べる。
    if (m) rows.push({ quote: squash(m[1].replace(/\\\|/g, "|")), viewpoint: m[2].trim() });
  }
  return rows;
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
  if (!rules.some((r) => scope.ruleIds.has(r.id))) return "rule_removed";
  const inRange = "url" in f ? scope.urls.includes(f.url) : scope.checked.some((c) => samePath(c, f.file));
  // 今回照合していないファイルの指摘は、直ったかが分からないため、範囲の外とする。
  if (!inRange) return "out_of_range";
  // fixing-ui-against-design-md は、写真の指摘の直さない行の引用を「<url> の <photo_area>」の形で書くため、同じ形の引用を作る。
  const photoQuote = "url" in f && f.photo_area ? squash(`${f.url} の ${f.photo_area}`) : null;
  const hit = (r) => (photoQuote ? r.quote === photoQuote : r.quote !== "" && squash(f.quote).includes(r.quote));
  const sameRule = (row) => rules.some((x) => row.viewpoint === x.viewpoint || row.viewpoint.startsWith(`${x.id}:`));
  if (scope.notFix.some((row) => hit(row) && sameRule(row))) return "not_fix";
  return "fixed";
}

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
  const gone = { fixed: [], out_of_range: [], not_fix: [], rule_removed: [] };
  // 前の回の 2 件が今の回で 1 件にまとまったときは、まとめた指摘に、当たらなかった前の回の番号を残す。
  const absorbed = new Map();
  for (const f of previous) {
    if (used.has(f)) continue;
    const i = current.findIndex((g) => shares(f, g));
    if (i < 0) gone[reasonGone(f, scope)].push(f);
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
    else added.push({ ...f, from, number: ++next, status: "新しく出た" });
  });
  // same_place_numbers は今の回のまとめの番号を指すので、付け直した番号に置き換える。
  const renumber = new Map([...remaining, ...added].map((f) => [f.from, f.number]));
  const clean = ({ from, same_place_numbers, ...f }) => {
    const same = (same_place_numbers || []).map((n) => renumber.get(n)).filter((n) => n !== undefined);
    return same.length > 0 ? { ...f, same_place_numbers: same } : f;
  };
  return { ...gone, remaining: remaining.map(clean), new: added.map(clean) };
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
    const previous = rel(readArray(a.previous));
    const current = rel(readArray(a.current));
    const scope = { ruleIds: new Set(readDesign(a.design).map((r) => r.id)), checked: a.checked, urls: a.urls, notFix: readNotFix(a.notFix) };
    const r = compare(previous, current, maxNumber(a.results, previous), scope);
    fs.writeFileSync(a.out, JSON.stringify(r, null, 2));
    const nums = (list) => list.map((f) => f.number);
    console.log(JSON.stringify({
      fixed: nums(r.fixed),
      out_of_range: nums(r.out_of_range),
      not_fix: nums(r.not_fix),
      rule_removed: nums(r.rule_removed),
      new: nums(r.new),
      remaining: nums(r.remaining),
      remaining_count: r.remaining.length + r.new.length,
    }));
  } catch (e) {
    stopWith(`呼び出しの誤り: ${e.message}`);
    process.exit(2);
  }
}

if (require.main === module) main();
module.exports = { compare, maxNumber, readNotFix };
