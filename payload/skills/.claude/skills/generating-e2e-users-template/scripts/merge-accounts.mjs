#!/usr/bin/env node
// 目的: ファイルと DB のアカウントを ID でまとめ、無効の行とユーザーが除いた行(exclude が「はい」)を除き、ROLE と <名前> を付けた集めたアカウントの一覧を書く。同じ人の所属と権限の組のうち、ほかの組に含まれる組(同じ権限で所属を持つ組がある、権限だけの組と、同じ所属で権限を持つ組がある、所属だけの組)は ROLE に並べず、所属だけの組と権限だけの組がどちらも残るときは、2 つを組み合わせる。同じ所属の同じ権限((所属, 権限) の組)をほかのアカウントも持つアカウントは、区分の値を持てば ROLE の後ろに「(<区分>)」を足し、足した欄を根拠に書き、足したあとも ROLE がほかのアカウントと同じアカウントの数を一覧に入れる。DB を読まなかったときは、その理由と直し方を一覧に入れる。
// 引数: "<一時フォルダのパス>" [--at "<集めた日時>"](--at がないときは、今の日時を YYYY-MM-DD HH:MM で入れる)
// 読むもの: <一時フォルダのパス>/集めたアカウントの結果.json、<一時フォルダのパス>/DB の利用者の行.json(あるときだけ)
// 書くもの: <一時フォルダのパス>/集めたアカウントの一覧.json(標準出力に、書いた一覧と同じ JSON を出す)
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

// 同じ人の組から、ほかの組に含まれる組を除く。所属だけの組 (b, null) は同じ所属で権限を持つ組 (b, p) があれば除き、権限だけの組 (null, p) は同じ権限で所属を持つ組 (b, p) があれば除く
// (ファイルの「所属と権限」の行と DB の「権限だけ」の行がまとまったときに、ROLE が「北店のclerk、clerk」のように同じ権限を重ねて並べないため)
// 除いたあとに、所属だけの組と権限だけの組がどちらも残るときは、その 2 種類を pairsOf と同じ決まりで組み合わせる
// (ファイルの「所属だけ」の行と DB の「権限だけ」の行がまとまったときに、ROLE を「北店、clerk」でなく「北店のclerk」にするため)
export function tidyPairs(pairs) {
  const kept = pairs.filter(([b, p]) => {
    if (b && p) return true;
    if (b) return !pairs.some(([b2, p2]) => b2 === b && p2);
    return !pairs.some(([b2, p2]) => b2 && p2 === p);
  });
  const belongs = [...new Set(kept.filter(([b, p]) => b && !p).map(([b]) => b))];
  const perms = [...new Set(kept.filter(([b, p]) => !b && p).map(([, p]) => p))];
  if (belongs.length === 0 || perms.length === 0) return kept;
  return [...kept.filter(([b, p]) => b && p), ...pairsOf(perms, belongs)];
}

// ROLE は、組ごとの「<所属>の<権限>」(所属がないときは権限だけ、権限がないときは所属だけ)を、重ねずに読点で並べたもの
export const roleOf = (pairs) => [...new Set(pairs.map(([b, p]) => (b && p ? `${b}の${p}` : p || b)))].join('、');

// (所属, 権限) の組ごとに、その組を持つアカウントの ID を数える。権限がない組(所属だけ)は数えない。所属がない組は、所属がない同じ権限どうしを 1 つの組とする
export function sharedPairs(accounts) {
  const ids = new Map();
  for (const a of accounts) {
    for (const [b, p] of a.pairs) {
      if (!p) continue;
      const key = `${b || ''}\u0000${p}`;
      if (!ids.has(key)) ids.set(key, new Set());
      ids.get(key).add(a.id);
    }
  }
  return ids;
}

// 権限の値が同じ所属の中で 2 人以上に同じになる(同じ (所属, 権限) の組をほかのアカウントも持つ)アカウントのうち、区分の値を持つものの ROLE の後ろに「(<区分>)」を足し、足した欄を根拠に書く。
// 足したあとの ROLE が、ほかのアカウントの ROLE と同じアカウントの数(ROLE で役割を区別できない利用者の数)を返す
// (同じ所属の同じ権限の利用者を、テストで役割ごとに見分けるため。権限か所属を 2 組以上持つアカウントも、組ごとに比べる。
//  権限の値がないアカウントは (所属, 権限) の組を持たないので区分を足さず、ROLE が同じなら数に入れる。区分の値が同じ利用者と、区分の値を持たない利用者も、ROLE が同じなら数に入れる)
export function addTitles(accounts) {
  const ids = sharedPairs(accounts);
  const shares = (a) => a.pairs.some(([b, p]) => p && ids.get(`${b || ''}\u0000${p}`).size > 1);
  for (const a of accounts) {
    if (!shares(a) || a.titles.length === 0) continue;
    const value = a.titles.join('、');
    a.role = `${a.role}(${value})`;
    a.evidence.push({ note: `ROLE に足した区分の欄: ${a.titleFields.join('、')}(値: ${value})` });
  }
  const count = accounts.reduce((m, a) => m.set(a.role, (m.get(a.role) || 0) + 1), new Map());
  return accounts.filter((a) => count.get(a.role) > 1).length;
}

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
  const add = (id, pairs, assignments, evidence, title, titleField) => {
    const e = byId.get(id) || { id, pairs: [], assignments: [], evidence: [], titles: [], titleFields: [] };
    e.pairs.push(...pairs);
    e.assignments.push(...assignments);
    e.evidence.push(...evidence);
    if (title) { e.titles.push(String(title)); e.titleFields.push(String(titleField || '')); }
    byId.set(id, e);
  };
  for (const a of result.accounts || []) {
    if (a.active === '無効' || a.exclude === 'はい') { inactive.add(String(a.id)); continue; }
    if (a.active !== '有効') { errors.push(`ID ${a.id} の active が「${a.active}」で、「有効」「無効」のどちらでもない。check-collected-accounts.mjs の確かめを通してから、もう一度実行してください。`); continue; }
    add(String(a.id), pairsOf(a.permission, a.belong), listOf(a.assignments), a.evidence || [], a.title, a.titleField);
  }
  // DB の行の区分の欄の名前は、集めたアカウントの結果の db の列の対応の title の列とする
  for (const r of dbRows?.rows || []) add(String(r.id), pairsOf(r.permission, r.belong), listOf(r.assignments), r.evidence || [], r.title, result.db?.columns?.title);
  // どれかの出どころで無効か削除済みかロックのアカウントと、ユーザーが除いたアカウントは、ほかの出どころにあっても除く
  for (const id of inactive) byId.delete(id);
  const ids = [...byId.keys()].sort(byText);
  const names = namesOf(ids);
  const accounts = ids.map((id, i) => {
    const e = byId.get(id);
    e.pairs = tidyPairs(e.pairs);
    return {
      name: names[i],
      id,
      role: roleOf(e.pairs),
      belong: [...new Set(e.pairs.map(([b]) => b).filter(Boolean))].join('、'),
      assignments: [...new Set(e.assignments)],
      evidence: e.evidence,
      pairs: e.pairs,
      titles: [...new Set(e.titles)],
      titleFields: [...new Set(e.titleFields.filter(Boolean))],
    };
  });
  const sameRoleCount = addTitles(accounts);
  // 区分を足すために持った値は、一覧に書かない(ROLE と根拠に入れたため)
  for (const a of accounts) { delete a.pairs; delete a.titles; delete a.titleFields; }
  const files = [...new Set((result.accounts || []).flatMap((a) => (a.evidence || []).map((x) => x.path)).filter(Boolean))].sort(byText);
  // DB を読まなかった理由は、step 3-8 の結果(利用者の表が決まらない)か、step 3-9 の行(上限を超え、条件がない)のどちらかから取る
  const dbNotRead = result.dbNotRead
    ? { reason: result.dbNotRead, fix: DB_NOT_READ[result.dbNotRead] || '' }
    : dbRows?.notRead ? { reason: dbRows.notRead.reason, fix: dbRows.notRead.fix } : null;
  const query = dbNotRead ? null : dbRows?.query || null;
  return { errors, list: { count: accounts.length, collectedAt, scope: { files, query, dbNotRead }, sameRoleCount, accounts } };
}

function main(args) {
  let at = null;
  const rest = [];
  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === '--at') { at = args[i + 1]; i += 1; } else rest.push(args[i]);
  }
  const [tmp, ...extra] = rest;
  if (!tmp || extra.length > 0 || at === undefined) {
    console.error('理由: 引数が、node scripts/merge-accounts.mjs "<一時フォルダのパス>" [--at "<集めた日時>"] の形でない。');
    console.error('ユーザーが次にすること: 一時フォルダのパスを渡して、もう一度実行する。');
    process.exit(2);
  }
  const read = (name, must) => {
    const f = path.join(tmp, name);
    if (!must && !fs.existsSync(f)) return null;
    try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) {
      console.error(`理由: ${f} を JSON として読めない(${e.message})。`);
      console.error('ユーザーが次にすること: 前の step がこのファイルを書いたかを確かめてから、もう一度実行する。');
      process.exit(2);
    }
  };
  const result = read('集めたアカウントの結果.json', true);
  const dbRows = read('DB の利用者の行.json', false);
  const { errors, list } = mergeAccounts(result, dbRows, at || nowText());
  for (const m of errors) console.error(m);
  if (errors.length > 0) {
    console.error(`理由: 集めたアカウントをまとめられない(${errors.length} か所。上の行)。`);
    console.error('ユーザーが次にすること: 上の行が指すアカウントの active の値を確かめてから、もう一度実行する。');
    process.exit(1);
  }
  if (list.count === 0) {
    console.error('理由: 既存のアカウントが見つからない(まとめたアカウントが 0 件)。');
    console.error('ユーザーが次にすること: seed か fixture か設計書にアカウントを持つリポジトリのパスか、DB の接続の方法を渡してから、もう一度実行する。');
    process.exit(1);
  }
  fs.writeFileSync(path.join(tmp, '集めたアカウントの一覧.json'), JSON.stringify(list, null, 2) + '\n');
  console.log(JSON.stringify(list, null, 2));
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) main(process.argv.slice(2));
