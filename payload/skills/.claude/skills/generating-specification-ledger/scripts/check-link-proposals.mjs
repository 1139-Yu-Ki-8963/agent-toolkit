#!/usr/bin/env node
// 目的: step 5-5 の実行者が書いた、案の組 1 つのつながりの案の JSON のうち、共通の確かめ(check-shape.mjs の形と、check-links.mjs の番号および根拠の引用がそのファイルのその行にあること)が確かめない範囲を確かめる。確かめる範囲は、組の番号、根拠のファイルと行が番号の指す組の記載の欄「場所」と同じであること、つながりの案の上流の引用と下流の引用が同じ語であること、案の重なり、1 つの下流に 5 件以上の上流が当たる案がないこと、下流の文が識別子(仕様の番号か文書の番号)で 5 件以上の上流を名指しているときは、その下流のつながりの案が名指した上流だけに当たること、欄「決まらない問い」が答え「決まらない」を持たないこと。--show を付けると、step 5-2 が一時フォルダの 組の記載/<組の番号>/組の記載.json に書くのと同じ、組の記載を標準出力に出す
// 引数: "<一時フォルダのパス>" <組の番号> か、"<一時フォルダのパス>" --show <組の番号>
// 読むもの: <一時フォルダのパス>/spec.db の proposal_group、仕様の表、run、<一時フォルダのパス>/つながりの案/<組の番号>.json(--show のときは読まない)
// 書くもの: 標準出力に「<組の番号>.json: 合う」の 1 行(--show のときは、組の記載の JSON)。外れたときは、標準エラーに「理由: 」(直す箇所の一覧)と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は合う(--show は組の記載を出した)。1 は外れる箇所があるか、JSON として読めないか、作業中の spec.db を開けない。2 は引数の誤りか、組の番号がないか、確かめる案のファイルがない。5 は node:sqlite を使えない。6 は欄「決まらない問い」が答え「決まらない」を持つ
import fs from 'node:fs';
import path from 'node:path';
import { DEFAULT_READING, LedgerError, guard, isMain, openWork } from './ledger-db.mjs';

const MAX_UP_PER_DOWN = 5;
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

const SPEC_TABLE = { 要件: 'requirement', 基本設計: 'basic_design', 詳細設計: 'detailed_design' };

// 識別子から上流の仕様の番号の一覧を引く表。1 回の実行の間は仕様の表が変わらないので、呼び出し側が memo を渡すと、組の数だけ仕様の全件を読み直さずに、工程ごとに 1 回だけ作る
function upstreamIds(db, upLayer, memo) {
  if (memo.has(upLayer)) return memo.get(upLayer);
  const ids = new Map();
  const add = (id, no) => { if (!id) return; if (!ids.has(id)) ids.set(id, []); ids.get(id).push(no); };
  // 同じ spec.db なら、名指しの上流をいつも同じ順で返すため、仕様の番号の順に並べる
  for (const u of db.prepare(`SELECT spec_no, doc_no FROM ${SPEC_TABLE[upLayer]} WHERE status = '有効' ORDER BY spec_no`).all()) { add(u.spec_no, u.spec_no); add(u.doc_no, u.spec_no); }
  memo.set(upLayer, ids);
  return ids;
}

// 下流の文が識別子で名指した上流。キーは下流のキー、値は { ups: 上流の仕様の番号の一覧, ids: 文に書かれた識別子の一覧, idOf: 上流ごとの識別子 }。名指しのない下流は持たない。識別子は、上流の工程の有効な仕様の番号か文書の番号で、下流が自分の文頭に持つ文書の番号は数えない。idOf は、上流の仕様の番号ごとの、その上流を指す最初の識別子
export function namedUpstreams(db, upLayer, downLayer, downs, memo = new Map()) {
  // 今の回の読み方を使うため、いちばん新しい回の行を先頭にする
  const runRow = db.prepare('SELECT reading_config FROM run ORDER BY run_id DESC LIMIT 1').get();
  const form = (runRow ? JSON.parse(runRow.reading_config).文書の番号の形 : null) ?? DEFAULT_READING.文書の番号の形;
  // 番号でつなぐ処理(link-by-number.mjs)と同じ切り出し方にする(前は英数字と「-」でつながらず、後ろは数字が続かない)
  const tokenRe = new RegExp(`(?<![A-Za-z0-9-])(?:REQ-[0-9]{4,}|BD-[0-9]{4,}|DD-[0-9]{5,}|${form})(?![0-9])`, 'g');
  const ids = upstreamIds(db, upLayer, memo);
  const own = SPEC_TABLE[downLayer] ? db.prepare(`SELECT doc_no FROM ${SPEC_TABLE[downLayer]} WHERE spec_no = ?`) : null;
  const out = new Map();
  for (const d of downs) {
    let text = String(d.text ?? '');
    const head = own?.get(d.key)?.doc_no;
    const at = head ? text.indexOf(head) : -1;
    if (at >= 0 && at <= 1) text = text.slice(at + head.length);
    // 同じ番号を 2 回書いた文の上流を 1 回だけ数え、仕様にない番号の形の語を名指しにしないため、重なりを除き、有効な番号だけを残す
    const hit = [...new Set(text.match(tokenRe) ?? [])].filter((t) => ids.has(t));
    // 名指しの上流の番号を、文の中の語の順によらず、毎回同じ並びにする。idOf は、同じ上流を指す識別子が 2 つ以上あるときに、文で最初のものを残すため、逆順にして渡す(fromEntries は、後の値で上書きする)
    if (hit.length > 0) out.set(d.key, { ups: [...new Set(hit.flatMap((t) => ids.get(t)))].sort(), ids: hit, idOf: Object.fromEntries([...hit].reverse().flatMap((t) => ids.get(t).map((no) => [no, t]))) });
  }
  return out;
}

export function loadGroup(db, no, memo) {
  // 組の記載を、組を作ったときの並びのまま返すため、行を入れた順に並べる
  const rows = db.prepare('SELECT pair, feature, up_layer, down_layer, side, item_key, place, text FROM proposal_group WHERE group_no = ? ORDER BY rowid').all(no);
  if (rows.length === 0) return null;
  const 名指し = namedUpstreams(db, rows[0].up_layer, rows[0].down_layer, rows.filter((r) => r.side === 'down').map((r) => ({ key: r.item_key, text: r.text })), memo);
  const up = rows.filter((r) => r.side === 'up').map((r) => ({ key: r.item_key, place: r.place, text: r.text }));
  const allDown = rows.filter((r) => r.side === 'down').map((r) => ({ key: r.item_key, place: r.place, text: r.text }));
  // 名指した上流が 1 件から 4 件の下流は、案が入力から一意に決まるので、実行者に渡さず、名指しの案にする。5 件以上は、番号だけでは上流を絞れないので、実行者が決める
  const fixed = (d) => 名指し.has(d.key) && 名指し.get(d.key).ups.length < MAX_UP_PER_DOWN;
  return {
    名指し,
    名指しの案: allDown.filter(fixed).flatMap((d) => up.filter((u) => 名指し.get(d.key).ups.includes(u.key)).map((u) => ({ up: u, down: d, id: 名指し.get(d.key).idOf[u.key] }))),
    組の番号: no, 機能: rows[0].feature, 上流の工程: rows[0].up_layer, 下流の工程: rows[0].down_layer,
    up,
    down: allDown.filter((d) => !fixed(d)),
  };
}

// 実行者が読む、組の記載(番号、場所、文と、番号のすべての一覧)。欄「番号の一覧」は、check-links.mjs が、上流と下流のどちらの番号でもよい欄を確かめるときに読む。名指しの案にした下流は持たない。step 5-2 が組ごとに一時フォルダへ書く
export const groupView = (no, group) => ({ 組の番号: no, 機能: group.機能, 上流の工程: group.上流の工程, 下流の工程: group.下流の工程, 上流の記載: group.up.map((x) => ({ 番号: x.key, 場所: x.place, 文: x.text })), 下流の記載: group.down.map((x) => ({ 番号: x.key, 場所: x.place, 文: x.text })), 番号の一覧: [...group.up, ...group.down].map((x) => x.key) });

// 欄「場所」(「<ファイルのパス> <行の番号> 行」の形)を、ファイルのパスと行の番号に分ける。分けられないときは null
const splitPlace = (place) => {
  // 案の根拠のファイルと行の欄と比べるため、欄「場所」の「<パス> <行> 行」を、ファイルのパスと行の番号に分ける
  const m = /^(.*) ([0-9]+) 行$/.exec(String(place));
  return m ? { file: m[1], line: Number(m[2]) } : null;
};

// 案の JSON の、スキル独自の外れた箇所の一覧を返す。0 件なら合う。欄の形(check-shape.mjs)と、番号が組の記載にあること、根拠の引用がそのファイルのその行にあること(check-links.mjs)は、この関数が確かめない。この関数が確かめるのは、組の番号、根拠のファイルと行が番号の指す組の記載の場所と同じこと、つながりの案の 2 つの引用が同じ語であること、案の重なり、1 つの下流に当たる上流の件数、問いの答えが「決まらない」でないこと
export function verifyProposals(data, group) {
  const errors = [];
  const need = (cond, msg) => { if (!cond) errors.push(msg); };
  if (!isObj(data)) return ['案が組でない'];
  need(String(data.組の番号) === String(group.組の番号), `欄「組の番号」が ${group.組の番号} でない`);
  // 問いの答えが「決まらない」のときは、欄「決まらない問い」に、番号と問いを書く(答えを直して確かめ直す対象でなく、手順を中止する対象)
  const arr = (name) => (Array.isArray(data[name]) ? data[name].filter(isObj) : []);
  arr('決まらない問い').forEach((p, i) => { if (p.答え === '決まらない') errors.push(`決まらない問い[${i}] の番号 ${p.番号} の${p.問い}が「決まらない」`); });
  const up = new Map(group.up.map((x) => [x.key, x]));
  const down = new Map(group.down.map((x) => [x.key, x]));
  // 根拠のファイルと行は、番号が指す組の記載の欄「場所」と同じ値とする
  const sameAsPlace = (at, item, no, file, line) => {
    const loc = item ? splitPlace(item.place) : null;
    if (loc) need(file === loc.file && line === loc.line, `${at} の根拠のファイルと行(${file} ${line} 行)が、番号 ${no} の組の記載の場所(${item.place})と違う`);
  };
  const perDown = new Map();
  const pairs = new Set();
  const named = group.名指し ?? new Map();
  arr('つながりの案').forEach((p, i) => {
    const at = `つながりの案[${i}]`;
    const n = named.get(p.下流の番号);
    if (n) need(n.ups.includes(p.上流の番号), `${at} の下流 ${p.下流の番号} の文は ${n.ids.join('、')} を名指している。名指した上流(${n.ups.join('、')})とだけつなぐ`);
    sameAsPlace(at, up.get(p.上流の番号), p.上流の番号, p.上流の根拠のファイル, p.上流の根拠の行);
    sameAsPlace(at, down.get(p.下流の番号), p.下流の番号, p.下流の根拠のファイル, p.下流の根拠の行);
    need(p.上流の根拠の引用 === p.下流の根拠の引用, `${at} の上流の根拠の引用と下流の根拠の引用が、同じ語でない`);
    need(!pairs.has(`${p.上流の番号}\u0000${p.下流の番号}`), `${at} が、同じ組の案と重なる`);
    pairs.add(`${p.上流の番号}\u0000${p.下流の番号}`);
    perDown.set(p.下流の番号, (perDown.get(p.下流の番号) ?? 0) + 1);
  });
  for (const [d, n] of perDown) need(n < MAX_UP_PER_DOWN, `下流 ${d} に ${n} 件の上流が当たる(${MAX_UP_PER_DOWN} 件以上の上流が当たる案は、当たらない)`);
  return errors;
}

// 5 件以上の上流を名指した下流のうち、実行者の案が 1 件もないものの案。下流が書いた識別子を文に持つ上流のうち、組の記載で先に並ぶ 1 件とつなぐ。形は「名指しの案」と同じ
export function namedFallback(data, group) {
  const has = new Set(data.つながりの案.map((p) => p.下流の番号));
  return group.down.filter((d) => group.名指し.has(d.key) && !has.has(d.key)).flatMap((d) => {
    const n = group.名指し.get(d.key);
    const idIn = (u) => n.ids.find((id) => String(u.text).includes(id));
    const up = group.up.find((u) => n.ups.includes(u.key) && idIn(u));
    return up ? [{ up, down: d, id: idIn(up) }] : [];
  });
}

function main() {
  const args = process.argv.slice(2);
  const show = args[1] === '--show';
  const ok = show ? args.length === 3 : args.length === 2;
  const no = Number(show ? args[2] : args[1]);
  if (!ok || !Number.isInteger(no)) {
    console.error('理由: 案を確かめるスクリプトの引数が、"<一時フォルダのパス>" と <組の番号>(か --show と <組の番号>)の形でない');
    console.error('ユーザーが次にすること: node "<SKILL.md があるフォルダ>/scripts/check-link-proposals.mjs" "<一時フォルダのパス>" [--show] <組の番号> の形で、もう一度実行する');
    process.exit(2);
  }
  const tmp = args[0];
  const db = openWork(tmp);
  const group = loadGroup(db, no);
  db.close();
  if (!group) {
    console.error(`理由: 組の番号 ${no} が、案の組の一覧にない`);
    console.error('ユーザーが次にすること: 案の組の一覧の組の番号で、もう一度実行する');
    process.exit(2);
  }
  if (show) {
    console.log(JSON.stringify(groupView(no, group)));
    return;
  }
  const file = path.join(tmp, 'つながりの案', `${no}.json`);
  if (!fs.existsSync(file)) throw new LedgerError(2, `${file} がない`, `step 5-5 で組 ${no} の案を ${file} に書いてから、もう一度実行する`);
  let data;
  try { data = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { throw new LedgerError(1, `${file} を JSON として読めない(${String(e.message).split('\n')[0]})`, '案を JSON の形で書き直してから、もう一度実行する'); }
  const errors = verifyProposals(data, group);
  // 結果に「決まらない」があるときは、直して確かめ直す対象でなく、その手順で中止する(終了コード 6)
  if (errors.some((e) => e.includes('「決まらない」'))) throw new LedgerError(6, `${file} が「決まらない」を持つ(${errors.join('、')})`, '組を分けるか、依頼の範囲を狭めてから、もう一度実行する');
  if (errors.length > 0) throw new LedgerError(1, `${file} が組の記載と合わない(${errors.join('、')})`, '外れた箇所を直せるときは、案を直してから、もう一度実行する。「決まらない」の値は、組を分けるか依頼の範囲を狭めてから、もう一度実行する');
  console.log(`${no}.json: 合う`);
}
if (isMain(import.meta.url)) guard(main);
