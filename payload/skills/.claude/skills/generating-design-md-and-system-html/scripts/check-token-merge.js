#!/usr/bin/env node
// 目的: ツールのフォルダの @google/design.md の lint の関数で、DESIGN.md の下書き、既にある DESIGN.md、ルールの文書の front matter のトークンを解決し(道具が捨てる単位のない lineHeight などは、道具のフォルダの yaml で読んだ生の値で補う)、既にあるトークンと部品の値が変わっていないか、既にあるトークンと同じ値のトークンを新しい名前で追加していないか、ルールの文書の部品を同じ解決した値で追加したか、ルールの文書のトークンの値が下書きのトークンか「- 採らなかった決まり:」の行に残っているかを確かめ、違反を JSON の 1 行で出す
// 引数: --tools "<ツールのフォルダ>" --draft "<DESIGN.md の下書きのパス>" [--existing "<既にある DESIGN.md のパス>"] [--rule "<ルールの文書のパス>"]...(--rule は何度でも渡せる)
// 読むもの: 引数のファイル、<ツールのフォルダ>/node_modules の @google/design.md と yaml
// 書くもの: 標準出力に JSON の 1 行(violations は違反の kind と path。kind は「既にある部品がない」「既にある部品の値が変わった」「ルールの文書の部品を追加していない」「追加した部品の値がルールの文書と違う」「既にあるトークンの値が変わった」「既にあるトークンと同じ値の新しい名前」(既にある名前の existing も持つ)「ルールの文書のトークンの値がない」の 7 つ)。呼び出しの誤りのときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は違反なし。1 は違反あり。2 は呼び出しの誤りか、ファイルか道具を読めない
const fs = require("fs");
const path = require("path");
const { pathToFileURL } = require("url");
const { createRequire } = require("module");

// 同じ値で名前が違うトークンを見つけるため、名前と値を比べるトークンのまとまりを決める。
const GROUPS = ["colors", "typography", "rounded", "spacing"];
const TYPO_KEYS = ["fontFamily", "fontSize", "fontWeight", "lineHeight", "letterSpacing"];

function frontMatterText(text) {
  // 改行が CRLF の DESIGN.md でも、行の比べ方を同じにする。
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  if (lines[0] !== "---") return "";
  const end = lines.indexOf("---", 1);
  return end > 0 ? lines.slice(1, end).join("\n") : "";
}

// 道具 0.4.0 で確かめた挙動として、道具は、単位のない lineHeight を解決した値に入れず、lineHeight だけが違う文字のトークンを同じ値と見るため、YAML の生の値で補う。
function fillTypography(state, frontMatter) {
  const raw = frontMatter && frontMatter.typography;
  if (!raw || typeof raw !== "object") return state;
  for (const [name, t] of state.typography) {
    const r = raw[name];
    if (!r || typeof r !== "object") continue;
    // 部品の typography も同じオブジェクトを指すので、補った値は部品の比べ方にも効く。
    for (const k of TYPO_KEYS) if (t[k] === undefined && r[k] !== undefined) t[k] = r[k];
  }
  return state;
}

function norm(v) {
  if (v && typeof v === "object") {
    // 書き方(rgba、#RRGGBBAA)が違っても同じ色を同じとするため、小文字の 16 進の色にそろえる。
    if (v.type === "color") return `color:${v.hex.toLowerCase()}`;
    // 大きさは、数と単位の文にし、16px と 1rem を違う値とする。
    if (v.type === "dimension") return `dimension:${v.value}${v.unit}`;
    if (v.type === "typography") {
      return `typography:${TYPO_KEYS.map((k) => `${k}=${norm(v[k])}`).join(",")}`;
    }
  }
  // グラデーションのような文字の並びの値は、そのままの文で比べる。
  return `raw:${String(v)}`;
}

function componentMap(state) {
  const out = new Map();
  for (const [name, c] of state.components) {
    out.set(name, new Map([...c.properties].map(([k, v]) => [k, norm(v)])));
  }
  return out;
}

function tokenMap(state, group) {
  const out = new Map();
  for (const [name, v] of state[group]) out.set(name, norm(v));
  return out;
}

function sameProps(a, b) {
  // キーを追加したか消したことを見つけるため、キーの数を先に比べる。
  if (a.size !== b.size) return false;
  for (const [k, v] of a) if (b.get(k) !== v) return false;
  return true;
}

// ルールの文書のトークンの値は、下書きの「- 採らなかった決まり:」の行に残してもよいため、その行を集める。
function keptLines(text) {
  return String(text || "").split("\n").filter((l) => l.startsWith("- 採らなかった決まり:"));
}

function check(draft, existing, rules, draftText = "") {
  const v = [];
  const kept = keptLines(draftText);
  for (const rule of rules) {
    for (const g of GROUPS) {
      // 名前を問わずに値で探すため、下書きのトークンの値を集める。
      const values = new Set(tokenMap(draft, g).values());
      for (const [name, val] of tokenMap(rule, g)) {
        if (values.has(val)) continue;
        if (kept.some((l) => l.includes(`${g}.${name}`))) continue;
        // 参照されないトークンの値が、黙って落ちないようにするため、違反にする。
        v.push({ kind: "ルールの文書のトークンの値がない", path: `${g}.${name}` });
      }
    }
  }
  const dc = componentMap(draft);
  const ec = existing ? componentMap(existing) : new Map();
  for (const [name, props] of ec) {
    const d = dc.get(name);
    if (!d) v.push({ kind: "既にある部品がない", path: `components.${name}` });
    // 既にある部品にはキーを追加しないため、キーか値が違えば違反にする。
    else if (!sameProps(props, d)) v.push({ kind: "既にある部品の値が変わった", path: `components.${name}` });
  }
  for (const rule of rules) {
    for (const [name, props] of componentMap(rule)) {
      // 既にある部品と同じ名前は、既にある値を採るため飛ばす。
      if (ec.has(name)) continue;
      if (!dc.has(name)) v.push({ kind: "ルールの文書の部品を追加していない", path: `components.${name}` });
      else if (!sameProps(props, dc.get(name))) v.push({ kind: "追加した部品の値がルールの文書と違う", path: `components.${name}` });
    }
  }
  if (existing) {
    for (const g of GROUPS) {
      const et = tokenMap(existing, g);
      const byValue = new Map([...et].map(([n, val]) => [val, n]));
      for (const [name, val] of tokenMap(draft, g)) {
        if (et.has(name)) {
          if (et.get(name) !== val) v.push({ kind: "既にあるトークンの値が変わった", path: `${g}.${name}` });
        } else if (byValue.has(val)) {
          v.push({ kind: "既にあるトークンと同じ値の新しい名前", path: `${g}.${name}`, existing: `${g}.${byValue.get(val)}` });
        }
      }
    }
  }
  return v;
}

async function loadState(lintModule, yaml, file) {
  const text = fs.readFileSync(file, "utf8");
  return fillTypography(lintModule.lint(text).designSystem, yaml.parse(frontMatterText(text)));
}

function parseArgs(argv) {
  const a = { tools: null, draft: null, existing: null, rules: [] };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--tools") a.tools = argv[++i];
    else if (argv[i] === "--draft") a.draft = argv[++i];
    else if (argv[i] === "--existing") a.existing = argv[++i];
    else if (argv[i] === "--rule") a.rules.push(argv[++i]);
    else throw new Error(`知らない引数: ${argv[i]}`);
  }
  if (!a.tools || !a.draft) throw new Error("--tools と --draft の 2 つが要る");
  return a;
}

async function main() {
  let violations;
  try {
    const a = parseArgs(process.argv.slice(2));
    // createRequire が絶対パスを要るため、道具の linter の絶対パスを作る。
    const linter = path.join(path.resolve(a.tools), "node_modules", "@google", "design.md", "dist", "linter", "index.js");
    // 道具は ESM なので、require でなく import で読み込む。
    const m = await import(pathToFileURL(linter).href);
    // スキルで別の道具を入れないため、道具が使う yaml を道具のフォルダから読み込む。
    const yaml = createRequire(linter)("yaml");
    const draft = await loadState(m, yaml, a.draft);
    const existing = a.existing ? await loadState(m, yaml, a.existing) : null;
    const rules = [];
    for (const r of a.rules) {
      try {
        rules.push(await loadState(m, yaml, r));
      } catch (e) {
        // front matter を持たないルールの文書(HTML など)で道具が止まったときは、比べるトークンがないものとする。
      }
    }
    violations = check(draft, existing, rules, fs.readFileSync(a.draft, "utf8"));
  } catch (e) {
    console.error(`理由: 呼び出しの誤り: ${e.message.split("\n")[0]}`);
    console.error("ユーザーが次にすること: ツールのフォルダに @google/design.md が入っているかと、引数のファイルが読めるかを確かめてから、もう一度実行する。入っていないときは、ツールのフォルダを消してから、もう一度実行し、@google/design.md を入れ直す。");
    process.exit(2);
  }
  console.log(JSON.stringify({ violations }));
  process.exit(violations.length === 0 ? 0 : 1);
}

if (require.main === module) main();
module.exports = { norm, sameProps, check, frontMatterText, fillTypography, keptLines };
