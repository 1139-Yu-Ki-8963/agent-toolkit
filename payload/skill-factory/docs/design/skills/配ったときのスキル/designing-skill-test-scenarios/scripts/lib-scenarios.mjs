#!/usr/bin/env node
// 目的: このスキルのスクリプトが共通に使う部品として、一時フォルダの結果のファイルの名前、中止の 2 行の出し方、JSON の読み書き、テスト計画書の章の区切り方と表の読み方、シナリオの種類と実施する範囲と流すかの決め方を持つ
// 引数: なし(ほかのスクリプトが import して使う)
// 読むもの: なし
// 書くもの: なし
// 終了コード: なし(import して使う部品で、単独では実行しない)
import fs from 'node:fs';
import path from 'node:path';

// 一時フォルダの中のファイルの名前。中間成果物の表の置き場と同じ名前にする
export const FILES = {
  original: '読んだテスト計画書.md',
  plan: '読んだテスト計画書.json',
  selected: '実施するケースの番号.json',
  scenarios: 'シナリオの一覧.json',
  setupJudge: '前提の状況の判定.json',
  values: 'シナリオの表の値.json',
  phaseJudge: '正常系の phase の判定.json',
  decisions: 'シナリオの流すか.json',
  rejectJudge: '却下の理由の判定.json',
};

export const RANGES = ['正常系だけ', '1 回の実行で終わるすべて', '全件'];

// 中止の 2 行を標準エラーに出して、終了コード 1 で終える
export const stop = (reason, todo) => {
  console.error(`理由: ${reason}`);
  console.error(`ユーザーが次にすること: ${todo}`);
  process.exit(1);
};
export const usage = (text) => { console.error(text); process.exit(2); };

export const readJson = (dir, name) => JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8'));
export const writeJson = (dir, name, value) => fs.writeFileSync(path.join(dir, name), JSON.stringify(value, null, 2) + '\n');

// 一覧を読点で区切る。0 件は「なし」(全スキル共通の決まりの「2. チャットへの表示の書式」の一覧の書き方)
export const joinList = (list) => (list.length === 0 ? 'なし' : list.join('、'));
export const byNumber = (a, b) => Number(a) - Number(b);

// テスト計画書の行を、コードブロックの外の「## 」の行で章に区切る。
// コードブロックは、3 つ以上の逆引用符で始まる行で開き、開いた行の逆引用符の数以上の逆引用符だけの行で閉じる。閉じる行がないときは、ファイルの終わりまでをブロックの中とする。
// 戻り値の各行は、{ text, inCode }。章は { title, start, end }(start は見出しの行の添字、end は次の章の見出しの行の添字か行の数)
export function markCode(lines) {
  let fence = 0;
  return lines.map((text) => {
    if (fence === 0) {
      const m = text.match(/^(`{3,})/);
      if (m) { fence = m[1].length; return { text, inCode: true }; }
      return { text, inCode: false };
    }
    const t = text.trim();
    if (/^`+$/.test(t) && t.length >= fence) fence = 0;
    return { text, inCode: true };
  });
}

export function splitChapters(lines) {
  const marked = markCode(lines);
  const heads = [];
  marked.forEach((l, i) => { if (!l.inCode && l.text.startsWith('## ')) heads.push(i); });
  return {
    marked,
    chapters: heads.map((start, k) => ({ title: lines[start].slice(3).trim(), start, end: k + 1 < heads.length ? heads[k + 1] : lines.length })),
  };
}

// 表の行のセルを、前に \ のない | だけで区切る。セルの文字は、\| を含めて表のとおりに写す(書き戻すときに一字一句同じにするため)
export const cells = (line) => line.split(/(?<!\\)\|/).slice(1, -1).map((c) => c.trim());

// 章の中の最初の表を、見出しの行の列の名前で読む。区切りの行(|---|)は読まない
export function readTable(marked, chapter) {
  let header = null;
  const rows = [];
  for (let i = chapter.start + 1; i < chapter.end; i++) {
    const l = marked[i];
    if (l.inCode || !l.text.trim().startsWith('|')) { if (header) break; continue; }
    const c = cells(l.text.trim());
    if (!header) { header = c; continue; }
    if (c.every((x) => /^:?-+:?$/.test(x))) continue;
    rows.push(Object.fromEntries(header.map((h, k) => [h, c[k] ?? ''])));
  }
  return rows;
}

// シナリオの種類。上から順に見て最初に当たる種類に入れる
export function kindOf(scn, firstCase) {
  if (scn['含むケース'].includes(firstCase)) return '正常系';
  if (scn['実行の回数'] === '1' && scn['終わり方'] === '最終出力まで') return '最終出力まで';
  if (scn['実行の回数'] === '1') return '中止';
  return '2 回実行';
}

// シナリオの種類から実施する範囲を決める
export const rangeOf = (kind) => (kind === '正常系' ? '正常系だけ' : kind === '2 回実行' ? '全件' : '1 回の実行で終わるすべて');

// 流すかと流さない理由。selected は「すべて」か番号の一覧、range は案の実施する範囲
export function decide(scn, scnRange, range, selected, firstCase) {
  let run;
  if (selected === 'すべて') {
    if (range === '全件') run = true;
    else if (range === '1 回の実行で終わるすべて') run = scnRange === '正常系だけ' || scnRange === '1 回の実行で終わるすべて';
    else run = scnRange === '正常系だけ';
  } else {
    run = scn['含むケース'].some((c) => selected.includes(c)) || scn['含むケース'].includes(firstCase);
  }
  if (run) return { 流すか: '流す', 流さない理由: 'なし' };
  return { 流すか: '流さない', 流さない理由: selected === 'すべて' ? `実施する範囲 ${range} に含まれていない` : '実施するケースの番号に含まれていない' };
}
