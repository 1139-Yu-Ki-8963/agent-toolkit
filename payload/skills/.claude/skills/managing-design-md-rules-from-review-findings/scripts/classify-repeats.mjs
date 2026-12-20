#!/usr/bin/env node
// 目的: 指摘の回の記録と書き戻しの記録から、単位ごとの回数と箇所数を数え、書き戻す、機械へ移す、剪定する、1 回だけ、変更なしの 5 つの状態に仕分けて、仕分け結果.json を書く。判断を頼む項目の閉じた選択肢も書く
// 引数: "<プロジェクトのフォルダ>" "<記録の置き場>" "<仕分け結果.json の書き先>" [--繰り返しの回数 <整数。既定 2>] [--剪定の回数 <整数。既定 3>]
// 読むもの: <記録の置き場>/指摘の回の記録.json、<記録の置き場>/書き戻しの記録.json(あるときだけ)、<プロジェクトのフォルダ>/DESIGN.md
// 書くもの: 仕分け結果.json の書き先。標準出力に、状態ごとの件数の JSON
// 終了コード: 0 は書いた。1 は入力の形の外れか、指摘の規則の番号が DESIGN.md にない。2 は引数の誤りか、読めないファイル
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { StopError, guardShape, main, parseArgs, parseDesignMd, readShaped, readText, writeJson } from './common.mjs';

const UI = 'checking-ui-against-design-md';
// 単位が DESIGN.md の規則の番号の形(Colors-01 など)かを見分ける。lint と axe-core と VRT の単位は、この形にならない
const RULE_UNIT = /^(Colors|Typography|Layout|Elevation|Shapes|Motion|Components|Accessibility)-[0-9]{2,}$/;
// 写し先のうち、lint の規則が DESIGN.md の値(トークン)から作られ、規則の文に依らないもの
const TOKEN_DRIVEN = new Set(['color', 'radius', 'spacing', 'font-size']);

const placeOf = (sources, anyScreen) => {
  const code = sources.has('lint') || sources.has(UI) || sources.has('axe-core');
  const screen = anyScreen || sources.has('axe-core') || sources.has('vrt');
  return code && screen ? 'コードと画面' : screen ? '画面' : 'コード';
};

export function classify({ runs, log, design, repeat = 2, prune = 3 }) {
  const byUnit = new Map();
  for (const run of runs) {
    for (const f of run.指摘) {
      if (!byUnit.has(f.単位)) byUnit.set(f.単位, []);
      byUnit.get(f.単位).push({ run, f });
    }
  }
  const rulesById = new Map(design.rules.map((r) => [r.見出し, r]));
  const units = [];
  for (const [unit, hits] of byUnit) {
    const runIds = [...new Set(hits.map((h) => h.run.回の識別))];
    const runOf = (id) => runs.find((r) => r.回の識別 === id);
    const dates = runIds.map((id) => runOf(id).日時).sort();
    const sources = new Set(hits.map((h) => h.run.出どころ));
    const existing = RULE_UNIT.test(unit) ? rulesById.get(unit) : undefined;
    const last = log.記録.filter((r) => r.単位 === unit).at(-1) ?? null;
    if (RULE_UNIT.test(unit) && (!existing || existing.消した) && last?.種類 !== '剪定した') {
      throw new StopError(1, `単位 ${unit} は規則の番号の形だが、DESIGN.md に生きた規則がない`, 'DESIGN.md を、指摘を出した版に戻すか、その回を記録から外す');
    }
    const laterRuns = (since) => runs.filter((r) => r.日時 > since);
    let state;
    let reason;
    if (!last) {
      state = runIds.length >= repeat ? '書き戻す' : '1 回だけ';
      reason = runIds.length >= repeat ? `別の回 ${runIds.length} 回に出た(基準 ${repeat} 回)` : `別の回 1 回にだけ出た(基準 ${repeat} 回)`;
    } else if (last.種類 === '書き戻した') {
      const again = laterRuns(last.回の日時).some((r) => r.指摘.some((f) => f.単位 === unit));
      const movable = sources.has(UI) && existing;
      if (again && movable) { state = '機械へ移す'; reason = `書き戻した回(${last.回の日時})より後の回にも出た`; } else if (again) { state = '変更なし'; reason = '書き戻したあとも出たが、出どころが機械の検査か、DESIGN.md の規則がないので、機械へ移す対象にならない'; } else { state = '変更なし'; reason = '書き戻した回より後の回に出ていない'; }
    } else if (last.種類 === '移した') {
      const uiLater = laterRuns(last.回の日時).filter((r) => r.出どころ === UI);
      const appears = uiLater.some((r) => r.指摘.some((f) => f.単位 === unit));
      if (uiLater.length >= prune && !appears && TOKEN_DRIVEN.has(last.写し先) && last.移した先 === 'lint') { state = '剪定する'; reason = `移した回より後の ${uiLater.length} 回で出ていない(基準 ${prune} 回)`; } else if (uiLater.length >= prune && !appears) { state = '変更なし'; reason = '写し先が inline-style なので、規則を消すと lint の規則も消える'; } else { state = '変更なし'; reason = appears ? '移したあとも出ている' : `移した回より後の回が ${uiLater.length} 回で、基準 ${prune} 回に足りない`; }
    } else {
      const again = laterRuns(last.回の日時).some((r) => r.指摘.some((f) => f.単位 === unit));
      state = again ? '書き戻す' : '変更なし';
      reason = again ? '剪定したあとに、また出た' : '剪定したあとに出ていない';
    }
    const newest = [...hits].sort((a, b) => (a.run.日時 < b.run.日時 ? 1 : -1))[0];
    const weight = hits.some((h) => h.f.重さ === '直す') ? '直す' : 'できれば直す';
    units.push({
      単位: unit, 出どころ: [...sources].sort(), 規則の文: hits[0].f.規則の文, 回数: runIds.length, 箇所数: new Set(hits.map((h) => h.f.識別)).size,
      回の識別: runIds, 最初の回: runIds.find((id) => runOf(id).日時 === dates[0]), 最後の回: runIds.find((id) => runOf(id).日時 === dates.at(-1)),
      状態: state, 状態の理由: reason, 既にある規則の番号: existing ? unit : null, 重さ: weight,
      確かめる場所: placeOf(sources, hits.some((h) => h.f.画面の指摘)),
      違反の例: { ファイル: newest.f.ファイル, 行: newest.f.行, 引用: newest.f.引用 },
      書き戻しの記録の最新の件: last ? { 種類: last.種類, 回の識別: last.回の識別, 規則の番号: last.規則の番号, 写し先: last.写し先, 移した先: last.移した先 } : null,
    });
  }
  // 剪定の単位は、指摘が 0 件のため、指摘の回の記録に現れない。書き戻しの記録の最新の件が「移した」の単位を足す
  for (const unit of new Set(log.記録.map((r) => r.単位))) {
    if (byUnit.has(unit)) continue;
    const last = log.記録.filter((r) => r.単位 === unit).at(-1);
    if (last.種類 !== '移した') continue;
    const uiLater = runs.filter((r) => r.日時 > last.回の日時 && r.出どころ === UI);
    const rule = last.規則の番号 ? design.rules.find((r) => r.見出し === last.規則の番号) : null;
    const prunable = uiLater.length >= prune && TOKEN_DRIVEN.has(last.写し先) && last.移した先 === 'lint' && rule && !rule.消した;
    const first = last.回の識別;
    units.push({
      単位: unit, 出どころ: [UI], 規則の文: rule?.規則の文 ?? unit, 回数: 1, 箇所数: 1, 回の識別: [first], 最初の回: first, 最後の回: first,
      状態: prunable ? '剪定する' : '変更なし',
      状態の理由: prunable ? `移した回より後の ${uiLater.length} 回で出ていない(基準 ${prune} 回)` : `移した回より後の回が ${uiLater.length} 回で、基準 ${prune} 回に足りないか、剪定できない写し先`,
      既にある規則の番号: rule && !rule.消した ? rule.見出し : null, 重さ: '直す', 確かめる場所: 'コード', 違反の例: { ファイル: null, 行: null, 引用: null },
      書き戻しの記録の最新の件: { 種類: last.種類, 回の識別: last.回の識別, 規則の番号: last.規則の番号, 写し先: last.写し先, 移した先: last.移した先 },
    });
  }
  // 単位の名前の順に並べ、同じ入力から同じ並びの仕分け結果にする
  units.sort((a, b) => (a.単位 < b.単位 ? -1 : 1));
  return {
    基準: { 繰り返しの回数: repeat, 剪定の回数: prune }, 単位: units,
    規則の候補: design.rules.filter((r) => !r.消した).map((r) => r.見出し), トークンの候補: design.tokens,
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main(() => {
    const { positional, named } = parseArgs(process.argv.slice(2));
    if (positional.length !== 3) throw new StopError(2, '引数が足りない', 'node classify-repeats.mjs "<プロジェクトのフォルダ>" "<記録の置き場>" "<仕分け結果.json の書き先>" の形で実行する');
    const [projectDir, recordDir, out] = positional.map((p) => path.resolve(p));
    const num = (name, def) => { const v = named[name]?.[0]; if (v === undefined) return def; if (!/^[1-9][0-9]*$/.test(v)) throw new StopError(2, `--${name} の値 ${v} が正の整数でない`, '正の整数を渡す'); return Number(v); };
    const runPath = path.join(recordDir, '指摘の回の記録.json');
    const logPath = path.join(recordDir, '書き戻しの記録.json');
    const runs = readShaped('指摘の回の記録', runPath, '指摘の回の記録').回;
    const log = fs.existsSync(logPath) ? readShaped('書き戻しの記録', logPath, '書き戻しの記録') : { 記録: [] };
    const designText = readText(path.join(projectDir, 'DESIGN.md'), 'DESIGN.md');
    const result = classify({ runs, log, design: parseDesignMd(designText), repeat: num('繰り返しの回数', 2), prune: num('剪定の回数', 3) });
    writeJson(out, result);
    guardShape('仕分け結果', out);
    const counts = {};
    for (const u of result.単位) counts[u.状態] = (counts[u.状態] ?? 0) + 1;
    console.log(JSON.stringify(counts));
  });
}
