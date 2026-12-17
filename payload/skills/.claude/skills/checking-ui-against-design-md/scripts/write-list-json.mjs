#!/usr/bin/env node
// 目的: 一覧の JSON を書く。最初の照合(first)では、まとめた指摘の配列を中身を変えずに写し、調べ直し(recheck)では、突き合わせた結果の残っている指摘と新しく出た指摘と、直さないと決めた箇所への別の決まりの指摘(status「直さないと決めた箇所への、別の決まりの指摘」)を番号の順に並べた配列を書く(指摘が 0 件なら空の配列)
// 引数: first "<まとめた指摘の JSON>" "<書く JSON のパス>" か、recheck "<突き合わせた結果の JSON>" "<書く JSON のパス>"
// 読むもの: <まとめた指摘の JSON> か <突き合わせた結果の JSON>
// 書くもの: <書く JSON のパス>(結果のフォルダの 指摘の一覧.json か、調べ直し-<回>/調べ直しの結果.json)。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は書いた。1 は読めないか書けない。2 は呼び出しの誤り
import fs from 'node:fs';

const [mode, from, to, ...rest] = process.argv.slice(2);
const stop = (code, reason, next) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`); process.exit(code); };
if (!['first', 'recheck'].includes(mode) || !from || !to || rest.length > 0) stop(2, '一覧の JSON を書くスクリプトの呼び出しが誤っている。', 'node "<SKILL.md があるフォルダ>/scripts/write-list-json.mjs" first|recheck "<読む JSON>" "<書く JSON のパス>" の形で、もう一度実行する。');
let list;
try {
  const data = JSON.parse(fs.readFileSync(from, 'utf8'));
  if (mode === 'first') {
    if (!Array.isArray(data)) throw new Error('配列でない');
    list = data;
  } else {
    if (!data || !Array.isArray(data.remaining) || !Array.isArray(data.new)) throw new Error('remaining と new の配列を持たない');
    // 直さないと決めた箇所への、別の決まりの指摘(status の値は、その名前)も、番号の順に並べて書く。
    list = [...data.remaining, ...data.new, ...(Array.isArray(data.not_fix_other_rule) ? data.not_fix_other_rule : [])].sort((x, y) => x.number - y.number);
  }
} catch (e) {
  stop(1, `${from} を読めない(${String(e.message).split('\n')[0]})。`, 'フォルダの権限を確かめてから、もう一度依頼する。');
}
try {
  fs.writeFileSync(to, JSON.stringify(list, null, 2));
} catch (e) {
  stop(1, `${to} を書けない(${String(e.message).split('\n')[0]})。`, 'フォルダの権限を確かめてから、もう一度依頼する。');
}
console.log(`書いた: ${to}(${list.length} 件)`);
