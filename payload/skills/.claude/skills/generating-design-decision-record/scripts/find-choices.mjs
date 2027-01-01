#!/usr/bin/env node
// 目的: --answer を渡したとき(step 5-4)は、答えの文(決定の選択の画面が作り、ユーザーがチャットに貼った文)から決定の選択の全体を作り、結果のフォルダの 決定の選択.json に書く。そのあと、結果のフォルダの 決定の選択.json を、形のファイルとつながりの一覧で確かめ、版(今の決定の候補.json の sha256)と確認用のコードと中身が決定の候補と合うかを確かめ、--answer のときは、合ったときに承認を 承認の記録.json に追記し、人が振り分けを変えた文と、規則にする文を出す。--sentences を渡したとき(step 5-7)は、承認の記録に今の選択の承認があるかと、一時フォルダの決まりの取り出しの結果の JSON の振り分けが選択と同じかも確かめる
// 引数: "<結果のフォルダ>" "<一時フォルダのパス>" (--answer "<答えの文のパス>" | --sentences)
// 読むもの: <一時フォルダのパス>/決定の候補.json、--answer のときは <答えの文のパス>、<結果のフォルダ>/決定の選択.json と 承認の記録.json(あるときだけ)、<一時フォルダのパス>/画面の見た目の現状調査結果の場所.json が指す 画面の見た目の現状調査結果.json、--sentences のときは <一時フォルダのパス>/rules-<番号>.json、references/ の 決定の選択.schema.json と 決定の選択.つながり.json と 承認の記録.schema.json と 決定の候補.schema.json と 画面の見た目の現状調査結果の場所.schema.json と 決まりの取り出しの結果.schema.json と 前の例文.schema.json と ルールの文書の出典.schema.json(read-decisions.mjs 経由)、assets/例文の作り方の表.json と <一時フォルダのパス>/前の例文.json と source-<番号>.json(rule-examples.mjs 経由)
// 書くもの: --answer のときだけ、<一時フォルダのパス>/決定の選択の確かめ.json(書く前に形とつながりを確かめる写し)、<結果のフォルダ>/決定の選択.json(答えの文が確かめに合ったときだけ。前の中身と同じときは書かない)、<結果のフォルダ>/承認の記録.json への承認の追記。標準出力に JSON の 1 行: {"値": 選んだ値の件数, "部品の作り": 使う作りの件数, "変わった文": [{key, file, line, text, from, to}], "規則の文": [{key, 置く節, 重さ, text, 決まりの対象, 例文(「スクリプトが作る」「前の記録から引き継ぐ」「実行者が書く」)}]}。終了コード 1 か 2 のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は選択が合う。1 は答えの文を読めないか、形かつながりか版か確認用のコードか中身が合わないか、--sentences で振り分けが選択と違う。2 は呼び出しの誤りか、候補か答えの文のファイルか選択のファイルか承認の記録を読めないか、書けない。5 は --sentences で、今の選択の承認が、承認の記録にない
// 2 つ以上の step が使う理由: 引数の違い
import fs from 'node:fs';
import path from 'node:path';
import { candidateOf, canonical, CHOICE, fnv, rejectedOf, redoText, rerunText, selectionFaults, sha64, valuesByRole, CANDIDATES_NAME, REMAKE, SELECTION_NAME } from './choices.mjs';
import { AnswerError, selectionFromAnswer } from './choice-answer.mjs';
import { appendApproval, readApprovals } from './approval-record.mjs';
import { readPlace, readTemp, shapeLines, linkedLines, selectionStop } from './read-decisions.mjs';
import { readContext, readExampleTables, resolveExamples } from './rule-examples.mjs';
import { judgeSync } from '../../共通/scripts/shared/確かめる.mjs';
import { 止まる文 } from '../../共通/scripts/shared/止まる文.mjs';

const stop = (code, reason, next) => { console.error(止まる文(reason, next)); process.exit(code); };
const [result, tmp, flag, answerFile, extra] = process.argv.slice(2);
if (!result || !tmp || !(flag === '--answer' ? answerFile : flag === '--sentences' && answerFile === undefined) || extra !== undefined) stop(2, 'find-choices.mjs の引数の形が違う。', 'node "<SKILL.md があるフォルダ>/scripts/find-choices.mjs" "<結果のフォルダ>" "<一時フォルダのパス>" --answer "<答えの文のパス>" か、最後を --sentences にした形で、もう一度実行する。');

let buf;
let candidates;
try {
  buf = fs.readFileSync(path.join(tmp, CANDIDATES_NAME));
  candidates = readTemp('決定の候補', path.join(tmp, CANDIDATES_NAME));
} catch (e) {
  stop(2, `${path.join(tmp, CANDIDATES_NAME)} を読めない(${e.reason ?? e.message})。`, REMAKE);
}
// --answer のときは、チャットに貼り直す。--sentences のときは、スキルが止まるので、もう一度依頼する。
const how = (targets) => (flag === '--answer' ? redoText(result, targets) : rerunText(targets));
const HOW = how();
const selPath = path.join(result, SELECTION_NAME);
const version = sha64(buf);
let place;
try { place = readPlace(tmp); } catch (e) { stop(2, `つながりを確かめる基準のフォルダを読めない(${e.reason ?? e.message})。`, REMAKE); }
// 形とつながりは、版と中身を見る前に、共通の確かめで確かめる。
function checkForm(file, name) {
  const bad = [...shapeLines('決定の選択', file)];
  if (bad.length === 0) bad.push(...linkedLines('決定の選択', file, place));
  // 外れの行があるかと、止まる文は、決まり 決まり/まとめ.sql/つながりの行.sql が決める
  const { 問題: [p], 出す物 } = judgeSync({ rules: path.join(import.meta.dirname, '決まり/まとめ.sql/つながりの行.sql'), inputs: { 読み: { 中身: { 行: bad, 誤り: null, 頭: `${name} が、形のファイルかつながりの一覧と合わない`, 件: 10, 場面: '決定の選択' } } } });
  if (p) stop(p.終了, 出す物.文, HOW);
}
// 答えの文から作った選択は、確かめがすべて合ってから、結果のフォルダに書く。外れた答えの文で、前の選択を消さないため。
let text;
if (flag === '--answer') {
  let answer;
  try { answer = fs.readFileSync(answerFile, 'utf8'); } catch (e) { stop(2, `答えの文のファイル ${answerFile} を読めない(${e.code ?? e.message})。`, REMAKE); }
  try { text = `${JSON.stringify(selectionFromAnswer(answer, candidates, version), null, 2)}\n`; } catch (e) {
    if (!(e instanceof AnswerError)) throw e;
    stop(1, `貼られた文を読めない(${e.message})。`, HOW);
  }
  const trial = path.join(tmp, '決定の選択の確かめ.json');
  try { fs.writeFileSync(trial, text); } catch (e) { stop(2, `${trial} を書けない(${e.code ?? e.message})。`, REMAKE); }
  checkForm(trial, '貼られた文から作った選択');
} else {
  if (!fs.existsSync(selPath)) stop(2, `選択のファイル ${selPath} がない。`, REMAKE);
  checkForm(selPath, `選択のファイル ${selPath}`);
  text = fs.readFileSync(selPath, 'utf8');
}
const sel = JSON.parse(text);
// 版と確認用のコードと中身の合否は、決まり/まとめ.sql/決定の選択の中身.sql が決める
const faults = selectionFaults(candidates, sel, undefined, { 版: version, 印: fnv(canonical(sel)) });
// 外れで止まるかと、終了コードと理由は、決まり/まとめ.sql/選択の止まり方.sql が決める。ここは、案内の種類に合う文を作る
function halt(場面, list, extra) {
  const h = selectionStop(場面, list, extra);
  if (h) stop(h.終了, h.理由, { 直し: () => how(h.場所 ?? undefined), 頼み直し: () => redoText(result), 作り直し: () => REMAKE }[h.案内]());
}
halt('中身', faults, { 道: selPath });
if (flag === '--answer') {
  try { if (!fs.existsSync(selPath) || fs.readFileSync(selPath, 'utf8') !== text) fs.writeFileSync(selPath, text); } catch (e) { stop(2, `選択のファイル ${selPath} を書けない(${e.code ?? e.message})。`, REMAKE); }
  checkForm(selPath, `書いた選択のファイル ${selPath}`);
}

// 承認は、中身が合った選択だけを、追記だけで残す。--sentences のときは、今の選択の承認が記録にあるかを確かめる。
try {
  if (flag === '--sentences') {
    halt('承認', selectionFaults(candidates, sel, undefined, { 版: version, 印: sel['確かめの印'], 承認: readApprovals(result) }), { 印: sel['確かめの印'] });
  } else appendApproval(result, version, sel['確かめの印']);
} catch (e) { stop(2, `承認の記録を読めないか書けない(${String(e.message).split('\n')[0]})。`, '結果のフォルダの 承認の記録.json を確かめるか、決定の記録を作るスキルをもう一度依頼して、結果のフォルダを作り直す。'); }
const changed = candidates.sentences.filter((s) => sel['文'][s.key] !== s.kind).map((s) => ({ key: s.key, file: s.file, line: s.line, text: s.text, from: s.kind, to: sel['文'][s.key] }));
if (flag === '--sentences') {
  // 振り分けの比べと、rules-<番号>.json を読めるかは、決まり/まとめ.sql/決定の選択の中身.sql が決める
  halt('振り分け', selectionFaults(candidates, sel, tmp));
}
const adopted = sel['部品'].filter((e) => e['区分'] !== '使わない').length;
const chosenValues = valuesByRole(sel);
const values = candidates.values.flatMap((v) => candidateOf(v, chosenValues.get(v.key))?.tokens ?? []).length;
// step 5-6 で値を書く文。採らなかった文と重複の文は、値を書かない。
const lost = rejectedOf(candidates, sel);
// 例文は、元の文から作れるか、前の記録から引き継ぐかのときは、実行者が書かない。
let context;
let tables;
try { context = readContext(tmp); tables = readExampleTables(); } catch (e) { stop(2, `例文を決める材料の JSON を読めない(${e.reason ?? e.message})。`, REMAKE); }
const rules = candidates.sentences.flatMap((s) => {
  const c = CHOICE.get(sel['文'][s.key]);
  if (c.kind !== '規則' || lost.has(s.key)) return [];
  const target = s.target || sel['決まりの対象']?.[s.key] || '';
  const ex = resolveExamples({ text: s.text, target, location: context.locations.get(Number(s.key.split(':')[0])), carried: context.carried }, tables);
  return [{ key: s.key, 置く節: c.section, 重さ: s.weight, text: s.text, 決まりの対象: target, 例文: { made: 'スクリプトが作る', carried: '前の記録から引き継ぐ', write: '実行者が書く' }[ex.kind] }];
});
console.log(JSON.stringify({ 値: values, 部品の作り: adopted, 変わった文: changed, 規則の文: rules }));
