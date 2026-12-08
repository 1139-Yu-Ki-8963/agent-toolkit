#!/usr/bin/env node
// 元のテストケースの md から写しを書き、元との違いと、写しの表の形を確かめる(step 4-3)。
// 使い方: node write-test-case-copy.mjs <元の md のパス> <写しのパス> <部品のフォルダ>
// 部品のフォルダは、テストケースの表.md(見出しの行と区切りの行を含む 15 列の表)と、仮に決めた点の足し.md(足す行だけ)を持つ。
// 前提条件の形と、準備と、15 列の元の列「つながる前の行」の形は、元の文なので違反にせず、「提案: 」で始まる行で出す。
// 終了コード: 0 は違反なし、1 は違反あり、2 は呼び出しの誤りか、読めないか書けない。部品のフォルダは、終わるときに消す。
import fs from 'node:fs';
import path from 'node:path';

const RESULT = '結果(合格、不合格、保留)';
const OLD_RESULT = '結果(合格、不合格、未実施)';
const COLS = ['ID', '対象', 'テスト観点', '確かめること', 'テスト技法', '前提条件', 'つながる前の行', '準備', '手順', '期待結果', RESULT, '実際の結果', '実施日', '実施者', '証跡と不具合の番号'];
const [srcPath, copyPath, partsDir] = process.argv.slice(2);
const finish = (code) => { if (partsDir) fs.rmSync(partsDir, { recursive: true, force: true }); process.exit(code); };
const stop = (m) => { console.log(`呼び出しの誤り: ${m}`); finish(2); };
if (!srcPath || !copyPath || !partsDir) stop('write-test-case-copy.mjs <元の md のパス> <写しのパス> <部品のフォルダ>');
const read = (p) => { try { return fs.readFileSync(p, 'utf8'); } catch { return stop(`読めない: ${p}`); } };
const src = read(srcPath).split('\n');
const tableLines = read(path.join(partsDir, 'テストケースの表.md')).split('\n').filter((l) => l.trim() !== '');
const addLines = read(path.join(partsDir, '仮に決めた点の足し.md')).split('\n').filter((l) => l.trim() !== '');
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

const ranges = tableRanges(src);
const main = ranges[0];
const kari = ranges.find((r) => r.head === '仮に決めた点');
if (!main || !kari) stop('元の md に、テストケースの表か節「仮に決めた点」の表がない');
const envAt = src.findIndex((l) => l.startsWith('- テスト環境:'));
const fromLine = `- 写しの元: ${srcPath}`;
const out = [];
for (let i = 0; i < src.length; i++) {
  if (i === main.start) { out.push(...tableLines); i = main.end; continue; }
  out.push(src[i]);
  if (i === envAt) out.push(fromLine);
  if (i === kari.end) out.push(...addLines);
}
if (envAt < 0) out.splice(main.start, 0, fromLine, '');
try {
  fs.mkdirSync(path.dirname(copyPath), { recursive: true });
  fs.writeFileSync(copyPath, out.join('\n'));
} catch (e) { stop(`書けない: ${copyPath}: ${e.message}`); }

const errors = [];
const notes = [];
// 元との違いが、行「- 写しの元:」、テストケースの表、仮に決めた点に足した行の 3 つだけかを見る。
const copy = fs.readFileSync(copyPath, 'utf8').split('\n');
const cr = tableRanges(copy);
const ck = cr.find((r) => r.head === '仮に決めた点');
const keepCopy = copy.filter((l, i) => l !== fromLine && !(i >= cr[0].start && i <= cr[0].end) && !(ck && i > ck.end - addLines.length && i <= ck.end));
const keepSrc = src.filter((l, i) => !(i >= main.start && i <= main.end));
if (envAt < 0) keepCopy.splice(main.start, 1);
if (keepCopy.join('\n') !== keepSrc.join('\n')) errors.push('元との違いが、行「- 写しの元:」、テストケースの表、仮に決めた点に足した行のほかにもある');

// 手順書 01 の 1-7 の確かめ: 列の並び、ID、元の行との一字一句の比べ、つながる前の行、仮に決めた点。
const head = cells(copy[cr[0].start]);
const rows = copy.slice(cr[0].start + 2, cr[0].end + 1).map(cells);
if (head.join(',') !== COLS.join(',')) errors.push(`列の並びが違う: ${head.join(',')}`);
const col = (n) => head.indexOf(n);
const ids = rows.map((r) => r[0]);
const srcHead = cells(src[main.start]).map((n) => (n === OLD_RESULT ? RESULT : n));
const srcRows = src.slice(main.start + 2, main.end + 1).map(cells);
const srcIds = srcRows.map((r) => r[0]);
const added = !srcHead.includes('つながる前の行');
for (const id of srcIds) { const n = ids.filter((x) => x === id).length; if (n !== 1) errors.push(`${id}: 行が ${n} 行ある(1 行のはず)`); }
for (const id of new Set(ids)) if (!srcIds.includes(id)) errors.push(`${id}: 元の md にない行`);
for (const r of rows) {
  const s = srcRows.find((x) => x[0] === r[0]);
  if (s) for (const [k, n] of srcHead.entries()) if (col(n) >= 0 && (r[col(n)] ?? '') !== (s[k] ?? '')) errors.push(`${r[0]}: 列「${n}」が元の行と違う`);
  const pre = r[col('前提条件')] ?? '';
  const prev = r[col('つながる前の行')] ?? '';
  if (!/^だれ: [^。]+。画面: [^。]+。データ: .+。$/u.test(pre)) notes.push(`提案: ${r[0]}: 前提条件が「だれ: 〜。画面: 〜。データ: 〜。」の形でない`);
  if (/([A-Za-z]+-[0-9]+|前の行)/u.test(pre)) notes.push(`提案: ${r[0]}: 前提条件が前の行を指している`);
  const prevBad = [];
  if (!/^(なし|[A-Za-z]+-[0-9]+(、[A-Za-z]+-[0-9]+)*)$/u.test(prev)) prevBad.push(`${r[0]}: つながる前の行が「なし」か「、」で並べた ID でない`);
  for (const x of prev.match(/[A-Za-z]+-\d+/g) ?? []) if (!ids.includes(x)) prevBad.push(`${r[0]}: つながる前の行の ${x} が、この表の ID にない`);
  if (added) errors.push(...prevBad); else notes.push(...prevBad.map((e) => `提案: ${e}`));
  if ((r[col('準備')] ?? '') === '') notes.push(`提案: ${r[0]}: 準備が空`);
}
if (ck) {
  const kh = cells(copy[ck.start]);
  for (const r of copy.slice(ck.start + 2, ck.end + 1).map(cells)) {
    if (!/^仮-[0-9]+$/.test(r[kh.indexOf('番号')] ?? '')) errors.push(`仮に決めた点の ${r[0]}: 番号が「仮-<数>」の形でない`);
    if ((r[kh.indexOf('仮に決めた中身')] ?? '') === '') errors.push(`仮に決めた点の ${r[0]}: 仮に決めた中身が空`);
  }
}
for (const e of errors) console.log(e);
for (const n of notes) console.log(n);
console.log(errors.length > 0 ? `問題あり: ${errors.length} 件(提案 ${notes.length} 件)` : `問題なし(提案 ${notes.length} 件)`);
finish(errors.length > 0 ? 1 : 0);
