#!/usr/bin/env node
// 目的: 規約集があるかを確かめ、対象のパスから対象のファイルの一覧を作り、リファレンス 突き合わせの指示文.md の「委任の指示文」の章の空欄に値を書き込んで、返す書式を続けた指示文を作る
// 引数: "<一時フォルダのパス>" "<対象のパス>" "<規約集のパスの一覧>" "<直さないと決めた箇所の一覧>"。2 つ目と 3 つ目は 1 行に 1 つのパス、4 つ目は 1 行に 1 件(ないときは「なし」)
// 読むもの: 対象のパスの下のファイルの名前、規約集のファイル、このスクリプトの 1 つ上の references/突き合わせの指示文.md
// 書くもの: <一時フォルダのパス>/対象のファイルの一覧.json、<一時フォルダのパス>/委任の指示文.md
// 終了コード: 0 は書いた。1 は規約集か対象のファイルがないか、リファレンスが形と違う。2 は引数の誤り
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const stop = (code, reason, next) => {
  console.error(`理由: ${reason}`);
  console.error(`ユーザーが次にすること: ${next}`);
  process.exit(code);
};

const [tmp, targetText, ruleText, skipText, ...extra] = process.argv.slice(2);
if (!tmp || !targetText || !ruleText || !skipText || extra.length > 0) stop(2, '引数が、一時フォルダのパス、対象のパス、規約集のパスの一覧、直さないと決めた箇所の一覧の 4 つでない。', '4 つの値を渡して、もう一度実行する。');

// 1 行に 1 つの値。行の頭の箇条書きの印と、パスを囲む逆引用符は除く
const linesOf = (text) => text.replace(/\r\n/g, '\n').split('\n').map((l) => l.trim().replace(/^[-*] /, '').replace(/^`(.*)`$/, '$1').trim()).filter(Boolean);
const real = (p) => path.resolve(p.replace(/^~(?=\/|$)/, os.homedir()));
const shown = (p) => p.split(path.sep).join('/');

const rules = [...new Set(linesOf(ruleText).map(real))];
const noRules = rules.filter((f) => !fs.existsSync(f) || !fs.statSync(f).isFile());
if (noRules.length > 0) stop(1, `規約集 ${noRules.map(shown).join('、')} がない。`, '規約集のパスを確かめてから、もう一度実行する。');

const isDocument = (f) => /\.(md|html|htm)$/i.test(f);
const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
  const at = path.join(dir, e.name);
  return e.isDirectory() ? walk(at) : [at];
});
const files = new Set();
for (const target of linesOf(targetText).map(real)) {
  const found = !fs.existsSync(target) ? [] : fs.statSync(target).isDirectory() ? walk(target).filter(isDocument).sort() : [target].filter(isDocument);
  if (found.length === 0) stop(1, `${shown(target)} に、突き合わせる .md、.html、.htm のファイルがない。`, '対象のパスを確かめてから、もう一度実行する。');
  for (const f of found) files.add(f);
}

const ref = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'references', '突き合わせの指示文.md');
let lines;
try {
  lines = fs.readFileSync(ref, 'utf8').replace(/\r\n/g, '\n').split('\n');
} catch {
  stop(1, `${ref} を読めない。`, 'スキルを入れ直してから、もう一度実行する。');
}
// 指示文は、章「## 委任の指示文」の中の最初の ```text のコードブロックにある。返す書式は、節「### サブエージェントが返す書式」からファイルの終わりまで
const at = lines.indexOf('## 委任の指示文');
const open = lines.findIndex((l, i) => i > at && l === '```text');
const close = lines.findIndex((l, i) => i > open && l === '```');
const format = lines.indexOf('### サブエージェントが返す書式');
if (at < 0 || open < 0 || close < 0 || format < 0) stop(1, `${ref} に、章「委任の指示文」のコードブロックか、章「サブエージェントが返す書式」がない。`, 'スキルを入れ直してから、もう一度実行する。');

// 空欄の行は、空欄の前の字下げを残し、値の 1 行ごとに同じ字下げを付けた行に置き換える
const skip = skipText.replace(/\r\n/g, '\n').trim().split('\n');
const blanks = [['<規約集のパスの一覧>', rules.map(shown)], ['<対象のファイルのパスの一覧>', [...files].map(shown)], ['<直さないと決めた箇所の一覧>', skip]];
let body = lines.slice(open + 1, close);
for (const [blank, values] of blanks) {
  if (!body.some((l) => l.trim() === blank)) stop(1, `${ref} の章「委任の指示文」に、空欄 ${blank} がない。`, 'スキルを入れ直してから、もう一度実行する。');
  body = body.flatMap((l) => (l.trim() === blank ? values.map((v) => `${l.slice(0, l.indexOf(blank))}${v}`) : [l]));
}
fs.writeFileSync(path.join(tmp, '対象のファイルの一覧.json'), `${JSON.stringify({ 対象のファイルの一覧: [...files].map(shown) }, null, 2)}\n`);
fs.writeFileSync(path.join(tmp, '委任の指示文.md'), `${body.join('\n')}\n\n${lines.slice(format).join('\n').trimEnd()}\n`);
