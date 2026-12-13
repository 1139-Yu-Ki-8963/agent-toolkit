#!/usr/bin/env node
// 目的: 一時フォルダのケースと求める件数の一覧とテストケースの表から、テスト観点の一覧の行(観点の番号、分類、何を疑うか、見る対象、使う技法、作ったケースの番号、当てない理由「なし」)と、使わなかった技法と理由の 11 行(使ったかと、使った技法の理由)を作り、テスト観点の一覧の元にする
// 引数: "<一時フォルダのパス>"
// 読むもの: <一時フォルダのパス>/ケースと求める件数の一覧.json、テストケースの表.json
// 書くもの: <一時フォルダのパス>/テスト観点の一覧の元.json。標準出力に 1 行。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は書いた。1 は結果のファイルを読めないか書けない。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { TECHS, FILES, Stop, readJson, stopAndExit } from './lib-plan.mjs';

export function makeViews(casesJson, tableJson) {
  const cases = [...(casesJson['ケース'] || [])].sort((a, b) => a['ケースの番号'] - b['ケースの番号']);
  const inTable = new Set((tableJson['テストケース'] || []).map((c) => c['番号']));
  const order = [];
  const byV = new Map();
  for (const c of cases) {
    const v = c['観点の番号'];
    if (!byV.has(v)) { byV.set(v, []); order.push(v); }
    byV.get(v).push(c);
  }
  // 観点の番号は「V-<数>」なので、数の順に並べる
  order.sort((a, b) => Number(String(a).slice(2)) - Number(String(b).slice(2)));
  const views = order.map((v) => {
    const own = byV.get(v);
    const first = own[0];
    const targets = [...new Set(own.flatMap((c) => c['対象の番号'] || []))];
    return {
      観点の番号: v,
      分類: first['分類'],
      何を疑うか: first['何を疑うか'],
      見る対象: targets,
      // 同じ観点のケースの使う技法が違うときは、番号の最も小さいケースの技法にする
      使う技法: first['使う技法'],
      作ったケースの番号: own.map((c) => c['ケースの番号']).filter((n) => inTable.has(n)),
      この観点を当てない理由: 'なし',
    };
  });
  const techs = TECHS.map((t) => {
    const used = views.filter((v) => v['使う技法'] === t);
    const targets = [...new Set(used.flatMap((v) => v['見る対象']))];
    return { 技法: t, 使ったか: used.length > 0 ? '使った' : '使わない', 理由: used.length > 0 && targets.length > 0 ? targets.join('、') : null };
  });
  return { テスト観点の一覧: views, 使わなかった技法と理由: techs };
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) {
  const [tmp] = process.argv.slice(2);
  if (!tmp) {
    console.error('引数が足りない。node scripts/make-views.mjs "<一時フォルダのパス>" の形で実行してください。');
    process.exit(2);
  }
  try {
    const out = makeViews(readJson(path.join(tmp, FILES.cases)), readJson(path.join(tmp, FILES.table)));
    const file = path.join(tmp, FILES.views);
    try { fs.writeFileSync(file, JSON.stringify(out, null, 2) + '\n'); } catch { throw new Stop(`${file} を書けない。`, '一時ファイルを置くフォルダ(環境変数 TMPDIR のフォルダ)に書けるかを確かめてから、もう一度実行する。'); }
    console.log(`テスト観点の一覧の元を書いた(観点 ${out['テスト観点の一覧'].length} 件)。`);
  } catch (e) { stopAndExit(e); }
}
