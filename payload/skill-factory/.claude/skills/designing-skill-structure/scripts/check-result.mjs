#!/usr/bin/env node
// 目的: AI が決める step(4-1、5-1、5-2、5-3、6-1、6-2、7-1、7-2、8-1、8-3、9-1)が一時フォルダに書いた結果の JSON を、形のファイルと、つながりの一覧と、分割設計書の章の並びで確かめ、step 8-1 では質問の件数を出す
// 引数: <step の番号> "<一時フォルダのパス>/<結果の名前>.json"
// 読むもの: <結果の名前>.json と、step 5-2 と 5-3 では同じフォルダの 作業の流れの表.json、step 6-2 では 切り方の案の一覧.json、step 8-3 と質問が 0 件の step 8-1 では 分割設計書の下書き.json と 質問の一覧.json と 書く下書き.json。このスクリプトの 1 つ上の references/ の、それぞれの形のファイル(<結果の名前>.schema.json)とつながりの一覧(<結果の名前>.つながり.json)。load-ajv.mjs が読む Ajv 一式
// 書くもの: なし(step 8-1 では、標準出力に質問の件数を出す)
// 終了コード: 0 は形に合う。1 は形かつながりか章の並びに外れる。2 は引数の誤り。5 は、直しても合わない結果(欄「決まらない」を持つか、切り方の案が 0 件)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { run as checkShape } from './check-shape.mjs';
import { checkLinks } from './check-links.mjs';

const stop = (code, reason, next) => {
  console.error(`理由: ${reason}`);
  console.error(`ユーザーが次にすること: ${next}`);
  process.exit(code);
};

// step の番号と、結果の名前(ファイルの名前と、形のファイルの名前)
const NAMES = {
  '4-1': '作業の流れの表',
  '5-1': '集めた既にあるスキルの一覧',
  '5-2': '重なるスキルの一覧',
  '5-3': '関係するスキルの一覧',
  '6-1': '切り方の案の一覧',
  '6-2': '選んだ案',
  '7-1': '分割設計書の下書き',
  '7-2': '受け渡しの指摘の一覧',
  '8-1': '質問の一覧',
  '8-3': '書く下書き',
  '9-1': '受け渡しの見本の一覧',
};
const [step, file, ...extra] = process.argv.slice(2);
if (!Object.hasOwn(NAMES, step ?? '') || !file || extra.length > 0) {
  stop(2, `check-result.mjs の引数が、step の番号(${Object.keys(NAMES).join('、')} のどれか)と結果の JSON のパスの 2 つでない。`, 'スキルの step のとおりに引数を渡して、もう一度実行する。');
}
const name = NAMES[step];
const refs = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'references');
const again = '外れの行を確かめてから、もう一度実行する。';
const fail = (lines) => stop(1, `step ${step} の結果 ${file} が、結果の形に合わない(${lines.join('。')})。`, again);

let result;
try {
  result = JSON.parse(fs.readFileSync(file, 'utf8'));
} catch (e) {
  fail([`JSON として読めない(${e.message})。直し方: JSON の書き方を直す`]);
}
if (result !== null && typeof result === 'object' && '決まらない' in result) {
  stop(5, `step ${step} で「${name}」が決まらない(${result['決まらない']})。`, '要件定義書と聞き取りの記録を見直してから、もう一度実行する。');
}
if (step === '6-1' && Array.isArray(result?.[name]) && result[name].length === 0) {
  stop(5, '規約集 skill-writing-rule の規約「スキルの切り分け方」の規則に合う切り方の案がない。', '要件定義書の作業の順の表と出すものの表を見直してから、もう一度実行する。');
}
const shape = checkShape(path.join(refs, `${name}.schema.json`), file);
if (shape.code !== 0) fail(shape.lines);

const dir = path.dirname(file);
// 同じフォルダの、前の step の結果を、使う前に形で確かめて読む
const load = (n) => {
  const p = path.join(dir, `${n}.json`);
  const s = checkShape(path.join(refs, `${n}.schema.json`), p);
  if (s.code !== 0) fail(s.lines.map((l) => `${n}.json ${l}`));
  return JSON.parse(fs.readFileSync(p, 'utf8'))[n];
};

// つながりの一覧は、番号の欄を持つ組の一覧だけを指せるので、番号の並びと 1 件の案を、組の一覧に並べ直してから渡す
const LINKED = {
  '5-2': (r) => ({ 重なる作業の番号: r[name].flatMap((s) => s['重なる作業の番号'].map((番号) => ({ 番号 }))) }),
  '5-3': (r) => ({ 重なる作業の番号: r[name].flatMap((s) => s['重なる作業の番号'].map((番号) => ({ 番号 }))) }),
  '6-2': (r) => ({ 選んだ案: [r[name]] }),
};
if (LINKED[step]) {
  const list = JSON.parse(fs.readFileSync(path.join(refs, `${name}.つながり.json`), 'utf8'));
  const lines = checkLinks(list, LINKED[step](result), dir);
  if (lines.length > 0) fail(lines);
}

const CHAPTERS = ['## 1. 選んだ切り方と根拠', '## 2. 作業と受け持つスキルの対応', '## 3. 新しく作るスキル', '## 4. スキルの間の受け渡し', '## 5. 質問への答えの一覧', '## 6. 値の出どころ', '## 7. 切り方の案の一覧'];
const draftProblems = (n, text) => {
  // 改行の書き方(LF と CRLF)が違う文書でも、見出しの行を同じ文字として比べられるようにする
  const lines = text.split(/\r?\n/);
  const p = [];
  // 後のスキルが題名から作業の名前を取り出すので、題名の前後の決まった語を求める
  if (!/^# .+のスキルの分割設計書$/.test(lines[0])) p.push(`/${n}: 1 行目が「# <作業の名前>のスキルの分割設計書」でない。直し方: 1 行目を直す`);
  if (!lines.some((l) => l.startsWith('要件定義書: '))) p.push(`/${n}: 「要件定義書: 」の行がない。直し方: 行を足す`);
  const found = lines.filter((l) => l.startsWith('## '));
  const missing = CHAPTERS.filter((c) => !found.includes(c));
  if (missing.length > 0) p.push(`/${n}: 章「${missing.join('」「')}」がない。直し方: 章を足す`);
  else if (found.join('\n') !== CHAPTERS.join('\n')) p.push(`/${n}: 章の見出しが「${CHAPTERS.join('」「')}」の 7 つをこの順に持たない。直し方: 見出しを直す`);
  return p;
};
if (step === '7-1' || step === '8-3') {
  const p = draftProblems(name, result[name]);
  if (p.length > 0) fail(p);
}
if (step === '8-3' || (step === '8-1' && result[name].length === 0)) {
  const rows = (text) => {
    // 章 5 の表だけを数えるために、章 5 の見出しから、次の章の見出しの行の頭までを切り出す
    const body = text.split(CHAPTERS[4])[1]?.split(/^## /m)[0] ?? '';
    // 改行の書き方(LF と CRLF)が違っても、表の行を同じ数に数える。見出しの行と区切りの行の 2 行を引く
    return Math.max(body.split(/\r?\n/).filter((l) => l.startsWith('|')).length - 2, 0);
  };
  const [before, questions, after] = [load('分割設計書の下書き'), load('質問の一覧'), load('書く下書き')];
  const p = draftProblems('書く下書き', after);
  if (p.length > 0) fail(p);
  if (rows(after) !== rows(before) + questions.length) fail([`/書く下書き: 章 5 の行の数 ${rows(after)} が、前からある行の数 ${rows(before)} と質問の件数 ${questions.length} の和でない。直し方: 章 5 の行を直す`]);
}
if (step === '8-1') console.log(String(result[name].length));
