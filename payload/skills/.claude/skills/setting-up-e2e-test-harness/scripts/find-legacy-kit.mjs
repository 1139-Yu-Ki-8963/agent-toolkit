#!/usr/bin/env node
// 目的: e2e のフォルダが前の形の一式(直下にファイルを並べた e2e/)かと、今の形の e2e/ に名前だけが前の版のファイル(古い名前のファイル)があるかを見分け、あるときは、実際にあるものの移す手順を出す。--places を渡したときは、このスキルが「作る」置き場の 1 つずつに、上書きか新しく作るかを添えて出す
// 引数: "<e2e のフォルダ>" [--places [<工程>]](<工程> を渡さないときは、テストケースに結び付く置き場を除く)
// 読むもの: <e2e のフォルダ> のファイルの一覧、このスクリプトの 1 つ上の assets/e2e-layout.json(scripts/e2e-layout.mjs から)
// 書くもの: なし(移す手順と書く先を標準出力に出す。ファイルを動かさず、消さない)
// 終了コード: 0 はどの状態でも(止めない)。2 は呼び出しの誤り
// 前の形の一式: 直下に e2e.config.ts があり、info/準備情報.json がなく、直下に 準備情報.json か tools/run-e2e.mjs があるもの。
// 移す手順の表は、assets/e2e-layout.json の legacy(前の形と新しい形の組)を、scripts/e2e-layout.mjs を通して読む。<工程> ほかの山かっこは、実際の字に置き換えて出す。
// 直下のファイルのうち、直下の 4 ファイルと legacy のほかの行に当たらないファイル(名前が . で始まるものを除く)は、<補助の設定ファイル> の行で出す。
// 工程ごとの前の記録 記録-<工程>.md は、表に行がないので、このスクリプトが cases/<工程>/記録.json への移す手順にして出す。
// スクリプトは、ファイルを動かさず、消さない。移すのは使う人とする。
// 古い名前のファイル: assets/e2e-layout.json の renamed の from のファイル。e2e のフォルダがないときを除くすべての道で見分ける。スクリプトは、ファイルを動かさず、消さない。
// 書く先: assets/e2e-layout.json の places のうち、create にこのスキル(このスクリプトの 1 つ上のフォルダの名前)を持つ置き場を、places の順に 1 行ずつ出す。
// 書く先のパスは、<e2e のフォルダ> からのパスで、<工程> を渡した工程の字に置き換え、末尾の「/**」の置き場はそのフォルダにし、<工程> のほかの山かっこ(<ID>、<補助の設定ファイル>)が残る置き場は、山かっこの手前のフォルダにする(前の行と同じフォルダになるときは出さない)。
// <工程> を渡さないときは、パスに <工程> を持つ置き場と work/.e2e/try-files/** を出さない。
// 書く先の扱い: パスがあり持ち主が「プロジェクト」なら「上書きしない」、パスがあればほかの持ち主は「上書き」、パスがなければ「新しく作る」。
// 出力: 「前の形の一式: ない」か、「前の形の一式: ある」と、行ごとの「移す手順: <前のパス> を <新しいパス> に移す」と、最後の「移す手順の数: <数>」。そのあとに、「古い名前のファイル: ない」か、「古い名前のファイル: ある」と、行ごとの「移す手順: <古い名前のパス> を <新しい名前のパス> に移す」。--places を渡したときは、そのあとに、行ごとの「書く先: <扱い>: <パス>」と、最後の「書く先の数: <数>」。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { layout } from './e2e-layout.mjs';

// このスクリプトを持つスキルの名前を、スクリプトのフォルダの 1 つ上のフォルダの名前から取るため(2 つのスキルが同じ中身で持つ)
const SKILL = path.basename(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'));
const [dir, ...rest] = process.argv.slice(2);
const stop = (m, fix) => { console.error(`呼び出しの誤り: ${m}。直し方: ${fix}`); process.exit(2); };
const usage = 'node find-legacy-kit.mjs "<e2e のフォルダ>" [--places [<工程>]] の形で実行し直す';
const placesGiven = rest[0] === '--places';
const stage = placesGiven ? rest[1] : undefined;
if (!dir || rest.length > (placesGiven ? 2 : 0) || stage === '') stop('引数の数が違う', usage);
if (fs.existsSync(dir) && !fs.statSync(dir).isDirectory()) stop(`e2e のフォルダのパスがフォルダでない: ${dir}`, 'アプリのリポジトリの e2e/ のフォルダのパスを渡して実行し直す');

// このスキルが作る置き場の 1 つずつを、上書きか新しく作るかを添えて出す。
function printPlaces() {
  if (!placesGiven) return;
  const seen = new Set();
  const out = [];
  for (const p of layout.places.filter((x) => x.create.includes(SKILL))) {
    // 工程を渡さない呼び出しでは、テストケースに結び付く置き場を書かないため
    if (stage === undefined && (p.path.includes('<工程>') || p.path === 'work/.e2e/try-files/**')) continue;
    // 置き場の末尾の /** を / に置き換え、フォルダのパスとして比べるため
    let rel = p.path.replaceAll('<工程>', stage ?? '<工程>').replace(/\/\*\*$/, '/');
    // <ID> や <補助の設定ファイル> のように名前が実行ごとに決まる置き場は、それを置くフォルダで確かめるため
    if (rel.includes('<')) rel = rel.slice(0, rel.lastIndexOf('/', rel.indexOf('<')) + 1);
    if (seen.has(rel)) continue;
    seen.add(rel);
    const exists = fs.existsSync(path.join(dir, rel));
    out.push(`書く先: ${!exists ? '新しく作る' : p.owner === 'プロジェクト' ? '上書きしない' : '上書き'}: ${rel}`);
  }
  for (const l of out) console.log(l);
  console.log(`書く先の数: ${out.length}`);
}
const has = (p) => fs.existsSync(path.join(dir, p));
// 今の形の e2e/ の中で、名前だけが前の版のファイル(renamed の from)を見分ける。前の形の一式の道のあとにも、早く終わる道の前にも置くため、finish の中で行う。
function printRenamed() {
  const hits = (layout.renamed ?? []).filter((r) => has(r.from));
  console.log(`古い名前のファイル: ${hits.length > 0 ? 'ある' : 'ない'}`);
  for (const r of hits) console.log(`移す手順: ${r.from} を ${r.to} に移す`);
}
const finish = (renamed = true) => { if (renamed) printRenamed(); printPlaces(); process.exit(0); };

// e2e のフォルダがないとき(初めての準備)は、前の形の一式も古い名前のファイルもない。
if (!fs.existsSync(dir)) { console.log('前の形の一式: ない'); console.log('古い名前のファイル: ない'); finish(false); }
if (!has('e2e.config.ts') || has('info/準備情報.json') || !(has('準備情報.json') || has('tools/run-e2e.mjs'))) {
  console.log('前の形の一式: ない');
  finish();
}
console.log('前の形の一式: ある');

// 山かっこの置き換えを持つパスを、名前付きの組の正規表現にする。<工程> は短い方から、ほかは / を含まない 1 つ以上の字に当たる。
function toRegExp(pattern) {
  const names = [];
  let src = '';
  // 末尾の / を除いてフォルダの行もファイルの行と同じ形で当て、山かっこの部分とほかの部分に分けるため
  for (const part of pattern.replace(/\/$/, '').split(/(<[^>]+>)/)) {
    // 「結果-<工程>-<番号>.md」で、<工程> が <番号> の字まで取らないように、<工程> だけを短い方から当てるため
    if (/^<[^>]+>$/.test(part)) { names.push(part); src += `(${part === '<工程>' ? '[^/]+?' : '[^/]+'})`; }
    // パスの字を、正規表現の特別な字として読まずにそのままの字で当てるため
    else src += part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }
  // パスの全体だけに当てるため
  return { re: new RegExp(`^${src}$`, 'u'), names };
}
// 名前の決まっていない補助の設定ファイルの行を、legacy の表から除くため
const SPARE = '<補助の設定ファイル>';
const rows = layout.legacy.filter((r) => r.from !== SPARE).map((r) => ({ ...r, ...toRegExp(r.from) }));
// 調べる先: 直下のファイルとフォルダと、legacy のファイルの行の頭のフォルダ(tools/、prep/、tests/)の下のファイル。
const list = (d) => (has(d) && fs.statSync(path.join(dir, d)).isDirectory() ? fs.readdirSync(path.join(dir, d)).map((n) => (d === '.' ? n : `${d}/${n}`)) : []);
// legacy のフォルダの下のファイルの行から頭のフォルダを重ねずに集め、tools/、prep/、tests/ の下も調べるため
const subDirs = [...new Set(rows.filter((r) => /^[^/]+\/./.test(r.from)).map((r) => r.from.split('/')[0]))];
const found = [];
for (const p of [...list('.'), ...subDirs.flatMap(list)]) {
  const row = rows.find((r) => r.re.test(p));
  if (row) {
    // 新しいパスに、実際の工程、ID、番号の字を入れるため
    const m = p.match(row.re);
    let to = row.to;
    // 新しいパスの山かっこを、前のパスから取り出した字に置き換えるため
    row.names.forEach((n, i) => { to = to.replaceAll(n, m[i + 1]); });
    const isDir = row.from.endsWith('/');
    found.push([isDir ? `${p}/` : p, to]);
  // 古い名前の記録のファイル(記録-<名前>.md)を見分けるため
  } else if (/^記録-[^/]+\.md$/.test(p)) {
    // 工程ごとの前の記録(記録-<工程>.md)は、定義の legacy の表に行がないので、ここで cases/<工程>/記録.json への移す手順にする(補助の設定ファイルにしない)
    found.push([p, `cases/${p.slice('記録-'.length, -'.md'.length)}/記録.json`]);
  } else if (!p.includes('/') && !p.startsWith('.') && !layout.rootFiles.includes(p) && fs.statSync(path.join(dir, p)).isFile()) {
    // リファレンスの <補助の設定ファイル> の行のとおり、lib/ に置くため
    found.push([p, `lib/${p}`]);
  }
}
for (const [from, to] of found) console.log(`移す手順: ${from} を ${to} に移す`);
console.log(`移す手順の数: ${found.length}`);
finish();
