#!/usr/bin/env node
// 目的: AI が決める step(2-5、4-1、5-1、5-2、5-3、7-1)が一時フォルダに書いた結果を、リファレンスの「結果の JSON の形」の章の形で確かめる
// 引数: <step の番号> "<結果のファイルのパス>"(step 7-1 は構成の案の下書きの .md、ほかは .json)
// 読むもの: <結果のファイルのパス>と、step 5-1 と 5-3 では同じフォルダの phase の一覧.json
// 書くもの: なし
// 終了コード: 0 は形に合う。1 は形に合わないか、欄「決まらない」を持つか、step 2-5 で文脈になかった章がある。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';

const stop = (code, reason, next) => {
  console.error(`理由: ${reason}`);
  console.error(`ユーザーが次にすること: ${next}`);
  process.exit(code);
};

const str = (v) => typeof v === 'string' && v.trim() !== '';
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const oneOf = (list) => (v) => str(v) && list.includes(v);
const startsOne = (list) => (v) => str(v) && list.some((x) => v.startsWith(x));
const strList = (v) => Array.isArray(v) && v.every(str);

// step 2-5 の閉じた選択肢: 文脈にあるかを見る章の名前
const RULE_CHAPTERS = [
  '規約集 skill-writing-rule の規約の章',
  '規約集 skill-template-rule の規約の章',
  '雛形の「省ける部分」の章',
  '雛形の「決まった値の一覧」の章',
  '雛形の「全スキル共通の決まり」の章',
  '雛形の「全スキル共通のスクリプト」の章',
  '雛形の「全スキル共通のスクリプトのテスト」の章',
  '雛形の「雛形の本文」の章',
];
const PHASE = { 番号: (v) => /^\d+$/.test(v ?? ''), 名前: str, 作業の番号: str, 'phase の入力': str, 'phase の出力': str };
const INPUT = {
  項目: str,
  入力の種類: oneOf(['ユーザーのチャット入力', '既存のファイル', 'コマンドの結果']),
  必須か任意か: startsOne(['必須', '任意']),
  受け取り方: str,
  読み取れないときの動作: startsOne(['聞き取る', '既定の値を使う', 'AI が案を作る', '中止する']),
};
const OUTPUT = { 名前: str, 出力の種類: startsOne(['ファイル', 'フォルダ', 'チャットへの表示']), 見分け方: str, '0 件でもよいか': oneOf(['はい', 'いいえ']) };
const STEP = {
  step: (v) => /^\d+-\d+$/.test(v ?? ''),
  名前: str,
  種別: oneOf(['固定の手順', 'AI による推論']),
  流れのパターン: oneOf(['直列', '分岐', '繰り返し', 'やり直し', 'ユーザー確認', '委任']),
  入力: str, 出力: str, 中止の条件: str, 中止の理由: str, ユーザーが次にすること: str, 中止までの成果物: str,
  選択肢: str, 行き先: str, '1 件の定義': str, '0 件のときの動き': str, 決めた値: str, 使うリファレンスの章: str,
};
const ATTACHED = { パス: startsOne(['references/', 'scripts/']), 種類: str, 内容: str, 章の本文: str };
const VALUE = { 名前: str, '出す step': str, '使う step': str, 中身: str };
const INTERMEDIATE = { 名前: str, 置き場: str, '作る step': str, '消す step': str };
const CRITERIA = { phase: (v) => /^\d+$/.test(v ?? ''), 条件の一覧: (v) => strList(v) && v.length > 0 };
const CHAPTERS = ['## 1. 名前と description', '## 2. 出力先のフォルダと前提ツール', '## 3. 開始時の入力', '## 4. 最終出力', '## 5. phase の一覧', '## 6. step の一覧', '## 7. 受け渡す値', '## 8. 中間成果物', '## 9. 付属のファイル', '## 10. 省ける部分の選択', '## 11. 値の出どころ'];

// step ごとの、結果の名前、一覧の欄(1 件の形と件数の下限)、ほかの欄
const SPEC = {
  '2-5': { name: '文脈になかった章の一覧', extra: { 文脈になかった章の一覧: (v) => Array.isArray(v) && v.every(oneOf(RULE_CHAPTERS)) } },
  '4-1': { name: 'phase の一覧', list: { 'phase の一覧': [PHASE, 1], 開始時の入力の表: [INPUT, 1], 最終出力の表: [OUTPUT, 1] }, extra: { name: (v) => /^[a-z0-9]+(-[a-z0-9]+)*$/.test(v ?? ''), 題名: str, description: str } },
  '5-1': { name: 'step の一覧', list: { 'step の一覧': [STEP, 1], 付属のファイルの一覧: [ATTACHED, 0] } },
  '5-2': { name: '受け渡す値の表と中間成果物の表', list: { 受け渡す値の表: [VALUE, 0], 中間成果物の表: [INTERMEDIATE, 0] } },
  '5-3': { name: '合格の条件', list: { 合格の条件: [CRITERIA, 1] } },
  '7-1': { name: '構成の案の下書き', text: true },
};

const [step, file, ...extra] = process.argv.slice(2);
if (!SPEC[step] || !file || extra.length > 0) {
  stop(2, `check-result.mjs の引数が、step の番号(${Object.keys(SPEC).join('、')} のどれか)と結果のファイルのパスの 2 つでない。`, 'スキルの step のとおりに引数を渡して、もう一度実行する。');
}
const spec = SPEC[step];
const again = 'スキルをもう一度実行する。';
let raw;
try {
  raw = fs.readFileSync(file, 'utf8');
} catch {
  stop(1, `step ${step} の結果 ${file} を読めない。`, again);
}
const problems = [];

if (spec.text) {
  // step 7-1: 構成の案の下書き(Markdown)の題名の行、「分割設計書: 」の行、11 章の見出しの並び
  const lines = raw.split(/\r?\n/);
  if (!/^# .+の構成の案$/.test(lines[0] ?? '')) problems.push('1 行目が「# <スキルの名前>の構成の案」でない');
  if (!lines.some((l) => l.startsWith('分割設計書: '))) problems.push('「分割設計書: 」の行がない');
  const found = lines.filter((l) => l.startsWith('## '));
  if (found.join('\n') !== CHAPTERS.join('\n')) problems.push(`章の見出しが「${CHAPTERS.join('」「')}」の 11 個をこの順に持たない`);
} else {
  let result;
  try {
    result = JSON.parse(raw);
  } catch {
    stop(1, `step ${step} の結果 ${file} を、JSON として読めない。`, again);
  }
  if (!isObj(result)) stop(1, `step ${step} の結果 ${file} が、JSON のオブジェクトでない。`, again);
  if ('決まらない' in result) stop(1, `step ${step} で「${spec.name}」が決まらない(${result['決まらない']})。`, '分割設計書と要件定義書を見直してから、もう一度実行する。');
  const keys = [...Object.keys(spec.list || {}), ...Object.keys(spec.extra || {})];
  for (const k of Object.keys(result)) if (!keys.includes(k)) problems.push(`欄「${k}」は、結果の形にない`);
  for (const k of keys) if (!(k in result)) problems.push(`欄「${k}」がない`);
  if (problems.length === 0) {
    for (const [k, [item, min]] of Object.entries(spec.list || {})) {
      const v = result[k];
      if (!Array.isArray(v)) { problems.push(`欄「${k}」が一覧でない`); continue; }
      if (v.length < min) problems.push(`欄「${k}」の件数が ${min} 未満である`);
      v.forEach((e, i) => {
        if (!isObj(e)) { problems.push(`欄「${k}」の ${i + 1} 件目がオブジェクトでない`); return; }
        for (const [ik, f] of Object.entries(item)) if (!f(e[ik])) problems.push(`欄「${k}」の ${i + 1} 件目の「${ik}」が形に合わない`);
        for (const ik of Object.keys(e)) if (!(ik in item)) problems.push(`欄「${k}」の ${i + 1} 件目の「${ik}」は、結果の形にない`);
      });
    }
    for (const [k, f] of Object.entries(spec.extra || {})) if (!f(result[k])) problems.push(`欄「${k}」が形に合わない`);
  }
  // 結果の間の食い違い
  if (problems.length === 0 && step === '2-5' && result['文脈になかった章の一覧'].length > 0) {
    stop(1, `規約集の一式(${result['文脈になかった章の一覧'].join('、')})が読み込まれていない。`, 'このスキルが skills フォルダの直下にあるか、規約集と雛形の `paths` がその場所に当たるかを確かめてから、もう一度実行する。');
  }
  if (problems.length === 0 && step === '4-1') {
    result['phase の一覧'].forEach((p, i) => { if (p['番号'] !== String(i + 1)) problems.push(`欄「phase の一覧」の ${i + 1} 件目の番号が ${i + 1} でない`); });
  }
  if (problems.length === 0 && (step === '5-1' || step === '5-3')) {
    const pf = path.join(path.dirname(file), 'phase の一覧.json');
    let phases = [];
    try { phases = JSON.parse(fs.readFileSync(pf, 'utf8'))['phase の一覧'].map((p) => p['番号']); } catch { problems.push(`${pf} を読めない`); }
    if (problems.length === 0 && step === '5-1') {
      const next = {};
      for (const s of result['step の一覧']) {
        const [ph, n] = s.step.split('-');
        if (!phases.includes(ph)) problems.push(`step ${s.step} の phase ${ph} が、phase の一覧にない`);
        next[ph] = (next[ph] ?? 0) + 1;
        if (String(next[ph]) !== n) problems.push(`step ${s.step} の番号が、phase ${ph} の中で 1 から空きなく並ばない`);
      }
      for (const ph of phases) if (!next[ph]) problems.push(`phase ${ph} が step を持たない`);
    }
    if (problems.length === 0 && step === '5-3') {
      const got = result['合格の条件'].map((c) => c.phase);
      if ([...got].sort().join(',') !== [...phases].sort().join(',')) problems.push(`欄「合格の条件」の phase(${got.join('、')})が、phase の一覧の phase(${phases.join('、')})と 1 対 1 に合わない`);
    }
  }
}
if (problems.length > 0) stop(1, `step ${step} の結果 ${file} が、結果の形に合わない(${problems.join('。')})。`, again);
