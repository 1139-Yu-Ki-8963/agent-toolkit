#!/usr/bin/env node
// 目的: 直す指摘の選択のファイルの「一覧の版」と「確かめの印」を、照合のスキルの reply-mark.mjs と同じ計算で出す部品(ほかのスクリプトが読む)
// 引数: なし(require で読む。listVersion(buf)、selectionKey(fix, skip, plans)、fnv(s) を出す)
// 読むもの: なし
// 書くもの: なし
// 終了コード: 0(直接実行したときは、何もせずに終わる)
// 一覧の JSON のバイトの sha256 を出すために、crypto を読み込む
const crypto = require("crypto");
// 一覧の JSON のバイトから、一覧の版(sha256 の 16 進の先頭 12 桁)を出す
const listVersion = (buf) => crypto.createHash("sha256").update(buf).digest("hex").slice(0, 12);
// 番号の並びを、数にして重なりを除き、小さい順に並べて、カンマで区切る
const nums = (a) => [...new Set((a || []).map(Number))].sort((x, y) => x - y).join(",");
// 選んだ結果を、並び順と重なりによらない 1 つの文字列にする(形: fix:<直す番号>;skip:<直さない番号>;plans:<番号=案>)
const selectionKey = (fix, skip, plans) => `fix:${nums(fix)};skip:${nums(skip)};plans:${Object.keys(plans || {}).map(Number).sort((x, y) => x - y).map((n) => `${n}=${Number(plans[n])}`).join(",")}`;
// 文字列の FNV-1a 32 ビットの値を、16 進 8 桁(先頭を 0 で埋める)で出す
const fnv = (s) => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return (h >>> 0).toString(16).padStart(8, "0"); };
module.exports = { listVersion, selectionKey, fnv };
