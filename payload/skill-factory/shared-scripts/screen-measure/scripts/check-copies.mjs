#!/usr/bin/env node
// 目的: 共通ファイルの一覧の各スキルが持つ screen-measure の写しが、正本と 1 字も違わないかをバイト比較で確かめ、違う写しを 1 行ずつ出す。スキルの置き場は、リポジトリの根からの相対の場所で読み、リポジトリをどのフォルダに置いても同じ結果にする
// 引数: なし。環境変数 SCREEN_MEASURE_DIR で正本のフォルダを、環境変数 SCREEN_MEASURE_ROOT でリポジトリの根を替えられる
// 読むもの: 正本のフォルダの 対象のスキル.json(ないときは、リポジトリの根の shared-files.local.json が指す一覧)と、正本と各スキルのフォルダの scripts の 2 本(open-screen.mjs、screen-collect.mjs)とそのテストと、テストが読む scripts/tests/sample-app/ の下のすべてのファイル。リポジトリの根は、正本のフォルダから上へたどって最初に見つかる、.git があるフォルダとする
// 書くもの: なし(標準出力に食い違う写しの一覧を出す)
// 終了コード: 0 は、すべて同じ(0 本のスキルでも 0)。1 は、食い違う写しか、写しがないスキルがある。2 は、対象のスキル.json を読めないか、~ で始まるパスか絶対パスがあるか、リポジトリの根が見つからない
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const NAMES = ['open-screen', 'screen-collect'];
export const DEFAULT_FILES = NAMES.flatMap((n) => [`scripts/${n}.mjs`, `scripts/tests/${n}.test.mjs`]);
// テストが読むテスト用のデータ(正本の scripts/tests/sample-app/ の下のすべてのファイル)も、写すファイルにする
export const DATA_DIR = 'scripts/tests/sample-app';
export function dataFiles(dir) {
  const out = [];
  const walk = (rel) => {
    const abs = path.join(dir, rel);
    if (!fs.existsSync(abs)) return;
    for (const ent of fs.readdirSync(abs, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const r = `${rel}/${ent.name}`;
      if (ent.isDirectory()) walk(r); else out.push(r);
    }
  };
  walk(DATA_DIR);
  return out;
}
// この PC だけの設定。リポジトリの根の shared-files.local.json に、一覧のファイル(catalog)と、根のほかにスキルを探すフォルダ(bases)を、根からの相対の場所で書く。ファイルがなければ、根の下だけを探す
function readSetting(root) {
  const file = path.join(root, 'shared-files.local.json');
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
}

// ~ で始まるパスと、絶対パス(/ で始まるものと、ドライブ名で始まるもの)
export function isAbsoluteOrHome(p) {
  return p.startsWith('~') || path.isAbsolute(p) || /^[A-Za-z]:[\\/]/.test(p);
}

// 正本のフォルダから上へたどり、最初に見つかった .git があるフォルダ。環境変数 SCREEN_MEASURE_ROOT があるときは、そのフォルダ
export function findRoot(dir) {
  if (process.env.SCREEN_MEASURE_ROOT) return path.resolve(process.env.SCREEN_MEASURE_ROOT);
  let d = path.resolve(dir);
  for (;;) {
    if (fs.existsSync(path.join(d, '.git'))) return d;
    const up = path.dirname(d);
    if (up === d) return null;
    d = up;
  }
}

// 一覧は、フォルダに 対象のスキル.json があればそれを使い、なければ設定の catalog が指すファイルの 'screen-measure' を使う
function readList(dir) {
  const local = path.join(dir, '対象のスキル.json');
  if (fs.existsSync(local)) return JSON.parse(fs.readFileSync(local, 'utf8'));
  let root = dir;
  while (!fs.existsSync(path.join(root, '.git')) && path.dirname(root) !== root) root = path.dirname(root);
  const set = readSetting(root).catalog;
  const catalog = process.env.SHARED_FILES_CATALOG || (set && path.join(root, set));
  if (!catalog || !fs.existsSync(catalog)) return JSON.parse(fs.readFileSync(local, 'utf8'));
  const db = new DatabaseSync(':memory:');
  db.exec(fs.readFileSync(catalog, 'utf8'));
  const head = JSON.parse(db.prepare('SELECT body FROM shared_file WHERE name = ?').get('screen-measure').body);
  return { ...head, スキル: db.prepare('SELECT i.name, u.body FROM shared_use u JOIN item i ON i.id = u.item_id WHERE u.shared = ? ORDER BY u.seq').all('screen-measure').map((r) => ({ 名前: r.name, ...JSON.parse(r.body) })) };
}

export function run(dir, root) {
  let list;
  try { list = readList(dir); }
  catch (e) { return { code: 2, lines: [`読めない: ${e.message}。直し方: 正本のフォルダの 対象のスキル.json か、リポジトリの根の shared-files.local.json が指す一覧を確かめる`] }; }
  if (!list || !Array.isArray(list.スキル)) {
    return { code: 2, lines: ['読めない: 対象のスキル.json に スキル の配列がない。直し方: { "スキル": [] } の形にする'] };
  }
  const bad = [];
  for (const e of list.スキル) {
    if (!e || typeof e.名前 !== 'string' || typeof e.正本 !== 'string') {
      return { code: 2, lines: ['読めない: スキルの要素に 名前 か 正本 がない。直し方: 要素に 名前 と 正本 を追加する'] };
    }
    if (isAbsoluteOrHome(e.正本)) bad.push(`${e.名前}: 正本 の値 ${e.正本} が、~ で始まるか絶対パスである。直し方: リポジトリの根からの相対の場所(例: payload/skills/.claude/skills/${e.名前})に書き直す`);
  }
  if (bad.length) return { code: 2, lines: bad };
  const repoRoot = root === undefined ? findRoot(dir) : root;
  if (!repoRoot) {
    return { code: 2, lines: ['リポジトリの根が見つからない: 正本のフォルダの上に .git があるフォルダがない。直し方: 環境変数 SCREEN_MEASURE_ROOT に、リポジトリの根のフォルダを指定する'] };
  }
  const bases = readSetting(repoRoot).bases ?? [];
  const lines = [];
  for (const e of list.スキル) {
    const files = Array.isArray(e.写すファイル) ? e.写すファイル : [...DEFAULT_FILES, ...dataFiles(dir)];
    const found = ['', ...bases].map((b) => path.join(repoRoot, b, e.正本)).find((p) => fs.existsSync(p) && fs.statSync(p).isDirectory());
    if (!found) {
      const broken = bases.map((b) => path.join(repoRoot, b)).find((l) => fs.lstatSync(l, { throwIfNoEntry: false })?.isSymbolicLink() && !fs.existsSync(l));
      lines.push(`${e.名前}: スキルのフォルダ ${e.正本} が、リポジトリの根 ${repoRoot} の下にない(写しがない)` + (broken ? `。原因の候補: 根の ${path.basename(broken)} のリンクが切れている(リンク先 ${fs.readlinkSync(broken)} がこの PC にない)。直し方: この PC のスキルの置き場を指すリンクに作り直す` : ''));
      continue;
    }
    for (const rel of files) {
      let src, dst;
      try { src = fs.readFileSync(path.join(dir, rel)); }
      catch { lines.push(`${e.名前}: 正本のフォルダに ${rel} がない`); continue; }
      try { dst = fs.readFileSync(path.join(found, rel)); }
      catch { lines.push(`${e.名前}: ${rel} の写しがない`); continue; }
      if (!src.equals(dst)) lines.push(`${e.名前}: ${rel} が正本と違う`);
    }
  }
  return { code: lines.length ? 1 : 0, lines, total: list.スキル.length };
}

// フォルダがリンクを通っていても(例: /var と /private/var)、同じファイルなら実行する
const isMain = (() => {
  try { return fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url)); } catch { return false; }
})();
if (isMain) {
  const dir = process.env.SCREEN_MEASURE_DIR || path.join(HERE, '..');
  const r = run(dir);
  if (r.code === 2) console.error(r.lines.join('\n'));
  else if (r.lines.length) console.log(r.lines.join('\n'));
  else console.log(`${r.total} 本の写しは、すべて同じ`);
  process.exit(r.code);
}
