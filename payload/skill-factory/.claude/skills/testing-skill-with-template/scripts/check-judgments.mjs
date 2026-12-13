#!/usr/bin/env node
// 目的: 判定者の返り値の JSON を確かめ、引用がファイルのその行にない答えを「決まらない」とし、ケースと実行の組ごとに多数で合否を決める。2 体の答えが割れた組は、3 体目に渡す組として出す。
// 引数: "<テスト計画書のパス>" "<実行日時のフォルダ>" "<1 体目の返り値の JSON>" "<2 体目の返り値の JSON>" ["<3 体目の返り値の JSON>"]
// 読むもの: <テスト計画書のパス>、<実行日時のフォルダ> の直下の *-実行の記録.md と、引用が指すファイル、返り値の JSON
// 書くもの: なし({ 判定, 割れた組 } の JSON を標準出力に、中止の理由を標準エラーに出す)
// 終了コード: 0 は形が合い、多数が決まらない組がない。3 は返り値が 2 つで、2 体の答えが割れた組がある(欄「割れた組」に出す)。1 は返り値の形が違うか、組が足りないか、多数が「決まらない」か、3 体の答えが 3 つに割れた組がある(標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行も出す)。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const [planPath, runDir, ...answerPaths] = process.argv.slice(2);
if (!planPath || !runDir || answerPaths.length < 2 || answerPaths.length > 3) {
  console.error('引数が足りない。node scripts/check-judgments.mjs "<テスト計画書のパス>" "<実行日時のフォルダ>" "<返り値 1>" "<返り値 2>" ["<返り値 3>"] の形で実行してください。');
  process.exit(2);
}
for (const p of [planPath, runDir, ...answerPaths]) {
  if (!fs.existsSync(p)) {
    console.error(`${p} がない。パスを確かめてから実行してください。`);
    process.exit(2);
  }
}

// 判定する組は、同じスキルの list-judge-cases.mjs が出す組と同じにする
const lister = path.join(path.dirname(fileURLToPath(import.meta.url)), 'list-judge-cases.mjs');
const expected = execFileSync(process.execPath, [lister, planPath, runDir], { encoding: 'utf8' })
  .split('\n').filter(Boolean)
  .map((l) => l.match(/^ケースの番号: (.+?)、シナリオの番号: (.+?)、何回目か: (\d+)、/))
  .map((m) => `${m[1]}:${m[2]}-${m[3]}`);

const errors = [];
const VERDICTS = ['合格', '不合格', '決まらない'];
// 引用が、実行日時のフォルダからの相対パスのファイルの、その行の中にあるか
function quoteFound(ref) {
  if (!ref || typeof ref.パス !== 'string' || !Number.isInteger(ref.行) || typeof ref.引用 !== 'string' || ref.引用.trim() === '') return false;
  const file = path.resolve(runDir, ref.パス);
  if (!file.startsWith(path.resolve(runDir) + path.sep) || !fs.existsSync(file)) return false;
  const line = fs.readFileSync(file, 'utf8').split(/\r?\n/)[ref.行 - 1];
  return line !== undefined && line.includes(ref.引用.trim());
}

const answers = answerPaths.map((p, i) => {
  let list;
  try {
    list = JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch (e) {
    errors.push(`${i + 1} 体目の返り値 ${p} を JSON として読めない。判定者の返り値を、決めた形の JSON で書き直してください。`);
    return new Map();
  }
  if (!Array.isArray(list)) {
    errors.push(`${i + 1} 体目の返り値 ${p} が配列でない。判定者の返り値を、決めた形の JSON で書き直してください。`);
    return new Map();
  }
  const map = new Map();
  for (const a of list) {
    const key = `${a.ケース}:${a.シナリオ}-${a.何回目}`;
    if (!VERDICTS.includes(a.合否)) {
      errors.push(`${i + 1} 体目の返り値の組 ${key} の合否「${a.合否}」が、合格、不合格、決まらないのどれでもない。`);
      continue;
    }
    // 引用がその行にない答えは、根拠をたどれないので「決まらない」として扱う
    const verdict = a.合否 !== '決まらない' && !quoteFound(a.根拠) ? '決まらない' : a.合否;
    map.set(key, { 合否: verdict, 根拠: a.根拠 && typeof a.根拠.引用 === 'string' ? `${a.根拠.パス}:${a.根拠.行}「${a.根拠.引用}」` : 'なし' });
  }
  return map;
});

const third = answers.length === 3;
const judgments = [];
const split = [];
for (const key of expected) {
  const [first, second] = answers.slice(0, 2).map((m) => m.get(key));
  if (!first || !second) {
    errors.push(`組 ${key} の答えが、${!first ? '1' : '2'} 体目の返り値にない。判定者に、すべての組を返させてください。`);
    continue;
  }
  const votes = [first, second];
  if (first.合否 !== second.合否) {
    if (!third) {
      split.push(key);
      continue;
    }
    const t = answers[2].get(key);
    if (!t) {
      errors.push(`組 ${key} の答えが、3 体目の返り値にない。3 体目の判定者に、割れた組をすべて返させてください。`);
      continue;
    }
    votes.push(t);
  }
  // 同じ合否が 2 つ以上あれば、それを多数とする
  const counts = new Map();
  for (const v of votes) counts.set(v.合否, (counts.get(v.合否) || 0) + 1);
  const [majority, n] = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
  const [ケース, rest] = key.split(':');
  const シナリオ = rest.slice(0, rest.lastIndexOf('-'));
  const 何回目 = Number(rest.slice(rest.lastIndexOf('-') + 1));
  if (n < 2) {
    errors.push(`組 ${key} は、3 体の答えが 3 つに割れた。テスト計画書のケース ${ケース} の期待する結果を、成り立つかが 1 つに決まる文に直してください。`);
    continue;
  }
  if (majority === '決まらない') {
    errors.push(`組 ${key} は、多数が「決まらない」とした(引用がファイルのその行にない答えを含む)。テスト計画書のケース ${ケース} の期待する結果を、成り立つかが 1 つに決まる文に直してください。`);
    continue;
  }
  judgments.push({ ケース, シナリオ, 何回目, 合否: majority, 各回: votes.map((v) => v.合否), 根拠: votes.map((v) => v.根拠) });
}
for (const message of errors) console.error(message);
if (errors.length > 0) {
  // 中止の表示に写す 2 行。2 体のときと 3 体のときで、起きたこととユーザーが次にすることが違う
  const detail = errors.map((m) => m.replace(/。$/, '')).join('、');
  console.error(third
    ? `理由: 3 体の答えが 3 つに割れたか、多数が「決まらない」の組がある(${detail})。\nユーザーが次にすること: fixing-test-plan で、標準エラーの行が指すケースの期待する結果を、成り立つかが 1 つに決まる文に直してから、もう一度実行する。`
    : `理由: 判定者の返り値の形が違うか、合否が決まらない組がある(${detail})。\nユーザーが次にすること: 標準エラーの行が「期待する結果」を指すときは、fixing-test-plan でそのケースの期待する結果を、成り立つかが 1 つに決まる文に直してから、もう一度実行する。ほかのときは、もう一度実行する。`);
}
console.log(JSON.stringify({ 判定: judgments, 割れた組: split }, null, 2));
process.exit(errors.length > 0 ? 1 : split.length > 0 ? 3 : 0);
