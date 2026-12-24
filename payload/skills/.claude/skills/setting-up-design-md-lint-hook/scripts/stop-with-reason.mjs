#!/usr/bin/env node
// 目的: スクリプトが止まるときに、「理由: 」と「ユーザーが次にすること: 」の 2 行を標準エラーに出して終わる部品
// 引数: なし(import して stop() か runMain() を呼ぶ)
// 読むもの: なし
// 書くもの: なし(標準エラーに 2 行を出す)
// 終了コード: 該当なし(import して使う部品)。stop() は、渡された終了コードで終わる。runMain() は、受け止めていない誤りのとき終了コード 1 で終わる

export function stop(code, reason, next) {
  console.error(`理由: ${reason}。\nユーザーが次にすること: ${next}。`);
  process.exit(code);
}

// 読み書きの失敗(権限がない、空きがない)を Node の例外の表示だけで終わらせず、ユーザーが次にすることを伝えるために、main の誤りをここで受ける
export function runMain(main, next) {
  try { main(); } catch (e) { stop(1, `処理の途中で止まった(${e.message})`, next); }
}
