#!/usr/bin/env node
// e2e のフォルダが前の形の一式(直下にファイルを並べた e2e/)かを見分け、前の形のときは、一式に実際にあるものの移す手順を出す(step 3-1、10-2)。
// 使い方: node find-legacy-kit.mjs <e2e のフォルダ>
// 前の形の一式: 直下に e2e.config.ts があり、info/準備情報.json がなく、直下に 準備情報.json か tools/run-e2e.mjs があるもの。
// 移す手順の表は、references/e2eフォルダの規約.html の JSON の legacy(前の形と新しい形の組)を読む。<工程> ほかの山かっこは、実際の字に置き換えて出す。
// 直下のファイルのうち、直下の 4 ファイルと legacy のほかの行に当たらないファイル(名前が . で始まるものを除く)は、<補助の設定ファイル> の行で出す。
// スクリプトは、ファイルを動かさず、消さない。移すのは使う人とする。
// 出力: 「前の形の一式: ない」か、「前の形の一式: ある」と、行ごとの「移す手順: <前のパス> を <新しいパス> に移す」と、最後の「移す手順の数: <数>」。
// 終了コード: 0 はどの状態でも(止めない)、2 は呼び出しの誤りか、リファレンスを読めない。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const [dir, ...extra] = process.argv.slice(2);
const stop = (m) => { console.log(`呼び出しの誤り: ${m}`); process.exit(2); };
if (!dir || extra.length > 0) stop('find-legacy-kit.mjs <e2e のフォルダ>');
// e2e のフォルダがないとき(初めての準備)は、前の形の一式もない。
if (!fs.existsSync(dir)) { console.log('前の形の一式: ない'); process.exit(0); }
if (!fs.statSync(dir).isDirectory()) stop(`e2e のフォルダのパスがフォルダでない: ${dir}`);
const ref = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'references', 'e2eフォルダの規約.html');
let layout;
try {
  layout = JSON.parse(fs.readFileSync(ref, 'utf8').match(/<script type="application\/json" id="e2e-layout">([\s\S]*?)<\/script>/)[1]);
} catch { stop(`リファレンスの JSON を読めない: ${ref}`); }
const has = (p) => fs.existsSync(path.join(dir, p));
if (!has('e2e.config.ts') || has('info/準備情報.json') || !(has('準備情報.json') || has('tools/run-e2e.mjs'))) {
  console.log('前の形の一式: ない');
  process.exit(0);
}
console.log('前の形の一式: ある');

// 山かっこの置き換えを持つパスを、名前付きの組の正規表現にする。<工程> は短い方から、ほかは / を含まない 1 つ以上の字に当たる。
function toRegExp(pattern) {
  const names = [];
  let src = '';
  for (const part of pattern.replace(/\/$/, '').split(/(<[^>]+>)/)) {
    if (/^<[^>]+>$/.test(part)) { names.push(part); src += `(${part === '<工程>' ? '[^/]+?' : '[^/]+'})`; }
    else src += part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }
  return { re: new RegExp(`^${src}$`, 'u'), names };
}
const SPARE = '<補助の設定ファイル>';
const rows = layout.legacy.filter((r) => r.from !== SPARE).map((r) => ({ ...r, ...toRegExp(r.from) }));
// 調べる先: 直下のファイルとフォルダと、legacy のファイルの行の頭のフォルダ(tools/、prep/、tests/)の下のファイル。
const list = (d) => (has(d) && fs.statSync(path.join(dir, d)).isDirectory() ? fs.readdirSync(path.join(dir, d)).map((n) => (d === '.' ? n : `${d}/${n}`)) : []);
const subDirs = [...new Set(rows.filter((r) => /^[^/]+\/./.test(r.from)).map((r) => r.from.split('/')[0]))];
const found = [];
for (const p of [...list('.'), ...subDirs.flatMap(list)]) {
  const row = rows.find((r) => r.re.test(p));
  if (row) {
    const m = p.match(row.re);
    let to = row.to;
    row.names.forEach((n, i) => { to = to.replaceAll(n, m[i + 1]); });
    const isDir = row.from.endsWith('/');
    found.push([isDir ? `${p}/` : p, to]);
  } else if (!p.includes('/') && !p.startsWith('.') && !layout.rootFiles.includes(p) && fs.statSync(path.join(dir, p)).isFile()) {
    found.push([p, `lib/${p}`]);
  }
}
for (const [from, to] of found) console.log(`移す手順: ${from} を ${to} に移す`);
console.log(`移す手順の数: ${found.length}`);
