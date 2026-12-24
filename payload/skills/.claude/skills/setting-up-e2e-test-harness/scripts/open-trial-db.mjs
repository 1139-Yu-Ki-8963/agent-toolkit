#!/usr/bin/env node
// 目的: 準備情報の データ.db の DB に、write-db-crud.mjs が書く lib/data.ts の汎用の操作で入り、表の一覧、件数、行の追加と削除を行う部品。lib/data.ts を e2e のフォルダに書く前の step で使う
// 引数: なし(関数 openTrialDb を import して使う)
// 読むもの: 渡された準備情報の データ.db.kind と データ.db.command
// 書くもの: 一時フォルダの lib/data.ts(close を呼ぶと消す)。行の追加と削除は、呼ぶ側が決める
// 終了コード: なし(import して使う。入れないときは Error を投げる)
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fs.realpathSync(fileURLToPath(import.meta.url)));
// DB の種類ごとの、操作に渡す接続の欄の名前(write-db-crud.mjs が書く Db の型に合わせる)
const FIELD = { postgres: 'psql', mysql: 'mysql', sqlserver: 'sqlcmd' };

// 戻り値: { ops, conn, close }。ops は lib/data.ts の操作。kind が project のときは、接続の形を汎用の操作が知らないので null を返す
export async function openTrialDb(info, e2e) {
  const db = info?.categories?.データ?.db ?? {};
  const kind = db.kind?.value;
  const command = String(db.command?.value ?? '').trim();
  if (kind === 'project') return null;
  let conn;
  // sqlite のファイルのパスは、check-e2e-setup.mjs と同じく、e2e のフォルダからのパスで読む
  if (kind === 'sqlite') conn = { kind, file: path.resolve(e2e, command) };
  else if (FIELD[kind]) {
    let argv = null;
    try { argv = JSON.parse(command); } catch { /* 配列でないときは、下で理由を出す */ }
    if (!Array.isArray(argv) || argv.length === 0 || !argv.every((x) => typeof x === 'string')) throw new Error(`準備情報の データ.db.command が、コマンドと引数の JSON の配列(${kind} のクライアント)でない`);
    conn = { kind, [FIELD[kind]]: argv };
  } else throw new Error(`準備情報の データ.db.kind「${kind}」が、sqlite、postgres、mysql、sqlserver、project のどれでもない`);
  // DB のファイルがないまま開くと、空の DB ができて、表がない DB を数えることになる
  if (kind === 'sqlite' && !fs.existsSync(conn.file)) throw new Error(`準備情報の データ.db.command の DB のファイル ${command} がない`);
  const dir = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'e2e-trial-db-'));
  const close = () => fs.rmSync(dir, { recursive: true, force: true });
  try {
    fs.mkdirSync(path.join(dir, 'lib'));
    const r = spawnSync(process.execPath, [path.join(here, 'write-db-crud.mjs'), dir, kind], { encoding: 'utf8' });
    if (r.status !== 0) throw new Error(`DB の操作のファイルを書けない(${(r.stderr || '').split('\n')[0]})`);
    const ops = await import(pathToFileURL(path.join(dir, 'lib', 'data.ts')).href);
    return { ops, conn, close };
  } catch (e) { close(); throw e; }
}
