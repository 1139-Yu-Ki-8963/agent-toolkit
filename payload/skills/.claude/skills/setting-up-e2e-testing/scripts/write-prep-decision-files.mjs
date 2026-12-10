#!/usr/bin/env node
// 目的: 準備のファイルの決定の JSON の欄「中身」のファイルと、DB の種類が project でないときの lib/data.ts を、今の中身と比べ、この実行の前からあり中身が違うファイルがあるときは、--yes がなければ書かずに上書きするパスを出し、ほかのときは、中身が違うか、ないファイルを書き、lib/data.ts を write-db-crud.mjs で作り直す
// 引数: "<準備のファイルの決定の JSON>" "<e2e のフォルダ>" <sqlite か postgres か mysql か sqlserver か project> "<この実行で書いたファイルの一覧の JSON>" [--yes] [--after-migration](lib/data.ts を古い方法で移したあと)
// 読むもの: 準備のファイルの決定の JSON、<e2e のフォルダ> の下の書く先の今の中身、この実行で書いたファイルの一覧の JSON、write-db-crud.mjs が読むもの
// 書くもの: <e2e のフォルダ> の下の、欄「中身」のファイルと lib/data.ts(中身が違うか、ないときだけ)、この実行で書いたファイルの一覧の JSON。標準出力に、上書きするときは「上書き: <パス>」の行、前の版の印のときは「前の版の印: lib/data.ts」の行、ほかのときは JSON(compared、written、notes)
// 終了コード: 0 は書き終えた。2 は呼び出しの誤りか、読めないか書けないか、lib/data.ts を書けない(標準エラーに「理由: 」と「ユーザーが次にすること: 」の 2 行)。3 はこの実行の前からあり中身が違うファイルがあるので、--yes がなく書かなかった。4 は lib/data.ts が前の版の印を持つので、lib/data.ts を書かなかった(ほかのファイルは書いた)
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readWritten, addWritten } from './written-files-list.mjs';

const crud = path.join(path.dirname(fileURLToPath(import.meta.url)), 'write-db-crud.mjs');
const stop = (reason, next) => { console.error(`理由: ${reason}`); console.error(`ユーザーが次にすること: ${next}`); process.exit(2); };
const args = process.argv.slice(2);
const yes = args.includes('--yes');
const migrated = args.includes('--after-migration');
const [file, dir, kind, listFile, ...extra] = args.filter((a) => a !== '--yes' && a !== '--after-migration');
if (!file || !dir || !kind || !listFile || extra.length > 0) stop('write-prep-decision-files.mjs の引数の形が違う', 'node write-prep-decision-files.mjs "<準備のファイルの決定の JSON>" "<e2e のフォルダ>" <DB の種類> "<この実行で書いたファイルの一覧の JSON>" [--yes] [--after-migration] の形で実行し直す。');
let decision;
try { decision = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { stop(`${file} を読めない(${e.message})。`, '準備のファイルの中身を決める step からやり直す。'); }
const contents = decision['中身'] ?? {};
// DB の種類が project でないときの lib/data.ts は、実行者が中身を決めず、write-db-crud.mjs が作り直す
const viaCrud = kind !== 'project';
const files = Object.keys(contents).filter((rel) => !(viaCrud && rel === 'lib/data.ts'));
const compared = {};
const unread = [];
for (const rel of files) {
  const p = path.join(dir, rel);
  if (!fs.existsSync(p)) { compared[rel] = 'ない'; continue; }
  try { compared[rel] = fs.readFileSync(p, 'utf8') === contents[rel] ? '同じ' : '違う'; } catch { unread.push(p); }
}
if (unread.length > 0) stop(`${unread.join('、')} を読めない。`, `${dir} の読み取りの権限を確かめてから、もう一度依頼する。`);
const first = (r) => `${r.stderr || r.stdout}`.split('\n').find((l) => l.trim()) ?? '';
if (viaCrud) {
  const c = spawnSync(process.execPath, [crud, '--compare', dir, kind], { encoding: 'utf8' });
  if (c.status !== 0) stop(`${path.join(dir, 'lib', 'data.ts')} を今の中身と比べられない(${first(c)})。`, `準備情報の \`データ.db.kind\` と、${path.join(dir, 'lib')} を読めるかを確かめてから、もう一度依頼する。`);
  const m = c.stdout.match(/^(同じ|違う|ない): lib\/data\.ts/m);
  compared['lib/data.ts'] = m ? m[1] : 'ない';
}
// この実行の前からあり中身が違うファイルだけを、書く前に聞くため、この実行で書いたファイルは聞かずに書き直す
const done = readWritten(listFile);
const overwrite = Object.entries(compared).filter(([rel, s]) => s === '違う' && !done.includes(rel)).map(([rel]) => rel);
if (overwrite.length > 0 && !yes) { for (const r of overwrite) console.log(`上書き: ${r}`); process.exit(3); }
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
if (viaCrud && compared['lib/data.ts'] !== '同じ') {
  const w = spawnSync(process.execPath, [crud, dir, kind], { encoding: 'utf8' });
  if (w.status === 0) { if (/^書いた: /m.test(w.stdout)) { written.push('lib/data.ts'); addWritten(listFile, ['lib/data.ts']); } }
  // 3 は、頭の 2 行目がプロジェクトの行の lib/data.ts なので、書き直さずにそのまま使う(7 つの関数があるかは、準備の検査 5 の crud が確かめる)
  else if (w.status === 3) notes.push('lib/data.ts はプロジェクトが持つので、書き直さずにそのまま使う');
  else if (w.status === 4 && !migrated) { console.log('前の版の印: lib/data.ts'); process.exit(4); }
  else stop(`${path.join(dir, 'lib', 'data.ts')} に汎用の DB の操作を書けない(${first(w)})。`, `準備情報の \`データ.db.kind\` と、${path.join(dir, 'lib')} に書けるかを確かめてから、もう一度依頼する。`);
}
console.log(JSON.stringify({ compared, written, notes }, null, 2));
process.exit(0);
