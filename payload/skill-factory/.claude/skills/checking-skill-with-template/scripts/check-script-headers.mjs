#!/usr/bin/env node
// 目的: スキルの scripts/ と scripts/tests/ のスクリプトが、2 行目から 6 行目に、決まった見出しの頭の説明を持つかと、SKILL.md がスクリプトをパスを二重引用符で囲む形で実行するかを確かめる。
// 引数: "<対象のスキルのフォルダ>/SKILL.md"
// 読むもの: <対象のスキルのフォルダ>/scripts/ の下の .mjs、.js、.cjs のファイルと、<対象のスキルのフォルダ>/SKILL.md
// 書くもの: なし(外れた箇所を、雛形の照合の表の行の形で標準出力に出す)
// 終了コード: 0 は外れなし。1 は外れあり。2 は引数の誤りか、SKILL.md がない
import fs from 'node:fs';
import path from 'node:path';

const F = process.argv[2];
if (process.argv.length !== 3 || !fs.existsSync(F)) {
  console.error(`使い方: node ${process.argv[1]} "<対象のスキルのフォルダ>/SKILL.md"。SKILL.md のパスを確かめてください。`);
  process.exit(2);
}
const LABELS = ['目的', '引数', '読むもの', '書くもの', '終了コード'];
const byCode = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const scripts = path.join(path.dirname(F), 'scripts');
const files = [];
const walk = (d) => {
  for (const n of fs.readdirSync(d).sort(byCode)) {
    if (n.startsWith('.')) continue;
    const full = path.join(d, n);
    if (fs.statSync(full).isDirectory()) walk(full);
    else if (/\.(mjs|cjs|js)$/.test(n)) files.push(full);
  }
};
if (fs.existsSync(scripts)) walk(scripts);
let n = 0;
for (const file of files) {
  const lines = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n').split('\n');
  LABELS.forEach((label, k) => {
    // 見出しは 2 行目から順に 1 行ずつ置くので、k 番目(0 から数える)の見出しは k + 2 行目にある。
    if (!new RegExp(`^// ${label}: \\S`).test(lines[k + 1] || '')) {
      console.log(`| スクリプトの頭の説明 | 規約集 skill-writing-rule の規則「スクリプト 1 本ごとに添える頭の説明とテスト」 | ${file}:${k + 2} | 「// ${label}: <値>」の行がない |`);
      n++;
    }
  });
}
// SKILL.md のコマンドは、node "<SKILL.md があるフォルダ>/scripts/<名前>" の形で、パスを二重引用符で囲む。
// 二重引用符のない node <...>/scripts/ と、相対パスの node scripts/(node --test を含む)を外れにする。
// 行の頭か、空白かバッククォートの直後に書いたコマンドだけを見る。かぎ括弧の中の形の説明は見ない。
// 見本を作るコマンドの行は相対パスの形と決まっているので外す。このスキルの scripts/ にないスクリプト(別のリポジトリで流すもの)は、同梱したスクリプトでないので外す。
// 二重引用符で囲んでいても、相対パスの node "scripts/..." は、スキルのフォルダから書いた形でないので外れにする。
const CALL = /(?:^|[\s`])node (?:--test )?(?:<[^>]+>\/|"(?=scripts\/))?scripts\/([^\s"`]+)/g;
const bundled = (rel) => {
  const p = path.join(scripts, rel);
  return rel.includes('*') ? fs.existsSync(path.dirname(p)) : fs.existsSync(p);
};
fs.readFileSync(F, 'utf8').replace(/\r\n/g, '\n').split('\n').forEach((l, i) => {
  if (l.startsWith('見本を作るコマンド:')) return;
  if ([...l.matchAll(CALL)].some((m) => bundled(m[1]))) {
    console.log(`| スクリプトの呼び方 | 規約集 skill-writing-rule の規則「実行系は node」 | ${F}:${i + 1} | スクリプトを実行するコマンドが、node "<SKILL.md があるフォルダ>/scripts/<名前>" の形(パスを二重引用符で囲む形)でない |`);
    n++;
  }
});
process.exit(n ? 1 : 0);
