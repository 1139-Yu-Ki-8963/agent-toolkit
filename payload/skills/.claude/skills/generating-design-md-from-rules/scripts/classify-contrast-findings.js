#!/usr/bin/env node
// design.md lint の contrast-ratio の warning を、出どころで 4 つに分ける(step 4-14)。
// 終了コード 0 合格(errors が 0 で、AI が作った組が 0 件)、1 不合格、2 呼び出しの誤り。
const fs = require("fs");

const MIN = 4.5;

function parseHex(hex) {
  const m = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(hex);
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255, a: m[2] ? parseInt(m[2], 16) / 255 : 1 };
}

function over(top, bottom) {
  const a = top.a;
  return { r: top.r * a + bottom.r * (1 - a), g: top.g * a + bottom.g * (1 - a), b: top.b * a + bottom.b * (1 - a), a: 1 };
}

function luminance(c) {
  const f = (v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
}

function ratio(x, y) {
  const a = luminance(x);
  const b = luminance(y);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

function parseMessage(message) {
  const m = /textColor \((#[0-9a-f]+)\) on backgroundColor \((#[0-9a-f]+)\)/i.exec(message);
  if (!m) return null;
  const text = parseHex(m[1]);
  const background = parseHex(m[2]);
  return text && background ? { text, background } : null;
}

function key(f) {
  return `${f.path}\n${f.message}`;
}

function contrastKeys(lint) {
  if (!lint || !Array.isArray(lint.findings)) return new Set();
  return new Set(lint.findings.filter((f) => f.rule === "contrast-ratio").map(key));
}

function classify(draftLint, existingLint, ruleLints, backdropHex) {
  const backdrop = parseHex(backdropHex);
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
    console.log(`呼び出しの誤り: ${e.message}`);
    process.exit(2);
  }
  console.log(JSON.stringify(r));
  process.exit(r.pass ? 0 : 1);
}

if (require.main === module) main();
module.exports = { parseHex, over, ratio, parseMessage, classify };
