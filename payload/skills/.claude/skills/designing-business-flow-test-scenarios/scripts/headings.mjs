#!/usr/bin/env node
// 目的: Markdown かテキストの中身から、見出し(コードブロックの外の、行頭の 1〜6 個の「#」と空白に続く名前)を、行の範囲と深さと名前で取り出す部品
// 引数: なし(import して headingsOf を使う)
// 読むもの: なし(引数の文字列だけを読む)
// 書くもの: なし
// 終了コード: 該当なし(import して使う部品)

// 返す値は { 開始行, 終了行, 深さ, 名前 } の配列。終了行は、次の見出しの前の行(末尾の空の行を除く)
export function headingsOf(text) {
  const lines = text === '' ? [] : text.split('\n');
  if (lines.length > 0 && lines[lines.length - 1] === '' && text.endsWith('\n')) lines.pop();
  const heads = [];
  let fence = '';
  lines.forEach((l, i) => {
    const f = l.match(/^(`{3,}|~{3,})/);
    if (f) { fence = fence === f[1][0] ? '' : (fence || f[1][0]); return; }
    if (fence) return;
    const m = l.match(/^(#{1,6})\s+(\S.*?)\s*$/);
    if (m) heads.push({ 開始行: i + 1, 深さ: m[1].length, 名前: m[2] });
  });
  return heads.map((h, i) => {
    let end = i + 1 < heads.length ? heads[i + 1]['開始行'] - 1 : lines.length;
    while (end > h['開始行'] && lines[end - 1].trim() === '') end--;
    return { ...h, 終了行: end };
  });
}
