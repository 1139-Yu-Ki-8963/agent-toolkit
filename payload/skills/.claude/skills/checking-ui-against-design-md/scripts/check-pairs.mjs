#!/usr/bin/env node
// 目的: step 5-2 で実行者が書いた、画面のファイルと当てる節の組の JSON を、節の見出しの名前(例: Elevation & Depth)を頭の語にそろえてから、形のファイルに合うか(欄の有無、sections が 8 つの頭の語の 1 つ以上で重ならない)と、file が絶対パスであるファイルか、file の重なりと、当てる節が決まらないファイルの有無と、件数で確かめる
// 引数: "<一時フォルダのパス>"
// 読むもの: <一時フォルダのパス>/画面のファイルと当てる節の組.json、<一時フォルダのパス>/確定した入力.json(調べる範囲)、組の file が指すファイルの有無、references/ の形のファイル(画面のファイルと当てる節の組.schema.json、確定した入力.schema.json)
// 書くもの: 節の名前を頭の語にそろえて変わった組があり、合格したときだけ、<一時フォルダのパス>/画面のファイルと当てる節の組.json を書き直す(標準出力の最後の行に要約の JSON {"画面のファイルの数"}。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行)
// 終了コード: 0 は合格。1 は組か確定した入力の形が違う(組は、書き直してもう一度確かめる)。5 は中止(入れるか当てる節が決まらないファイルがある、画面のファイルが 0 件)。2 は呼び出しの誤りか、読むファイルを読めないか、書けないか、思わぬ誤りで止まった
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { StopError, joinProblems, readShaped, reportStop, shapeProblems, writeShaped } from './json-files.mjs';

export const HEAD_WORDS = ['Colors', 'Typography', 'Layout', 'Elevation', 'Shapes', 'Motion', 'Components', 'Accessibility'];
export const PAIRS_FILE = '画面のファイルと当てる節の組.json';
export const INPUT_FILE = '確定した入力.json';

const REWRITE = `step 5-2 で、${PAIRS_FILE} を [{"file": "<画面のファイルの絶対パス>", "sections": ["<節の頭の語>", …]}] の形で書き直してから、もう一度実行する。`;

const readJson = (file) => {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    // Windows の区切り(\)のパスも、/ の区切りにそろえて出すため。
    throw new StopError(2, `${file.split(path.sep).join('/')} を JSON として読めない(${e.code ?? e.message.split('\n')[0]})`, 'step 2-4 と step 5-2 でそのファイルを書いたかを確かめてから、もう一度実行する。');
  }
};

// 節の見出しの名前を、頭の語にそろえる。語の中の頭の語が 1 つで、それが最初の語のときだけそろえ、ほかはそのまま返す。
export function headWord(s) {
  if (typeof s !== 'string') return s;
  // 「## Elevation & Depth」のような見出しの全文を、頭の語と比べられるように、見出しの記号を除き、空白と & で語に分ける。
  const words = s.replace(/^#+\s*/, '').toLowerCase().split(/[\s&]+/);
  const hits = HEAD_WORDS.filter((h) => words.includes(h.toLowerCase()));
  return hits.length === 1 && hits[0].toLowerCase() === words[0] ? hits[0] : s;
}

// 組の配列を確かめ、合わない点の一覧と、当てる節が決まらない件の一覧を返す。形は形のファイルで確かめ、形に合うときだけ、形のファイルで決められない点(絶対パスか、ファイルがあるか、同じファイルの重なり)を確かめる。
export function checkPairs(pairs) {
  const shape = shapeProblems('画面のファイルと当てる節の組', pairs);
  if (shape.length > 0) return { bad: [joinProblems(shape)], undecided: [], count: Array.isArray(pairs) ? pairs.length : 0 };
  const bad = [];
  const undecided = [];
  const seen = new Map();
  pairs.forEach((p, k) => {
    const where = `${k + 1} 件目`;
    if (!path.isAbsolute(p.file)) bad.push(`${where}の file「${p.file}」が絶対パスでない`);
    else if (!fs.existsSync(p.file) || !fs.statSync(p.file).isFile()) bad.push(`${where}の file「${p.file}」のファイルがない`);
    // 区切りの違いと「..」だけが違う同じファイルを重なりとして見つけるため、絶対パスに直してから比べる。
    const key = path.resolve(p.file);
    if (seen.has(key)) bad.push(`${where}の file「${p.file}」が、${seen.get(key)} 件目と重なる`);
    else seen.set(key, k + 1);
    if (p.undecided !== undefined) undecided.push({ file: p.file, reason: p.undecided });
  });
  return { bad, undecided, count: pairs.length };
}

export function main(argv) {
  try {
    if (argv.length !== 1) throw new StopError(2, 'check-pairs.mjs の引数が 1 つでない', 'node "<SKILL.md があるフォルダ>/scripts/check-pairs.mjs" "<一時フォルダのパス>" の形で、もう一度実行する。');
    const [tmp] = argv;
    const input = readShaped(path.join(tmp, INPUT_FILE), '確定した入力', 'step 2-4 の resolve-inputs.mjs');
    const pairs = readJson(path.join(tmp, PAIRS_FILE));
    const range = input.調べる範囲;
    let changed = false;
    for (const p of Array.isArray(pairs) ? pairs : []) {
      if (!Array.isArray(p?.sections)) continue;
      const next = p.sections.map(headWord);
      if (next.some((s, i) => s !== p.sections[i])) { p.sections = next; changed = true; }
    }
    const { bad, undecided, count } = checkPairs(pairs);
    // 実行者の書き方の誤りを先に直してもらうため、形の違いを、当てる節が決まらないファイルより先に伝える。
    if (bad.length > 0) throw new StopError(1, `画面のファイルと当てる節の組の形が違う(${bad.join(' / ')})`, REWRITE);
    // 決まらないファイルと 0 件は、組を書き直しても解けないので、書き直しに戻る終了コード 1 と分ける
    if (undecided.length > 0) throw new StopError(5, `画面のファイル ${undecided.map((u) => `${u.file} に当てる DESIGN.md の節が決まらない(${u.reason})`).join('。画面のファイル ')}`, '調べる範囲を、当てる節が決まる画面のファイルに絞って、もう一度依頼する。');
    if (count === 0) throw new StopError(5, `範囲の中に、画面のファイルがありません。範囲: ${range}`, '画面のファイルがある範囲を書いて、もう一度依頼する。');
    if (changed) writeShaped(path.join(tmp, PAIRS_FILE), '画面のファイルと当てる節の組', pairs, 'step 5-2 の check-pairs.mjs');
    process.stdout.write(JSON.stringify({ 画面のファイルの数: count }) + '\n');
    return 0;
  } catch (e) {
    return reportStop(e, 'check-pairs.mjs');
  }
}

if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
