#!/usr/bin/env node
// 目的: スキルのフォルダのファイルの相対パスと中身から、スキルの中身のハッシュ値(SHA-256 の先頭 12 文字)を計算する。案内の guide.html、認定.json、作業の成果物、git が管理しないファイルは計算に入れない
// 引数: "<スキルのフォルダ>"
// 読むもの: <スキルのフォルダ> の下のファイルと、git のファイルの一覧(git のフォルダの外にあるスキルでは、下のファイルのすべて)
// 書くもの: なし(ハッシュ値の 1 行を標準出力に出す)
// 終了コード: 0 は計算できた。2 は引数の誤りか、SKILL.md がないか、読めないファイルがある
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const EXCLUDED_FILES = ['guide.html', 'assets/guide/認定.json', '構成の案.md', '依頼の一覧.md'];
const EXCLUDED_NAMES = ['.tools', '.claude', '.DS_Store', 'node_modules', '__pycache__'];

// OS で日本語の名前の持ち方(濁点を分けるか)が違うので、比べる前に NFC にそろえる
const norm = (rel) => rel.split(path.sep).join('/').normalize('NFC');
const counted = (rel) => !EXCLUDED_FILES.includes(rel) && !rel.startsWith('tests/') && !rel.split('/').some((n) => EXCLUDED_NAMES.includes(n));

// git の hook から呼ばれても、子の git が呼び元のリポジトリを指さないように GIT_DIR などを除く
const childEnv = () => Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^GIT_(DIR|WORK_TREE|INDEX_FILE|COMMON_DIR|OBJECT_DIRECTORY|ALTERNATE_OBJECT_DIRECTORIES|PREFIX|NAMESPACE)$/.test(k)));

// git が管理するファイルと、まだコミットしていないが .gitignore に当たらないファイル。git のフォルダの外なら null
function gitFiles(dir) {
  const r = spawnSync('git', ['ls-files', '-co', '--exclude-standard', '-z'], { cwd: dir, encoding: 'utf8', maxBuffer: 1 << 28, env: childEnv() });
  return r.status === 0 ? r.stdout.split('\0').filter(Boolean) : null;
}

function walk(dir, base = '') {
  return fs.readdirSync(path.join(dir, base), { withFileTypes: true }).flatMap((e) => {
    const rel = base ? `${base}/${e.name}` : e.name;
    return e.isDirectory() ? walk(dir, rel) : [rel];
  });
}

// git: false は、git の外に取り出した中身(公開のコマンドの一時フォルダ)のように、下のファイルのすべてを数えるときに渡す
export function contentHash(skillDir, { git = true } = {}) {
  const dir = fs.realpathSync(skillDir);
  if (!fs.existsSync(path.join(dir, 'SKILL.md'))) throw new Error(`${skillDir} に SKILL.md がない`);
  const files = new Map();
  for (const rel of (git && gitFiles(dir)) || walk(dir)) {
    // 一覧にあっても、消したあとのファイルは数えない
    const stat = fs.lstatSync(path.join(dir, rel), { throwIfNoEntry: false });
    if (stat && !stat.isDirectory() && counted(norm(rel))) files.set(norm(rel), { file: path.join(dir, rel), link: stat.isSymbolicLink() });
  }
  const hash = crypto.createHash('sha256');
  for (const rel of [...files.keys()].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))) {
    const { file, link } = files.get(rel);
    // リンクは、たどらずに、リンク先の文字列を中身とする
    const body = link ? Buffer.from(`link:${fs.readlinkSync(file)}`) : fs.readFileSync(file);
    hash.update(`${rel}\0${body.length}\0`).update(body);
  }
  return hash.digest('hex').slice(0, 12);
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) {
  const [dir] = process.argv.slice(2);
  try {
    if (!dir) throw new Error('スキルのフォルダを渡していない');
    console.log(contentHash(dir));
  } catch (e) {
    console.error(`スキルの中身のハッシュ値を計算できない(${e.message})。node content-hash.mjs "<スキルのフォルダ>" の形で、SKILL.md があるフォルダを渡して実行してください。`);
    process.exitCode = 2;
  }
}
