#!/usr/bin/env node
// 目的: 検証計画書の回答の表と直しの記録の表に、行を追加する部品
// 引数: なし
// 読むもの: なし
// 書くもの: なし
// 終了コード: なし
import { CHAPTERS, chapterRanges, NONE, splitRow, stageSections } from './plan.mjs';

// 表の 1 つのセルに入るように、改行を空白にし、縦線を打ち消す
const cell = (value) => String(value).replace(/\r?\n/g, ' ').replace(/\|/g, '\\|');
const rowText = (cells) => '| ' + cells.map(cell).join(' | ') + ' |';

// 表の最後の行のあとに追加する。「なし」だけの行は、置き換える
function append(lines, from, to, cells) {
  let last = -1;
  for (let i = from; i < to; i++) if (lines[i].trim().startsWith('|')) last = i;
  if (last < 0) throw new Error('行を追加する表がない。');
  const empty = splitRow(lines[last]).every((c) => c === NONE);
  lines.splice(empty ? last : last + 1, empty ? 1 : 0, rowText(cells));
}

export function addRow(text, key, cells) {
  const lines = text.split('\n');
  const [from, to] = chapterRanges(lines)[CHAPTERS.indexOf('依頼の文と回答の文')];
  const section = stageSections(lines.slice(from, to)).find((s) => s.キー === key);
  if (!section) throw new Error('章 11 に段階の節がない。');
  append(lines, from + section.開始, from + section.終了, cells);
  return lines.join('\n');
}

export function addRecord(text, where, before, after, reason) {
  const lines = text.split('\n');
  const [from, to] = chapterRanges(lines)[CHAPTERS.indexOf('計画の直しの記録')];
  const now = new Date();
  const two = (n) => String(n).padStart(2, '0');
  const at = now.getFullYear() + '-' + two(now.getMonth() + 1) + '-' + two(now.getDate()) + ' ' + two(now.getHours()) + ':' + two(now.getMinutes());
  append(lines, from, to, [at, where, before, after, reason]);
  return lines.join('\n');
}
