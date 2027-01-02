#!/usr/bin/env node
// 目的: 壊したデータを、確かめのスクリプトに渡して、並べて動かす。DB は見ない。合否も決めない(終了コードと、出た文だけを返す)
// 引数: <組.json> <結果.json>。組の 1 件は { script, file, list, tools, cwd, sample, trials: [{ value }] }。list は、スクリプトの引数の並びの一覧で、中の file のパスを、値ごとのファイルに替えて渡す
//       --続けて <仕事.json> <結果.json>(このスクリプトが、自分を子として呼ぶときだけ)
// 書くもの: <結果.json>([{ base, trials }])と、値ごとのファイル(<file のフォルダ>/値/<番号>/data.json)
// 動かし方: 先に全部の見本を、1 回ずつ別のプロセスで動かす。見本が 0 で終わらない物は、壊した値を動かさない
//   - 共通の 確かめる.mjs の「形」だけを呼ぶ組: 物ごとに 1 つのプロセスの中で、値ごとに、スクリプトを読み直して入口から動かす(起動と Ajv の読み込みが、時間のほとんどを占めるため)。終了コードは、スクリプトが process.exit に渡した値を、そのまま受け取る。
//     見本と、必ず断られる値(根の型が違う値)を、この動かし方の最初と最後と、別のプロセスの両方で動かし、終了コードか文が違えば止まる。環境変数 BREAK_EACH_PROCESS=1 を付けると、全部を 1 回ずつ別のプロセスで動かす(2 つの動かし方の結果を比べるため)
//   - ほかの組: 値ごとに別のプロセスで動かす。cwd のある組(元の文と比べる物)は、値ごとに元のフォルダを写して、その中で動かす
// 並べる数: 環境変数 BREAK_JOBS。省くと、この機械の CPU の数
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { registerHooks } from 'node:module'; import { spawn } from 'node:child_process'; import { fileURLToPath, pathToFileURL } from 'node:url';
if (process.argv[2] === '--続けて') {
  const [from, to] = process.argv.slice(3); const { script, runs } = JSON.parse(fs.readFileSync(from, 'utf8')); const exit = process.exit.bind(process); const real = { out: process.stdout.write, err: process.stderr.write, argv: process.argv }; const out = []; class Exit { constructor(code) { this.code = code; } }
  // スクリプトだけでなく、スクリプトが読む .mjs の全部を、値ごとに読み直す(部品どうしが輪になって読むので、入口だけを読み直すと、前の値の結果が返る)。node_modules の中は、読み直さない
  let turn = 0; registerHooks({ resolve(name, ctx, next) { const r = next(name, ctx); return r.url.startsWith('file:') && /\.mjs$/.test(r.url) && !r.url.includes('/node_modules/') ? { ...r, url: `${r.url}?${turn}` } : r; } });
  for (const [n, args] of runs.entries()) { turn = n; const r = { status: 0, stdout: '', stderr: '' }; process.argv = [real.argv[0], script, ...args]; process.exitCode = undefined; process.exit = (code) => { throw new Exit(Number(code ?? process.exitCode ?? 0)); };
    process.stdout.write = (x) => { r.stdout += x; return true; }; process.stderr.write = (x) => { r.stderr += x; return true; };
    try { await import(pathToFileURL(script).href); r.status = Number(process.exitCode ?? 0); } catch (e) { if (e instanceof Exit) r.status = e.code; else { r.status = 1; r.stderr += `${e?.stack ?? e}\n`; } }
    finally { process.stdout.write = real.out; process.stderr.write = real.err; process.argv = real.argv; } out.push(r); }
  fs.writeFileSync(to, JSON.stringify(out)); exit(0);
}
const [from, to] = process.argv.slice(2); const units = JSON.parse(fs.readFileSync(from, 'utf8')); const N = Math.max(1, Number(process.env.BREAK_JOBS) || os.availableParallelism()); const each = process.env.BREAK_EACH_PROCESS === '1';
const exec = (args, u, cwd, limit = 60000) => new Promise((done, fail) => {
  const p = spawn(process.execPath, args, { stdio: ['ignore', 'pipe', 'pipe'], timeout: limit, ...(cwd ? { cwd } : {}), env: { ...process.env, SKILL_DATA_CHECK_TOOLS: u.tools } }); let stdout = ''; let stderr = '';
  p.stdout.setEncoding('utf8').on('data', (x) => { stdout += x; }); p.stderr.setEncoding('utf8').on('data', (x) => { stderr += x; }); p.on('error', fail).on('close', (status) => done({ status, stdout, stderr })); });
// 値を、値ごとのファイルに書いて、そのファイルを指す引数の並びを返す
const place = (u, n, value) => { const file = path.join(path.dirname(u.file), '値', String(n), path.basename(u.file)); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(value)); const cwd = u.cwd && path.join(path.dirname(file), '元'); if (cwd) fs.cpSync(u.cwd, cwd, { recursive: true }); return { cwd, list: u.list.map((args) => args.map((a) => { const x = a.split(u.file).join(file); return cwd ? x.split(u.cwd).join(cwd) : x; })) }; };
// 1 つの値を、並びの順に渡す。最初に止まった所の結果を返す。at は、何番目で止まったか
async function one(u, n, value) { let r; const p = place(u, n, value); for (const [at, args] of p.list.entries()) { r = { ...(await exec([u.script, ...args], u, p.cwd)), at }; if (r.status !== 0) return r; } return r; }
const shapeOnly = (u) => !each && !u.cwd && u.list.length === 1 && u.list[0][0] === '形' && u.script.endsWith('/scripts/shared/確かめる.mjs');
// 1 つの物の全部の値を、1 つのプロセスで続けて動かす。最初と最後に、見本と必ず断られる値を動かし、別のプロセスの結果と比べる(前の値が、あとの値の結果に残っていないかも見る)
async function row(u, base) {
  const wrong = await one(u, '断られる値', '根の型が違う値'); if (!wrong.status || !wrong.stderr) throw new Error(`必ず断られる値が、断られない(${u.script}): ${JSON.stringify(wrong).slice(0, 300)}`);
  const dir = path.join(path.dirname(u.file), '値'); const ends = [place(u, '断られる値', '根の型が違う値').list[0], place(u, '見本', u.sample).list[0]]; const runs = [...ends, ...u.trials.map((t, k) => place(u, k, t.value).list[0]), ...ends]; const a = path.join(dir, '仕事.json'); const b = path.join(dir, '結果.json'); fs.writeFileSync(a, JSON.stringify({ script: u.script, runs }));
  const c = await exec([fileURLToPath(import.meta.url), '--続けて', a, b], u, null, 300000); if (c.status !== 0) throw new Error(`続けて動かす子が、終了コード ${c.status}: ${c.stderr.slice(-500)}`); const got = JSON.parse(fs.readFileSync(b, 'utf8'));
  for (const [g, w] of [[got[0], wrong], [got[1], base], [got.at(-2), wrong], [got.at(-1), base]]) if (g.status !== w.status || g.stdout !== w.stdout || g.stderr !== w.stderr) throw new Error(`同じ値の結果が、別のプロセスと、続けて動かしたときで違う(${u.script}): ${JSON.stringify([w, g]).slice(0, 400)}`); return got.slice(2, -2).map((r) => ({ ...r, at: 0 }));
}
const pool = async (jobs) => { let k = 0; await Promise.all(Array.from({ length: N }, async () => { while (k < jobs.length) await jobs[k++](); })); };
const out = units.map(() => ({ base: null, trials: [] }));
await pool(units.map((u, i) => async () => { out[i].base = await one(u, '見本', u.sample); }));
// 時間のかかる組から始める
await pool(units.map((u, i) => [u, i]).filter(([, i]) => out[i].base.status === 0).sort(([a], [b]) => (shapeOnly(b) ? 1 : 0) - (shapeOnly(a) ? 1 : 0) || b.trials.length - a.trials.length).flatMap(([u, i]) => { const run = async (t, k) => { out[i].trials[k] = await one(u, k, t.value); };
  if (shapeOnly(u)) return [async () => { out[i].trials = await row(u, out[i].base); }]; return u.trials.map((t, k) => () => run(t, k)); }));
fs.writeFileSync(to, JSON.stringify(out));
