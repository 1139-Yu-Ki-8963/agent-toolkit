#!/usr/bin/env node
// 目的: 言い回しだけの直しの前の文と後の文を比べ、数字、義務と限定の語、範囲の語、否定のうち、消えたか、増えたか、変わった語を出す。合否は決めない(判定は、戻す直しの判定者が行う)
// 引数: "<前の文のファイル>" "<後の文のファイル>"。make-prompt.mjs は、関数 wordingDiff と diffNote を読み込んで使う
// 読むもの: 引数の 2 つのファイル
// 書くもの: 標準出力に、違いの 1 行。違いがなければ「なし」
// 終了コード: 0 は比べた(違いがあっても 0)。1 は中止(ファイルを読めない)。2 は引数の誤り
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { stop } from './read-markdown.mjs';

const KANJI = '一二三四五六七八九';
// 書き方だけが違う数字を、同じ字にそろえる(全角と半角、「二つ」と「2 つ」、桁の区切り)
const plain = (text) => String(text).normalize('NFKC').replace(/[一二三四五六七八九](?=\s*(?:つ|件|回|人|本|個|行|枚|体))/g, (c) => String(KANJI.indexOf(c) + 1)).replace(/(\d),(?=\d{3}(?!\d))/g, '$1');

// 1 行が、種類と、出す名前と、形。同じ名前の語は、同じ意味の語として数える。上の行が当てた字は、下の行では数えない(「なければならない」の「ない」を、否定に数えない)
const WORDS = [
  ['義務と限定', '必ず', /必ず|必須/g],
  ['義務と限定', 'しなければならない', /(?:なければ|なくては|ないと)(?:ならない|なりません|いけない|いけません)|べきで|べきだ|必要があ[るり]/g],
  ['義務と限定', 'してよい', /[てで]も?(?:よい|良い|いい|構わない|かまわない)/g],
  ['義務と限定', 'すべて', /すべて|全て|全部|全件/g],
  ['義務と限定', 'だけ', /だけ|のみ|に限る|に限り/g],
  ['義務と限定', '常に', /常に|いつも/g],
  ['範囲', '以上', /以上/g], ['範囲', '以下', /以下|以内/g], ['範囲', '未満', /未満/g], ['範囲', '超', /超え|超過/g], ['範囲', '最大', /最大|多くても/g], ['範囲', '最小', /最小|少なくとも/g], ['範囲', '以外', /以外|除き|除く|除いて/g],
  ['否定', '打ち消し', /(?<!少)ない(?!し)|(?<!み)なし|ません|なかった|なく(?!な)|なければ|[ぁ-ん一-鿿][かがさたなまらわせけげれめべえきみりい]ず(?=に|、|。)/g],
];

const count = (list) => { const m = new Map(); for (const v of list) m.set(v, (m.get(v) ?? 0) + 1); return m; };
function marks(text) {
  let rest = plain(text); const out = { 数字: (rest.match(/\d+(?:\.\d+)?/g) ?? []) };
  for (const [kind, name, re] of WORDS) rest = rest.replace(re, (m) => { (out[kind] ??= []).push(name); return ' '.repeat(m.length); });
  return out;
}

// 種類ごとに、前の文のほうに多い語と、後の文のほうに多い語。違いのない種類は入れない
export function wordingDiff(before, after) {
  const a = marks(before); const b = marks(after); const out = [];
  for (const kind of ['数字', '義務と限定', '範囲', '否定']) {
    const x = count(a[kind] ?? []); const y = count(b[kind] ?? []); const more = (p, q) => [...p].flatMap(([v, n]) => Array(Math.max(0, n - (q.get(v) ?? 0))).fill(v));
    const gone = more(x, y); const added = more(y, x);
    if (gone.length || added.length) out.push({ 種類: kind, 消えた語: gone, 増えた語: added });
  }
  return out;
}
export const diffNote = (diffs) => diffs.map((d) => `${d.種類}(${[d.消えた語.length ? `消えた: ${d.消えた語.join('、')}` : '', d.増えた語.length ? `増えた: ${d.増えた語.join('、')}` : ''].filter(Boolean).join('。')})`).join('、') || 'なし';

function main(argv) {
  if (argv.length !== 2) { process.stderr.write('呼び出しの誤り: node scripts/wording-diff.mjs "<前の文のファイル>" "<後の文のファイル>" の形で実行してください。\n'); return 2; }
  const [a, b] = argv.map((p) => { try { return fs.readFileSync(p, 'utf8'); } catch { return stop(1, `${p} を読めない。`, 'パスを確かめてから、もう一度実行する。'); } });
  process.stdout.write(`${diffNote(wordingDiff(a, b))}\n`);
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) {
  process.exitCode = main(process.argv.slice(2));
}
