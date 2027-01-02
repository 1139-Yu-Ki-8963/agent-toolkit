#!/usr/bin/env node
// 目的: AI が一時フォルダに書いた仕分けの結果(step 3-6)と直しの記録(step 3-7)が、リファレンス 修正の決まり.md の「結果の JSON の形」の章の形で、元の一覧と一致するかを確かめる
// 引数: <3-6 か 3-7> "<一時フォルダのパス>"
// 読むもの: <一時フォルダのパス> の 多数の判定.json と 仕分けの結果.json。3-7 のときは 直しの記録.json、確かめた依頼.json、直しの記録にある対象のファイル
// 書くもの: なし(標準出力に件数の 1 行)
// 終了コード: 0 は形に合い、直す件がある。3 は形に合い、直す件が 0 件。1 は形に合わない。2 は引数の誤り
import { argsOf, stop, readJson, readText, applyPairs, filesOf } from './common.mjs';

const [step, tmp] = argsOf(['step の番号', '一時フォルダのパス']);
if (!['3-6', '3-7'].includes(step)) stop(2, `step の番号 ${step} が、3-6 か 3-7 でない。`, 'step の番号を確かめて、もう一度実行する。');
const errors = [];
const filled = (v) => typeof v === 'string' && v.trim() !== '';
const finish = (file, count) => {
  if (errors.length > 0) stop(1, `${file} が決めた形でない(${errors.join('。')})。`, 'もう一度実行する。');
  console.log(`直す件: ${count} 件`);
  process.exit(count === 0 ? 3 : 0);
};

const majority = readJson(tmp, '多数の判定.json').多数の判定;
const sortedFile = readJson(tmp, '仕分けの結果.json');
const sorted = Array.isArray(sortedFile.仕分けの結果) ? sortedFile.仕分けの結果 : [];
const fix = sorted.filter((s) => s.種類 === '直す指摘').map((s) => s.番号);

if (step === '3-6') {
  if (JSON.stringify(sortedFile).includes('"決まらない"')) errors.push('値「決まらない」を持つ');
  for (const m of majority) {
    const rows = sorted.filter((s) => s.番号 === m.番号);
    if (rows.length !== 1) { errors.push(`番号 ${m.番号} の行が 1 つでない`); continue; }
    const [s] = rows;
    if (!['直す指摘', '規約集が決めた語', '保留'].includes(s.種類)) errors.push(`番号 ${m.番号} の種類が、3 つの種類のどれでもない`);
    else if (m.判定 !== '違反' && s.種類 !== '保留') errors.push(`番号 ${m.番号} は、多数の判定が「${m.判定}」なのに、種類が「保留」でない`);
    if (!filled(s.理由)) errors.push(`番号 ${m.番号} の理由が空`);
  }
  for (const s of sorted) if (!majority.some((m) => m.番号 === s.番号)) errors.push(`番号 ${s.番号} が、多数の判定にない`);
  finish('仕分けの結果.json', fix.length);
}

const record = readJson(tmp, '直しの記録.json');
const { 対象のファイルの一覧: files } = readJson(tmp, '確かめた依頼.json');
if (JSON.stringify(record).includes('"決まらない"')) errors.push('値「決まらない」を持つ');
if (!Array.isArray(record.直し) || !Array.isArray(record.保留に移した対)) errors.push('欄「直し」か欄「保留に移した対」が、配列でない');
else {
  for (const [rows, keys] of [[record.直し, ['ファイル', '前の文', '後の文', '元', '根拠']], [record.保留に移した対, ['ファイル', '前の文', '根拠', '理由', '元']]]) {
    for (const r of rows) {
      for (const k of keys) if (!filled(r[k])) errors.push(`前の文「${r.前の文}」の件の欄「${k}」が空`);
      if (!files.includes(r.ファイル)) errors.push(`ファイル ${r.ファイル} が、対象のファイルの一覧にない`);
      if (r.元 !== '同じ原因の箇所' && !fix.includes(r.元)) errors.push(`元 ${r.元} が、直す指摘の番号でない`);
    }
  }
  for (const no of fix) if (![...record.直し, ...record.保留に移した対].some((r) => r.元 === no)) errors.push(`直す指摘 ${no} の対がない`);
  for (const r of record.直し) if (r.前の文 === r.後の文) errors.push(`前の文「${r.前の文}」と後の文が同じ`);
  if (errors.length === 0) {
    for (const f of filesOf(record.直し)) {
      const { bad, why } = applyPairs(readText(f), record.直し.filter((r) => r.ファイル === f));
      if (bad) errors.push(`${f} の前の文「${bad.前の文}」: ${why}`);
    }
  }
}
finish('直しの記録.json', record.直し?.length ?? 0);
