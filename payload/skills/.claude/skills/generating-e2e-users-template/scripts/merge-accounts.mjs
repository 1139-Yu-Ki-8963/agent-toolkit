#!/usr/bin/env node
// 目的: ファイルと DB のアカウントを ID でまとめ、無効の行とユーザーが除いた行(exclude が「はい」)を除き、宣言したファイルがあるときは、その外の行(ユーザーが足すと決めた ID のほか)を「宣言したファイルの外にある ID の一覧」に置き、DB に行がある利用者のファイルにだけある権限を ROLE に並べずに「ファイルにだけある権限」に置き(DB に行があり権限が 1 つもない利用者は、ファイルの権限をすべて置き、「DB に権限がない」と出す)、ROLE と <名前> を付けた集めたアカウントの一覧を書く。同じ人の所属と権限の組のうち、ほかの組に含まれる組(同じ権限で所属を持つ組がある、権限だけの組と、同じ所属で権限を持つ組がある、所属だけの組)は ROLE に並べず、所属だけの組と権限だけの組がどちらも残るときは、2 つを組み合わせる。同じ所属の同じ権限((所属, 権限) の組)をほかのアカウントも持つアカウントは、区分の値を持てば ROLE の後ろに「(<区分>)」を足し、足した欄を根拠に書き、足したあとも ROLE がほかのアカウントと同じアカウントの数を一覧に入れる。DB を読まなかったときは、その理由と直し方を一覧に入れる。結果の noAccountFiles の idLines の行(アカウントの行でないとした ID を持つ行)を、一覧と step 4-1 の表示に入れる。
// 引数: "<一時フォルダのパス>" [--at "<集めた日時>"](--at がないときは、今の日時を YYYY-MM-DD HH:MM で入れる)
// 読むもの: <一時フォルダのパス>/集めたアカウントの結果.json、<一時フォルダのパス>/DB の利用者の行.json(あるときだけ)
// 書くもの: <一時フォルダのパス>/集めたアカウントの一覧.json、step 4-1 で見せる文面を 1 つ 40 KB 以下で 1000 行以下に分けた <一時フォルダのパス>/集めたアカウントの一覧-<3 桁の番号>.txt(前の回のものは消す)。標準出力には、件数、ROLE が同じ利用者の数、DB を読まなかった理由、DB の行の数と利用者の数、ファイルにだけある権限を持つ利用者の数、宣言したファイル、アカウントの行でないとした ID を持つ行、宣言したファイルの外にある ID の数、一覧のファイルと表示のファイルのパスの要約だけを出す
// 終了コード: 0 は書いた。1 はまとめたアカウントが 0 件か、active が「有効」「無効」のどちらでもない件がある。2 は呼び出しの誤りか、JSON を読めない
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { DB_NOT_READ } from './check-collected-accounts.mjs';
import { evidenceText } from './build-outputs.mjs';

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

const textOf = (v) => (v === null || v === undefined ? null : Array.isArray(v) ? v.join('、') : String(v));

export function mergeAccounts(result, dbRows, collectedAt) {
  const errors = [];
  const byId = new Map();
  const inactive = new Set();
  // 宣言したファイル(ログインに使う利用者はこのファイルに載っているものだけと書くファイル)の外の行は、ユーザーが step 4-1 で足すと決めた ID(includeIds)だけをまとめ、ほかは「宣言したファイルの外にある ID の一覧」に置く
  const declared = result.declared && result.declared.path ? result.declared : null;
  const includeIds = new Set(listOf(result.includeIds));
  const declaredIds = new Set((result.accounts || []).map((a) => String(a.id)));
  const outside = [];
  const add = (id, pairs, assignments, evidence, title, titleField, from) => {
    const e = byId.get(id) || { id, file: [], db: [], assignments: [], evidence: [], titles: [], titleFields: [] };
    e[from].push(...pairs);
    e.assignments.push(...assignments);
    e.evidence.push(...evidence);
    if (title) { e.titles.push(String(title)); e.titleFields.push(String(titleField || '')); }
    byId.set(id, e);
  };
  // 根拠の行ごとに、その行を引く件の数(所属や権限を引いた表の行のように、多くの件が共有する行を見分けるため)
  const citeCount = new Map();
  for (const a of [...(result.accounts || []), ...(result.outsideDeclared || [])]) {
    for (const x of new Set((a.evidence || []).filter((e) => e && e.path).map((e) => `${e.path}:${e.line}`))) citeCount.set(x, (citeCount.get(x) || 0) + 1);
  }
  // 足すと決めなかった外の行は、有効か無効かによらず、状態を添えて一覧の外に置く(宣言したファイルの ID が、ほかのファイルで無効のときも、ユーザーが見て決められるようにするため)
  const fileRows = [...(result.accounts || []), ...(result.outsideDeclared || []).filter((a) => {
    if (includeIds.has(String(a.id)) || a.exclude === 'はい') return true;
    // 出どころは、引用が ID の値を持つ根拠(アカウントの行)のうち、引く件の数がいちばん少ない根拠とし、ないときは 1 つ目の根拠とする
    // (区分の欄を決めた文の行と、ID と同じ字を持つ権限の表の行を、根拠の順によらずに出どころにしないため)
    const evs = a.evidence || [];
    const own = evs.filter((x) => x && String(x.quote || '').includes(String(a.id)));
    const ev = own.reduce((best, x) => (!best || citeCount.get(`${x.path}:${x.line}`) < citeCount.get(`${best.path}:${best.line}`) ? x : best), null) || evs[0] || {};
    outside.push({ id: String(a.id), source: `${ev.path}:${ev.line}`, permission: textOf(a.permission), belong: textOf(a.belong), title: textOf(a.title), active: a.active });
    return false;
  })];
  for (const a of fileRows) {
    if (a.active === '無効' || a.exclude === 'はい') { inactive.add(String(a.id)); continue; }
    if (a.active !== '有効') { errors.push(`ID ${a.id} の active が「${a.active}」で、「有効」「無効」のどちらでもない。check-collected-accounts.mjs の確かめを通してから、もう一度実行してください。`); continue; }
    add(String(a.id), pairsOf(a.permission, a.belong), listOf(a.assignments), a.evidence || [], a.title, a.titleField, 'file');
  }
  // DB の行の区分の欄の名前は、集めたアカウントの結果の db の列の対応の title の列とする
  // 宣言したファイルがあるときは、宣言したファイルにない ID の DB の行を、足すと決めた ID のほかは一覧の外に置く
  const dbPerms = new Map();
  // DB に行がある利用者の ID。read-db-users.mjs が「権限も所属も持たない」として除いた ID(noRoleIds)も入れる(権限の表に行が 1 つもない利用者を、DB に権限がない利用者として扱うため)
  const dbSeen = new Set(listOf(dbRows?.noRoleIds));
  for (const r of dbRows?.rows || []) {
    const id = String(r.id);
    dbSeen.add(id);
    for (const p of listOf(r.permission)) dbPerms.set(id, (dbPerms.get(id) || new Set()).add(p));
    if (declared && !declaredIds.has(id) && !includeIds.has(id)) {
      outside.push({ id, source: 'DB', permission: textOf(r.permission), belong: textOf(r.belong), title: textOf(r.title), active: '有効' });
      continue;
    }
    add(id, pairsOf(r.permission, r.belong), listOf(r.assignments), r.evidence || [], r.title, result.db?.columns?.title, 'db');
  }
  // どれかの出どころで無効か削除済みかロックのアカウントと、ユーザーが除いたアカウントは、ほかの出どころにあっても除く
  for (const id of inactive) byId.delete(id);
  const ids = [...byId.keys()].sort(byText);
  const names = namesOf(ids);
  const accounts = ids.map((id, i) => {
    const e = byId.get(id);
    // DB に行がある利用者は、ファイルの権限のうち DB のその利用者の権限にないものを ROLE に並べず、「ファイルにだけある権限」に置く
    // (雛形の ROLE を、実際にログインしたときの権限に合わせるため。所属は残し、DB の権限と組み合わせる)
    // DB に行があり、DB の権限が 1 つもない利用者(権限の表に行がない利用者など)は、ファイルの権限をすべて「ファイルにだけある権限」に置き、「DB に権限がない」とする
    const known = dbPerms.get(id) || new Set();
    const noDbPermission = dbSeen.has(id) && known.size === 0;
    const fileOnlyPermissions = [];
    const filePairs = dbSeen.has(id)
      ? e.file.map(([b, p]) => {
        if (!p || known.has(p)) return [b, p];
        fileOnlyPermissions.push(p);
        return [b, null];
      }).filter(([b, p]) => b || p)
      : e.file;
    const pairs = tidyPairs([...filePairs, ...e.db]);
    return {
      name: names[i],
      id,
      role: roleOf(pairs),
      belong: [...new Set(pairs.map(([b]) => b).filter(Boolean))].join('、'),
      assignments: [...new Set(e.assignments)],
      fileOnlyPermissions: [...new Set(fileOnlyPermissions)],
      noDbPermission,
      evidence: e.evidence,
      pairs,
      titles: [...new Set(e.titles)],
      titleFields: [...new Set(e.titleFields.filter(Boolean))],
    };
  });
  const sameRoleCount = addTitles(accounts);
  // 区分を足すために持った値は、一覧に書かない(ROLE と根拠に入れたため)
  for (const a of accounts) { delete a.pairs; delete a.titles; delete a.titleFields; }
  const files = [...new Set([...(result.accounts || []), ...(result.outsideDeclared || [])].flatMap((a) => (a.evidence || []).map((x) => x.path)).filter(Boolean))].sort(byText);
  // DB を読まなかった理由は、step 3-8 の結果(利用者の表が決まらない)か、step 3-9 の行(上限を超え、条件がない)のどちらかから取る
  const dbNotRead = result.dbNotRead
    ? { reason: result.dbNotRead, fix: DB_NOT_READ[result.dbNotRead] || '' }
    : dbRows?.notRead ? { reason: dbRows.notRead.reason, fix: dbRows.notRead.fix } : null;
  const query = dbNotRead ? null : dbRows?.query || null;
  // DB の行の数と利用者の数(有効期間ごとの行や、権限の表をつないだ行で、同じ利用者が 2 行以上あるときに合わない)
  const dbCount = !dbNotRead && dbRows && Number.isInteger(dbRows.rowCount) ? { rows: dbRows.rowCount, people: dbRows.peopleCount } : null;
  const declaredScope = declared ? { path: declared.path, line: declared.line, quote: declared.quote } : null;
  // 宣言したファイルの外の行を、宣言したファイルにない ID の行(outsideDeclared)と、宣言したファイルの ID の、ほかのファイルの行(otherRowsOfDeclared)に分ける
  const sorted = outside.sort((a, b) => byText(a.id, b.id) || byText(a.source, b.source));
  const outsideDeclared = sorted.filter((o) => !declaredIds.has(o.id));
  const otherRowsOfDeclared = sorted.filter((o) => declaredIds.has(o.id));
  const outsideIdCount = new Set(outsideDeclared.map((o) => o.id)).size;
  // 削除のフラグか有効期間の意味を持つが、絞る条件に使えなかった DB の列(DB を読んだときだけ)
  const notChecked = !dbNotRead && dbRows ? listOf(result.db?.notChecked) : [];
  // 実行者が、件の ID の値を持つがアカウントの行でないとした行(noAccountFiles の idLines)。step 4-1 と HTML で、ユーザーが見て直せるようにする
  const notAccountIdLines = (Array.isArray(result.noAccountFiles) ? result.noAccountFiles : []).flatMap((x) => (x && typeof x === 'object' && Array.isArray(x.idLines) ? x.idLines.map((n) => `${x.path}:${n}`) : []));
  return { errors, list: { count: accounts.length, collectedAt, scope: { files, query, dbNotRead, declared: declaredScope }, sameRoleCount, dbCount, notChecked, notAccountIdLines, outsideDeclared, outsideIdCount, otherRowsOfDeclared, accounts } };
}

// 表示のファイル 1 つの上限(read-masked.mjs の --out と同じ。ファイルを読むツールが省かずに読める大きさ)
export const DISPLAY_LIMIT = { bytes: 40 * 1024, lines: 1000 };
export const DISPLAY_NAME = /^集めたアカウントの一覧-\d{3}\.txt$/;

// step 4-1 で質問の前に見せる文面を、行の一覧にする。前置きの行、アカウントごとの塊、宣言したファイルの外にある ID の一覧の順に並べ、塊ごとの行の一覧の一覧を返す
export function displayBlocks(list) {
  const s = list.scope;
  const head = headLines(list, true);
  const blocks = head.length > 0 ? [[...head, '']] : [];
  return [...blocks, ...accountBlocks(list, s)];
}

// step 4-1 の前置きの行。step 6-1 の show-user-command.mjs も同じ字の行を出すために使う。withScope が偽のときは、読んだ問い合わせの行と宣言したファイルの行を出さない(step 6-1 の表示はこの 2 行を持たないため)
export function headLines(list, withScope) {
  const head = [];
  const s = list.scope;
  if (s.dbNotRead) head.push(`DB を読まなかった理由: ${s.dbNotRead.reason}`, `直し方: ${s.dbNotRead.fix}`);
  // 根拠の「DB の <何回目> 回目の結果の <行の番号> 行目」が、どの問い合わせの結果かを、表示の中で分かるようにするため
  if (withScope && s.query) head.push(`読んだ問い合わせ: ${s.query}`);
  if (list.sameRoleCount > 0) head.push(`ROLE が同じ利用者の数: ${list.sameRoleCount} 人(区分を足したあとも ROLE がほかの利用者と同じで、ROLE で役割を区別できない利用者)`);
  if (list.dbCount && list.dbCount.rows !== list.dbCount.people) head.push(`DB の行の数と利用者の数が合わない: 行 ${list.dbCount.rows}、利用者 ${list.dbCount.people} 人(利用者の表に、同じ利用者の行が 2 つ以上ある。有効期間ごとの行など)`);
  if (list.notChecked && list.notChecked.length > 0) head.push(`削除のフラグと有効期間を見ていない: 列 ${list.notChecked.join('、')}(この列の値で無効の利用者を除いていない)`);
  const fileOnly = list.accounts.filter((a) => a.fileOnlyPermissions.length > 0).length;
  if (fileOnly > 0) head.push(`ファイルにだけある権限を持つ利用者の数: ${fileOnly} 人(ファイルの権限が、DB のその利用者の権限にないので、ROLE に並べていない)`);
  if (withScope && s.declared) head.push(`宣言したファイル: ${s.declared.path}:${s.declared.line}「${s.declared.quote}」`);
  if (withScope && list.notAccountIdLines && list.notAccountIdLines.length > 0) head.push(`アカウントの行でないとした、ID を持つ行: ${list.notAccountIdLines.join('、')}(この行のアカウントは、雛形に入れていない)`);
  return head;
}

// アカウントごとの塊と、宣言したファイルの外にある ID の一覧の塊
function accountBlocks(list, s) {
  const blocks = [];
  for (const a of list.accounts) {
    blocks.push([
      `**${a.name}**`,
      `- ID: ${a.id}`,
      `- ROLE: ${a.role || "(空。DB に権限がなく、所属もない)"}`,
      `- 所属: ${a.belong || 'なし'}`,
      `- 割り当て: ${a.assignments.length > 0 ? a.assignments.join('、') : 'なし'}`,
      ...(a.noDbPermission ? ['- DB に権限がない(DB に行があるが、権限が 1 つもない。ファイルの権限をすべてファイルにだけある権限に置いた)'] : []),
      ...(a.fileOnlyPermissions.length > 0 ? [`- ファイルにだけある権限: ${a.fileOnlyPermissions.join('、')}`] : []),
      `- 根拠: ${a.evidence.map(evidenceText).join('、')}`,
      '',
    ]);
  }
  if (s.declared) {
    // ID ごとに 1 行にし、出どころ(ファイルの行か DB)を並べる
    const lineOf = (id, rows) => `- ${id}: ${rows.map((o) => `${o.source}(${o.active}、権限: ${o.permission || 'なし'}、所属: ${o.belong || 'なし'}、区分: ${o.title || 'なし'})`).join('、')}`;
    const byIdOf = (rows) => [...rows.reduce((m, o) => m.set(o.id, [...(m.get(o.id) || []), o]), new Map())];
    blocks.push(['**宣言したファイルの外にある ID の一覧**']);
    for (const [id, rows] of byIdOf(list.outsideDeclared)) blocks.push([lineOf(id, rows)]);
    if (list.outsideDeclared.length === 0) blocks.push(['- なし']);
    blocks.push(['', '**宣言したファイルの ID の、ほかのファイルの行**(ROLE と区分に入れていない)']);
    for (const [id, rows] of byIdOf(list.otherRowsOfDeclared)) blocks.push([lineOf(id, rows)]);
    if (list.otherRowsOfDeclared.length === 0) blocks.push(['- なし']);
  }
  return blocks;
}

// 塊を分けずに、1 つ DISPLAY_LIMIT 以下のファイルの中身の一覧にする(1 つの塊が上限を超えるときは、その塊だけで 1 つにする)
export function splitBlocks(blocks, limit = DISPLAY_LIMIT) {
  const out = [];
  let cur = [];
  const size = (lines) => Buffer.byteLength(lines.join('\n') + '\n');
  for (const b of blocks) {
    if (cur.length > 0 && (cur.length + b.length > limit.lines || size([...cur, ...b]) > limit.bytes)) { out.push(cur); cur = []; }
    cur.push(...b);
  }
  if (cur.length > 0) out.push(cur);
  return out.map((lines) => lines.join('\n') + '\n');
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
  const listFile = path.join(tmp, '集めたアカウントの一覧.json');
  fs.writeFileSync(listFile, JSON.stringify(list, null, 2) + '\n');
  // 前の回(step 3-10 か 4-3)が書いた表示のファイルを消してから書く(古い表示を読まないため)
  for (const f of fs.readdirSync(tmp)) if (DISPLAY_NAME.test(f)) fs.rmSync(path.join(tmp, f));
  const displayFiles = splitBlocks(displayBlocks(list)).map((text, i) => {
    const f = path.join(tmp, `集めたアカウントの一覧-${String(i + 1).padStart(3, '0')}.txt`);
    fs.writeFileSync(f, text);
    return f.split(path.sep).join('/');
  });
  // 標準出力には要約だけを出す(一覧の全文は大きく、ツールが出力を省くため)
  console.log(JSON.stringify({
    count: list.count,
    sameRoleCount: list.sameRoleCount,
    dbNotRead: list.scope.dbNotRead,
    dbCount: list.dbCount,
    notChecked: list.notChecked,
    fileOnlyPermissionCount: list.accounts.filter((a) => a.fileOnlyPermissions.length > 0).length,
    declared: list.scope.declared ? list.scope.declared.path : null,
    outsideDeclaredCount: list.outsideIdCount,
    otherRowsOfDeclaredCount: list.otherRowsOfDeclared.length,
    listFile: listFile.split(path.sep).join('/'),
    displayFiles,
  }, null, 2));
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) main(process.argv.slice(2));
