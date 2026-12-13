#!/usr/bin/env node
// 目的: design.md lint --format json の結果のうち contrast-ratio の warning を、半透明の背景で重ねると 4.5:1 以上のもの(translucent)、既にある DESIGN.md と同じもの(existing)、ルールの文書と同じもの(rule-document)、ほかのもの(new)に分け、errors が 0 で new が 0 件かを JSON の 1 行で出す。npm もネットワークも使わない
// 引数: --draft "<下書きの lint の JSON>" --backdrop <重ねる背景の色 #RRGGBB> [--existing "<既にある DESIGN.md の lint の JSON>"] [--rule "<ルールの文書の lint の JSON>"]...(--rule は何度でも渡せる)
// 読むもの: 引数の lint の JSON
// 書くもの: 標準出力に JSON の 1 行(errors は下書きの summary.errors、counts は分け方ごとの件数、items は warning ごとの path、message、category、compositeRatio(半透明の色を重ねて出し直した比。半透明の色がないときは null)、pass は合格か)。呼び出しの誤りのときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は合格(errors が 0 で、new が 0 件)。1 は不合格。2 は呼び出しの誤りか、JSON を読めない
const fs = require("fs");

// 道具の contrast-ratio と同じ WCAG AA の下限の値で分けるため、4.5 とする。
const MIN = 4.5;

function parseHex(hex) {
  // 道具の message は色を #RRGGBB か #RRGGBBAA で書くため、6 桁の色と、あれば 2 桁の透明度を取る。
  const m = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(hex);
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255, a: m[2] ? parseInt(m[2], 16) / 255 : 1 };
}

function over(top, bottom) {
  const a = top.a;
  // 半透明の色を、画面で見える 1 つの色にするため、透明度で上の色と下の色を混ぜる。
  return { r: top.r * a + bottom.r * (1 - a), g: top.g * a + bottom.g * (1 - a), b: top.b * a + bottom.b * (1 - a), a: 1 };
}

function luminance(c) {
  const f = (v) => {
    const s = v / 255;
    // WCAG の相対輝度の式で、暗い値と明るい値を分けて直す。
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
}

function ratio(x, y) {
  const a = luminance(x);
  const b = luminance(y);
  // WCAG の比の式で、明るい方と暗い方の輝度から比を出す。
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

function parseMessage(message) {
  // 道具は色を message にだけ書くため、message の textColor と backgroundColor の色を取る。
  const m = /textColor \((#[0-9a-f]+)\) on backgroundColor \((#[0-9a-f]+)\)/i.exec(message);
  if (!m) return null;
  const text = parseHex(m[1]);
  const background = parseHex(m[2]);
  return text && background ? { text, background } : null;
}

function key(f) {
  // path と message の 2 つが一字一句同じ warning を同じものとするため、2 つをつないで鍵にする。
  return `${f.path}\n${f.message}`;
}

function contrastKeys(lint) {
  if (!lint || !Array.isArray(lint.findings)) return new Set();
  return new Set(lint.findings.filter((f) => f.rule === "contrast-ratio").map(key));
}

function classify(draftLint, existingLint, ruleLints, backdropHex) {
  const backdrop = parseHex(backdropHex);
  // 半透明の背景に重ねても見える色が 1 つに決まらないため、重ねる背景は不透明の #RRGGBB だけを受ける。
  if (!backdrop || backdrop.a < 1) throw new Error(`重ねる背景の色が #RRGGBB でない: ${backdropHex}`);
  const existing = contrastKeys(existingLint);
  const rules = new Set(ruleLints.flatMap((l) => [...contrastKeys(l)]));
  const items = draftLint.findings.filter((f) => f.rule === "contrast-ratio").map((f) => {
    const c = parseMessage(f.message);
    let composite = null;
    if (c && (c.background.a < 1 || c.text.a < 1)) {
      const bg = over(c.background, backdrop);
      composite = Math.round(ratio(over(c.text, bg), bg) * 100) / 100;
    }
    let category;
    // translucent は道具が重ねずに出した誤った warning なので先に分け、既にある DESIGN.md とルールの文書の値は変えないので existing と rule-document に分け、残りを AI が作った組の new とする。
    if (composite !== null && composite >= MIN) category = "translucent";
    else if (existing.has(key(f))) category = "existing";
    else if (rules.has(key(f))) category = "rule-document";
    else category = "new";
    return { path: f.path, message: f.message, category, compositeRatio: composite };
  });
  const count = (c) => items.filter((i) => i.category === c).length;
  const errors = draftLint.summary.errors;
  return {
    errors,
    counts: { translucent: count("translucent"), existing: count("existing"), "rule-document": count("rule-document"), new: count("new") },
    items,
    pass: errors === 0 && count("new") === 0,
  };
}

function readLint(p) {
  const j = JSON.parse(fs.readFileSync(p, "utf8"));
  if (!Array.isArray(j.findings) || !j.summary || typeof j.summary.errors !== "number") throw new Error(`lint の JSON でない: ${p}`);
  return j;
}

function parseArgs(argv) {
  const a = { draft: null, existing: null, rules: [], backdrop: null };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--draft") a.draft = argv[++i];
    else if (argv[i] === "--existing") a.existing = argv[++i];
    else if (argv[i] === "--rule") a.rules.push(argv[++i]);
    else if (argv[i] === "--backdrop") a.backdrop = argv[++i];
    else throw new Error(`知らない引数: ${argv[i]}`);
  }
  if (!a.draft || !a.backdrop) throw new Error("--draft と --backdrop の 2 つが要る");
  return a;
}

function main() {
  let r;
  try {
    const a = parseArgs(process.argv.slice(2));
    r = classify(readLint(a.draft), a.existing ? readLint(a.existing) : null, a.rules.map(readLint), a.backdrop);
  } catch (e) {
    console.error(`理由: 呼び出しの誤り: ${e.message}`);
    console.error("ユーザーが次にすること: lint の JSON のファイルが design.md lint --format json の出力かと、--backdrop が #RRGGBB の色かを確かめてから、もう一度実行する。");
    process.exit(2);
  }
  console.log(JSON.stringify(r));
  process.exit(r.pass ? 0 : 1);
}

if (require.main === module) main();
module.exports = { parseHex, over, ratio, parseMessage, classify };
