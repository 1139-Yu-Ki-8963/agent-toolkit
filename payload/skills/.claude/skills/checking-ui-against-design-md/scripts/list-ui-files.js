#!/usr/bin/env node
// 目的: 調べる範囲の画面のファイルを、共通の設定の JSON(assets/画面のファイルの書き方.json)の拡張子と、値を決める設定のファイルの名前の形と、飛ばすフォルダで列挙し、--changed のときは git status --porcelain のファイルを列挙する
// 引数: --root "<プロジェクトのフォルダ>" と、--range "<調べる範囲>"(「プロジェクト全体」か、ファイルかフォルダのパス)か --changed のどちらか
// 読むもの: スキルのフォルダの assets/画面のファイルの書き方.json、<プロジェクトのフォルダ> の下のファイルの一覧。--changed のときは git status --porcelain の出力
// 書くもの: なし(標準出力に、画面のファイルの絶対パスを 1 行に 1 つ。終了コード 2 で止まったときは、標準出力に誤りの 1 行と、標準エラーに「理由: 」「ユーザーが次にすること: 」で始まる 2 行。画面のファイルが 0 件のときは、標準エラーに「理由: 範囲の中に、画面のファイルがありません。範囲: <調べる範囲>」(--changed のときの範囲は「変えたファイルだけ」)と「ユーザーが次にすること: 画面のファイルがある範囲を書いて、もう一度依頼する。」の 2 行)
// 終了コード: 0 は画面のファイルを 1 件以上出した。1 は画面のファイルが 0 件。2 は呼び出しの誤りか、プロジェクトのフォルダか調べる範囲がない
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");
// 止まるときは、前からの標準出力の 1 行に加えて、標準エラーに「理由: 」「ユーザーが次にすること: 」で始まる 2 行を出す(手順の進め方 next.mjs と実行者が、中止の表示に写す)。
const stopWith = (line) => { console.log(line); console.error(`理由: ${line}。`); console.error(`ユーザーが次にすること: 調べる範囲とプロジェクトのフォルダを確かめてから、もう一度依頼する。`); };

// 拡張子、飛ばすフォルダ、値を決める設定のファイルの名前の形は、どの案件でも同じに扱うため、このファイルに名前の一覧を持たず、共通の設定の JSON から読む。正規表現の文字列は new RegExp(値) で使う。
const FORMS = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "assets", "画面のファイルの書き方.json"), "utf8"));
// 画面のファイルの拡張子は、設定の JSON の分類(マークアップ、部品、スクリプト、スタイル、テンプレート)のすべての和とする。
const EXTS = new Set(Object.values(FORMS["画面のファイルの拡張子"]).flat().map((e) => e.toLowerCase()));
// 設定の JSON の「依存と作った物のフォルダ」と、このスキルが結果を書くフォルダ(ui-check-results)と、前のスキルが結果を書くフォルダ(design-inventory-results、design-decision-results、design-system-results)は、画面のファイルから外すため、飛ばす。フォルダの名前の一覧で飛ばし、名前の形(前方一致など)では飛ばさない。
const SKIP_DIRS = new Set([...FORMS["依存と作った物のフォルダ"], "ui-check-results", "design-inventory-results", "design-decision-results", "design-system-results"]);
// 色や文字の値を決める設定のファイルの名前の形(設定の JSON の「値を決める設定のファイルの名前の形」)。
const CONFIG_NAMES = FORMS["値を決める設定のファイルの名前の形"].map((v) => new RegExp(v));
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
  if (r.status !== 0) throw new Error(`git status を実行できない(${root})`);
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

function parseArgs(argv) {
  const a = { root: null, range: "プロジェクト全体", changed: false };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--root") a.root = argv[++i];
    else if (argv[i] === "--range") a.range = argv[++i];
    else if (argv[i] === "--changed") a.changed = true;
    else throw new Error(`知らない引数: ${argv[i]}`);
  }
  if (!a.root) throw new Error("--root がない");
  return a;
}

function main() {
  let a;
  try {
    a = parseArgs(process.argv.slice(2));
  } catch (e) {
    stopWith(`呼び出しの誤り: ${e.message}`);
    process.exit(2);
  }
  const root = path.resolve(a.root);
  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) {
    stopWith(`プロジェクトのフォルダがない: ${root}`);
    process.exit(2);
  }
  let files;
  try {
    if (a.changed) {
      files = changedFiles(root);
    } else {
      const target = a.range === "プロジェクト全体" ? root : path.resolve(root, a.range);
      if (!fs.existsSync(target)) {
        stopWith(`調べる範囲がない: ${target}`);
        process.exit(2);
      }
      files = fs.statSync(target).isDirectory() ? walk(target, []) : (isUiFile(target) ? [target] : []);
    }
  } catch (e) {
    stopWith(e.message);
    process.exit(2);
  }
  // 画面のファイルが 0 件では突き合わせるものがないので、範囲を書いて止まる(手順の進め方 next.mjs が、この 2 行を中止の表示に写す)。
  if (files.length === 0) {
    console.error(`理由: 範囲の中に、画面のファイルがありません。範囲: ${a.changed ? "変えたファイルだけ" : a.range}`);
    console.error("ユーザーが次にすること: 画面のファイルがある範囲を書いて、もう一度依頼する。");
    process.exit(1);
  }
  // 毎回同じ順に出すため、重なりを除いてパスの名前の順に並べる。
  for (const f of [...new Set(files)].sort()) console.log(f);
}

if (require.main === module) main();
module.exports = { isUiFile, isSecret, SKIP_DIRS, EXTS, FORMS, STYLE_FILE, TEMPLATE_SPAN, TEMPLATE_LT_OPENERS, isClassAttr };
