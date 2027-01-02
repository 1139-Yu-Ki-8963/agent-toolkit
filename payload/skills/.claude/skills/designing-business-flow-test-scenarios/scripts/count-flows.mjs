#!/usr/bin/env node
// 目的: 実行者が事実だけを書いた流れの表から、数えるかと数えない理由はテストの決めごとの値で、区分と種類は流れの欄の値で決める。流れの表の段階で、結合では、差戻しもできない操作の記載も無い承認する人、結合の種類に無い種類、きっかけか相手の無い処理と連携、始まる画面か操作か行き先の無い画面の流れ、承認の順の承認でない業務の手順と承認する人の欠け、承認する人が 1 人でない差戻しと、行の表の「承認の経路」「外部連携」の行で、どの流れの出典にも欄「流れにしない行」にも無いものと、承認のノードの表で「許可」の引戻し、取止め、否認、保留、代理で、流れの表に無いものを出し、総合では、総合の種類に無い種類と欄の不足を出す。総合で条件の表の行を出典に持つ流れは、決めごとにかかわらず数える。同じ流れの表と決めごとなら、何度実行しても同じ結果になる。
// 引数: "<一時フォルダのパス>" "<作業フォルダ>"
// 読むもの: <一時フォルダのパス>/流れの表.json(形は references/流れの表の形.schema.json)、<一時フォルダのパス>/置き場.json(工程、テストの決めごと、確定した置き場)、結合では <一時フォルダのパス>/束の一覧.json と、束の一覧にある束の 束-<部分の番号>-行の表.json と、承認のノードの表.json(このファイルだけは、なくてもよい)、出典のファイル
// 書くもの: <一時フォルダのパス>/数えた流れ.json(欄 数えた流れ、指摘)。標準出力に、件数と数えない流れの JSON を出す
// 終了コード: 0 は書けた。1 は流れの表に外れがある(全件を標準エラーに出す)。2 は引数の誤りか、読めないファイルがある
import スキル from '../../共通/scripts/スキル.js';
import fs from 'node:fs';
import { judgeSync, 字を替える } from '../../共通/scripts/shared/確かめる.mjs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runShape as checkShape } from '../../共通/scripts/shared/確かめる.mjs';
import { 止まる文 } from '../../共通/scripts/shared/止まる文.mjs';
import { 直接か } from '../../共通/scripts/shared/動作を選ぶ.mjs';


// 工程ごとの流れの種類のうち、例外にする種類(種類の全部は 決まり/まとめ.sql/流れの表の確かめ.sql が持つ)
const COMBINED_EXCEPTION = ['差戻し', '引戻し', '取止め', '否認', '保留', '代理', '一時保存', '失敗'];
const OVERALL_EXCEPTION = ['差戻し', '引戻し', '取止め', '否認', '保留', '失敗'];
const bounds = (r) => { const [a, b] = String(r).split('-').map(Number); return [a, b ?? a]; };

// 決まりの SQL を動かし、judgeSync の結果を返す。NUL と片方だけのサロゲートは SQL を通すと変わるので、材料に無い私用領域の字に替えて渡し、戻す
function judge(sql, name, material) {
  const { 替える, 戻す } = 字を替える(material);
  const sent = 替える(material);
  const rules = path.join(path.dirname(fileURLToPath(import.meta.url)), '決まり', sql);
  const out = judgeSync({ rules, inputs: { [name]: { 中身: sent } } });
  return 戻す(out);
}

// 流れの表と決めごとから、数えた流れを作る。heldByTable は、条件の表の行を出典に持つ流れを真にする関数で、真の流れは、決めごとにかかわらず数える
export function countFlows(flows, phase, rules, heldByTable = () => false) {
  const rule = Object.fromEntries(rules.map((r) => [r.決めごと, r.値]));
  // 結合の外部との連携は、処理と連携の相手ときっかけから決める
  const external = (f) => (phase === '結合'
    ? f.経路の種類 === '処理と連携' && (f.きっかけ === '時刻' || (f.相手 ?? []).some((x) => x !== '自分のシステム'))
    : Boolean(f.外部との連携));
  const kubun = (f) => (phase === '結合' ? (external(f) ? '外部結合' : '内部結合') : '');
  const signature = (f) => JSON.stringify([f.経路の種類, f.段.map((s) => s.名前), f.承認する人,
    f.操作する人, f.操作, f.きっかけ, f.相手, f.条件, f.始まる画面, f.行き先, f.止まる理由]);
  // 理由は、決まり/まとめ.sql/数える流れ.sql が決める
  const wanted = rule.シナリオの区分;
  const materials = flows.map((f) => ({ 番号: f.番号, 側: f.出どころ, 経路の種類: f.経路の種類, 申請: f.申請の種類, 段: f.段.map((s) => ({ 名前: s.名前, 種類: s.種類 })), 渡: f.渡すもの.length, 有: Boolean(f.例か決まりがある), 外部: external(f), 区分: kubun(f), 並び: signature(f), 相手: f.食い違い?.相手 ?? [], 持つ: Boolean(heldByTable(f)) }));
  const { 理由: reasons, 型の誤り } = judge('まとめ.sql/数える流れ.sql', '材料', { 工程: phase, 決め: rule, 区分の有: Boolean(wanted), 区分の型: typeof wanted, 流れ: materials }).出す物;
  // シナリオの区分が字でないときは、startsWith が無いので誤りにする(誤りにするかは SQL が決める)
  if (型の誤り) throw new TypeError('want.startsWith is not a function');
  return flows.map((f, i) => {
    const reason = reasons[i];
    const exception = phase === '結合'
      ? COMBINED_EXCEPTION.includes(f.経路の種類)
      : OVERALL_EXCEPTION.includes(f.経路の種類) || f.通常の扱い === false;
    return { 番号: f.番号, 流れ: f.流れ, 数える: !reason, 区分: kubun(f), 種類: exception ? '例外' : '主要', 理由: reason, 出典: f.出典, 出どころ: f.出どころ, シナリオ: '' };
  });
}

// 食い違いの 1 組ごとに、業務の資料への指摘を 1 件作る。どの組に作るかは、決まり/まとめ.sql/数える流れ.sql の出す物「指摘の組」が決める
function conflictFindings(flows) {
  const byNumber = new Map(flows.map((f) => [f.番号, f]));
  const out = [];
  const materials = flows.map((f) => ({ 番号: f.番号, 側: f.出どころ, 相手: f.食い違い?.相手 ?? [], 指: f.食い違い?.指摘 }));
  for (const [i, n] of judge('まとめ.sql/数える流れ.sql', '材料', { 流れ: materials }).出す物.指摘の組) {
    const f = flows[i];
    // 食い違いの組は、どちらの流れから見ても同じ key になるように、番号の小さい順に並べる
    const key = [f.番号, n].sort((a, b) => a - b).join('-');
    const other = byNumber.get(n);
    const main = f.出どころ === '業務の資料' ? f : other;
    const sub = main === f ? other : f;
    const src = main.出典[0];
    const item = f.食い違い.項目;
    out.push({ key: `食-${key}`, 種類: '矛盾', 場所: `${src.見出し || src.ファイル} の「${main.流れ}」`, ファイル: src.ファイル, 行: bounds(src.行の範囲)[0],
      問題: `${item}が、「${main.流れ}」(${main.出どころ})と「${sub.流れ}」(${sub.出どころ})で食い違う。`, 直し方の案: `${item}を、どちらかの資料に合わせて直す。`, 確かめる相手: '業務の資料を書いた人', 影響: `${item}の正しい期待結果が決まらない。` });
  }
  return out;
}

function main(args) {
  const die = (code, reason, next) => { process.stderr.write(`${止まる文(reason, next)}\n`); process.exit(code); };
  const [tmp, work] = args;
  // 読んだ結果で止めるかと、その文と終了コードは、決まり/まとめ.sql/数える止まり.sql が決める
  const stop = (material) => { const [bad] = judge('まとめ.sql/数える止まり.sql', '材料', material).問題; if (bad) die(bad.終了, bad.理由, bad.直し方); };
  if (args.length !== 2) die(2, '引数が、node count-flows.mjs <一時フォルダのパス> <作業フォルダ> の形でない', '引数をこの形にそろえて、もう一度実行する');
  const tablePath = path.join(tmp, '流れの表.json');
  const shape = checkShape(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'references', '流れの表の形.schema.json'), tablePath);
  stop({ 形: { code: shape.code, lines: shape.lines } });
  const table = JSON.parse(fs.readFileSync(tablePath, 'utf8'));
  let places;
  try { places = JSON.parse(fs.readFileSync(path.join(tmp, '置き場.json'), 'utf8')); } catch (e) { stop({ 読めない: { 種: '置き場', 名: '置き場.json', 文: e.message } }); }
  // テストケースで読む情報の置き場は読んでいないので、流れの出典にできない
  places.確定した置き場 = places.確定した置き場.filter((p) => !places.テストケースで読む情報?.includes(p.情報));
  const flows = table.流れ;
  let rows = [];
  let nodes = [];
  if (places.工程 === '結合') {
    const readJson = (name) => {
      try { return JSON.parse(fs.readFileSync(path.join(tmp, name), 'utf8')); } catch (e) { return stop({ 読めない: { 種: '束', 名: name, 文: e.message } }); }
    };
    const has = (name) => fs.existsSync(path.join(tmp, name));
    const bundles = readJson('束の一覧.json');
    rows = bundles.flatMap((b) => readJson(`束-${b.部分の番号}-行の表.json`).行 ?? []);
    if (has('承認のノードの表.json')) nodes = readJson('承認のノードの表.json').ノード ?? [];
  }
  let written = [];
  const findingsPath = path.join(tmp, '指摘.json');
  if (fs.existsSync(findingsPath)) {
    try { written = (JSON.parse(fs.readFileSync(findingsPath, 'utf8')).指摘 ?? []).filter((w) => w.種類 === '矛盾'); } catch (e) { stop({ 読めない: { 種: '指摘', 名: '指摘.json', 文: e.message } }); }
  }
  const rules = (name) => path.join(path.dirname(fileURLToPath(import.meta.url)), '決まり', name);
  // 総合だけ: 条件の表の行と、それを出典に持つ流れの番号
  const tableRows = places.工程 === '総合' ? judgeSync({ rules: rules('まとめ.sql/シナリオの決まり.sql'), inputs: { 対象: { 中身: { ...places, シナリオ: flows.map((f) => ({ 出典: f.出典 })) } }, 根: { 値: work } } }).出す物.条件の行 : [];
  const counted = countFlows(flows, places.工程, places.テストの決めごと, (f) => tableRows.some((row) => row.持つ.includes(flows.indexOf(f))));
  const [bad] = judgeSync({ rules: rules('まとめ.sql/流れの表の確かめ.sql'), inputs: { 表: { 中身: table }, 置き場: { 中身: places.確定した置き場 }, 行: { 中身: rows }, ノード: { 中身: nodes }, 矛盾: { 中身: written }, 条件の行: { 中身: tableRows },
    工程: { 値: places.工程 }, 作業: { 値: work }, 数える: { 値: String(counted.filter((c) => c.数える).length) } } }).問題;
  if (bad) die(bad.終了, bad.理由, bad.直し方);
  fs.writeFileSync(path.join(tmp, '数えた流れ.json'), JSON.stringify({ 確かめる範囲: table.確かめる範囲, 数えた流れ: counted, 指摘: conflictFindings(flows) }, null, 2) + '\n');
  process.stdout.write(JSON.stringify({ 流れ: counted.length, 数える: counted.filter((c) => c.数える).map((c) => ({ 番号: c.番号, 流れ: c.流れ, 区分: c.区分, 種類: c.種類 })), 数えない: counted.filter((c) => !c.数える).map((c) => ({ 番号: c.番号, 流れ: c.流れ, 理由: c.理由 })) }, null, 2) + '\n');
}

if (直接か(import.meta.url)) main(process.argv.slice(2));
