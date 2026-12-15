#!/usr/bin/env node
// 目的: 照合のスキルと直しのスキルが同じ計算で「一覧の版」と「確かめの印」を出すための部品(直しのスキルの scripts/reply-mark.js と同じ計算)。ほかのスクリプトが読み込んで使う
// 引数: なし(部品。実行しない)
// 読むもの: なし
// 書くもの: なし
// 終了コード: なし
import crypto from 'node:crypto';

// HTML の中にも埋めて使う、ES5 の関数の文字列。selectionKey と fnv は、この文字列と同じ計算を Node で書いたもの。
export const BROWSER_MARK = [
  'function selectionKey(fix, skip, plans) {',
  '  function nums(xs) {',
  '    var seen = {}, out = [], i;',
  '    for (i = 0; i < (xs || []).length; i++) { var n = Number(xs[i]); if (!seen[n]) { seen[n] = true; out.push(n); } }',
  '    out.sort(function (a, b) { return a - b; });',
  '    return out.join(",");',
  '  }',
  '  var keys = Object.keys(plans || {}).map(Number).sort(function (a, b) { return a - b; });',
  '  var p = keys.map(function (k) { return k + "=" + plans[k]; }).join(",");',
  '  return "fix:" + nums(fix) + ";skip:" + nums(skip) + ";plans:" + p;',
  '}',
  'function fnv(s) {',
  '  var h = 0x811c9dc5, i;',
  '  s = String(s);',
  '  for (i = 0; i < s.length; i++) {',
  '    h = (h ^ s.charCodeAt(i)) >>> 0;',
  '    h = (h + (h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24)) >>> 0;',
  '  }',
  '  return ("00000000" + h.toString(16)).slice(-8);',
  '}',
].join('\n');

// 一覧の JSON のバイトの sha256 の 16 進の先頭 12 桁(一覧の版)
export const listVersion = (buf) => crypto.createHash('sha256').update(buf).digest('hex').slice(0, 12);
// 直す番号、直さない番号、案の選びを、並び順と重なりによらない 1 つの文字列にする。BROWSER_MARK の selectionKey と同じ計算(同じ値になることはテストが確かめる)
export function selectionKey(fix, skip, plans) {
  const nums = (xs) => [...new Set((xs ?? []).map(Number))].sort((a, b) => a - b).join(',');
  const p = Object.keys(plans ?? {}).map(Number).sort((a, b) => a - b).map((k) => `${k}=${plans[k]}`).join(',');
  return `fix:${nums(fix)};skip:${nums(skip)};plans:${p}`;
}
// FNV-1a 32 ビットの値(16 進 8 桁)。BROWSER_MARK の fnv と同じ計算
export function fnv(s) {
  let h = 0x811c9dc5;
  const text = String(s);
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0;
  return h.toString(16).padStart(8, '0');
}
