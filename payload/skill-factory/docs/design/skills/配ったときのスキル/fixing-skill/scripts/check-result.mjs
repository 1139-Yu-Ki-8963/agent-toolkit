#!/usr/bin/env node
// 目的: AI が決める step(3-2、3-6、4-2、5-1)が一時フォルダに書いた結果を、リファレンス スキルの修正の決まり.md の「結果の JSON の形」の章の形で確かめ、3-2 と 3-6 では直す指摘の数を出す
// 引数: <step の番号> "<結果のファイルのパス>"。step 4-2 だけは、そのあとに "<対象のスキルのフォルダ>"
// 読むもの: <結果のファイルのパス> と、同じフォルダの、3-2 は 探した指摘の一覧.json、3-6 は 2 体の判定の結果.json、4-2 は 仕分けの結果.json、5-1 は 出どころの内容.json。4-2 は、直しの記録にある対象のスキルのフォルダの下のファイル
// 書くもの: なし(3-2 と 3-6 は、標準出力に「直す指摘の数: <数>」の 1 行。外れたときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行)
// 終了コード: 0 は形に合う。1 は形に合わないか、値「決まらない」を持つ。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { resolvePath } from './read-markdown.mjs';

export const FIX_KINDS = ['致命的な誤り', '機械的な不一致', 'スキルの誤り', 'ユーザーの依頼'];
const KINDS = {
  突き合わせの指摘の一覧: ['誤検知', '範囲の外', '範囲の外(致命的)', '致命的な誤り', '機械的な不一致', '推論の好み', '致命的の候補', '既知の残り', '保留', '古い指摘'],
  ユーザーの依頼の一覧: ['ユーザーの依頼', '保留', '古い指摘'],
  判定の記録: ['判定の材料の不足', 'テストの期待の誤り', '規約か雛形が原因', '実行者の揺れ', 'スキルの誤り'],
};
const str = (v) => typeof v === 'string' && v.trim() !== '';
const MOTION = /^[1-7] \S/;

// 外れた点を集める。step ごとの確かめは、外れた点の文の配列を返す
export function check(step, data, ctx) {
  const errs = [];
  const e = (m) => errs.push(m);
  if (JSON.stringify(data).includes('"決まらない"')) e('値「決まらない」を持つ');
  if (step === '3-2' || step === '3-6') {
    const kind = data.出どころの種類;
    const list = Array.isArray(data.指摘) ? data.指摘 : (e('欄「指摘」が配列でない'), []);
    const want = step === '3-2' ? (ctx.探した指摘の一覧?.指摘 ?? []).map((f) => String(f.番号)) : (ctx['2 体の判定の結果']?.ケース ?? []).map((c) => String(c.ケースの番号));
    if (step === '3-2' && kind !== ctx.探した指摘の一覧?.出どころの種類) e(`欄「出どころの種類」が ${ctx.探した指摘の一覧?.出どころの種類} でない`);
    if (step === '3-6' && kind !== '判定の記録') e('欄「出どころの種類」が「判定の記録」でない');
    const got = list.map((s) => String(s.番号));
    for (const n of want) if (got.filter((g) => g === n).length !== 1) e(`番号 ${n} の行が 1 つでない`);
    for (const n of got) if (!want.includes(n)) e(`番号 ${n} は、元の一覧にない`);
    for (const s of list) {
      const at = `番号 ${s.番号}`;
      if (!(KINDS[kind] ?? []).includes(s.種類)) e(`${at} の種類 ${s.種類} が、閉じた選択肢にない`);
      for (const k of ['起きたこと', '直す理由', '変わる動き', '添える値', '合否']) if (!str(s[k])) e(`${at} の欄「${k}」が空`);
      if (str(s.変わる動き) && s.変わる動き !== 'なし' && !MOTION.test(s.変わる動き)) e(`${at} の変わる動き「${s.変わる動き}」が「<1 から 7 の番号> <語句>」か「なし」でない`);
      if (['致命的な誤り', 'ユーザーの依頼', 'スキルの誤り'].includes(s.種類) && s.直す理由 === 'なし') e(`${at} の直す理由(筋書きか、ユーザーの依頼の直す理由)が「なし」`);
      if (['ユーザーの依頼', 'スキルの誤り'].includes(s.種類) && !MOTION.test(s.変わる動き ?? '') && s.変わる動き !== 'なし') e(`${at} の変わる動きがない`);
    }
    if (step === '3-2') {
      for (const f of ctx.探した指摘の一覧?.指摘 ?? []) {
        const s = list.find((x) => String(x.番号) === String(f.番号));
        if (s && (s.種類 === '古い指摘') !== Boolean(f.古い指摘)) e(`番号 ${f.番号} は、古い指摘のラベル${f.古い指摘 ? 'がある' : 'がない'}のに、種類が ${s.種類}`);
      }
    }
    if (step === '3-6') {
      for (const c of ctx['2 体の判定の結果']?.ケース ?? []) {
        const s = list.find((x) => String(x.番号) === String(c.ケースの番号));
        if (!s) continue;
        if (s.合否 !== c.合否) e(`番号 ${c.ケースの番号} の合否が、2 体の判定の結果と違う`);
        const moved = c.種類 === 'スキルの誤り' && s.種類 === '規約か雛形が原因';
        if (s.種類 !== c.種類 && !moved) e(`番号 ${c.ケースの番号} の種類 ${s.種類} が、2 体の判定の結果の ${c.種類} と違い、「スキルの誤り」から「規約か雛形が原因」へ移したものでもない`);
        if (moved && s.添える値 === 'なし') e(`番号 ${c.ケースの番号} の添える値(原因の規則)が「なし」`);
      }
      const used = [...new Set(list.map((s) => s.種類))];
      const each = data.種類ごとの起きたこと ?? {};
      for (const k of used) if (!str(each[k])) e(`種類ごとの起きたことに、種類 ${k} の文がない`);
      if (used.includes('規約か雛形が原因')) for (const k of ['原因の文', '規約か雛形の直す案']) if (!str(data[k]) || data[k] === 'なし') e(`欄「${k}」が空`);
    }
    return { errs, fixes: list.filter((s) => FIX_KINDS.includes(s.種類)).length };
  }
  if (step === '4-2') {
    const sorted = ctx.仕分けの結果?.指摘 ?? [];
    const toFix = sorted.filter((s) => FIX_KINDS.includes(s.種類)).map((s) => String(s.番号));
    const pairs = Array.isArray(data.直し) ? data.直し : (e('欄「直し」が配列でない'), []);
    for (const n of toFix) if (!pairs.some((p) => String(p.指摘の番号) === n)) e(`直す指摘 ${n} の対がない`);
    const files = [];
    pairs.forEach((p, i) => {
      const at = `対 ${i + 1}(指摘 ${p.指摘の番号})`;
      if (!toFix.includes(String(p.指摘の番号))) e(`${at} の指摘の番号は、直す指摘でない`);
      if (!str(p.ファイル) || path.isAbsolute(p.ファイル) || p.ファイル.split('/').includes('..')) { e(`${at} のファイルが、対象のスキルのフォルダからの相対パスでない`); return; }
      for (const k of ['前の文', '後の文', '直した step の番号', 'step の変更']) if (!str(p[k])) e(`${at} の欄「${k}」が空`);
      if (p.前の文 === p.後の文) e(`${at} の前の文と後の文が同じ`);
      if (str(p['直した step の番号']) && !/\d+-\d+/.test(p['直した step の番号'])) e(`${at} の直した step の番号が「<phase>-<step>」の形でない`);
      let text = null;
      try { text = fs.readFileSync(path.join(ctx.target, p.ファイル), 'utf8'); } catch { e(`${at} のファイル ${p.ファイル} を読めない`); }
      if (text !== null && str(p.前の文)) {
        const k = text.indexOf(p.前の文);
        if (k === -1 || text.indexOf(p.前の文, k + 1) !== -1) e(`${at} の前の文が、${p.ファイル} の中で 1 か所だけに当たらない`);
        files.push({ f: p.ファイル, k, i });
      }
    });
    // ファイルのパスの順に並び、同じファイルの中では下の行の対から順に並ぶ
    for (let i = 1; i < files.length; i++) {
      const a = files[i - 1];
      const b = files[i];
      if (a.f > b.f || (a.f === b.f && a.k < b.k)) e(`対 ${b.i + 1} が、ファイルのパスの順と、同じファイルの中で下の行から順の並びになっていない`);
    }
    return { errs };
  }
  if (step === '5-1') {
    const nums = (ctx.出どころの内容?.テストの材料?.テストケースの一覧 ?? []).map((r) => String(r['番号']));
    const named = Array.isArray(data.名指しするケースの番号) ? data.名指しするケースの番号 : (e('欄「名指しするケースの番号」が配列でない'), []);
    for (const n of named) if (!nums.includes(String(n))) e(`名指しするケースの番号 ${n} が、テストケースの一覧にない`);
    return { errs };
  }
  return { errs: [`step ${step} は、結果を確かめる step でない`] };
}

function main(argv) {
  const [step, file, target] = argv;
  if (!['3-2', '3-6', '4-2', '5-1'].includes(step) || !file || (step === '4-2' && !target)) {
    process.stderr.write('呼び出しの誤り: node scripts/check-result.mjs <3-2|3-6|4-2|5-1> "<結果のファイルのパス>" ["<対象のスキルのフォルダ>"(4-2 だけ)] の形で実行してください。\n');
    return 2;
  }
  const dir = path.dirname(file);
  const load = (name) => { try { return JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8')); } catch { return null; } };
  let data;
  try { data = JSON.parse(fs.readFileSync(file, 'utf8')); } catch {
    process.stderr.write(`理由: ${file} を JSON として読めない。\nユーザーが次にすること: step ${step} の結果を、リファレンスの「結果の JSON の形」の章の形で書き直してから、もう一度実行する。\n`);
    return 1;
  }
  const ctx = { 探した指摘の一覧: load('探した指摘の一覧.json'), '2 体の判定の結果': load('2 体の判定の結果.json'), 仕分けの結果: load('仕分けの結果.json'), 出どころの内容: load('出どころの内容.json'), target: target ? resolvePath(target) : null };
  const { errs, fixes } = check(step, data, ctx);
  if (errs.length > 0) {
    process.stderr.write(`理由: step ${step} の結果 ${file} が、決めた形と違う(${errs.join('。')})。\nユーザーが次にすること: 結果の外れた箇所を確かめてから、もう一度実行する。\n`);
    return 1;
  }
  if (fixes !== undefined) process.stdout.write(`直す指摘の数: ${fixes}\n`);
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) {
  process.exitCode = main(process.argv.slice(2));
}
