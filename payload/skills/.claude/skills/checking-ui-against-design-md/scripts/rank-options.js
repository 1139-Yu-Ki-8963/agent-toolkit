#!/usr/bin/env node
// 目的: 決めてもらう指摘の直し方の案を次の順に並べ、最も前の案を勧める案(recommended)とする。(a) 定義のある CSS の変数か、DESIGN.md のトークンの色の値だけを使い、(b) DESIGN.md を書き換えない(案の文に語「DESIGN.md」がない)案を先にする。(c) 背景か文字の色を変える案は、変えたあとの色の組の比を、測った値の背景の色と文字の色、DESIGN.md のトークンの値、CSS の変数の一覧の値で計算し(半透明の色は下の色に重ねる)、4.5:1 以上の案を先に、比を出せない案をその次に、4.5:1 より低い案を後にする。ここまで同じなら、案の番号の小さい案を先にする
// 引数: --findings "<指摘の一覧の JSON>" --design "<DESIGN.md のパス>" --css-vars "<CSS の変数の一覧の JSON>" [--measured "<測った値の JSON>"] --out "<勧める案の JSON>"
// 読むもの: <指摘の一覧の JSON>、<DESIGN.md のパス>、<CSS の変数の一覧の JSON>、<測った値の JSON>(--measured を付けたとき)、references/ の形のファイル(一覧の指摘.schema.json、CSSの変数.schema.json、測った値.schema.json、勧める案.schema.json)
// 書くもの: <勧める案の JSON>(指摘ごとの number、recommended、options)。止まったときは、標準出力に誤りの 1 行と、標準エラーに「理由: 」「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は正常。2 は呼び出しの誤りか、ファイルを読めないか書けないか、形に合わない
const fs = require("fs");
// 画面で測った比と同じ式で案の比を出すため、contrast-ratio.js の比の式を使う。
const { contrastRatio } = require("./contrast-ratio.js");
const { StopError, readShaped, readShapedIfAny, writeShaped, reportStopOnBoth } = require("./json-files.mjs");

// 案の文から、16 進、rgb か rgba、transparent の色の値を探す。
const COLOR_RE = /#[0-9a-fA-F]{3,8}\b|rgba?\([^)]*\)|\btransparent\b/g;
const BG_PROPS = ["background", "background-color"];

function parseColor(text) {
  const t = String(text).trim().toLowerCase();
  if (t === "transparent") return { r: 0, g: 0, b: 0, a: 0 };
  // 色の名前や変数の名前を色の値と取り違えないように、# と桁だけの文を 16 進の色とする
  const h = t.match(/^#([0-9a-f]{3,8})$/);
  if (h) {
    let x = h[1];
    if (x.length === 3 || x.length === 4) x = x.split("").map((c) => c + c).join("");
    if (x.length !== 6 && x.length !== 8) return null;
    return { r: parseInt(x.slice(0, 2), 16), g: parseInt(x.slice(2, 4), 16), b: parseInt(x.slice(4, 6), 16), a: x.length === 8 ? parseInt(x.slice(6, 8), 16) / 255 : 1 };
  }
  // CSS の色の書き方は、カンマで区切る前の形と、空白と / で区切る今の形が、どちらも有効なため、両方を読む
  const m = t.match(/^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+%?))?\s*\)$/);
  if (!m) return null;
  const a = m[4] === undefined ? 1 : m[4].endsWith("%") ? parseFloat(m[4]) / 100 : +m[4];
  return { r: +m[1], g: +m[2], b: +m[3], a };
}

function sameColor(x, y) {
  // 8 桁の 16 進と rgba() の丸めの差を違う色としないため、透明度は差が 0.01 より小さければ同じとする。
  return x && y && x.r === y.r && x.g === y.g && x.b === y.b && Math.abs(x.a - y.a) < 0.01;
}

function blend(top, under) {
  if (top.a >= 1) return top;
  const a = top.a;
  // 半透明の色の比を見えている色で出すため、透明度の割合で上の色と下の色を混ぜる。
  return { r: top.r * a + under.r * (1 - a), g: top.g * a + under.g * (1 - a), b: top.b * a + under.b * (1 - a), a: 1 };
}

function readTokenColors(designPath) {
  let text;
  try { text = fs.readFileSync(designPath, "utf8"); } catch (e) { throw new StopError(2, `DESIGN.md ${designPath} を読めない(${e.code ?? e.message})`, "DESIGN.md のパスと権限を確かめてから、もう一度実行する。"); }
  // 改行の種類によらず同じ行の番号になるように、CRLF と LF の両方で分ける。
  const lines = text.split(/\r?\n/);
  const colors = [];
  if (lines[0] !== "---") return colors;
  let inColors = false;
  for (let i = 1; i < lines.length && lines[i] !== "---"; i++) {
    const line = lines[i];
    // front matter の colors の下の行だけを読むため、字下げのない行で始まりと終わりを見分ける。
    if (/^\S/.test(line)) inColors = /^colors:\s*$/.test(line);
    else if (inColors) {
      // 「名前: 値」の行の値を読む。色の頭の # を、注釈の # と取り違えないように分ける。
      const m = line.match(/^\s+[\w-]+:\s*["']?([^"'#\s][^"']*|#[0-9a-fA-F]{3,8})["']?\s*$/);
      const c = m ? parseColor(m[1]) : null;
      if (c) colors.push(c);
    }
  }
  return colors;
}

function resolveVars(text, vars, depth = 0) {
  // 互いを指す変数でも置き換えが終わるようにするため、置き換えは 5 段までとする。
  if (depth > 5) return String(text);
  // 案どうしの色を比べるには、変数の名前でなく値が要る。代わりの値を持つ書き方も置き換えないと、比べられずに残る
  return String(text).replace(/var\(\s*(--[A-Za-z0-9_-]+)\s*(?:,\s*([^()]*))?\)/g, (all, name, fallback) => {
    const defs = vars[name];
    // 値がほかの変数を指すときも色にたどり着くため、定義の値をさらに置き換える。
    if (defs && defs.length > 0) return resolveVars(defs[0].value, vars, depth + 1);
    return fallback !== undefined ? fallback : all;
  });
}

function declsOf(option) {
  // 宣言「名前: 値」の形。値は、括弧(2 段の入れ子まで)の中のカンマを含めて読み、前後の引用符を除く。「input::placeholder」のようなコロンが続く並びは宣言にしない。
  const re = /(?<![\w-])([A-Za-z][A-Za-z-]*)\s*:\s*['"`]?((?:[^;,'"`{}\n:()]|\((?:[^()]|\([^()]*\))*\))+?)['"`]?\s*(?=[;,}\n]|$)/g;
  // CSS の書き方と style のオブジェクトの書き方を同じに扱うため、名前をハイフンの形の小文字にする。
  return [...String(option ?? "").matchAll(re)].map((m) => ({ prop: m[1].replace(/[A-Z]/g, (c) => "-" + c.toLowerCase()).toLowerCase(), value: m[2] }));
}

function colorsIn(text) {
  return (String(text).match(COLOR_RE) || []).map(parseColor).filter(Boolean);
}

function pageColors(measured) {
  const page = (measured.find((m) => m.page_background) || {}).page_background;
  const colors = page ? colorsIn(page) : [];
  return colors.length > 0 ? colors : [{ r: 255, g: 255, b: 255, a: 1 }];
// ブラウザの既定の背景が白なので、ページの背景の色がないときは白とする。
}

function measuredFor(finding, option, measured, vars) {
  if (!Array.isArray(measured) || measured.length === 0) return null;
  const page = pageColors(measured);
  const entries = measured.flatMap((m) => m.contrast || []).filter((e) => e.color && e.background);
  if (finding.url && finding.selector) {
    const sels = finding.selector.split(",").map((x) => x.trim());
    let hit = entries.filter((e) => sels.includes(e.selector));
    // 入力欄の案内の文字の案は、案内の文字の測った値と比べるため見分ける。
    if (/::placeholder/.test(option)) {
      const ph = hit.filter((e) => e.kind === "placeholder");
      if (ph.length > 0) hit = ph;
    }
    if (hit.length > 0) return { fg: parseColor(hit[0].color), bg: colorsIn(hit[0].background), page };
  }
  const before = declsOf(resolveVars(finding.fix_before, vars));
  const fg0 = before.find((d) => d.prop === "color");
  const bg0 = before.find((d) => BG_PROPS.includes(d.prop));
  const c0 = fg0 ? colorsIn(fg0.value)[0] : null;
  const b0 = bg0 ? colorsIn(bg0.value)[0] : null;
  // コードの指摘を画面の文字に結び付けるため、文字の色か背景の色が直す前の色と同じ、測った値の文字を探す。
  const hit = entries.find((e) => (c0 && sameColor(parseColor(e.color), c0)) || (b0 && colorsIn(e.background).some((c) => sameColor(c, b0))));
  if (hit) return { fg: parseColor(hit.color), bg: colorsIn(hit.background), page };
  return { fg: null, bg: page, page };
}

function judge(finding, option, ctx) {
  const resolved = resolveVars(option, ctx.vars);
  // 一覧にある変数は、上で値に置き換わっている。残った var(-- は、定義のない変数で、書くと見た目が崩れるため、見分ける
  const undefinedVar = /var\(\s*--/.test(resolved);
  // 変数の中の色は直に書いた色に数えないため、var(...) を除いてから色を集める。
  const literal = colorsIn(String(option).replace(/var\([^)]*\)/g, ""));
  const usesKnownValues = !undefinedVar && literal.every((c) => c.a === 0 || ctx.tokens.some((t) => sameColor(t, c)));
  // DESIGN.md を書き換えることを前提にする案を見分けるため、案の文が語「DESIGN.md」を含むかを見る。
  const changesDesignMd = /DESIGN\.md/.test(String(option));
  const decls = declsOf(resolved);
  const fgDecl = decls.find((d) => d.prop === "color");
  const bgDecl = decls.find((d) => BG_PROPS.includes(d.prop));
  let ratio = null;
  if (fgDecl || bgDecl) {
    const m = measuredFor(finding, option, ctx.measured, ctx.vars);
    let fg = fgDecl ? colorsIn(fgDecl.value)[0] || null : m ? m.fg : null;
    let bgs = bgDecl ? colorsIn(bgDecl.value) : m ? m.bg : [];
    // 半透明の背景はページの背景に、半透明のページの背景は白に重ねてから比を出すため、下の色を作る。
    const under = m ? blend(m.page[0], { r: 255, g: 255, b: 255, a: 1 }) : { r: 255, g: 255, b: 255, a: 1 };
    bgs = bgs.map((b) => blend(b, under));
    if (fg && bgs.length > 0) {
      // 背景がグラデーションのときは、色のうち比が最も低い色との比にするため、背景の色ごとの比の最も低い比を取る。
      ratio = Math.round(Math.min(...bgs.map((b) => contrastRatio(blend(fg, b), b))) * 100) / 100;
    }
  }
  return { uses_known_values: usesKnownValues, changes_design_md: changesDesignMd, ratio, ratio_ok: ratio === null ? null : ratio >= 4.5 };
}

function rank(findings, ctx) {
  const out = [];
  for (const f of findings) {
    if (!f.decision_needed || !Array.isArray(f.fix_after)) continue;
    const options = f.fix_after.map((o, i) => ({ option: i + 1, ...judge(f, o, ctx) }));
    const score = (o) => [o.uses_known_values && !o.changes_design_md ? 0 : 1, o.ratio_ok === true ? 0 : o.ratio_ok === null ? 1 : 2, o.option];
    // 勧める案を先頭に置くため、頭の「目的」の (a)、(b)、(c)、案の番号の順で比べる。
    const best = options.slice().sort((a, b) => {
      const x = score(a);
      const y = score(b);
      return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
    })[0];
    out.push({ number: f.number, recommended: best.option, options });
  }
  return out;
}

const USAGE = 'node "<SKILL.md があるフォルダ>/scripts/rank-options.js" --findings "<指摘の一覧の JSON>" --design "<DESIGN.md のパス>" --css-vars "<CSS の変数の一覧の JSON>" [--measured "<測った値の JSON>"] --out "<勧める案の JSON>" の形で、もう一度実行する。';
function parseArgs(argv) {
  const a = { findings: null, design: null, cssVars: null, measured: null, out: null };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--findings") a.findings = argv[++i];
    else if (argv[i] === "--design") a.design = argv[++i];
    else if (argv[i] === "--css-vars") a.cssVars = argv[++i];
    else if (argv[i] === "--measured") a.measured = argv[++i];
    else if (argv[i] === "--out") a.out = argv[++i];
    else throw new StopError(2, `呼び出しの誤り: 知らない引数: ${argv[i]}`, USAGE);
  }
  // 測った値は画面のパスがないときにはないので、--measured は求めない。
  if (!a.findings || !a.design || !a.cssVars || !a.out) throw new StopError(2, "呼び出しの誤り: --findings、--design、--css-vars、--out が要る", USAGE);
  return a;
}

function main() {
  try {
    const a = parseArgs(process.argv.slice(2));
    const findings = readShaped(a.findings, "一覧の指摘", "step 8-1 の write-list-json.mjs");
    const { vars } = readShaped(a.cssVars, "CSSの変数", "step 5-4 の list-css-vars.js");
    const measured = (a.measured && readShapedIfAny(a.measured, "測った値", "step 6-1 の photograph-screens.mjs")) || [];
    const result = rank(findings, { vars, tokens: readTokenColors(a.design), measured });
    writeShaped(a.out, "勧める案", result, "step 8-2 の rank-options.js");
    console.log(`並べた: ${result.length} 件の決めてもらう指摘`);
  } catch (e) {
    process.exitCode = reportStopOnBoth(e, "rank-options.js");
  }
}

if (require.main === module) main();
module.exports = { parseColor, blend, readTokenColors, resolveVars, judge, rank };
