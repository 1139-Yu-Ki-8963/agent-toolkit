#!/usr/bin/env node
// 目的: 調べる範囲の画面のファイルを、共通の設定の JSON(../共通/assets/画面のファイルの書き方.json)の拡張子と、値を決める設定のファイルの名前の形と、飛ばすフォルダで列挙し、--changed のときは git status --porcelain のファイルを列挙する。--inputs を付けたときは、調べ直しで前の回と同じ画面のファイルを見るため、確定した入力の「前の回の照合した画面のファイルの一覧」のうち今あるファイルを列挙に追加する(調べ直しでないときは 0 件)
// 引数: --root "<プロジェクトのフォルダ>" と、--range "<調べる範囲>"(「プロジェクト全体」か、ファイルかフォルダのパス)か --changed のどちらかと、[--inputs "<確定した入力.json のパス>"]
// 読むもの: スキルのフォルダの ../共通/assets/画面のファイルの書き方.json、references/ の決まり(まとめ.sql/画面のファイルを選ぶ.sql、まとめ.sql/画面のファイルを探す.sql、まとめ.sql/画面のファイルの範囲.sql)、<プロジェクトのフォルダ> の下のファイルの一覧。--changed のときは git status --porcelain の出力。--inputs のときは、確定した入力.json と references/確定した入力.schema.json
// 書くもの: なし(標準出力に、画面のファイルの絶対パスを 1 行に 1 つ。終了コード 2 で止まったときは、標準出力に誤りの 1 行と、標準エラーに「理由: 」「ユーザーが次にすること: 」で始まる 2 行。前の回のファイルを足しても画面のファイルが 0 件のときは、標準エラーに「理由: 範囲の中に、画面のファイルがありません。範囲: <調べる範囲>」(--changed のときの範囲は「変えたファイルだけ」)と「ユーザーが次にすること: 画面のファイルがある範囲を書いて、もう一度依頼する。」の 2 行)
// 終了コード: 0 は画面のファイルを 1 件以上出した。1 は前の回のファイルを足しても画面のファイルが 0 件。2 は呼び出しの誤りか、プロジェクトのフォルダか調べる範囲がないか、--inputs のファイルを読めないか形に合わない
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");
require('../../共通/scripts/スキル.js').needSql(); // require() で ESM を読めない版の Node.js では、理由を出して止まる
const { StopError, readShaped, reportStopOnBoth } = require("./json-files.mjs");
const { judgeSync } = require("../../共通/scripts/shared/確かめる.mjs");
const { 止まる文 } = require('../../共通/scripts/shared/止まる文.mjs');
const { 正規表現に逃がす } = require('../../共通/scripts/shared/決まった値.mjs');

// 拡張子、飛ばすフォルダ、値を決める設定のファイルの名前の形は、どの案件でも同じに扱うため、このファイルに名前の一覧を持たず、共通の設定の JSON から読む。正規表現の文字列は new RegExp(値) で使う。
const FORMS = JSON.parse(fs.readFileSync(require("../../共通/scripts/スキル.js").part(path.join(__dirname, "..", "assets", "画面のファイルの書き方.json")), "utf8"));
// 見た目のファイル(設定の JSON の「スタイル」の拡張子で終わる名前)の形。search-violation-examples.js と component-scope.js が、画面のファイルと見た目のファイルを分けるために使う。
const STYLE_FILE = new RegExp(`(?:${FORMS["画面のファイルの拡張子"]["スタイル"].map(正規表現に逃がす).join("|")})$`, "i");
// テンプレートの区切り(設定の JSON の「テンプレートの区切り」)の開きから閉じまでを 1 つのまとまりとして読む正規表現の文字列。区切りを 1 つの選択肢の並びにまとめ、左から先に合った区切りで読む。
const TEMPLATE_SPAN = FORMS["テンプレートの区切り"].map(([a, b]) => `${正規表現に逃がす(a)}[\\s\\S]*?${正規表現に逃がす(b)}`).join("|");
// 「<」で始まるテンプレートの開き(<% や <?)の 2 文字目から後ろ。HTML のタグとテンプレートのタグを見分けるために使う。
const TEMPLATE_LT_OPENERS = FORMS["テンプレートの区切り"].map(([a]) => a).filter((a) => a.startsWith("<")).map((a) => 正規表現に逃がす(a.slice(1)));
// クラスを書く属性の名前か。class と className に加えて、設定の JSON の「クラスを組み立てる属性の名前の形」に合う名前(:class、x-bind:class、[class.x]、[ngClass]、class:x など。大文字と小文字を区別しない)とする。
const CLASS_ATTRS = [/^class$/, /^className$/, ...FORMS["クラスを組み立てる属性の名前の形"].map((v) => new RegExp(v, "i"))];
const isClassAttr = (name) => CLASS_ATTRS.some((re) => re.test(name));

// 画面のファイルの選び方、秘密の情報のファイルの名前の形、飛ばすフォルダの名前は、references/まとめ.sql/画面のファイルを探す.sql に持つ。ここからは名前だけを渡し、画面のファイルの番号、秘密の情報のファイルの番号、飛ばすフォルダの名前の一覧を受け取る。NUL と片方だけのサロゲートは SQL を通すと変わるが、どの名前の形にも当たらない字なので、私用領域の 1 字に替えて渡す
function ask(files) {
  const names = files.map((f) => path.basename(f).replace(/[\0\uD800-\uDFFF]/gu, "\uE000"));
  return judgeSync({ rules: path.join(__dirname, "..", "references", "まとめ.sql/画面のファイルを選ぶ.sql"), inputs: { スキルのフォルダ: { 値: path.join(__dirname, "..") }, 名: { 中身: names } } }).出す物;
}
function uiFiles(files) {
  const picked = new Set(ask(files).番);
  return files.filter((_, i) => picked.has(i));
}

// 飛ばすフォルダの名前は、始めに 1 回だけ受け取る
let skip;
const skipDirs = () => (skip ??= new Set(ask([]).飛ばす));

// フォルダの下のファイル。飛ばすフォルダの中と、リンクは見ない
function walk(dir, out, skipped) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!skipped.has(entry.name)) walk(full, out, skipped);
    } else if (entry.isFile()) {
      out.push(full);
    }
  }
  return out;
}

function changedFiles(root) {
  // ステージ済みのファイルと、git が追っていない新しいファイルを、フォルダの下まで含めるため、--untracked-files=all を付ける。
  const r = spawnSync("git", ["-C", root, "status", "--porcelain", "--untracked-files=all"], { encoding: "utf8" });
  if (r.status !== 0) throw new StopError(2, `git status を実行できない(${root})`, "プロジェクトのフォルダが git のリポジトリの中かを確かめるか、調べる範囲をパスで書いて、もう一度依頼する。");
  const files = [];
  for (const line of r.stdout.split("\n")) {
    // 消したファイルは読めないので、消したファイルの行を飛ばす。
    if (line.length < 4 || line[0] === "D" || line[1] === "D") continue;
    // 行の先頭の 3 文字は状態を示す記号と空白なので、4 文字目からをパスとする。
    let p = line.slice(3);
    // 名前を変えた行は、今あるファイルを突き合わせるため、矢印の後ろの新しいパスを取る。
    if (p.includes(" -> ")) p = p.split(" -> ")[1];
    // git は、空白や日本語を持つパスを二重引用符で囲むので、引用符を外す。
    p = p.replace(/^"(.*)"$/, "$1");
    const full = path.join(root, p);
    // pkg/dist/out.css のように、2 階層目より下の飛ばすフォルダの下のファイルも、範囲全体のときと同じに外すため、パスのすべての階層を見る。
    if (p.split("/").some((s) => skipDirs().has(s))) continue;
    if (fs.existsSync(full) && fs.statSync(full).isFile()) files.push(full);
  }
  return uiFiles(files);
}

const USAGE = 'node "<SKILL.md があるフォルダ>/scripts/list-ui-files.js" --root "<プロジェクトのフォルダ>" [--range "<調べる範囲>" か --changed] [--inputs "<確定した入力.json のパス>"] の形で、もう一度実行する。';
function parseArgs(argv) {
  const a = { root: null, range: "プロジェクト全体", changed: false, inputs: null };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--root") a.root = argv[++i];
    else if (argv[i] === "--range") a.range = argv[++i];
    else if (argv[i] === "--changed") a.changed = true;
    else if (argv[i] === "--inputs") {
      a.inputs = argv[++i];
      if (!a.inputs) throw new StopError(2, "呼び出しの誤り: --inputs のあとに、確定した入力.json のパスがない", USAGE);
    }
    else throw new StopError(2, `呼び出しの誤り: 知らない引数: ${argv[i]}`, USAGE);
  }
  if (!a.root) throw new StopError(2, "呼び出しの誤り: --root がない", USAGE);
  return a;
}

// 前の回に突き合わせた画面のファイルのうち、今あるファイル。秘密の情報のファイルは、列挙と同じに外す
function previousFiles(inputs, listed) {
  const input = readShaped(path.resolve(inputs), "確定した入力", "step 2-4 の resolve-inputs.mjs");
  const found = input["前の回の照合した画面のファイルの一覧"].map((p) => path.resolve(input["プロジェクトのフォルダ"], p)).filter((p) => fs.existsSync(p) && fs.statSync(p).isFile());
  // 列挙に入ったファイルは秘密の情報のファイルでないので、残りの名前だけを確かめる
  const known = new Set(listed);
  const rest = found.filter((p) => !known.has(p));
  const secret = new Set(ask(rest).秘密.map((i) => rest[i]));
  return found.filter((p) => !secret.has(p));
}

// まとめ.sql/画面のファイルの範囲.sql の問題の 1 件目。終了コード 2 の問題は、StopError にして止まる
function problem(values) {
  const [p] = judgeSync({ rules: path.join(__dirname, "..", "references", "まとめ.sql/画面のファイルの範囲.sql"), inputs: Object.fromEntries(Object.entries(values).map(([k, v]) => [k, { 値: v }])) }).問題;
  if (p && p.終了 === 2) throw new StopError(2, p.理由, p.直し方);
  return p;
}

function list() {
  const a = parseArgs(process.argv.slice(2));
  const root = path.resolve(a.root);
  problem({ 根: root });
  let files;
  if (a.changed) {
    files = changedFiles(root);
  } else {
    const target = a.range === "プロジェクト全体" ? root : path.resolve(root, a.range);
    problem({ 根: root, 的: target });
    files = uiFiles(fs.statSync(target).isDirectory() ? walk(target, [], skipDirs()) : [target]);
  }
  // 直したあとの画面のファイルが範囲から外れても調べ直せるように、前の回のファイルを足してから件数を見る。
  if (a.inputs) files = [...files, ...previousFiles(a.inputs, files)];
  const none = problem({ 根: root, 件数: String(files.length), 範囲: a.changed ? "変えたファイルだけ" : a.range });
  if (none) {
    console.error(止まる文(none.理由, none.直し方));
    return 1;
  }
  // 毎回同じ順に出すため、重なりを除いてパスの名前の順に並べる。
  for (const f of [...new Set(files)].sort()) console.log(f);
  return 0;
}

function main() {
  try {
    process.exitCode = list();
  } catch (e) {
    process.exitCode = reportStopOnBoth(e, "list-ui-files.js");
  }
}

if (require.main === module) main();
module.exports = { FORMS, STYLE_FILE, TEMPLATE_SPAN, TEMPLATE_LT_OPENERS, isClassAttr };
