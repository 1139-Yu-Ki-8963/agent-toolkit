#!/usr/bin/env node
// 目的: 確定した依頼の DB の種類のドライバ 1 つ(PostgreSQL は pg、MySQL は mysql2、SQLite は better-sqlite3)が、SKILL.md の前提ツールの表の版と有無を見るファイルのとおりにツールのフォルダにあるかを確かめる。--make-folder のときは、ツールのフォルダと、* の 1 行の .gitignore を作る。--install のときは、フォルダと .gitignore を作り、SKILL.md の「OS ごとのインストールのコマンド:」の表のそのドライバの 1 行のコマンドで入れてから確かめる。
// 引数: "<DB の種類(PostgreSQL、MySQL、SQLite)か なし>" "<ツールのフォルダ>" [--make-folder か --install](DB の種類が「なし」のときは、確かめずに 3 で終わる)
// 読むもの: このスクリプトの 1 つ上の SKILL.md の章「## 前提ツール」の 2 つの表、<ツールのフォルダ>/node_modules/<ドライバ>/package.json と有無を見るファイル
// 書くもの: --make-folder と --install のときだけ、<ツールのフォルダ>/ と <ツールのフォルダ>/.gitignore。--install のときは、npm が書く <ツールのフォルダ> の package.json、package-lock.json、node_modules/。標準出力に {"driver","version","installed"} の JSON を出す
// 終了コード: 3 は DB の種類が「なし」(DB の接続の方法を渡していないので、ドライバを確かめず、入れない)。0 はドライバがある(--make-folder のときは、フォルダを作った)。1 はドライバがないか、版が表と違う(--install のときは、入れたあとも違う)。2 は呼び出しの誤りか、SKILL.md の表にドライバの行がないか、フォルダを作れない
import { spawnSync } from 'node:child_process';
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

// SKILL.md の「OS ごとのインストールのコマンド:」の表の、OS の列が「すべての OS」でツールの列が driver の行のコマンドを、npm に渡す引数の配列にする(入れるコマンドを表の 1 か所だけに書くため)
export function installArgs(text, driver, toolsDir) {
  const line = text.split(/\r?\n/).find((l) => l.startsWith(`| すべての OS | ${driver} | `));
  if (!line) return null;
  // 表のセルのコマンドを囲む逆引用符を、前と後ろの 1 つずつだけ外す
  const cmd = (line.split('|')[3] || '').trim().replace(/^`|`$/g, '');
  // 二重引用符で囲んだ語を 1 つの引数とし、<ツールのフォルダ> をツールのフォルダのパスに置き換える
  const words = [...cmd.matchAll(/"([^"]*)"|(\S+)/g)].map((m) => (m[1] ?? m[2]).replace('<ツールのフォルダ>', toolsDir));
  return words[0] === 'npm' ? words.slice(1) : null;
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
  if (!kindText || !toolsDir || extra.length > 0 || flags.length > 1 || flags.some((f) => f !== '--make-folder' && f !== '--install')) {
    console.error('理由: 引数が、node scripts/check-db-driver.mjs "<DB の種類>" "<ツールのフォルダ>" [--make-folder か --install] の形でない。');
    console.error('ユーザーが次にすること: DB の種類とツールのフォルダを渡して、もう一度実行する。');
    process.exit(2);
  }
  if (kindText === 'なし') {
    console.log(JSON.stringify({ driver: null, version: null, installed: false }));
    process.exit(3);
  }
  const driver = driverOf(kindText);
  if (!driver) {
    console.error(`理由: DB の種類 ${kindText} は PostgreSQL、MySQL、SQLite のどれでもない。`);
    console.error('ユーザーが次にすること: DB の種類を PostgreSQL、MySQL、SQLite のどれかにした接続の方法を渡して、もう一度依頼する。');
    process.exit(2);
  }
  const text = fs.readFileSync(skillMd, 'utf8');
  const row = toolRows(text).get(driver);
  if (!row) {
    console.error(`理由: SKILL.md の前提ツールの表に ${driver} の行がない。`);
    console.error('ユーザーが次にすること: スキルを入れ直してから、もう一度実行する。');
    process.exit(2);
  }
  if (flags.length > 0) {
    try {
      fs.mkdirSync(toolsDir, { recursive: true });
      fs.writeFileSync(path.join(toolsDir, '.gitignore'), '*\n');
    } catch (e) {
      console.error(`理由: ツールのフォルダを作れない(${e.code || e.name})。`);
      console.error(`ユーザーが次にすること: ${toolsDir} に書けるかを確かめてから、もう一度実行する。`);
      process.exit(2);
    }
  }
  if (flags.includes('--make-folder')) {
    console.log(JSON.stringify({ driver, version: row.version, installed: installed(toolsDir, driver, row) }));
    return;
  }
  if (flags.includes('--install')) {
    const npmArgs = installArgs(text, driver, toolsDir);
    if (!npmArgs) {
      console.error(`理由: SKILL.md の「OS ごとのインストールのコマンド:」の表に、すべての OS の ${driver} の npm の行がない。`);
      console.error('ユーザーが次にすること: スキルを入れ直してから、もう一度実行する。');
      process.exit(2);
    }
    // Windows の npm は npm.cmd なので、名前を OS で分ける。シェルを通さずに、引数の配列で渡す
    const r = spawnSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', npmArgs, { stdio: ['ignore', 'inherit', 'inherit'] });
    if (r.status !== 0) console.error(`npm install が終了コード ${r.status ?? r.error?.code} で終わった。`);
  }
  const ok = installed(toolsDir, driver, row);
  if (flags.includes('--install') && !ok) {
    console.error(`理由: DB のドライバ ${driver} ${row.version} を入れたあとも、ツールのフォルダにないか、版が表と違う。`);
    console.error('ユーザーが次にすること: npm がネットワークにつながることと、`.npmrc` の install script を止める設定(`ignore-scripts`)が `false` であることを確かめてから、もう一度実行する。');
  }
  console.log(JSON.stringify({ driver, version: row.version, installed: ok }));
  process.exit(ok ? 0 : 1);
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) main(process.argv.slice(2));
