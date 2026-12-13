#!/usr/bin/env node
// 目的: step 5-2、6-3、7-3、9-2 が書いた聞き取りの記録の結果の JSON を、リファレンスの「聞き取りの記録の結果の形」の章の形で確かめ、欄「聞き取りの記録の書き換えの有無」を出す
// 引数: "<聞き取りの記録の結果の JSON>" <step の番号(5-2、6-3、7-3、9-2 のどれか)>
// 読むもの: <聞き取りの記録の結果の JSON>
// 書くもの: なし(標準出力に、欄「聞き取りの記録の書き換えの有無」の値を出す)
// 終了コード: 0 は形に合う(値は「書く」か「変更なし」)。1 は形に合わないか、値が「決まらない」。2 は引数の誤り
import fs from 'node:fs';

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

const again = 'スキルをもう一度実行する。';
let result;
try {
  result = JSON.parse(fs.readFileSync(file, 'utf8'));
} catch {
  stop(1, `step ${step} の結果 ${file} を、JSON として読めない。`, again);
}

const KEYS = ['聞き取りの内容', '聞き取りの記録の書き換えの有無'];
const problems = [];
if (result === null || typeof result !== 'object' || Array.isArray(result)) {
  problems.push('結果が JSON のオブジェクトでない');
} else {
  for (const k of Object.keys(result)) if (!KEYS.includes(k)) problems.push(`欄「${k}」は、結果の形にない`);
  for (const k of KEYS) if (!(k in result)) problems.push(`欄「${k}」がない`);
}
if (problems.length === 0) {
  const choice = result['聞き取りの記録の書き換えの有無'];
  if (!['書く', '変更なし', '決まらない'].includes(choice)) {
    problems.push('欄「聞き取りの記録の書き換えの有無」が、「書く」「変更なし」「決まらない」のどれでもない');
  }
  const text = result['聞き取りの内容'];
  if (typeof text !== 'string' || text.trim() === '') {
    problems.push('欄「聞き取りの内容」が、空でない文字でない');
  } else {
    // 章は「聞き取りの記録の形」の章の雛形の「## 」の見出しの並び
    const lines = text.split(/\r?\n/);
    if (lines[0] !== '# 聞き取りの記録') problems.push('欄「聞き取りの内容」の 1 行目が「# 聞き取りの記録」でない');
    const CHAPTERS = ['進んだ段階', '依頼の文', 'まとめた文', '項目の振り分け', '調査の対象', '調査の結果', '調べた範囲', '語の定義', '判定', '答え', 'テストの見本'];
    const found = lines.filter((l) => l.startsWith('## ')).map((l) => l.slice(3));
    const missing = CHAPTERS.filter((c) => !found.includes(c));
    if (missing.length > 0) problems.push(`欄「聞き取りの内容」が、章「${missing.join('」「')}」を持たない`);
    else if (found.filter((c) => CHAPTERS.includes(c)).join('\n') !== CHAPTERS.join('\n')) problems.push('欄「聞き取りの内容」の章の並びが、聞き取りの記録の形と違う');
    const at = lines.indexOf('## 進んだ段階');
    const stage = at < 0 ? undefined : lines.slice(at + 1).find((l) => l.trim() !== '')?.trim();
    const allowed = step === '5-2' ? ['判定まで'] : ['判定まで', '事実確認まで'];
    if (at >= 0 && !allowed.includes(stage)) problems.push(`欄「聞き取りの内容」の章「進んだ段階」の値が、${allowed.map((s) => `「${s}」`).join('か')}でない`);
  }
}

if (problems.length > 0) {
  stop(1, `step ${step} の結果 ${file} が、聞き取りの記録の結果の形と違う(${problems.join('。')})。`, again);
}
if (result['聞き取りの記録の書き換えの有無'] === '決まらない') {
  stop(1, `step ${step} で、聞き取りの記録を書き換えるかが決まらない。`, '依頼の文を見直してから、もう一度実行する。');
}
process.stdout.write(`${result['聞き取りの記録の書き換えの有無']}\n`);
