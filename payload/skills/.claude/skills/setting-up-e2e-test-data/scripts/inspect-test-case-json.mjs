#!/usr/bin/env node
// 目的: テストケースの JSON を読み、check-test-cases-json.js で形を確かめ、工程、行の ID、元の JSON の絶対パス、場所の JSON のパス、テストベースを JSON で出す。テストケースの JSON は書き換えない
// 引数: "<テストケースの JSON のパス>" "<アプリのリポジトリのパス>"
// 読むもの: <テストケースの JSON のパス>
// 書くもの: なし(JSON を標準出力に出し、中止するときは「理由: 」と「ユーザーが次にすること: 」で始まる 2 行を標準エラーに出す)
// 終了コード: 0 は進めてよい。1 は形が check-test-cases-json.js の決めた形と違うか、行が 0 行。2 は呼び出しの誤り(JSON のパスが「なし」のときを含む)か、読めないか、アプリのリポジトリが git のリポジトリでない
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { readJsonFile, validateCases } from './test-cases-json.mjs';
import { linkProblems } from './test-cases.mjs';

const [jsonPath, appPath] = process.argv.slice(2);
// 中止の表示の「理由」と「ユーザーが次にすること」を、実行者が写せる 2 行で出すため
const abort = (code, reason, next) => { console.error(`理由: ${reason}`); console.error(`ユーザーが次にすること: ${next}`); process.exit(code); };
const stop = (m, fix) => { console.error(`呼び出しの誤り: ${m}。直し方: ${fix}`); process.exit(2); };
// テストケースの JSON のパスは必須なので、「なし」も呼び出しの誤りとする
if (!jsonPath || !appPath || jsonPath === 'なし') stop('引数が足りない', 'node inspect-test-case-json.mjs "<テストケースの JSON のパス>" "<アプリのリポジトリのパス>" の形で実行し直す');
const unreadable = (detail) => abort(2, `テストケースの JSON ${jsonPath} を読めないか、${appPath} が git のリポジトリでない(${detail})。`, 'テストケースの JSON のパスとアプリのリポジトリのパスを確かめてから、もう一度依頼する。');
let obj;
try { obj = readJsonFile(jsonPath); } catch (e) { unreadable(e.message); }
const git = spawnSync('git', ['-C', appPath, 'rev-parse', '--show-toplevel'], { encoding: 'utf8' });
if (git.status !== 0) unreadable(`git のリポジトリでない: ${appPath}`);

const problems = validateCases(obj);
// 形が合ったときだけ、節「テストベースへの指摘」の引用が、テストベースのファイルの行にあるかを確かめる
if (problems.length === 0) problems.push(...linkProblems(jsonPath, obj));
const cases = Array.isArray(obj?.テストケース) ? obj.テストケース : [];
const ids = cases.map((c) => c?.ID).filter((x) => typeof x === 'string');
const stage = typeof obj?.工程 === 'string' ? obj.工程 : '';
const absPath = fs.realpathSync(jsonPath);
const placePath = path.join(path.resolve(appPath), 'e2e', 'cases', stage, 'テストケースの場所.json');
const testBase = Array.isArray(obj?.テストベース) ? obj.テストベース.filter((x) => typeof x === 'string') : [];

const result = { 工程: stage, 形の問題: problems.length === 0 ? 'なし' : problems.slice(0, 5).join(' / '), 行の数: ids.length, '行の ID': ids, '外れの件数': problems.length, '元の JSON の絶対パス': absPath, 場所のファイルのパス: placePath, テストベース: testBase };
console.log(JSON.stringify(result, null, 2));
if (problems.length > 0) {
  for (const p of problems) console.error(p);
  abort(1, `テストケースの JSON ${jsonPath} が、check-test-cases-json.js の決めた形と違う(${problems.length} 件。最初の外れ: ${problems[0]})。`, 'designing-black-box-test-cases でテストケースの JSON を作り直し、ユーザーが承認してから、もう一度依頼する。');
}
if (ids.length === 0) abort(1, `テストケースの JSON ${jsonPath} のテストケースが 0 件である。`, 'designing-black-box-test-cases でテストケースの JSON を作ってから、もう一度依頼する。');
process.exit(0);
