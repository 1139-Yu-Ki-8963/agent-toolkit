#!/usr/bin/env node
// 目的: 番号の無い記載(キーが K- で始まる)が、仕様のトレーサビリティの回と今の回の間で変わったかもしれないことを、同じ文書の同じ見出しの道筋の中の、仕様のトレーサビリティにあって今は無くなった記載と、今新しく出た記載の件数で決める。1 件と 1 件のときだけ組にし、それ以外(それぞれ 1 件以上で、1 件と 1 件でない)のときは、その見出しを「変わったかもしれない見出し」にする。仕様でない記載は、組にも見出しにも入れない
// 引数: なし(import して使う)
// 読むもの: なし(引数の記載の配列だけを読む)
// 書くもの: なし
// 終了コード: 該当なし(import して使う部品。直接実行したときは 2)
import { fileURLToPath } from 'node:url';

const groupKey = (e) => `${e.工程}\n${e.文書}\n${e.見出しの道筋}`;
const byLine = (x, y) => x.行 - y.行;

// なくなった記載(仕様のトレーサビリティにあって今は無い記載)と、新しく出た記載(今あって仕様のトレーサビリティに無い記載)から、{ 組, 見出し } を返す。
// 組: [{ 旧キー, 新キー, 工程, 文書, 見出しの道筋 }]。見出し: [{ 工程, 文書, 見出しの道筋, 旧キー: [..], 新キー: [..] }]。どちらも、工程、文書、見出しの道筋の順(文字のコードの順)に並べる
export function pairChanged(gone, fresh) {
  const isNumberless = (e) => e.キー.startsWith('K-') && !e.仕様でない;
  const a = gone.filter(isNumberless);
  const b = fresh.filter(isNumberless);
  const 組 = [];
  const 見出し = [];
  const keys = [...new Set([...a.map(groupKey), ...b.map(groupKey)])].sort();
  for (const g of keys) {
    const old = a.filter((e) => groupKey(e) === g).sort(byLine);
    const nw = b.filter((e) => groupKey(e) === g).sort(byLine);
    if (old.length === 0 || nw.length === 0) continue;
    const head = { 工程: old[0].工程, 文書: old[0].文書, 見出しの道筋: old[0].見出しの道筋 };
    if (old.length === 1 && nw.length === 1) 組.push({ 旧キー: old[0].キー, 新キー: nw[0].キー, ...head });
    else 見出し.push({ ...head, 旧キー: old.map((e) => e.キー), 新キー: nw.map((e) => e.キー) });
  }
  return { 組, 見出し };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  console.error('理由: pair-changed.mjs は、ほかのスクリプトが読む部品で、直接実行できない');
  console.error('ユーザーが次にすること: step が指すスクリプトを実行する');
  process.exit(2);
}
