#!/usr/bin/env node
// 目的: 確定した依頼の DB の種類のドライバ 1 つ(PostgreSQL は pg、MySQL は mysql2、SQLite は better-sqlite3)が、SKILL.md の前提ツールの表の版と有無を見るファイルのとおりにツールのフォルダにあるかを確かめる。--make-folder のときは、ツールのフォルダと、* の 1 行の .gitignore を作る。
// 引数: "<DB の種類(PostgreSQL、MySQL、SQLite)>" "<ツールのフォルダ>" [--make-folder]
// 読むもの: このスクリプトの 1 つ上の SKILL.md の章「## 前提ツール」の表、<ツールのフォルダ>/node_modules/<ドライバ>/package.json と有無を見るファイル
// 書くもの: --make-folder のときだけ、<ツールのフォルダ>/ と <ツールのフォルダ>/.gitignore。標準出力に {"driver","version","installed"} の JSON を出す
// 終了コード: 0 はドライバがある(--make-folder のときは、フォルダを作った)。1 はドライバがないか、版が表と違う。2 は呼び出しの誤りか、SKILL.md の表にドライバの行がないか、フォルダを作れない
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// DB の種類ごとに使うドライバの npm のパッケージの名前。read-db-users.mjs と read-db-catalog.mjs が読み込むものと同じ
export const DRIVERS = { postgresql: 'pg', mysql: 'mysql2', sqlite: 'better-sqlite3' };
const skillMd = path.join(path.dirname(fs.realpathSync(fileURLToPath(import.meta.url))), '..', 'SKILL.md');

export const driverOf = (kindText) => DRIVERS[String(kindText || '').toLowerCase()] || null;

// SKILL.md の前提ツールの表から、ツールの名前ごとの版と有無を見るファイルを読む(版を表の 1 か所だけに書くため)
export function toolRows(text) {
  const lines = text.split(/\r?\n/);
  const start = lines.findIndex((l) => l.trim() === '## 前提ツール');
  const rows = new Map();
  for (let i = start + 1; start >= 0 && i < lines.length && !lines[i].startsWith('## '); i += 1) {
    // 表の行を | で区切り、ツール、区分、版、有無を見るファイルの 4 つの列を取る
    const cells = lines[i].split('|').slice(1, -1).map((c) => c.trim());
    if (cells.length >= 4 && cells[1] === 'スキルごとのツール') rows.set(cells[0], { version: cells[2], file: cells[3] });
  }
  return rows;
}

// ドライバがツールのフォルダにあり、package.json の version が表の版と一致するか
export function installed(toolsDir, driver, row) {
  const dir = path.join(toolsDir, 'node_modules', driver);
  try {
    return fs.existsSync(path.join(dir, row.file)) && JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')).version === row.version;
  } catch {
    return false;
  }
}

function main(args) {
  const flags = args.filter((a) => a.startsWith('--'));
  const [kindText, toolsDir, ...extra] = args.filter((a) => !a.startsWith('--'));
  if (!kindText || !toolsDir || extra.length > 0 || flags.some((f) => f !== '--make-folder')) {
    console.error('使い方: node scripts/check-db-driver.mjs "<DB の種類>" "<ツールのフォルダ>" [--make-folder]。DB の種類とツールのフォルダを渡してください。');
    process.exit(2);
  }
  const driver = driverOf(kindText);
  if (!driver) {
    console.error(`DB の種類 ${kindText} は PostgreSQL、MySQL、SQLite のどれでもない。3 つのどれかを渡してください。`);
    process.exit(2);
  }
  const row = toolRows(fs.readFileSync(skillMd, 'utf8')).get(driver);
  if (!row) {
    console.error(`SKILL.md の前提ツールの表に ${driver} の行がない。スキルを入れ直してください。`);
    process.exit(2);
  }
  if (flags.includes('--make-folder')) {
    try {
      fs.mkdirSync(toolsDir, { recursive: true });
      fs.writeFileSync(path.join(toolsDir, '.gitignore'), '*\n');
    } catch (e) {
      console.error(`理由: ツールのフォルダを作れない(${e.code || e.name})。`);
      console.error(`ユーザーが次にすること: ${toolsDir} に書けるかを確かめてから、もう一度実行する。`);
      process.exit(2);
    }
    console.log(JSON.stringify({ driver, version: row.version, installed: installed(toolsDir, driver, row) }));
    return;
  }
  const ok = installed(toolsDir, driver, row);
  console.log(JSON.stringify({ driver, version: row.version, installed: ok }));
  process.exit(ok ? 0 : 1);
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) main(process.argv.slice(2));
