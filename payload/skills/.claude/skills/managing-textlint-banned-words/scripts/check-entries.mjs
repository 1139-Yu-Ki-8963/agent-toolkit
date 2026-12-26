#!/usr/bin/env node
// 目的: AI が決めた語の項目が、変更の内容のすべての語とすべての例文を持ち、今の辞書にある項目だけを置き換え、形態素の形を例文か使い方から取っているかを確かめる
// 引数: "<一時フォルダのパス>" "<ツールのフォルダのパス>"。作業フォルダで実行する
// 読むもの: <一時フォルダのパス>/語の項目.json と 変更の内容.json と 番号と形の一覧.json、references/語の項目.schema.json、references/変更の内容.schema.json、references/番号と形の一覧.schema.json、今の辞書と設定と settings.json
// 書くもの: なし(外れを標準エラーに出す)
// 終了コード: 0 は合う。1 は、形か中身の外れがある。2 は引数か Ajv 一式の不足。5 は、ファイルがないか読めない。6 は「決まらない」がある。9 は想定外の失敗
import path from 'node:path';
import { readShaped, runWhenDirect, stop } from './guard-shape.mjs';
import { fixNumber, groupsOf, isFix, readState, TEMP, twoArgs } from './registration.mjs';

export function findProblems(decided, change, entries, forms) {
  const out = [];
  const list = (v) => (v === undefined ? [] : [v].flat());
  const formsOf = (tokens) => tokens.flatMap((t) => [...list(t.surface_form), ...list(t.basic_form)]);
  const used = new Set();
  const sameSet = (where, field, given, wanted) => {
    for (const s of wanted) if (!given.includes(s)) out.push(`${where} の ${field} に「${s}」がない。直し方: どれかの項目の ${field} に加える`);
    for (const s of given) if (!wanted.includes(s)) out.push(`${where} の ${field} の「${s}」が、元の例文にない。直し方: 元の例文を 1 字も変えずに書く`);
  };
  change.追加と変更.forEach((c, i) => {
    const count = decided.項目の組.filter((g) => g.変更の番号 === i + 1).length;
    if (count !== 1) out.push(`変更の番号 ${i + 1}(${c.語})の組が ${count} 件ある。直し方: 1 件にする`);
  });
  const groups = groupsOf(decided);
  decided.置き換え.forEach((r) => { if (!groups.some((g) => g.変更の番号 === r.変更の番号)) out.push(`置き換えの変更の番号 ${r.変更の番号} の組がない。直し方: 同じ番号の組を加えるか、置き換えから除く`); });
  for (const g of groups) {
    const where = `変更の番号 ${g.変更の番号} の組`;
    const request = change.追加と変更[g.変更の番号 - 1];
    const fixed = entries.findIndex((_, i) => fixNumber(change, i + 1) === g.変更の番号) + 1;
    if (!request && !fixed) { out.push(`${where} の番号が、変更の内容にも今の辞書にもない。直し方: 形態素の一覧の番号を書く`); continue; }
    if (isFix(change, g.変更の番号) && String(g.置き換える項目) !== String(fixed)) { out.push(`${where} の置き換えが、今の項目の番号 ${fixed} の 1 件でない。直し方: 置き換えに、変更の番号 ${g.変更の番号} と今の項目の番号 ${fixed} の組を 1 件書く`); continue; }
    for (const n of g.置き換える項目) {
      if (!entries[n - 1]) out.push(`${where} の置き換える項目 ${n} が、今の辞書にない。直し方: 形態素の一覧の「今の項目の番号」を書く`);
      else if (request && entries[n - 1].word !== request.語) out.push(`${where} の置き換える項目 ${n} の語が「${request.語}」でない。直し方: 同じ語の項目の番号を書く`);
      if (used.has(n)) out.push(`${where} の置き換える項目 ${n} を、別の組も持つ。直し方: 1 つの組だけに書く`);
      used.add(n);
    }
    const source = request ?? { 当てる例文: entries[g.置き換える項目[0] - 1]?.flagged ?? [], 当てない例文: entries[g.置き換える項目[0] - 1]?.allowed ?? [] };
    sameSet(where, 'flagged', g.項目.flatMap((e) => e.flagged), source.当てる例文);
    sameSet(where, 'allowed', g.項目.flatMap((e) => e.allowed), source.当てない例文);
    // どの例文にも使い方にもない語は、試験で当たりを確かめられないので、値として認めない
    const same = entries.filter((e, i) => (request ? e.word === request.語 : i === fixed - 1));
    const text = [request?.使い方, ...same.map((e) => e.usage)].join('\n');
    const known = new Set([...forms, ...same.flatMap((e) => formsOf(e.tokens ?? []))]);
    for (const f of new Set(g.項目.flatMap((e) => formsOf(e.tokens)))) if (!known.has(f) && !text.includes(f)) out.push(`${where} の tokens の「${f}」が、例文の形態素にも使い方にもない。直し方: 形態素の一覧にある形か、使い方が挙げる語を書く`);
    // すべての条件があってもなくてもよいと、どの文にも当たるので、必ず当てる条件を 1 つ求める
    g.項目.forEach((e, k) => { if (e.tokens.every((t) => t._skippable)) out.push(`${where} の ${k + 1} 件目の tokens が、_skippable でない条件を持たない。直し方: 語に当てる条件を加える`); });
  }
  return out;
}

runWhenDirect(import.meta.url, (argv) => {
  const [temp, tools] = twoArgs(argv, 'check-entries.mjs');
  const { change, dictionary } = readState(temp, tools);
  const file = path.join(temp, TEMP.語の項目);
  const decided = readShaped('語の項目', file);
  if (!decided) stop(5, `${file} がない`, '一時フォルダに書けるかを確かめてから、もう一度実行する');
  const choices = readShaped('番号と形の一覧', path.join(temp, TEMP.番号と形の一覧));
  if (!choices) stop(5, `${path.join(temp, TEMP.番号と形の一覧)} がない`, '一時フォルダに書けるかを確かめてから、もう一度実行する');
  if (decided.決まらない.length) stop(6, `語の項目が決まらない(${decided.決まらない.map((d) => `${d.語}: ${d.理由}`).join(' / ')})`, '挙がった語の使い方と例文を書き足してから、もう一度依頼する');
  const problems = findProblems(decided, change, dictionary?.entries ?? [], choices.例文の形);
  if (problems.length) stop(1, `語の項目に外れがある(${problems.join(' / ')})`, '外れの行の直し方のとおりに語の項目を直してから、もう一度実行する');
});
