#!/usr/bin/env node
// 目的: 画面のファイル 1 つの直しの組(置き換えの組と、CSS を追加する組)のすべての位置を、直す前の中身で決め(字下げだけが違う前の文は、行頭の空白を除いて比べ、後の文の字下げをそろえる)、同じ前の文、重なる前の文、同じオブジェクトの同じキーを見つけ、見つからず --write があるときは、位置の後ろの組から順に当てた全文をファイルに 1 回だけ書く。改行の違い(CRLF と LF)は無視して位置を決め、置き換えた範囲の外の改行は元のまま保ち、後の文の改行は範囲の先頭の行にそろえる。直しの組の json の形は、references/直しの組.schema.json
// 引数: "<画面のファイルのパス>" "<直しの組の json のパス>" [--write]
// 読むもの: <画面のファイルのパス>、<直しの組の json のパス>。共通/scripts/決まり/まとめ.sql/直しの組を読む.sql (読めるか、JSON か、直しの組の配列の形かの合否と、止まるときの文)。共通/scripts/決まり/まとめ.sql/直しの重なり.sql (組ごとの status、重なり、書くか、終了コード)。書いた中身の読み直しは、共通/scripts/shared/確かめる.mjs の writeChanged(文は 共通/scripts/shared/まとめ.sql/書いた中身.sql)
// 書くもの: --write があり、重なりも位置の決まらない組もなく、「書く」の組が 1 つ以上あり、当てたあとの中身が今と違うときだけ <画面のファイルのパス>(書いた直後に読み直し、書くはずだった中身とバイト単位で比べる)。標準出力に {"edits","conflicts","written"} の 1 行の JSON(written は、書いたときだけ true)。終了コード 2 のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は重なりも位置の決まらない組もない。1 は conflicts か status が「ない」の組がある。2 は引数か直しの組の json の誤りか、ファイルを読めないか書けないか、書いた中身が、書くはずだった中身と違うか、想定していない誤り
// 画面のファイルと直しの組の json を読み、画面のファイルを書く
const スキル = require('./スキル.js');
const fs = require("fs");
const path = require("path");
require('./スキル.js').needSql(); // require() で ESM を読めない版の Node.js では、理由を出して止まる
const { judgeSync, writeChanged } = require("./shared/確かめる.mjs");
const { 止まる文 } = require('./shared/止まる文.mjs');
// 書けないファイルや、書いた中身の違いも、直しの組の重なりの 1 と分けて、2 行の表示と終了コード 2 で返す。理由の行を 1 行に収めるため、誤りの文は 1 行目だけを使う
process.on("uncaughtException", (e) => {
  const at = String(e && e.stack).split("\n").find((l) => /^\s+at /.test(l));
  if (at !== undefined) console.error(`誤りの場所: ${at.trim()}`);
  console.error(止まる文(`apply-fixes.js が、想定していない誤りで止まった(${String((e && e.message) || e).split("\n")[0]})。`, '理由の行の誤りが指すファイルを読み書きできるかを確かめてから、もう一度返事をする。'));
  process.exit(2);
});
// `--write` を引数のどの位置に書いても読むために、`--write` があるかと、画面のファイルのパスと直しの組の json のパスを分けて取り出す
const args = process.argv.slice(2), write = args.includes("--write"), [filePath, editsPath] = args.filter((a) => a !== "--write");
// 呼び出しの誤りを、直しの組の重なりの 1 と分けて、終了コード 2 で返す
if (!filePath || !editsPath || args.length !== (write ? 3 : 2)) { console.error(`使い方: node apply-fixes.js <画面のファイルのパス> <直しの組の json のパス> [--write]\n${止まる文('apply-fixes.js の引数が、画面のファイルのパスと直しの組の json のパスと --write の形でない。', 'もう一度返事をする。')}`); process.exit(2); }
// 読めないファイルと、JSON でない直しの組と、形の違う組を、直しの組の重なりの 1 と分けて、終了コード 2 で返す。合否と止まるときの文は、決まり/まとめ.sql/直しの組を読む.sql が決める
const { 問題: [bad], 出す物: got } = judgeSync({ rules: path.join(__dirname, "決まり/まとめ.sql/直しの組を読む.sql"), inputs: { 画面: { 値: filePath }, 組: { 値: editsPath } } });
if (bad) { console.error(`${bad.場所}\n${止まる文(bad.理由, bad.直し方)}`); process.exit(2); }
const raw = got.画面, edits = got.組;
// 指摘の文の改行は LF で、画面のファイルは CRLF のことがあるので、位置は、ファイルの中身も組の文も LF にそろえて決める。組の文の末尾に残った "\r" も除く
const text = raw.replace(/\r\n/g, "\n");
// 改行の種類だけが違う文を、同じ文として探すために LF にそろえる。行の途中で切った文は、末尾に CR だけが残ることがあるので、それも除く
const toLf = (s) => s.replace(/\r\n/g, "\n").replace(/\r$/, "");
edits.forEach((e) => ["quote", "before", "after", "insert_after"].forEach((k) => { if (typeof e?.[k] === "string") e[k] = toLf(e[k]); }));
// ファイルの元の改行を保って書くために、LF にした中身の位置から元の中身の位置を引く表を作る。CRLF の改行の位置は "\r" を指す
const rawAt = [];
for (let i = 0; i < raw.length; i++) { rawAt.push(i); if (raw[i] === "\r" && raw[i + 1] === "\n") i++; }
rawAt.push(raw.length);
// 後の文の改行を、置き換える箇所の行の改行(その行に改行がなければ、ファイルの最後の改行)にそろえる。改行の混ざったファイルで、直していない行を変えないため
const eolAt = (i) => { let n = raw.indexOf("\n", i); if (n < 0) n = raw.lastIndexOf("\n"); return n > 0 && raw[n - 1] === "\r" ? "\r\n" : "\n"; };
// 追加する組と置き換えの組で、位置の決め方を分ける
const isInsert = (e) => e.kind === "insert";
// 結果と conflicts に行の番号を書くために、中身の位置から行の番号を返す
const lineAt = (s, i) => s.slice(0, i).split("\n").length;
// quote の occurrence 番目の出現を決めるために、文字の並びの k 番目の出現の位置を返す
const nth = (s, q, k) => { let i = -1; for (let c = 0; c < k; c++) { i = s.indexOf(q, i + 1); if (i < 0) return -1; } return i; };
// quote の出現と重なる before の出現を探すために、文字の並びのすべての出現の位置を返す
const spans = (s, q) => { const r = []; for (let i = s.indexOf(q); i >= 0; i = s.indexOf(q, i + 1)) r.push(i); return r; };
// 字下げの違う前の文を、元の中身の位置に戻して当てるために、各行の行頭の空白を除いた並びと、除いた並びの位置から元の位置を引く表を返す
const strip = (s) => { const map = []; let n = "", head = true; for (let i = 0; i < s.length; i++) { if (head && (s[i] === " " || s[i] === "\t")) continue; head = s[i] === "\n"; n += s[i]; map.push(i); } map.push(s.length); return { n, map }; };
// 字下げの違う前の文を探すために、直す前の中身の、行頭の空白を除いた並びを作る
const norm = strip(text);
// 当たった 1 行目の字下げを得るために、中身の位置を含む行の行頭の空白を返す
const indentOf = (i) => /^[ \t]*/.exec(text.slice(text.lastIndexOf("\n", i - 1) + 1))[0];
// 字下げを除いて当てた後の文を、ファイルの字下げにそろえる。after の 1 行目の行頭の空白を除き、2 行目からの各行の、after の基の字下げ(1 行目が字下げを持つときはその字下げ、持たないときは 2 行目からの最も短い字下げ)を、ファイルの字下げに置き換える
const reindent = (after, ind) => { const ws = after.split("\n").filter((l, k) => k > 0 && l.trim() !== "").map((l) => /^[ \t]*/.exec(l)[0]).sort((a, b) => a.length - b.length); const a0 = /^[ \t]+/.test(after) ? /^[ \t]*/.exec(after)[0] : ws[0] || ""; return after.split("\n").map((l, k) => (k === 0 ? l.trimStart() : l.trim() === "" ? "" : l.startsWith(a0) ? ind + l.slice(a0.length) : ind + l.trimStart())).join("\n"); };
// 置き換えの組の位置を、直す前の中身での quote の occurrence 番目の出現と重なる最初の before の出現で決め、ないときは、行頭の空白を除いた並びでちょうど 1 回当たる箇所で決めて、後の文の字下げをそろえる。レビュアーが quote と fix_before に行頭の字下げを含めるかはレビュアーごとに違うので、字下げだけが違う前の文も直し、2 回以上当たる箇所は直さない
const locate = (e) => { const q = nth(text, e.quote, e.occurrence); const b = q < 0 ? undefined : spans(text, e.before).find((i) => i < q + e.quote.length && q < i + e.before.length); if (b !== undefined) return { 当たり: 1, at: { start: b, end: b + e.before.length, put: e.after, lead: 0 } }; const nb = strip(e.before).n, hits = nb === "" ? [] : spans(norm.n, nb); if (hits.length === 0) return { 当たり: 0 }; const start = norm.map[hits[0]], end = norm.map[hits[0] + nb.length - 1] + 1; return { 当たり: hits.length, at: { start, end, put: reindent(e.after, indentOf(start)), lead: 0 } }; };
// 画面の指摘の CSS を、追加する位置の行の後ろか末尾に追加するために、追加する組の位置を、前後の空白を除いて insert_after と同じ行がちょうど 1 回あるときのその行の次の行の先頭か、insert_after が空ならファイルの末尾で決め、追加する CSS を改行で終わる形にし、末尾が改行でないファイルには改行を前に追加する
const locInsert = (e) => { const body = e.after.endsWith("\n") ? e.after : e.after + "\n"; let at = text.length, 当たり = 1; if (e.insert_after.trim() !== "") { const ends = []; let p = 0; for (const l of text.split("\n")) { if (l.trim() === e.insert_after.trim()) ends.push(p + l.length); p += l.length + 1; } 当たり = ends.length; if (当たり === 0) return { 当たり }; at = Math.min(ends[0] + 1, text.length); } const lead = at === 0 || text[at - 1] === "\n" ? "" : "\n"; return { 当たり, at: { start: at, end: at, put: lead + body, lead: lead.length } }; };
// 既に直した組を「変更なし」にするために、文字の並びが、そのままか行頭の空白を除いて、直す前の中身にあるかを返す
const has = (s) => text.includes(s) || (strip(s).n.trim() !== "" && norm.n.includes(strip(s).n));
// すべての位置を、どの組も当てる前の中身で決める。位置が決まらない組は、after が中身にあるかも調べる(status は決まり/まとめ.sql/直しの重なり.sql が決める)。同じ CSS を 2 回追加しないために、追加する組は、after が既に中身にあれば位置を決めない
const tried = edits.map((e) => (isInsert(e) ? (has(e.after) ? { 当たり: 0 } : locInsert(e)) : locate(e)));
// どの組の位置を使うかは、当たった数からまとめ.sql/直しの重なり.sql が決める
const rules = path.join(__dirname, "決まり/まとめ.sql/直しの重なり.sql");
const 採る = new Set(judgeSync({ rules, inputs: { 組: { 中身: { 当たり: tried.map((t) => t.当たり) } } } }).出す物.採る);
const found = edits.map((e, idx) => (採る.has(idx) ? { e, idx, ...tried[idx].at } : { e, idx, 後あり: has(e.after) }));
// 重なりを見つけ、同じ位置の追加する組の順を直しの組の配列の順にするために、位置の決まった組を、位置の始まり、終わり、配列の順の順に並べる
const live = found.filter((f) => f.start !== undefined).sort((a, b) => a.start - b.start || a.end - b.end || a.idx - b.idx);
// 次の行で組を当てるために、当てたあとの中身(LF にそろえたもの)と、ファイルに書く中身(元の改行のまま)を、直す前の中身で始める
let out = text, outRaw = raw;
// 前の組の置き換えで、まだ当てていない組の位置がずれないために、並べた組を後ろから順に、位置の範囲を後の文か追加する CSS に置き換える。前の組を当てたあとの中身で、後の組の位置を探し直さない
for (const f of [...live].reverse()) {
  out = out.slice(0, f.start) + f.put + out.slice(f.end);
  // 直したファイルに 2 種類の改行を混ぜないために、置き換える箇所の改行の種類に戻す
  outRaw = outRaw.slice(0, rawAt[f.start]) + f.put.replace(/\n/g, eolAt(rawAt[f.start])) + outRaw.slice(rawAt[f.end]);
}
// 当てたあとの中身での後の文の位置を数えるために、位置のずれの量を 0 で始める
let delta = 0;
// 同じキーのどれが直しの組の後の文の中にあるかを見て、直した後の行の番号を出すために、並べた組の順に、ずれの量を加えて、当てたあとの中身での後の文の始まりと終わりと、after の 1 行目の位置を決める
const regions = live.map((f) => { const s = f.start + delta; delta += f.put.length - (f.end - f.start); f.after_at = s + f.lead; return { s: s + f.lead, t: s + f.put.length }; });
// 当てたあとの中身の括弧の組を 1 回の読みで集めるために、`{` と `}` の組ごとのキーの一覧と、開いた括弧の積み重ねを用意する
const blocks = [], stack = [];
// 括弧の組とキーを集めるために、当てたあとの中身を 1 文字ずつ読む
for (let i = 0; i < out.length; i++) {
  // 次の行からの見分けに使うために、いまの文字と、いちばん内側の開いた括弧を取り出す
  const c = out[i], top = stack[stack.length - 1];
  // コメントの中の括弧とキーを数えないために、`//` のコメントを行の終わりまで飛ばす
  if (c === "/" && out[i + 1] === "/") { i = out.indexOf("\n", i); if (i < 0) break; continue; }
  // コメントの中の括弧とキーを数えないために、`/*` のコメントを `*/` まで飛ばす
  if (c === "/" && out[i + 1] === "*") { i = out.indexOf("*/", i + 2); if (i < 0) break; i++; continue; }
  // オブジェクトのキーだけを集め、三項演算子の値と `::` をキーとしないために、いちばん内側が `{` でキーが来る場所なら、名前か引用符で囲んだ文字列のすぐあとの `:` を探し、あればキーとその位置を入れて、キーのあとまで進める。キーは、`{`、`,`、`;` のあとの、名前か引用符で囲んだ文字列のすぐあとに `:` がある語とする
  if (top && top.brace && top.expectKey && /[\w$'"]/.test(c)) { const m = /^(?:([A-Za-z_$][\w$]*)|'([^'\n]*)'|"([^"\n]*)")\s*:(?!:)/.exec(out.slice(i, i + 200)); top.expectKey = false; if (m) { top.keys.push({ name: m[1] ?? m[2] ?? m[3], pos: i }); i += m[0].length - 1; continue; } }
  // 文字列の中の括弧を数えないために、引用符で始まる文字列を、閉じる引用符まで飛ばす。JSX の地の文の `'` で、そのあとの行の数え方が崩れないように、`'` と `"` の文字列は、行の終わりでも閉じたものとする
  if (c === "'" || c === '"' || c === "`") { let j = i + 1; while (j < out.length && out[j] !== c && (c === "`" || out[j] !== "\n")) j += out[j] === "\\" ? 2 : 1; i = j; continue; }
  // どの括弧の中かを覚えるために、`{`、`(`、`[` で括弧を積み、`{` ならキーが来る場所だと記録する
  if (c === "{" || c === "(" || c === "[") { stack.push({ brace: c === "{", expectKey: c === "{", keys: [] }); continue; }
  // 括弧の組ごとにキーを比べるために、`}`、`)`、`]` で括弧を外し、外した括弧が `{` なら、そのキーの一覧を集める
  if (c === "}" || c === ")" || c === "]") { const f = stack.pop(); if (f && f.brace) blocks.push(f.keys); continue; }
  // 次の項目のキーを読むために、いちばん内側が `{` のときの `,` と `;` で、キーが来る場所だと記録する
  if (top && top.brace && (c === "," || c === ";")) { top.expectKey = true; continue; }
  // 値の中の語をキーとしないために、ほかの空白でない文字で、キーが来る場所だという記録を消す
  if (top && !/\s/.test(c)) top.expectKey = false;
}
// 組ごとの status、重なり(同じ前の文、重なる前の文、同じキー)、書くか、終了コードは、決まり/まとめ.sql/直しの重なり.sql が決める。キーの名前は、NUL と片方だけのサロゲートが変わらないように hex で渡す
const { 出す物: { 判定 } } = judgeSync({ rules, inputs: { 組: { 中身: {
  パス: filePath, 書く指定: write,
  組: live.map((f, i) => ({ 始: f.start, 終: f.end, 後始: regions[i].s, 後終: regions[i].t })),
  キー: blocks.map((keys) => keys.map((k) => ({ 名: Buffer.from(k.name, "utf16le").toString("hex"), 位置: k.pos }))),
  位置: found.map((f) => ({ 有: f.start !== undefined, 後あり: f.後あり === true })),
} } } });
// 見つけた重なりに、組の番号と行の番号を付ける。同じキーの行は、1 つ目のキーの行とする
const conflicts = 判定.重なり.map((c) => {
  if (c.kind !== "同じキー") return { kind: c.kind, numbers: c.組.flatMap((i) => live[i].e.numbers), line: lineAt(text, live[c.組[0]].start) };
  const k = blocks[c.塊][c.順];
  return { kind: c.kind, key: k.name, numbers: [...new Set(c.組.flatMap((i) => live[i].e.numbers))], line: lineAt(out, k.pos) };
});
// 直しの組を 1 回の書き込みで当てるために、書くと決めたときは、当てたあとの全文をファイルに 1 回だけ書き、読み直して、書くはずだった中身と同じかを確かめる。中身が今と同じファイルは、書かずに written を false にする
let wrote = false;
try { wrote = 判定.書く && writeChanged(filePath, outRaw); } catch (e) { if (!e.reason) throw e; console.error(止まる文(e.reason, e.next)); process.exit(e.code); }
// 親が結果を JSON として読み、報告に直した後の行の番号を書けるように、組ごとの番号と種類と status と直す前と直した後の行の番号、conflicts、書いたか(中身が今と同じで書かなかったときは false)を、1 行の JSON で標準出力に出す。「書く」でない組の行の番号は 0 とする
console.log(JSON.stringify({ edits: found.map((f) => ({ numbers: f.e.numbers, kind: isInsert(f.e) ? "insert" : "replace", status: 判定.状態[f.idx], line: f.start === undefined ? 0 : lineAt(text, f.start), line_after: f.after_at === undefined ? 0 : lineAt(out, f.after_at) })), conflicts, written: wrote }));
// 親が、まとめ直しの要否を終了コードで決めるために、conflicts か「ない」の組があれば終了コード 1、なければ 0 で終わる
process.exit(判定.終了);
