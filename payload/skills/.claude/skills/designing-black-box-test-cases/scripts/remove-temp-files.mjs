#!/usr/bin/env node
// 目的: 出力先のフォルダごとの、OS の一時フォルダの中間成果物(委任の指示文の空欄のファイル、指摘の材料の JSON、テストケースの部分の JSON、画像のフォルダ)を消す。ないものは飛ばす。
// 引数: "<出力先のフォルダ>"
// 読むもの: OS の一時フォルダの、名前の末尾に出力先の印を持つファイルとフォルダの名前
// 書くもの: なし(消した名前を標準出力に 1 行ずつ出す)
// 終了コード: 0 は消した(0 件でもよい)。1 は消せないものがあった。2 は引数の誤り
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const args = process.argv.slice(2);
if (args.length !== 1) {
  console.error('理由: 引数の数が違う。');
  console.error('ユーザーが次にすること: node scripts/remove-temp-files.mjs "<出力先のフォルダ>" の形で、出力先のフォルダを 1 つ渡して実行する。');
  process.exit(2);
}
const d = path.resolve(args[0]);
// make-temp-path.mjs と同じ出力先の印(別のスクリプトに頼らず、同じ決め方を持つ)
const mark = `${path.basename(path.dirname(d))}-${path.basename(d)}-${crypto.createHash('sha1').update(d).digest('hex').slice(0, 8)}`;
const t = os.tmpdir();
let failed = 0;
for (const f of fs.readdirSync(t)) {
  const mine = (f.startsWith('委任の指示文の空欄の') && f.endsWith(`-${mark}.md`))
    || f === `テストベースへの指摘の材料-${mark}.json`
    || (f.startsWith(`テストケースの部分-${mark}-`) && f.endsWith('.json'))
    || f === `テスト仕様書の画像-${mark}`;
  if (!mine) continue;
  try {
    fs.rmSync(path.join(t, f), { recursive: true, force: true });
    console.log(path.join(t, f));
  } catch (e) {
    failed++;
    console.error(`理由: ${path.join(t, f)} を消せない(${e.code})。`);
    console.error(`ユーザーが次にすること: ${path.join(t, f)} を自分で消してから、もう一度実行する。`);
  }
}
process.exit(failed > 0 ? 1 : 0);
