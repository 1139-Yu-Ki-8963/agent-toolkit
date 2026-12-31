#!/usr/bin/env node
// 目的: step 5-6 で、人の選択と、実行者が書いた values-<番号>.json(規則にする文の値、トークンの定義、Overview の文)から、ルールの文書ごとの決まりの取り出しの結果 rules-<番号>.json を組み立て、決まり 決まり/まとめ.sql/check-extracted-rules.sql の確かめに通す。振り分け、置く節、重さ、引用は、このスクリプトが決める
// 引数: "<一時フォルダのパス>" "<結果のフォルダ>"
// 読むもの: scripts/決まり/まとめ.sql/規則にする文の値.sql、<一時フォルダのパス>/決定の候補.json、振り分け-<番号>.json、rule-<番号>.json、values-<番号>.json、<結果のフォルダ>/決定の選択.json、references/ の 規則にする文の値.schema.json と 決定の候補.schema.json と 決定の選択.schema.json と 文の振り分け.schema.json と ルールの文書の読み取り.schema.json と 決まりの取り出しの結果.schema.json と 前の例文.schema.json と ルールの文書の出典.schema.json(read-decisions.mjs 経由)、assets/例文の作り方の表.json と <一時フォルダのパス>/前の例文.json と source-<番号>.json(rule-examples.mjs 経由)
// 書くもの: <一時フォルダのパス>/rules-<番号>.json(標準出力に JSON の 1 行(規則、入れなかった決まりの件数))。外れたときと中止のときは、rules-<番号>.json を書かず、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は書いた。1 は値か組み立てた結果に外れた箇所がある。2 は呼び出しの誤りか、JSON を読めないか、決定の選択が合わない。5 は確かめる場所が「決まらない」の文がある
import スキル from '../../共通/scripts/スキル.js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { TOKEN_NAME } from './decision-record.mjs';
import { judgeSync } from '../../共通/scripts/shared/確かめる.mjs';
import { readTemp, shapeLines, writeTemp } from './read-decisions.mjs';
import { MADE, quoteFacts, readContext, readExampleTables, resolveExamples, WRITTEN } from './rule-examples.mjs';
import { CANDIDATES_NAME, CHOICE, REMAKE, SELECTION_NAME, readClasses, rejectedOf, rerunText, selectionProblems } from './choices.mjs';
import { 止まる文 } from '../../共通/scripts/shared/止まる文.mjs';
import { 直接か } from '../../共通/scripts/shared/動作を選ぶ.mjs';

// values-<番号>.json の規則の値の外れ。合否と文は、決まり 決まり/まとめ.sql/規則にする文の値.sql が決める。more は、組み立てる前は文の振り分け、組み立てたあとは規則にした文
const valueProblems = (values, more) => judgeSync({ rules: fileURLToPath(new URL('./決まり/まとめ.sql/規則にする文の値.sql', import.meta.url)), inputs: { もう一度: { 値: rerunText() } }, made: { 値: [...values].map(([文書, v]) => ({ 文書, 規則: v.規則 })), ...more } }).問題;

// 組み立てた結果と、値の外れた箇所を返す。重複の文は、前の文の振り分けと値を写す。食い違う組で採らなかった文は、入れなかった決まりにする。
export function compose(candidates, sel, classes, values, context = { carried: [], locations: new Map() }) {
  const tables = readExampleTables();
  const origin = new Map((candidates.duplicates ?? []).map((d) => [d.key, d.of]));
  const rejected = rejectedOf(candidates, sel);
  const results = new Map();
  const made = [];
  for (const [doc, list] of classes) {
    const v = values.get(doc);
    const result = { 規則: [], 入れなかった決まり: [], 食い違う決まりの組: [], 決まりでない: [], トークンの定義: v.トークンの定義, 'Overview の文': v['Overview の文'] };
    for (const s of list) {
      const key = `${doc}:${s.番号}`;
      const from = origin.get(key) ?? key;
      // 見出しの行は、選ばせないので選択になく、振り分けの表の案のままにする。
      if (s.順 === 0) { result.決まりでない.push({ 番号: s.番号, 理由: CHOICE.get(s.案).reason }); continue; }
      const c = CHOICE.get(sel['文'][from]);
      if (rejected.has(from)) result.入れなかった決まり.push({ 引用: s.text, 理由: rejected.get(from), 番号: [s.番号] });
      else if (c.kind === '決まりでない') result.決まりでない.push({ 番号: s.番号, 理由: c.reason });
      else if (c.kind === '入れなかった決まり') result.入れなかった決まり.push({ 引用: s.text, 理由: c.reason, 番号: [s.番号] });
      else {
        const [d, n] = from.split(':').map(Number);
        const r = values.get(d).規則.find((x) => x.番号 === n) ?? {};
        // 決まりの対象は、元の文から決めた値を使い、空のときだけ、人が書き入れた値を使う。例文は、元の文から作れるとき作り、作れないとき前の記録の例文を引き継ぎ、どちらもないとき実行者が書いた値を使う。
        const target = s.決まりの対象 || sel['決まりの対象']?.[key] || sel['決まりの対象']?.[from] || '';
        const ex = resolveExamples({ text: s.text, target, location: context.locations.get(doc), carried: context.carried }, tables);
        const [pass, fail] = ex.kind === 'write' ? [r.合格の例, r.違反の例] : [ex.pass, ex.fail];
        made.push({ 文書: d, 番号: n, 例: ex.kind, text: s.text, file: s.file, line: s.line });
        result.規則.push({ 置く節: c.section, 規則の文: r.規則の文, 決まりの対象: target, 引用: s.text, 重さ: s.weight || '直す', 確かめる場所: r.確かめる場所, 合格の例: pass, 違反の例: fail, 例文の出どころ: ex.kind === 'made' ? MADE : WRITTEN, トークン: r.トークン, 番号: [s.番号] });
      }
    }
    results.set(doc, result);
  }
  return { results, problems: valueProblems(values, { 材料: made }).map((p) => p.理由) };
}

// 外れの文の形は、決まり 決まり/まとめ.sql/組み立ての外れの文.sql が決める
const problemLines = (問題) => judgeSync({ rules: fileURLToPath(new URL('./決まり/まとめ.sql/組み立ての外れの文.sql', import.meta.url)), inputs: { 問題: { 中身: { 問題 } } } }).出す物.行;
// 組み立てた結果 1 件を、形のファイルと決まり 決まり/まとめ.sql/check-extracted-rules.sql で確かめ、外れの文の配列を返す
export const resultProblems = (result, doc) => problemLines(judgeSync({ rules: fileURLToPath(new URL('./決まり/まとめ.sql/check-extracted-rules.sql', import.meta.url)), schemas: { 結果: fileURLToPath(new URL('../references/決まりの取り出しの結果.schema.json', import.meta.url)) }, inputs: { トークンの名前: { 値: TOKEN_NAME.source } }, made: { 結果: result, 文書: doc, 照合: quoteFacts(result, doc) } }).問題);

// 組み立てを止めるかと、止まるときの終了コードと文は、決まり 決まり/まとめ.sql/組み立ての止め.sql が決める。lines は [{名, 行}]
const haltOf = (kind, lines) => judgeSync({ rules: fileURLToPath(new URL('./決まり/まとめ.sql/組み立ての止め.sql', import.meta.url)), inputs: { 止め: { 中身: { 種: kind, 行: lines, 作り直し: REMAKE } } } }).出す物.止め;

function main(argv) {
  const stop = (code, reason, next) => { process.stderr.write(`${止まる文(reason, next)}\n`); return code; };
  if (argv.length !== 2 || argv.some((a) => !a)) return stop(2, 'compose-rules.mjs の引数が 2 つでない。', 'node "<SKILL.md があるフォルダ>/scripts/compose-rules.mjs" "<一時フォルダのパス>" "<結果のフォルダ>" の形で、もう一度実行する。');
  const [tmp, resultDir] = argv;
  let candidates;
  let sel;
  let classes;
  let values;
  let docs;
  let context;
  try {
    candidates = readTemp('決定の候補', path.join(tmp, CANDIDATES_NAME));
    sel = readTemp('決定の選択', path.join(resultDir, SELECTION_NAME));
    classes = readClasses(tmp);
    docs = new Map([...classes.keys()].map((n) => [n, readTemp('ルールの文書の読み取り', path.join(tmp, `rule-${n}.json`))]));
    context = readContext(tmp);
  } catch (e) {
    const h = haltOf('元', [{ 名: null, 行: [String(e.reason ?? e.message)] }]);
    return stop(h.終了, h.理由, h.直し方);
  }
  const unfit = haltOf('選択', [{ 名: null, 行: selectionProblems(candidates, sel) }]);
  if (unfit) return stop(unfit.終了, unfit.理由, unfit.直し方);
  // 値の JSON は実行者が書くので、形のファイルで確かめ、読めないか形が違うときは、中止でなく値の誤り(終了コード 1)にする。
  const shape = haltOf('形', [...classes.keys()].map((n) => ({ 名: `values-${n}.json`, 行: shapeLines('規則にする文の値', path.join(tmp, `values-${n}.json`)) })));
  if (shape) return stop(shape.終了, shape.理由, shape.直し方);
  values = new Map([...classes.keys()].map((n) => [n, JSON.parse(fs.readFileSync(path.join(tmp, `values-${n}.json`), 'utf8'))]));
  const [bad] = valueProblems(values, { 振り分け: [...classes].map(([文書, 文]) => ({ 文書, 文 })) });
  if (bad) return stop(bad.終了, bad.理由, bad.直し方);
  const { results, problems: found } = compose(candidates, sel, classes, values, context);
  const checked = found.length ? [{ 名: null, 行: found }] : [...results].map(([n, r]) => ({ 名: `rules-${n}.json`, 行: resultProblems(r, docs.get(n)) }));
  const off = haltOf('結果', checked);
  if (off) return stop(off.終了, off.理由, off.直し方);
  for (const [n, r] of results) writeTemp('決まりの取り出しの結果', path.join(tmp, `rules-${n}.json`), r);
  const sum = (k) => [...results.values()].reduce((a, r) => a + r[k].length, 0);
  process.stdout.write(JSON.stringify({ 規則: sum('規則'), 入れなかった決まり: sum('入れなかった決まり') }) + '\n');
  return 0;
}

if (直接か(import.meta.url)) process.exitCode = main(process.argv.slice(2));
