#!/usr/bin/env node
// 目的: 準備のファイルの決定の JSON の欄「中身」のファイルと、DB の種類が project でないときの lib/data.ts を、今の中身と比べ、この実行の前からあり中身が違うファイルがあるときは、--yes がなければ書かずに上書きするパスを出し、ほかのときは、中身が違うか、ないファイルを書き、lib/data.ts を write-db-crud.mjs で作り直す。前の版の印を持つ lib/data.ts は、--migration の移し方の中身を書いてから作り直す
// 引数: "<準備のファイルの決定の JSON>" "<e2e のフォルダ>" <sqlite か postgres か mysql か sqlserver か project> "<この実行で書いたファイルの一覧の JSON>" [--yes] [--migration "<前の版の data.ts の移し方の JSON>"]
// 読むもの: 準備のファイルの決定の JSON、前の版の data.ts の移し方の JSON の欄「中身」、<e2e のフォルダ> の下の書く先の今の中身、この実行で書いたファイルの一覧の JSON、write-db-crud.mjs が読むもの
// 書くもの: <e2e のフォルダ> の下の、2 つの JSON の欄「中身」のファイルと lib/data.ts(中身が違うか、ないときだけ)、この実行で書いたファイルの一覧の JSON。標準出力に、上書きするときは「上書き: <パス>」の行、前の版の印のときは「前の版の印: lib/data.ts」の行、ほかのときは JSON(compared、written、notes)
// 終了コード: 0 は書き終えた。2 は呼び出しの誤りか、読めないか書けないか、lib/data.ts を書けない(標準エラーに「理由: 」と「ユーザーが次にすること: 」の 2 行)。4 はこの実行の前からあり中身が違うファイルがあるので、--yes がなく書かなかった。6 は lib/data.ts が前の版の印を持ち、--migration がないので、どのファイルも書かなかった
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readWritten, addWritten } from './written-files-list.mjs';

const crud = path.join(path.dirname(fileURLToPath(import.meta.url)), 'write-db-crud.mjs');
const stop = (reason, next) => { console.error(`理由: ${reason}`); console.error(`ユーザーが次にすること: ${next}`); process.exit(2); };
const args = process.argv.slice(2);
const yes = args.includes('--yes');
const at = args.indexOf('--migration');
const moveFile = at >= 0 ? args[at + 1] : null;
const [file, dir, kind, listFile, ...extra] = args.filter((a, i) => a !== '--yes' && (at < 0 || (i !== at && i !== at + 1)));
if (!file || !dir || !kind || !listFile || extra.length > 0 || (at >= 0 && !moveFile)) stop('write-prep-decision-files.mjs の引数の形が違う', 'node write-prep-decision-files.mjs "<準備のファイルの決定の JSON>" "<e2e のフォルダ>" <DB の種類> "<この実行で書いたファイルの一覧の JSON>" [--yes] [--migration "<前の版の data.ts の移し方の JSON>"] の形で実行し直す。');
let decision;
try { decision = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { stop(`${file} を読めない(${e.message})。`, '準備のファイルの中身を決める step からやり直す。'); }
// DB の種類が project でないときの lib/data.ts は、実行者が中身を決めず、write-db-crud.mjs が作り直す
const viaCrud = kind !== 'project';
const dataFile = path.join(dir, 'lib', 'data.ts');
let before = '';
try { before = fs.readFileSync(dataFile, 'utf8'); } catch { before = ''; }
const first = (r) => `${r.stderr || r.stdout}`.split('\n').find((l) => l.trim()) ?? '';
let crudLine = '';
if (viaCrud) {
  const c = spawnSync(process.execPath, [crud, '--compare', dir, kind], { encoding: 'utf8' });
  if (c.status !== 0) stop(`${dataFile} を今の中身と比べられない(${first(c)})。`, `準備情報の \`データ.db.kind\` と、${path.dirname(dataFile)} を読めるかを確かめてから、もう一度依頼する。`);
  crudLine = c.stdout.trim();
}
const oldForm = crudLine === '違う: lib/data.ts(前の版の印を持つ)';
// 印の外の関数を移さずに書くと消えるので、移し方がないときは、どのファイルも書く前に止める
if (oldForm && !moveFile) { console.log('前の版の印: lib/data.ts'); process.exit(6); }
let moved = {};
// やり直しで 2 回目に来たときは、もう移し終えて印がないので、移し方の中身を使わない
if (oldForm) { try { moved = JSON.parse(fs.readFileSync(moveFile, 'utf8'))['中身']; } catch (e) { stop(`${moveFile} を読めない(${e.message})。`, '前の版の lib/data.ts の移し方を決める step からやり直す。'); } }
const contents = { ...decision['中身'], ...moved };
const files = Object.keys(contents).filter((rel) => !(viaCrud && rel === 'lib/data.ts'));
const compared = {};
const unread = [];
for (const rel of files) {
  const p = path.join(dir, rel);
  if (!fs.existsSync(p)) { compared[rel] = 'ない'; continue; }
  try { compared[rel] = fs.readFileSync(p, 'utf8') === contents[rel] ? '同じ' : '違う'; } catch { unread.push(p); }
}
if (unread.length > 0) stop(`${unread.join('、')} を読めない。`, `${dir} の読み取りの権限を確かめてから、もう一度依頼する。`);
// 比べた結果の出力から、lib/data.ts が同じか、違うか、ないかを読むため
if (viaCrud) compared['lib/data.ts'] = crudLine.match(/^(同じ|違う|ない): lib\/data\.ts/)?.[1] ?? 'ない';
// この実行の前からあり中身が違うファイルだけを、書く前に聞くため、この実行で書いたファイルは聞かずに書き直す
const done = readWritten(listFile);
const overwrite = Object.entries(compared).filter(([rel, s]) => s === '違う' && !done.includes(rel)).map(([rel]) => rel);
if (overwrite.length > 0 && !yes) { for (const r of overwrite) console.log(`上書き: ${r}`); process.exit(4); }
const written = [];
const failed = [];
for (const rel of files) {
  if (compared[rel] === '同じ') continue;
  try { fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); fs.writeFileSync(path.join(dir, rel), contents[rel]); written.push(rel); }
  catch { failed.push(path.join(dir, rel)); }
}
addWritten(listFile, written);
if (failed.length > 0) stop(`${failed.join('、')} を書けない。`, `${dir} に書けるかを確かめてから、もう一度依頼する。`);
const notes = [];
if (oldForm) {
  // write-db-crud.mjs は、印を持つ lib/data.ts を書かないので、中身を移し終えてから消す
  try { fs.rmSync(dataFile); } catch (e) { stop(`${dataFile} を作り直すために消せない(${e.code})。`, `${path.dirname(dataFile)} に書けるかを確かめてから、もう一度依頼する。`); }
}
if (viaCrud && compared['lib/data.ts'] !== '同じ') {
  const w = spawnSync(process.execPath, [crud, dir, kind], { encoding: 'utf8' });
  // 「書いた: 」の行があるときだけ、lib/data.ts を書いたファイルに数えるため
  if (w.status === 0) { if (/^書いた: /m.test(w.stdout)) { written.push('lib/data.ts'); addWritten(listFile, ['lib/data.ts']); } }
  // 5 は、頭の 2 行目がプロジェクトの行の lib/data.ts なので、書き直さずにそのまま使う(7 つの関数があるかは、準備の検査 5 の crud が確かめる)
  else if (w.status === 5) notes.push('lib/data.ts はプロジェクトが持つので、書き直さずにそのまま使う');
  else {
    // 作り直しに失敗したときに、前の版の中身を失わないように戻す
    if (oldForm) fs.writeFileSync(dataFile, before);
    stop(`${path.join(dir, 'lib', 'data.ts')} に汎用の DB の操作を書けない(${first(w)})。`, `準備情報の \`データ.db.kind\` と、${path.join(dir, 'lib')} に書けるかを確かめてから、もう一度依頼する。`);
  }
}
console.log(JSON.stringify({ compared, written, notes }, null, 2));
process.exit(0);
