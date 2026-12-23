#!/usr/bin/env node
// 目的: 落ちたテストを 1 ファイルずつ 5 回続けて実行し、--retries のときは全行を retries 2 で実行する(step 5-1)
// 引数: <工程> --ids <ID,ID,...> [--retries](<e2e のフォルダ> をカレントのフォルダにして実行する)
// 読むもの: cases/<工程>/<工程>-<ID>.e2e.ts、package.json の scripts
// 書くもの: work/results/repeat/<工程>-<ID>/、work/results/retry/、work/logs/<実行の名前>.txt(秘密の語と鍵の形の文字列を持つ行を除く)。標準出力の最後の行に、ID ごとの合格の回数と retries の status の JSON を出す
// 終了コード: 0 は実行できた、2 は呼び出しの誤りか、読むファイルがない(中止する。標準出力の 1 行目に呼び出しの誤りの行を出し、標準エラーに「理由: 」の行と「ユーザーが次にすること: 」の行を出す)
// 実行の出力は、秘密の語と鍵の形の文字列を持つ行を除いて work/logs/ に書く。e2e の実行の結果は work/results/ の下に書く。標準出力の最後の行は、ID ごとの合格の回数と retries の status の JSON とする。
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { e2ePath } from './e2e-layout.mjs';

const [stage, ...rest] = process.argv.slice(2);
// 中止するときは、呼び出しの誤りの行を標準出力に出し、理由とユーザーが次にすることの 2 行を標準エラーに出す。
const stop = (m) => {
  console.log(`呼び出しの誤り: ${m}`);
  console.error(`理由: 続けて実行するスクリプトの呼び出しが誤っているか、読むファイルがない(${m})。`);
  console.error('ユーザーが次にすること: 実行の結果の要約の落ちたテストの ID を確かめてから、もう一度依頼する。');
  process.exit(2);
};
const USAGE = 'repeat-failed-tests.mjs <工程> --ids <ID,ID,...> [--retries]';
let ids = [];
let retries = false;
for (let k = 0; k < rest.length; k++) {
  // --ids の値を「,」で分け、空の値を除いて、落ちたテストの ID の一覧にする。
  if (rest[k] === '--ids' && rest[k + 1] !== undefined) ids = rest[++k].split(',').map((s) => s.trim()).filter((s) => s !== '');
  else if (rest[k] === '--retries') retries = true;
  else stop(`知らない引数: ${rest[k]}(${USAGE})`);
}
if (!stage || stage.startsWith('--') || ids.length === 0) stop(USAGE);
// 秘密の語(KEY、SECRET、TOKEN、PASSWORD、JWT)と、鍵の形の文字列(eyJ で始まる長い文字列、sk_test_ か sk_live_ で始まる文字列)を持つ行を、ログに書かないための正規表現。
const SECRET = /KEY|SECRET|TOKEN|PASSWORD|JWT|eyJ[A-Za-z0-9_-]{20,}|sk_(test|live)_/;
let pkg;
try { pkg = JSON.parse(fs.readFileSync('package.json', 'utf8')); } catch { stop('package.json を読めない'); }
if (!pkg.scripts?.['test:e2e']) stop('package.json の scripts に test:e2e がない');
// テストのファイルは cases/<工程>/<工程>-<ID>.e2e.ts。
const fileOf = (id) => e2ePath('.', 'cases/<工程>/<工程>-<ID>.e2e.ts', { 工程: stage, ID: id });
const RESULTS = e2ePath('.', 'work/results/**');
const LOGS = e2ePath('.', 'work/logs/**');
const RETRY = path.join(RESULTS, 'retry');
// ほかの工程のテストの合否を混ぜないため、全行の実行は、工程のフォルダのテストだけを選ぶ。
const CASES = e2ePath('.', 'cases/<工程>/', { 工程: stage }).replace(/\/$/, '');
for (const id of ids) if (!fs.existsSync(fileOf(id))) stop(`テストのファイルがない: ${fileOf(id)}`);

// npm をシェルを通さずに引数の配列で起動する。Windows では、npm の実体の npm-cli.js を node で起動する。
function npm(args) {
  // 標準入力を閉じて、実行が入力を待たずに進むようにし、標準出力と標準エラーを文字列で受けてログに書く。
  const opts = { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1024 * 1024 * 1024 };
  if (process.platform === 'win32') return spawnSync(process.execPath, [path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js'), ...args], opts);
  return spawnSync('npm', args, opts);
}
// report.json がこの実行で新しく書かれたかを、実行の前と後の更新の時刻で見分ける。ないときは null を返す。
const mtime = (p) => { try { return fs.statSync(p, { bigint: true }).mtimeNs; } catch { return null; } };

// テストを 1 回実行し、出力を秘密の行を除いてログに書き、この実行で新しく書かれた report.json の選んだテストを返す。
function run(name, output, args) {
  const file = `${output}/report.json`;
  const before = mtime(file);
  const r = npm(['run', 'test:e2e', '--', ...args, '--output', output]);
  if (r.error) stop(`npm を起動できない: ${r.error.message}`);
  fs.mkdirSync(LOGS, { recursive: true });
  // 実行の出力から、秘密の語と鍵の形を持つ行を除いて書き、秘密の値をログに残さない。
  fs.writeFileSync(path.join(LOGS, `${name}.txt`), [r.stdout ?? '', r.stderr ?? ''].join(r.stdout?.endsWith('\n') === false ? '\n' : '').split(/\r?\n/).filter((l) => !SECRET.test(l)).join('\n'));
  const after = mtime(file);
  // 前の実行の report.json を、この実行の結果と取り違えないため、実行の前から変わっていない report.json では止める。
  if (after === null || (before !== null && after <= before)) stop(`report.json が書かれていない: ${file}`);
  let rep;
  try { rep = JSON.parse(fs.readFileSync(file, 'utf8')).run ?? {}; } catch { stop(`JSON として読めない: ${file}`); }
  // setup の結果を数えないため、選んだテストのうち種類が test のものだけを返す。
  return (rep.results ?? []).filter((x) => x.selected && x.kind === 'test');
}

// テストの題名(titlePath の最後)。「A か B」の行は、1 つのファイルが役割ごとのテストを持つので、題名ごとに数える。
const titleOf = (x) => (x.titlePath ?? []).at(-1) ?? '';
const tests = [];
for (const id of ids) {
  const file = fileOf(id);
  const output = path.join(RESULTS, 'repeat', `${stage}-${id}`);
  // 同じファイルを 5 回続けて実行し、時々落ちるかを見る。
  const mine = run(`repeat-${stage}-${id}`, output, [file, '--repeat-each', '5']).filter((x) => x.file === file);
  if (mine.length === 0) stop(`${output}/report.json に ${file} のテストがない`);
  // 「A か B」の行の役割ごとのテストを見分けるため、題名を重ねずに集める。
  const titles = [...new Set(mine.map(titleOf))];
  for (const title of titles) {
    const one = mine.filter((x) => titleOf(x) === title);
    // 題名は 2 つ以上のときだけ持たせ、毎回落ちる役割を、ほかの役割の合格で時々落ちるに見せない。
    tests.push({ id, file, title: titles.length > 1 ? title : null, output, passed: one.filter((x) => x.status === 'passed').length, total: one.length, retryStatus: null });
  }
}
if (retries) {
  // 時々落ちるかを retries の status で見るため、retries 2 で全行を実行する。
  const all = run('retry', RETRY, [`${CASES}/`, '--retries', '2']);
  for (const t of tests) {
    const mine = all.filter((x) => x.file === t.file && (t.title === null || titleOf(x) === t.title));
    // 次の step が status が flaky かを見るため、ないときは「ない」、2 件以上は「,」でつないで記録する。
    t.retryStatus = mine.length === 0 ? 'ない' : mine.map((x) => x.status).join(',');
  }
}
for (const t of tests) {
  const name = t.title === null ? t.id : `${t.id}(${t.title})`;
  console.log(`${name}: ${t.output} で ${t.total} 回のうち ${t.passed} 回合格`);
  if (t.retryStatus !== null) console.log(`${name}: work/results/retry の status ${t.retryStatus}`);
}
console.log(JSON.stringify({ tests, retryOutput: retries ? RETRY : null }));
process.exit(0);
