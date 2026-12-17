#!/usr/bin/env node
// 目的: 突き合わせ.json の欄「テストケースの修正の提案」の、欄「承認」が「する」の行の ID と数を出し、承認が「する」の提案があるかを終了コードで伝える(step 2-6)。承認が「未承認」の行の ID と数も出す(step 2-6 の前の承認の質問が使う)
// 引数: <工程>(<e2e のフォルダ> をカレントのフォルダにして実行する)
// 読むもの: cases/<工程>/突き合わせ.json(欄「テストケースの修正の提案」の、欄「ID」と「承認」だけ)
// 書くもの: なし(標準出力に「承認が「未承認」の行: <数> 件」「承認が「未承認」の ID: <ID の一覧か なし>」「承認が「する」の行: <数> 件」「承認が「する」の ID: <ID の一覧か なし>」の 4 行を出す。ID のほかの欄の字は出さない。終了コード 1 と 2 のときは、標準エラーに、中止の表示に写す「理由: <起きたこと>」と「ユーザーが次にすること: <すること>」の 2 行を出す)
// 終了コード: 0 は承認が「する」の行が 0 件、1 は 1 件以上、2 は呼び出しの誤りか、突き合わせ.json がないか、欄がないか、承認が決まった値の外
import { matchFile, readJson, MATCH_KEYS, APPROVALS } from './test-cases.mjs';

const [stage, ...extra] = process.argv.slice(2);
// 中止するときに、中止の表示に写す理由と、ユーザーが次にすることの 2 行を標準エラーに出して終える。
const abort = (code, reason, next) => { console.error(`理由: ${reason}\nユーザーが次にすること: ${next}`); process.exit(code); };
const stop = (m, fix) => {
  console.error(`${m}。直し方: ${fix}`);
  abort(2, `承認を数えるスクリプトの呼び出しが誤っているか、突き合わせ.json の欄「${MATCH_KEYS.proposals}」を読めない(${m})。`, 'setting-up-e2e-test-data で突き合わせを作り直してから、もう一度依頼する。');
};
// 工程の名前が区切りの字を持たず . で始まらないことを確かめ、cases/<工程>/ の外のファイルを読まないため。
if (!stage || extra.length > 0 || !/^[^/\\.][^/\\]*$/.test(stage)) stop('呼び出しの誤り: 引数が <工程> の 1 つでない', 'node "<SKILL.md があるフォルダ>/scripts/count-approved-proposals.mjs" <工程> を、<e2e のフォルダ> をカレントのフォルダにして実行する');
const file = matchFile('.', stage);
let j;
try { j = readJson(file); } catch { stop(`${file} を JSON として読めない`, 'setting-up-e2e-test-data でテスト準備をしてから、もう一度実行する'); }
const list = j?.[MATCH_KEYS.proposals];
if (!Array.isArray(list)) stop(`${file} に、欄「${MATCH_KEYS.proposals}」の配列がない`, 'setting-up-e2e-test-data で突き合わせを作り直してから、もう一度実行する');
const bad = list.filter((p) => !APPROVALS.includes(p?.承認)).map((p) => `${p?.ID ?? '(ID なし)'}: ${JSON.stringify(p?.承認)}`);
if (bad.length > 0) stop(`${file} の欄「承認」が決まった値(${APPROVALS.join('、')})の外: ${bad.join('、')}`, 'setting-up-e2e-test-data で突き合わせを作り直してから、もう一度実行する');
const idsOf = (v) => list.filter((p) => p.承認 === v).map((p) => String(p.ID));
const pending = idsOf('未承認');
const ids = idsOf('する');
console.log(`承認が「未承認」の行: ${pending.length} 件`);
console.log(`承認が「未承認」の ID: ${pending.length ? pending.join('、') : 'なし'}`);
console.log(`承認が「する」の行: ${ids.length} 件`);
console.log(`承認が「する」の ID: ${ids.length ? ids.join('、') : 'なし'}`);
if (ids.length) abort(1, `突き合わせ.json の欄「${MATCH_KEYS.proposals}」に、承認が「する」の提案 ${ids.join('、')} がある。このスキルは提案を元のテストケースの JSON に入れないので、このまま実行すると、承認した中身と違う中身を確かめることになる。`, 'designing-black-box-test-cases で元のテストケースの JSON を直し、setting-up-e2e-test-data から実行し直してから、もう一度依頼する。');
process.exit(0);
