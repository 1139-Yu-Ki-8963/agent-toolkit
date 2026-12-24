#!/usr/bin/env node
// 目的: 直しの案の JSON の files に status が「書く」のファイルがあるときに、プロジェクトの package.json の scripts の build、typecheck、test のうちあるものを、この順に `npm --prefix "<project>" run <名前>` で実行し、確かめのコマンドの結果を出す(step 3-13)
// 引数: "<一時フォルダのパス>"
// 読むもの: <一時フォルダのパス>/直しの案.json の project と files の status、<project>/package.json(あるとき)
// 書くもの: なし(確かめのコマンドが作るファイルは、プロジェクトの決まりのまま残す。標準出力に、確かめのコマンドの結果 [{"command": "<コマンド>", "code": <終了コード>}] の 1 行の JSON。「書く」のファイルが 0 件か、package.json がないか、3 つの名前のどれもないときは []。終了コード 1 と 2 のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行)
// 終了コード: 0 は実行したコマンドがすべて 0 で終わったか、実行するコマンドがない。1 は package.json を読めないか JSON として読めない、または失敗したコマンドがある。2 は呼び出しの誤りか、直しの案の JSON を読めない
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const stop = (code, reason, next) => { console.error(`理由: ${reason}`); console.error(`ユーザーが次にすること: ${next}`); process.exit(code); };
const argv = process.argv.slice(2);
if (argv.length !== 1 || !argv[0]) stop(2, 'run-checks.mjs の引数が、一時フォルダのパス 1 つでない。', 'node "<SKILL.md があるフォルダ>/scripts/run-checks.mjs" "<一時フォルダのパス>" の形で、もう一度実行する。');
const planPath = path.join(argv[0], '直しの案.json');
let plan;
try { plan = JSON.parse(fs.readFileSync(planPath, 'utf8')); } catch { stop(2, `${planPath} を読めないか、JSON として読めない。`, 'step 3-2 から、もう一度返事をする。'); }
if (typeof plan?.project !== 'string' || plan.project === '' || !Array.isArray(plan.files)) stop(2, `${planPath} が project と files を持たない。`, 'step 3-2 から、もう一度返事をする。');
const done = (results) => { console.log(JSON.stringify(results)); process.exit(0); };
if (!plan.files.some((f) => f?.status === '書く')) done([]);

const project = plan.project;
const pkgPath = path.join(project, 'package.json');
if (!fs.existsSync(pkgPath)) done([]);
let pkg;
try { pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')); } catch { stop(1, `${pkgPath} を読めないか、JSON として読めない。`, `${pkgPath} を確かめてから、もう一度確かめのコマンドを実行する。`); }
const names = ['build', 'typecheck', 'test'].filter((n) => typeof pkg?.scripts?.[n] === 'string');
const results = [];
for (const name of names) {
  const command = `npm --prefix "${project}" run ${name}`;
  // Windows の npm はバッチのファイル npm.cmd で、新しい node はバッチのファイルをシェルなしで起こせないので、Windows だけは node の隣の npm-cli.js を node で起こす。どちらの OS も、シェルを通さずに起こす
  const r = process.platform === 'win32'
    ? spawnSync(process.execPath, [path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js'), '--prefix', project, 'run', name], { encoding: 'utf8' })
    : spawnSync('npm', ['--prefix', project, 'run', name], { encoding: 'utf8' });
  const code = r.status ?? 1;
  results.push({ command, code });
  if (code !== 0) {
    // 中止の表示の理由の 1 行に入るように、出力の最後の 20 行を「 / 」でつなぐ
    const tail = `${r.stdout ?? ''}${r.stderr ?? ''}${r.error ? String(r.error.message) : ''}`.split(/\r?\n/).filter((l) => l.trim() !== '').slice(-20).join(' / ');
    stop(1, `確かめのコマンド \`${command}\` が失敗した(終了コード ${code}、出力の最後の 20 行: ${tail})。`, '失敗の出力を見て画面のファイルを直してから、もう一度確かめのコマンドを実行する。');
  }
}
done(results);
