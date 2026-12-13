#!/usr/bin/env node
// 目的: 一時フォルダの中身(照合者の返り値、測った値、下調べで当たった箇所、CSS の変数の一覧、まとめた指摘、外した指摘、突き合わせた結果、勧める案、確定した入力、画面のファイルと当てる節の組、進め役の値)を照合の記録に写してから、一時フォルダを消す
// 引数: "<一時フォルダのパス>" "<照合の記録のフォルダ>"
// 読むもの: <一時フォルダのパス> の下のファイルとフォルダ
// 書くもの: <照合の記録のフォルダ> の下の写し。<一時フォルダのパス> を消す。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は写して消した。1 は写せないか消せない。2 は呼び出しの誤り
import fs from 'node:fs';
import path from 'node:path';

const [tmp, dest, ...rest] = process.argv.slice(2);
const stop = (code, reason, next) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`); process.exit(code); };
if (!tmp || !dest || rest.length > 0 || !fs.existsSync(tmp)) stop(2, '一時フォルダのパスと照合の記録のフォルダを 1 つずつ渡していないか、一時フォルダがない。', 'node "<SKILL.md があるフォルダ>/scripts/save-check-record.mjs" "<一時フォルダのパス>" "<書く先のフォルダ>/照合の記録" の形で、もう一度実行する。');
try {
  fs.mkdirSync(dest, { recursive: true });
  for (const n of fs.readdirSync(tmp)) fs.cpSync(path.join(tmp, n), path.join(dest, n), { recursive: true });
  fs.rmSync(tmp, { recursive: true, force: true });
} catch (e) {
  stop(1, `一時フォルダ ${tmp} を照合の記録に写せないか、消せない(${String(e.message).split('\n')[0]})。`, 'その一時フォルダを自分で消す。');
}
console.log(`写した: ${dest}`);
