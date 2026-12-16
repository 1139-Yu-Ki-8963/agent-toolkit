#!/usr/bin/env node
// 目的: 記録 cases/<工程>/記録.md の今の中身の末尾に、実行者が書いた節を追加した全文を作り、今の中身と比べるか(compare)、記録.md に書く(write)(step 2-12、2-14、7-2、7-4)
// 引数: <compare か write> "<e2e のフォルダ>" <工程> "<節のファイル>"(作業フォルダで実行する。節のファイルは、実行者が一時フォルダに書いた、リファレンス references/書くファイルの形.md の「記録の雛形」の章の形の節の全文)
// 読むもの: <節のファイル>、<e2e のフォルダ>/cases/<工程>/記録.md(あるときだけ)、このスクリプトの 1 つ上の assets/e2e-layout.json
// 書くもの: compare のときは、節のファイルと同じフォルダの 記録の全文.md に書く全文を書き、標準出力に「記録の全文: <記録の全文.md のパス>」の 1 行を出す。write のときは、書く全文を <e2e のフォルダ>/cases/<工程>/記録.md に書き(cases/<工程>/ がないときは作る)、標準出力に「書いた: <記録.md のパス>」の 1 行を出す。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行を出す
// 終了コード: compare は、0 は記録.md がない、3 は記録.md があり今の中身と書く全文が違う、4 は記録.md があり今の中身と書く全文が同じ。write は、0 は書けた。どちらも、1 は記録.md があるのに読めないか、記録.md を書けない。2 は呼び出しの誤りか、節のファイルを読めないか、記録の全文.md を書けない
import fs from 'node:fs';
import path from 'node:path';
import { e2ePath } from './e2e-layout.mjs';

const stop = (code, reason, next) => { console.error(`理由: ${reason}`); console.error(`ユーザーが次にすること: ${next}`); process.exit(code); };
const [mode, e2e, stage, sectionFile, ...extra] = process.argv.slice(2);
// 工程の名前が区切りの字を持たず . で始まらないことを確かめ、cases/<工程>/ の外のファイルを読み書きしないため。
if (!['compare', 'write'].includes(mode) || !e2e || !stage || !sectionFile || extra.length > 0 || !/^[^/\\.][^/\\]*$/.test(stage)) {
  stop(2, '記録に節を追加するスクリプトの呼び出しが誤っている(引数が <compare か write> と "<e2e のフォルダ>" と <工程> と "<節のファイル>" の 4 つでない)。', 'node "<SKILL.md があるフォルダ>/scripts/append-record.mjs" <compare か write> "<e2e のフォルダ>" <工程> "<節のファイル>" の形で、作業フォルダで、もう一度実行する。');
}
let section;
try { section = fs.readFileSync(sectionFile, 'utf8'); } catch (e) {
  stop(2, `記録に追加する節のファイル ${sectionFile} を読めない(${e.code ?? e.message})。`, '記録に追加する節を、リファレンス references/書くファイルの形.md の「記録の雛形」の章の形で節のファイルに書いてから、もう一度実行する。');
}
const record = e2ePath(e2e, 'cases/<工程>/記録.md', { 工程: stage });
let current = null;
try { current = fs.readFileSync(record, 'utf8'); } catch (e) {
  // 親のパスがファイルのとき(ENOTDIR)も、記録.md はないとする。ほかの読めない理由は、あるのに読めないとする。
  if (e.code !== 'ENOENT' && e.code !== 'ENOTDIR') stop(1, `${record} を読めない。`, 'ファイルの権限を確かめてから、もう一度実行する。');
}
// 前の節と追加する節の間を空行 1 つにそろえるため、今の中身の末尾の改行を 1 つにしてから空行を置く。
const full = current !== null && current.trim() !== '' ? `${current.replace(/(\r?\n)+$/, '')}\n\n${section}` : section;

if (mode === 'compare') {
  const out = path.resolve(path.dirname(sectionFile), '記録の全文.md');
  try { fs.writeFileSync(out, full); } catch (e) {
    stop(2, `${out} を書けない(${e.code ?? e.message})。`, `${path.dirname(out)} に書けるかを確かめてから、もう一度実行する。`);
  }
  console.log(`記録の全文: ${out}`);
  process.exit(current === null ? 0 : current === full ? 4 : 3);
}
try {
  fs.mkdirSync(e2ePath(e2e, 'cases/<工程>/', { 工程: stage }), { recursive: true });
  fs.writeFileSync(record, full);
} catch {
  stop(1, `${record} を書けない。`, 'フォルダの権限を確かめてから、もう一度実行する。');
}
console.log(`書いた: ${record}`);
process.exit(0);
