#!/usr/bin/env node
// 目的: プロジェクトのフォルダ(依頼の文面の値。ないときは、直す対象の SARIF の指摘の一覧の run の properties「プロジェクトのフォルダ」の値。その値もないときは、作業フォルダから親へたどって最初に .git を持つフォルダ。それもないときは作業フォルダ)を絶対パスに決め、フォルダがあるかを確かめ、直さないと決めた箇所の一覧のパスを決める(step 2-3)
// 引数: "<指摘の一覧のフォルダ>" ["<依頼の文面のプロジェクトのフォルダ>"](作業フォルダで実行する。相対パスは、作業フォルダからのパスとして読む)
// 読むもの: <指摘の一覧のフォルダ> の直す対象の SARIF の指摘の一覧(依頼の文面のプロジェクトのフォルダがないときだけ。run の properties「プロジェクトのフォルダ」だけ)、作業フォルダとその親のフォルダの .git があるか
// 書くもの: なし(標準出力に {"プロジェクトのフォルダ": "<絶対パス>", "直さないと決めた箇所の一覧のパス": "<プロジェクトのフォルダ>/ui-check-results/直さないと決めた箇所の一覧.json"} の 1 行の JSON。パスの区切りは /。終了コード 1 と 2 のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行)
// 終了コード: 0 は決めた。1 はプロジェクトのフォルダがない。2 は呼び出しの誤り
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { findTarget, readSarif } = require('./sarif-findings.js');

const stop = (code, reason, next) => { console.error(`理由: ${reason}`); console.error(`ユーザーが次にすること: ${next}`); process.exit(code); };
const argv = process.argv.slice(2);
if (argv.length < 1 || argv.length > 2 || !argv[0]) stop(2, 'find-project-folder.mjs の引数が、指摘の一覧のフォルダと、あってもなくてもよい依頼の文面のプロジェクトのフォルダの形でない。', 'node "<SKILL.md があるフォルダ>/scripts/find-project-folder.mjs" "<指摘の一覧のフォルダ>" ["<プロジェクトのフォルダ>"] の形で、もう一度実行する。');
const [folder, asked] = argv;
const cwd = process.cwd();
const slash = (p) => p.split(path.sep).join('/');

// 指摘の一覧の run の properties「プロジェクトのフォルダ」の値を返す。読めないときと、値がないときは null。
// checking-ui-against-design-md のプロジェクトのフォルダが git の最上位のフォルダの下のフォルダ(例: frontend)のときも、指摘の file の相対パスと直さないと決めた箇所の一覧の場所を、突き合わせと同じフォルダから決めるために、.git より先にこの値を使う
function sarifProject(file) {
  const v = readSarif(file)?.runs?.[0]?.properties?.['プロジェクトのフォルダ'];
  return typeof v === 'string' && v.trim() !== '' ? v.trim() : null;
}

// 作業フォルダから親へたどって最初に .git を持つフォルダを返す。どこにもないときは、作業フォルダを返す
function gitTop(start) {
  for (let d = path.resolve(start); ; ) {
    if (fs.existsSync(path.join(d, '.git'))) return d;
    const p = path.dirname(d);
    if (p === d) return path.resolve(start);
    d = p;
  }
}

let project = asked && asked.trim() !== '' ? asked : null;
if (project === null) project = sarifProject(findTarget(path.resolve(folder))) || gitTop(cwd);
const abs = path.resolve(cwd, project);
if (!fs.statSync(abs, { throwIfNoEntry: false })?.isDirectory()) stop(1, `プロジェクトのフォルダ ${slash(abs)} を決められない。`, '画面のファイルを持つプロジェクトのフォルダを依頼の文に書いて、もう一度依頼する。');
console.log(JSON.stringify({ プロジェクトのフォルダ: slash(abs), 直さないと決めた箇所の一覧のパス: `${slash(abs)}/ui-check-results/直さないと決めた箇所の一覧.json` }));
