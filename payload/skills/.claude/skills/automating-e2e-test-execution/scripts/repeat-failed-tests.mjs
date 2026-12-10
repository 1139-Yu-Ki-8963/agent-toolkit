#!/usr/bin/env node
// 目的: 落ちたテストを 1 ファイルずつ 5 回続けて実行し、--retries のときは全行を retries 2 で実行する(step 5-1)
// 引数: <工程> --ids <ID,ID,...> [--retries](<e2e のフォルダ> をカレントのフォルダにして実行する)
// 読むもの: cases/<工程>/<工程>-<ID>.e2e.ts、package.json の scripts
// 書くもの: work/results/repeat/<工程>-<ID>/、work/results/retry/、work/logs/<実行の名前>.txt(秘密の語と鍵の形の文字列を持つ行を除く)。標準出力の最後の行に、ID ごとの合格の回数と retries の status の JSON を出す
// 終了コード: 0 は実行できた、2 は呼び出しの誤りか、読むファイルがない
// 実行の出力は、秘密の語と鍵の形の文字列を持つ行を除いて work/logs/ に書く。e2e の実行の結果は work/results/ の下に書く。標準出力の最後の行は、ID ごとの合格の回数と retries の status の JSON とする。
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { e2ePath } from './e2e-layout.mjs';

const [stage, ...rest] = process.argv.slice(2);
const stop = (m) => { console.log(`呼び出しの誤り: ${m}`); process.exit(2); };
const USAGE = 'repeat-failed-tests.mjs <工程> --ids <ID,ID,...> [--retries]';
let ids = [];
let retries = false;
for (let k = 0; k < rest.length; k++) {
  if (rest[k] === '--ids' && rest[k + 1] !== undefined) ids = rest[++k].split(',').map((s) => s.trim()).filter((s) => s !== '');
  else if (rest[k] === '--retries') retries = true;
  else stop(`知らない引数: ${rest[k]}(${USAGE})`);
}
if (!stage || stage.startsWith('--') || ids.length === 0) stop(USAGE);
const SECRET = /KEY|SECRET|TOKEN|PASSWORD|JWT|eyJ[A-Za-z0-9_-]{20,}|sk_(test|live)_/;
let pkg;
try { pkg = JSON.parse(fs.readFileSync('package.json', 'utf8')); } catch { stop('package.json を読めない'); }
if (!pkg.scripts?.['test:e2e']) stop('package.json の scripts に test:e2e がない');
// テストのファイルは cases/<工程>/<工程>-<ID>.e2e.ts。
const fileOf = (id) => e2ePath('.', 'cases/<工程>/<工程>-<ID>.e2e.ts', { 工程: stage, ID: id });
for (const id of ids) if (!fs.existsSync(fileOf(id))) stop(`テストのファイルがない: ${fileOf(id)}`);

// npm をシェルを通さずに引数の配列で起動する。Windows では、npm の実体の npm-cli.js を node で起動する。
function npm(args) {
  const opts = { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1024 * 1024 * 1024 };
  if (process.platform === 'win32') return spawnSync(process.execPath, [path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js'), ...args], opts);
  return spawnSync('npm', args, opts);
}
const mtime = (p) => { try { return fs.statSync(p, { bigint: true }).mtimeNs; } catch { return null; } };

// テストを 1 回実行し、出力を秘密の行を除いてログに書き、この実行で新しく書かれた report.json の選んだテストを返す。
function run(name, output, args) {
  const file = `${output}/report.json`;
  const before = mtime(file);
  const r = npm(['run', 'test:e2e', '--', ...args, '--output', output]);
  if (r.error) stop(`npm を起動できない: ${r.error.message}`);
  fs.mkdirSync('work/logs', { recursive: true });
  fs.writeFileSync(`work/logs/${name}.txt`, [r.stdout ?? '', r.stderr ?? ''].join(r.stdout?.endsWith('\n') === false ? '\n' : '').split(/\r?\n/).filter((l) => !SECRET.test(l)).join('\n'));
  const after = mtime(file);
  if (after === null || (before !== null && after <= before)) stop(`report.json が書かれていない: ${file}`);
  let rep;
  try { rep = JSON.parse(fs.readFileSync(file, 'utf8')).run ?? {}; } catch { stop(`JSON として読めない: ${file}`); }
  return (rep.results ?? []).filter((x) => x.selected && x.kind === 'test');
}

// テストの題名(titlePath の最後)。「A か B」の行は、1 つのファイルが役割ごとのテストを持つので、題名ごとに数える。
const titleOf = (x) => (x.titlePath ?? []).at(-1) ?? '';
const tests = [];
for (const id of ids) {
  const file = fileOf(id);
  const output = `work/results/repeat/${stage}-${id}`;
  const mine = run(`repeat-${stage}-${id}`, output, [file, '--repeat-each', '5']).filter((x) => x.file === file);
  if (mine.length === 0) stop(`${output}/report.json に ${file} のテストがない`);
  const titles = [...new Set(mine.map(titleOf))];
  for (const title of titles) {
    const one = mine.filter((x) => titleOf(x) === title);
    tests.push({ id, file, title: titles.length > 1 ? title : null, output, passed: one.filter((x) => x.status === 'passed').length, total: one.length, retryStatus: null });
  }
}
if (retries) {
  const all = run('retry', 'work/results/retry', ['--retries', '2']);
  for (const t of tests) {
    const mine = all.filter((x) => x.file === t.file && (t.title === null || titleOf(x) === t.title));
    t.retryStatus = mine.length === 0 ? 'ない' : mine.map((x) => x.status).join(',');
  }
}
for (const t of tests) {
  const name = t.title === null ? t.id : `${t.id}(${t.title})`;
  console.log(`${name}: ${t.output} で ${t.total} 回のうち ${t.passed} 回合格`);
  if (t.retryStatus !== null) console.log(`${name}: work/results/retry の status ${t.retryStatus}`);
}
console.log(JSON.stringify({ tests, retryOutput: retries ? 'work/results/retry' : null }));
process.exit(0);
