#!/usr/bin/env node
// 目的: step 5-2 で実行者が書いた、画面のファイルと当てる節の組の JSON を、節の見出しの名前(例: Elevation & Depth)を頭の語にそろえてから、形(配列、file が絶対パスであるファイル、file の重なり、sections が 8 つの頭の語の 1 つ以上で重ならない)と、当てる節が決まらないファイルの有無と、件数で確かめる
// 引数: "<一時フォルダのパス>"
// 読むもの: <一時フォルダのパス>/画面のファイルと当てる節の組.json、<一時フォルダのパス>/確定した入力.json(調べる範囲)、組の file が指すファイルの有無
// 書くもの: 節の名前を頭の語にそろえて変わった組があり、合格したときだけ、<一時フォルダのパス>/画面のファイルと当てる節の組.json を書き直す(標準出力の最後の行に要約の JSON {"画面のファイルの数"}。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行)
// 終了コード: 0 は合格。1 は中止(形が違う、当てる節が決まらないファイルがある、画面のファイルが 0 件)。2 は呼び出しの誤りか、読むファイルを読めないか、書けないか、思わぬ誤りで止まった
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const HEAD_WORDS = ['Colors', 'Typography', 'Layout', 'Elevation', 'Shapes', 'Motion', 'Components', 'Accessibility'];
export const PAIRS_FILE = '画面のファイルと当てる節の組.json';
export const INPUT_FILE = '確定した入力.json';

class Stop extends Error {
  constructor(code, reason, next) { super(reason); this.code = code; this.reason = reason; this.next = next; }
}
const REWRITE = `step 5-2 で、${PAIRS_FILE} を [{"file": "<画面のファイルの絶対パス>", "sections": ["<節の頭の語>", …]}] の形で書き直してから、もう一度実行する。`;

const readJson = (file) => {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    throw new Stop(2, `${file.split(path.sep).join('/')} を JSON として読めない(${e.code ?? e.message.split('\n')[0]})`, 'step 2-3 と step 5-2 でそのファイルを書いたかを確かめてから、もう一度実行する。');
  }
};
const isText = (v) => typeof v === 'string' && v.trim() !== '';

// 節の見出しの名前を、頭の語にそろえる。語の中の頭の語が 1 つで、それが最初の語のときだけそろえ、ほかはそのまま返す。
export function headWord(s) {
  if (typeof s !== 'string') return s;
  const words = s.replace(/^#+\s*/, '').toLowerCase().split(/[\s&]+/);
  const hits = HEAD_WORDS.filter((h) => words.includes(h.toLowerCase()));
  return hits.length === 1 && hits[0].toLowerCase() === words[0] ? hits[0] : s;
}

// 組の配列を確かめ、形の違う点の一覧と、当てる節が決まらない件の一覧を返す。
export function checkPairs(pairs) {
  const bad = [];
  const undecided = [];
  if (!Array.isArray(pairs)) return { bad: ['組の JSON が配列でない'], undecided, count: 0 };
  const seen = new Map();
  pairs.forEach((p, k) => {
    const where = `${k + 1} 件目`;
    if (!p || typeof p !== 'object' || Array.isArray(p)) { bad.push(`${where}が file を持つ組でない`); return; }
    if (!isText(p.file)) bad.push(`${where}の file が空でない文字でない`);
    else if (!path.isAbsolute(p.file)) bad.push(`${where}の file「${p.file}」が絶対パスでない`);
    else if (!fs.existsSync(p.file) || !fs.statSync(p.file).isFile()) bad.push(`${where}の file「${p.file}」のファイルがない`);
    if (isText(p.file)) {
      // 区切りの違いと「..」だけが違う同じファイルを重なりとして見つけるため、絶対パスに直してから比べる。
      const key = path.resolve(p.file);
      if (seen.has(key)) bad.push(`${where}の file「${p.file}」が、${seen.get(key)} 件目と重なる`);
      else seen.set(key, k + 1);
    }
    if ('undecided' in p) {
      if (!isText(p.undecided)) bad.push(`${where}の undecided が空でない文字でない`);
      if ('sections' in p) bad.push(`${where}が、undecided と sections の両方を持つ`);
      if (isText(p.undecided) && isText(p.file)) undecided.push({ file: p.file, reason: p.undecided });
      return;
    }
    if (!Array.isArray(p.sections) || p.sections.length === 0) { bad.push(`${where}の sections が 1 つ以上の配列でない`); return; }
    const other = p.sections.filter((s) => !HEAD_WORDS.includes(s));
    if (other.length > 0) bad.push(`${where}の sections の「${other.join('、')}」が、${HEAD_WORDS.join('、')} のどれでもない`);
    const dup = p.sections.filter((s, i) => p.sections.indexOf(s) !== i);
    if (dup.length > 0) bad.push(`${where}の sections の「${[...new Set(dup)].join('、')}」が重なる`);
  });
  return { bad, undecided, count: pairs.length };
}

export function main(argv) {
  try {
    if (argv.length !== 1) throw new Stop(2, 'check-pairs.mjs の引数が 1 つでない', 'node "<SKILL.md があるフォルダ>/scripts/check-pairs.mjs" "<一時フォルダのパス>" の形で、もう一度実行する。');
    const [tmp] = argv;
    const input = readJson(path.join(tmp, INPUT_FILE));
    const pairs = readJson(path.join(tmp, PAIRS_FILE));
    const range = input?.調べる範囲 ?? 'なし';
    let changed = false;
    for (const p of Array.isArray(pairs) ? pairs : []) {
      if (!Array.isArray(p?.sections)) continue;
      const next = p.sections.map(headWord);
      if (next.some((s, i) => s !== p.sections[i])) { p.sections = next; changed = true; }
    }
    const { bad, undecided, count } = checkPairs(pairs);
    // 実行者の書き方の誤りを先に直してもらうため、形の違いを、当てる節が決まらないファイルより先に伝える。
    if (bad.length > 0) throw new Stop(1, `画面のファイルと当てる節の組の形が違う(${bad.join(' / ')})`, REWRITE);
    if (undecided.length > 0) throw new Stop(1, `画面のファイル ${undecided.map((u) => `${u.file} に当てる DESIGN.md の節が決まらない(${u.reason})`).join('。画面のファイル ')}`, '調べる範囲を、当てる節が決まる画面のファイルに絞って、もう一度依頼する。');
    if (count === 0) throw new Stop(1, `範囲の中に、画面のファイルがありません。範囲: ${range}`, '画面のファイルがある範囲を書いて、もう一度依頼する。');
    if (changed) {
      const file = path.join(tmp, PAIRS_FILE);
      try {
        fs.writeFileSync(file, `${JSON.stringify(pairs, null, 2)}\n`);
      } catch (e) {
        throw new Stop(2, `${file.split(path.sep).join('/')} を書けない(${e.code ?? e.message})`, '一時フォルダに書けるかを確かめてから、もう一度実行する。');
      }
    }
    process.stdout.write(JSON.stringify({ 画面のファイルの数: count }) + '\n');
    return 0;
  } catch (e) {
    // 決めていない誤り(読んだ JSON が思わぬ形のときなど)も、中止の 2 行で止める。
    if (!(e instanceof Stop)) e = new Stop(2, `check-pairs.mjs が思わぬ誤りで止まった(${String(e?.message ?? e).split('\n')[0]})`, '一時フォルダの、このスクリプトが読むファイルの形を確かめてから、もう一度実行する。');
    process.stderr.write(`理由: ${e.reason}。\nユーザーが次にすること: ${e.next}\n`);
    return e.code;
  }
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) process.exitCode = main(process.argv.slice(2));
