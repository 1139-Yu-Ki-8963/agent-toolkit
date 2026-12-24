#!/usr/bin/env node
// 目的: 要件定義書の出力先のフォルダの聞き取りの記録.md を探し、あれば章「進んだ段階」の値を確かめて全文を出し、続きから始める step を終了コードで示す
// 引数: "<要件定義書の出力先のフォルダ>"
// 読むもの: <要件定義書の出力先のフォルダ>/聞き取りの記録.md
// 書くもの: なし(標準出力に、聞き取りの記録の全文か「なし」を出す)
// 終了コード: 0 は聞き取りの記録がない(標準出力は「なし」)。10 は章「進んだ段階」が「判定まで」。11 は「事実確認まで」。1 は読めないか、章「進んだ段階」がないか、その値が 2 つのどちらでもない。2 は引数の誤り
import fs from 'node:fs';

const stop = (code, reason, next) => {
  console.error(`理由: ${reason}`);
  console.error(`ユーザーが次にすること: ${next}`);
  process.exit(code);
};

const [folder, ...extra] = process.argv.slice(2);
if (!folder || extra.length > 0) {
  stop(2, 'read-interview-record.mjs の引数が、要件定義書の出力先のフォルダの 1 つでない。', 'スキルの step 2-4 のとおりに、要件定義書の出力先のフォルダを 1 つ渡して、もう一度実行する。');
}

// 表示のパスは、渡されたフォルダの末尾の / を除いてつなぐ(中止の文の <要件定義書の出力先のフォルダ>/聞き取りの記録.md と同じ形にするため)
const file = `${folder.replace(/\/+$/, '')}/聞き取りの記録.md`;
if (!fs.existsSync(file)) {
  process.stdout.write('なし\n');
  process.exit(0);
}

let text;
try {
  text = fs.readFileSync(file, 'utf8');
} catch {
  stop(1, `${file} を読めない。`, 'そのファイルの権限を確かめてから、もう一度実行する。');
}

// 改行の書き方(LF と CRLF)が違う記録でも、見出しの行を同じ文字として探せるようにする。章「進んだ段階」の値は、見出しの次の、空でない最初の行(references/調査と語の定義.md の「聞き取りの記録の形」の章の形)
const lines = text.split(/\r?\n/);
const at = lines.indexOf('## 進んだ段階');
const value = at < 0 ? undefined : lines.slice(at + 1).find((l) => l.trim() !== '');
const codes = { 判定まで: 10, 事実確認まで: 11 };
if (value === undefined || !Object.hasOwn(codes, value.trim())) {
  stop(1, `${file} の形が、聞き取りの記録の形と違う(${value === undefined ? '章「進んだ段階」がないか、値を持たない' : `章「進んだ段階」の値「${value.trim()}」が、「判定まで」と「事実確認まで」のどちらでもない`})。`, '別の出力先のフォルダを決めてから、もう一度実行する。');
}

process.stdout.write(text);
process.exit(codes[value.trim()]);
