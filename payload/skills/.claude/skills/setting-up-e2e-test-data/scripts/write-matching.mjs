#!/usr/bin/env node
// 目的: 突き合わせの決定の JSON から突き合わせの JSON を作り、前の突き合わせの写しの承認を書き込み、check-setup-json.mjs の形で確かめて、cases/<工程>/突き合わせ.json の今の中身と比べて、中身が違うときだけ書く。この実行の前からあり中身が違うときは、書かずに止める
// 引数: "<e2e のフォルダ>" <工程> "<突き合わせの決定の JSON>" "<元のテストケースの JSON>" [--yes] [--written](--yes は、上書きしてよいとユーザーが答えたあとに書く。--written は、突き合わせをこの実行で既に書いたので、上書きに数えない)
// 読むもの: <突き合わせの決定の JSON>、<e2e のフォルダ>/work/.e2e/突き合わせ-<工程>.前.json、<元のテストケースの JSON>(読むだけ)、<e2e のフォルダ>/cases/<工程>/突き合わせ.json(あるときだけ)
// 書くもの: <e2e のフォルダ>/cases/<工程>/突き合わせ.json。標準出力に、比べた結果(「同じ」「違う」「ない」)と、書いたかと、突き合わせの全文の JSON
// 終了コード: 0 は書いたか、中身が同じで書かなかった。4 はこの実行の前からあり中身が違う突き合わせがある(書かず、標準出力の JSON の欄「上書きするファイル」にパス)。1 は前の写しか元の JSON か突き合わせを読めないか、書けないか、作った突き合わせが決まった形でない(標準エラーに「理由: 」と「ユーザーが次にすること: 」の 2 行)。2 は呼び出しの誤りか、JSON を読めないか形が違う
// 承認の値は 未承認、する、しない の 3 つで、このスクリプトが作った行は 未承認 で書く。承認を「する」か「しない」にするのは、automating-e2e-test-execution が、ユーザーの答えを受けて書き換える
import fs from 'node:fs';
import path from 'node:path';
import { readJsonFile, matchingTables, casesTable, rowHaystack, urlDecided, APPROVAL_NONE, PROPOSAL_HEAD } from './test-cases-json.mjs';
import { validateMatching } from './check-setup-json.mjs';

const argv = process.argv.slice(2);
const stop = (code, reason, next) => { console.error(`理由: ${reason}`); console.error(`ユーザーが次にすること: ${next}`); process.exit(code); };
const [e2e, stage, jsonPath, casesPath] = argv;
const yes = argv.includes('--yes');
const already = argv.includes('--written');
if (!e2e || !stage || !jsonPath || !casesPath || [e2e, stage, jsonPath, casesPath].some((a) => a.startsWith('--'))) stop(2, '引数が足りない', 'node write-matching.mjs "<e2e のフォルダ>" <工程> "<突き合わせの決定の JSON>" "<元のテストケースの JSON>" [--yes] [--written] の形で実行し直す');

let r;
try { r = JSON.parse(fs.readFileSync(jsonPath, 'utf8')); } catch (e) { stop(2, `${jsonPath} を JSON として読めない(${e.message})`, '決める step で書いた JSON があるかを確かめてから、もう一度実行する'); }
if (!Array.isArray(r?.行) || !Array.isArray(r?.提案)) stop(2, `${jsonPath} が欄「行」と欄「提案」の配列を持たない`, '決める step で、リファレンスの「突き合わせの決定の JSON の形」の章の形で書き直す');
const readJson = (file) => { try { return readJsonFile(file); } catch (e) { return stop(1, e.message, `${e2e}/ の読み取りの権限と、ファイルの中身を確かめてから、もう一度依頼する`); } };
const prevPath = path.join(e2e, 'work', '.e2e', `突き合わせ-${stage}.前.json`);
const prev = readJson(prevPath);
const cases = readJson(casesPath);
const target = path.join(e2e, 'cases', stage, '突き合わせ.json');
const now = fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : null;

const MASK = '<パスワードの字>';
const caseTable = casesTable(cases);
// 元の文の <パスワードの字> は、元の JSON が字のまま書いたパスワードを置き換えた字なので、空でない字の並びに当たるものとして、元の JSON の同じ ID の行と比べる
const inCaseRow = (id, from) => {
  const row = caseTable.rows.find((x) => x[0] === id);
  // 伏せた箇所を任意の字として、引用の字が行にあるかを探すために、ほかの記号はただの字に置き換える
  return !!row && new RegExp(from.split(MASK).map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.+?'), 'u').test(rowHaystack(row));
};
const prevProposals = Array.isArray(prev?.[PROPOSAL_HEAD]) ? prev[PROPOSAL_HEAD] : [];
// 元の JSON で片づいた提案(元の文が元の JSON の同じ ID の行にない前の行と、画面の URL が決まった前の行)は、承認を写す元にしない
const prevRows = prevProposals.filter((x) => x && typeof x === 'object' && inCaseRow(String(x.ID), String(x.元の文)) && !urlDecided(caseTable.rows.find((y) => y[0] === String(x.ID)), String(x.元の文), String(x.根拠 ?? '')));

const kept = [];
const proposals = r.提案.map((x) => {
  const row = { ID: String(x.ID ?? ''), 元の文: String(x.元の文 ?? ''), 直す案: String(x.直す案 ?? ''), 根拠: String(x.根拠 ?? ''), 承認: APPROVAL_NONE };
  // ID、元の文、直す案の 3 つが同じ前の行の承認は、ユーザーが答えたものなので残す
  const same = prevRows.find((y) => y.ID === row.ID && y.元の文 === row.元の文 && y.直す案 === row.直す案);
  if (same) row.承認 = same.承認;
  if (row.承認 !== APPROVAL_NONE) kept.push(row.ID);
  return row;
});
const out = {
  工程: stage,
  行: r.行.map((x) => Object.fromEntries(['ID', '種類', '扱い', 'アプリの実際', '不具合の候補', 'つながり', '根拠'].map((k) => [k, String(x[k] ?? '')]))),
  [PROPOSAL_HEAD]: proposals,
};
const problems = validateMatching(out);
if (problems.length > 0) { console.error(problems.join('\n')); stop(1, `作った突き合わせが、決まった形でない(${problems.length} 件。最初の外れ: ${problems[0]})`, '突き合わせの決定の JSON を、リファレンスの「突き合わせの決定の JSON の形」の章の形で書き直してから、もう一度実行する'); }
const body = `${JSON.stringify(out, null, 2)}\n`;

const rel = `cases/${stage}/突き合わせ.json`;
const result = now === null ? 'ない' : now === body ? '同じ' : '違う';
if (result === '違う' && !yes && !already) {
  console.log(JSON.stringify({ 上書きするファイル: [rel], 比べた結果: result }, null, 2));
  process.exit(4);
}
if (result !== '同じ') {
  try { fs.mkdirSync(path.dirname(target), { recursive: true }); fs.writeFileSync(target, body); } catch { stop(1, `${target} を書けない`, `${e2e}/ に書けるかを確かめてから、もう一度依頼する`); }
}
console.log(JSON.stringify({ パス: rel, 比べた結果: result, 書いた: result !== '同じ', 承認を残した提案: kept, 中身: body }, null, 2));
