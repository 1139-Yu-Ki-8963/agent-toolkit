#!/usr/bin/env node
// 目的: AI が決める step が一時フォルダに書いた結果を、JSON は形のファイルとつながりの一覧と番号の並びで、構成の案の下書きは題名と行と章の見出しの並びで確かめる
// 引数: <step の番号> "<結果のファイルのパス>"(step 7-1 は構成の案の下書きの .md、ほかは .json)
// 読むもの: <結果のファイルのパス>と、step 5-1 と 5-3 では同じフォルダの phase の一覧.json。このスクリプトの 1 つ上の references/ の、それぞれの形のファイル(<結果の名前>.schema.json)と、合格の条件.つながり.json。load-ajv.mjs が読む Ajv 一式
// 書くもの: なし
// 終了コード: 0 は形に合う。1 は形かつながりか番号か章の並びに外れる。2 は引数の誤り。5 は、直しても合わない結果(欄「決まらない」を持つか、step 2-5 で文脈になかった章がある)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { run as checkShape } from './check-shape.mjs';
import { run as checkLinks } from './check-links.mjs';

const stop = (code, reason, next) => {
  console.error(`理由: ${reason}`);
  console.error(`ユーザーが次にすること: ${next}`);
  process.exit(code);
};

const CHAPTERS = ['## 1. 名前と description', '## 2. 出力先のフォルダと前提ツール', '## 3. 開始時の入力', '## 4. 最終出力', '## 5. phase の一覧', '## 6. step の一覧', '## 7. 受け渡す値', '## 8. 中間成果物', '## 9. 付属のファイル', '## 10. 省ける部分の選択', '## 11. 値の出どころ'];
// step の番号と、結果の名前(形のファイルの名前)
const NAMES = {
  '2-5': '文脈になかった章の一覧',
  '4-1': 'phase の一覧',
  '5-1': 'step の一覧',
  '5-2': '受け渡す値と中間成果物の表',
  '5-3': '合格の条件',
  '7-1': '構成の案の下書き',
  '8-1': '写す値の一覧',
};

const [step, file, ...extra] = process.argv.slice(2);
if (!Object.hasOwn(NAMES, step ?? '') || !file || extra.length > 0) {
  stop(2, `check-result.mjs の引数が、step の番号(${Object.keys(NAMES).join('、')} のどれか)と結果のファイルのパスの 2 つでない。`, 'スキルの step のとおりに引数を渡して、もう一度実行する。');
}
const name = NAMES[step];
const refs = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'references');
const fail = (lines) => stop(1, `step ${step} の結果 ${file} が、結果の形に合わない(${lines.join('。')})。`, '外れの行を確かめてから、もう一度実行する。');

let raw;
try {
  raw = fs.readFileSync(file, 'utf8');
} catch (e) {
  fail([`読めない(${e.code ?? e.message})。直し方: 結果をこのパスに書く`]);
}

if (step === '7-1') {
  // 改行の書き方(LF と CRLF)が違う下書きでも、見出しの行を同じ文字として比べられるようにする
  const lines = raw.split(/\r?\n/);
  const problems = [];
  // 後のスキルが題名からスキルの名前を取り出すので、題名の前後の決まった語を求める
  if (!/^# .+の構成の案$/.test(lines[0])) problems.push('1 行目が「# <スキルの名前>の構成の案」でない');
  if (!lines.some((l) => l.startsWith('分割設計書: '))) problems.push('「分割設計書: 」の行がない');
  const found = lines.filter((l) => l.startsWith('## '));
  const missing = CHAPTERS.filter((c) => !found.includes(c));
  if (missing.length > 0) problems.push(`章「${missing.join('」「')}」がない`);
  else if (found.join('\n') !== CHAPTERS.join('\n')) problems.push(`章の見出しが「${CHAPTERS.join('」「')}」の 11 個だけをこの順に持たない`);
  if (problems.length > 0) fail(problems);
  process.exit(0);
}

let result;
try {
  result = JSON.parse(raw);
} catch (e) {
  fail([`JSON として読めない(${e.message})。直し方: JSON の書き方を直す`]);
}
if (result !== null && typeof result === 'object' && '決まらない' in result) {
  stop(5, `step ${step} で「${name}」が決まらない(${result['決まらない']})。`, '分割設計書と要件定義書を見直してから、もう一度実行する。');
}
const shape = checkShape(path.join(refs, `${name}.schema.json`), file);
if (shape.code !== 0) fail(shape.lines);

if (step === '2-5' && result[name].length > 0) {
  stop(5, `規約集の一式(${result[name].join('、')})が読み込まれていない。`, 'このスキルが skills フォルダの直下にあるか、規約集と雛形の `paths` がその場所に当たるかを確かめてから、もう一度実行する。');
}
const problems = [];
if (step === '4-1') {
  result[name].forEach((p, i) => { if (p['番号'] !== String(i + 1)) problems.push(`/phase の一覧/${i}/番号: ${i + 1} でない。直し方: 番号を 1 から空きなく振る`); });
}
if (step === '5-1' || step === '5-3') {
  // 前の step の結果を、使う前に形で確かめて読む
  const pf = path.join(path.dirname(file), 'phase の一覧.json');
  const before = checkShape(path.join(refs, 'phase の一覧.schema.json'), pf);
  if (before.code !== 0) fail(before.lines.map((l) => `phase の一覧.json ${l}`));
  const phases = JSON.parse(fs.readFileSync(pf, 'utf8'))['phase の一覧'].map((p) => p['番号']);
  if (step === '5-1') {
    const count = {};
    for (const s of result[name]) {
      const [ph, n] = s.step.split('-');
      if (!phases.includes(ph)) problems.push(`step ${s.step} の phase ${ph} が、phase の一覧にない`);
      count[ph] = (count[ph] ?? 0) + 1;
      if (String(count[ph]) !== n) problems.push(`step ${s.step} の番号が、phase ${ph} の中で 1 から空きなく並ばない`);
    }
    for (const ph of phases) if (!count[ph]) problems.push(`phase ${ph} が step を持たない`);
  } else {
    const links = checkLinks(path.join(refs, '合格の条件.つながり.json'), file, path.dirname(file));
    if (links.code !== 0) fail(links.lines);
    const got = result[name].map((c) => c.phase);
    for (const ph of phases) if (got.filter((g) => g === ph).length !== 1) problems.push(`欄「合格の条件」が、phase ${ph} の件を 1 件だけ持たない`);
  }
}
if (problems.length > 0) fail(problems);
