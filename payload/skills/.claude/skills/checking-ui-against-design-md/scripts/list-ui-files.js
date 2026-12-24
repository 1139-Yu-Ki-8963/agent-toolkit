#!/usr/bin/env node
// 目的: 調べる範囲の画面のファイルを、共通の設定の JSON(assets/画面のファイルの書き方.json)の拡張子と、値を決める設定のファイルの名前の形と、飛ばすフォルダで列挙し、--changed のときは git status --porcelain のファイルを列挙する。--inputs を付けたときは、調べ直しで前の回と同じ画面のファイルを見るため、確定した入力の「前の回の照合した画面のファイルの一覧」のうち今あるファイルを列挙に足す(調べ直しでないときは 0 件)
// 引数: --root "<プロジェクトのフォルダ>" と、--range "<調べる範囲>"(「プロジェクト全体」か、ファイルかフォルダのパス)か --changed のどちらかと、[--inputs "<確定した入力.json のパス>"]
// 読むもの: スキルのフォルダの assets/画面のファイルの書き方.json、<プロジェクトのフォルダ> の下のファイルの一覧。--changed のときは git status --porcelain の出力。--inputs のときは、確定した入力.json と references/確定した入力.schema.json
// 書くもの: なし(標準出力に、画面のファイルの絶対パスを 1 行に 1 つ。終了コード 2 で止まったときは、標準出力に誤りの 1 行と、標準エラーに「理由: 」「ユーザーが次にすること: 」で始まる 2 行。前の回のファイルを足しても画面のファイルが 0 件のときは、標準エラーに「理由: 範囲の中に、画面のファイルがありません。範囲: <調べる範囲>」(--changed のときの範囲は「変えたファイルだけ」)と「ユーザーが次にすること: 画面のファイルがある範囲を書いて、もう一度依頼する。」の 2 行)
// 終了コード: 0 は画面のファイルを 1 件以上出した。1 は前の回のファイルを足しても画面のファイルが 0 件。2 は呼び出しの誤りか、プロジェクトのフォルダか調べる範囲がないか、--inputs のファイルを読めないか形に合わない
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");
const { StopError, readShaped, reportStopOnBoth } = require("./json-files.mjs");

// 拡張子、飛ばすフォルダ、値を決める設定のファイルの名前の形は、どの案件でも同じに扱うため、このファイルに名前の一覧を持たず、共通の設定の JSON から読む。正規表現の文字列は new RegExp(値) で使う。
const FORMS = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "assets", "画面のファイルの書き方.json"), "utf8"));
// 画面のファイルの拡張子は、設定の JSON の分類(マークアップ、部品、スクリプト、スタイル、テンプレート)のすべての和とする。
const EXTS = new Set(Object.values(FORMS["画面のファイルの拡張子"]).flat().map((e) => e.toLowerCase()));
// 設定の JSON の「依存と作った物のフォルダ」と、このスキルが結果を書くフォルダ(ui-check-results)と、前のスキルが結果を書くフォルダ(design-inventory-results、design-decision-results、design-system-results)は、画面のファイルから外すため、飛ばす。フォルダの名前の一覧で飛ばし、名前の形(前方一致など)では飛ばさない。
const SKIP_DIRS = new Set([...FORMS["依存と作った物のフォルダ"], "ui-check-results", "design-inventory-results", "design-decision-results", "design-system-results"]);
// 色や文字の値を決める設定のファイルの名前の形(設定の JSON の「値を決める設定のファイルの名前の形」)。
const CONFIG_NAMES = FORMS["値を決める設定のファイルの名前の形"].map((v) => new RegExp(v));
// 文字の並びを、正規表現の記号でなく文字として探すため、記号の前に逆スラッシュを追加する。
const escRe = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// 見た目のファイル(設定の JSON の「スタイル」の拡張子で終わる名前)の形。search-violation-examples.js と component-scope.js が、画面のファイルと見た目のファイルを分けるために使う。
const STYLE_FILE = new RegExp(`(?:${FORMS["画面のファイルの拡張子"]["スタイル"].map(escRe).join("|")})$`, "i");
// テンプレートの区切り(設定の JSON の「テンプレートの区切り」)の開きから閉じまでを 1 つのまとまりとして読む正規表現の文字列。区切りを 1 つの選択肢の並びにまとめ、左から先に合った区切りで読む。
const TEMPLATE_SPAN = FORMS["テンプレートの区切り"].map(([a, b]) => `${escRe(a)}[\\s\\S]*?${escRe(b)}`).join("|");
// 「<」で始まるテンプレートの開き(<% や <?)の 2 文字目から後ろ。HTML のタグとテンプレートのタグを見分けるために使う。
const TEMPLATE_LT_OPENERS = FORMS["テンプレートの区切り"].map(([a]) => a).filter((a) => a.startsWith("<")).map((a) => escRe(a.slice(1)));
// クラスを書く属性の名前か。class と className に加えて、設定の JSON の「クラスを組み立てる属性の名前の形」に合う名前(:class、x-bind:class、[class.x]、[ngClass]、class:x など。大文字と小文字を区別しない)とする。
const CLASS_ATTRS = [/^class$/, /^className$/, ...FORMS["クラスを組み立てる属性の名前の形"].map((v) => new RegExp(v, "i"))];
const isClassAttr = (name) => CLASS_ATTRS.some((re) => re.test(name));

function isSecret(name) {
  // .env で始まるファイル、鍵のファイル、認証の情報のファイルを、秘密の情報のファイルを読まない決まりに沿って、列挙から外すため。
  return /^\.env/.test(name) || /\.(pem|key|p12|pfx)$/i.test(name) || /^id_(rsa|ed25519|ecdsa|dsa)/.test(name) || /^credentials/i.test(name);
}

function isUiFile(file) {
  const name = path.basename(file);
  if (isSecret(name)) return false;
  // 値を決める設定のファイルは、色や文字の値を決めるファイルなので、拡張子によらずに入れる。
  if (CONFIG_NAMES.some((re) => re.test(name))) return true;
  // 大文字の拡張子も同じに扱うため、小文字にする。
  const ext = path.extname(name).toLowerCase();
  // .json は、値を決めるファイル(名前に token か theme を持つもの)だけを入れるため、名前で選ぶ。
  if (ext === ".json") return /token|theme/i.test(name);
  return EXTS.has(ext);
}

function walk(dir, out) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) walk(full, out);
    } else if (entry.isFile() && isUiFile(full)) {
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
    // pkg/dist/out.css のように、2 段目より下の飛ばすフォルダの下のファイルも、範囲全体のときと同じに外すため、パスのすべての段を見る。
    if (p.split("/").some((s) => SKIP_DIRS.has(s))) continue;
    if (fs.existsSync(full) && fs.statSync(full).isFile() && isUiFile(full)) files.push(full);
  }
  return files;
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
function previousFiles(inputs) {
  const input = readShaped(path.resolve(inputs), "確定した入力", "step 2-4 の resolve-inputs.mjs");
  return input["前の回の照合した画面のファイルの一覧"].map((p) => path.resolve(input["プロジェクトのフォルダ"], p)).filter((p) => fs.existsSync(p) && fs.statSync(p).isFile() && !isSecret(path.basename(p)));
}

function list() {
  const a = parseArgs(process.argv.slice(2));
  const root = path.resolve(a.root);
  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) throw new StopError(2, `プロジェクトのフォルダがない: ${root}`, "プロジェクトのフォルダのパスを確かめてから、もう一度依頼する。");
  let files;
  if (a.changed) {
    files = changedFiles(root);
  } else {
    const target = a.range === "プロジェクト全体" ? root : path.resolve(root, a.range);
    if (!fs.existsSync(target)) throw new StopError(2, `調べる範囲がない: ${target}`, "調べる範囲を、プロジェクトのフォルダの下にあるパスで書いて、もう一度依頼する。");
    files = fs.statSync(target).isDirectory() ? walk(target, []) : (isUiFile(target) ? [target] : []);
  }
  // 直したあとの画面のファイルが範囲から外れても調べ直せるように、前の回のファイルを足してから件数を見る。
  if (a.inputs) files = [...files, ...previousFiles(a.inputs)];
  // 画面のファイルが 0 件では突き合わせるものがないので、範囲を書いて止まる(手順の進め方 next.mjs が、この 2 行を中止の表示に写す)。
  if (files.length === 0) {
    console.error(`理由: 範囲の中に、画面のファイルがありません。範囲: ${a.changed ? "変えたファイルだけ" : a.range}`);
    console.error("ユーザーが次にすること: 画面のファイルがある範囲を書いて、もう一度依頼する。");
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
module.exports = { isUiFile, isSecret, SKIP_DIRS, EXTS, FORMS, STYLE_FILE, TEMPLATE_SPAN, TEMPLATE_LT_OPENERS, isClassAttr };
