#!/usr/bin/env node
// 目的: 変換の下書きを出力先のフォルダの今の中身と比べ、設定ファイル 6 本と Hugo のビルドのロックのうち書くファイルの一覧、上書きするファイルの一覧、最終出力の表の「ファイル」の行のうち中身が同じファイルの一覧を出す
// 引数: "<変換の下書きのフォルダ>" "<出力先のフォルダ>"
// 読むもの: <変換の下書きのフォルダ> と <出力先のフォルダ> の下のすべてのファイル
// 書くもの: なし(欄「書く一覧」「上書きするファイル」「変更なし」を持つ JSON を標準出力に出す)
// 終了コード: 0 は上書きするファイルがない。2 は引数の誤り。4 は上書きするファイルがある。5 は出力先のフォルダに変換の下書きにないものがあるか、出力先がフォルダでない。6 は変換の下書きか出力先を読めない
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SETTINGS } from './build-site.mjs';
import { StopError, reportStop, shownPath, toSlash } from './resolve-input.mjs';

// ユーザーへの完了の報告に、パスを 1 つずつ出すファイル(SKILL.md の最終出力の表の、出力の種類が「ファイル」の行)。
const REPORTED = [...SETTINGS.map(([rel]) => rel), 'content/_index.md', '.hugo_build.lock', 'public/index.html'];

// 変換の下書きのファイルのうち、ファイルを書くツールで書くもの。ロックは、hugo が作ったときだけ含む。
export const writtenByTool = (draft) => [...SETTINGS.map(([rel]) => rel), '.hugo_build.lock'].filter((rel) => fs.existsSync(path.join(draft, rel)));

// フォルダの下のすべてのファイルとフォルダを、「/」区切りの相対パスで返す。
export function listEntries(dir) {
  return fs.readdirSync(dir, { recursive: true, withFileTypes: true }).map((e) => ({ rel: toSlash(path.relative(dir, path.join(e.parentPath ?? e.path, e.name))), folder: e.isDirectory() }));
}

export const sameFile = (a, b) => fs.readFileSync(a).equals(fs.readFileSync(b));

export function compareSite(draft, out) {
  const other = (what) => new StopError(5, `${out} がすでにあり、${what}。`, '別の出力先のフォルダを指定するか、そのパスの中身を確かめて要らなければ消してから、もう一度実行する。');
  try {
    const made = listEntries(draft);
    const exists = fs.existsSync(out);
    if (exists && !fs.statSync(out).isDirectory()) throw other('フォルダでない');
    const now = new Map((exists ? listEntries(out) : []).map((e) => [e.rel, e.folder]));
    // 変換のフォルダでない中身を持つフォルダに書かないように、変換の下書きにないものが 1 つでもあれば止める。
    const kinds = new Map(made.map((e) => [e.rel, e.folder]));
    const unknown = [...now].filter(([rel, folder]) => kinds.get(rel) !== folder).map(([rel]) => rel);
    if (unknown.length > 0) throw other(`このスキルが作らないもの(${unknown.slice(0, 5).join('、')}${unknown.length > 5 ? ` など ${unknown.length} 件` : ''})を持つ`);
    const files = made.filter((e) => !e.folder).map((e) => e.rel);
    const same = files.filter((rel) => now.has(rel) && sameFile(path.join(draft, rel), path.join(out, rel)));
    const at = (dir, rel) => `${dir}/${rel}`;
    const shown = (rel) => shownPath(path.join(out, rel));
    return {
      書く一覧: writtenByTool(draft).filter((rel) => !same.includes(rel)).map((rel) => ({ 書く先: at(out, rel), 一時フォルダの中のパス: at(draft, rel), 既にあるか: now.has(rel), 空のファイルか: fs.statSync(path.join(draft, rel)).size === 0 })),
      上書きするファイル: files.filter((rel) => now.has(rel) && !same.includes(rel)).map(shown),
      変更なし: REPORTED.filter((rel) => same.includes(rel)).map(shown),
    };
  } catch (e) {
    if (e instanceof StopError) throw e;
    throw new StopError(6, `変換の下書きか出力先のフォルダを読めない。${e.message}。`, `${out} の権限を確かめてから、もう一度実行する。`);
  }
}

function main(argv) {
  try {
    if (argv.length !== 2 || argv.includes('')) throw new StopError(2, '引数の数か形が違う。', 'node scripts/compare-site.mjs "<変換の下書きのフォルダ>" "<出力先のフォルダ>" の形にしてから、もう一度実行する。');
    const result = compareSite(...argv);
    console.log(JSON.stringify(result, null, 2));
    return result.上書きするファイル.length > 0 ? 4 : 0;
  } catch (e) {
    return reportStop(e);
  }
}

if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
