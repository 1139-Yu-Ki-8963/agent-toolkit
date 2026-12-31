#!/usr/bin/env node
'use strict';
// 目的: 共通の本体が、どのスキルのために動いているかを決める。読み込むと、引数 --スキル <フォルダ> を引数の並びから抜き、決まったフォルダを環境変数 SKILL_DIR に入れる(子のプロセスに渡る)
// 順: --スキル、動かしたスクリプトから上の SKILL.md、環境変数 SKILL_DIR、引数の道(スキルの中の決まり、表、定義、スキルのフォルダ)から上の SKILL.md
const fs = require('node:fs');
const path = require('node:path');
const url = require('node:url');

const up = (p) => {
  let d = p;
  // 指した物が 共通/ にまとまって元の場所にないときも、上のフォルダからたどる
  if (path.isAbsolute(d)) while (!fs.existsSync(d) && d !== path.dirname(d)) d = path.dirname(d);
  try { d = fs.realpathSync(d); } catch { return null; }
  for (;;) {
    if (fs.existsSync(path.join(d, 'SKILL.md'))) return d;
    const parent = path.dirname(d);
    if (parent === d) return null;
    d = parent;
  }
};
let found = null;
const at = process.argv.indexOf('--スキル');
if (at > 1 && process.argv[at + 1] !== undefined) { found = path.resolve(process.argv[at + 1]); process.argv.splice(at, 2); }
const fromArgs = () => process.argv.slice(2).filter((a) => /[\\/](scripts|references|assets)[\\/]|SKILL\.md$/.test(a) || (a && fs.existsSync(path.join(a, 'SKILL.md')))).map(up).find(Boolean);
// 引数の道の決まりが 共通/ にまとまって元の場所にないときは、その道の scripts/ の上のフォルダからスキルを決める
const fromMoved = () => process.argv.slice(2).map((a) => {
  const m = a.match(/^(.*)[\\/]scripts[\\/](.+)$/);
  return m && fs.existsSync(path.join(__dirname, m[2])) ? up(path.resolve(m[1])) : null;
}).find(Boolean);
found = found || (process.argv[1] && up(process.argv[1])) || process.env.SKILL_DIR || fromArgs() || fromMoved() || null;
if (found) process.env.SKILL_DIR = found;

exports.dir = () => {
  const d = found || process.env.SKILL_DIR;
  if (!d) throw new Error('理由: どのスキルのために動かすかが分からない。ユーザーが次にすること: 引数 --スキル "<SKILL.md があるフォルダ>" を付けて、もう一度実行する');
  return d;
};
// 前提のツールを入れるコマンド。表は 共通/references/前提ツールの入れ方.md の章「入れるコマンド」だけに置く。表にないとき(読めないときも)は null
exports.入れるコマンド = (name, platform) => {
  const os = { darwin: 'macOS', linux: 'Linux', win32: 'Windows' }[platform];
  const tool = name === 'npm' ? 'node' : name;
  let text;
  try { text = fs.readFileSync(path.join(__dirname, '..', 'references', '前提ツールの入れ方.md'), 'utf8'); } catch (e) { return null; }
  const row = text.split(/\r?\n/).map((l) => l.split('|').map((c) => c.trim())).find((c) => c[1] === tool && c[2] === os);
  return row ? row[3].replace(/`/g, '') : null;
};
// node の版が古いときに、AI が聞いて入れて続けるための、次にすることの文
exports.nodeの次 = () => {
  return '中止せずに、AI が、../共通/references/前提ツールの入れ方.md の章「聞いて入れる」を、「入れるツール」を node として行い(入れてよいかを 1 回だけ聞き、入れるなら AI が入れる)、止まったコマンドを実行し直して続ける。';
};
// CommonJS の入り口が ESM(確かめる.mjs ほか)を require() する前に呼ぶ。require() で ESM を読めない版では、読み込みで落ちるので、確かめる.mjs の openSqlite と同じ理由を出して止める
exports.needSql = () => {
  if (process.features.require_module) return;
  console.error(`理由: Node.js 22.13.0 以上(23 系は 23.5.0 以上)が必要(今の版は ${process.version})`);
  console.error(`ユーザーが次にすること: ${exports.nodeの次()}`);
  process.exit(2);
};
// new URL('../references/…', スキル.anchor()) の形で使う
exports.anchor = () => url.pathToFileURL(path.join(exports.dir(), 'scripts', '_')).href;

// スキルの scripts/、assets/、references/ の下の道で指した物が、共通/ にまとまって元の場所にないときは、共通/ の同じ相対の道の物にする
// assets/ と references/ は、SKILL.md のあるフォルダの直下の物だけを引く(利用者のプロジェクトの同じ名前の道を、共通の物にしないため)
exports.part = (p) => {
  if (fs.existsSync(p)) return p;
  const full = path.resolve(p);
  for (let d = path.dirname(full); d !== path.dirname(d); d = path.dirname(d)) {
    if (!fs.existsSync(path.join(d, 'SKILL.md'))) continue;
    const rel = path.relative(d, full).split(path.sep);
    const to = ['scripts', 'assets', 'references'].includes(rel[0]) && path.join(__dirname, '..', ...rel);
    return to && fs.existsSync(to) ? to : p;
  }
  const m = p.split(path.sep).join('/').match(/\/scripts\/(.+)$/);
  const to = m && path.join(__dirname, m[1]);
  return to && fs.existsSync(to) ? to : p;
};
