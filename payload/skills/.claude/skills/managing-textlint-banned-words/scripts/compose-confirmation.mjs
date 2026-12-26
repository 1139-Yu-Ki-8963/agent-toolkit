#!/usr/bin/env node
// 目的: 書く中身の案を今の中身と比べ、書く一覧と、書く前にユーザーに見せる確認の文面を作って標準出力の JSON に出す
// 引数: "<一時フォルダのパス>" "<ツールのフォルダのパス>"。作業フォルダで実行する
// 読むもの: <一時フォルダのパス>/変更の内容.json、見送った項目.json(あるときだけ)、案/ のファイル、references/変更の内容.schema.json、references/見送った項目.schema.json、今の辞書と設定と settings.json
// 書くもの: なし
// 終了コード: 0 は、書くファイルがすべて新しい。3 は、すべてのファイルが今の中身と同じ。4 は、中身の違うファイルを上書きする。1 は一時フォルダの JSON が形に合わない。2 は引数か Ajv 一式の不足。5 は読めない。9 は想定外の失敗
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { readShaped, runWhenDirect, stop } from './guard-shape.mjs';
import { readProposal, readState, TEMP, twoArgs } from './registration.mjs';

const quote = (list) => list.map((w) => `「${w}」`).join('');
const unique = (list) => [...new Set(list)];

export function splitFiles(proposal) {
  const same = (f) => f.案 === null || isDeepStrictEqual(f.案, f.今);
  return { write: proposal.filter((f) => !same(f)), keep: proposal.filter((f) => same(f) && f.今 !== null) };
}

export function composeText(state, proposal, dropped) {
  const { write, keep } = splitFiles(proposal);
  const before = state.dictionary?.entries ?? [];
  const after = proposal[0].案.entries;
  const has = (w) => before.some((e) => e.word === w);
  const words = unique(state.change.追加と変更.map((c) => c.語)).filter((w) => after.some((e) => e.word === w));
  const removed = unique(state.change.削除);
  const absent = unique(state.change.追加と変更.filter((c) => c.種別 === '変更' && !has(c.語)).map((c) => c.語));
  // 依頼の文と見比べやすいように、追加、変更、削除の順に言う。辞書にまだない語は「辞書に」、ある語は「辞書の」と言い分ける
  const parts = [
    [words.filter((w) => !has(w)), 'を追加します'], [words.filter(has), 'を変更します'], [removed.filter(has), 'を削除します'],
  ].filter(([list]) => list.length).map(([list, verb]) => `辞書${verb === 'を追加します' ? 'に' : 'の'}${quote(list)}${verb}`);
  if (dropped.length) parts.push(`${quote(unique(dropped.map((d) => d.語)))}は辞書に追加できません`);
  const lines = [`**${parts.length ? parts.join('。') : write.length ? '辞書と設定と hooks のうち、ないものを作ります' : '辞書と設定と hooks は、今のままです'}**`];
  for (const e of after.filter((x) => !before.some((b) => isDeepStrictEqual(b, x)))) {
    lines.push(`- ${e.word}: 止める形は、${e.usage}。止める例は${quote(e.flagged.slice(0, 1))}、止めない例は${quote(e.allowed.slice(0, 1))}、言い換えは「${e.replacement}」です。`);
  }
  for (const w of absent) lines.push(`- ${w}: 変更の依頼ですが、今の辞書にないので、新しく追加します。`);
  for (const w of removed) lines.push(`- ${w}: ${has(w) ? '辞書のすべての項目を除きます。' : '今の辞書にないので、何も除きません。'}`);
  for (const d of dropped) lines.push(`- ${d.語}: ${d.使い方}の形は、${d.理由}ため、辞書に入れません。代わりに、${d.代わり}ことを勧めます。${has(d.語) && !after.some((e) => e.word === d.語) ? '今の辞書にある同じ語の項目も除きます。' : ''}`);
  if (state.hooks === 'なし') lines.push('- hooks の登録: md と HTML を書くたびに検査する項目を、settings.json に追加します。');
  if (state.hooks === '古い形') lines.push('- hooks の置き換え: settings.json の古い形の項目を、HTML の見える文も検査する新しい項目に置き換えます。');
  for (const f of write) lines.push(`- 書き込む先(${f.今 === null ? '新しく作る' : '上書きする'}): ${f.名前} ${f.パス}`);
  if (!write.length) lines.push('- 書き込む先: なし(すべてのファイルが、今の中身と同じです)');
  return { 確認の文面: lines.join('\n'), 書く一覧: write.map((f) => ({ 一時のパス: f.一時のパス, 書く先: f.パス })), 上書きするパス: write.filter((f) => f.今 !== null).map((f) => f.パス), 変更のないファイル: keep.map((f) => f.パス) };
}

runWhenDirect(import.meta.url, (argv) => {
  const [temp, tools] = twoArgs(argv, 'compose-confirmation.mjs');
  const state = readState(temp, tools);
  const proposal = readProposal(temp, state);
  if (!proposal[0].案 || !proposal[1].案) stop(5, `${temp} に辞書か設定の案がない`, 'スキルを最初から実行し直す');
  const dropped = readShaped('見送った項目', path.join(temp, TEMP.見送った項目))?.見送った項目 ?? [];
  const made = composeText(state, proposal, dropped);
  console.log(JSON.stringify(made, null, 2));
  if (!made.書く一覧.length) return 3;
  return made.上書きするパス.length ? 4 : 0;
});
