#!/usr/bin/env node
// 目的: レビュアー 2 人の指摘(返り値の「判定」の「当たる」の指摘と、「指摘」の指摘)をまとめ、single(1 人だけが指摘なら true)と、split(1 人だけが指摘し、もう 1 人が同じ挙げた行を「当たらない」と答えたなら true。もう 1 人が同じ箇所を別の規則で指摘していても true。もう 1 人が、同じ規則の重なる箇所も指摘しているときは除く。split_yes と split_no に両方の理由を持ち、2 つ以上の規則をまとめた指摘は、理由の頭に「<規則の番号>: 」を付ける)と、案ごとの直したあとの見た目(after_look)と変更の組の 2 件目からの変更(other_changes)と、「決まらない」と答えられ「当たる」と答えた人がいない行(決まらなかった箇所)と、重さと規則の行の番号と通し番号を付け、重さごとと DESIGN.md の節ごとの件数を数える。まとめ方は次のとおり。渡したパスの重なりを除いて読み、今の DESIGN.md にない規則の番号(「(消した規則)」の番号を含む)の指摘を外して、外した件数を excluded に出す。file をプロジェクトのフォルダからの相対パスにそろえ、CSS の変数の一覧にない変数を書く案を外し、同じ規則の指摘のうち、ファイルの行の範囲が重なる指摘と、同じオブジェクト(同じ変数や同じ要素の style)に宣言を追加する指摘と、画面で同じ要素をセレクタの違いだけで指す指摘を 1 件にまとめて案を合わせ、同じ規則の指摘のうち、どちらも同じ class の囲みを作るだけの直しで、両方を直すと同じ class の囲みが入れ子になる指摘も 1 件にまとめて、広い範囲を囲む方の案と行の範囲だけを残し、違う規則の指摘は、同じ箇所で共通する案があるときだけ、共通する案だけを残して 1 件にまとめる(related_rules)。案の各行の字下げは、fix_before の 1 行目の字下げにそろえる。案は、空白の並びか、名前と値の組(`color: var(--x)` のような)が同じものを 1 つにし、案を合わせたときは、理由の文を案の数に合わせる。同じ箇所に違う直しのほかの指摘があるときは、互いの番号を same_place_numbers に書く。案が 1 つも残らない指摘は、外した指摘の JSON に書き、その件数を dropped に出す
// 引数: --design "<DESIGN.md のパス>" --out "<まとめた指摘の JSON>" [--root "<プロジェクトのフォルダ>"] [--css-vars "<CSS の変数の一覧の JSON>"] [--dropped "<外した指摘の JSON>"] [--scope "<部品の規則の対象の JSON>"] [--out-of-scope "<対象の外の指摘の JSON>"] [--undecided "<決まらなかった箇所の JSON>"] "<レビュアーの返り値のファイルのパス>"...
// 読むもの: <DESIGN.md のパス>、<CSS の変数の一覧の JSON>、<部品の規則の対象の JSON>(make-bundles.mjs が書く。部品の規則の指摘のうち、規則の対象の要素の行の範囲と重ならないコードの指摘を、対象の外の指摘に分ける)、レビュアーの返り値のファイル、案の上限の値の根拠(limit_evidence)が指すファイル、references/ の形のファイル(レビュアーの返り値.schema.json、CSSの変数.schema.json、部品の規則の対象.schema.json、まとめた指摘.schema.json、外した指摘.schema.json、対象の外の指摘.schema.json、決まらなかった箇所.schema.json)
// 書くもの: <まとめた指摘の JSON>、<外した指摘の JSON>、<対象の外の指摘の JSON>(--scope を付けたとき)、<決まらなかった箇所の JSON>(--undecided を付けたとき。「決まらない」と答えられ「当たる」と答えた人がいない行の配列)。標準出力に件数の JSON({total, excluded, dropped, out_of_scope(--scope を付けたときだけ), undecided(--undecided を付けたときだけ。決まらなかった箇所の件数), by_weight, by_section})。止まったときは、標準出力に誤りの 1 行と、標準エラーに「理由: 」「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は正常。2 は呼び出しの誤りか、ファイルを読めないか書けないか、読むファイルかまとめた指摘が形に合わない
const スキル = require('../../共通/scripts/スキル.js');
const fs = require("fs");
const path = require("path");
require('../../共通/scripts/スキル.js').needSql(); // require() で ESM を読めない版の Node.js では、理由を出して止まる
const { StopError, readShaped, writeShaped, shapeProblems, joinProblems, reportStopOnBoth } = require("./json-files.mjs");
const { judgeSync, 字を替える } = require("../../共通/scripts/shared/確かめる.mjs");
// 決まり 共通/scripts/決まり/<name>.sql を流し、出す物「結果」を返す。守る は、NUL と片方だけのサロゲートを元の字のまま判定して返す入力の名前
const askShared = (name, inputs, 守る) => judgeSync({ rules: path.join(__dirname, "..", "..", "共通", "scripts", "決まり", `まとめ.sql/${name}.sql`), inputs, 守る }).出す物.結果;
// 前の文と後の文の対ごとに、囲みの差 {足, 入れ子, だけ} を返す
const wrapperDiffs = (...pairs) => askShared("囲みの差", { 対: { 中身: pairs.map(([b, a]) => ({ b, a })) } });
// 指摘を重さの重い順に並べるため、重さの並びを決める。
const WEIGHT_ORDER = ["直す", "できれば直す"];
// 同じ重さの指摘を DESIGN.md の節の順に並べるため、規則を置く 8 つの節の番号の頭の語を、DESIGN.md の形の順に並べる。
const SECTIONS = ["Colors", "Typography", "Layout", "Elevation", "Shapes", "Motion", "Components", "Accessibility"];

// 改行が CRLF のファイルでも、同じ文字列として比べるため、LF にそろえる。
const lf = (text) => String(text ?? "").replace(/\r\n?/g, "\n");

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

// 案ごとの定義のない変数を references/まとめ.sql/定義のない変数.sql で見つける。NUL は SQL の字の終わりになり、片方だけのサロゲートは別の字になる。変数の名前は ASCII だけなので、どちらも名前と空白に当たらない字に替えて渡す。
function undefinedVars(options, defined) {
  const sent = (text) => text.replace(/[\0\uD800-\uDFFF]/g, "\uFFFD");
  const inputs = { 案: { 中身: Array.from(options, (o) => sent(String(o ?? ""))) }, 定義: { 中身: [...defined].map((n) => sent(String(n))) } };
  return judgeSync({ rules: path.join(__dirname, "..", "references", "まとめ.sql/定義のない変数.sql"), inputs }).出す物.結果;
}

function placeKey(f) {
  // 1 つの数で書いたレビュアーと配列で書いたレビュアーの指摘を、同じ鍵にするため、幅を小さい順に並べる。
  const widths = (Array.isArray(f.width) ? f.width : [f.width]).slice().sort((a, b) => a - b);
  return JSON.stringify([f.url, widths, f.selector, f.selector ? "" : squash(f.photo_area)]);
}

// 直す前の文がある行。引用と直す前の文のどちらかがもう片方を含むときだけ決まる。
function targetLine(f) {
  const quote = lf(f.quote);
  const before = lf(f.fix_before).trim();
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

// 同じ箇所の同じ直しの 2 件を references/まとめ.sql/同じ直し.sql で見つけ、組ごとの「<番号> と <番号>」の配列を返す。案の順と書き方の違いを違う直しとしないため、案の鍵(strictKey)を並べ替えた集まりを渡す。
function duplicates(findings) {
  const 指摘 = findings.map((f) => ({ number: f.number, 画面: "url" in f, 案: JSON.stringify(optionsOf(f).map(strictKey).sort()), 場所: "url" in f ? placeKey(f) : null, file: f.file, line: f.line, end: Number.isInteger(f.line_end) ? f.line_end : f.line, occurrence: f.occurrence, 引用: squash(f.quote), 前: squash(f.fix_before), 行: targetLine(f) }));
  return judgeSync({ rules: path.join(__dirname, "..", "references", "まとめ.sql/同じ直し.sql"), inputs: { 指摘: { 中身: 指摘 } } }).問題.map((p) => p.理由);
}

// 挙げた行の 1 件を指す鍵。同じ行に 2 つの規則が当たったときも、規則ごとに答えを持つため、規則の番号を入れる。ファイルの区切りは「/」にそろえる。
function hitKey(ruleId, file, line) {
  // Windows の区切り(\)のパスも、/ の区切りにそろえて出すため。
  return JSON.stringify([String(ruleId), String(file).split(path.sep).join("/"), Number(line)]);
}

// 返り値の中身が形のファイルに合わない点の一覧。指摘だけの配列は、何を足せばよいかが分かる 1 つの点にする。
function returnProblems(data) {
  if (Array.isArray(data)) return ["指摘だけの配列で、配列「判定」と配列「指摘」を持つオブジェクトでない"];
  return shapeProblems("レビュアーの返り値", data);
}

// 形のファイルに合う返り値の中身を、判定の配列と指摘の配列にする。返り値は {"判定": [...], "指摘": [...]}。判定の「当たる」の件が持つ指摘(finding)は、「指摘」の配列の指摘と同じに扱い、挙げた行の鍵を hit_key に付ける。
function readReturn(data) {
  const judgments = data["判定"];
  const findings = [];
  for (const j of judgments) if (j.verdict === "当たる" && j.finding) findings.push({ ...j.finding, hit_key: hitKey(j.rule_id, j.file, j.line) });
  findings.push(...data["指摘"]);
  return { judgments, findings };
}

function keyOf(f) {
  // 推し量ったファイルは回によって変わるので鍵に入れない。
  if ("url" in f) return JSON.stringify(["screen", f.rule_id, placeKey(f)]);
  // 追加する直しは引用が空で、引用で見分けられないため、置く先のファイルと位置の行で鍵を作る。
  if (f.kind === "insert") return JSON.stringify(["insert", f.rule_id, f.file, f.insert_after]);
  // 直すと行がずれるので行の番号を鍵に入れず、レビュアーごとに写した quote の空白の並びが違っても同じ箇所を 1 件にまとめるため、空白の並びをそろえた quote と occurrence で鍵を作る。
  return JSON.stringify(["code", f.rule_id, f.file, squash(f.quote), f.occurrence]);
}

function reindent(option, before) {
  const text = String(option ?? "");
  if (squash(before) === "" || squash(text) === "") return text;
  // 案の字下げを、前の文の 1 行目の字下げにそろえるため、行の頭の空白を読む。
  const indent = String(before).split(/\r?\n/)[0].match(/^[ \t]*/)[0];
  // 改行の種類によらず同じ行の番号になるように、CRLF と LF の両方で分ける。
  const lines = text.split(/\r?\n/);
  // 案の中の行どうしの字下げの差を残すため、空でない行の頭の空白の数を読む。
  const widths = lines.filter((l) => l.trim() !== "").map((l) => l.match(/^[ \t]*/)[0].length);
  // 行どうしの字下げの差を残すため、最も浅い字下げだけを除く。
  const cut = Math.min(...widths);
  // レビュアーごとに字下げが違う案を同じ書き方にするため、直す前のコードの 1 行目の字下げを追加する。
  return lines.map((l) => (l.trim() === "" ? "" : indent + l.slice(cut))).join("\n");
}

function sameTarget(a, b) {
  return squash(a.fix_before) === squash(b.fix_before) && (a.insert_after ?? "") === (b.insert_after ?? "");
}

function readDesign(designPath) {
  const rules = [];
  let section = "";
  let current = null;
  let design;
  try { design = fs.readFileSync(designPath, "utf8"); } catch (e) { throw new StopError(2, `DESIGN.md ${designPath} を読めない(${e.code ?? e.message})`, "DESIGN.md のパスと権限を確かめてから、もう一度実行する。"); }
  // 改行の種類によらず同じ行の番号になるように、CRLF と LF の両方で分ける。
  design.split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trim();
    // 「### 」の規則の見出しは、3 つ目の文字が空白でないので当たらない。
    const sec = line.match(/^##\s+(.+)$/);
    if (sec) {
      // ## Elevation & Depth の節を、規則の番号の頭の語と同じ Elevation で数え、節の順に並べるため、見出しの最初の語を節とする。
      section = sec[1].trim().split(/\s+/)[0];
      // 次の節の見出しの下の行を、前の規則の重さとして読まないため、いま読んでいる規則を空にする。
      current = null;
    }
    // 規則の見出し「### <番号>: <規則の文>」から、番号と文を読む。
    const rule = line.match(/^###\s+(\S+-\d+):\s*(.+)$/);
    // 消した規則の番号を、今の DESIGN.md にない番号として扱うため、「(消した規則)」の見出しは規則に入れない。
    if (rule && rule[2].trim() === "(消した規則)") current = null;
    else if (rule) {
      // DESIGN.md の形の既定の値に合わせるため、重さを「直す」、確かめる場所を「コードと画面」で始める。
      current = { id: rule[1], text: rule[2].trim(), line: i + 1, section, weight: "直す", where: "コードと画面", bad: "", good: "", scope: "" };
      rules.push(current);
    }
    // DESIGN.md の形が決めた 2 つの値だけを読み、書き違いを重さとして使わないように、値の語まで並べて見分ける
    const w = line.match(/^-\s*重さ:\s*(直す|できれば直す)/);
    if (w && current) current.weight = w[1];
    // 値は人が書く文で、語を決め打ちできないため、行の頭の項目の名前で見分けて、残りの全部を読む
    const where = line.match(/^-\s*確かめる場所:\s*(.+)$/);
    if (where && current) current.where = where[1].trim();
    // 例の文は「: 」や記号を含むことがあるため、最初の項目の名前だけで見分けて、残りの全部を読む
    const bad = line.match(/^-\s*違反の例:\s*(.+)$/);
    if (bad && current) current.bad = bad[1];
    // 下調べが、合格の例の引用の文字の並びにも当たる行を挙げるため、合格の例を読む。
    const good = line.match(/^-\s*合格の例:\s*(.+)$/);
    if (good && current) current.good = good[1];
    // 突き合わせる人に、規則が当たる画面の部分を渡すため、決まりの対象の行(あるときだけ)を読む。
    const scope = line.match(/^-\s*決まりの対象:\s*(.+)$/);
    if (scope && current) current.scope = scope[1].trim();
  });
  return rules;
}

function sectionOrder(section) {
  const i = SECTIONS.indexOf(section);
  // DESIGN.md の形にない節の名前でも並べ替えを止めないため、8 つの節にない節は最後にする。
  return i < 0 ? SECTIONS.length : i;
}

function ruleNumber(id) {
  // Colors-02 を Colors-10 より前に並べるため、番号を数として取る。
  return Number(String(id).split("-").pop()) || 0;
}

function toRel(file, root) {
  const f = String(file ?? "");
  // Windows の区切り(\)のパスも、/ の区切りにそろえて出すため。
  if (!root || !f || !path.isAbsolute(f)) return f.split(path.sep).join("/");
  const r = path.relative(root, f);
  // 「../」の長い相対パスにしないため、プロジェクトのフォルダの外のパスは、区切りを「/」にした絶対パスのまま返す。
  if (r.startsWith("..") || path.isAbsolute(r)) return f.split(path.sep).join("/");
  // レビュアーが絶対パスと相対パスのどちらで書いても同じ指摘にするため、区切りが「/」の相対パスにそろえる。
  return r.split(path.sep).join("/");
}

function lineCount(text) {
  // 改行の種類によらず同じ行の番号になるように、CRLF と LF の両方で分ける。
  return String(text ?? "").split(/\r?\n/).length;
}

function readLines(full, cache) {
  // 改行の種類によらず同じ行の番号になるように、CRLF と LF の両方で分ける。
  if (!cache.has(full)) cache.set(full, fs.existsSync(full) && fs.statSync(full).isFile() ? fs.readFileSync(full, "utf8").split(/\r?\n/) : null);
  return cache.get(full);
}

function fullPath(f, root) {
  return path.isAbsolute(f.file) ? f.file : path.join(root || "", f.file);
}

function spanOf(f, root, cache) {
  // レビュアーが引いた行が違っても、同じ違反を 1 件にまとめるため、引用の行と、fix_before がある行を合わせた範囲を出す。
  let start = f.line;
  let end = f.line + lineCount(f.quote) - 1;
  if (!f.file || squash(f.fix_before) === "") return [start, end];
  const lines = readLines(fullPath(f, root), cache);
  if (!lines) return [start, end];
  const k = lineCount(f.fix_before);
  const want = squash(f.fix_before);
  let best = -1;
  for (let s = 0; s + k <= lines.length; s++) {
    if (!squash(lines.slice(s, s + k).join("\n")).includes(want)) continue;
    // 同じコードが 2 か所にあるときに、レビュアーが指した箇所を選ぶため、指摘の行に最も近い位置を残す。
    if (best < 0 || Math.abs(s + 1 - f.line) < Math.abs(best + 1 - f.line)) best = s;
  }
  if (best >= 0) {
    start = Math.min(start, best + 1);
    end = Math.max(end, best + k);
  }
  return [start, end];
}

// occurrence はレビュアーの書き違いがあり、違うと 2 か所が 1 件にまとまるか別の箇所を直すので、引用が line の行から始まるときは、ファイルから数え直す。
function recountOccurrence(f, root, cache) {
  // 改行が CRLF のファイルでも、同じ文字列として比べるため、LF にそろえる。
  const quote = String(f.quote ?? "").replace(/\r\n/g, "\n");
  if (!f.file || quote === "" || !(f.line >= 1)) return;
  const lines = readLines(fullPath(f, root), cache);
  if (!lines) return;
  const text = lines.join("\n");
  let count = 0;
  for (let i = text.indexOf(quote); i >= 0; i = text.indexOf(quote, i + 1)) {
    count++;
    if (text.slice(0, i).split("\n").length === f.line) {
      f.occurrence = count;
      return;
    }
  }
}

function objectBlocks(lines) {
  // 同じオブジェクトに宣言を追加する指摘を見つけるため、行の終わりで開いている、いちばん内側のオブジェクトの波括弧の行を行ごとに出す。
  const stack = [];
  return lines.map((text, i) => {
    for (let c = 0; c < text.length; c++) {
      // 関数の本体や if の波括弧をオブジェクトにしないため、前が「=」「(」「:」「{」「,」「[」「return」の波括弧だけを、オブジェクトか style の値とする。
      if (text[c] === "{") stack.push({ line: i + 1, object: /([=(:{,[]|return)\s*$/.test(text.slice(0, c)) });
      else if (text[c] === "}") stack.pop();
    }
    const top = stack[stack.length - 1];
    return top && top.object ? top.line : null;
  });
}

function blockOf(f, span, root, cache) {
  if (!f.file || "url" in f) return null;
  const full = fullPath(f, root);
  const key = `blocks:${full}`;
  if (!cache.has(key)) {
    const lines = readLines(full, cache);
    cache.set(key, lines ? objectBlocks(lines) : null);
  }
  const blocks = cache.get(key);
  return blocks && span[0] >= 1 ? blocks[span[0] - 1] ?? null : null;
}

function isInsertion(f, options) {
  const before = squash(f.fix_before);
  // 同じオブジェクトの違う値を書き換える指摘を 1 件にまとめないため、すべての案が直す前のコードを含んでそれより長いときだけ、追加する直しとする。
  return before !== "" && options.length > 0 && options.every((o) => squash(o) !== before && squash(o).includes(before));
}

function groups(items, same) {
  // 重なりは推移しないので、つながる組を 1 つの塊にするため、同じとする組をつないで塊に分ける。
  const parent = items.map((_, i) => i);
  const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) if (same(items[i], items[j])) parent[find(i)] = find(j);
  }
  const out = new Map();
  items.forEach((x, i) => {
    const r = find(i);
    if (!out.has(r)) out.set(r, []);
    out.get(r).push(x);
  });
  return [...out.values()];
}

function overlap(a, b) {
  return a.span[0] <= b.span[1] && b.span[0] <= a.span[1];
}

function isScreen(f) {
  return "url" in f;
}

function widthsOf(f) {
  return Array.isArray(f.width) ? f.width : [f.width];
}

function selectorsOf(f) {
  return String(f.selector ?? "").split(",").map((x) => x.trim()).filter((x) => x !== "");
}

function samePlaceOnScreen(a, b) {
  if (a.url !== b.url || !widthsOf(a).some((w) => widthsOf(b).includes(w))) return false;
  const sa = selectorsOf(a);
  const sb = selectorsOf(b);
  // 「#a」「#b」「#a, #b」のように、セレクタの書き方だけが違う指摘をつなぐため、同じセレクタが 1 つでもあれば同じ場所とする。
  if (sa.length > 0 && sb.length > 0) return sa.some((x) => sb.includes(x));
  return sa.length === 0 && sb.length === 0 && squash(a.photo_area) === squash(b.photo_area);
}

function unionList(values) {
  return [...new Set(values)];
}

function combine(members, dropped) {
  const withOptions = members.filter((m) => m.options.length > 0);
  const who = new Set(members.flatMap((m) => [...m.who]));
  // 調べ直しの突き合わせで、どのレビュアーの引き方でも同じ指摘とするため、塊の指摘の鍵をすべて残す。
  const keys = unionList(members.map((m) => m.key));
  const span = [Math.min(...members.map((m) => m.span[0])), Math.max(...members.map((m) => m.span[1]))];
  if (dropped) return { dropped: true, members, who, keys, span };
  const size = (m) => (isScreen(m.f) ? selectorsOf(m.f).length : m.span[1] - m.span[0]);
  // 代表の直しが、ほかのレビュアーの直す箇所を覆うため、大きさが最も大きい指摘(同じ大きさなら先の指摘)を代表にする。
  const rep = withOptions.reduce((a, b) => (size(b) > size(a) ? b : a));
  const seen = new Set();
  const options = [];
  const sources = [];
  // 代表の案を案 1 にするため、代表を先に回す。
  for (const m of [rep, ...withOptions.filter((x) => x !== rep)]) {
    // 案は、その指摘の直す箇所に当てる文なので、直す箇所が代表と違う指摘の案は合わせない。
    if (!sameTarget(m.f, rep.f)) continue;
    for (const o of m.options) {
      if (seen.has(strictKey(o))) continue;
      seen.add(strictKey(o));
      options.push(o);
      if (!sources.includes(m)) sources.push(m);
    }
  }
  let reason = rep.f.fix_reason;
  // 代表の理由の文が、合わせたあとの案の数と食い違わないようにするため、案を 2 件以上の指摘から合わせたか、案の数が変わったときは、理由の文を作り直す。
  if (sources.length !== 1 || optionsOf(sources[0].f).length !== options.length) {
    reason = `直し方の案は ${options.length} つとする(レビュアーの案を合わせた)。${unionList(sources.map((m) => squash(m.f.fix_reason))).join(" ")}`;
  } else {
    reason = sources[0].f.fix_reason;
  }
  const f = { ...rep.f, fix_reason: reason };
  if (isScreen(rep.f)) {
    const screens = members.map((m) => m.f);
    const selectors = unionList(screens.flatMap(selectorsOf));
    // 幅を小さい順に並べ、2 人が書いた順によらず同じ並びにする。
    const widths = unionList(screens.flatMap(widthsOf)).sort((a, b) => a - b);
    const photos = unionList(screens.flatMap((x) => (Array.isArray(x.photo) ? x.photo : [x.photo])));
    f.selector = selectors.length > 0 ? selectors.join(", ") : rep.f.selector;
    f.width = widths.length > 1 ? widths : widths[0];
    f.photo = photos.length > 1 ? photos : photos[0];
  }
  const checked = unionList(members.flatMap((m) => m.f.checked_by || []));
  if (checked.length > 0) f.checked_by = checked;
  return { dropped: false, members, rep: { ...rep, f }, options, who, keys, span };
}

// レビュアーの指摘ごとに、まとめから外すか(今の DESIGN.md にない規則の番号、部品の規則の対象の外)を references/まとめ.sql/指摘を外す判定.sql で決め、指摘の順に「残す」「ない規則」「対象の外」を返す。字は一致だけを比べるので、SQL を通して変わらないように JSON の字にして渡す
function setAsides(raws, byId, opts) {
  const enc = (v) => JSON.stringify(v);
  const { scope } = opts;
  const 材料 = {
    規則: [...byId.keys()].map(enc),
    範囲の規則: scope ? [...scope.rules].map(enc) : [],
    対象: scope ? scope.targets.map((x) => ({ 規則: enc(x.rule_id), file: enc(toRel(x.file, opts.root)), line: x.line, end: x.line_end })) : [],
    指摘: raws.map((raw) => ({ 規則: enc(raw.rule_id), file: enc(toRel(raw.file, opts.root)), line: raw.line, end: raw.line + lineCount(raw.quote) - 1, 画面: isScreen(raw) })),
  };
  return judgeSync({ rules: path.join(__dirname, "..", "references", "まとめ.sql/指摘を外す判定.sql"), inputs: { 材料: { 中身: 材料 } } }).出す物.結果;
}

// 同じ指摘の組ごとに、案が 1 つも残らないので外すかを references/まとめ.sql/案のない指摘の判定.sql で決める
function droppedClusters(counts) {
  return judgeSync({ rules: path.join(__dirname, "..", "references", "まとめ.sql/案のない指摘の判定.sql"), inputs: { 組: { 中身: counts } } }).出す物.結果.map(Boolean);
}

// 案の並びの組ごとに、上限の値の根拠で確かめる(asks は [{before, options, metaOf, limit}])。見た目の「80文字」「80桁」は、値を {値} にした案では言い換える
function gateOptions(asks, root) {
  if (asks.length === 0) return [];
  const input = asks.map(({ before, options, metaOf, limit }) => ({ before, limit, options: options.map((o) => {
    const m = metaOf.get(strictKey(o));
    return { after: o, others: m?.others ?? [], evidence: m?.evidence ?? [], look: m?.look };
  }) }));
  return askShared("上限の案", { 件: { 中身: input }, project: { 値: root ?? "" } }, ["件", "project"]).map(withMeta);
}

function withMeta(res) {
  const meta = new Map();
  for (const item of res.items) {
    let look = item.look;
    for (const v of item.replaced ?? []) {
      // 「80 文字」のような数の値だけを、見た目の文から探す。
      if (typeof look !== "string" || !/^\d+$/.test(v)) continue;
      // 上限の数は人が決めるので、見た目の文の数を「指定した文字数」に替える(「180 文字」の「80」に当てないため、数の直前が数でないことを見る)。
      look = look.replace(new RegExp(`(?<![\\d.])${v}\\s*(文字|桁)(?!数)`, "g"), "指定した$1数");
    }
    meta.set(strictKey(item.after), { look, others: item.others, evidence: item.evidence });
  }
  return { ...res, options: res.items.map((i) => i.after), meta };
}

// 同じ案が重なるときは、根拠を合わせる
function addMeta(map, k, v) {
  const had = map.get(k);
  if (!had) map.set(k, v);
  else if (v.evidence.length > 0) map.set(k, { ...had, evidence: [...had.evidence, ...v.evidence] });
}

// 指摘と規則の対ごとに、入力の上限の決まりかを references/まとめ.sql/上限の決まりの判定.sql で決める。NUL とサロゲートは語に当たらず、SQL を通すと変わるので、1 単位を 1 字の U+FFFD に替えて渡す
function limitRules(pairs) {
  const 文 = pairs.map(([f, rule]) => `${f.rule_quote ?? ""}\n${rule.id}: ${rule.text}`.replace(/[\0\uD800-\uDFFF]/g, "\uFFFD"));
  return judgeSync({ rules: path.join(__dirname, "..", "references", "まとめ.sql/上限の決まりの判定.sql"), inputs: { 文: { 中身: 文 } } }).出す物.結果;
}

function applyChanges(text, changes) {
  // 前の変更で後ろの位置がずれないように、後ろの変更から当てる。
  return [...changes].sort((a, b) => b.start - a.start).reduce((out, c) => out.slice(0, c.start) + c.after + out.slice(c.end), text);
}

function overlapping(changes) {
  // 変更を前から順に当てるため、行の範囲の始まりの順に並べる。
  const sorted = [...changes].sort((a, b) => a.start - b.start);
  return sorted.some((c, i) => i > 0 && c.start < sorted[i - 1].end);
}

// 1 件目の直しの位置。引用の位置に最も近い「直す前の文」とし、引用か直す前の文が見つからないときと、同じ近さの箇所が引用の前と後ろにあるときは null。
function fixPlace(f, text) {
  const quote = lf(f.quote);
  const before = lf(f.fix_before);
  if (f.kind === "insert" || quote.trim() === "" || before.trim() === "") return null;
  let q = -1;
  for (let n = 0; n < f.occurrence; n++) {
    q = text.indexOf(quote, q + 1);
    if (q < 0) return null;
  }
  // 出現の番号と行が違う箇所を指す指摘は、どちらが正しいかが決まらない。
  if (text.slice(0, q).split("\n").length !== f.line) return null;
  let best = null;
  for (let i = text.indexOf(before); i >= 0; i = text.indexOf(before, i + 1)) {
    const distance = Math.max(0, q - (i + before.length), i - (q + quote.length));
    if (!best || distance < best.distance) best = { start: i, end: i + before.length, distance, tie: false };
    else if (distance === best.distance && distance > 0) best.tie = true;
  }
  return best && !best.tie ? { start: best.start, end: best.end } : null;
}

// 2 件目からの変更の位置。occurrence 番目の before とし、見つからないときは null。
function changePlace(c, text) {
  const before = lf(c.before);
  if (before === "") return null;
  let i = text.indexOf(before);
  for (let n = 1; i >= 0 && n < (c.occurrence ?? 1); n++) i = text.indexOf(before, i + before.length);
  return i < 0 ? null : { start: i, end: i + before.length };
}

// 囲みの要素(div、section、article)と、コメントを、1 文字ずつの並びから見分ける。属性の値の中の > でタグを終わりとしないため、引用符と { } の中を飛ばす。
const WRAPPER_TAG = /<!--[\s\S]*?-->|\{\/\*[\s\S]*?\*\/\s*\}|<\/(div|section|article)\s*>|<(div|section|article)(?=[\s/>])((?:"[^"]*"|'[^']*'|\{(?:[^{}]|\{(?:[^{}]|\{[^{}]*\})*\})*\}|[^"'{}>])*)>/gi;
// 同じ囲みかを class の値で比べるため、画面のファイルの種類で分かれる 3 つの書き方(引用符、{ }、引用符なし)を、どれも読む
const CLASS_ATTR = /(?:^|\s)class(?:name)?\s*=\s*("[^"]*"|'[^']*'|\{(?:[^{}]|\{[^{}]*\})*\}|[^\s"'{}>]+)/i;

// 中身を、囲みの開くタグ、囲みの閉じるタグ、ほかの空白でない 1 文字ずつの並びにする。余白の class と式の class も、見落とさないように class の並びに入れる。
function wrapperTokens(text) {
  const out = [];
  let pos = 0;
  // 空白と改行の違いだけで別の中身としないため、空白を除いて比べる。
  const chars = (part) => { for (const ch of part.replace(/\s+/g, "")) out.push({ kind: "text", value: ch }); };
  for (const m of text.matchAll(WRAPPER_TAG)) {
    chars(text.slice(pos, m.index));
    pos = m.index + m[0].length;
    if (m[1]) out.push({ kind: "close", value: m[1].toLowerCase() });
    else if (!m[2]) chars(m[0]);
    else {
      // 閉じタグを持たない書き方(<div />)を、開きタグと数えないため見分ける。
      const single = /\/\s*$/.test(m[3]);
      // 属性だけを比べるため、終わりの / を除く。
      const attrs = m[3].replace(/\/\s*$/, "");
      const raw = attrs.match(CLASS_ATTR)?.[1] ?? "";
      // class の値の書き方(引用符、{"…"}、式)の違いを除いて、名前だけを比べるため、囲みの記号を外す。
      const plain = raw.match(/^\{\s*(["'`])([^"'`$]*)\1\s*\}$/)?.[2] ?? (/^["']/.test(raw) ? raw.slice(1, -1) : raw.startsWith("{") ? raw.replace(/\s+/g, "") : raw);
      // class のほかの属性を持つかを見るため、class の属性と空白を除く。
      out.push({ kind: "open", value: m[2].toLowerCase() + (single ? "/" : "") + " " + attrs.replace(CLASS_ATTR, "").replace(/\s+/g, ""), bare: attrs.replace(CLASS_ATTR, "").trim() === "", tag: m[2].toLowerCase(), single, classes: new Set(plain.split(/\s+/).filter(Boolean)) });
    }
  }
  chars(text.slice(pos));
  return out;
}

// 余白だけを決めるクラス(mt-4 のような形)を、囲みの種類を決めるクラスと分けるため見分ける。
const SPACING = /^[mp][trblxy]?-\d+$/;

// 直す前の並びに、classes のどれかを持つ囲みを足すか、今ある囲みに classes のどれかを足すだけで、直した後の並びになるか。足す囲みと足す class に付く余白の class は許す(両方の案の余白の class が同じかは、wrapsTwice が見る)。
function onlyAddsWrapper(before, after, classes) {
  const allowed = (list) => list.some((c) => classes.has(c)) && list.every((c) => classes.has(c) || SPACING.test(c));
  let reached = new Set([0]);
  for (const t of after) {
    const next = new Set();
    for (const i of reached) {
      if (t.kind === "close" || (t.kind === "open" && !t.single && t.bare && allowed([...t.classes]))) next.add(i);
      const b = before[i];
      if (!b || b.kind !== t.kind || b.value !== t.value) continue;
      if (t.kind !== "open") next.add(i + 1);
      else if ([...b.classes].every((c) => t.classes.has(c))) {
        const added = [...t.classes].filter((c) => !b.classes.has(c));
        if (added.length === 0 || allowed(added)) next.add(i + 1);
      }
    }
    if (next.size === 0) return false;
    reached = next;
  }
  return reached.has(before.length);
}

function tokenCounts(tokens) {
  const n = new Map();
  const add = (k) => n.set(k, (n.get(k) ?? 0) + 1);
  tokens.forEach((t, i) => {
    if (t.kind === "close") add("閉じる " + t.value);
    if (t.kind !== "open") return;
    if (!t.single) add("開く " + t.tag);
    if (tokens[i + 1]?.kind === "close") add("空の囲み");
    for (const c of t.classes) add("class " + c);
  });
  return n;
}

// 案が足す囲みと、class を足す囲みが占める範囲を、直す前の中身の位置で返す。after は変更をすべて当てた後の中身。
function wrappedRange(changes, after, classes) {
  let shift = 0;
  // 前の変更で伸び縮みした長さを、後ろの変更の位置に足すため、位置の順に並べる
  const parts = [...changes].sort((a, b) => a.start - b.start).map((x) => {
    const from = x.start + shift;
    shift += x.after.length - (x.end - x.start);
    return { from, to: from + x.after.length, start: x.start, end: x.end, shift };
  });
  const original = (pos, last) => {
    let moved = 0;
    for (const p of parts) {
      if (pos < p.from) break;
      if (pos < p.to) return last ? p.end : p.start;
      moved = p.shift;
    }
    return pos - moved;
  };
  const open = [];
  const ranges = [];
  for (const m of after.matchAll(WRAPPER_TAG)) {
    // 終わりの / を持つタグは、中身を持たないので、囲みとしない。
    if (m[2] && !/\/\s*$/.test(m[3])) {
      // class の値の中の名前を 1 つずつ比べるため、空白と囲みの記号で分ける。
      const names = (m[3].match(CLASS_ATTR)?.[1] ?? "").split(/[\s"'`{}]+/);
      open.push({ tag: m[2].toLowerCase(), at: m.index, mine: names.some((c) => classes.has(c)) && parts.some((p) => m.index < p.to && m.index + m[0].length > p.from) });
    } else if (m[1]) {
      const k = open.findLastIndex((o) => o.tag === m[1].toLowerCase());
      if (k < 0) continue;
      const o = open[k];
      open.length = k;
      if (o.mine) ranges.push([original(o.at, false), original(m.index + m[0].length - 1, true) + 1]);
    }
  }
  const all = ranges.length > 0 ? ranges : changes.map((x) => [x.start, x.end]);
  return { from: Math.min(...all.map((r) => r[0])), to: Math.max(...all.map((r) => r[1])) };
}

// 塊のすべての案が、同じファイルに、同じ class の囲みを足すか、今ある囲みにその class を足すだけの直しなら、中身と案ごとの変更を返す。1 つでも違うか、位置が決まらない案があれば null。
function wrapperPlan(c, root, cache) {
  const f = c.rep.f;
  if (isScreen(f) || !f.file || c.options.length === 0) return null;
  const optionChanges = c.options.map((o) => c.meta.get(strictKey(o))?.others ?? []);
  // 別のファイルの変更は、まとめると消える。
  if (optionChanges.flat().some((x) => toRel(x.file, root) !== f.file)) return null;
  const lines = readLines(fullPath(f, root), cache);
  if (!lines) return null;
  const text = lines.join("\n");
  const first = fixPlace(f, text);
  if (!first) return null;
  const tokens = wrapperTokens(text);
  const base = tokenCounts(tokens);
  const options = [];
  for (let k = 0; k < c.options.length; k++) {
    const changes = [{ ...first, after: lf(c.options[k]) }];
    for (const x of optionChanges[k]) {
      const at = changePlace(x, text);
      if (!at) return null;
      changes.push({ ...at, after: lf(x.after) });
    }
    if (overlapping(changes)) return null;
    const after = applyChanges(text, changes);
    const [whole, ...single] = wrapperDiffs([text, after], ...changes.map((x) => [text, applyChanges(text, [x])]));
    const classes = new Set(whole.足);
    if (classes.size === 0) return null;
    if (!single.every((d) => d.だけ)) return null;
    if (!changes.every((x) => onlyAddsWrapper(tokens, wrapperTokens(applyChanges(text, [x])), classes))) return null;
    const counts = tokenCounts(wrapperTokens(after));
    const more = (key) => (counts.get(key) ?? 0) - (base.get(key) ?? 0);
    // 開くタグと閉じるタグの数が合わない案は、囲む直しにならない。
    if (["div", "section", "article"].some((tag) => more("開く " + tag) !== more("閉じる " + tag))) return null;
    // 中身のない要素を追加する案は、囲む直しではないので、まとめるとその要素が消える。
    if (more("空の囲み") > 0) return null;
    // クラスを書いた順によらず同じ鍵にするため、並べ替える。
    const spacing = [...counts.keys()].filter((key) => key.startsWith("class ") && !classes.has(key.slice(6)) && more(key) > 0).map((key) => key + " " + more(key)).sort().join(",");
    options.push({ changes, ...wrappedRange(changes, after, classes), classes, spacing, many: [...classes].some((x) => more("class " + x) > 1), nested: whole.入れ子 });
  }
  return { text, options, start: Math.min(...options.map((o) => o.from)), end: Math.max(...options.map((o) => o.to)) };
}

// 同じ規則の 2 つの塊のどの案の組でも、両方を当てると、片方だけでは入れ子にならない同じ class の囲みが入れ子になるか。
function wrapsTwice(a, b, planOf) {
  if (a.rep.f.rule_id !== b.rep.f.rule_id || a.rep.f.file !== b.rep.f.file) return false;
  const pa = planOf(a);
  const pb = pa && planOf(b);
  if (!pb) return false;
  return pa.options.every((x) => pb.options.every((y) => {
    // 囲む範囲が離れた 2 件は入れ子にならないので、中身の全体に当てて数える前に外す。
    if (x.to <= y.from || y.to <= x.from) return false;
    const changes = [...x.changes, ...y.changes];
    if (overlapping(changes)) return false;
    const nested = wrapperDiffs([pa.text, applyChanges(pa.text, changes)])[0].入れ子;
    if (nested.length === 0 || nested.some((c) => x.nested.includes(c) || y.nested.includes(c))) return false;
    // 片方だけが足す class か余白の class は、まとめると消える。
    const same = (classes) => classes.size === nested.length && nested.every((c) => classes.has(c));
    return same(x.classes) && same(y.classes) && x.spacing === y.spacing;
  }));
}

// 両方を直すと同じ class の囲みが入れ子になる塊を、1 つの塊にする。離れた箇所の案と行の範囲を混ぜないため、残す塊の案と行の範囲をそのまま使い、ほかの塊からは、指摘した人と材料だけを合わせる。
function joinWrappers(clusters, root, cache) {
  const plans = new Map();
  const planOf = (c) => {
    if (!plans.has(c)) plans.set(c, wrapperPlan(c, root, cache));
    return plans.get(c);
  };
  const size = (c) => planOf(c).end - planOf(c).start;
  // どちらのレビュアーを先に読んでも同じ塊を残すため、最も広い範囲を囲む塊(同じ広さなら、ファイルの前の塊)を残す。
  const wider = (a, b) => (size(b) > size(a) || (size(b) === size(a) && planOf(b).start < planOf(a).start) ? b : a);
  // 残さない塊の案が、囲みを 2 か所以上に足すときは、まとめるとその囲みが消えるので、つながない。
  const linked = (a, b) => wrapsTwice(a, b, planOf) && !planOf(wider(a, b) === a ? b : a).options.some((o) => o.many);
  return groups(clusters, linked).flatMap((g) => {
    if (g.length === 1) return g;
    // 並んだ 2 つの囲みと、その両方を囲む 1 つの囲みのように、入れ子にならない組があるときは、片方の囲みが消えるので、まとめない。
    if (!g.every((a, i) => g.slice(i + 1).every((b) => linked(a, b)))) return g;
    const keep = g.reduce(wider);
    const checked = unionList([keep, ...g].flatMap((c) => c.rep.f.checked_by || []));
    return [{
      ...keep,
      parts: g,
      members: g.flatMap((c) => c.members),
      who: new Set(g.flatMap((c) => [...c.who])),
      keys: unionList(g.flatMap((c) => c.keys)),
      rep: { ...keep.rep, f: { ...keep.rep.f, ...(checked.length > 0 ? { checked_by: checked } : {}) } },
    }];
  });
}

function merge(lists, rules, opts = {}) {
  const byId = new Map(rules.map((r) => [r.id, r]));
  const cache = new Map();
  let excluded = 0;
  const outOfScope = [];
  const items = [];
  const aside = setAsides(lists.flatMap(({ list }) => [...list]), byId, opts);
  let seq = 0;
  for (const { who, list } of lists) {
    for (const raw of list) {
      const verdict = aside[seq++];
      if (verdict === "ない規則") {
        excluded++;
        continue;
      }
      // 挙げた行の鍵(hit_key)は、まとめた指摘に残さず、「照合する人で分かれた」を決めるためだけに持つ。
      const { hit_key: hit, ...rawRest } = raw;
      const f = { ...rawRest, file: toRel(raw.file, opts.root) };
      // 部品の規則の指摘は、規則の対象の要素の中の指摘だけを残す。対象の要素の外の指摘(クラスのない th など)は、対象の外の指摘に分ける。
      if (verdict === "対象の外") {
        outOfScope.push({ rule_id: f.rule_id, file: f.file, line: f.line, problem: f.problem });
        continue;
      }
      const undef = [];
      const options = [];
      // 案ごとの、直したあとの見た目と、変更の組の 2 件目からの変更を、案の鍵で引けるように持つ(案を合わせても、案に付いた見た目と変更が離れないため)。
      const meta = new Map();
      const looks = Array.isArray(f.after_look) ? f.after_look : [f.after_look];
      const shownOptions = optionsOf(f).map((o) => (f.kind === "insert" ? o : reindent(o, f.fix_before)));
      const missing = opts.defined ? undefinedVars(shownOptions, opts.defined) : null;
      shownOptions.forEach((shown, idx) => {
        if (missing) {
          const u = missing[idx];
          undef.push(...u);
          // 案を合わせる前に外し、ほかのレビュアーの正しい案を残すため、定義のない変数を書く案だけを外す。
          if (u.length > 0) return;
        }
        options.push(shown);
        addMeta(meta, strictKey(shown), { look: typeof looks[idx] === "string" ? looks[idx] : undefined, others: Array.isArray(f.other_changes) && Array.isArray(f.other_changes[idx]) ? f.other_changes[idx] : [], evidence: Array.isArray(f.limit_evidence?.[idx]) ? f.limit_evidence[idx] : [] });
      });
      if (!isScreen(f)) recountOccurrence(f, opts.root, cache);
      const span = isScreen(f) ? [f.line, f.line] : spanOf(f, opts.root, cache);
      const block = blockOf(f, span, opts.root, cache);
      items.push({ f, who: new Set([who]), options, undef, span, block, key: keyOf(f), meta, hit });
    }
  }
  // 直す前の文が違う 2 件を 1 件にすると、代表でない指摘の直しは捨てられる。直す前の文に同じ行がない 2 件と、広い方の案が狭い方の文を書き換えない 2 件は、分ける。
  const uncovered = (a, b) => {
    const x = squash(a.f.fix_before);
    const y = squash(b.f.fix_before);
    if (x === "" || y === "" || x === y || (isInsertion(a.f, a.options) && isInsertion(b.f, b.options))) return false;
    const [wide, narrow] = x.length >= y.length ? [a, b] : [b, a];
    const before = squash(narrow.f.fix_before);
    if (squash(wide.f.fix_before).includes(before)) return wide.options.length > 0 && wide.options.every((o) => squash(o).includes(before));
    // 「}」だけの行は、どの塊にもあり、別の箇所を同じ行と取り違えるため、文字か数字を持つ行だけを比べる
    const linesOf = (f) => String(f.fix_before).split(/\r?\n/).map(squash).filter((l) => /[\p{L}\p{N}]/u.test(l));
    const other = linesOf(wide.f);
    return !linesOf(narrow.f).some((l) => other.includes(l));
  };
  const sameRule = (a, b) => {
    if (a.f.rule_id !== b.f.rule_id || isScreen(a.f) !== isScreen(b.f)) return false;
    // 同じ文を別の行で直す 2 件は、まとめると片方が直らないので、分ける。
    if (!isScreen(a.f) && a.f.file === b.f.file && otherPlace(a.f, b.f)) return false;
    if (a.key === b.key) return true;
    if (isScreen(a.f)) return samePlaceOnScreen(a.f, b.f);
    if (a.f.file !== b.f.file) return false;
    if (uncovered(a, b)) return false;
    // レビュアーが引いた行が違っても 2 件に分けないため、行の範囲が重なれば同じ違反とする。
    if (overlap(a, b)) return true;
    // 追加する位置(オブジェクトの 1 行目か途中の行か)だけが違う指摘を 1 件にするため、同じオブジェクトの中で両方が宣言を追加する直しなら、同じ違反とする。
    return a.block !== null && a.block === b.block && isInsertion(a.f, a.options) && isInsertion(b.f, b.options);
  };
  const grouped = groups(items, sameRule);
  const drops = droppedClusters(grouped.map((g) => g.map((x) => x.options.length)));
  const clusters = grouped.map((g, i) => combine(g, drops[i]));
  const dropped = clusters.filter((c) => c.dropped).map((c) => ({
    rule_id: c.members[0].f.rule_id, file: c.members[0].f.file, line: c.members[0].f.line, problem: c.members[0].f.problem,
    undefined_vars: unionList(c.members.flatMap((m) => m.undef)),
  }));
  const separate = clusters.filter((c) => !c.dropped);
  const limits = limitRules(separate.map((c) => [c.rep.f, byId.get(c.rep.f.rule_id)]));
  for (const [i, c] of separate.entries()) c.limit = limits[i];
  // 違う規則の案は、値を確かめたあとの形で比べる(根拠のない 80 と 100 が、どちらも {値} の同じ直しになるため)
  const checkedValues = gateOptions(separate.map((c) => {
    const metaOf = new Map();
    for (const m of [c.rep, ...c.members]) for (const [k, v] of m.meta ?? []) addMeta(metaOf, k, v);
    return { before: c.rep.f.fix_before ?? "", options: c.options, metaOf, limit: c.limit };
  }), opts.root);
  for (const [i, c] of separate.entries()) {
    const res = checkedValues[i];
    c.rawCount = c.options.length;
    c.options = res.options;
    c.meta = res.meta;
    c.conflicts = res.conflicts;
  }
  const kept = joinWrappers(separate, opts.root, cache);
  const samePlaceOfFix = (a, b) => isScreen(a.rep.f) === isScreen(b.rep.f) &&
    (isScreen(a.rep.f) ? samePlaceOnScreen(a.rep.f, b.rep.f) : a.rep.f.file === b.rep.f.file && overlap(a, b) && !otherPlace(a.rep.f, b.rep.f));
  const ruleOrder = (c) => [sectionOrder(byId.get(c.rep.f.rule_id).section), ruleNumber(c.rep.f.rule_id)];
  // 違う規則の塊は、同じ箇所で、すべての塊に共通する案があるときだけ 1 件にする。片方の規則の違反だけを消す案が残ると、その案で直したあとに、もう片方の違反が残るため、まとめた指摘の案は共通の案だけにする。共通の案がない塊は、別の指摘にして same_place_numbers で結ぶ。
  // DESIGN.md の節の順と規則の番号の順で最も前の規則を主の規則にするため、塊を、その順に見る。
  const bundles = [];
  // 1 件にまとめた指摘の主の規則を、DESIGN.md の節の順で最も前の規則にするため、規則の順に並べる。
  for (const c of [...kept].sort((a, b) => ruleOrder(a)[0] - ruleOrder(b)[0] || ruleOrder(a)[1] - ruleOrder(b)[1])) {
    // 宣言「名前: 値」だけを比べると、属性だけが違う案が同じ案になり、片方の違反を消す直しが消えるので、違う規則の案は strictKey で比べる。
    const keys = new Set(c.options.map(strictKey));
    const hit = bundles.find((g) => g.members.some((m) => samePlaceOfFix(m, c)) && [...g.common].some((k) => keys.has(k)));
    if (hit) {
      hit.members.push(c);
      hit.common = new Set([...hit.common].filter((k) => keys.has(k)));
    } else {
      bundles.push({ members: [c], common: keys });
    }
  }
  const asks = bundles.map(({ members: group, common }) => {
    // 案ごとの見た目と 2 件目からの変更と根拠は、塊の指摘から、案の鍵で探す。
    const metaOf = new Map();
    for (const c of group) for (const [k, v] of c.meta) addMeta(metaOf, k, v);
    return { before: group[0].rep.f.fix_before ?? "", options: group[0].options.filter((o) => common.has(strictKey(o))), metaOf, limit: group.some((c) => c.limit) };
  });
  const gates = gateOptions(asks, opts.root);
  const merged = bundles.map(({ members: group }, i) => {
    const main = group[0];
    const shared = asks[i].options;
    const gated = gates[i];
    const options = gated.options;
    const conflicts = [...group.flatMap((c) => c.conflicts), ...gated.conflicts];
    let reason = main.rep.f.fix_reason;
    if (shared.length !== main.options.length) {
      reason = `直し方の案は ${options.length} つとする(まとめた規則のすべてに共通する案だけを残した)。${unionList(group.map((c) => squash(c.rep.f.fix_reason))).join(" ")}`;
    }
    if (options.length < main.rawCount && (main.options.length < main.rawCount || options.length < shared.length)) reason = `直し方の案は ${options.length} つとする(値の決まらない案と、同じになった案を外した)。`;
    if (conflicts.length > 0) {
      const places = unionList(conflicts.flatMap((c) => c.evidence.map((e) => `${e.file}:${e.line}`)));
      reason = `入力の上限の値の定義が 2 つ以上あって値が違うので、値は人が決める(定義: ${places.join("、")})。`;
    } else if (gated.needs && gated.穴) reason = "入力の上限の値の、確かめられる定義がないので、値は人が決める。";
    else if (gated.needs) reason = `${reason}案に値の決まらない箇所が残るので、手で直す。`;
    const rule = byId.get(main.rep.f.rule_id);
    const related = [];
    for (const c of group.slice(1)) {
      const r = byId.get(c.rep.f.rule_id);
      if (r.id === rule.id || related.some((x) => x.rule_id === r.id)) continue;
      related.push({ rule_id: r.id, rule_line: r.line, rule_viewpoint: `${r.id}: ${r.text}`, rule_quote: c.rep.f.rule_quote, weight: r.weight, ...(c.rep.f.problem ? { problem: c.rep.f.problem } : {}) });
    }
    const weights = [rule.weight, ...related.map((r) => r.weight)];
    const weight = WEIGHT_ORDER.find((w) => weights.includes(w));
    const who = new Set(group.flatMap((c) => [...c.who]));
    const span = [Math.min(...group.map((c) => c.span[0])), Math.max(...group.map((c) => c.span[1]))];
    const checked = unionList(group.flatMap((c) => c.rep.f.checked_by || []));
    const metas = options.map((o) => gated.meta.get(strictKey(o)));
    const { after_look: _look, other_changes: _others, limit_evidence: _evidence, ...mainRest } = main.rep.f;
    const finding = {
      ...mainRest,
      // すべての案が見た目を持つときだけ、after_look を書く。変更の組の 2 件目からの変更は、1 件でもあるときだけ書く。
      ...(metas.every((m) => m && typeof m.look === "string") ? { after_look: options.length > 1 ? metas.map((m) => m.look) : metas[0].look } : {}),
      ...(metas.some((m) => m && m.others.length > 0) ? { other_changes: metas.map((m) => (m ? m.others : [])) } : {}),
      fix_reason: reason,
      fix_after: options.length > 1 ? options : options[0],
      decision_needed: options.length > 1,
      rule_line: rule.line,
      rule_viewpoint: `${rule.id}: ${rule.text}`,
      weight,
      single: who.size < 2,
      // 同じ直しの確かめで重なりを見るため、行の範囲の終わりを付ける。
      line_end: !isScreen(main.rep.f) ? span[1] : main.rep.f.file && main.rep.f.line >= 1 && squash(main.rep.f.quote) !== "" ? main.rep.f.line + lineCount(main.rep.f.quote) - 1 : main.rep.f.line,
      ...(gated.needs ? { needs_value: gated.needs } : {}),
      ...(gated.basis.length > 0 ? { limit_basis: gated.basis } : {}),
      section: rule.section,
    };
    // 1 人だけが「当たる」とし、もう 1 人が同じ挙げた行を「当たらない」とした指摘は、「照合する人で分かれた」として、両方の理由を残す。もう 1 人が同じ箇所を別の規則で指摘して 1 件にまとまっても「1 人だけが指摘」の表示が消えないように、まとめる前の、同じ規則の塊ごとに決める。「決まらない」と答えたもう 1 人は、分かれた数に入れない。
    const yes = [];
    const no = [];
    // 囲みでまとめた塊は、まとめる前の塊ごとに見る。離れた箇所を指摘した 2 人は、同じ箇所では一致していない。
    for (const c of opts.judgments ? group.flatMap((x) => x.parts ?? [x]) : []) {
      if (c.who.size >= 2) continue;
      const own = [...c.who][0];
      const partner = own === "1" ? "2" : own === "2" ? "1" : null;
      for (const m of c.members) {
        const mine = m.hit ? opts.judgments.get(own)?.get(m.hit) : undefined;
        const theirs = m.hit && partner ? opts.judgments.get(partner)?.get(m.hit) : undefined;
        if (!mine || theirs?.verdict !== "当たらない") continue;
        const head = related.length > 0 ? `${m.f.rule_id}: ` : "";
        yes.push(head + mine.reason);
        no.push(head + theirs.reason);
      }
    }
    if (no.length > 0) {
      finding.split = true;
      finding.split_yes = unionList(yes).join(" ");
      finding.split_no = unionList(no).join(" ");
    }
    if (checked.length > 0) finding.checked_by = checked;
    if (related.length > 0) finding.related_rules = related;
    return finding;
  });
  // 重さの重い順は、ユーザーが先に直すべきものから読めるようにするため。残りの基準(節、規則の番号、ファイル、行)は、毎回同じ順にするため。
  merged.sort((a, b) =>
    WEIGHT_ORDER.indexOf(a.weight) - WEIGHT_ORDER.indexOf(b.weight) ||
    sectionOrder(a.section) - sectionOrder(b.section) ||
    ruleNumber(a.rule_id) - ruleNumber(b.rule_id) ||
    a.file.localeCompare(b.file) ||
    a.line - b.line);
  const counts = { total: merged.length, excluded, dropped: dropped.length, ...(opts.scope ? { out_of_scope: outOfScope.length } : {}), by_weight: {}, by_section: {} };
  // 0 件の重さも件数に出すため、重さごとの件数を 0 で始める。
  for (const w of WEIGHT_ORDER) counts.by_weight[w] = 0;
  const findings = merged.map((f, i) => {
    // 指摘の一覧の項目を、レビュアーの返す項目と、まとめで付けた項目だけにするため、数えるためだけに持った節を外す。
    const { section, ...rest } = f;
    counts.by_weight[f.weight]++;
    counts.by_section[section] = (counts.by_section[section] || 0) + 1;
    return { number: i + 1, ...rest };
  });
  const samePlace = (a, b) => (isScreen(a) !== isScreen(b) ? false : isScreen(a) ? samePlaceOnScreen(a, b) : a.file === b.file && a.line <= b.line_end && b.line <= a.line_end);
  for (const f of findings) {
    const others = findings.filter((g) => g !== f && samePlace(f, g)).map((g) => g.number);
    // 同じ行に違う規則の違う直しがあることを、ユーザーと直しのスキルが見落とさないため、同じ箇所のほかの指摘の番号を書く。
    if (others.length > 0) f.same_place_numbers = others;
  }
  // まとめ方の誤りを、指摘の一覧に書く前に見つけるため、まとめた指摘の欄どうしの関係を確かめる。
  const [broken] = judgeSync({ rules: path.join(__dirname, "..", "references", "まとめ.sql/指摘の関係.sql"), inputs: { 指摘: { 中身: findings } } }).問題;
  stopByRules({ 問い: "崩れ", 理由: broken?.理由 });
  stopByRules({ 問い: "同じ直し", 組: duplicates(findings) });
  // 「決まらない」と答えた行のうち、「当たる」と答えたレビュアーがいない行は、黙って捨てずに、決まらなかった箇所として残す(人が確かめる)。
  const undecided = [];
  if (opts.judgments) {
    const claimed = new Set(items.map((i) => i.hit).filter(Boolean));
    const seenKeys = new Set();
    for (const [, byKey] of opts.judgments) {
      for (const [k, j] of byKey) {
        if (j.verdict !== "決まらない" || claimed.has(k) || seenKeys.has(k)) continue;
        seenKeys.add(k);
        const [rule_id, file, line] = JSON.parse(k);
        undecided.push({ rule_id, file: toRel(file, opts.root), line, reason: j.reason });
      }
    }
    // 同じ入力から同じ中身を書くため、ファイル、行、規則の順に並べる。
    undecided.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line || a.rule_id.localeCompare(b.rule_id));
    counts.undecided = undecided.length;
  }
  return { findings, counts, dropped, outOfScope, undecided };
}

// 止まる条件と文は references/まとめ.sql/指摘をまとめる止まる文.sql が決める。NUL と片方だけのサロゲートは SQL を通すと変わるので、事実にない私用領域の字に替えて渡し、戻った文で元に戻す
function stopByRules(facts) {
  const { 替える, 戻す: restore } = 字を替える(facts);
  const sent = 替える(facts);
  const [stop] = judgeSync({ rules: path.join(__dirname, "..", "references", "まとめ.sql/指摘をまとめる止まる文.sql"), inputs: { 事: { 中身: sent } } }).問題;
  if (!stop) return;
  throw new StopError(stop.終了, restore(stop.理由), restore(stop.直し方));
}

// レビュアーの返り値のファイルを読み、形を確かめる。
function readReturnFile(file) {
  let data;
  try { data = JSON.parse(fs.readFileSync(file, "utf8")); } catch (e) { stopByRules({ 問い: "返り値を読めない", file, 符号: e.code, 文: String(e.message) }); }
  const bad = returnProblems(data);
  stopByRules({ 問い: "返り値の形", file, 外れの数: bad.length, 並び: joinProblems(bad) });
  return data;
}

function whoOf(file, index) {
  // SKILL.md は返り値を <束の番号>-<レビュアーの番号>.json に書くので、束が違っても同じレビュアーの指摘を 2 人の指摘にしないため、名前の末尾の番号をレビュアーとする。
  const m = path.basename(file).match(/-(\d+)\.json$/);
  return m ? m[1] : `file-${index + 1}`;
}

function parseArgs(argv) {
  const a = { design: null, out: null, root: null, cssVars: null, dropped: null, scope: null, outOfScope: null, undecided: null, files: [] };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--design") a.design = argv[++i];
    else if (argv[i] === "--out") a.out = argv[++i];
    else if (argv[i] === "--root") a.root = argv[++i];
    else if (argv[i] === "--css-vars") a.cssVars = argv[++i];
    else if (argv[i] === "--dropped") a.dropped = argv[++i];
    else if (argv[i] === "--scope") a.scope = argv[++i];
    else if (argv[i] === "--out-of-scope") a.outOfScope = argv[++i];
    else if (argv[i] === "--undecided") a.undecided = argv[++i];
    else a.files.push(argv[i]);
  }
  if (!a.design || !a.out || a.files.length === 0) throw new StopError(2, "呼び出しの誤り: --design、--out と、レビュアーの返り値のファイルが 1 つ以上要る", 'node "<SKILL.md があるフォルダ>/scripts/merge-findings.js" に、--design と --out と、レビュアーの返り値のファイルのパスを 1 つ以上渡して、もう一度実行する。');
  return a;
}

function main() {
  try {
    const a = parseArgs(process.argv.slice(2));
    const rules = readDesign(a.design);
    let defined = null;
    if (a.cssVars) defined = new Set(Object.keys(readShaped(a.cssVars, "CSSの変数", "step 5-4").vars));
    // レビュアーごとの判定を、挙げた行の鍵から引けるように持つ(「照合する人で分かれた」と、決まらなかった箇所を決めるため)。
    const judgments = new Map();
    const lists = [...new Set(a.files)].map((f, i) => {
      const ret = readReturn(readReturnFile(f));
      const who = whoOf(f, i);
      if (!judgments.has(who)) judgments.set(who, new Map());
      for (const j of ret.judgments) judgments.get(who).set(hitKey(j.rule_id, j.file, j.line), j);
      return { who, list: ret.findings };
    });
    const root = a.root ? path.resolve(a.root) : null;
    let scope = null;
    if (a.scope) {
      const data = readShaped(a.scope, "部品の規則の対象", "step 5-5 の make-bundles.mjs");
      scope = { rules: new Set(data.rules.map((r) => r.rule_id)), targets: data.targets };
    }
    const { findings, counts, dropped, outOfScope, undecided } = merge(lists, rules, { root, defined, scope, judgments });
    const by = "step 6-7 の merge-findings.js";
    writeShaped(a.out, "まとめた指摘", findings, by);
    if (a.undecided) writeShaped(a.undecided, "決まらなかった箇所", undecided, by);
    if (a.dropped) writeShaped(a.dropped, "外した指摘", dropped, by);
    if (a.outOfScope) writeShaped(a.outOfScope, "対象の外の指摘", outOfScope, by);
    console.log(JSON.stringify(counts));
  } catch (e) {
    process.exitCode = reportStopOnBoth(e, "merge-findings.js");
  }
}

if (require.main === module) main();
module.exports = { duplicates, valueKey, keyOf, readDesign, merge, toRel, spanOf, objectBlocks, reindent };
