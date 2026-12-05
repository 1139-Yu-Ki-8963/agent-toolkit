#!/usr/bin/env node
// 決めてもらう指摘の直し方の案を、決めた基準で並べ、勧める案を決める(step 8-2)。
// 終了コード 0 正常、2 呼び出しの誤り。
const fs = require("fs");
const { contrastRatio } = require("./measure-screen.js");

const COLOR_RE = /#[0-9a-fA-F]{3,8}\b|rgba?\([^)]*\)|\btransparent\b/g;
const BG_PROPS = ["background", "background-color"];

function parseColor(text) {
  const t = String(text).trim().toLowerCase();
  if (t === "transparent") return { r: 0, g: 0, b: 0, a: 0 };
  const h = t.match(/^#([0-9a-f]{3,8})$/);
  if (h) {
    let x = h[1];
    if (x.length === 3 || x.length === 4) x = x.split("").map((c) => c + c).join("");
    if (x.length !== 6 && x.length !== 8) return null;
    return { r: parseInt(x.slice(0, 2), 16), g: parseInt(x.slice(2, 4), 16), b: parseInt(x.slice(4, 6), 16), a: x.length === 8 ? parseInt(x.slice(6, 8), 16) / 255 : 1 };
  }
  const m = t.match(/^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+%?))?\s*\)$/);
  if (!m) return null;
  const a = m[4] === undefined ? 1 : m[4].endsWith("%") ? parseFloat(m[4]) / 100 : +m[4];
  return { r: +m[1], g: +m[2], b: +m[3], a };
}

function sameColor(x, y) {
  return x && y && x.r === y.r && x.g === y.g && x.b === y.b && Math.abs(x.a - y.a) < 0.01;
}

function blend(top, under) {
  if (top.a >= 1) return top;
  const a = top.a;
  return { r: top.r * a + under.r * (1 - a), g: top.g * a + under.g * (1 - a), b: top.b * a + under.b * (1 - a), a: 1 };
}

function readTokenColors(designPath) {
  const lines = fs.readFileSync(designPath, "utf8").split(/\r?\n/);
  const colors = [];
  if (lines[0] !== "---") return colors;
  let inColors = false;
  for (let i = 1; i < lines.length && lines[i] !== "---"; i++) {
    const line = lines[i];
    if (/^\S/.test(line)) inColors = /^colors:\s*$/.test(line);
    else if (inColors) {
      const m = line.match(/^\s+[\w-]+:\s*["']?([^"'#\s][^"']*|#[0-9a-fA-F]{3,8})["']?\s*$/);
      const c = m ? parseColor(m[1]) : null;
      if (c) colors.push(c);
    }
  }
  return colors;
}

function resolveVars(text, vars, depth = 0) {
  if (depth > 5) return String(text);
  return String(text).replace(/var\(\s*(--[A-Za-z0-9_-]+)\s*(?:,\s*([^()]*))?\)/g, (all, name, fallback) => {
    const defs = vars[name];
    if (defs && defs.length > 0) return resolveVars(defs[0].value, vars, depth + 1);
    return fallback !== undefined ? fallback : all;
  });
}

function declsOf(option) {
  const re = /(?<![\w-])([A-Za-z][A-Za-z-]*)\s*:\s*['"`]?((?:[^;,'"`{}\n:()]|\((?:[^()]|\([^()]*\))*\))+?)['"`]?\s*(?=[;,}\n]|$)/g;
  return [...String(option ?? "").matchAll(re)].map((m) => ({ prop: m[1].replace(/[A-Z]/g, (c) => "-" + c.toLowerCase()).toLowerCase(), value: m[2] }));
}

function colorsIn(text) {
  return (String(text).match(COLOR_RE) || []).map(parseColor).filter(Boolean);
}

function pageColors(measured) {
  const page = (measured.find((m) => m.page_background) || {}).page_background;
  const colors = page ? colorsIn(page) : [];
  return colors.length > 0 ? colors : [{ r: 255, g: 255, b: 255, a: 1 }];
}

function measuredFor(finding, option, measured, vars) {
  if (!Array.isArray(measured) || measured.length === 0) return null;
  const page = pageColors(measured);
  const entries = measured.flatMap((m) => m.contrast || []).filter((e) => e.color && e.background);
  if (finding.url && finding.selector) {
    const sels = finding.selector.split(",").map((x) => x.trim());
    let hit = entries.filter((e) => sels.includes(e.selector));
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
  const hit = entries.find((e) => (c0 && sameColor(parseColor(e.color), c0)) || (b0 && colorsIn(e.background).some((c) => sameColor(c, b0))));
  if (hit) return { fg: parseColor(hit.color), bg: colorsIn(hit.background), page };
  return { fg: null, bg: page, page };
}

function judge(finding, option, ctx) {
  const resolved = resolveVars(option, ctx.vars);
  const undefinedVar = /var\(\s*--/.test(resolved);
  const literal = colorsIn(String(option).replace(/var\([^)]*\)/g, ""));
  const usesKnownValues = !undefinedVar && literal.every((c) => c.a === 0 || ctx.tokens.some((t) => sameColor(t, c)));
  const changesDesignMd = /DESIGN\.md/.test(String(option));
  const decls = declsOf(resolved);
  const fgDecl = decls.find((d) => d.prop === "color");
  const bgDecl = decls.find((d) => BG_PROPS.includes(d.prop));
  let ratio = null;
  if (fgDecl || bgDecl) {
    const m = measuredFor(finding, option, ctx.measured, ctx.vars);
    let fg = fgDecl ? colorsIn(fgDecl.value)[0] || null : m ? m.fg : null;
    let bgs = bgDecl ? colorsIn(bgDecl.value) : m ? m.bg : [];
    const under = m ? blend(m.page[0], { r: 255, g: 255, b: 255, a: 1 }) : { r: 255, g: 255, b: 255, a: 1 };
    bgs = bgs.map((b) => blend(b, under));
    if (fg && bgs.length > 0) {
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
    const best = options.slice().sort((a, b) => {
      const x = score(a);
      const y = score(b);
      return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
    })[0];
    out.push({ number: f.number, recommended: best.option, options });
  }
  return out;
}

function parseArgs(argv) {
  const a = { findings: null, design: null, cssVars: null, measured: null, out: null };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--findings") a.findings = argv[++i];
    else if (argv[i] === "--design") a.design = argv[++i];
    else if (argv[i] === "--css-vars") a.cssVars = argv[++i];
    else if (argv[i] === "--measured") a.measured = argv[++i];
    else if (argv[i] === "--out") a.out = argv[++i];
    else throw new Error(`知らない引数: ${argv[i]}`);
  }
  if (!a.findings || !a.design || !a.cssVars || !a.out) throw new Error("--findings、--design、--css-vars、--out が要る");
  return a;
}

function main() {
  try {
    const a = parseArgs(process.argv.slice(2));
    const findings = JSON.parse(fs.readFileSync(a.findings, "utf8"));
    if (!Array.isArray(findings)) throw new Error(`${a.findings} が指摘の配列でない`);
    const vars = JSON.parse(fs.readFileSync(a.cssVars, "utf8")).vars || {};
    const measured = a.measured && fs.existsSync(a.measured) ? JSON.parse(fs.readFileSync(a.measured, "utf8")) : [];
    const result = rank(findings, { vars, tokens: readTokenColors(a.design), measured });
    fs.writeFileSync(a.out, JSON.stringify(result, null, 2));
    console.log(`並べた: ${result.length} 件の決めてもらう指摘`);
  } catch (e) {
    console.log(`呼び出しの誤り: ${e.message}`);
    process.exit(2);
  }
}

if (require.main === module) main();
module.exports = { parseColor, blend, readTokenColors, resolveVars, judge, rank };
