#!/usr/bin/env node
// 目的: step 6-4 で、プロジェクトの直下に書いた DESIGN.mdの決定の記録.json を読み直し、形のファイル(references/DESIGN.mdの決定の記録.schema.json)とつながりの一覧(同名の .つながり.json。--tmp のとき)で確かめ、JSON の書き方(字下げ 2、末尾の改行 1 つ)、項目の並び、出典の番号、規則の番号、部品の決定と規則の対応、ルールの文書の文が規則の出典と採らなかった決まりと入れなかった決まりの 1 か所にだけあることを確かめ、--tmp を渡したときは、状態が新規か版更新のルールの文書の、規則か入れなかった決まりに振り分けた文がすべて記録にあることと、強さの語を持つ行がすべて記録の文にあることも確かめる。ファイルを書くツールに掛かる hook(skill-guard.js と post-tool-use-write-file)は、.json のファイルを確かめないので、この確かめが、書いたあとの確かめになる
// 引数: "<決定の記録.json のパス>" --result "<結果のフォルダ>" [--tmp "<一時フォルダのパス>"]
// 読むもの: 引数の決定の記録、--tmp のときは <一時フォルダのパス>/画面の見た目の現状調査結果の場所.json と source-<番号>.json と rule-<番号>.json と rules-<番号>.json、その場所が指す 画面の見た目の現状調査結果.json、根拠が指す画面のファイル、references/ の DESIGN.mdの決定の記録.schema.json と DESIGN.mdの決定の記録.つながり.json と 画面の見た目の現状調査結果の場所.schema.json と ルールの文書の出典.schema.json と ルールの文書の読み取り.schema.json と 決まりの取り出しの結果.schema.json(check-data.mjs 経由)
// 書くもの: なし(標準出力に JSON の 1 行({"problems": [食い違いの 1 文], "uncovered": [記録にない強さの語の行と振り分けた文]}))。終了コードが 0 でないときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は食い違いも、記録にない行もない。1 は食い違いか記録にない行がある。2 は呼び出しの誤りか、ファイルを読めない
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { REMAKE, rerunText } from './choices.mjs';
import { decisionLinkLines, FORMS, readChecked, readPlace, shapeLines } from './check-data.mjs';
import { parseRecord, placeKey, recordProblems } from './decision-record.mjs';
import { relativeOf } from './write-decisions.mjs';
import ruleDocument from './read-rule-document.js';

const { uncovered, quoteText } = ruleDocument;

// 書き方が決まった形(JSON.stringify の字下げ 2、末尾の改行 1 つ)かの確かめ。
function formatProblems(text) {
  try { if (`${JSON.stringify(JSON.parse(text), null, 2)}\n` !== text) return ['書き方が決まった形(字下げは空白 2 つ、末尾は改行 1 つ)でない']; } catch { return []; }
  return [];
}

// text は決定の記録の全文。docs は、状態が新規か版更新のルールの文書ごとの {source(source-<番号>.json)、doc(rule-<番号>.json)、result(rules-<番号>.json か null)}。
export function check(text, docs = []) {
  const rec = parseRecord(text);
  const problems = [...formatProblems(text), ...recordProblems(rec)];
  const quotes = [...rec.rules.flatMap((r) => [r.quote, ...r.rejected.map((x) => x.quote)]), ...rec.excluded.map((x) => x.quote)];
  const missing = docs.flatMap((d) => uncovered(d.doc.sentences ?? [], quotes).map((s) => `${s.file}:${s.line} 「${s.text}」`));
  // 振り分けた文(規則か入れなかった決まり)は、すべて記録の文書の id と行にある。
  const placed = new Set([...rec.rules.flatMap((r) => [r, ...r.rejected]), ...rec.excluded].filter((x) => x.line !== null).map(placeKey));
  for (const d of docs) {
    const sid = rec.sources.find((s) => s.location === d.source.出典の場所)?.id;
    if (!sid || !d.result) continue;
    const byNumber = new Map((d.doc.candidates ?? []).map((c) => [c.番号, c]));
    for (const n of [...d.result.規則, ...d.result.入れなかった決まり].flatMap((x) => x.番号 ?? [])) {
      const c = byNumber.get(n);
      if (c && !placed.has(placeKey({ source: sid, file: relativeOf(d.doc, c.file), line: c.line, quote: quoteText(c.text) }))) missing.push(`${c.file}:${c.line} 「${c.text}」(規則か入れなかった決まりに振り分けたのに、記録の文にない)`);
    }
  }
  return { problems, uncovered: missing };
}

function main(argv) {
  const stop = (code, reason, next) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`); return code; };
  const usage = 'node "<SKILL.md があるフォルダ>/scripts/check-decision-record.mjs" "<決定の記録.json のパス>" --result "<結果のフォルダ>" [--tmp "<一時フォルダのパス>"] の形で、もう一度実行する。';
  const [file, ...rest] = argv;
  const options = new Map();
  for (let i = 0; i < rest.length; i += 2) options.set(rest[i], rest[i + 1]);
  const tmp = options.get('--tmp');
  const result = options.get('--result');
  const known = [...options].every(([k, v]) => (k === '--tmp' || k === '--result') && v);
  if (!file || !result || !known || rest.length !== options.size * 2) return stop(2, 'check-decision-record.mjs の引数の形が違う。', usage);
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch (e) { return stop(2, `決定の記録 ${file} を読めない(${e.code ?? e.message})。`, 'ファイルのパスと権限を確かめてから、もう一度実行する。'); }
  // 形とつながりは、項目どうしの食い違いを見る前に、共通の確かめで確かめる。つながりの基準フォルダは、決定の候補が持つ、画面の見た目の現状調査結果.json のフォルダとする。
  const bad = shapeLines(FORMS.record, file);
  if (bad.length === 0 && tmp) {
    let inventoryDir;
    try { inventoryDir = readPlace(tmp); } catch (e) { return stop(2, `つながりを確かめる基準のフォルダを読めない(${e.message})。`, REMAKE); }
    bad.push(...decisionLinkLines(FORMS.recordLinks, file, inventoryDir, path.dirname(path.resolve(file))));
  }
  if (bad.length > 0) { process.stdout.write(JSON.stringify({ problems: bad, uncovered: [] }) + '\n'); return stop(1, `決定の記録 ${file}(検査: 書いたあとの確かめ)が、形のファイルかつながりの一覧と合わない(${bad.slice(0, 10).join('。')})。`, rerunText()); }
  const docs = [];
  if (tmp) {
    try {
      // 確かめの外れを、いつも同じ順に出すため、名前の順に読む
      for (const f of fs.readdirSync(tmp).sort()) {
        // source-<番号>.json の番号だけを取り出し、ほかのファイルを飛ばす
        const n = f.match(/^source-(\d+)\.json$/)?.[1];
        if (!n) continue;
        const source = readChecked(path.join(tmp, f), FORMS.source);
        if (source.状態 !== '新規' && source.状態 !== '版更新') continue;
        const rules = path.join(tmp, `rules-${n}.json`);
        docs.push({ source, doc: readChecked(path.join(tmp, `rule-${n}.json`), FORMS.document), result: fs.existsSync(rules) ? readChecked(rules, FORMS.extracted) : null });
      }
    } catch (e) { return stop(2, `一時フォルダ ${tmp} の source-<番号>.json か rule-<番号>.json か rules-<番号>.json を読めない(${e.message})。`, REMAKE); }
  }
  const r = check(text, docs);
  process.stdout.write(JSON.stringify(r) + '\n');
  if (r.problems.length > 0 || r.uncovered.length > 0) return stop(1, `決定の記録 ${file}(検査: 書いたあとの確かめ)が、決めた形と合わない(${[...r.problems, ...r.uncovered.map((u) => `記録にない行 ${u}`)].slice(0, 10).join('。')})。`, rerunText(docs.flatMap((d) => uncovered(d.doc.sentences ?? [], parseRecord(text).rules.flatMap((x) => [x.quote, ...x.rejected.map((y) => y.quote)]).concat(parseRecord(text).excluded.map((x) => x.quote))).map((s) => `文「${s.text}」`))));
  return 0;
}

if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
