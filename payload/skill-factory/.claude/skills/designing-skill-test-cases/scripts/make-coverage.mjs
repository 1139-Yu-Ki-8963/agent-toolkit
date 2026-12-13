#!/usr/bin/env node
// 目的: 一時フォルダのテストの対象の一覧と、ケースと求める件数の一覧と、テストケースの表から、テストの対象ごとの確かめるケースの番号と確かめない理由、1 行の結論、表 1(テスト観点の分類と対象の種類)、表 2(対象 1 つにつき作るケースの数)を数えて、網羅の証明にする
// 引数: "<一時フォルダのパス>"
// 読むもの: <一時フォルダのパス>/テストの対象の一覧.json、ケースと求める件数の一覧.json、テストケースの表.json
// 書くもの: <一時フォルダのパス>/網羅の証明.json。標準出力に 1 行の結論。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は書いた。1 は結果のファイルを読めないか書けない。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';
import { KINDS, CATS, FILES, Stop, readJson, stopAndExit, rowsOf, idsOf } from './lib-plan.mjs';

const [tmp] = process.argv.slice(2);
if (!tmp) {
  console.error('引数が足りない。node scripts/make-coverage.mjs "<一時フォルダのパス>" の形で実行してください。');
  process.exit(2);
}

function makeCoverage(targetsJson, casesJson, tableJson) {
  const targets = targetsJson['テストの対象の一覧'] || [];
  const cases = casesJson['ケース'] || [];
  const table = tableJson['テストケース'] || [];
  const cannot = tableJson['実行環境で作れない状況'] || [];
  const inTable = new Set(table.map((c) => c['番号']));
  // 並びは、SKILL.md の対象を行番号の順に、その後ろに全スキル共通の決まり.md の対象を行番号の順に、そのまた後ろにほかのリファレンス(見出し「判定の基準」の章)の対象を、ファイルと行番号の順に置く
  const rank = (f) => (f === 'SKILL.md' ? 0 : f === 'references/全スキル共通の決まり.md' ? 1 : 2);
  const ordered = targets.map((t, i) => ({ t, i })).sort((a, b) => rank(a.t['ファイル']) - rank(b.t['ファイル'])
    || (rank(a.t['ファイル']) === 2 ? String(a.t['ファイル']).localeCompare(String(b.t['ファイル'])) : 0)
    || a.t['行'] - b.t['行'] || a.i - b.i).map((x) => x.t);
  const list = ordered.map((t) => {
    const nums = table.filter((c) => (c['対象の番号'] || []).includes(t['対象の番号'])).map((c) => c['番号']).sort((a, b) => a - b);
    const cant = cannot.find((x) => idsOf(x['対象の番号']).includes(t['対象の番号']));
    return {
      対象の番号: t['対象の番号'],
      対象の種類: t['対象の種類'],
      対象の文: t['対象の文'],
      確かめるケースの番号: nums,
      確かめない理由: nums.length === 0 && cant ? `実行環境で作れない: ${cant['理由']}` : 'なし',
    };
  });
  const withCase = list.filter((x) => x['確かめるケースの番号'].length > 0).length;
  const cantCount = list.filter((x) => x['確かめない理由'].startsWith('実行環境で作れない')).length;
  const conclusion = `対象 ${list.length} のうち、ケースあり ${withCase}、実行環境で作れない ${cantCount}、未対応 ${list.length - withCase - cantCount}`;
  const kindOf = new Map(targets.map((t) => [t['対象の番号'], t['対象の種類']]));
  const kinds = Object.keys(KINDS).filter((k) => targets.some((t) => t['対象の種類'] === k));
  const cantKinds = new Set(cannot.flatMap((x) => idsOf(x['対象の番号']).map((n) => kindOf.get(n))));
  const table1 = {
    列: kinds,
    行: CATS.map((cat) => ({
      分類: cat,
      セル: kinds.map((k) => {
        const n = cases.filter((c) => c['分類'] === cat && inTable.has(c['ケースの番号']) && (c['対象の番号'] || []).some((x) => kindOf.get(x) === k)).length;
        if (n > 0) return `ケース ${n} 件`;
        return cantKinds.has(k) ? '作れない' : '該当なし';
      }),
    })),
  };
  const table2 = (casesJson['求める件数'] || []).map((w) => {
    const rowCases = cases.filter((c) => rowsOf(c).includes(w['表の行']));
    const made = rowCases.filter((c) => inTable.has(c['ケースの番号'])).length;
    const cantInRow = rowCases.filter((c) => cannot.some((x) => x['ケースの番号'] === c['ケースの番号'])).length;
    const want = w['数'] - cantInRow;
    return { 表の行: w['表の行'], 規約が求める数: want, 作った数: made, 一致: want === made ? '一致' : '不一致' };
  });
  return { テストの対象の一覧: list, 結論: conclusion, '表 1': table1, '表 2': table2 };
}

try {
  const cov = makeCoverage(readJson(path.join(tmp, FILES.targets)), readJson(path.join(tmp, FILES.cases)), readJson(path.join(tmp, FILES.table)));
  const out = path.join(tmp, FILES.coverage);
  try { fs.writeFileSync(out, JSON.stringify(cov, null, 2) + '\n'); } catch { throw new Stop(`${out} に書けない。`, `${tmp} に書けるかを確かめてから、もう一度実行する。`); }
  console.log(cov['結論']);
} catch (e) { stopAndExit(e); }
