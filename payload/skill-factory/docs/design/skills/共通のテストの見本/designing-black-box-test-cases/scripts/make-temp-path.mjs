#!/usr/bin/env node
// 目的: 出力先のフォルダごとに決まる、OS の一時フォルダの中間成果物のパスを、種類ごとに 1 つ出す。種類が 消す のときは、その出力先の中間成果物を消し、消したパスを出す。同じ出力先のフォルダと同じ種類なら同じパスになり、出力先のフォルダが違えば別のパスになる。
// 引数: "<出力先のフォルダ>" 空欄 "<step の番号>-<空欄の名前>" | 指摘の材料 | 部分 "<部分の番号>" | 画像 | 消す
// 読むもの: なし(パスの文字だけを作る)
// 書くもの: 消す のときだけ、中間成果物を消す(ほかはパスを標準出力に出すだけ)
// 終了コード: 0 はパスを出したか、消した。1 は消せない物がある。2 は引数の誤り
// 2 つ以上の step が使う理由: 引数の違い
import fs from 'node:fs';
import crypto from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import { 止まる文 } from '../../共通/scripts/shared/止まる文.mjs';

const [dir, kind, extra] = process.argv.slice(2);
const need = { 空欄: true, 部分: true, 指摘の材料: false, 画像: false, 消す: false };
if (!dir || !(kind in need) || (need[kind] && !extra) || (!need[kind] && extra !== undefined)) {
  console.error(止まる文('引数が決まった形でない。', 'node scripts/make-temp-path.mjs "<出力先のフォルダ>" 空欄 "<step の番号>-<空欄の名前>"、指摘の材料、部分 "<部分の番号>"、画像、消すのどれかの形で実行する。'));
  process.exit(2);
}
const d = path.resolve(dir);
// 出力先を見分ける文字: 末尾の 2 つのフォルダの名前と、絶対パスの sha1 の先頭 8 文字(出力先が違う実行を別のパスにするため)
const mark = `${path.basename(path.dirname(d))}-${path.basename(d)}-${crypto.createHash('sha1').update(d).digest('hex').slice(0, 8)}`;
if (kind === '消す') {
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
      console.error(止まる文(`${path.join(t, f)} を消せない(${e.code})。`, `${path.join(t, f)} を自分で消してから、もう一度実行する。`));
    }
  }
  process.exit(failed > 0 ? 1 : 0);
}
const names = {
  空欄: `委任の指示文の空欄の${extra}-${mark}.md`,
  指摘の材料: `テストベースへの指摘の材料-${mark}.json`,
  部分: `テストケースの部分-${mark}-${extra}.json`,
  画像: `テスト仕様書の画像-${mark}`,
};
console.log(path.join(os.tmpdir(), names[kind]));
