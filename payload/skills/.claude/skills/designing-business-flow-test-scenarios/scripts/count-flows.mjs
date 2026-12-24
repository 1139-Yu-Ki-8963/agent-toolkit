#!/usr/bin/env node
// 目的: 実行者が事実だけを書いた流れの表から、テストの決めごとの値で、数えるか、区分、種類、数えない理由を決める。同じ流れの表と決めごとなら、何度実行しても同じ結果になる。
// 引数: "<一時フォルダのパス>" "<作業フォルダ>"
// 読むもの: <一時フォルダのパス>/流れの表.json(形は references/流れの表の形.schema.json)、<一時フォルダのパス>/置き場.json(工程、テストの決めごと、確定した置き場)、出典のファイル
// 書くもの: <一時フォルダのパス>/数えた流れ.json(欄 数えた流れ、指摘)。標準出力に、件数と数えない流れの JSON を出す
// 終了コード: 0 は書けた。1 は流れの表に外れがある(全件を標準エラーに出す)。2 は引数の誤りか、読めないファイルがある
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { run as checkShape } from './check-shape.mjs';

const { conditionRows, unheldRows } = createRequire(import.meta.url)('./check-scenarios.js');

const EXCEPTION = ['差戻し', '引戻し', '取止め', '否認', '保留', '失敗'];
const bounds = (r) => { const [a, b] = String(r).split('-').map(Number); return [a, b ?? a]; };

// 出典が、確定した置き場の行の範囲の中にあるか
export function insidePlaces(src, places, work) {
  const [a, b] = bounds(src.行の範囲);
  return places.some((p) => {
    const [pa, pb] = bounds(p.行の範囲);
    return path.resolve(work, p.ファイル) === path.resolve(work, src.ファイル) && pa <= a && b <= pb;
  });
}

// 流れの表と決めごとから、数えた流れを作る。heldByTable は、条件の表の行を出典に持つ流れを真にする関数で、真の流れは、決めごとにかかわらず数える
export function countFlows(flows, phase, rules, heldByTable = () => false) {
  const rule = Object.fromEntries(rules.map((r) => [r.決めごと, r.値]));
  const byNumber = new Map(flows.map((f) => [f.番号, f]));
  const conflicts = new Map(flows.map((f) => [f.番号, new Set(f.食い違い?.相手 ?? [])]));
  for (const f of flows) for (const n of f.食い違い?.相手 ?? []) conflicts.get(n)?.add(f.番号);
  const kubun = (f) => (phase === '結合' ? (f.外部との連携 ? '外部結合' : '内部結合') : '');
  const signature = (f) => JSON.stringify([f.経路の種類, f.段.map((s) => s.名前), f.承認する人]);
  const inBusiness = new Set(flows.filter((f) => f.出どころ === '業務の資料').map((f) => f.申請の種類).filter(Boolean));
  const seen = new Set(flows.filter((f) => f.出どころ === '業務の資料').map(signature));
  const not = (name, what) => `決めごと「${name}」が「${rule[name]}」: ${what}`;
  const reasonOf = (f) => (heldByTable(f) ? '' : reasonOfRules(f));
  const reasonOfRules = (f) => {
    const want = rule.シナリオの区分;
    if (phase === '結合' && want && want !== '内部結合と外部結合' && !want.startsWith(kubun(f))) return not('シナリオの区分', `${kubun(f)}の流れ`);
    if (rule.資料どうしが食い違う所 === '業務の資料の側だけ' && f.出どころ === '詳細設計' && [...conflicts.get(f.番号)].some((n) => byNumber.get(n)?.出どころ === '業務の資料' && reasons.get(n) === '')) return not('資料どうしが食い違う所', '詳細設計の側の流れ');
    if (rule.資料に例も決まりも無い流れ === 'シナリオにしない' && !f.例か決まりがある) return not('資料に例も決まりも無い流れ', '資料に例も決まりも無い');
    if (f.経路の種類 === '失敗') {
      if (rule.次の段へ何も渡らない失敗 === 'シナリオにしない' && f.渡すもの.length === 0) return not('次の段へ何も渡らない失敗', '次の段へ何も渡らない');
    } else if (rule['1 つの画面の中だけで終わる操作'] === 'シナリオにしない' && !f.外部との連携 && f.渡すもの.length === 0
      && f.段.every((s) => s.種類 === '画面') && new Set(f.段.map((s) => s.名前)).size === 1) return not('1 つの画面の中だけで終わる操作', `${f.段[0].名前} の中だけで終わる`);
    const only = rule.詳細設計にだけある申請の種類;
    if (only && f.出どころ === '詳細設計' && f.申請の種類 && !inBusiness.has(f.申請の種類)) {
      if (only === '数えない') return not('詳細設計にだけある申請の種類', `申請の種類「${f.申請の種類}」`);
      if (only === '段の並びか承認する人が違うときだけ数える' && seen.has(signature(f))) return not('詳細設計にだけある申請の種類', `申請の種類「${f.申請の種類}」は、段の並びも承認する人もほかの流れと同じ`);
    }
    return '';
  };
  // 業務の資料の側を先に決める。詳細設計の側は、食い違う業務の資料の側を数えるときだけ落とす(両方が 0 本にならないようにする)
  const reasons = new Map();
  for (const f of [...flows.filter((x) => x.出どころ === '業務の資料'), ...flows.filter((x) => x.出どころ !== '業務の資料')]) {
    reasons.set(f.番号, reasonOf(f));
    if (!reasons.get(f.番号)) seen.add(signature(f));
  }
  return flows.map((f) => {
    const reason = reasons.get(f.番号);
    const exception = EXCEPTION.includes(f.経路の種類) || f.通常の扱い === false;
    return { 番号: f.番号, 流れ: f.流れ, 数える: !reason, 区分: kubun(f), 種類: exception ? '例外' : '主要', 理由: reason, 出典: f.出典, 出どころ: f.出どころ, シナリオ: '' };
  });
}

// この組の食い違いを指す指摘の key。流れ自身の欄を先に使い、相手の欄は、相手がこの流れを食い違いの相手に挙げるときだけ使う
const pointedKey = (f, other) => f.食い違い.指摘 ?? (other?.食い違い?.相手.includes(f.番号) ? other.食い違い.指摘 : undefined);

// 食い違いの 1 組ごとに、業務の資料への指摘を 1 件作る。同じ食い違いの指摘が指摘.json にあると、欄 食い違い.指摘 がその key を指すときだけ、作らない
function conflictFindings(flows) {
  const byNumber = new Map(flows.map((f) => [f.番号, f]));
  const done = new Set();
  const out = [];
  for (const f of flows) for (const n of f.食い違い?.相手 ?? []) {
    const key = [f.番号, n].sort((a, b) => a - b).join('-');
    const other = byNumber.get(n);
    if (done.has(key) || !other) continue;
    done.add(key);
    const main = f.出どころ === '業務の資料' ? f : other;
    const sub = main === f ? other : f;
    const src = main.出典[0];
    if (pointedKey(f, other)) continue;
    const item = f.食い違い.項目;
    out.push({ key: `食-${key}`, 種類: '矛盾', 場所: `${src.見出し || src.ファイル} の「${main.流れ}」`, ファイル: src.ファイル, 行: bounds(src.行の範囲)[0],
      問題: `${item}が、「${main.流れ}」(${main.出どころ})と「${sub.流れ}」(${sub.出どころ})で食い違う。`, 直し方の案: `${item}を、どちらかの資料に合わせて直す。`, 確かめる相手: '業務の資料を書いた人', 影響: `${item}の正しい期待結果が決まらない。` });
  }
  return out;
}

function main(args) {
  const die = (code, reason, next) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`); process.exit(code); };
  const [tmp, work] = args;
  if (args.length !== 2) die(2, '引数が、node count-flows.mjs <一時フォルダのパス> <作業フォルダ> の形でない', '引数をこの形にそろえて、もう一度実行する');
  const tablePath = path.join(tmp, '流れの表.json');
  const shape = checkShape(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'references', '流れの表の形.schema.json'), tablePath);
  if (shape.code !== 0) die(shape.code === 2 ? 2 : 1, `流れの表.json が形のファイル 流れの表の形.schema.json に合わない\n${shape.lines.join('\n')}`, '外れの行の欄を直してから、もう一度実行する');
  const table = JSON.parse(fs.readFileSync(tablePath, 'utf8'));
  let places;
  try { places = JSON.parse(fs.readFileSync(path.join(tmp, '置き場.json'), 'utf8')); } catch (e) { die(2, `置き場.json を読めない(${e.message})`, '読む範囲を確定する step を実行してから、もう一度実行する'); }
  // テストケースで読む情報の置き場は読んでいないので、流れの出典にできない
  places.確定した置き場 = places.確定した置き場.filter((p) => !places.テストケースで読む情報?.includes(p.情報));
  const errors = [];
  const flows = table.流れ;
  const numbers = new Set();
  for (const f of flows) {
    const at = `流れ ${f.番号}(${f.流れ})`;
    if (numbers.has(f.番号)) errors.push(`${at}: 番号が重複している`);
    numbers.add(f.番号);
    if (f.経路の種類 === '外部連携' && !f.外部との連携) errors.push(`${at}: 経路の種類が外部連携なのに、外部との連携が false である`);
    for (const s of f.出典) if (!insidePlaces(s, places.確定した置き場, work)) errors.push(`${at}: 出典 ${s.ファイル} ${s.行の範囲} 行が、確定した置き場の外である`);
    const sides = new Set(f.出典.flatMap((s) => places.確定した置き場.filter((p) => insidePlaces(s, [p], work)).map((p) => p.種類)));
    if (sides.size && !sides.has(f.出どころ)) errors.push(`${at}: 出どころが「${f.出どころ}」なのに、出典に${f.出どころ}の置き場の行が無い`);
  }
  for (const f of flows) {
    for (const n of f.食い違い?.相手 ?? []) if (n === f.番号 || !numbers.has(n)) errors.push(`流れ ${f.番号}: 食い違いの相手 ${n} が、ほかの流れの番号でない`);
    if (f.食い違い && f.食い違い.相手.length && !f.食い違い.項目) errors.push(`流れ ${f.番号}: 食い違いの項目が空である`);
  }
  let written = [];
  const findingsPath = path.join(tmp, '指摘.json');
  if (fs.existsSync(findingsPath)) {
    try { written = (JSON.parse(fs.readFileSync(findingsPath, 'utf8')).指摘 ?? []).filter((w) => w.種類 === '矛盾'); } catch (e) { die(2, `指摘.json を読めない(${e.message})`, '指摘.json を書き直してから、もう一度実行する'); }
  }
  for (const f of flows) {
    if (!f.食い違い?.相手.length) continue;
    if (f.食い違い.指摘 && !written.some((w) => w.key === f.食い違い.指摘)) errors.push(`流れ ${f.番号}: 食い違いの指摘 ${f.食い違い.指摘} が、指摘.json の矛盾の指摘に無い`);
    else if (written.length && f.食い違い.相手.some((n) => pointedKey(f, flows.find((x) => x.番号 === n)) === undefined)) errors.push(`流れ ${f.番号}: 指摘.json に矛盾の指摘があるので、食い違いの欄 指摘 を書く(同じ食い違いの指摘があればその key、なければ "")`);
  }
  // 総合は、条件の表の行を、どれかの流れの出典に持たせる(シナリオを書く前に、流れの表を直せるようにする)
  if (places.工程 === '総合') {
    const rows = conditionRows(places, work, () => {});
    for (const row of unheldRows(rows, flows.flatMap((f) => f.出典), work)) errors.push(`${row.at}: 条件の表の行(条件「${row.name}」の値「${row.value}」)を出典に持つ流れが無い(その 1 行だけを指す行の範囲を、流れの出典に入れる)`);
  }
  if (errors.length) die(1, `流れの表に外れが ${errors.length} 件ある\n${errors.join('\n')}`, '外れの行を直してから、もう一度実行する');
  const tableRows = places.工程 === '総合' ? conditionRows(places, work, () => {}) : [];
  const heldByTable = (f) => tableRows.some((row) => !unheldRows(tableRows, f.出典, work).includes(row));
  const counted = countFlows(flows, places.工程, places.テストの決めごと, heldByTable);
  if (!counted.some((c) => c.数える)) die(1, '数える流れが 0 件である', '流れの表とテストの決めごとを確かめてから、もう一度実行する');
  fs.writeFileSync(path.join(tmp, '数えた流れ.json'), JSON.stringify({ 確かめる範囲: table.確かめる範囲, 数えた流れ: counted, 指摘: conflictFindings(flows) }, null, 2) + '\n');
  process.stdout.write(JSON.stringify({ 流れ: counted.length, 数える: counted.filter((c) => c.数える).map((c) => ({ 番号: c.番号, 流れ: c.流れ, 区分: c.区分, 種類: c.種類 })), 数えない: counted.filter((c) => !c.数える).map((c) => ({ 番号: c.番号, 流れ: c.流れ, 理由: c.理由 })) }, null, 2) + '\n');
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) main(process.argv.slice(2));
