#!/usr/bin/env node
// 目的: step 5-3 で、結果のフォルダの 決定の選択.json を、形のファイルとつながりの一覧で確かめ、版(今の決定の候補.json の sha256)と確かめの印と中身が決定の候補と合うかを確かめ、合うときに承認を 承認の記録.json に追記し、人が振り分けを変えた文と、規則にする文を出す。--sentences を渡したとき(step 5-4)は、承認の記録に今の選択の承認があるかと、一時フォルダの決まりの取り出しの結果の JSON の振り分けが選択と同じかも確かめる
// 引数: "<結果のフォルダ>" "<一時フォルダのパス>" [--sentences]
// 読むもの: <一時フォルダのパス>/決定の候補.json、<結果のフォルダ>/決定の選択.json と 承認の記録.json(あるときだけ)、<一時フォルダのパス>/画面の見た目の現状調査結果の場所.json が指す 画面の見た目の現状調査結果.json、--sentences のときは <一時フォルダのパス>/rules-<番号>.json
// 書くもの: --sentences でないときだけ、<結果のフォルダ>/承認の記録.json に承認を追記する。標準出力に JSON の 1 行: {"値": 選んだ値の件数, "部品の作り": 使う作りの件数, "変わった文": [{key, file, line, text, from, to}], "規則の文": [{key, 置く節, 重さ, text, 決まりの対象, 例文(「スクリプトが作る」「前の記録から引き継ぐ」「実行者が書く」)}]}。終了コード 1、2、3 のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は選択が合う。1 は形かつながりか版か印か中身が合わないか、--sentences で承認がないか振り分けが選択と違う。2 は呼び出しの誤りか、候補か承認の記録を読めない。3 は選択のファイルがない
import fs from 'node:fs';
import path from 'node:path';
import { candidateOf, canonical, classOfSentences, CHOICE, fnv, rejectedOf, redoText, selectionProblems, sha64, targetsOf, valuesByRole, CANDIDATES_NAME, REMAKE, SELECTION_NAME } from './choices.mjs';
import { appendApproval, latestApproval, readApprovals } from './approval-record.mjs';
import { decisionLinkLines, FORMS, readPlace, shapeLines } from './check-data.mjs';
import { readContext, readExampleTables, resolveExamples } from './rule-examples.mjs';

const stop = (code, reason, next) => { console.error(`理由: ${reason}`); console.error(`ユーザーが次にすること: ${next}`); process.exit(code); };
const [result, tmp, flag, extra] = process.argv.slice(2);
if (!result || !tmp || (flag !== undefined && flag !== '--sentences') || extra !== undefined) stop(2, 'find-choices.mjs の引数の形が違う。', 'node "<SKILL.md があるフォルダ>/scripts/find-choices.mjs" "<結果のフォルダ>" "<一時フォルダのパス>" [--sentences] の形で、もう一度実行する。');

let buf;
let candidates;
try {
  buf = fs.readFileSync(path.join(tmp, CANDIDATES_NAME));
  candidates = JSON.parse(buf);
} catch {
  stop(2, `${path.join(tmp, CANDIDATES_NAME)} を読めない。`, REMAKE);
}
const HOW = redoText(result);
const selPath = path.join(result, SELECTION_NAME);
if (!fs.existsSync(selPath)) stop(3, `選択のファイル ${selPath} がない。`, HOW);
const version = sha64(buf);
// 形とつながりは、版と中身を見る前に、共通の確かめで確かめる(HTML が書いた直後のファイルを読む直前の確かめ)。
const bad = [...shapeLines(FORMS.selection, selPath)];
const place = readPlace(tmp);
if (bad.length === 0 && place) bad.push(...decisionLinkLines(FORMS.selectionLinks, selPath, place));
if (bad.length > 0) stop(1, `選択のファイル ${selPath} が、形のファイルかつながりの一覧と合わない(${bad.slice(0, 10).join('。')})。`, HOW);
const sel = JSON.parse(fs.readFileSync(selPath, 'utf8'));
if (sel['版'] !== version || sel['確かめの印'] !== fnv(canonical(sel))) stop(1, `選択のファイル ${selPath} の版(決定の候補の sha256)か確かめの印が、今の決定の候補と合わない。`, HOW);
const problems = selectionProblems(candidates, sel);
if (problems.length > 0) stop(1, `選択の中身が合わない(${problems.slice(0, 10).join('。')})。`, redoText(result, targetsOf(candidates, problems)));

// 承認は、中身が合った選択だけを、追記だけで残す。--sentences のときは、今の選択の承認が記録にあるかを確かめる。
try {
  if (flag === '--sentences') {
    const approved = latestApproval(readApprovals(result), version);
    if (!approved || approved['選択の確かめの印'] !== sel['確かめの印']) stop(1, `承認の記録に、今の決定の選択(確かめの印 ${sel['確かめの印']})の承認がない(選択が承認のあとに保存し直されたか、承認の版が今の決定の候補と違う)。`, HOW);
  } else appendApproval(result, version, sel['確かめの印']);
} catch (e) { stop(2, `承認の記録を読めないか書けない(${String(e.message).split('\n')[0]})。`, '結果のフォルダの 承認の記録.json を確かめるか、決定の記録を作るスキルをもう一度依頼して、結果のフォルダを作り直す。'); }
const changed = candidates.sentences.filter((s) => sel['文'][s.key] !== s.kind).map((s) => ({ key: s.key, file: s.file, line: s.line, text: s.text, from: s.kind, to: sel['文'][s.key] }));
if (flag === '--sentences') {
  const docs = new Map();
  const wrong = [];
  const targets = [];
  const textOf = new Map(candidates.sentences.map((s) => [s.key, s.text]));
  const rejected = rejectedOf(candidates, sel);
  // 重複の文は前の文の振り分けと同じになり、食い違う組で採らなかった文は入れなかった決まりになる。
  const expected = [...candidates.sentences.map((s) => ({ key: s.key, from: s.key })), ...(candidates.duplicates ?? []).map((d) => ({ key: d.key, from: d.of }))];
  for (const s of expected) {
    const [doc, number] = s.key.split(':');
    const want = rejected.has(s.from) ? '入れなかった決まり' : CHOICE.get(sel['文'][s.from]).kind;
    if (!docs.has(doc)) {
      try { docs.set(doc, classOfSentences(JSON.parse(fs.readFileSync(path.join(tmp, `rules-${doc}.json`), 'utf8')))); } catch { stop(2, `${path.join(tmp, `rules-${doc}.json`)} を読めない。`, REMAKE); }
    }
    if (docs.get(doc).get(Number(number)) !== want) { wrong.push(`${s.key} は「${want}」`); targets.push(`文「${textOf.get(s.from)}」`); }
  }
  if (wrong.length > 0) stop(1, `決まりの取り出しの結果の振り分けが、選択と違う(${wrong.slice(0, 20).join('、')})。`, redoText(result, targets));
}
const adopted = sel['部品'].filter((e) => e['区分'] !== '使わない').length;
const chosenValues = valuesByRole(sel);
const values = candidates.values.flatMap((v) => candidateOf(v, chosenValues.get(v.key))?.tokens ?? []).length;
// step 5-4 で値を書く文。採らなかった文と重複の文は、値を書かない。
const lost = rejectedOf(candidates, sel);
// 例文は、元の文から作れるか、前の記録から引き継ぐかのときは、実行者が書かない。
const context = readContext(tmp);
const tables = readExampleTables();
const rules = candidates.sentences.flatMap((s) => {
  const c = CHOICE.get(sel['文'][s.key]);
  if (c.kind !== '規則' || lost.has(s.key)) return [];
  const target = s.target || sel['決まりの対象']?.[s.key] || '';
  const ex = resolveExamples({ text: s.text, target, location: context.locations.get(Number(s.key.split(':')[0])), carried: context.carried }, tables);
  return [{ key: s.key, 置く節: c.section, 重さ: s.weight, text: s.text, 決まりの対象: target, 例文: { made: 'スクリプトが作る', carried: '前の記録から引き継ぐ', write: '実行者が書く' }[ex.kind] }];
});
console.log(JSON.stringify({ 値: values, 部品の作り: adopted, 変わった文: changed, 規則の文: rules }));
