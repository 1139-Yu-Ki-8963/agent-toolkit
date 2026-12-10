#!/usr/bin/env node
// 目的: 元のテストケースの md の表の形を確かめ、違反がないときだけ、元の md の絶対パスを 1 行で書いた場所のファイルを e2e のフォルダに書く
// 引数: "<元の md のパス>" "<e2e のフォルダ>"
// 読むもの: <元の md のパス>(読むだけで、書き換えず、写しも作らない)
// 書くもの: <e2e のフォルダ>/cases/<工程>/テストケースの場所.txt
// 終了コード: 0 は違反なし。1 は違反あり。2 は呼び出しの誤りか、読めないか書けない
// 元の md は読むだけで、書き換えず、写しも作らない。場所のファイルは <e2e のフォルダ>/cases/<工程>/テストケースの場所.txt とし、違反がないときだけ書く。
// 前提条件の形と、準備と、列「つながる前の行」の形は、人が承認した元の文なので違反にせず、「提案: 」で始まる行で出す。元が 14 列の古い形のときは、場所のファイルを書かずに止める。
import fs from 'node:fs';
import path from 'node:path';

const RESULT = '結果(合格、不合格、保留)';
const OLD_RESULT = '結果(合格、不合格、未実施)';
const COLS = ['ID', '対象', 'テスト観点', '確かめること', 'テスト技法', '前提条件', 'つながる前の行', '準備', '手順', '期待結果', RESULT, '実際の結果', '実施日', '実施者', '証跡と不具合の番号'];
const [srcPath, e2eDir, ...extra] = process.argv.slice(2);
const stop = (m) => { console.log(`呼び出しの誤り: ${m}`); process.exit(2); };
if (!srcPath || !e2eDir || extra.length > 0) stop('write-test-case-place.mjs <元の md のパス> <e2e のフォルダ>');
const read = (p) => { try { return fs.readFileSync(p, 'utf8'); } catch { return stop(`読めない: ${p}`); } };
const text = read(srcPath);
const src = text.split('\n');
const cells = (s) => s.trim().replace(/^\|/, '').replace(/\|$/, '').split(/(?<!\\)\|/).map((c) => c.trim());

// 表の始めと終わりの行の番号を、見出しとともに集める。コードの囲みの中は読まない。
function tableRanges(lines) {
  const out = [];
  let head = '';
  let fence = false;
  for (let i = 0; i < lines.length; i++) {
    if (/^\s*(```|~~~)/.test(lines[i])) { fence = !fence; continue; }
    if (fence) continue;
    const h = lines[i].match(/^#{1,6}\s+(.*)$/);
    if (h) { head = h[1].trim(); continue; }
    if (lines[i].trim().startsWith('|') && /^\s*\|[\s:|-]+\|\s*$/.test(lines[i + 1] ?? '')) {
      let j = i + 2;
      while (j < lines.length && lines[j].trim().startsWith('|')) j++;
      out.push({ head, start: i, end: j - 1 });
      i = j - 1;
    }
  }
  return out;
}

const stage = src[0].match(/^#\s+(.+)のテストケース\s*$/)?.[1];
if (!stage || /[/\\]/.test(stage)) stop('元の md の 1 行目が、見出し「# <工程>のテストケース」でない');
const ranges = tableRanges(src);
const main = ranges[0];
const kari = ranges.find((r) => r.head === '仮に決めた点');
if (!main || !kari) stop('元の md に、テストケースの表か節「仮に決めた点」の表がない');
if (!cells(src[main.start]).includes('つながる前の行')) stop('元の md が、列「つながる前の行」を持たない 14 列の古い形である');

const errors = [];
const notes = [];
// 列の並び、ID、つながる前の行、仮に決めた点を確かめる。列「結果」は古い名前も受ける。
const head = cells(src[main.start]).map((n) => (n === OLD_RESULT ? RESULT : n));
const rows = src.slice(main.start + 2, main.end + 1).map(cells);
if (head.join(',') !== COLS.join(',')) errors.push(`列の並びが違う: ${head.join(',')}`);
const col = (n) => head.indexOf(n);
const ids = rows.map((r) => r[0] ?? '');
for (const id of new Set(ids)) { const n = ids.filter((x) => x === id).length; if (id === '') errors.push('ID が空の行がある'); else if (n !== 1) errors.push(`${id}: 行が ${n} 行ある(1 行のはず)`); }
for (const r of rows) {
  const pre = r[col('前提条件')] ?? '';
  const prev = r[col('つながる前の行')] ?? '';
  if (!/^だれ: [^。]+。画面: [^。]+。データ: .+。$/u.test(pre)) notes.push(`提案: ${r[0]}: 前提条件が「だれ: 〜。画面: 〜。データ: 〜。」の形でない`);
  if (/([A-Za-z]+-[0-9]+|前の行)/u.test(pre)) notes.push(`提案: ${r[0]}: 前提条件が前の行を指している`);
  if (!/^(なし|[A-Za-z]+-[0-9]+(、[A-Za-z]+-[0-9]+)*)$/u.test(prev)) notes.push(`提案: ${r[0]}: つながる前の行が「なし」か「、」で並べた ID でない`);
  for (const x of prev.match(/[A-Za-z]+-\d+/g) ?? []) if (!ids.includes(x)) notes.push(`提案: ${r[0]}: つながる前の行の ${x} が、この表の ID にない`);
  if ((r[col('準備')] ?? '') === '') notes.push(`提案: ${r[0]}: 準備が空`);
}
const kh = cells(src[kari.start]);
for (const r of src.slice(kari.start + 2, kari.end + 1).map(cells)) {
  if (!/^仮-[0-9]+$/.test(r[kh.indexOf('番号')] ?? '')) errors.push(`仮に決めた点の ${r[0]}: 番号が「仮-<数>」の形でない`);
  if ((r[kh.indexOf('仮に決めた中身')] ?? '') === '') errors.push(`仮に決めた点の ${r[0]}: 仮に決めた中身が空`);
}

// 違反がないときだけ、元の md の絶対パスを場所のファイルに書き、読み直して確かめる。元の md が書き換わっていないことも確かめる。
const place = path.join(e2eDir, 'cases', stage, 'テストケースの場所.txt');
if (errors.length === 0) {
  const abs = fs.realpathSync(srcPath);
  try {
    fs.mkdirSync(path.dirname(place), { recursive: true });
    fs.writeFileSync(place, `${abs}\n`);
  } catch (e) { stop(`書けない: ${place}: ${e.message}`); }
  if (read(place) !== `${abs}\n`) errors.push(`${place}: 中身が、元の md の絶対パスの 1 行でない`);
  if (read(srcPath) !== text) errors.push(`${srcPath}: 確かめの間に、元の md が変わった`);
  if (errors.length === 0) console.log(`場所のファイル: ${place}`);
}
for (const e of errors) console.log(e);
for (const n of notes) console.log(n);
console.log(errors.length > 0 ? `問題あり: ${errors.length} 件(提案 ${notes.length} 件)` : `問題なし(提案 ${notes.length} 件)`);
process.exit(errors.length > 0 ? 1 : 0);
