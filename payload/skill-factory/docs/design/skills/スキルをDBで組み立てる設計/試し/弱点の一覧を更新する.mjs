#!/usr/bin/env node
// 目的: スキルごとのツールの、知られた弱点を npm に問い合わせ、日付を固定した一覧(schema.sql の表 sf_known_vuln の行)を書き直す。登録のときは、この一覧と比べるだけで、外へは問い合わせない
// 引数: <スキルを並べたフォルダ>
// 読むもの: 各スキルの SKILL.md の章「前提ツール」と assets/tools.package.json、npm の弱点の一覧(registry.npmjs.org)
// 書くもの: このファイルの 1 つ上のフォルダの schema.sql の、sf_known_vuln の行。1 件でも調べられないときは、書かない
// 終了コード: 0 は書いた。1 は調べられない部品がある。2 は引数の誤り
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dependencyTargets } from './調べる.mjs';
const root = process.argv[2];
if (process.argv.length !== 3 || !fs.existsSync(root)) { console.error('使い方: node 弱点の一覧を更新する.mjs <スキルを並べたフォルダ>'); process.exit(2); }
const SCHEMA = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'schema.sql');
const WEIGHT = { critical: 'CRITICAL', high: 'HIGH', moderate: 'MEDIUM', low: 'LOW', info: 'INFO' };
const today = new Intl.DateTimeFormat('sv-SE').format(new Date());
const targets = new Map(fs.readdirSync(root).sort().filter((n) => fs.existsSync(path.join(root, n, 'SKILL.md'))).flatMap((n) => dependencyTargets(path.join(root, n)).targets).map((t) => [t.key, t.pkg]));
// 部品か組み合わせの 1 件を、空の一時フォルダで npm に問い合わせる(パッケージは入れない)
async function audit(pkg) {
  const dir = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'npm-audit-'));
  const npm = (...args) => new Promise((done) => { execFile('npm', [...args, '--cache', path.join(dir, 'cache'), '--no-fund', '--update-notifier=false'], { cwd: dir, encoding: 'utf8', timeout: 180000, maxBuffer: 1e8 }, (error, stdout, stderr) => done({ error, stdout, stderr })); });
  try {
    fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'known-vuln', version: '0.0.0', private: true, ...pkg }));
    const made = await npm('install', '--package-lock-only', '--ignore-scripts', '--no-audit');
    if (made.error) return { error: made.stderr || String(made.error) };
    const r = await npm('audit', '--json'); let j; try { j = JSON.parse(r.stdout); } catch { return { error: r.stderr }; }
    if (j.error || !j.vulnerabilities) return { error: JSON.stringify(j.error ?? r.stderr) };
    return { vulns: Object.entries(j.vulnerabilities).map(([name, v]) => { const titles = [...new Set(v.via.filter((x) => typeof x === 'object').map((x) => x.title))];
      return { 重さ: WEIGHT[v.severity] ?? 'MEDIUM', 部品: name, 版の範囲: v.range || '不明', 題名: titles.length ? titles.slice(0, 3).join('、') : `${v.via.join('、')} から`, 直し方: v.fixAvailable ? '直した版に上げる。' : '直した版がない。別の部品に替える。' }; }) };
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
const list = [...targets]; const found = new Map(); // 6 件ずつ同時に問い合わせる
await Promise.all(Array.from({ length: 6 }, async () => { while (list.length) { const [key, pkg] = list.shift(); found.set(key, await audit(pkg)); } }));
const rows = []; let bad = 0;
for (const [key, pkg] of targets) {
  const r = found.get(key);
  if (r.error !== undefined) { bad++; console.error(`${key}: 調べられない。${r.error.trim().split('\n')[0]}`); continue; }
  console.log(`${key}: 弱点 ${r.vulns.length} 件`);
  const body = JSON.stringify({ 調べた日: today, ...(key.startsWith('組み合わせ:') ? { 中身: pkg } : {}), 脆弱性: r.vulns });
  rows.push(`  (${[key, today, body].map((x) => `'${x.replaceAll("'", "''")}'`).join(', ')})`);
}
if (bad) process.exit(1);
const sql = fs.readFileSync(SCHEMA, 'utf8'); const head = 'INSERT INTO sf_known_vuln(pkg, checked_on, body) VALUES\n'; const at = sql.indexOf(head) + head.length;
if (at < head.length) throw new Error('schema.sql に sf_known_vuln の行がない');
const end = at + /;[ \t]*(\n|$)/.exec(sql.slice(at)).index;
fs.writeFileSync(SCHEMA, sql.slice(0, at) + rows.join(',\n') + sql.slice(end));
