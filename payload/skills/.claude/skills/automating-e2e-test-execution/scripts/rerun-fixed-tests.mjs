#!/usr/bin/env node
// 目的: 落ちた実行の output ごとに、落ちたテストだけを実行し直して report を確かめ、--prep のときは準備の検査 4 と 5 を実行し直す(step 3-12、5-13)。--outputs なしの --prep は、準備の検査 4 と 5 だけを実行する
// 引数: <工程> [--outputs <output,output,...>] [--prep](--outputs と --prep の少なくとも 1 つを付ける。<e2e のフォルダ> をカレントのフォルダにして実行する)
// 読むもの: cases/<工程>/仕分け.md、テストデータの計画.md、テストケースの場所.txt が指す元の md、lib/auth.setup.e2e.ts、落ちた実行の report.json
// 書くもの: 実行し直した work/results/ の output、work/logs/rerun-<実行の名前>.txt(秘密の語と鍵の形の文字列を持つ行を除く)。標準出力の最後の行に、output ごとの合否と落ちたままのテストの ID の JSON を出す
// 終了コード: 0 はすべて合格、1 は落ちたテストがある、2 は呼び出しの誤りか、読むファイルがない(中止する。標準出力の 1 行目に呼び出しの誤りの行を出し、標準エラーに「理由: 」の行と「ユーザーが次にすること: 」の行を出す)
// ── 確かめる中身(SKILL.md の手順から移した説明) ──
// スクリプトは、`cases/<工程>/仕分け.md` の ID ごとの同じ回の行の分類のすべてがアプリの不具合か保留(…)のテストを、落ちても落ちたままのテストに数えず、前の実行で落ちたテストがすべてその ID の output は、実行せずに合格にする。
// ── 確かめる中身の終わり ──
// cases/<工程>/仕分け.md で、ID ごとの最後の行の分類がアプリの不具合か保留(…)のテストは、落ちても落ちたままのテストに数えない。
// 実行の出力は、秘密の語と鍵の形の文字列を持つ行を除いて work/logs/rerun-<実行の名前>.txt に書く。標準出力の最後の行は、output ごとの合否と落ちたままのテストの ID の JSON とする。
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { e2ePath } from './e2e-layout.mjs';

const [stage, ...rest] = process.argv.slice(2);
// 中止するときは、呼び出しの誤りの行を標準出力に出し、理由とユーザーが次にすることの 2 行を標準エラーに出す。
// ユーザーが次にすることは、--outputs のとき(step 5-13)は output のパスの確かめ、--prep のとき(step 3-12 と、step 5-13 の --prep)は準備の検査 4 と 5 が読むものの確かめとし、
// <e2e のフォルダ> はカレントのフォルダで埋める。--outputs も --prep もないときは、両方を出す。
const stop = (m) => {
  console.log(`呼び出しの誤り: ${m}`);
  const cwd = process.cwd();
  const toDo = [];
  if (outputs.length > 0 || !prep) toDo.push('実行の結果の要約の output のパス');
  if (prep || outputs.length === 0) toDo.push(`\`${path.join(cwd, 'package.json')}\` の scripts に \`e2e\` と \`prep:check\` があるかと、テストデータの計画、場所のファイルが指す元の md、\`${path.join(cwd, 'lib', 'auth.setup.e2e.ts')}\` があるか`);
  console.error(`理由: 実行し直しのスクリプトの呼び出しが誤っているか、読むファイルがない(${m})。`);
  console.error(`ユーザーが次にすること: ${toDo.join('と、')}を確かめてから、もう一度依頼する。`);
  process.exit(2);
};
const USAGE = 'rerun-fixed-tests.mjs <工程> [--outputs <output,output,...>] [--prep](--outputs と --prep の少なくとも 1 つを付ける)';
let outputs = [];
let prep = false;
for (let k = 0; k < rest.length; k++) {
  // --outputs の値を「,」で分け、末尾の / を除き、空の値を除いて、落ちた実行の output の一覧にする。
  if (rest[k] === '--outputs' && rest[k + 1] !== undefined) outputs = rest[++k].split(',').map((s) => s.trim().replace(/\/+$/, '')).filter((s) => s !== '');
  else if (rest[k] === '--prep') prep = true;
  else stop(`知らない引数: ${rest[k]}(${USAGE})`);
}
// 部品を直したあとに準備の検査 4 と 5 だけを流せるように、--prep のときは --outputs を省いてよい。
if (!stage || stage.startsWith('--') || (outputs.length === 0 && !prep)) stop(USAGE);
const read = (p) => { try { return fs.readFileSync(p, 'utf8'); } catch { return stop(`読めない: ${p}`); } };
// 秘密の語(KEY、SECRET、TOKEN、PASSWORD、JWT)と、鍵の形の文字列(eyJ で始まる長い文字列、sk_test_ か sk_live_ で始まる文字列)を持つ行を、ログに書かないための正規表現。
const SECRET = /KEY|SECRET|TOKEN|PASSWORD|JWT|eyJ[A-Za-z0-9_-]{20,}|sk_(test|live)_/;
let pkg;
try { pkg = JSON.parse(read('package.json')); } catch { stop('package.json を JSON として読めない'); }
// e2e を package.json の scripts からだけ呼ぶため、--prep のときは e2e と prep:check もあるかを見る。
for (const s of prep ? ['test:e2e', 'e2e', 'prep:check'] : ['test:e2e']) if (!pkg.scripts?.[s]) stop(`package.json の scripts に ${s} がない`);
// 実行の結果の置き場は、定義 assets/e2e-layout.json の work/results/** から取る。
const RESULTS_DIR = e2ePath('.', 'work/results/**');
for (const o of outputs) {
  // 実行の結果の置き場のほかを読まないため、work/results/ の下のパスで、.. を持たない output だけを受ける。
  if (!o.startsWith(RESULTS_DIR) || o.length === RESULTS_DIR.length || /\s/.test(o) || o.split('/').includes('..')) stop(`output が work/results/ の下のパスでない: ${o}`);
  if (!fs.existsSync(`${o}/report.json`)) stop(`落ちたテストを選ぶ report.json がない: ${o}/report.json`);
}
// 工程ごとのファイルは cases/<工程>/ に置く。元のテストケースの md のパスは、setting-up-e2e-test-data が書いた場所のファイル(cases/<工程>/テストケースの場所.txt)の 1 行目とする。
// 元の md は読むだけで、書き換えない。
// 置き場のパスは、3 つのスキルが同じ中身で持つ定義 assets/e2e-layout.json から取る。
// 定義のパスの末尾の / を外し、後ろに「/<ファイルの名前>」をつないで使う。
const CASES = e2ePath('.', 'cases/<工程>/', { 工程: stage }).replace(/\/$/, '');
const RESULTS = e2ePath('.', 'work/results/**');
const LOGS = e2ePath('.', 'work/logs/**');
const AUTH_SETUP = e2ePath('.', 'lib/auth.setup.e2e.ts');
const SETUP_REPORT = path.join(RESULTS, 'setup', 'report.json');
const PREP_REPORT = path.join(RESULTS, 'prep', 'report.json');
const planPath = `${CASES}/テストデータの計画.md`;
const PLACE = `${CASES}/テストケースの場所.txt`;
// 場所のファイルがないときは、場所のファイルのパスのままにし、--prep のときに次の行で、読むファイルがないとして止める。
const mdPath = fs.existsSync(PLACE) ? fs.readFileSync(PLACE, 'utf8').split('\n')[0].trim() : PLACE;
if (prep) for (const p of [planPath, mdPath, AUTH_SETUP]) if (!fs.existsSync(p)) stop(`読むファイルがない: ${p}`);

// md の最初の表(コードの囲みの外)の、列の名前と行を取り出す。
function firstTable(file) {
  // 行末の CR を除いて行に分け、Windows の改行の md も同じに読む。
  const lines = read(file).split(/\r?\n/);
  // 前に \ がある | は区切りにせず、セルの中のエスケープした | で列がずれないようにする。
  const cells = (s) => s.trim().replace(/^\|/, '').replace(/\|$/, '').split(/(?<!\\)\|/).map((c) => c.trim());
  let fence = false;
  for (let i = 0; i < lines.length; i++) {
    // コードの囲みの始めと終わりの行で、囲みの中かを切り替え、囲みの中の表を読まない。
    if (/^\s*(```|~~~)/.test(lines[i])) { fence = !fence; continue; }
    // 次の行が区切りの行(|、-、:、空白だけの行)の、| で始まる行だけを、表の見出しの行とする。
    if (fence || !lines[i].trim().startsWith('|') || !/^\s*\|[\s:|-]+\|\s*$/.test(lines[i + 1] ?? '')) continue;
    const rows = [];
    for (let k = i + 2; k < lines.length && lines[k].trim().startsWith('|'); k++) rows.push(cells(lines[k]));
    return { cols: cells(lines[i]), rows };
  }
  return stop(`${file} に表がない`);
}

// npm をシェルを通さずに引数の配列で起動する。Windows では、npm の実体の npm-cli.js を node で起動する。
function npm(args) {
  // 標準入力を閉じて、実行が入力を待たずに進むようにし、標準出力と標準エラーを文字列で受けてログに書く。
  const opts = { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1024 * 1024 * 1024 };
  if (process.platform === 'win32') return spawnSync(process.execPath, [path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js'), ...args], opts);
  return spawnSync('npm', args, opts);
}
// report.json がこの実行で新しく書かれたかを、実行の前と後の更新の時刻で見分ける。ないときは null を返す。
const mtime = (p) => { try { return fs.statSync(p, { bigint: true }).mtimeNs; } catch { return null; } };

// コマンドを 1 つ実行し、出力を秘密の行を除いてログに書き、この実行で新しく書かれた report.json の run を返す。
function run(name, file, args) {
  const before = mtime(file);
  const r = npm(args);
  if (r.error) stop(`npm を起動できない: ${r.error.message}`);
  fs.mkdirSync(LOGS, { recursive: true });
  // 実行の出力から、秘密の語と鍵の形を持つ行を除いて書き、秘密の値をログに残さない。
  fs.writeFileSync(path.join(LOGS, `rerun-${name}.txt`), [r.stdout ?? '', r.stderr ?? ''].join(r.stdout?.endsWith('\n') === false ? '\n' : '').split(/\r?\n/).filter((l) => !SECRET.test(l)).join('\n'));
  const after = mtime(file);
  // 前の実行の report.json を、この実行の結果と取り違えないため、実行の前から変わっていない report.json では止める。
  if (after === null || (before !== null && after <= before)) stop(`report.json が書かれていない: ${file}`);
  try { return JSON.parse(fs.readFileSync(file, 'utf8')).run ?? {}; } catch { return stop(`JSON として読めない: ${file}`); }
}

// setup の結果を行のテストと数えないため、選んだテストのうち種類が test のものだけを返す。
const selected = (rep) => (rep.results ?? []).filter((x) => x.selected && x.kind === 'test');
const pre = `${CASES}/${stage}-`;
// 落ちたままのテストを ID で示すため、cases/<工程>/<工程>-<ID>.e2e.ts の形のパスから ID を取り出し、形が違えば null を返す。
const idOf = (f) => (typeof f === 'string' && f.startsWith(pre) && f.endsWith('.e2e.ts') ? f.slice(pre.length, -'.e2e.ts'.length) : null);
// report の確かめ: 選んだテストのすべてが合格し、flaky、interrupted、skipped、run.errors が 0 件。
// except の ID(仕分けで、アプリの不具合か保留に分かれた行)のテストは、落ちても違反にしない。
function report(file, rep, except = new Set()) {
  const v = [];
  const s = rep.summary ?? {};
  const bad = selected(rep).filter((x) => x.status !== 'passed');
  const left = bad.filter((x) => !except.has(idOf(x.file)));
  // 数えない ID の落ちたテストがないときは、もとの確かめを行い、準備の実行と、数えない ID がない実行の確かめを変えない。
  if (left.length === bad.length) {
    if (rep.status !== 'passed') v.push(`${file}: run.status が ${rep.status}`);
    // 落ちたテスト、止まったテスト、時々落ちたテスト、飛ばしたテストがないことを確かめる。
    for (const k of ['failed', 'interrupted', 'flaky', 'skipped']) if (s[k] !== 0) v.push(`${file}: summary.${k} が ${s[k]}`);
    if (!(s.selected > 0) || s.passed !== s.selected) v.push(`${file}: summary.passed が ${s.passed}、selected が ${s.selected}`);
  } else {
    // 数えない ID の落ちたテストがあるときは、failed の件数と run.status を違反にせず、落ちた以外の誤りだけを見る。
    for (const k of ['interrupted', 'flaky', 'skipped']) if (s[k] !== 0) v.push(`${file}: summary.${k} が ${s[k]}`);
    if (!(s.selected > 0)) v.push(`${file}: summary.selected が ${s.selected}`);
    for (const x of left) v.push(`${file}: ${x.file} が ${x.status}`);
  }
  if ((rep.errors ?? []).length > 0) v.push(`${file}: run.errors が ${rep.errors.length} 件`);
  return v;
}
// 仕分けの表の、ID ごとの同じ回の行(最後の行と、最後の行の原因が「役割 <役割>: 」で始まるときは、その直前に続く、原因が「役割 」で始まる違う役割の同じ ID の行)の
// 分類のすべてが、アプリの不具合か保留(…)の ID を集める。
const sortPath = `${CASES}/仕分け.md`;
const sort = firstTable(sortPath);
const sid = sort.cols.indexOf('ID');
const scl = sort.cols.indexOf('分類');
const swhy = sort.cols.indexOf('原因');
if (sid < 0 || scl < 0) stop(`${sortPath} の最初の表に、列「ID」か「分類」がない`);
// 同じ回の、役割ごとの行を見分けるため、原因の頭の「役割 <役割>: 」から役割を取り出す。
const roleOf = (r) => (swhy < 0 ? undefined : String(r[swhy] ?? '').match(/^役割 ([^:]+):/)?.[1]);
const roundOf = (id) => {
  // 同じ回の行の終わりを決めるため、ID の最後の行の位置を探す。
  const last = sort.rows.map((r, k) => (r[sid] === id ? k : -1)).filter((k) => k >= 0).pop();
  const group = [sort.rows[last]];
  // 最後の行が役割の行なら、直前に続く違う役割の同じ ID の役割の行だけを前に追加し、前の回の行を入れない。
  if (roleOf(sort.rows[last])) for (let k = last - 1; k >= 0 && sort.rows[k][sid] === id && roleOf(sort.rows[k]) && !group.some((g) => roleOf(g) === roleOf(sort.rows[k])); k--) group.unshift(sort.rows[k]);
  return group.map((r) => r[scl]);
};
// 同じ回の行の分類のすべてがアプリの不具合か保留(…)の ID だけを数えない ID とし、1 つでも直す役割が残る ID は数える。
const except = new Set([...new Set(sort.rows.map((r) => r[sid]))].filter((id) => roundOf(id).every((c) => /^(アプリの不具合|保留\(テストケースの修正の提案\)|保留\(設計書への質問\))$/.test(c))));

let prepResult = null;
if (prep) {
  const violations = [];
  const failedIds = [];
  // 準備の検査 4 setup: setup と、保存したログインの状態を戻すテストが合格する。
  violations.push(...report(SETUP_REPORT, run('setup', SETUP_REPORT, ['run', 'e2e', '--', 'run', AUTH_SETUP, '--output', path.join(RESULTS, 'setup')])));
  // 準備の検査 5 計画と prep: 計画の ID がテストケースの md と 1 行ずつ同じで、4 つの列が空でなく、作るデータが「なし」でない行ごとの群「[準備] <工程>-<ID>」が合格する。
  const planT = firstTable(planPath);
  const md = firstTable(mdPath);
  if (md.cols.indexOf('ID') < 0) stop(`${mdPath} の最初の表に、列「ID」がない`);
  const mdIds = md.rows.map((r) => r[md.cols.indexOf('ID')]);
  // 準備の検査 5 が読む計画の 5 つの列の位置を探す。
  const c = Object.fromEntries(['ID', '作るデータ', '消し方', '読むデータ', 'fixture'].map((n) => [n, planT.cols.indexOf(n)]));
  for (const [n, i] of Object.entries(c)) if (i < 0) violations.push(`${planPath}: 列「${n}」がない`);
  const planIds = c.ID < 0 ? [] : planT.rows.map((r) => r[c.ID]);
  // 計画の ID がテストケースの md と 1 行ずつ同じかを確かめるため、ID ごとの計画の行の数が 1 でなければ違反にする。
  for (const id of mdIds) { const n = planIds.filter((x) => x === id).length; if (n !== 1) violations.push(`${planPath}: ${id} の行が ${n} 行ある(1 行のはず)`); }
  for (const id of new Set(planIds)) if (!mdIds.includes(id)) violations.push(`${planPath}: ${id} はテストケースの md にない行`);
  for (const r of planT.rows) for (const n of ['作るデータ', '消し方', '読むデータ', 'fixture']) if (c[n] >= 0 && !(r[c[n]] ?? '')) violations.push(`${planPath}: ${r[c.ID] ?? r[0]} の列「${n}」が空`);
  const prepRep = run('prep', PREP_REPORT, ['run', 'prep:check']);
  violations.push(...report(PREP_REPORT, prepRep));
  for (const r of c.ID < 0 || c['作るデータ'] < 0 ? [] : planT.rows) {
    // データを作らない行には準備の群がないので、作るデータが「なし」の行を飛ばす。
    if (r[c['作るデータ']] === 'なし') continue;
    const name = `[準備] ${stage}-${r[c.ID]}`;
    // その行の準備の確かめを見るため、titlePath の最初が群の名前のテストを取り出す。
    const mine = selected(prepRep).filter((x) => (x.titlePath ?? [])[0] === name);
    if (mine.length === 0 || mine.some((x) => x.status !== 'passed')) failedIds.push(r[c.ID]);
    if (mine.length === 0) violations.push(`work/results/prep/report.json: 「${name}」のテストがない`);
    for (const x of mine) if (x.status !== 'passed') violations.push(`work/results/prep/report.json: 「${name}」が ${x.status}`);
  }
  prepResult = { passed: violations.length === 0, failedIds, violations };
}

const runs = [];
for (const output of outputs) {
  // ログのファイルの名前にするため、output の頭の work/results/ を外し、/ を - にする。
  const name = output.slice(RESULTS_DIR.length).replace(/\//g, '-');
  // 前の実行で落ちたテストが、すべて仕分けでアプリの不具合か保留に分かれているときは、実行せずに合格にする。
  let old;
  try { old = JSON.parse(read(`${output}/report.json`)).run ?? {}; } catch { stop(`JSON として読めない: ${output}/report.json`); }
  const oldBad = selected(old).filter((x) => x.status !== 'passed');
  // 直す対象がない実行を行わないため、落ちたテストがすべて数えない ID かを見る。
  if (oldBad.length > 0 && oldBad.every((x) => except.has(idOf(x.file)))) {
    runs.push({ name: `rerun-${name}`, output, passed: true, skipped: true, failedIds: [], violations: [] });
    continue;
  }
  // その output の report.json から、落ちたテストだけを選んで実行し直す。
  const rep = run(name, `${output}/report.json`, ['run', 'test:e2e', '--', '--last-failed', '--output', output]);
  const violations = report(`${output}/report.json`, rep, except);
  // 直す対象の落ちたままのテストを返すため、落ちたテストの ID から、数えない ID を除いて重ねずに集める。
  const failedIds = [...new Set(selected(rep).filter((x) => x.status !== 'passed').map((x) => idOf(x.file)).filter((id) => id && !except.has(id)))];
  // 落ちたテストの ID がないと、次の step で実行し直すテストを決められないので、違反を添えて止める。
  if (violations.length > 0 && failedIds.length === 0) stop(`実行し直し ${output} が落ちたが、落ちたテストの行の ID がない(${violations.join('、')})`);
  runs.push({ name: `rerun-${name}`, output, passed: violations.length === 0, failedIds, violations });
}
if (prepResult) {
  console.log(`準備の検査 setup と計画と prep: ${prepResult.passed ? '合格' : '不合格'}`);
  for (const v of prepResult.violations) console.log(v);
}
for (const r of runs) {
  console.log(`実行し直し ${r.output}: ${r.skipped ? '実行していない(落ちたテストが、すべて仕分けでアプリの不具合か保留)' : r.passed ? '合格' : '不合格'}`);
  for (const v of r.violations) console.log(v);
  if (r.failedIds.length > 0) console.log(`${r.output}: 落ちたままのテスト ${r.failedIds.join(',')}`);
}
console.log(JSON.stringify({ prep: prepResult, outputs: runs }));
process.exit((prepResult?.passed ?? true) && runs.every((r) => r.passed) ? 0 : 1);
