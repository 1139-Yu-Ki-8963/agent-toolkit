#!/usr/bin/env node
// 目的: プロジェクトのフォルダの下の CSS と画面のファイル(拡張子、飛ばすフォルダ、飛ばすファイルの名前の形は、共通の設定の JSON の assets/画面のファイルの書き方.json の値)から CSS の変数の定義(`--<名前>: <値>`)を集め、名前ごとの定義したファイル、行、値と、.css と .scss のうち変数の定義が最も多いファイル(同じ数なら、パスの名前の順で先のファイル)を、画面で見つけた違反の CSS の規則を置く先(insert_target)として JSON に書く。置く先は、調べる範囲の外のファイルでもよい
// 引数: --root "<プロジェクトのフォルダ>" --out "<書く JSON のパス>"
// 読むもの: スキルのフォルダの assets/画面のファイルの書き方.json(list-ui-files.js を通して読む)、<プロジェクトのフォルダ> の下の CSS と画面のファイル、references/ の形のファイル(CSSの変数.schema.json)
// 書くもの: <書く JSON のパス>({root, insert_target, vars})。止まったときは、標準出力に誤りの 1 行と、標準エラーに「理由: 」「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は正常。2 は呼び出しの誤りか、プロジェクトのフォルダがないか、書けない
const fs = require("fs");
const path = require("path");
const { StopError, writeShaped, reportStopOnBoth } = require("./json-files.mjs");
const { SKIP_DIRS, isSecret, EXTS, FORMS } = require("./list-ui-files.js");

// アプリの画面が読み込まない HTML や CSS の変数(モックだけにある --surface のような)を、定義ありとしないため、設定の JSON の「見本とテストのフォルダ」と、「見本とテストのファイルの名前の形」に合うファイルを飛ばす。
const SKIP_MORE = new Set(FORMS["見本とテストのフォルダ"]);
// 見本とテストのファイルの変数を、定義ありとしないため、設定の JSON の名前の形で見分ける。
const SKIP_FILES = FORMS["見本とテストのファイルの名前の形"].map((v) => new RegExp(v));
// CSS のファイルに加えて、style のオブジェクトで変数を定義する画面のファイルも読むため、拡張子は、list-ui-files.js と同じ設定の JSON の全種類の和(EXTS)とする。
// 定義の形は「--名前: 値」(引用符で囲んだ名前を含む)と setProperty('--名前', 値) の 2 つとする。var(--名前) は、名前の後ろがコロンでないので、使うだけの名前は定義に入らない。
const PATTERNS = [/(?<![\w-])['"]?(--[A-Za-z0-9_-]+)['"]?\s*:\s*([^;}\n]*)/g, /setProperty\(\s*['"](--[A-Za-z0-9_-]+)['"]\s*,\s*([^)\n]*)/g];

function varsInText(text) {
  const out = [];
  // 改行の種類によらず同じ行の番号になるように、CRLF と LF の両方で分ける。
  String(text).split(/\r?\n/).forEach((line, i) => {
    for (const re of PATTERNS) {
      for (const m of line.matchAll(re)) {
        const raw = m[2].trim();
        // style のオブジェクトの値の後ろの、ほかの項目を値に入れないため、引用符で始まる値は閉じる引用符までを取る。
        const quoted = raw.match(/^(['"])(.*?)\1/);
        // style のオブジェクトに書いた値の、行の終わりのカンマを、値に入れないため除く。
        out.push({ name: m[1], line: i + 1, value: (quoted ? quoted[2] : raw.replace(/[,\s]+$/, "")).slice(0, 80) });
      }
    }
  });
  return out;
}

function walk(dir, out) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name) && !SKIP_MORE.has(entry.name)) walk(full, out);
    } else if (entry.isFile() && !isSecret(entry.name) && !SKIP_FILES.some((re) => re.test(entry.name)) && EXTS.has(path.extname(entry.name).toLowerCase())) {
      out.push(full);
    }
  }
  return out;
}

function collect(root) {
  const vars = {};
  let files = 0;
  // 毎回同じ順に並べるため、ファイルをパスの名前の順にする。
  for (const file of walk(root, []).sort()) {
    const found = varsInText(fs.readFileSync(file, "utf8"));
    if (found.length > 0) files++;
    // レビュアーがファイルを見つけられるようにするため、区切りが「/」の、プロジェクトのフォルダからの相対パスにする。
    const rel = path.relative(root, file).split(path.sep).join("/");
    // 同じ名前を 2 か所で定義していても、両方を残す。
    for (const v of found) (vars[v.name] = vars[v.name] || []).push({ file: rel, line: v.line, value: v.value });
  }
  return { vars, files };
}

function insertTarget(vars) {
  const count = {};
  // CSS の規則を追加できるのは CSS のファイルだけなので、.css と .scss の定義だけを数える。
  for (const defs of Object.values(vars)) for (const d of defs) if (/\.(css|scss)$/i.test(d.file)) count[d.file] = (count[d.file] || 0) + 1;
  // 毎回同じファイルを選ぶため、定義の数の多い順、同じ数ならパスの名前の順に並べる。
  const files = Object.keys(count).sort((a, b) => count[b] - count[a] || a.localeCompare(b));
  return files.length > 0 ? files[0] : "";
}

const USAGE = 'node "<SKILL.md があるフォルダ>/scripts/list-css-vars.js" --root "<プロジェクトのフォルダ>" --out "<書く JSON のパス>" の形で、もう一度実行する。';
function parseArgs(argv) {
  const a = { root: null, out: null };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--root") a.root = argv[++i];
    else if (argv[i] === "--out") a.out = argv[++i];
    else throw new StopError(2, `呼び出しの誤り: 知らない引数: ${argv[i]}`, USAGE);
  }
  if (!a.root || !a.out) throw new StopError(2, "呼び出しの誤り: --root と --out が要る", USAGE);
  return a;
}

function main() {
  try {
    const a = parseArgs(process.argv.slice(2));
    const root = path.resolve(a.root);
    if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) throw new StopError(2, `プロジェクトのフォルダがない: ${root}`, "確定した入力.json のプロジェクトのフォルダを確かめてから、もう一度依頼する。");
    const { vars, files } = collect(root);
    const target = insertTarget(vars);
    // Windows の区切り(\)のパスも、/ の区切りにそろえて出すため。
    writeShaped(a.out, "CSSの変数", { root: root.split(path.sep).join("/"), insert_target: target, vars }, "step 5-4 の list-css-vars.js");
    console.log(`集めた: ${Object.keys(vars).length} 個の CSS の変数(${files} 本のファイル)。置く先の CSS のファイル: ${target || "なし"}`);
  } catch (e) {
    process.exitCode = reportStopOnBoth(e, "list-css-vars.js");
  }
}

if (require.main === module) main();
module.exports = { varsInText, collect, insertTarget, SKIP_MORE };
