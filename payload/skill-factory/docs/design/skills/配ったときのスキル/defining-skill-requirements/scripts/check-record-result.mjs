#!/usr/bin/env node
// 目的: step 5-2、6-3、7-3、9-2 が書いた聞き取りの記録の結果の JSON を、形のファイルと、リファレンスの「聞き取りの記録の形」の章の章の並びと、章「進んだ段階」の値で確かめ、欄「聞き取りの記録の書き換えの有無」を出す
// 引数: "<聞き取りの記録の結果の JSON>" <step の番号(5-2、6-3、7-3、9-2 のどれか)>
// 読むもの: <聞き取りの記録の結果の JSON>、このスクリプトの 1 つ上の references/聞き取りの記録の結果.schema.jsonと、共通の 確かめる.mjs
// 書くもの: なし(標準出力に、欄「聞き取りの記録の書き換えの有無」の値を出す)
// 終了コード: 0 は形に合う(値は「書く」か「変更なし」)。1 は形か章に外れる。2 は引数の誤り。5 は値が「決まらない」
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runShape as checkShape } from '../../共通/scripts/shared/確かめる.mjs';

const stop = (code, reason, next) => {
  console.error(`理由: ${reason}`);
  console.error(`ユーザーが次にすること: ${next}`);
  process.exit(code);
};

const STEPS = ['5-2', '6-3', '7-3', '9-2'];
const [file, step, ...extra] = process.argv.slice(2);
if (!file || !STEPS.includes(step) || extra.length > 0) {
  stop(2, 'check-record-result.mjs の引数が、結果の JSON のパスと step の番号(5-2、6-3、7-3、9-2 のどれか)の 2 つでない。', 'スキルの step のとおりに引数を渡して、もう一度実行する。');
}

const again = '外れの行を確かめてから、もう一度実行する。';
const schema = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'references', '聞き取りの記録の結果.schema.json');
const shape = checkShape(schema, file);
if (shape.code !== 0) {
  stop(1, `step ${step} の結果 ${file} が、聞き取りの記録の結果の形と違う(${shape.lines.join('。')})。`, again);
}
const result = JSON.parse(fs.readFileSync(file, 'utf8'));

const problems = [];
// 改行の書き方(LF と CRLF)が違う文書でも、見出しの行を同じ文字として比べられるようにする
const lines = result['聞き取りの内容'].split(/\r?\n/);
if (lines[0] !== '# 聞き取りの記録') problems.push('/聞き取りの内容: 1 行目が「# 聞き取りの記録」でない。直し方: 1 行目を直す');
// 章は「聞き取りの記録の形」の章の雛形の「## 」の見出しの並び
const CHAPTERS = ['進んだ段階', '依頼の文', 'まとめた文', '項目の振り分け', '調査の対象', '調査の結果', '調べた範囲', '語の定義', '判定', '答え', 'テストの見本'];
const found = lines.filter((l) => l.startsWith('## ')).map((l) => l.slice(3));
const missing = CHAPTERS.filter((c) => !found.includes(c));
if (missing.length > 0) problems.push(`/聞き取りの内容: 章「${missing.join('」「')}」がない。直し方: 章を足す`);
else if (found.filter((c) => CHAPTERS.includes(c)).join('\n') !== CHAPTERS.join('\n')) problems.push(`/聞き取りの内容: 章の並びが、聞き取りの記録の形と違う。直し方: 章を「${CHAPTERS.join('」「')}」の順に並べる`);
const at = lines.indexOf('## 進んだ段階');
const stage = at < 0 ? undefined : lines.slice(at + 1).find((l) => l.trim() !== '')?.trim();
const allowed = step === '5-2' ? ['判定まで'] : ['判定まで', '事実確認まで'];
if (at >= 0 && !allowed.includes(stage)) problems.push(`/聞き取りの内容: 章「進んだ段階」の値が、${allowed.map((s) => `「${s}」`).join('か')}でない。直し方: 値を直す`);

if (problems.length > 0) {
  stop(1, `step ${step} の結果 ${file} が、聞き取りの記録の形と違う(${problems.join('。')})。`, again);
}
if (result['聞き取りの記録の書き換えの有無'] === '決まらない') {
  stop(5, `step ${step} で、聞き取りの記録を書き換えるかが決まらない。`, '依頼の文を見直してから、もう一度実行する。');
}
process.stdout.write(`${result['聞き取りの記録の書き換えの有無']}\n`);
