#!/usr/bin/env node
// 全行を 2 回続けて流し、1 ファイルずつ流して、流しごとに report と rows を確かめる(step 4-1)。落ちた流しがあっても、すべての流しを最後まで流す。
// 使い方: <e2e のフォルダ> をカレントのフォルダにして node run-e2e-tests.mjs <工程> <テストケースの md>
// 終了コード: 0 はすべて合格、1 は落ちたテストがある、2 は呼び出しの誤りか、読むファイルがない。
// 流しの出力は、秘密の語と鍵の形の文字列を持つ行を除いて logs/<流しの名前>.txt に書く。標準出力の最後の行は、流しの結果の要約の JSON とする。
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const [stage, mdPath, ...extra] = process.argv.slice(2);
const stop = (m) => { console.log(`呼び出しの誤り: ${m}`); process.exit(2); };
if (!stage || !mdPath || extra.length > 0) stop('run-e2e-tests.mjs <工程> <テストケースの md>');
const read = (p) => { try { return fs.readFileSync(p, 'utf8'); } catch { return stop(`読めない: ${p}`); } };
const SECRET = /KEY|SECRET|TOKEN|PASSWORD|JWT|eyJ[A-Za-z0-9_-]{20,}|sk_(test|live)_/;

// md の最初の表(コードの囲みの外)の、列「ID」の値を上から順に取り出す。
function firstTableIds(text) {
  const lines = text.split(/\r?\n/);
  const cells = (s) => s.trim().replace(/^\|/, '').replace(/\|$/, '').split(/(?<!\\)\|/).map((c) => c.trim());
  let fence = false;
  for (let i = 0; i < lines.length; i++) {
    if (/^\s*(```|~~~)/.test(lines[i])) { fence = !fence; continue; }
    if (fence || !lines[i].trim().startsWith('|') || !/^\s*\|[\s:|-]+\|\s*$/.test(lines[i + 1] ?? '')) continue;
    const c = cells(lines[i]).indexOf('ID');
    if (c < 0) stop(`${mdPath} の最初の表に、列「ID」がない`);
    const out = [];
    for (let k = i + 2; k < lines.length && lines[k].trim().startsWith('|'); k++) out.push(cells(lines[k])[c]);
    return out;
  }
  return stop(`${mdPath} に表がない`);
}

const ids = firstTableIds(read(mdPath));
if (ids.length === 0) stop(`${mdPath} の最初の表が 0 行`);
let pkg;
try { pkg = JSON.parse(read('package.json')); } catch { stop('package.json を JSON として読めない'); }
if (!pkg.scripts?.['test:e2e']) stop('package.json の scripts に test:e2e がない');
if (!fs.existsSync('tests')) stop('tests/ がない');

// npm をシェルを通さずに引数の配列で起動する。Windows では、npm の実体の npm-cli.js を node で起動する。
function npm(args) {
  const opts = { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1024 * 1024 * 1024 };
  if (process.platform === 'win32') return spawnSync(process.execPath, [path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js'), ...args], opts);
  return spawnSync('npm', args, opts);
}
const mtime = (p) => { try { return fs.statSync(p, { bigint: true }).mtimeNs; } catch { return null; } };

// 流しを 1 つ流し、出力を秘密の行を除いてログに書き、この流しで新しく書かれた report.json の run を返す。
function run(name, output, args) {
  const file = `${output}/report.json`;
  const before = mtime(file);
  const r = npm(['run', 'test:e2e', '--', ...args, '--output', output]);
  if (r.error) stop(`npm を起動できない: ${r.error.message}`);
  fs.mkdirSync('logs', { recursive: true });
  fs.writeFileSync(`logs/${name}.txt`, [r.stdout ?? '', r.stderr ?? ''].join(r.stdout?.endsWith('\n') === false ? '\n' : '').split(/\r?\n/).filter((l) => !SECRET.test(l)).join('\n'));
  const after = mtime(file);
  if (after === null || (before !== null && after <= before)) stop(`report.json が書かれていない: ${file}`);
  try { return JSON.parse(fs.readFileSync(file, 'utf8')).run ?? {}; } catch { return stop(`JSON として読めない: ${file}`); }
}

// report を確かめ(report)、確かめる行の ID ごとにテストのファイルと report の中のテストを確かめる(rows)。
function check(name, output, rep, want, all) {
  const violations = [];
  const failed = [];
  const s = rep.summary ?? {};
  if (rep.status !== 'passed') violations.push(`run.status が ${rep.status}`);
  for (const k of ['failed', 'interrupted', 'flaky', 'skipped']) if (s[k] !== 0) violations.push(`summary.${k} が ${s[k]}`);
  if (!(s.selected > 0) || s.passed !== s.selected) violations.push(`summary.passed が ${s.passed}、selected が ${s.selected}`);
  if ((rep.errors ?? []).length > 0) violations.push(`run.errors が ${rep.errors.length} 件`);
  const tests = (rep.results ?? []).filter((x) => x.selected && x.kind === 'test');
  const files = fs.readdirSync('tests').filter((f) => f.startsWith(`${stage}-`) && f.endsWith('.e2e.ts'));
  for (const id of want) {
    const file = `tests/${stage}-${id}.e2e.ts`;
    const mine = tests.filter((x) => x.file === file);
    if (!files.includes(`${stage}-${id}.e2e.ts`)) failed.push({ id, file, status: 'ファイルがない' });
    else if (mine.length === 0) failed.push({ id, file, status: 'report の件数 0' });
    else {
      // 「A か B」の行は、1 つのファイルが役割ごとのテストを持つ。すべてが合格のときだけ合格とし、落ちたテストの題名を残す。
      const bad = mine.filter((x) => x.status !== 'passed');
      if (bad.length > 0) failed.push({ id, file, status: bad.map((x) => (mine.length > 1 ? `${x.status}(${(x.titlePath ?? []).at(-1) ?? ''})` : x.status)).join('、') });
    }
  }
  if (all) for (const f of files) { const id = f.slice(stage.length + 1, -'.e2e.ts'.length); if (!ids.includes(id)) failed.push({ id, file: `tests/${f}`, status: 'MD にない行' }); }
  return { name, output, passed: violations.length === 0 && failed.length === 0, failed, violations };
}

const plan = [
  ['all-1', 'results/all-1', [], ids, true],
  ['all-2', 'results/all-2', [], ids, true],
  ...ids.map((id) => [`single-${stage}-${id}`, `results/single/${stage}-${id}`, [`tests/${stage}-${id}.e2e.ts`], [id], false]),
];
const runs = [];
for (const [name, output, args, want, all] of plan) {
  const one = check(name, output, run(name, output, args), want, all);
  runs.push(one);
  if (!one.passed && one.failed.length === 0) stop(`流し ${name} が落ちたが、落ちたテストの行の ID がない(${one.violations.join('、')})`);
}
for (const r of runs) {
  console.log(`流し ${r.name}(${r.output}): ${r.passed ? '合格' : '不合格'}`);
  for (const v of r.violations) console.log(`${r.name}: ${v}`);
  for (const f of r.failed) console.log(`${r.name}: ${f.id} ${f.file} ${f.status}`);
}
console.log(JSON.stringify({ runs }));
process.exit(runs.every((r) => r.passed) ? 0 : 1);
