#!/usr/bin/env node
// 目的: checking-skill-with-template の章「## 使用するスクリプト」の表の列「パス」の値のうち、名前が check- で始まる物を、表の上から順に並べて、突き合わせのスクリプトの一覧として出す
// 引数: "<checking-skill-with-template の SKILL.md のパス>"
// 読むもの: <checking-skill-with-template の SKILL.md のパス>。その章がないときは、同じフォルダの assets/guide/構成.md
// 書くもの: なし(標準出力に JSON の配列。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行)
// 終了コード: 0 は一覧を出した。1 は SKILL.md を読めないか、表の行がない。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';

const [file] = process.argv.slice(2);
if (!file) {
  console.error('引数の数が違う。node scripts/list-check-scripts.mjs "<checking-skill-with-template の SKILL.md のパス>" の形で実行してください。');
  process.exit(2);
}
const read = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch { return null; } };
const HEAD = /^## 使用するスクリプト\s*$/m;
let text = read(file);
if (text !== null && !HEAD.test(text)) text = read(path.join(path.dirname(file), 'assets/guide/構成.md'));
const paths = [];
if (text !== null) {
  const lines = text.split(/\r?\n/);
  const start = lines.findIndex((l) => l.trim() === '## 使用するスクリプト');
  let col = -1;
  // 章の見出しの次の行から、次の「#」で始まる見出しの前までの表を読む
  for (let i = start + 1; start >= 0 && i < lines.length && !lines[i].startsWith('#'); i++) {
    const line = lines[i].trim();
    if (!line.startsWith('|')) continue;
    // 表のセルの中の `\|` は縦線の文字なので、前に `\` のない `|` だけで区切る
    const c = line.split(/(?<!\\)\|/).slice(1, -1).map((x) => x.trim());
    if (col < 0) { col = c.indexOf('パス'); if (col < 0) break; continue; }
    if (c.every((x) => /^:?-+:?$/.test(x))) continue;
    const p = c[col].replace(/^`(.*)`$/, '$1');
    if (/(^|\/)check-[^/]*$/.test(p)) paths.push(p);
  }
}
if (paths.length === 0) {
  console.error(`理由: ${file} を読めないか、「使用するスクリプト」の表の行がない。\n` + 'ユーザーが次にすること: checking-skill-with-template のフォルダがこのスキルのフォルダと同じ skills フォルダの直下にあるかを確かめてから、もう一度実行する。'); process.exit(1);
}
process.stdout.write(JSON.stringify(paths, null, 2) + '\n');
