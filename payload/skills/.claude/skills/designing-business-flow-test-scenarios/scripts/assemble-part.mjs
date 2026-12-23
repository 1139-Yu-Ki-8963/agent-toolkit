#!/usr/bin/env node
// 目的: 置き場、行の表、シナリオの案などの JSON を、write-scenarios-json.js が読む部分の JSON 1 つに束ねる。部分の番号が 1 のときは 置き場.json から、束の番号のときは、その束の行の下書きと行の表から、束のあとの番号のときは、数えた流れ、シナリオの案、覆うべきもの、指摘から作る。束のあとの部分は、シナリオの案と数える流れが 1 対 1 で合うことを確かめ、欄 種類、区分、出典の区分を、数えた流れから入れる。
// 引数: "<一時フォルダのパス>" "<部分の番号(1 以上の整数)>"
// 読むもの: references/部分の形.schema.json、部分の番号が 1 のときは <一時フォルダのパス>/置き場.json、束の番号のときは 束-<番号>-行の下書き.json と 束-<番号>-行の表.json、束のあとの番号のときは 数えた流れ.json、シナリオの案.json、覆うべきもの.json、指摘.json(なくてもよい)
// 書くもの: <一時フォルダのパス>/シナリオの部分-<部分の番号>.json(書いた直後に、形のファイルで確かめる)。標準出力に、書いたパスを 1 行出す
// 終了コード: 0 は書けた。1 は読めないか、シナリオの案が数えた流れと合わないか、覆うか足りない箇所の対象が覆うべきものの key にないか、書いた JSON が形のファイルに合わない。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { run as checkShape } from './check-shape.mjs';

const die = (code, reason, next) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`); process.exit(code); };
const [dir, nStr] = process.argv.slice(2);
const n = Number(nStr);
if (process.argv.length !== 4 || !dir || !Number.isInteger(n) || n < 1) die(2, '引数が、node assemble-part.mjs <一時フォルダのパス> <部分の番号> の形でない', '引数をこの形にそろえて、もう一度実行する');
const read = (name) => { try { return JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8')); } catch (e) { return die(1, `${name} を JSON として読めない(${e.code || e.message})`, '前の step の結果の JSON があるかを確かめてから、もう一度実行する'); } };
let part;
if (n === 1) {
  const p = read('置き場.json');
  part = {
    入力の定義: p.入力の定義,
    パスの中の値: p.パスの中の値,
    確定した置き場: p.確定した置き場,
    テストの決めごと: p.テストの決めごと,
    見つからない資料: p.見つからない資料,
    読んだ範囲: { ファイル: p.読んだファイル, 候補: [] },
    // 確定した置き場の見出しは、テストケースで読む情報のものを除いて読む範囲なので、分け方は「範囲」になる
    見出しの分け方: p.確定した置き場.filter((c) => !p.テストケースで読む情報?.includes(c.情報)).map((c) => ({ ファイル: c.ファイル, 見出し: c.見出し || '(見出しの前)', 行の範囲: c.行の範囲, 分け方: '範囲', 決め手になった文: `入力の定義の「${c.情報}」の置き場` }))
      .filter((r, i, all) => all.findIndex((x) => x.ファイル === r.ファイル && x.行の範囲 === r.行の範囲) === i),
    情報の項目の対応: p.情報の項目の対応,
    情報の項目の指摘: p.情報の項目の指摘,
  };
} else if (fs.existsSync(path.join(dir, `束-${n}-行の下書き.json`))) {
  // 束の部分。読んだファイルは下書きから、行の表は確かめに合った表から取る
  const draft = read(`束-${n}-行の下書き.json`);
  const table = read(`束-${n}-行の表.json`);
  const rows = table['行'].map((r) => ({ ファイル: r['ファイル'], 行番号: r['行番号'], 原文: r['原文'], 分類: r['分類'] }));
  part = { 読んだ範囲: { ファイル: draft['ファイル'], 候補: [], 行の表: rows } };
} else {
  // まとめの部分(全部の束のあとに 1 つ)
  const sc = read('シナリオの案.json');
  const counted = read('数えた流れ.json');
  const flows = new Map(counted['数えた流れ'].map((f) => [f['番号'], f]));
  const off = [];
  const taken = new Set();
  for (const s of sc['シナリオ']) {
    const f = flows.get(s['流れの番号']);
    if (!f) off.push(`シナリオ ${s['名前']} の流れの番号 ${s['流れの番号']} が、数えた流れに無い`);
    else if (!f['数える']) off.push(`シナリオ ${s['名前']} は、数えない流れ ${f['番号']}(${f['流れ']}: ${f['理由']})を指す`);
    else if (taken.has(f['番号'])) off.push(`流れ ${f['番号']}(${f['流れ']})を指すシナリオが 2 件以上ある`);
    else taken.add(f['番号']);
  }
  for (const f of flows.values()) if (f['数える'] && !taken.has(f['番号'])) off.push(`数える流れ ${f['番号']}(${f['流れ']})のシナリオが無い`);
  if (off.length > 0) die(1, `シナリオの案が、数えた流れと 1 対 1 で合わない(${off.join(' / ')})`, 'シナリオの案.json を、数える流れ 1 件につき 1 件に直してから、もう一度実行する');
  const scenarios = sc['シナリオ'].map((s) => {
    const f = flows.get(s['流れの番号']);
    // 流れの出典は、シナリオの出典にも持たせる(流れの表で持った条件の表の行が、シナリオで落ちないようにする)
    const same = (a, b) => a['ファイル'] === b['ファイル'] && a['行の範囲'] === b['行の範囲'];
    const source = [...s['出典'], ...f['出典'].filter((x) => !s['出典'].some((y) => same(x, y)))];
    return { ...s, 出典: source, 種類: f['種類'], ...(f['区分'] ? { 区分: f['区分'] } : {}), 出典の区分: f['出どころ'] };
  });
  const cov = read('覆うべきもの.json');
  const findings = [...(fs.existsSync(path.join(dir, '指摘.json')) ? read('指摘.json')['指摘'] || [] : []), ...(counted['指摘'] || [])];
  const keys = new Set(cov['覆うべきもの'].map((r) => r['key']));
  const bad = [];
  for (const s of sc['シナリオ']) for (const k of s['覆う']) if (!keys.has(k)) bad.push(`シナリオ ${s['名前']} の覆う: ${k}`);
  for (const r of (cov['足りない箇所'] || [])) if (!keys.has(r['対象'])) bad.push(`足りない箇所の対象: ${r['対象']}`);
  if (bad.length > 0) die(1, `覆うべきものの key にない key がある(${bad.join(' / ')})`, 'シナリオの案.json か 覆うべきもの.json の key をそろえて直してから、もう一度実行する');
  part = { 確かめる範囲: counted['確かめる範囲'], 数えた流れ: counted['数えた流れ'].map(({ 出どころ, シナリオ, ...rest }) => rest), 覆うべきもの: cov['覆うべきもの'], シナリオ: scenarios, 仮に決めた点: sc['仮に決めた点'] || [], 足りない箇所: cov['足りない箇所'] || [], 指摘: findings };
}
const out = path.join(dir, `シナリオの部分-${n}.json`);
fs.writeFileSync(out, JSON.stringify(part, null, 2) + '\n');
const shape = checkShape(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'references', '部分の形.schema.json'), out);
if (shape.code !== 0) die(shape.code === 2 ? 2 : 1, `書いた ${out} が形のファイル 部分の形.schema.json に合わない\n${shape.lines.join('\n')}`, '結果の JSON の外れの欄を直してから、もう一度実行する');
process.stdout.write(`${out}\n`);
