#!/usr/bin/env node
// 目的: プロジェクトのフォルダの下の CSS と画面のファイルから CSS の変数の定義(`--<名前>: <値>`)を集め、名前ごとの定義したファイル、行、値と、.css と .scss のうち変数の定義が最も多いファイル(同じ数なら、パスの名前の順で先のファイル)を、画面で見つけた違反の CSS の規則を置く先(insert_target)として JSON に書く。置く先は、調べる範囲の外のファイルでもよい
// 引数: --root "<プロジェクトのフォルダ>" --out "<書く JSON のパス>"
// 読むもの: <プロジェクトのフォルダ> の下の .css、.scss と画面のファイル
// 書くもの: <書く JSON のパス>({root, insert_target, vars})。止まったときは、標準出力に誤りの 1 行と、標準エラーに「理由: 」「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は正常。2 は呼び出しの誤りか、プロジェクトのフォルダがない
const fs = require("fs");
const path = require("path");
const { SKIP_DIRS, isSecret } = require("./list-ui-files.js");
// 止まるときは、前からの標準出力の 1 行に加えて、標準エラーに「理由: 」「ユーザーが次にすること: 」で始まる 2 行を出す(手順の進め方 next.mjs と実行者が、中止の表示に写す)。
const stopWith = (line) => { console.log(line); console.error(`理由: ${line}。`); console.error(`ユーザーが次にすること: スキルのフォルダに scripts/list-css-vars.js があるかと、プロジェクトのフォルダを確かめてから、もう一度依頼する。`); };

// アプリの画面が読み込まない HTML や CSS の変数(モックだけにある --surface のような)を、定義ありとしないため、テストやモックや文書のフォルダと、テストとストーリーのファイルを飛ばす。
const SKIP_MORE = new Set(["mockups", "mocks", "__mocks__", "e2e", "docs", "tests", "test", "__tests__", "stories", ".storybook", "storybook-static", "fixtures"]);
const SKIP_FILE = /\.(test|spec|stories)\.[^.]+$/;
// CSS のファイルに加えて、style のオブジェクトで変数を定義する画面のファイルも読むため、画面のファイルの拡張子を含める。
const EXTS = new Set([".css", ".scss", ".sass", ".less", ".html", ".htm", ".vue", ".svelte", ".jsx", ".tsx", ".js", ".ts"]);
// 定義の形は「--名前: 値」(引用符で囲んだ名前を含む)と setProperty('--名前', 値) の 2 つとする。var(--名前) は、名前の後ろがコロンでないので、使うだけの名前は定義に入らない。
const PATTERNS = [/(?<![\w-])['"]?(--[A-Za-z0-9_-]+)['"]?\s*:\s*([^;}\n]*)/g, /setProperty\(\s*['"](--[A-Za-z0-9_-]+)['"]\s*,\s*([^)\n]*)/g];

function varsInText(text) {
  const out = [];
  String(text).split(/\r?\n/).forEach((line, i) => {
    for (const re of PATTERNS) {
      for (const m of line.matchAll(re)) {
        const raw = m[2].trim();
        // style のオブジェクトの値の後ろの、ほかの項目を値に入れないため、引用符で始まる値は閉じる引用符までを取る。
        const quoted = raw.match(/^(['"])(.*?)\1/);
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
    } else if (entry.isFile() && !isSecret(entry.name) && !SKIP_FILE.test(entry.name) && EXTS.has(path.extname(entry.name).toLowerCase())) {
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
    // 照合者がファイルを見つけられるようにするため、区切りが「/」の、プロジェクトのフォルダからの相対パスにする。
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

function parseArgs(argv) {
  const a = { root: null, out: null };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--root") a.root = argv[++i];
    else if (argv[i] === "--out") a.out = argv[++i];
    else throw new Error(`知らない引数: ${argv[i]}`);
  }
  if (!a.root || !a.out) throw new Error("--root と --out が要る");
  return a;
}

function main() {
  try {
    const a = parseArgs(process.argv.slice(2));
    const root = path.resolve(a.root);
    if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) throw new Error(`プロジェクトのフォルダがない: ${root}`);
    const { vars, files } = collect(root);
    const target = insertTarget(vars);
    fs.writeFileSync(a.out, JSON.stringify({ root: root.split(path.sep).join("/"), insert_target: target, vars }, null, 2));
    console.log(`集めた: ${Object.keys(vars).length} 個の CSS の変数(${files} 本のファイル)。置く先の CSS のファイル: ${target || "なし"}`);
  } catch (e) {
    stopWith(`呼び出しの誤り: ${e.message}`);
    process.exit(2);
  }
}

if (require.main === module) main();
module.exports = { varsInText, collect, insertTarget, SKIP_MORE };
