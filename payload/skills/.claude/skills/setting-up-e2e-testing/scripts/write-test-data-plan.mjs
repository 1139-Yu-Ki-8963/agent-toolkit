#!/usr/bin/env node
// 目的: 一時フォルダのテストデータの計画の下書きを、e2e のフォルダの cases/<工程>/テストデータの計画.md と比べ、中身が同じなら書かず、ないか、この実行で書いたファイルなら書き、この実行の前からあり中身が違うときは、--yes がなければ書かずに上書きするパスを出す
// 引数: "<テストデータの計画の下書きの md>" "<e2e のフォルダ>" <工程> "<この実行で書いたファイルの一覧の JSON>" [--yes]
// 読むもの: 下書きの md、<e2e のフォルダ>/cases/<工程>/テストデータの計画.md(あるときだけ)、この実行で書いたファイルの一覧の JSON
// 書くもの: <e2e のフォルダ>/cases/<工程>/テストデータの計画.md と、この実行で書いたファイルの一覧の JSON(書いたときだけ)。標準出力に「同じ: <パス>」「書いた: <パス>」「上書き: <パス>」の 1 行
// 終了コード: 0 は書いたか、中身が同じで書かなかった。2 は呼び出しの誤りか、読めないか書けない(標準エラーに「理由: 」と「ユーザーが次にすること: 」の 2 行)。3 はこの実行の前からあり中身が違うので、--yes がなく書かなかった
import fs from 'node:fs';
import path from 'node:path';
import { readWritten, addWritten } from './written-files-list.mjs';

const stop = (reason, next) => { console.error(`理由: ${reason}`); console.error(`ユーザーが次にすること: ${next}`); process.exit(2); };
const args = process.argv.slice(2);
const yes = args.includes('--yes');
const [draft, dir, step, listFile, ...extra] = args.filter((a) => a !== '--yes');
if (!draft || !dir || !step || !listFile || extra.length > 0) stop('write-test-data-plan.mjs の引数の形が違う', 'node write-test-data-plan.mjs "<下書きの md>" "<e2e のフォルダ>" <工程> "<この実行で書いたファイルの一覧の JSON>" [--yes] の形で実行し直す。');
const rel = `cases/${step}/テストデータの計画.md`;
const target = path.join(dir, rel);
let body;
try { body = fs.readFileSync(draft, 'utf8'); } catch { stop(`${draft} を読めない。`, `${path.dirname(draft)} に下書きがあるかを確かめてから、もう一度実行する。`); }
let before = null;
if (fs.existsSync(target)) {
  try { before = fs.readFileSync(target, 'utf8'); } catch { stop(`${target} を読めない。`, 'そのファイルの読み取りの権限を確かめてから、もう一度依頼する。'); }
}
if (before === body) { console.log(`同じ: ${rel}`); process.exit(0); }
// この実行の前からあり中身が違うファイルだけを、上書きの前に聞くため、この実行で書いたファイルは聞かずに書き直す
if (before !== null && !yes && !readWritten(listFile).includes(rel)) { console.log(`上書き: ${rel}`); process.exit(3); }
try {
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, body);
  addWritten(listFile, [rel]);
} catch { stop(`${target} を書けない。`, `${dir} に書けるかを確かめてから、もう一度依頼する。`); }
console.log(`書いた: ${rel}`);
process.exit(0);
