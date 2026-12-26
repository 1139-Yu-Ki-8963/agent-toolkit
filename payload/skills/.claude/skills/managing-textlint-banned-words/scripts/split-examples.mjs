#!/usr/bin/env node
// 目的: 追加と変更の語の例文と、前の試験で通らなかった項目の例文を kuromojin で形態素に分け、同じ語の今の項目と並べて標準出力に出す
// 引数: "<一時フォルダのパス>" "<ツールのフォルダのパス>"。作業フォルダで実行する
// 読むもの: <一時フォルダのパス>/変更の内容.json と 試験の結果.json(あるときだけ)、references/変更の内容.schema.json、references/試験の結果.schema.json、references/番号と形の一覧.schema.json、今の辞書と設定と settings.json、<ツールのフォルダのパス>/node_modules/kuromojin
// 書くもの: <一時フォルダのパス>/番号と形の一覧.json(変更の番号、今の項目の番号、例文の形態素の形)
// 終了コード: 0 は分けた。1 は一時フォルダの JSON が形に合わない。2 は引数か Ajv 一式の不足。5 は、ファイルを読めないか書けないか、形態素に分けられない。9 は想定外の失敗
import path from 'node:path';
import { createRequire } from 'node:module';
import { readShaped, runWhenDirect, stop, writeShaped } from './guard-shape.mjs';
import { fixNumber, readState, TEMP, twoArgs } from './registration.mjs';

// 形が変わる品詞は、辞書の見出しの形で書くと、すべての活用に当たる。kuromojin が見出しを持たない語は「*」になるので、文中の形で書く
const fieldOf = (t) => (['動詞', '形容詞', '助動詞'].includes(t.pos) && t.basic_form !== '*' ? 'basic_form' : 'surface_form');
const line = (tokens) => tokens.map((t) => `${[t.surface_form, t.pos, t.pos_detail_1, t.basic_form].join('/')}(${fieldOf(t)})`).join(' | ');

export async function describe(state, result, tokenize) {
  const out = [];
  const forms = new Set();
  const split = async (s) => {
    const tokens = await tokenize(s);
    tokens.forEach((t) => [t.surface_form, t.basic_form].forEach((f) => forms.add(f)));
    return line(tokens);
  };
  const sentences = async (label, list) => {
    for (const s of list ?? []) out.push(`- ${label}: ${s}`, `  - 形態素: ${await split(s)}`);
  };
  const entries = state.dictionary?.entries ?? [];
  const showCurrent = (entry) => out.push(`- 今の項目の番号 ${entries.indexOf(entry) + 1}: ${JSON.stringify(entry)}`);
  for (const [i, c] of state.change.追加と変更.entries()) {
    out.push(`変更の番号 ${i + 1}: ${c.語}(種別: ${c.種別}、使い方: ${c.使い方}、言い換え: ${c.言い換え})`);
    await sentences('当てる例文', c.当てる例文);
    await sentences('当てない例文', c.当てない例文);
    entries.filter((e) => e.word === c.語).forEach(showCurrent);
  }
  for (const item of (result?.項目 ?? []).filter((r) => r.合否 === '通らない')) {
    out.push(`前の試験で通らなかった項目: ${item.語}(使い方: ${item.使い方})`);
    for (const e of item.例文) await sentences(`期待は「${e.期待}」、実際は「${e.実際}」の例文`, [e.文]);
    entries.filter((e) => e.word === item.語 && !state.change.追加と変更.some((c) => c.語 === item.語)).forEach((e) => {
      out.push(`- 直す組の変更の番号: ${fixNumber(state.change, entries.indexOf(e) + 1)}`);
      showCurrent(e);
    });
  }
  return { text: out.join('\n'), forms: [...forms] };
}

runWhenDirect(import.meta.url, async (argv) => {
  const [temp, tools] = twoArgs(argv, 'split-examples.mjs');
  const state = readState(temp, tools);
  const result = readShaped('試験の結果', path.join(temp, TEMP.試験の結果));
  let described;
  try {
    // ツールのフォルダの中の仮のファイルを起点にすると、そのフォルダの node_modules から読まれる
    const { tokenize } = createRequire(path.join(path.resolve(tools), 'loader.cjs'))('kuromojin');
    described = await describe(state, result, tokenize);
  } catch (e) {
    stop(5, `例文を形態素に分けられない(${e.message})`, '前提ツールの kuromojin を入れ直してから、もう一度実行する');
  }
  writeShaped('番号と形の一覧', path.join(temp, TEMP.番号と形の一覧), { 版: '1', 変更の番号: [...state.change.追加と変更.map((_, i) => i + 1), ...(state.dictionary?.entries ?? []).map((_, i) => fixNumber(state.change, i + 1))], 今の項目の番号: (state.dictionary?.entries ?? []).map((_, i) => i + 1), 例文の形: described.forms });
  console.log(described.text);
});
