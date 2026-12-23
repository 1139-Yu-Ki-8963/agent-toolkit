// 目的の絵を、場面の定義から 1 つで完結した SVG にする。大きさ、区画、色、文字の大きさはこのファイルが固定し、
// 場面の定義が持つのは、どの形を、どの区画の、どこに置くかと、添え書きの文と位置だけ。
// 定義: { items: [ { t: <形>, z: 1|2|3, x, y, w, h, ... } ] }。x と y は区画の左上からの位置(px)。
// 文字(name, note)の x は行の中央、y は行の上端。
// 出力を表す形(紙、フォルダ、吹き出し、ブラウザの窓、端末の窓、札)は、out に出力の名前(データの出力の名前そのまま)を持つ。出力を表さない形は持たない。

export const WIDTH = 1120;
export const HEIGHT = 640;
const NAVY = "#1B2A41", BLUE = "#1D4ED8", RED = "#C62828", BROWN = "#7A3410", ORANGE = "#FCE7D2", GRAY = "#9BA6BB", LIGHT = "#E9EDF4", WHITE = "#FFFFFF";
const FILLS = { gray: GRAY, light: LIGHT, blue: BLUE, red: RED, brown: BROWN, orange: ORANGE };
const ZONE_Y = 96, ZONE_H = 512, HEAD_H = 52;
const ZONES = [
  { x: 32, w: 240, fill: "#F1F3F7", name: "スキルの前", dot: NAVY },
  { x: 288, w: 544, fill: "#E6EEFC", name: "実行中", dot: BLUE },
  { x: 848, w: 240, fill: "#F1F3F7", name: "実行後", dot: NAVY },
];
// 区画の間の太い矢印の高さ(絵の上端から)。区画の中のこの帯には、何も置けない
const ARROW_Y = 352, BAND = 22, BAND_IN = 16;

// 形ごとに、場面の定義が持てる項目。ここにない項目(色や文字の大きさ)は止める
const BOX = ["x", "y", "w", "h"];
const KEYS = {
  browser: [...BOX, "out"], paper: [...BOX, "lines", "rows", "out"], folder: [...BOX, "out"], person: BOX, key: BOX, db: BOX, robot: BOX, magnifier: BOX,
  bubble: [...BOX, "lines", "out"], bang: ["x", "y", "d"], check: ["x", "y", "d"], arrow: ["x1", "y1", "x2", "y2"],
  bar: [...BOX, "color"], alert: BOX, cond: [...BOX, "text"], name: ["x", "y", "text", "warn"], note: ["x", "y", "lines", "small", "warn"],
  panel: BOX, chip: [...BOX, "color", "out"], terminal: [...BOX, "out"], ruler: BOX, swatches: BOX, options: [...BOX, "kind", "marks"], sign: ["x", "y", "d", "kind"], lens: ["x", "y", "d"], line: ["x1", "y1", "x2", "y2"],
};
const SIGNS = new Set(["plus", "minus", "arrow", "both", "cross", "tick", "none", "a11y", "braces", "gear", "pencil", "empty"]);
// 中に文字を置ける形
const HOLDERS = new Set(["browser", "paper", "bubble", "alert", "cond", "panel", "chip", "terminal", "lens"]);
const ROWS = new Set(["ok", "ng", "bad", "line"]);

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
// 文字の幅の見積もり。全角は 1 字分、半角は 0.62 字分
export const textWidth = (s, size) => [...String(s)].reduce((a, c) => a + (c.codePointAt(0) < 0x2000 ? 0.62 : 1), 0) * size;

const rect = (x, y, w, h, { fill = "none", stroke = "none", sw = 2, rx = 0, dash = "" } = {}) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"${dash ? ` stroke-dasharray="${dash}"` : ""}/>`;
const path = (d, { fill = "none", stroke = NAVY, sw = 2 } = {}) => `<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"/>`;
const circle = (cx, cy, r, { fill = "none", stroke = "none", sw = 2 } = {}) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`;
const text = (x, y, s, size, { bold = false, anchor = "middle", fill = NAVY } = {}) =>
  `<text x="${x}" y="${y}" font-size="${size}"${bold ? ' font-weight="700"' : ""} text-anchor="${anchor}" fill="${fill}">${esc(s)}</text>`;
const okMark = (cx, cy, r) => circle(cx, cy, r, { fill: BLUE }) + path(`M${cx - r * 0.45} ${cy}L${cx - r * 0.1} ${cy + r * 0.38}L${cx + r * 0.5} ${cy - r * 0.35}`, { stroke: WHITE, sw: Math.max(2, r * 0.2) });
const ngMark = (cx, cy, r) => circle(cx, cy, r, { fill: RED }) + path(`M${cx} ${cy - r * 0.5}V${cy + r * 0.12}`, { stroke: WHITE, sw: Math.max(2, r * 0.22) }) + circle(cx, cy + r * 0.52, Math.max(1.2, r * 0.13), { fill: WHITE });

// 形を描く関数。どれも、左上 (x, y) と大きさ (w, h) を受け取る
export const SHAPES = {
  browser: ({ x, y, w, h }) => rect(x, y, w, h, { fill: WHITE, stroke: NAVY, rx: 8 }) + path(`M${x} ${y + 22}H${x + w}`) +
    [12, 24, 36].map((dx) => circle(x + dx, y + 11, 3.5, { fill: GRAY })).join(""),
  paper: ({ x, y, w, h, lines, rows }) => {
    const f = Math.min(18, w * 0.25);
    let out = path(`M${x} ${y}H${x + w - f}L${x + w} ${y + f}V${y + h}H${x}Z`, { fill: WHITE }) + path(`M${x + w - f} ${y}V${y + f}H${x + w}`);
    if (rows) {
      const step = (h - f - 12) / rows.length;
      rows.forEach((r, i) => {
        const cy = y + f + 4 + step * (i + 0.5), size = Math.min(8, step * 0.35);
        const mark = r === "ok" || r === "ng" || r === "bad";
        out += rect(x + 10, cy - 3, w - (mark ? 36 : 20), 6, { fill: r === "bad" ? RED : GRAY, rx: 3 });
        if (r === "ok") out += okMark(x + w - 15, cy, size);
        if (r === "ng") out += path(`M${x + w - 19} ${cy - 4}l8 8m0 -8l-8 8`, { stroke: RED, sw: 3 });
        if (r === "bad") out += rect(x + 5, cy - step * 0.42, w - 10, step * 0.84, { stroke: RED, dash: "5 4", rx: 4 });
      });
    } else {
      const n = lines ?? Math.max(1, Math.floor((h - f - 8) / 16));
      for (let i = 0; i < n; i++) out += rect(x + 10, y + f + 6 + i * ((h - f - 12) / n), (w - 20) * (i % 3 === 2 ? 0.65 : 1), 5, { fill: GRAY, rx: 2.5 });
    }
    return out;
  },
  folder: ({ x, y, w, h }) => path(`M${x} ${y + h}V${y}H${x + w * 0.38}L${x + w * 0.48} ${y + h * 0.18}H${x + w}V${y + h}Z`, { fill: ORANGE, stroke: BROWN }),
  person: ({ x, y, w, h }) => {
    const r = Math.min(w * 0.3, h * 0.22), cx = x + w / 2;
    return circle(cx, y + r, r, { fill: NAVY }) + path(`M${x} ${y + h}C${x} ${y + h * 0.62} ${x + w * 0.2} ${y + r * 2 + 3} ${cx} ${y + r * 2 + 3}S${x + w} ${y + h * 0.62} ${x + w} ${y + h}Z`, { fill: NAVY });
  },
  key: ({ x, y, w, h }) => {
    const r = Math.min(h / 2, w * 0.24), cy = y + h / 2;
    return circle(x + r, cy, r - 2, { fill: ORANGE, stroke: BROWN, sw: 4 }) + circle(x + r, cy, r * 0.28, { fill: BROWN }) +
      path(`M${x + r * 2 - 2} ${cy}H${x + w - 3}M${x + w - 4} ${cy}v${h * 0.3}M${x + w * 0.78} ${cy}v${h * 0.24}`, { stroke: BROWN, sw: 5 });
  },
  db: ({ x, y, w, h }) => {
    const ry = Math.min(12, h * 0.16), rx = w / 2;
    return path(`M${x} ${y + ry}V${y + h - ry}A${rx} ${ry} 0 0 0 ${x + w} ${y + h - ry}V${y + ry}`, { fill: ORANGE, stroke: BROWN }) +
      `<ellipse cx="${x + rx}" cy="${y + ry}" rx="${rx}" ry="${ry}" fill="${ORANGE}" stroke="${BROWN}" stroke-width="2"/>` +
      [0.45, 0.68].map((k) => path(`M${x} ${y + h * k}A${rx} ${ry} 0 0 0 ${x + w} ${y + h * k}`, { stroke: BROWN, sw: 1.5 })).join("");
  },
  robot: ({ x, y, w, h }) => {
    const cx = x + w / 2, head = h * 0.56, top = y + h * 0.12;
    return path(`M${cx} ${top}V${y + 4}`, { sw: 3 }) + circle(cx, y + 4, 4, { fill: BLUE }) +
      rect(x + w * 0.1, top, w * 0.8, head, { fill: NAVY, rx: head * 0.28 }) +
      circle(x + w * 0.34, top + head * 0.45, Math.max(3, w * 0.075), { fill: WHITE }) + circle(x + w * 0.66, top + head * 0.45, Math.max(3, w * 0.075), { fill: WHITE }) +
      path(`M${x + w * 0.38} ${top + head * 0.73}H${x + w * 0.62}`, { stroke: WHITE, sw: 3 }) +
      rect(x + w * 0.22, top + head + 4, w * 0.56, y + h - top - head - 4, { fill: NAVY, rx: 8 });
  },
  magnifier: ({ x, y, w, h }) => {
    const r = Math.min(w, h) * 0.34;
    return path(`M${x + r * 1.7} ${y + r * 1.7}L${x + w - 4} ${y + h - 4}`, { sw: 7 }) + circle(x + r + 2, y + r + 2, r, { stroke: NAVY, sw: 5 });
  },
  bubble: ({ x, y, w, h, lines }) => {
    const b = y + h - 14, n = lines ?? 0;
    let out = path(`M${x + 12} ${y}H${x + w - 12}Q${x + w} ${y} ${x + w} ${y + 12}V${b - 12}Q${x + w} ${b} ${x + w - 12} ${b}H${x + 44}L${x + 22} ${y + h}L${x + 26} ${b}H${x + 12}Q${x} ${b} ${x} ${b - 12}V${y + 12}Q${x} ${y} ${x + 12} ${y}Z`, { fill: WHITE });
    for (let i = 0; i < n; i++) out += rect(x + 12, y + 12 + i * ((h - 38) / Math.max(1, n)), (w - 24) * (i % 2 ? 0.7 : 1), 5, { fill: GRAY, rx: 2.5 });
    return out;
  },
  bang: ({ x, y, d }) => ngMark(x + d / 2, y + d / 2, d / 2),
  check: ({ x, y, d }) => okMark(x + d / 2, y + d / 2, d / 2),
  arrow: ({ x1, y1, x2, y2 }) => {
    const a = Math.atan2(y2 - y1, x2 - x1), p = (da) => `${(x2 - 10 * Math.cos(a + da)).toFixed(1)} ${(y2 - 10 * Math.sin(a + da)).toFixed(1)}`;
    return path(`M${x1} ${y1}L${x2} ${y2}M${p(0.55)}L${x2} ${y2}L${p(-0.55)}`, { sw: 3 });
  },
  bar: ({ x, y, w, h, color = "gray" }) => rect(x, y, w, h, { fill: FILLS[color], rx: Math.min(4, h / 2) }),
  alert: ({ x, y, w, h }) => rect(x, y, w, h, { stroke: RED, dash: "6 4", rx: 6, sw: 2.5 }),
  cond: ({ x, y, w, h }) => rect(x, y, w, h, { stroke: NAVY, dash: "7 5", rx: 10, sw: 1.5 }),
  // 区画の中を段に分ける白い面
  panel: ({ x, y, w, h }) => rect(x, y, w, h, { fill: WHITE, rx: 12 }),
  // 入れるデータ(orange)と、案の札(white)
  chip: ({ x, y, w, h, color }) => rect(x, y, w, h, color === "orange" ? { fill: ORANGE, stroke: BROWN, rx: 8 } : { fill: WHITE, stroke: NAVY, rx: 8 }),
  terminal: ({ x, y, w, h }) => rect(x, y, w, h, { fill: NAVY, rx: 8 }) + path(`M${x + 12} ${y + h * 0.35}l9 ${h * 0.13}l-9 ${h * 0.13}M${x + 27} ${y + h * 0.66}h14`, { stroke: WHITE, sw: 3 }),
  ruler: ({ x, y, w, h }) => rect(x, y, w, h, { fill: ORANGE, stroke: BROWN, rx: 3 }) +
    Array.from({ length: Math.floor((w - 8) / 10) }, (_, i) => path(`M${x + 8 + i * 10} ${y}v${h * (i % 5 ? 0.35 : 0.6)}`, { stroke: BROWN, sw: 1.5 })).join(""),
  swatches: ({ x, y, w, h }) => { const d = Math.min(h, (w - 18) / 4); return [BLUE, NAVY, ORANGE, GRAY].map((c, i) => rect(x + i * (d + 6), y, d, d, { fill: c, rx: 3 })).join(""); },
  // 選ぶ欄の行。kind は check か radio、marks は行ごとの選択の有無(1 か 0)
  options: ({ x, y, w, h, kind, marks }) => marks.map((on, i) => {
    const step = h / marks.length, cy = y + step * (i + 0.5), d = Math.min(14, step * 0.7);
    const box = kind === "radio" ? circle(x + d / 2, cy, d / 2, { fill: WHITE, stroke: NAVY }) + (on ? circle(x + d / 2, cy, d / 4, { fill: BLUE }) : "")
      : rect(x, cy - d / 2, d, d, { fill: on ? BLUE : WHITE, stroke: on ? BLUE : NAVY, rx: 3 }) + (on ? path(`M${x + d * 0.22} ${cy}l${d * 0.2} ${d * 0.2}l${d * 0.36} ${-d * 0.38}`, { stroke: WHITE }) : "");
    return box + rect(x + d + 8, cy - 3, (w - d - 8) * (i % 2 ? 0.7 : 1), 6, { fill: GRAY, rx: 3 });
  }).join(""),
  sign: ({ x, y, d, kind }) => {
    const cx = x + d / 2, cy = y + d / 2, r = d / 2, sw = Math.max(2.5, d * 0.11);
    const line = (p) => path(p, { sw });
    if (kind === "plus") return line(`M${cx - r * 0.6} ${cy}h${r * 1.2}M${cx} ${cy - r * 0.6}v${r * 1.2}`);
    if (kind === "minus") return line(`M${cx - r * 0.6} ${cy}h${r * 1.2}`);
    if (kind === "arrow") return line(`M${x + 2} ${cy}H${x + d - 2}m${-r * 0.55} ${-r * 0.5}l${r * 0.55} ${r * 0.5}l${-r * 0.55} ${r * 0.5}`);
    if (kind === "both") return line(`M${x + 2} ${cy}H${x + d - 2}m${-r * 0.45} ${-r * 0.4}l${r * 0.45} ${r * 0.4}l${-r * 0.45} ${r * 0.4}M${x + 2 + r * 0.45} ${cy - r * 0.4}l${-r * 0.45} ${r * 0.4}l${r * 0.45} ${r * 0.4}`);
    if (kind === "cross") return path(`M${cx - r * 0.55} ${cy - r * 0.55}l${r * 1.1} ${r * 1.1}m0 ${-r * 1.1}l${-r * 1.1} ${r * 1.1}`, { stroke: RED, sw });
    if (kind === "tick") return path(`M${cx - r * 0.6} ${cy}l${r * 0.4} ${r * 0.45}l${r * 0.8} ${-r * 0.9}`, { stroke: BLUE, sw });
    if (kind === "none") return circle(cx, cy, r - 2, { fill: WHITE, stroke: GRAY, sw: 3 });
    if (kind === "empty") return circle(cx, cy, r - 3, { stroke: BROWN, sw }) + path(`M${cx - r * 0.65} ${cy + r * 0.65}L${cx + r * 0.65} ${cy - r * 0.65}`, { stroke: BROWN, sw });
    if (kind === "a11y") return circle(cx, cy, r - 2, { fill: WHITE, stroke: BLUE, sw: 3 }) + circle(cx, cy - r * 0.45, r * 0.12, { fill: NAVY }) +
      path(`M${cx - r * 0.5} ${cy - r * 0.18}H${cx + r * 0.5}M${cx} ${cy - r * 0.18}V${cy + r * 0.12}M${cx - r * 0.3} ${cy + r * 0.6}L${cx} ${cy + r * 0.12}L${cx + r * 0.3} ${cy + r * 0.6}`);
    if (kind === "braces") return line(`M${x + d * 0.34} ${y + 2}q${-d * 0.18} 0 ${-d * 0.18} ${d * 0.2}v${d * 0.12}q0 ${d * 0.14} ${-d * 0.12} ${d * 0.16}q${d * 0.12} ${d * 0.02} ${d * 0.12} ${d * 0.16}v${d * 0.12}q0 ${d * 0.2} ${d * 0.18} ${d * 0.2}M${x + d * 0.66} ${y + 2}q${d * 0.18} 0 ${d * 0.18} ${d * 0.2}v${d * 0.12}q0 ${d * 0.14} ${d * 0.12} ${d * 0.16}q${-d * 0.12} ${d * 0.02} ${-d * 0.12} ${d * 0.16}v${d * 0.12}q0 ${d * 0.2} ${-d * 0.18} ${d * 0.2}`);
    if (kind === "gear") return circle(cx, cy, r * 0.55, { stroke: NAVY, sw: sw * 1.4 }) + circle(cx, cy, r * 0.16, { fill: NAVY }) +
      `<circle cx="${cx}" cy="${cy}" r="${r * 0.82}" fill="none" stroke="${NAVY}" stroke-width="${sw}" stroke-dasharray="${(r * 0.82 * Math.PI / 8).toFixed(2)}"/>`;
    return path(`M${x + 3} ${y + d - 3}l${d * 0.08} ${-d * 0.28}L${x + d * 0.72} ${y + 3}l${d * 0.22} ${d * 0.22}L${x + d * 0.34} ${y + d - 8}Z`, { fill: BROWN, stroke: BROWN });
  },
  // 長い柄を line で足す虫めがねのレンズ
  lens: ({ x, y, d }) => circle(x + d / 2, y + d / 2, d / 2 - 3, { stroke: NAVY, sw: 5 }),
  line: ({ x1, y1, x2, y2 }) => path(`M${x1} ${y1}L${x2} ${y2}`, { sw: 6 }),
};

const inside = (a, b) => a.x >= b.x && a.y >= b.y && a.x + a.w <= b.x + b.w && a.y + a.h <= b.y + b.h;
const cross = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
// 斜めの線は、四角全体でなく、線の通る点で重なりを調べる
const onLine = (b, it) => Array.from({ length: 61 }, (_, i) => ({ x: it.x1 + (it.x2 - it.x1) * i / 60 - 4, y: it.y1 + (it.y2 - it.y1) * i / 60 - 4, w: 8, h: 8 })).some((p) => cross(p, b));

// 項目が占める四角(区画の左上からの位置)
function boxOf(it) {
  if (["bang", "check", "sign", "lens"].includes(it.t)) return { x: it.x, y: it.y, w: it.d, h: it.d };
  if (it.t === "arrow" || it.t === "line") return { x: Math.min(it.x1, it.x2) - 6, y: Math.min(it.y1, it.y2) - 6, w: Math.abs(it.x2 - it.x1) + 12, h: Math.abs(it.y2 - it.y1) + 12 };
  if (it.t === "name" || it.t === "note") {
    const size = it.t === "name" ? 14 : it.small ? 12 : 13, lines = it.t === "name" ? [it.text] : it.lines;
    const w = Math.max(...lines.map((l) => textWidth(l, size)));
    return { x: it.x - w / 2, y: it.y, w, h: lines.length * size * 1.35 };
  }
  return { x: it.x, y: it.y, w: it.w, h: it.h };
}

function checkItem(it, at) {
  const keys = KEYS[it.t];
  if (!keys) return [`${at}: 形「${it.t}」はありません。`];
  const errors = [];
  Object.keys(it).filter((k) => k !== "t" && k !== "z" && !keys.includes(k)).forEach((k) => errors.push(`${at}: ${it.t} は項目「${k}」を持てません。`));
  if (![1, 2, 3].includes(it.z)) errors.push(`${at}: z は 1、2、3 のどれかです。`);
  const optional = ["lines", "rows", "color", "small", "warn", "out"];
  keys.filter((k) => !optional.includes(k) || (it.t === "note" && k === "lines")).forEach((k) => {
    if (k === "kind") { if (it.t === "sign" ? !SIGNS.has(it.kind) : !["check", "radio"].includes(it.kind)) errors.push(`${at}: ${it.t} の kind「${it.kind}」はありません。`); }
    else if (k === "marks") { if (!Array.isArray(it.marks) || !it.marks.length || it.marks.some((m) => m !== 0 && m !== 1)) errors.push(`${at}: marks は 1 と 0 の列です。`); }
    else if (k === "text") { if (typeof it[k] !== "string" || !it[k]) errors.push(`${at}: ${it.t} の text がありません。`); }
    else if (k === "lines" && it.t === "note") { if (!Array.isArray(it.lines) || !it.lines.length || it.lines.length > 2) errors.push(`${at}: 添え書きは 1 行か 2 行です。`); }
    else if (typeof it[k] !== "number") errors.push(`${at}: ${it.t} の ${k} が数ではありません。`);
  });
  if (it.rows && (!Array.isArray(it.rows) || !it.rows.length || it.rows.some((r) => !ROWS.has(r)))) errors.push(`${at}: rows は ${[...ROWS].join("、")} の列です。`);
  if ("out" in it && keys.includes("out") && (typeof it.out !== "string" || !it.out)) errors.push(`${at}: out は出力の名前の文字列です。`);
  if (it.color && !FILLS[it.color]) errors.push(`${at}: 色「${it.color}」はありません。`);
  return errors;
}

// 区画からのはみ出し、矢印との重なり、文字と形の重なりを調べる
export function checkScene(name, def) {
  const items = def?.items;
  if (!Array.isArray(items) || !items.length) return [`目的の絵「${name}」: items がありません。`];
  const errors = [];
  items.forEach((it, i) => errors.push(...checkItem(it, `目的の絵「${name}」の ${i + 1} 件目`)));
  if (errors.length) return errors;
  const label = (i) => `目的の絵「${name}」の ${i + 1} 件目(${items[i].t}${items[i].text ? "「" + items[i].text + "」" : items[i].t === "note" ? "「" + items[i].lines.join("/") + "」" : ""})`;
  items.forEach((it, i) => {
    const b = boxOf(it), zone = ZONES[it.z - 1];
    if (b.x < 6 || b.y < HEAD_H || b.x + b.w > zone.w - 6 || b.y + b.h > ZONE_H - 6) errors.push(`${label(i)}: 区画からはみ出しています。`);
    const y = ARROW_Y - ZONE_Y - BAND, bands = [];
    if (it.z > 1) bands.push({ x: 0, y, w: BAND_IN, h: BAND * 2 });
    if (it.z < 3) bands.push({ x: zone.w - BAND_IN, y, w: BAND_IN, h: BAND * 2 });
    if (it.t !== "cond" && bands.some((r) => cross(b, r))) errors.push(`${label(i)}: 区画の間の矢印に重なります。`);
    // 条件の枠は、文字の行を枠の上の内側に持つ
    if (it.t === "cond" && textWidth(it.text, 13) > it.w - 16) errors.push(`${label(i)}: 条件の文が枠の幅を超えます。`);
  });
  const words = items.map((it, i) => ({ it, i })).filter(({ it }) => it.t === "name" || it.t === "note");
  const conds = items.map((it, i) => ({ it, i })).filter(({ it }) => it.t === "cond");
  words.forEach(({ it, i }) => {
    const b = boxOf(it);
    items.forEach((other, j) => {
      if (i === j || other.z !== it.z) return;
      const o = boxOf(other);
      if (!cross(b, o) || (HOLDERS.has(other.t) && inside(b, o))) return;
      if ((other.t === "line" || other.t === "arrow") && !onLine(b, other)) return;
      if ((other.t === "name" || other.t === "note") && j < i) return;
      errors.push(`${label(i)}: ${j + 1} 件目(${other.t})と重なります。`);
    });
    conds.filter((c) => c.it.z === it.z).forEach((c) => { if (cross(b, { x: c.it.x, y: c.it.y, w: c.it.w, h: 24 })) errors.push(`${label(i)}: 条件の文の行に重なります。`); });
  });
  return errors;
}

// 絵に描いた物を、目的の手順の出力(outputs)と最終的なアウトプット(finals)の名前と突き合わせる
export function checkOutputs(name, def, outputs, finals) {
  const items = def.items, at = `目的の絵「${name}」`;
  const unknown = [...new Set(items.filter((it) => it.out && !outputs.includes(it.out)).map((it) => it.out))];
  const shown = new Set(items.filter((it) => it.z === 3).map((it) => it.out));
  return [
    ...unknown.map((o) => `${at}: 絵に描いた物「${o}」: 同じ名前の出力が無い`),
    ...[...new Set(finals)].filter((f) => !shown.has(f)).map((f) => `${at}: 絵に描いた物「${f}」: 絵に入っていない`),
  ];
}

function bigArrow(from, to) {
  const x1 = from.x + from.w - 12, x2 = to.x + 14;
  return path(`M${x1} ${ARROW_Y}H${x2 - 14}`, { sw: 7 }) + path(`M${x2} ${ARROW_Y}L${x2 - 16} ${ARROW_Y - 13}V${ARROW_Y + 13}Z`, { fill: NAVY, sw: 2 });
}

// 場面の定義から SVG の中身(svg 要素の内側)を作る。skills は目的の手順のスキルの数
export function sceneBody(name, def, skills = 1) {
  let out = rect(0, 0, WIDTH, HEIGHT, { fill: WHITE }) + text(32, 56, name, 22, { bold: true, anchor: "start" });
  ZONES.forEach((z, i) => {
    out += rect(z.x, ZONE_Y, z.w, ZONE_H, { fill: z.fill, rx: 18 }) + circle(z.x + 30, ZONE_Y + 30, 14, { fill: z.dot }) +
      text(z.x + 30, ZONE_Y + 35, i + 1, 14, { bold: true, fill: WHITE }) + text(z.x + 52, ZONE_Y + 36, i === 0 && !skills ? "作業の前" : z.name, 16, { bold: true, anchor: "start" });
  });
  // 形を先に描き、文字をあとに描く
  const isWord = (it) => it.t === "name" || it.t === "note";
  ZONES.forEach((z, i) => {
    const mine = def.items.filter((it) => it.z === i + 1);
    out += `<g transform="translate(${z.x} ${ZONE_Y})">`;
    mine.filter((it) => !isWord(it)).forEach((it) => {
      out += SHAPES[it.t](it);
      if (it.t === "cond") out += text(it.x + 10, it.y + 18, it.text, 13, { anchor: "start" });
    });
    mine.filter(isWord).forEach((it) => {
      const size = it.t === "name" ? 14 : it.small ? 12 : 13, lines = it.t === "name" ? [it.text] : it.lines;
      lines.forEach((l, j) => { out += text(it.x, it.y + size + j * size * 1.35, l, size, { bold: it.t === "name", fill: it.warn ? RED : NAVY }); });
    });
    out += "</g>";
  });
  return out + bigArrow(ZONES[0], ZONES[1]) + bigArrow(ZONES[1], ZONES[2]);
}

export const FONT = "'Noto Sans JP','Hiragino Sans','Yu Gothic',sans-serif";
export const renderScene = (name, def, skills) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}" font-family="${FONT}">${sceneBody(name, def, skills)}</svg>`;
