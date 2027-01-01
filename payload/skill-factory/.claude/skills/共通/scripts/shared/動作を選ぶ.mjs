#!/usr/bin/env node
// 目的: スクリプトの入り口。直接動かしたか(import されただけでないか)を見る。1 本に動作ごとの働きをまとめたときは、第 1 引数の動作の名前で働きを選び、動作の名前を除いた引数を process.argv に残して呼ぶ
// 読むもの: なし
// 書くもの: なし
// 終了コード: 動作の名前がないか違うときは 2。ほかは、呼んだ働きが決める
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { 止まる文 } from './止まる文.mjs';

// url は、呼ぶ側の import.meta.url。リンクを通して動かしたときも、リンクの先のファイルで比べる
export const 直接か = (url) => Boolean(process.argv[1]) && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(url);

export function 動作を選ぶ(動作) {
  const [name] = process.argv.splice(2, 1);
  if (!Object.hasOwn(動作, name ?? '')) {
    console.error(止まる文(`第 1 引数の動作の名前 ${name ?? '(なし)'} がない`, `${Object.keys(動作).join('、')} のどれかを第 1 引数にして、もう一度実行する`));
    process.exit(2);
  }
  return 動作[name]();
}
