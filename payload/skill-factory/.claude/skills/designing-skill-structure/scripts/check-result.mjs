#!/usr/bin/env node
// 目的: AI が決める step(4-1、5-1、5-2、5-3、6-1、6-2、7-1、7-2、8-1、8-3、9-1)が一時フォルダに書いた結果の JSON を、リファレンスの「結果の JSON の形」の章の形で確かめ、step 8-1 では質問の件数を出す
// 引数: <step の番号> "<一時フォルダのパス>/<結果の名前>.json"
// 読むもの: <結果の名前>.json と、step 6-2 では同じフォルダの 切り方の案の一覧.json、step 8-3 と質問が 0 件の step 8-1 では同じフォルダの 分割設計書の下書き.json と 質問の一覧.json と 書く下書き.json
// 書くもの: なし(step 8-1 では、標準出力に質問の件数を出す)
// 終了コード: 0 は形に合う。1 は形に合わないか、欄「決まらない」を持つ。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';

const stop = (code, reason, next) => {
  console.error(`理由: ${reason}`);
  console.error(`ユーザーが次にすること: ${next}`);
  process.exit(code);
};

const str = (v) => typeof v === 'string' && v.trim() !== '';
const strList = (v) => Array.isArray(v) && v.every(str);
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

// 結果の項目ごとの形。値は、その欄が満たす確かめ方。
const SKILL = { 'SKILL.md のパス': str, name: str, description: str };
const OVERLAP = { スキルの名前: str, 'SKILL.md のパス': str, description: str, 重なる作業の番号: strList };
const RELATED = { ...OVERLAP, 入力の名前の一覧: strList, 最終出力の名前の一覧: strList };
const PLAN = { 番号: str, 名前: str, 切る候補: str, 切る所: str, スキルの一覧: str, 根拠: str };
const CHAPTERS = ['## 1. 選んだ切り方と根拠', '## 2. 作業と受け持つスキルの対応', '## 3. 新しく作るスキル', '## 4. スキルの間の受け渡し', '## 5. 質問への答えの一覧', '## 6. 値の出どころ', '## 7. 切り方の案の一覧'];
const draft = (text) => {
  if (!str(text)) return ['空でない文字でない'];
  const lines = text.split(/\r?\n/);
  const p = [];
  if (!/^# .+のスキルの分割設計書$/.test(lines[0])) p.push('1 行目が「# <作業の名前>のスキルの分割設計書」でない');
  if (!lines.some((l) => l.startsWith('要件定義書: '))) p.push('「要件定義書: 」の行がない');
  const found = lines.filter((l) => l.startsWith('## '));
  if (found.join('\n') !== CHAPTERS.join('\n')) p.push(`章の見出しが「${CHAPTERS.join('」「')}」の 7 つをこの順に持たない`);
  return p;
};

// step ごとの、結果の名前、一覧の欄の名前、1 件の形、件数の下限と上限。
const SPEC = {
  '4-1': { name: '作業の流れの表', list: { 作業の流れの表: { 番号: str, 作業: str, 入力: strList, 出力: strList } }, min: 1 },
  '5-1': { name: '集めた既にあるスキルの一覧', list: { 組の一覧: SKILL }, extra: { 既にあるスキルとの重なり: str, 調べた範囲: str } },
  '5-2': { name: '重なるスキルの一覧', list: { 重なるスキルの一覧: OVERLAP } },
  '5-3': { name: '関係するスキルの一覧', list: { 関係するスキルの一覧: RELATED } },
  '6-1': { name: '切り方の案の一覧', list: { 切り方の案の一覧: PLAN }, min: 1, max: 3 },
  '6-2': { name: '選んだ案', extra: { 選んだ案: (v) => isObj(v) && Object.entries(PLAN).every(([k, f]) => f(v[k])) } },
  '7-1': { name: '分割設計書の下書き', text: '分割設計書の下書き' },
  '7-2': { name: '受け渡しの指摘の一覧', list: { 受け渡しの指摘の一覧: { 箇所: str, 条件: str } } },
  '8-1': { name: '質問の一覧', list: { 質問の一覧: { 番号: str, 章と項目: str, 質問の文: str } } },
  '8-3': { name: '書く下書き', text: '書く下書き' },
  '9-1': { name: '受け渡しの見本の一覧', list: { 受け渡しの見本の一覧: { パス: (v) => str(v) && v.includes('/テストの見本/'), 中身: str } } },
};

const [step, file, ...extra] = process.argv.slice(2);
if (!SPEC[step] || !file || extra.length > 0) {
  stop(2, `check-result.mjs の引数が、step の番号(${Object.keys(SPEC).join('、')} のどれか)と結果の JSON のパスの 2 つでない。`, 'スキルの step のとおりに引数を渡して、もう一度実行する。');
}
const spec = SPEC[step];
const again = 'スキルをもう一度実行する。';
let result;
try {
  result = JSON.parse(fs.readFileSync(file, 'utf8'));
} catch {
  stop(1, `step ${step} の結果 ${file} を、JSON として読めない。`, again);
}
if (!isObj(result)) stop(1, `step ${step} の結果 ${file} が、JSON のオブジェクトでない。`, again);
if ('決まらない' in result) stop(1, `step ${step} で「${spec.name}」が決まらない(${result['決まらない']})。`, '要件定義書と聞き取りの記録を見直してから、もう一度実行する。');

const keys = [...Object.keys(spec.list || {}), ...Object.keys(spec.extra || {}), ...(spec.text ? [spec.text] : [])];
const problems = [];
for (const k of Object.keys(result)) if (!keys.includes(k)) problems.push(`欄「${k}」は、結果の形にない`);
for (const k of keys) if (!(k in result)) problems.push(`欄「${k}」がない`);
let count = 0;
if (problems.length === 0) {
  for (const [k, item] of Object.entries(spec.list || {})) {
    const v = result[k];
    if (!Array.isArray(v)) { problems.push(`欄「${k}」が一覧でない`); continue; }
    count = v.length;
    v.forEach((e, i) => {
      if (!isObj(e)) { problems.push(`欄「${k}」の ${i + 1} 件目がオブジェクトでない`); return; }
      for (const [ik, f] of Object.entries(item)) if (!f(e[ik])) problems.push(`欄「${k}」の ${i + 1} 件目の「${ik}」が形に合わない`);
      for (const ik of Object.keys(e)) if (!(ik in item)) problems.push(`欄「${k}」の ${i + 1} 件目の「${ik}」は、結果の形にない`);
    });
  }
  for (const [k, f] of Object.entries(spec.extra || {})) if (!f(result[k])) problems.push(`欄「${k}」が形に合わない`);
  if (spec.text) for (const p of draft(result[spec.text])) problems.push(`欄「${spec.text}」の${p}`);
}
if (problems.length === 0 && step === '6-1' && count === 0) {
  stop(1, '規約集 skill-writing-rule の規約「スキルの切り分け方」の規則に合う切り方の案がない。', '要件定義書の作業の順の表と出すものの表を見直してから、もう一度実行する。');
}
if (problems.length === 0 && spec.min && count < spec.min) problems.push(`件数が ${spec.min} 未満である`);
if (problems.length === 0 && spec.max && count > spec.max) problems.push(`件数が ${spec.max} を超える`);
if (problems.length === 0 && step === '6-2') {
  const plans = path.join(path.dirname(file), '切り方の案の一覧.json');
  let list = [];
  try { list = JSON.parse(fs.readFileSync(plans, 'utf8'))['切り方の案の一覧'] || []; } catch { problems.push(`${plans} を読めない`); }
  if (problems.length === 0 && !list.some((p) => p['番号'] === result['選んだ案']['番号'])) problems.push('欄「選んだ案」の番号が、切り方の案の一覧にない');
}
if (problems.length === 0 && (step === '8-3' || (step === '8-1' && count === 0))) {
  const load = (name) => {
    const p = path.join(path.dirname(file), `${name}.json`);
    try { return JSON.parse(fs.readFileSync(p, 'utf8'))[name]; } catch { problems.push(`${p} を読めない`); return null; }
  };
  const rows = (text) => {
    const body = String(text).split(CHAPTERS[4])[1]?.split(/^## /m)[0] ?? '';
    return Math.max(body.split(/\r?\n/).filter((l) => l.startsWith('|')).length - 2, 0);
  };
  const [before, questions, after] = [load('分割設計書の下書き'), load('質問の一覧'), load('書く下書き')];
  if (problems.length === 0 && rows(after) !== rows(before) + questions.length) problems.push(`書く下書きの章 5 の行の数 ${rows(after)} が、前からある行の数 ${rows(before)} と質問の件数 ${questions.length} の和でない`);
}
if (problems.length > 0) stop(1, `step ${step} の結果 ${file} が、結果の形に合わない(${problems.join('。')})。`, again);
if (step === '8-1') console.log(String(count));
