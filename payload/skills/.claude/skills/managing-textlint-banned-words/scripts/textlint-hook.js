#!/usr/bin/env node
// 目的: このスキルが settings.json の hooks.PostToolUse に登録する項目が呼び、書いた md と HTML を textlint で検査する
// 引数: <.textlintrc.json のパス> <textlint.js のパス>
// 読むもの: 標準入力の JSON の tool_input.file_path のファイル
// 書くもの: 標準エラーに、textlint の指摘。HTML のときは、見える文を一時フォルダに書き、検査のあとに消す
// 終了コード: 0 は、指摘がない、検査の対象の外、標準入力が JSON でない、対象のファイルがないのどれか。2 は、指摘がある、textlint がない、textlint が検査に失敗したのどれか
"use strict";
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");

// ここから htmlText まで: HTML から、画面に見える文を、HTML と同じ行の数で取り出す(textlint の指摘の行の番号が、HTML の行の番号と合う)
// script の文字列は、識別子や URL が多い。かなと漢字と全角の記号を持つものだけを、画面に出る文と見なすため
const JAPANESE = /[぀-ヿ㐀-鿿！-｠]/;
const SHOWN_ATTRIBUTES = ["alt", "title", "aria-label", "placeholder"];

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

// 文字参照のままだと、画面では禁止語に見える文を textlint が見つけられないため、字に戻す
const decode = (text) => text.replace(/&(?:#x([0-9a-f]+)|#([0-9]+)|([a-z]+));/gi, (all, hex, dec, name) => (name ? ENTITIES[name.toLowerCase()] ?? all : String.fromCodePoint(hex ? parseInt(hex, 16) : Number(dec))));
// 見えない部分を消しても、指摘の行の番号が HTML の行とずれないように、改行だけを残す
const newlinesOf = (text) => text.replace(/[^\n]/g, "");

// script の中の文字列(' と " と `)のうち、日本語の字を持つものの中身だけを残す。コメントと、そのほかのコードは改行だけを残す
const scriptText = (code) =>
  code.replace(/\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$)|(?:'((?:[^'\\\n]+|\\[\s\S]?)*)|"((?:[^"\\\n]+|\\[\s\S]?)*)|`((?:[^`\\]+|\\[\s\S]?)*))[\s\S]?|[^\n]/g, (all, single, double, template) => {
    // テンプレートの ${...} は、文でないので、改行だけを残す
    const body = single ?? double ?? template?.replace(/\$\{[^}]*\}/g, (m) => " " + newlinesOf(m));
    // 文字列の中の \n は画面では改行になる。字のまま残すと、前後の語とつながって形態素の分かれ方が変わるため、空白にする
    return body === undefined ? newlinesOf(all) : JAPANESE.test(body) ? " " + body.replace(/\\n/g, " ") + " " : newlinesOf(body);
  });

// タグの中の、画面に見える属性の値だけを残す。値の中の改行は、最後の newlinesOf が数えるため、空白にする
const tagText = (tag) =>
  [...tag.matchAll(/([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)]
    .filter((m) => SHOWN_ATTRIBUTES.includes(m[1].toLowerCase()))
    .map((m) => " " + decode(m[2] ?? m[3]).replace(/\n/g, " ") + " ")
    .join("") + newlinesOf(tag);

// HTML の全文から、見える文を取り出す。返す文は、HTML と同じ行の数を持つ。コメント、script と style(中の「<」は、タグの始まりではない)、タグ、文の順に読み分ける
const htmlText = (html) =>
  html
    .replace(/(<!--[\s\S]*?(?:-->|$))|(<\s*(script|style)(?![a-z])[^>]*>)([\s\S]*?)(?=<\/\s*\3\s*>|$)|(<[^>]*>)|[^<]+|<[\s\S]*/gi, (all, comment, open, name, body, tag) =>
      comment ? newlinesOf(comment) : open ? tagText(open) + (/^script$/i.test(name) ? scriptText(body) : newlinesOf(body)) : tag ? tagText(tag) : decode(all))
    // HTML の字下げと続く空白は、画面では 1 つの空白か、なしになる。残すと、文の途中に空白が入って形態素の分かれ方が変わるため、画面と同じにする
    .split("\n")
    .map((l) => l.replace(/\s+/g, " ").trim())
    .join("\n");

// 雛形の設定が使う規則のパッケージ
const RULES = "textlint-rule-preset-ai-words-ja";
// パッケージがないときに、AI に伝える文
const ASK = "AI は、入れてよいかをユーザーに 1 回だけ聞く。入れるなら、AI が入れて(スキル managing-textlint-banned-words の step 1-4 のコマンド)、このファイルの検査をやり直してから続ける。やめるか、入れても動かないなら、この会話ではもう聞かずに、検査なしで続ける。";

function run(raw, config, bin) {
  let filePath = "";
  let readable = true;
  try {
    filePath = JSON.parse(raw).tool_input.file_path || "";
  } catch (e) {
    readable = false;
  }
  const isMd = filePath.endsWith(".md");
  // .htm と大文字の拡張子も、ブラウザーでは同じ HTML として開くため、対象に入れる
  const isHtml = /\.html?$/i.test(filePath);
  if (readable && !isMd && !isHtml) return { code: 0 };
  // 検査せずに通すか、合否、失敗のときに添える文は 決まり/まとめ.sql/textlintの結果.sql が決める。対象の外のファイルと htmlText では読まない(htmlText を読み込む側に SQLite を持ち込まないため)
  const { judgeSync } = require("../../共通/scripts/shared/確かめる.mjs");
  const judge = (facts) => judgeSync({ rules: path.join(__dirname, "決まり/まとめ.sql/textlintの結果.sql"), inputs: { 結果: { 中身: facts } } }).出す物.答え;
  const before = judge({ 段: "前", 読めた: readable, 有: readable && fs.existsSync(filePath) });
  if (before.終了 !== null) return { code: before.終了 };
  if (!fs.existsSync(bin)) {
    return { code: 2, message: "textlint が " + bin + " にない。" + ASK };
  }
  let target = filePath;
  let dir = null;
  if (isHtml) {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "textlint-hook-"));
    target = path.join(dir, path.basename(filePath) + ".txt");
    fs.writeFileSync(target, htmlText(fs.readFileSync(filePath, "utf8")));
  }
  const r = spawnSync(process.execPath, [bin, "--config", config, target], { encoding: "utf8" });
  if (dir) fs.rmSync(dir, { recursive: true, force: true });
  const verdict = judge({ 段: "後", 終了: r.status });
  if (verdict.終了 === 0) return { code: 0 };
  let output = r.stdout + r.stderr;
  // 指摘に一時ファイルのパスが残ると、直すファイルが分からないため、元のパスに戻す
  if (isHtml) output = output.split(target).join(filePath);
  // textlint は、規則のパッケージがないときも「No rules found」とだけ出すので、パッケージのフォルダの有無で、設定の誤りと分ける
  if (/No rules found/.test(output) && !fs.existsSync(path.join(path.resolve(bin, "..", "..", ".."), RULES))) return { code: 2, message: "textlint の規則 " + RULES + " がない。" + ASK + "\n" + output };
  if (verdict.失敗の文) output = verdict.失敗の文[0] + config + verdict.失敗の文[1] + output;
  return { code: verdict.終了, message: output };
}

module.exports = { run, htmlText };

if (require.main === module) {
  let raw = "";
  process.stdin.setEncoding("utf8");
  process.stdin.on("data", (c) => (raw += c));
  process.stdin.on("end", () => {
    const r = run(raw, process.argv[2], process.argv[3]);
    if (r.message) process.stderr.write(r.message);
    process.exit(r.code);
  });
}
