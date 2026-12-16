#!/usr/bin/env node
// 目的: step 5-3 で、結果のフォルダの 決定の選択.json があり、一時フォルダの 決定の候補.json の版と確かめの印と中身が合うかを確かめ、人が振り分けを変えた文と、規則にする文を出す。--sentences を渡したとき(step 5-4)は、一時フォルダの決まりの取り出しの結果の JSON の振り分けが、選択と同じかも確かめる
// 引数: "<結果のフォルダ>" "<一時フォルダのパス>" [--sentences]
// 読むもの: <一時フォルダのパス>/決定の候補.json、<結果のフォルダ>/決定の選択.json、--sentences のときは <一時フォルダのパス>/rules-<番号>.json
// 書くもの: なし(標準出力に JSON の 1 行: {"値": 選んだ値の件数, "部品の作り": 使う作りの件数, "変わった文": [{key, file, line, text, from, to}], "規則の文": [{key, 置く節, 重さ, text}]}。終了コード 1、2、3 のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行)
// 終了コード: 0 は選択が合う。1 は版か印か中身が合わないか、--sentences で振り分けが選択と違う。2 は呼び出しの誤りか、候補を読めない。3 は選択のファイルがない
import fs from 'node:fs';
import path from 'node:path';
import { canonical, classOfSentences, CHOICE, fnv, rejectedOf, redoText, selectionProblems, sha12, targetsOf, CANDIDATES_NAME, REMAKE, SELECTION_NAME } from './choices.mjs';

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
let sel;
try { sel = JSON.parse(fs.readFileSync(selPath, 'utf8')); } catch { stop(1, `選択のファイル ${selPath} を JSON として読めない。`, HOW); }
if (!sel || sel['版'] !== sha12(buf) || sel['確かめの印'] !== fnv(canonical(sel))) stop(1, `選択のファイル ${selPath} の版か確かめの印が、今の決定の候補と合わない。`, HOW);
const problems = selectionProblems(candidates, sel);
if (problems.length > 0) stop(1, `選択の中身が合わない(${problems.slice(0, 10).join('。')})。`, redoText(result, targetsOf(candidates, problems)));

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
const adopted = Object.values(sel['部品'] ?? {}).flatMap((k) => Object.values(k)).filter((k) => k !== '使わない').length;
const values = candidates.values.flatMap((v) => v.candidates.find((c) => c.id === sel['値'][v.key])?.tokens ?? []).length;
// step 5-4 で値を書く文。採らなかった文と重複の文は、値を書かない。
const lost = rejectedOf(candidates, sel);
const rules = candidates.sentences.flatMap((s) => { const c = CHOICE.get(sel['文'][s.key]); return c.kind === '規則' && !lost.has(s.key) ? [{ key: s.key, 置く節: c.section, 重さ: s.weight, text: s.text }] : []; });
console.log(JSON.stringify({ 値: values, 部品の作り: adopted, 変わった文: changed, 規則の文: rules }));
