#!/usr/bin/env node
// 目的: ファイルと DB のアカウントを ID でまとめ、無効の行とユーザーが除いた行(exclude が「はい」)を除き、ROLE と <名前> を付けた集めたアカウントの一覧を書く。DB を読まなかったときは、その理由と直し方を一覧に入れる。
// 引数: "<一時フォルダのパス>" [--at "<集めた日時>"](--at がないときは、今の日時を YYYY-MM-DD HH:MM で入れる)
// 読むもの: <一時フォルダのパス>/集めたアカウントの結果.json、<一時フォルダのパス>/DB の利用者の行.json(あるときだけ)
// 書くもの: <一時フォルダのパス>/集めたアカウントの一覧.json(標準出力に件数と、DB を読まなかった理由を出す)
// 終了コード: 0 は書いた。1 はまとめたアカウントが 0 件か、active が「有効」「無効」のどちらでもない件がある。2 は呼び出しの誤りか、JSON を読めない
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { DB_NOT_READ } from './check-collected-accounts.mjs';

const listOf = (v) => (v === null || v === undefined || v === '' ? [] : Array.isArray(v) ? v.map(String) : [String(v)]);
// 文字の並びをコードポイントの順で比べる(2 回流したときに同じ並びにするため)
const byText = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

// 権限と所属の組を作る。配列が同じ長さなら順に組にし、ほかは全部の組み合わせにする。権限がないときは、所属だけの組にする
export function pairsOf(permission, belong) {
  const perms = listOf(permission);
  const belongs = listOf(belong);
  if (perms.length === 0) return belongs.map((b) => [b, null]);
  if (belongs.length === 0) return perms.map((p) => [null, p]);
  if (perms.length > 1 && perms.length === belongs.length) return perms.map((p, i) => [belongs[i], p]);
  return belongs.flatMap((b) => perms.map((p) => [b, p]));
}

// ROLE は、組ごとの「<所属>の<権限>」(所属がないときは権限だけ、権限がないときは所属だけ)を、重ねずに読点で並べたもの
export const roleOf = (pairs) => [...new Set(pairs.map(([b, p]) => (b && p ? `${b}の${p}` : p || b)))].join('、');

// <名前> は、ID を英大文字にし、英数字でない字を _ にしたもの。重なるときは末尾に _2 から番号を足す
export function namesOf(ids) {
  const used = new Map();
  return ids.map((id) => {
    const base = id.toUpperCase().replace(/[^A-Z0-9]/g, '_');
    const n = (used.get(base) || 0) + 1;
    used.set(base, n);
    return n === 1 ? base : `${base}_${n}`;
  });
}

const nowText = () => {
  const d = new Date();
  const p = (x) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
};

export function mergeAccounts(result, dbRows, collectedAt) {
  const errors = [];
  const byId = new Map();
  const inactive = new Set();
  const add = (id, pairs, assignments, evidence) => {
    const e = byId.get(id) || { id, pairs: [], assignments: [], evidence: [] };
    e.pairs.push(...pairs);
    e.assignments.push(...assignments);
    e.evidence.push(...evidence);
    byId.set(id, e);
  };
  for (const a of result.accounts || []) {
    if (a.active === '無効' || a.exclude === 'はい') { inactive.add(String(a.id)); continue; }
    if (a.active !== '有効') { errors.push(`ID ${a.id} の active が「${a.active}」で、「有効」「無効」のどちらでもない。check-collected-accounts.mjs の確かめを通してから、もう一度実行してください。`); continue; }
    add(String(a.id), pairsOf(a.permission, a.belong), listOf(a.assignments), a.evidence || []);
  }
  for (const r of dbRows?.rows || []) add(String(r.id), pairsOf(r.permission, r.belong), listOf(r.assignments), r.evidence || []);
  // どれかの出どころで無効か削除済みかロックのアカウントと、ユーザーが除いたアカウントは、ほかの出どころにあっても除く
  for (const id of inactive) byId.delete(id);
  const ids = [...byId.keys()].sort(byText);
  const names = namesOf(ids);
  const accounts = ids.map((id, i) => {
    const e = byId.get(id);
    return {
      name: names[i],
      id,
      role: roleOf(e.pairs),
      belong: [...new Set(e.pairs.map(([b]) => b).filter(Boolean))].join('、'),
      assignments: [...new Set(e.assignments)],
      evidence: e.evidence,
    };
  });
  const files = [...new Set((result.accounts || []).flatMap((a) => (a.evidence || []).map((x) => x.path)).filter(Boolean))].sort(byText);
  // DB を読まなかった理由は、step 3-9 の結果(利用者の表が決まらない)か、step 3-13 の行(上限を超え、条件がない)のどちらかから取る
  const dbNotRead = result.dbNotRead
    ? { reason: result.dbNotRead, fix: DB_NOT_READ[result.dbNotRead] || '' }
    : dbRows?.notRead ? { reason: dbRows.notRead.reason, fix: dbRows.notRead.fix } : null;
  const query = dbNotRead ? null : dbRows?.query || null;
  return { errors, list: { count: accounts.length, collectedAt, scope: { files, query, dbNotRead }, accounts } };
}

function main(args) {
  let at = null;
  const rest = [];
  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === '--at') { at = args[i + 1]; i += 1; } else rest.push(args[i]);
  }
  const [tmp, ...extra] = rest;
  if (!tmp || extra.length > 0 || at === undefined) {
    console.error('使い方: node scripts/merge-accounts.mjs "<一時フォルダのパス>" [--at "<集めた日時>"]。一時フォルダのパスを渡してください。');
    process.exit(2);
  }
  const read = (name, must) => {
    const f = path.join(tmp, name);
    if (!must && !fs.existsSync(f)) return null;
    try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) {
      console.error(`${f} を JSON として読めない(${e.message})。前の step がこのファイルを書いたかを確かめてください。`);
      process.exit(2);
    }
  };
  const result = read('集めたアカウントの結果.json', true);
  const dbRows = read('DB の利用者の行.json', false);
  const { errors, list } = mergeAccounts(result, dbRows, at || nowText());
  for (const m of errors) console.error(m);
  if (errors.length > 0) process.exit(1);
  if (list.count === 0) {
    console.error('まとめたアカウントが 0 件。seed か fixture か設計書にアカウントを持つリポジトリのパスか、DB の接続の方法を渡してください。');
    process.exit(1);
  }
  fs.writeFileSync(path.join(tmp, '集めたアカウントの一覧.json'), JSON.stringify(list, null, 2) + '\n');
  console.log(`集めたアカウントの一覧: ${list.count} 件${list.scope.dbNotRead ? `(DB を読まなかった理由: ${list.scope.dbNotRead.reason})` : ''}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) main(process.argv.slice(2));
