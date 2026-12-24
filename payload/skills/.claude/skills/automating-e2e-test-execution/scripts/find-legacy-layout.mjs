#!/usr/bin/env node
// 目的: e2e のフォルダが前の形の一式かを見分け、前の形のときは、定義 assets/e2e-layout.json の表 legacy のうち、一式に実際にある行を、移す手順として出す(step 2-3)。ファイルの名前だけを見て、中身を読まず、動かさず、消さない(移すのは使う人)
// 引数: なし(<e2e のフォルダ> をカレントのフォルダにして実行する)
// 読むもの: カレントのフォルダの直下と、定義の legacy の行のフォルダの名前の一覧。scripts/e2e-layout.mjs が読む assets/e2e-layout.json
// 書くもの: なし(前の形のときは、1 行目「前の形の一式: <e2e のフォルダ>」と、移すものごとの「移す: <前の形のパス> → <新しい形のパス>」の行を標準出力に出す。前の形でないときは「前の形の一式でない」の 1 行。終了コード 1 と 2 のときは、標準エラーに、中止の表示に写す「理由: <起きたこと>」と「ユーザーが次にすること: <すること>」の 2 行を出す)
// 終了コード: 0 は前の形の一式でない、1 は前の形の一式(移す手順を出した)、2 は引数の誤りか、定義を読めない
// 前の形の一式: 直下に e2e.config.ts があり、info/準備情報.json がなく、直下に 準備情報.json か tools/run-e2e.mjs がある。
import fs from 'node:fs';
import path from 'node:path';

// 中止するときに、中止の表示に写す理由と、ユーザーが次にすることの 2 行を標準エラーに出して終える。
const abort = (code, reason, next) => { console.error(`理由: ${reason}\nユーザーが次にすること: ${next}`); process.exit(code); };
const stop = (m) => {
  console.log(`呼び出しの誤り: ${m}`);
  abort(2, `前の形の一式を見分けるスクリプトの呼び出しが誤っているか、定義を読めない(呼び出しの誤り: ${m})。`, 'スキルのフォルダに `assets/e2e-layout.json` があるかを確かめ、なければ、スキルを入れ直してから、もう一度依頼する。');
};
if (process.argv.length > 2) stop('find-legacy-layout.mjs(引数を取らない)');
// 直下の 4 ファイルと、前の形から移す表は、3 つのスキルが同じ中身で持つ定義から読む。定義を読めないときは import が投げるので、2 で終える。
let layout, e2ePath;
try { ({ layout, e2ePath } = await import('./e2e-layout.mjs')); } catch (e) { stop(`定義 assets/e2e-layout.json を読めない: ${e.message}`); }
if (!Array.isArray(layout.legacy) || !Array.isArray(layout.rootFiles)) stop('定義 assets/e2e-layout.json が legacy と rootFiles を持たない');
const isFile = (p) => { try { return fs.statSync(p).isFile(); } catch { return false; } };
const isDir = (p) => { try { return fs.statSync(p).isDirectory(); } catch { return false; } };
// 前の形の一式は、直下に e2e.config.ts があり、info/準備情報.json がなく、直下に 準備情報.json か tools/run-e2e.mjs があるフォルダとする。
const legacy = isFile('e2e.config.ts') && !isFile(e2ePath('.', 'info/準備情報.json')) && (isFile('準備情報.json') || isFile('tools/run-e2e.mjs'));
if (!legacy) { console.log('前の形の一式でない'); process.exit(0); }

// 山かっこの置き換え(<工程>、<ID>、<番号>)を持つパスの形を、置き換えを順に取り出す正規表現にする。<番号> は数字、<工程> は短いほうから取る。
const HOLE = /<[^>]+>/g;
function patternOf(from) {
  const names = from.match(HOLE) ?? [];
  // 置き換えのほかの字は、. や - をそのままの字として比べるため、正規表現の字としてエスケープする。
  const src = from.split(HOLE).map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  // tests/<工程>-<ID>.e2e.ts の「結合-TC-001」を、工程「結合」と ID「TC-001」に分けられるようにする。
  const body = src.map((x, i) => x + (i < names.length ? (names[i] === '<番号>' ? '(\\d+)' : names[i] === '<工程>' ? '(.+?)' : '(.+)') : '')).join('');
  // 組み立てた形がパスの全体に当たる正規表現にし、名前の部分を取り出せるようにするため
  return { names, re: new RegExp(`^${body}$`, 'u') };
}
// cases/<工程>/<工程>-<ID>.e2e.ts のように同じ置き換えが 2 回あるパスも埋めるため、置き換えのすべてを取り出した字にする。
const fill = (to, names, got) => names.reduce((x, n, i) => x.split(n).join(got[i]), to);
// 直下のファイルを、表の行ごとに、置き換えのない行、置き換えの少ない行の順に当てる。1 つのファイルは、最初に当たった行にだけ数える。
// <補助の設定ファイル> の行は、ほかの行に当たらない直下のファイル(直下の 4 ファイルと、名前が . で始まるファイルを除く)とする。
// tests/ の 試し-<ID>.e2e.* は、試しの間だけのファイルで、移す表に当たらないので数えない。
const AUX = '<補助の設定ファイル>';
const rows = layout.legacy.map((r, at) => ({ ...r, at, ...patternOf(r.from) })).filter((r) => r.from !== AUX);
// 工程によらない前の記録のファイル(定義の legacy の、info/記録.json へ移す行)を 記録-<工程>.md より先に当て、工程によらない前の準備の確かめのファイル(lib/準備の確かめ.e2e.ts へ移す行)を tests/準備の確かめ-<工程>.e2e.ts より先に当て、tests/準備の確かめ-<工程>.e2e.ts を tests/<工程>-<ID>.e2e.ts より先に当てる。
rows.sort((a, b) => a.names.length - b.names.length || b.from.length - a.from.length);
const list = (d) => { try { return fs.readdirSync(d === '' ? '.' : d); } catch { return []; } };
const used = new Set();
const moves = [];
for (const r of rows) {
  // フォルダの行(services/、results/ ほか)は、フォルダごと移すので、そのフォルダがあるかだけを見る。
  if (r.from.endsWith('/')) { if (isDir(r.from)) { moves.push([r.at, r.from, r.to]); used.add(r.from); } continue; }
  const dir = path.posix.dirname(r.from) === '.' ? '' : path.posix.dirname(r.from);
  // 出す順を決まった順にするため、フォルダの中の名前を名前の順に回す。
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
// 直下のファイルを名前の順に調べ、移す手順の順を毎回同じにするため
if (ax >= 0) for (const n of list('').sort()) if (isFile(n) && !used.has(n) && !layout.rootFiles.includes(n) && !n.startsWith('.')) moves.push([ax, n, layout.legacy[ax].to.split(AUX).join(n)]);
// 移す手順は、定義の表の行の順に出す。
moves.sort((a, b) => a[0] - b[0] || (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0));
console.log(`前の形の一式: ${process.cwd()}`);
// 定義の行が note を持つときは、ファイルを移すだけで済まない手順として、移す行の次に出す。
for (const [at, from, to] of moves) { console.log(`移す: ${from} → ${to}`); if (layout.legacy[at].note) console.log(`  あわせて: ${layout.legacy[at].note}`); }
// 中止の表示の移す手順は、標準出力の「移す:」の行のすべてとし、note を持つ行は、その note を括弧で添える。
const steps = moves.map(([at, from, to]) => `移す: ${from} → ${to}${layout.legacy[at].note ? `(あわせて: ${layout.legacy[at].note})` : ''}`).join('、');
abort(1, `${process.cwd()} が前の形の一式で、このスキルの置き場(info/、lib/、cases/<工程>/、secrets/、work/、reports/)と違う。`,
  `次の移す手順のとおりに、ファイルとフォルダを新しい置き場に移し(このスキルは移さず、消さない)、リポジトリの外に前のパスワードのファイルがあるときは、その中身を \`secrets/users.env\` の利用者ごとの 3 行(\`E2E_USER_<名前>_ID\`、\`_ROLE\`、\`_PASSWORD\`)の形に書き直して置いてから、setting-up-e2e-test-harness から実行し直し、もう一度依頼する。移す手順: ${steps || 'なし'}`);
