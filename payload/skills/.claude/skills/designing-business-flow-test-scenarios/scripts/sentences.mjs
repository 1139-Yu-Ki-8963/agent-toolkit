#!/usr/bin/env node
// 目的: シナリオ文を整える部品(tidy、plain、nl、join)と、シナリオ文が references/シナリオ文の書き方.json の規則 S01 から S11 に合うかを確かめる部品(checkSentence)を、ほかのスクリプトに渡す
// 引数: なし(import して使う部品。直接実行しても何もしない)
// 読むもの: references/シナリオ文の書き方.json
// 書くもの: なし
// 終了コード: 0 は読み込めた。読み込みの失敗は、例外で終わる
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rulesPath = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'references', 'シナリオ文の書き方.json');
const rules = JSON.parse(fs.readFileSync(rulesPath, 'utf8')).規則;
const rule = (no) => rules.find((r) => r.番号 === no);

const R07 = rule('S07');
const jp = R07.日本語の文字;
const spaceAfterJp = new RegExp(`(${jp})[ \\t\\u3000]+`, 'gu');
const spaceBeforeJp = new RegExp(`[ \\t\\u3000]+(${jp})`, 'gu');

// 日本語の文字の隣の空白を消す
export function tidy(s) {
  return String(s).replace(spaceAfterJp, '$1').replace(spaceBeforeJp, '$1');
}

// 括弧(全角と半角)とその中身を消してから、tidy する
export function plain(s) {
  let t = String(s);
  let prev;
  do {
    prev = t;
    t = t.replace(/（[^（）]*）|\([^()]*\)/g, '');
  } while (t !== prev);
  return tidy(t);
}

// 各要素を tidy して「・」でつなぐ
export function nl(items) {
  return items.map(tidy).join('・');
}

// 各要素を tidy して「、」でつなぐ
export function join(items) {
  return items.map(tidy).join('、');
}

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// 文の外れを、{番号, 内容, 直し方} の配列で返す。文末の【…】は、除いた本文で確かめる
export function checkSentence(sentence, scenario = {}) {
  const out = [];
  const add = (no, 内容) => out.push({ 番号: no, 内容, 直し方: rule(no).直し方 });
  const tail = new RegExp(`(?:${rule('S05').数えない末尾})+$`);
  const body = String(sentence).replace(tail, '');

  const r01 = rule('S01');
  for (const c of r01.禁止の文字) if (body.includes(c)) add('S01', `文にコロン「${c}」がある`);

  const r02 = rule('S02');
  const conds = Array.isArray(scenario[r02.数える欄]) ? scenario[r02.数える欄].filter((c) => !r02.数えない値.includes(c?.値)) : [];
  const toki = body.split(r02.要る語).length - 1;
  if (conds.length > 0 && toki < conds.length) add('S02', `欄 条件が ${conds.length} 件あるのに、「${r02.要る語}」が ${toki} 個しかない`);

  const r03 = rule('S03');
  const pieces = body.split('。');
  const endsWithPeriod = body.endsWith('。');
  const sentences = endsWithPeriod ? pieces.slice(0, -1) : pieces;
  if (!endsWithPeriod) add('S03', '文が「。」で終わらない');
  sentences.forEach((p) => {
    if (r03.許す語尾.some((a) => p.endsWith(a))) return;
    const bad = r03.禁止の語尾.find((e) => p.endsWith(e));
    if (bad) add('S03', `文「${p.slice(-12)}」が禁止の語尾「${bad}」で終わる`);
    else add('S03', `文「${p.slice(-12)}」が許す語尾で終わらない`);
  });
  const termRe = new RegExp(`(${r03.許す語尾.map(escapeRe).join('|')})、(?!${r03.つないでよい並び})`, 'g');
  for (const m of body.matchAll(termRe)) add('S03', `終止形「${m[1]}」のあとに「、」が続く`);

  const r04 = rule('S04');
  sentences.forEach((p) => {
    if (p.length > r04.字数の上限) add('S04', `文「${p.slice(0, 12)}…」が ${p.length} 字で、上限 ${r04.字数の上限} 字を超える`);
    const commas = p.split('、').length - 1;
    if (commas > r04.読点の上限) add('S04', `文「${p.slice(0, 12)}…」の読点が ${commas} 個で、上限 ${r04.読点の上限} 個を超える`);
  });

  const r05 = rule('S05');
  const pairs = r05.括弧の対;
  sentences.forEach((p) => {
    let opens = 0;
    let depth = 0;
    let nested = false;
    for (const ch of p) {
      if (pairs.some((q) => q[0] === ch)) { opens += 1; depth += 1; if (depth > 1) nested = true; }
      else if (pairs.some((q) => q[1] === ch)) depth -= 1;
    }
    if (opens > r05.括弧の上限) add('S05', `文「${p.slice(0, 12)}…」の括弧が ${opens} 組あり、上限 ${r05.括弧の上限} 組を超える`);
    if (nested) add('S05', `文「${p.slice(0, 12)}…」の括弧が入れ子になっている`);
  });
  for (const pat of r05.内部の記号) {
    const m = body.match(new RegExp(pat));
    if (m) add('S05', `内部の記号「${m[0]}」が文にある`);
  }

  const r06 = rule('S06');
  const flat = body.replace(/[\p{P}\p{S}\s]/gu, '');
  const n = r06.同じ語の長さ;
  const seen = new Map();
  let dup = null;
  for (let i = 0; i + n <= flat.length && !dup; i += 1) {
    const g = flat.slice(i, i + n);
    if (seen.has(g) && i - seen.get(g) >= n) dup = g;
    else if (!seen.has(g)) seen.set(g, i);
  }
  if (dup) add('S06', `同じ ${n} 字「${dup}」が 2 回ある`);

  if (tidy(body) !== body) add('S07', '日本語の文字の隣に空白がある');

  for (const seq of rule('S08').禁止の並び) if (body.includes(seq)) add('S08', `禁止の並び「${seq}」がある`);

  for (const pair of rule('S09').語の組) {
    if (String(scenario.名前 ?? '').includes(pair.語) && !body.replace(/。$/, '').endsWith(pair.文末)) {
      add('S09', `名前が「${pair.語}」を持つのに、文末が「${pair.文末}」でない`);
    }
  }

  const r10 = rule('S10');
  if (scenario[r10.対象の欄] === r10.対象の値) {
    const first = body.split('、')[0];
    if (!r10.最初の句の終わり.some((e) => first.endsWith(e))) add('S10', `最初の句「${first}」が「と」か「とき」で終わらない`);
  }

  const r11 = rule('S11');
  if (scenario[r11.対象の欄] === r11.対象の値 && scenario[r11.経路の欄] === r11.経路の値) {
    const steps = Array.isArray(scenario.流れ) ? scenario.流れ : [];
    for (const st of [steps[0], steps[steps.length - 1]]) {
      const name = st?.名前;
      if (name && r11.動詞の終わり.includes(name.slice(-1))) add('S11', `段の名前「${name}」が動詞の終わりで終わる`);
    }
  }
  return out;
}
