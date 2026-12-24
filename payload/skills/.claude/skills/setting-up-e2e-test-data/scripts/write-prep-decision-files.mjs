#!/usr/bin/env node
// 目的: 準備のファイルの決定の JSON の欄「中身」のファイル(cases/<工程>/ の下、lib/fixtures.ts、lib/services/ の下、lib/users.mjs、info/準備情報.json)を、今の中身と比べ、この実行の前からあり中身が違うファイルがあるときは、--yes がなければ書かずに上書きするパスを出し、ほかのときは、中身が違うか、ないファイルを書く
// 引数: "<準備のファイルの決定の JSON>" "<e2e のフォルダ>" "<この実行で書いたファイルの一覧の JSON>" [--yes]
// 読むもの: 準備のファイルの決定の JSON、<e2e のフォルダ> の下の書く先の今の中身、この実行で書いたファイルの一覧の JSON
// 書くもの: <e2e のフォルダ> の下の、欄「中身」のファイル(中身が違うか、ないときだけ)、この実行で書いたファイルの一覧の JSON。標準出力に、上書きするときは「上書き: <パス>」の行、ほかのときは JSON(compared、written、notes)
// 終了コード: 0 は書き終えた。2 は呼び出しの誤りか、読めないか書けないか、欄「中身」が書いてよいファイルのほかを持つ(標準エラーに「理由: 」と「ユーザーが次にすること: 」の 2 行)。4 はこの実行の前からあり中身が違うファイルがあるので、--yes がなく書かなかった
import fs from 'node:fs';
import path from 'node:path';
import { readWritten, addWritten } from './written-files-list.mjs';

const stop = (reason, next) => { console.error(`理由: ${reason}`); console.error(`ユーザーが次にすること: ${next}`); process.exit(2); };
const args = process.argv.slice(2);
const yes = args.includes('--yes');
const [file, dir, listFile, ...extra] = args.filter((a) => a !== '--yes');
if (!file || !dir || !listFile || extra.length > 0) stop('write-prep-decision-files.mjs の引数の形が違う', 'node write-prep-decision-files.mjs "<準備のファイルの決定の JSON>" "<e2e のフォルダ>" "<この実行で書いたファイルの一覧の JSON>" [--yes] の形で実行し直す。');
let decision;
try { decision = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { stop(`${file} を読めない(${e.message})。`, '準備のファイルの中身を決める step からやり直す。'); }
const contents = decision['中身'] ?? {};
const files = Object.keys(contents);
// このスキルが書いてよいのは、テストケースに結び付くファイルと、テストデータの計画の行の fixture と関数を追加する部品と、利用者の追加の仕方の違反を直す部品と、準備情報だけ。
// e2e.config.ts、lib/run-e2e.mjs、lib/data.ts、lib/auth.setup.e2e.ts、lib/準備の確かめ.e2e.ts、package.json、.npmrc、補助の設定ファイルは、setting-up-e2e-test-harness が書く。
const allowed = (rel) => rel.startsWith('cases/') || rel.startsWith('lib/services/') || ['lib/fixtures.ts', 'lib/users.mjs', 'info/準備情報.json'].includes(rel);
const others = files.filter((rel) => !allowed(rel));
if (others.length > 0) stop(`準備のファイルの決定の欄「中身」が、このスキルが書かないファイル ${others.join('、')} を持つ。`, `${others.join('、')} の違反は、setting-up-e2e-test-harness を実行し直して直してから、もう一度依頼する。`);
const compared = {};
const unread = [];
for (const rel of files) {
  const p = path.join(dir, rel);
  if (!fs.existsSync(p)) { compared[rel] = 'ない'; continue; }
  try { compared[rel] = fs.readFileSync(p, 'utf8') === contents[rel] ? '同じ' : '違う'; } catch { unread.push(p); }
}
if (unread.length > 0) stop(`${unread.join('、')} を読めない。`, `${dir} の読み取りの権限を確かめてから、もう一度依頼する。`);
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
console.log(JSON.stringify({ compared, written, notes: [] }, null, 2));
process.exit(0);
