#!/usr/bin/env node
// 目的: シナリオごとに、含むケースの列「phase」から通す phase を、列「期待する結果」から終わり方を作り、シナリオの種類(正常系、最終出力まで、中止、2 回実行)を決めて流す順とシナリオの番号と実施する範囲を付け、実施する範囲ごとに「流す」になるシナリオの数と実行の回数の和を数える。含むケースの間で中止の step の番号が食い違うシナリオがあるときに中止する
// 引数: "<一時フォルダのパス>"
// 読むもの: <一時フォルダのパス>/読んだテスト計画書.json、<一時フォルダのパス>/実施するケースの番号.json、<一時フォルダのパス>/シナリオの一覧.json
// 書くもの: <一時フォルダのパス>/シナリオの表の値.json(欄「シナリオ」に流す順に並べたシナリオごとの値、欄「実施する範囲ごとの件数」に範囲ごとのシナリオ数と実行の回数の和)。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は作った。1 は中止。2 は引数の誤り
import { FILES, RANGES, stop, usage, readJson, writeJson, byNumber, kindOf, rangeOf, decide } from './lib-scenarios.mjs';

const [tmp] = process.argv.slice(2);
if (!tmp) usage('引数が足りない。node scripts/make-scenario-values.mjs "<一時フォルダのパス>" の形で実行してください。');
const plan = readJson(tmp, FILES.plan);
const selected = readJson(tmp, FILES.selected)['実施するスキルを流して確かめるケースの番号'];
const { シナリオの一覧: scenarios } = readJson(tmp, FILES.scenarios);
const rows = new Map(plan['スキルを流して確かめる行'].map((r) => [r['番号'], r]));
const first = plan['最初に流すケース'];

// step の番号を、phase の数と step の数の組として比べる
const stepKey = (s) => s.split('-').map(Number);
const byStep = (a, b) => { const x = stepKey(a); const y = stepKey(b); return x[0] - y[0] || x[1] - y[1]; };

const conflicts = [];
const withCols = scenarios.map((s) => {
  const cases = s['含むケース'].map((n) => rows.get(n));
  // 通す phase は、含むケースの「phase」の値のうち「なし」を除いた数を、重複を除いて小さい順に並べたもの。値は「1、4」のように読点で区切られていることがある
  const phases = [...new Set(cases.flatMap((c) => c['phase'].split(/[、,]/).map((p) => p.trim())).filter((p) => p !== '' && p !== 'なし'))].sort(byNumber);
  // 終わり方は、期待する結果の文が「中止の表示の step の番号が <番号> である」を持つかで決める
  const stops = [...new Set(cases.flatMap((c) => [...c['期待する結果'].matchAll(/中止の表示の step の番号が (\d+-\d+) である/g)].map((m) => m[1])))].sort(byStep);
  if (stops.length > 1) conflicts.push({ min: Number(s['含むケース'][0]), text: `ケース ${s['含むケース'].join('、')}: ${stops.join('、')}` });
  return { ...s, '通す phase': phases.length === 0 ? 'なし' : phases.join('、'), 終わり方: stops.length === 0 ? '最終出力まで' : `step ${stops[0]} で中止`, stop: stops[0] };
});
if (conflicts.length > 0) {
  const list = conflicts.sort((a, b) => a.min - b.min).map((c) => c.text).join('、');
  stop(`期待する結果の中止の step の番号が食い違うシナリオがある(${list})。`, 'designing-skill-test-cases でテスト計画書を作り直してから、もう一度実行する。');
}

// 流す順は、種類の正常系、最終出力まで、中止、2 回実行の順。中止の中は中止の step の番号の小さい順、同じ種類の中で決まらないときは、含むケースの最も小さい番号の小さい順
const ORDER = ['正常系', '最終出力まで', '中止', '2 回実行'];
const kinded = withCols.map((s) => ({ ...s, 種類: kindOf(s, first) }));
kinded.sort((a, b) => ORDER.indexOf(a['種類']) - ORDER.indexOf(b['種類'])
  || (a['種類'] === '中止' ? byStep(a.stop, b.stop) : 0)
  || Number(a['含むケース'][0]) - Number(b['含むケース'][0]));
const ordered = kinded.map(({ stop: _s, ...s }, i) => ({ ...s, 流す順: i + 1, シナリオの番号: `S${i + 1}`, 実施する範囲: rangeOf(s['種類']) }));

// 実施する範囲ごとの件数は、実施するケースの番号を「すべて」とみなして、その範囲を案の実施する範囲としたときに「流す」になるシナリオの数と実行の回数の和。番号の一覧のときは、その番号で「流す」になるシナリオの数と和も数える
const count = (range, sel) => {
  const runs = ordered.filter((s) => decide(s, s['実施する範囲'], range, sel, first)['流すか'] === '流す');
  return { シナリオ数: runs.length, 実行の回数の和: runs.reduce((n, s) => n + Number(s['実行の回数']), 0) };
};
const counts = RANGES.map((r) => ({ 範囲: r, ...count(r, 'すべて') }));
if (selected !== 'すべて') counts.push({ 範囲: `実施するケースの番号 ${selected.join('、')} で実施する`, ...count('正常系だけ', selected) });
writeJson(tmp, FILES.values, { シナリオ: ordered, 実施する範囲ごとの件数: counts });
