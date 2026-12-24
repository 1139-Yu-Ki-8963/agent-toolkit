#!/usr/bin/env node
// 目的: 束の範囲の見出しの本文から、箇条書きの行、表のデータ行、後に続く業務へ渡すものを書いた文の行を、1 つ残らず拾い、行の表の下書きを書く。パスワードの字は read-masked.mjs と同じ決まりで伏せる。
// 引数: "<一時フォルダのパス>" "<部分の番号>" "<作業フォルダ>"(束と行の表のファイルのパスを解くフォルダ。省くと今のフォルダ)
// 読むもの: <一時フォルダのパス>/束の一覧.json、束の見出しがある業務の資料(作業フォルダから解く)、assets/行の表の決まり.json
// 書くもの: <一時フォルダのパス>/束-<部分の番号>-行の下書き.json(欄 ファイル と 行。行は、番号(1 からの通し番号)、ファイル、行番号、原文)。標準出力に、書いたパスと行の件数の JSON を出す
// 終了コード: 0 は書けた。1 は束か業務の資料を読めないか、拾う行もコードフェンスもない。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { maskLines } from './read-masked.mjs';

const die = (code, reason, next) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`); process.exit(code); };
const [dir, nStr, work = '.'] = process.argv.slice(2);
const n = Number(nStr);
if (![4, 5].includes(process.argv.length) || !dir || !Number.isInteger(n)) die(2, '引数が、node extract-rows.mjs <一時フォルダのパス> <部分の番号> <作業フォルダ> の形でない', '引数をこの形にそろえて、もう一度実行する');
const here = path.dirname(fileURLToPath(import.meta.url));
const words = JSON.parse(fs.readFileSync(path.join(here, '..', 'assets', '行の表の決まり.json'), 'utf8'))['後に続く業務へ渡すものを書いた文の語'];
let bundles;
try { bundles = JSON.parse(fs.readFileSync(path.join(dir, '束の一覧.json'), 'utf8')); } catch (e) { die(1, `束の一覧.json を読めない(${e.code || e.message})`, '束を作る step を実行してから、もう一度実行する'); }
const bundle = bundles.find((b) => b['部分の番号'] === n);
if (!bundle) die(1, `束の一覧に、部分の番号 ${n} の束がない`, '束の一覧の部分の番号を渡して、もう一度実行する');

// 業務の資料は、記号、番号、丸数字のどれでも箇条書きを書くので、書き方の違いで行を落とさない
const BULLET = /^\s*(?:(?:[-*+]|[0-9０-９]+[.)．）])\s+\S|[・•①-⑳]\s*\S)/;
// 表は、区切りの行(- と : と | と空白だけで、| を持つ行)の次から、| を持つ行が続く間とする(行頭の | がない表も拾う)
const SEPARATOR = /^(?=[^-]*-)(?=[^|]*\|)[\s|:-]+$/;

// ファイル全体を 1 回だけ読み、行ごとに、拾う行かを決める
function picks(lines) {
  const picked = new Set();
  let fence = '';
  let inTable = false;
  lines.forEach((raw, i) => {
    const l = raw.replace(/^(?:\s*>)+\s?/, ''); // 引用の中の行も拾う
    const f = l.match(/^\s*(`{3,}|~{3,})/);
    if (f) { fence = fence === f[1][0] ? '' : (fence || f[1][0]); inTable = false; return; }
    if (fence) return;
    if (inTable && l.includes('|')) { picked.add(i); return; }
    // 区切りの行の次の行から、表のデータ行にする(見出しの行と区切りの行は拾わない)
    if (SEPARATOR.test(l) && i > 0 && lines[i - 1].includes('|')) { inTable = true; return; }
    inTable = false;
    // 見出しは、渡すものの語を含んでいても、業務の事実の行ではないので拾わない
    if (/^#{1,6}\s/.test(l)) return;
    if (BULLET.test(l) || words.some((w) => l.includes(w))) picked.add(i);
  });
  return picked;
}

const cache = new Map();
const load = (file) => {
  if (!cache.has(file)) {
    let text;
    try { text = fs.readFileSync(path.resolve(work, file), 'utf8'); } catch (e) { die(1, `業務の資料 ${file} を読めない(${e.code || e.message})`, 'パスを確かめてから、もう一度実行する'); }
    const lines = maskLines(text).lines;
    cache.set(file, { lines, picked: picks(lines) });
  }
  return cache.get(file);
};
const rows = new Map();
const ranges = new Map();
for (const h of bundle['見出し']) {
  const { lines, picked } = load(h['ファイル']);
  const [a, b] = h['行の範囲'].split('-').map(Number);
  const end = b || a;
  if (!ranges.has(h['ファイル'])) ranges.set(h['ファイル'], []);
  ranges.get(h['ファイル']).push(h['行の範囲']);
  for (let i = a - 1; i < end && i < lines.length; i += 1) {
    if (picked.has(i)) rows.set(`${h['ファイル']}:${i + 1}`, { ファイル: h['ファイル'], 行番号: i + 1, 原文: lines[i].trimEnd() });
  }
}
const out = {
  ファイル: [...ranges].map(([file, r]) => ({ テストベースのファイル: file, 行の数: load(file).lines.length, 読んだ行の範囲: `${r.join('、')} 行` })),
  行: [...rows.values()].map((r, i) => ({ 番号: i + 1, ...r })),
};
// コードフェンスの中の図だけで流れを書いた束は、図を本文から拾うので止めない
const fenced = bundle['見出し'].some((h) => { const [a, b] = h['行の範囲'].split('-').map(Number); return load(h['ファイル']).lines.slice(a - 1, b || a).some((l) => /^\s*(`{3,}|~{3,})/.test(l)); });
if (out['行'].length === 0 && !fenced) die(1, `束の範囲の見出し(${out['ファイル'].map((x) => `${x['テストベースのファイル']} の ${x['読んだ行の範囲']}`).join('、')})に、拾える行が 1 件もない`, '業務の流れを箇条書きか表で書いてから、もう一度実行する');
const file = path.join(dir, `束-${n}-行の下書き.json`);
fs.writeFileSync(file, JSON.stringify(out, null, 2) + '\n');
process.stdout.write(JSON.stringify({ 書いた: file, 行の件数: out['行'].length }) + '\n');
