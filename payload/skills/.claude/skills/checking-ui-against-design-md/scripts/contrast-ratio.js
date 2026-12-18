#!/usr/bin/env node
// 目的: 2 つの色の比(WCAG 2.2 の相対輝度の式)を出す部品。rank-options.js が、直し方の案の色の比を出すために読む
// 引数: なし(node から require で読む。直接実行すると何もしない)
// 読むもの: なし
// 書くもの: なし
// 終了コード: 0 は読み込みだけで終わる
// 色は { r, g, b } の 0 から 255 の値で渡す。
function channel(v) {
  const c = v / 255;
  // WCAG 2.2 の relative luminance の式に従う。
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

function luminance(color) {
  // WCAG 2.2 の relative luminance の式に従う。
  return 0.2126 * channel(color.r) + 0.7152 * channel(color.g) + 0.0722 * channel(color.b);
}

function contrastRatio(fg, bg) {
  const l1 = luminance(fg);
  const l2 = luminance(bg);
  // WCAG 2.2 の contrast ratio の式に従う。
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

module.exports = { luminance, contrastRatio };
