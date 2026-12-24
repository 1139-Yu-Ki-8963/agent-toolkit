#!/usr/bin/env node
// 目的: step 5-6 で、人の選択と、実行者が書いた values-<番号>.json(規則にする文の値、トークンの定義、Overview の文)から、ルールの文書ごとの決まりの取り出しの結果 rules-<番号>.json を組み立て、check-extracted-rules.mjs の確かめに通す。振り分け、置く節、重さ、引用は、このスクリプトが決める
// 引数: "<一時フォルダのパス>" "<結果のフォルダ>"
// 読むもの: <一時フォルダのパス>/決定の候補.json、振り分け-<番号>.json、rule-<番号>.json、values-<番号>.json、<結果のフォルダ>/決定の選択.json、references/ の 規則にする文の値.schema.json と 規則にする文の値.つながり.json と 決定の候補.schema.json と 決定の選択.schema.json と 文の振り分け.schema.json と ルールの文書の読み取り.schema.json と 決まりの取り出しの結果.schema.json と 前の例文.schema.json と ルールの文書の出典.schema.json(check-data.mjs 経由)、assets/例文の作り方の表.json と <一時フォルダのパス>/前の例文.json と source-<番号>.json(rule-examples.mjs 経由)
// 書くもの: <一時フォルダのパス>/rules-<番号>.json(標準出力に JSON の 1 行(規則、入れなかった決まりの件数))。外れたときと中止のときは、rules-<番号>.json を書かず、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は書いた。1 は値か組み立てた結果に外れた箇所がある。2 は呼び出しの誤りか、JSON を読めないか、決定の選択が合わない。5 は確かめる場所が「決まらない」の文がある
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { coverage, problems } from './check-extracted-rules.mjs';
import { FORMS, readChecked, sentenceLinkLines, shapeLines, writeChecked } from './check-data.mjs';
import { MADE, readContext, readExampleTables, resolveExamples, WRITTEN } from './rule-examples.mjs';
import { CANDIDATES_NAME, CHOICE, REMAKE, SELECTION_NAME, readClasses, rejectedOf, rerunText, selectionProblems } from './choices.mjs';

// 組み立てた結果と、値の外れた箇所を返す。重複の文は、前の文の振り分けと値を写す。食い違う組で採らなかった文は、入れなかった決まりにする。
export function compose(candidates, sel, classes, values, context = { carried: [], locations: new Map() }) {
  const tables = readExampleTables();
  const origin = new Map((candidates.duplicates ?? []).map((d) => [d.key, d.of]));
  const rejected = rejectedOf(candidates, sel);
  const results = new Map();
  const out = [];
  const used = new Set();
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
        const r = values.get(d).規則.find((x) => x.番号 === n);
        if (!r) { out.push(`values-${d}.json に、番号 ${n} の規則の値がない`); continue; }
        used.add(from);
        // 決まりの対象は、元の文から決めた値を使い、空のときだけ、人が書き入れた値を使う。例文は、元の文から作れるとき作り、作れないとき前の記録の例文を引き継ぎ、どちらもないとき実行者が書いた値を使う。
        const target = s.決まりの対象 || sel['決まりの対象']?.[key] || sel['決まりの対象']?.[from] || '';
        const ex = resolveExamples({ text: s.text, target, location: context.locations.get(doc), carried: context.carried }, tables);
        let pass = ex.pass;
        let fail = ex.fail;
        if (ex.kind === 'write') {
          pass = r.合格の例;
          fail = r.違反の例;
          if (!pass || !fail) out.push(`文「${s.text}」(${s.file}:${s.line})の合格の例と違反の例が、values-${d}.json にない(元の文から作れず、前の記録にもない)`);
        }
        result.規則.push({ 置く節: c.section, 規則の文: r.規則の文, 決まりの対象: target, 引用: s.text, 重さ: s.weight || '直す', 確かめる場所: r.確かめる場所, 合格の例: pass, 違反の例: fail, 例文の出どころ: ex.kind === 'made' ? MADE : WRITTEN, トークン: r.トークン, 番号: [s.番号] });
      }
    }
    results.set(doc, result);
  }
  // 値だけが書かれた番号は、人が規則にしていない文なので、書き間違いとして外れにする。
  for (const [doc] of classes) for (const r of values.get(doc).規則) if (!used.has(`${doc}:${r.番号}`)) out.push(`values-${doc}.json の番号 ${r.番号} は、規則にする文の番号にない`);
  return { results, problems: out };
}

function main(argv) {
  const stop = (code, reason, next) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`); return code; };
  if (argv.length !== 2 || argv.some((a) => !a)) return stop(2, 'compose-rules.mjs の引数が 2 つでない。', 'node "<SKILL.md があるフォルダ>/scripts/compose-rules.mjs" "<一時フォルダのパス>" "<結果のフォルダ>" の形で、もう一度実行する。');
  const [tmp, resultDir] = argv;
  let candidates;
  let sel;
  let classes;
  let values;
  let docs;
  let context;
  try {
    candidates = readChecked(path.join(tmp, CANDIDATES_NAME), FORMS.candidates);
    sel = readChecked(path.join(resultDir, SELECTION_NAME), FORMS.selection);
    classes = readClasses(tmp);
    docs = new Map([...classes.keys()].map((n) => [n, readChecked(path.join(tmp, `rule-${n}.json`), FORMS.document)]));
    context = readContext(tmp);
  } catch (e) {
    return stop(2, `組み立てる元の JSON を読めない(${e.message})。`, REMAKE);
  }
  if (selectionProblems(candidates, sel).length) return stop(2, '決定の選択が、決定の候補と合わない。', REMAKE);
  // 値の JSON は実行者が書くので、形のファイルで確かめ、読めないか形が違うときは、中止でなく値の誤り(終了コード 1)にする。
  const shape = [...classes.keys()].flatMap((n) => shapeLines(FORMS.values, path.join(tmp, `values-${n}.json`)).map((l) => `values-${n}.json の ${l}`));
  if (shape.length) return stop(1, `規則にする文の値が、形のファイルと合わない(${shape.slice(0, 10).join('。')})。`, 'values-<番号>.json を、標準エラーの直し方のとおりに直して、もう一度実行する。');
  values = new Map([...classes.keys()].map((n) => [n, JSON.parse(fs.readFileSync(path.join(tmp, `values-${n}.json`), 'utf8'))]));
  const links = [...values].flatMap(([n, v]) => sentenceLinkLines(FORMS.valuesLinks, v, tmp, n).map((l) => `values-${n}.json の ${l}`));
  if (links.length) return stop(1, `規則にする文の値の番号が、文の振り分けにない(${links.slice(0, 10).join('。')})。`, 'values-<番号>.json を、標準エラーの直し方のとおりに直して、もう一度実行する。');
  // 確かめる場所が「決まらない」の文は、実行者が直せないので、文を出して止まる。
  const open = [...classes].flatMap(([n, list]) => values.get(n).規則.filter((r) => r.確かめる場所 === '決まらない').map((r) => list.find((s) => s.番号 === r.番号)).filter(Boolean));
  if (open.length) return stop(5, `確かめる場所が「決まらない」の文が ${open.length} 件ある(${open.map((s) => `文「${s.text}」(${s.file}:${s.line})`).join('。')})。`, rerunText(open.map((s) => `文「${s.text}」は、合否が 1 つに決まる文に直すか、入れなかった決まりにする`)));
  const { results, problems: found } = compose(candidates, sel, classes, values, context);
  if (!found.length) for (const [n, r] of results) {
    let p = problems(r, docs.get(n));
    if (!p.length) p = coverage(r, docs.get(n));
    found.push(...p.map((x) => `rules-${n}.json の ${x}`));
  }
  if (found.length) return stop(1, `決まりの取り出しの結果が、決めた形と合わない(${found.slice(0, 10).join('。')})。`, 'values-<番号>.json を、標準エラーの理由のとおりに直して、もう一度実行する。');
  for (const [n, r] of results) writeChecked(path.join(tmp, `rules-${n}.json`), FORMS.extracted, r);
  const sum = (k) => [...results.values()].reduce((a, r) => a + r[k].length, 0);
  process.stdout.write(JSON.stringify({ 規則: sum('規則'), 入れなかった決まり: sum('入れなかった決まり') }) + '\n');
  return 0;
}

if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
