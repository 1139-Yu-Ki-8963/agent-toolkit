#!/usr/bin/env node
// 目的: 決めた値の一覧から件数を数え、前提条件の仮は決まったが文に決めていない仮が残るテストケースを探し、「仮を決めました」の表示を標準出力に出す(step 8-4)
// 引数: "<決めた値の一覧.json>" "<元のテストケースの JSON のパス>" "<新しい版の JSON のパス>" "<決めた記録のパス>" "<HTML のパス>" [--変更なし](新しい版を書かず、前の版を新しい版としたときに渡す。新しい版の JSON のパスに「(変更なし)」を添える) [--記録の変更なし](決めた記録を書き直さなかったときに渡す。決めた記録のパスに「(変更なし)」を添える) [--HTML の変更なし](テスト仕様書の HTML を書かなかったときに渡す。HTML のパスに「(変更なし)」を添える)
// 読むもの: <決めた値の一覧.json>(読む直前に ../references/決めた値の一覧.schema.json で確かめる)、<元のテストケースの JSON のパス>、<新しい版の JSON のパス>
// 書くもの: なし。標準出力に表示を出す。止まるときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は表示を出した。1 は決めた値の一覧かテストケースの JSON を読めない、または一覧が形に外れる。2 は引数の誤り
import fs from 'node:fs';
import { checkFileShape } from './hash-provisional.mjs';

const stop = (code, reason, next) => {
  console.error(`理由: ${reason}`);
  console.error(`ユーザーが次にすること: ${next}`);
  process.exit(code);
};
const argv = process.argv.slice(2);
const unchanged = argv.includes('--変更なし');
const recordUnchanged = argv.includes('--記録の変更なし');
const htmlUnchanged = argv.includes('--HTML の変更なし');
const args = argv.filter((a) => a !== '--変更なし' && a !== '--記録の変更なし' && a !== '--HTML の変更なし');
if (args.length !== 5) stop(2, '引数が 5 個でない。', 'node "<SKILL.md があるフォルダ>/scripts/show-result.mjs" "<決めた値の一覧.json>" "<元のテストケースの JSON のパス>" "<新しい版の JSON のパス>" "<決めた記録のパス>" "<HTML のパス>" の形で、もう一度実行する。');
const [listPath, originalPath, jsonPath, recordPath, htmlPath] = args;
checkFileShape('決めた値の一覧', listPath);
const read = (p, what, step) => {
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) {
    return stop(1, `${what} ${p} を読めない(${e.code ?? e.message})。`, `${step} を実行したかを確かめてから、もう一度実行する。`);
  }
};
const list = read(listPath, '決めた値の一覧', 'step 6-1');
const original = read(originalPath, '元のテストケースの JSON', 'step 3-1');
const latest = read(jsonPath, '新しい版のテストケースの JSON', 'step 7-1');
const values = list['決めた値'] ?? [];
const fresh = values.filter((v) => v['由来'] === '今回の答え').length;
const carried = values.filter((v) => v['由来'] === '前の回の決定').length;
const skippedNumbers = list['今は決めない'] ?? [];
const skipped = skippedNumbers.length;

// 前提条件の 3 つの欄の仮の番号の数(欄がないときは 0)
const slots = (tc) => ['実施する利用者', '開始する画面', '事前のデータ'].reduce((sum, key) => {
  const nums = tc?.['前提条件']?.[key]?.['仮の番号'];
  return sum + (Array.isArray(nums) ? nums.length : 0);
}, 0);
// 準備、手順、期待結果の文
const texts = (tc) => [tc?.['準備'], ...(tc?.['手順'] ?? []).flatMap((s) => [s?.['手順'], s?.['期待結果']])].filter((t) => typeof t === 'string');
const before = new Map((original['テストケース'] ?? []).map((tc) => [tc['ID'], tc]));
// 仮-<番号> の番号のあとに数字が続く語(仮-10 の中の仮-1)は、その番号の語に数えない
const residual = (tc) => skippedNumbers.some((n) => texts(tc).some((t) => new RegExp(`仮-${n}(?![0-9])`).test(t)));
const mixed = (latest['テストケース'] ?? [])
  .filter((tc) => before.has(tc['ID']) && slots(before.get(tc['ID'])) > 0 && slots(tc) === 0 && residual(tc))
  .map((tc) => tc['ID']);

console.log([
  '**仮を決めました**',
  `- 決めた仮の件数: ${fresh} 件`,
  `- 今は決めない仮の件数: ${skipped} 件`,
  `- 前の回の決定を使った仮の件数: ${carried} 件`,
  `- 前提条件の仮は決まったが、文に決めていない仮が残るテストケース: ${mixed.length > 0 ? mixed.join('、') : 'なし'}`,
  `- 新しい版のテストケースの JSON: ${jsonPath}${unchanged ? '(変更なし)' : ''}`,
  `- 決めた記録: ${recordPath}${recordUnchanged ? '(変更なし)' : ''}`,
  `- テスト仕様書の HTML: ${htmlPath}${htmlUnchanged ? '(変更なし)' : ''}`,
].join('\n'));
