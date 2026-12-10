#!/usr/bin/env node
// e2e のフォルダが前の形の一式かを見分け、前の形のときは、リファレンス references/e2eフォルダの規約.html の表 legacy のうち、一式に実際にある行を、移す手順として出す(step 2-3)。
// 使い方: <e2e のフォルダ> をカレントのフォルダにして node find-legacy-layout.mjs
// 前の形の一式: 直下に e2e.config.ts があり、info/準備情報.json がなく、直下に 準備情報.json か tools/run-e2e.mjs がある(リファレンスの節「前の形から移す手順」)。
// 出力: 前の形のときは、1 行目「前の形の一式: <e2e のフォルダ>」と、移すものごとの「移す: <前の形のパス> → <新しい形のパス>」の行。前の形でないときは「前の形の一式でない」の 1 行。
// スクリプトは、ファイルの名前だけを見て、中身を読まず、動かさず、消さない(移すのは使う人)。
// 終了コード: 0 は前の形の一式でない、1 は前の形の一式(移す手順を出した)、2 はリファレンスを読めない。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const stop = (m) => { console.log(`呼び出しの誤り: ${m}`); process.exit(2); };
if (process.argv.length > 2) stop('find-legacy-layout.mjs(引数を取らない)');
// リファレンスの中の JSON の塊(置き場の決まり)から、直下の 4 ファイルと、前の形から移す表を読む。
const REF = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'references', 'e2eフォルダの規約.html');
let layout;
try {
  const m = fs.readFileSync(REF, 'utf8').match(/<script type="application\/json" id="e2e-layout">([\s\S]*?)<\/script>/);
  layout = JSON.parse(m[1]);
} catch { stop(`リファレンスの置き場の決まりを読めない: ${REF}`); }
if (!Array.isArray(layout.legacy) || !Array.isArray(layout.rootFiles)) stop(`リファレンスが legacy と rootFiles を持たない: ${REF}`);

const isFile = (p) => { try { return fs.statSync(p).isFile(); } catch { return false; } };
const isDir = (p) => { try { return fs.statSync(p).isDirectory(); } catch { return false; } };
const legacy = isFile('e2e.config.ts') && !isFile('info/準備情報.json') && (isFile('準備情報.json') || isFile('tools/run-e2e.mjs'));
if (!legacy) { console.log('前の形の一式でない'); process.exit(0); }

// 山かっこの置き換え(<工程>、<ID>、<番号>)を持つパスの形を、置き換えを順に取り出す正規表現にする。<番号> は数字、<工程> は短いほうから取る。
const HOLE = /<[^>]+>/g;
function patternOf(from) {
  const names = from.match(HOLE) ?? [];
  const src = from.split(HOLE).map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const body = src.map((x, i) => x + (i < names.length ? (names[i] === '<番号>' ? '(\\d+)' : names[i] === '<工程>' ? '(.+?)' : '(.+)') : '')).join('');
  return { names, re: new RegExp(`^${body}$`, 'u') };
}
const fill = (to, names, got) => names.reduce((x, n, i) => x.split(n).join(got[i]), to);
// 直下のファイルを、表の行ごとに、置き換えのない行、置き換えの少ない行の順に当てる。1 つのファイルは、最初に当たった行にだけ数える。
// <補助の設定ファイル> の行は、ほかの行に当たらない直下のファイル(直下の 4 ファイルと、名前が . で始まるファイルを除く)とする。
// tests/ の 試し-<ID>.e2e.* は、試しの間だけのファイルで、移す表に当たらないので数えない。
const AUX = '<補助の設定ファイル>';
const rows = layout.legacy.map((r, at) => ({ ...r, at, ...patternOf(r.from) })).filter((r) => r.from !== AUX);
rows.sort((a, b) => a.names.length - b.names.length || b.from.length - a.from.length);
const list = (d) => { try { return fs.readdirSync(d === '' ? '.' : d); } catch { return []; } };
const used = new Set();
const moves = [];
for (const r of rows) {
  if (r.from.endsWith('/')) { if (isDir(r.from)) { moves.push([r.at, r.from, r.to]); used.add(r.from); } continue; }
  const dir = path.posix.dirname(r.from) === '.' ? '' : path.posix.dirname(r.from);
  for (const n of list(dir).sort()) {
    const p = dir ? `${dir}/${n}` : n;
    if (used.has(p) || !isFile(p) || (dir === 'tests' && n.startsWith('試し-'))) continue;
    const m = p.match(r.re);
    if (!m) continue;
    moves.push([r.at, p, fill(r.to, r.names, m.slice(1))]);
    used.add(p);
  }
}
const ax = layout.legacy.findIndex((r) => r.from === AUX);
if (ax >= 0) for (const n of list('').sort()) if (isFile(n) && !used.has(n) && !layout.rootFiles.includes(n) && !n.startsWith('.')) moves.push([ax, n, layout.legacy[ax].to.split(AUX).join(n)]);
// 移す手順は、リファレンスの表の行の順に出す。
moves.sort((a, b) => a[0] - b[0] || (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0));
console.log(`前の形の一式: ${process.cwd()}`);
for (const [, from, to] of moves) console.log(`移す: ${from} → ${to}`);
process.exit(1);
