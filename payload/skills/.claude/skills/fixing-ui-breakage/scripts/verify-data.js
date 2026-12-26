#!/usr/bin/env node
// 目的: 共通の確かめのスクリプト check-shape.mjs と check-links.mjs を、このスキルの形のファイルとつながりの一覧で子のプロセスとして実行する部品と、共通のスクリプトが確かめられない 3 つ(SARIF の入れ子の場所の引用、複数行の引用と絶対パスのファイルの引用、番号と指紋と規則が一覧の同じ 1 件の指摘を指すこと)を確かめる部品(ほかのスクリプトが読む)
// 引数: なし(require で読む。shape(形のファイルの名前, json のパス)、links(つながりの一覧の名前, json のパス, 基準フォルダ)、withBase(入力, 関数)、identityLinks(つながりの一覧の名前, 値, 配列の欄の名前の配列, 一覧のパス)、fixedLinks(直した行の記録)、designPath(sarif, project)、sarifQuotes(sarif, project)、skipQuotes(一覧, project)、splitSkipForLinks(一覧)、tmpRoot() を出す)
// 読むもの: references/ の形のファイルとつながりの一覧、引数の JSON、SARIF の場所が指す画面のファイル。check-shape.mjs と check-links.mjs の出力(子のプロセスで実行する)
// 書くもの: withBase が環境変数 TMPDIR の下に一時フォルダを作り(入力に一覧があるときは、一覧から取り出した番号と指紋と規則の 指摘の識別.json を置き、identityLinks は確かめる値の JSON も置く)、関数を実行したあとに消す
// 終了コード: 0(直接実行したときは、何もせずに終わる)
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");

const { identitiesOf, identityProblems, readSarif } = require("./sarif-findings.js");

const SKILL = path.resolve(__dirname, "..");
// 折り返しと字下げの違いを除いて引用を比べるために、空白の連続を 1 つにそろえる
const norm = (s) => String(s).replace(/\s+/g, " ").trim();

// 一時フォルダを作る親のフォルダ
const tmpRoot = () => process.env.TMPDIR || os.tmpdir();

// 子のプロセスの標準エラーを、外れの行の配列にする。終了コードと一緒に返す
function runChild(script, args) {
  const r = spawnSync(process.execPath, [path.join(__dirname, script), ...args], { encoding: "utf8" });
  const lines = String(r.stderr || "").split("\n").filter((l) => l !== "");
  const code = r.status === null ? 2 : r.status;
  // 呼んだスクリプトが止まるときに「理由: 」と「ユーザーが次にすること: 」を出すので、同じ名前の行が 2 組にならないように、子のプロセスの文を 1 行にまとめる
  if (code === 2 && lines.length > 0) return { code, lines: [`${script} の文: ${lines.map((l) => l.replace(/^(?:理由|ユーザーが次にすること): /, "")).join(" ")}`] };
  return { code, lines };
}

// 形のファイル(references/<名前>)で json を確かめる
const shape = (schemaName, jsonPath) => runChild("check-shape.mjs", [path.join(SKILL, "references", schemaName), jsonPath]);

// つながりの一覧(references/<名前>)で json の番号と引用を、基準フォルダのファイルと突き合わせて確かめる
const links = (listName, jsonPath, baseDir) => runChild("check-links.mjs", [path.join(SKILL, "references", listName), jsonPath, baseDir]);

// SARIF の DESIGN.md のパスを、絶対パスにする(相対パスは、プロジェクトのフォルダからのパス)
function designPath(sarif, project) {
  const p = sarif && sarif.runs && sarif.runs[0] && sarif.runs[0].properties ? sarif.runs[0].properties["DESIGN.md のパス"] : null;
  if (typeof p !== "string" || p === "") return null;
  return path.isAbsolute(p) ? p : path.join(project, p);
}

// 一覧の指摘の番号と指紋と規則を、つながりの一覧の先の欄が読める 1 つの配列にしたファイルの名前(check-links.mjs は、指紋の名前ごとに欄が分かれる SARIF の指紋をたどれないため)
const IDENTITY = "指摘の識別.json";

// 一覧から識別を取り出す。一覧を読めないか、SARIF の形でないときは null
function identitiesIn(listPath) {
  try { return identitiesOf(readSarif(listPath)); } catch { return null; }
}

// つながりの一覧が指す先のファイルを、1 つの基準フォルダにそろえる。プロジェクトのフォルダの直下を写さずにつなぎ、DESIGN.md と 指摘の一覧.json を、実際のファイルにつなぎ、指摘の識別.json を書く
// 入力は { project, design, list }。関数には基準フォルダのパスを渡し、関数が終わったら基準フォルダを消す
function withBase(input, fn) {
  const base = fs.mkdtempSync(path.join(tmpRoot(), "fixing-ui-base-"));
  try {
    const reserved = new Set(["DESIGN.md", "指摘の一覧.json", IDENTITY]);
    if (input.project) {
      for (const name of fs.readdirSync(input.project)) {
        if (reserved.has(name)) continue;
        fs.symlinkSync(path.join(input.project, name), path.join(base, name));
      }
    }
    if (input.design) fs.symlinkSync(input.design, path.join(base, "DESIGN.md"));
    if (input.list) fs.symlinkSync(input.list, path.join(base, "指摘の一覧.json"));
    const identities = input.list ? identitiesIn(input.list) : null;
    if (identities) fs.writeFileSync(path.join(base, IDENTITY), JSON.stringify({ 指摘: identities }));
    return fn(base);
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
}

// value の arrays の欄の件が、一覧の指摘を番号と指紋と規則で指すかを確かめる。3 つの値がそれぞれ一覧にあることは共通の check-links.mjs が、3 つが同じ 1 件を指すことは identityProblems が確かめる。終了コード(0、1、確かめを実行できないときは 2)と外れの行を返す
function identityLinks(listName, value, arrays, listPath) {
  const identities = identitiesIn(listPath);
  if (identities === null) return { code: 2, lines: [`/: 一覧 ${listPath} を読めないか、SARIF の形でない。直し方: checking-ui-against-design-md で突き合わせ直す`] };
  return withBase({ list: listPath }, (base) => {
    const file = path.join(base, "確かめる.json");
    fs.writeFileSync(file, JSON.stringify(value));
    const r = links(listName, file, base);
    if (r.code === 2) return r;
    const lines = [...r.lines, ...arrays.flatMap((k) => identityProblems(value[k], identities, `/${k}`))];
    return { code: lines.length ? 1 : 0, lines };
  });
}

// 直した行.json の fixed_numbers を、記録の target の一覧と突き合わせる。番号だけの前の形の件は、指紋と規則を持たないので、確かめから除く
function fixedLinks(rec) {
  const named = rec.fixed_numbers.filter((x) => typeof x === "object");
  return named.length ? identityLinks("直した行.つながり.json", { fixed_numbers: named }, ["fixed_numbers"], rec.target) : { code: 0, lines: [] };
}

// ファイルを読み、行の配列を返す。読めないときは null
function readLines(file) {
  // 行の番号が改行の種類で変わらないように、CRLF と LF の両方で分ける
  try { return fs.readFileSync(file, "utf8").split(/\r?\n/); } catch { return null; }
}

// 行の範囲(1 から数える。始めから終わりまで)の文字を、空白をそろえてつなぎ、引用を含むかを返す
const rangeHas = (lines, start, end, quote) => norm(lines.slice(start - 1, end).join(" ")).includes(norm(quote));

// SARIF の指摘のうち、ファイルと行と引用を持つ指摘(推し量ったファイルの指摘と、前の回の写しのなくなった指摘を除く)の引用が、そのファイルのその行の範囲にあるかを確かめる。共通の check-links.mjs は、入れ子の場所と複数行の引用を確かめられないので、この部品が確かめる
function sarifQuotes(sarif, project) {
  const out = [];
  const results = sarif && sarif.runs && sarif.runs[0] && Array.isArray(sarif.runs[0].results) ? sarif.runs[0].results : [];
  results.forEach((res, i) => {
    const p = res.properties || {};
    if (p["前の回との比較"] === "なくなった" || (p["画面"] && p["画面"].file_guessed === true)) return;
    const loc = Array.isArray(res.locations) && res.locations[0] ? res.locations[0].physicalLocation : null;
    if (!loc || !loc.region || !Number.isInteger(loc.region.startLine) || !loc.region.snippet) return;
    const at = `/runs/0/results/${i}/locations/0/physicalLocation`;
    const uri = loc.artifactLocation.uri;
    const file = path.isAbsolute(uri) ? uri : path.join(project, uri);
    const lines = readLines(file);
    if (lines === null) { out.push(`${at}/artifactLocation/uri: ファイル ${uri} がない。直し方: プロジェクトのフォルダを確かめるか、checking-ui-against-design-md で調べ直す`); return; }
    const start = loc.region.startLine;
    const end = Number.isInteger(loc.region.endLine) ? loc.region.endLine : start;
    if (start > lines.length) { out.push(`${at}/region/startLine: ${uri} は ${lines.length} 行で、${start} 行がない。直し方: checking-ui-against-design-md で調べ直す`); return; }
    if (!rangeHas(lines, start, end, loc.region.snippet.text)) out.push(`${at}/region/snippet/text: ${uri} の ${start} 行から ${end} 行に引用がない。直し方: ファイルが突き合わせのあとに変わっている。checking-ui-against-design-md で調べ直す`);
  });
  return out;
}

// 直さないと決めた箇所の一覧の「記録」のうち、共通の check-links.mjs が確かめられない件(複数行の引用の件と、絶対パスのファイルの件)の引用を確かめる。記録の「行」は、引用の最初の行の番号とする
function skipQuotes(list, project) {
  const out = [];
  (Array.isArray(list["記録"]) ? list["記録"] : []).forEach((r, i) => {
    if (!isSpecial(r)) return;
    const file = path.isAbsolute(r["ファイル"]) ? r["ファイル"] : path.join(project, r["ファイル"]);
    const lines = readLines(file);
    const at = `/記録/${i}`;
    if (lines === null) { out.push(`${at}/ファイル: ファイル ${r["ファイル"]} がない。直し方: パスを直す`); return; }
    // 引用が何行にわたるかを、改行の種類によらずに数える
    const n = String(r["引用"]).split(/\r?\n/).length;
    if (r["行"] > lines.length) { out.push(`${at}/行: ${r["ファイル"]} は ${lines.length} 行で、${r["行"]} 行がない。直し方: 行の番号を直す`); return; }
    if (!rangeHas(lines, r["行"], r["行"] + n - 1, r["引用"])) out.push(`${at}/引用: ${r["ファイル"]} の ${r["行"]} 行から ${r["行"] + n - 1} 行に引用がない。直し方: 行の番号か引用を直す`);
  });
  return out;
}

// 共通の check-links.mjs は、1 行の引用と、プロジェクトの中のファイルだけを確かめられるので、複数行の引用と絶対パスのファイルの件を、別に確かめるために見分ける
const isSpecial = (r) => r && typeof r["ファイル"] === "string" && typeof r["引用"] === "string" && Number.isInteger(r["行"]) && (/\r?\n/.test(r["引用"]) || path.isAbsolute(r["ファイル"]));

// 記録から、共通の check-links.mjs が確かめられない件を除いた一覧を返す(つながりの確かめに渡す)
function splitSkipForLinks(list) {
  return { ...list, "記録": (Array.isArray(list["記録"]) ? list["記録"] : []).filter((r) => !isSpecial(r)) };
}

module.exports = { shape, links, withBase, identityLinks, fixedLinks, designPath, sarifQuotes, skipQuotes, splitSkipForLinks, tmpRoot };
