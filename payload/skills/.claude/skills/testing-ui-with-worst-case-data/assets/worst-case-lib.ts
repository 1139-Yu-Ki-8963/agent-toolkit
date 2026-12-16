// 点検用の行をテスト用の DB に入れて消す部品と、画面を目印の行に絞り込んで待つ部品。スキル testing-ui-with-worst-case-data が書いた。
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as ADAPTER from './adapter.ts';

// 値の組を、中まで書き換えられないようにする。アダプタが、絞り込みの欄や列の決まりを変えられないようにするため。
const deepFreeze = <T,>(o: T): T => { if (o && typeof o === 'object') { for (const v of Object.values(o)) deepFreeze(v); Object.freeze(o); } return o; };
export const KIT = deepFreeze(⟦KIT⟧);
// KIT: screen(画面のパス)、session(前の形の一式のログインの状態の名前。新しい形は null)、role(新しい形の一式の、画面を開く利用者の呼び名。前の形は null)、service(DB のサービスの名前)、filter(絞り込みの欄がない画面は null)、ready、child と parent(表、主キー、一意の列 unique(列、連番の桁 digits、長さの上限 maxLength)。parent は親に結ぶ列 joinColumn も持つ)、login(ログインした人に結ぶ列と、その人の値 value か、値を DB から引く形 lookup(table、where、pick)。ないときは null。値は loginValue で得る)、filterColumn(絞り込みの欄が探す列と、その列がある表 side(child か parent)。絞り込みの欄がない画面は null)。目印の列は、KIT に持たず、markColumnOf が準備の一式の列の一覧から選ぶ。
// ログインの状態の名前。KIT.role があるときは、準備の一式の lib/users.mjs が secrets/ の利用者から引く(テストは secrets/ のファイルの値を持たない)。ないときは KIT.session。
export const SESSION: string = KIT.role ? await sessionOf(KIT.role) : KIT.session;
// 呼び名が「最初の利用者」のときは users の最初の利用者の名前、ほかの呼び名のときは userFor の名前を返す。利用者が 0 人のときは止まる。
async function sessionOf(role: string): Promise<string> {
  const U = await import(new URL('../../lib/users.mjs', import.meta.url).href);
  if (role !== '最初の利用者') return U.userFor(role);
  const name = U.users[0]?.name;
  if (!name) throw new Error('利用者がいない: secrets/users.env か secrets/generated.env を置く');
  return name;
}
export const SKILL = process.env.WORST_CASE_SKILL ?? '';
export const OUT = process.env.WORST_CASE_OUT ?? '';
export const FACTS_FILE = ⟦FACTS_FILE⟧;
export const PHOTOS_FILE = ⟦PHOTOS_FILE⟧;
// 測る条件は、ふだんの幅、幅 320px、最大の幅、文字だけ 200%、暗い配色の 5 つ。
export const CONDITIONS = ['normal', 'narrow', 'wide', 'text', 'dark'];

type Row = Record<string, any>;
export type Normal = { child: Row; parent: Row | null; built?: boolean };
export const read = (name: string) => JSON.parse(readFileSync(join(OUT, name), 'utf8'));
export const sleep = (ms: number) => new Promise<void>((ok) => setTimeout(ok, ms));

// 合わせ方(adjust.json。スクリプト adjust.js が決める)。narrow は絞り込みのやり直しの回数 tries と待ち waitMs と開き直すか reopen、keys は主キーの値の作り方(child と parent の、mark か max)、fill は値なしの列に入れる値。ファイルがないときは空で、今までの既定で動く。
export const ADJUST: { narrow?: { tries: number; waitMs: number; reopen: boolean }; keys?: { child?: string; parent?: string }; fill?: { side: string; column: string; value: unknown }[] } = deepFreeze(OUT && existsSync(join(OUT, 'adjust.json')) ? read('adjust.json') : {});

// 列の一覧は、DB のサービスごとに 1 回だけ読んで使い回す。表が多い DB では、読むたびに時間がかかり、テストが時間切れになるため。
const columnsCache = new WeakMap<object, Promise<Record<string, any[]>>>();
export function allColumns(svc: any): Promise<Record<string, any[]>> {
  if (!columnsCache.has(svc)) columnsCache.set(svc, Promise.resolve(svc.listColumns()));
  return columnsCache.get(svc)!;
}

// ログインした人に結ぶ列の、その人の値。KIT.login が value を持つときはその値、lookup を持つときは、準備の一式の selectRows で、lookup の表の where に合う 1 行を引き、pick の列の値にする(テスト用の環境を立てるたびに DB が振る値のため)。DB のサービスごとに 1 回だけ引く。
const loginCache = new WeakMap<object, Promise<unknown>>();
export function loginValue(svc: any): Promise<unknown> {
  const L: any = KIT.login;
  if (!L) return Promise.resolve(null);
  if (!loginCache.has(svc)) loginCache.set(svc, L.lookup ? lookupLogin(svc, L.lookup) : Promise.resolve(L.value));
  return loginCache.get(svc)!;
}

// lookup の where の値がこの語の列は、画面を開く利用者(SESSION)のログインの ID に置き換えて引く。ID は、テストの実行の中だけで持ち、失敗の文にも、書くファイルにも出さない。
const LOGIN_ID = 'ログインする利用者の ID';
async function loginId(): Promise<string> {
  let id: unknown;
  try {
    const U = await import(new URL('../../lib/users.mjs', import.meta.url).href);
    id = U.credentialsFromSecrets()[SESSION]?.username;
  } catch {
    // 元の失敗の文は、secrets/ の中身を含みうるので、引き継がない。
    throw new Error('準備の一式の lib/users.mjs の credentialsFromSecrets で、ログインする利用者の ID を引けない');
  }
  if (typeof id !== 'string' || id === '') throw new Error('準備の一式の lib/users.mjs の credentialsFromSecrets に、利用者 ' + SESSION + ' の ID がない');
  return id;
}

// lookup の表と、where と pick の列が、準備の一式の listColumns の列の一覧にあるかを確かめてから、行を引く。表か列がないときと、引けた行が 1 行でないときは止まる(失敗の種類 tag を持たない Error)。
async function lookupLogin(svc: any, q: { table: string; where: Row; pick: string }): Promise<unknown> {
  const cols: { name: string }[] | undefined = (await allColumns(svc))[q.table];
  if (!cols) throw new Error('ログインした人の値を引く表 ' + q.table + ' が、準備の一式の listColumns が返す表にない');
  const names = new Set<string>(cols.map((c) => c.name));
  for (const c of [...Object.keys(q.where), q.pick]) if (!names.has(c)) throw new Error('ログインした人の値を引く列 ' + c + ' が、表 ' + q.table + ' の列にない');
  const own = Object.keys(q.where).filter((c) => q.where[c] === LOGIN_ID);
  const id = own.length ? await loginId() : null;
  const where: Row = { ...q.where };
  for (const c of own) where[c] = id;
  let rows: Row[];
  try {
    rows = await svc.selectRows(q.table, where);
  } catch (e) {
    if (id === null) throw e;
    // DB の失敗の文は、引いた条件の値を含みうるので、ID で引いたときは引き継がない。
    throw new Error('ログインした人の値を引く表 ' + q.table + ' を selectRows で読めない(DB の失敗の文は、ログインする利用者の ID を含みうるので出さない)');
  }
  // 失敗の文の条件は、置き換える前の q.where を出す(ID を出さないため)。
  if (rows.length !== 1) throw new Error('ログインした人の値を引く表 ' + q.table + ' の、' + JSON.stringify(q.where) + ' に合う行が 1 行でない(' + rows.length + ' 行)');
  const value = rows[0][q.pick];
  // pick の値は、kit-rows.json のような書くファイルに出るので、ID と同じ値の列は使わない。
  if (id !== null && String(value).toLowerCase() === id.toLowerCase()) throw new Error('ログインした人の値を引く列 ' + q.pick + ' の値が、ログインする利用者の ID と同じ。pick は、ID でない列にする');
  return value;
}

// DB のサービスを返す。4 つの操作のどれかがないときは、準備の一式に操作を用意させるために止まる。
export function dbOf(services: any): any {
  const svc = services?.[KIT.service];
  for (const n of ['insertRows', 'selectRows', 'deleteRows', 'countWhere', 'listColumns']) {
    if (typeof svc?.[n] !== 'function') throw new Error('サービス ' + KIT.service + ' が ' + n + ' を持たない。setting-up-e2e-test-harness で、テスト用の DB の操作を用意してから、もう一度実行する');
  }
  return svc;
}

// 目印は、頭 WC と、values.json の中身から決めた 6 桁の 16 進(同じ入力から同じ目印にし、画面写真に写る目印を、実行するたびに同じにする)。
export const newMark = () => 'WC' + createHash('sha256').update(readFileSync(join(OUT, 'values.json'))).digest('hex').slice(0, 6);

type Side = 'child' | 'parent';
// 目印の列。side は列がある表(child か parent)、name は項目の名前の形(親の表の列で、子の表に同じ名前の列があるときは parentColumnName の名前)。
export type MarkCol = { side: Side; column: string; name: string };
const tableOf = (side: Side): string => (side === 'parent' ? (KIT.parent as any).table : KIT.child.table);

// 項目の列の名前。items.json の name と、values.json の値の組のキーを合わせる。目印の列と、一意の列の値の作り方と、アダプタが変えてはいけない列を決めるのに使う。どちらのファイルもないとき(ふだんの 1 行を読むとき)は空。
let itemNamesCache: Set<string> | null = null;
function itemNames(): Set<string> {
  if (itemNamesCache) return itemNamesCache;
  const out = new Set<string>();
  try { for (const it of read('items.json').items ?? []) out.add(it.name); } catch (e) { /* items.json がないときは足さない */ }
  try { for (const r of (Object.values(read('values.json').sets ?? {}) as Row[][]).flat()) for (const k of Object.keys(r)) out.add(k); } catch (e) { /* values.json がないときは足さない */ }
  itemNamesCache = out;
  return out;
}

// 列の、項目の名前の形。親の表の列で、子の表に同じ名前の列があるときは parentColumnName の名前、ほかは列の名前。
const nameOn = (side: Side, c: string, childNames: Set<string>) => (side === 'parent' && childNames.has(c) ? parentColumnName(c) : c);

// 目印の列の候補。文字の型の列(型の名前が char、text、clob、string のどれかを含む列)を、次の 4 段の順に並べる(同じ段の中は表の定義の順)。1 段目は子の表の、主キーでも一意の列でも親に結ぶ列でもログインした人に結ぶ列でもない列、2 段目は子の表の、一意の列のうち主キーでも親に結ぶ列でもログインした人に結ぶ列でもない列、3 段目は親の表の、主キーでも一意の列でもない列、4 段目は親の表の、一意の列のうち主キーでない列。どの段にもないときは、空の並びを返す(点検用の行は、主キーの控えで見分ける)。項目の列かは、ここでは見ない(markColumnOf が見る)。
const TEXT_TYPE = /char|text|clob|string/i;
export async function markCandidates(svc: any): Promise<MarkCol[]> {
  const all = await allColumns(svc);
  const childNames = new Set<string>((all[KIT.child.table] ?? []).map((c: { name: string }) => c.name));
  const out: MarkCol[] = [];
  const add = (side: Side, key: string, unique: string[], skip: string[]) => {
    const text = (all[tableOf(side)] ?? []).filter((c: any) => TEXT_TYPE.test(String(c.type ?? '')) && !isKey(c, key) && !skip.includes(c.name));
    for (const u of [false, true]) for (const c of text.filter((c: any) => unique.includes(c.name) === u)) out.push({ side, column: c.name, name: nameOn(side, c.name, childNames) });
  };
  add('child', KIT.child.primaryKey, KIT.child.unique.map((u: { column: string }) => u.column), [...(KIT.parent ? [KIT.parent.joinColumn] : []), ...(KIT.login ? [KIT.login.column] : [])]);
  if (KIT.parent) add('parent', KIT.parent.primaryKey, KIT.parent.unique.map((u: { column: string }) => u.column), []);
  return out;
}

// 目印の列は、候補のうち、項目の列(itemNames)でない最初の列とする。項目の列は、画面に出す点検用の値を目印で潰すので、どの段でも使わない。項目でない候補がないとき(候補がすべて項目の列か、候補がないとき)は null を返し、点検用の行を主キーの控えで見分ける。AI は選ばない。
// 絞り込みの欄が探す列が項目の列でないか(filterHoldsMark)も、ここで決める。主キーの控えで見分けるときは、この列に目印-行の番号を入れられるときだけ、目印で絞り込める。
let markColumnCache: MarkCol | null = null;
let markColumnDone = false;
let filterHoldsMark = false;
export async function markColumnOf(svc: any): Promise<MarkCol | null> {
  if (markColumnDone) return markColumnCache;
  const cand = await markCandidates(svc);
  const items = itemNames();
  const childNames = new Set<string>(((await allColumns(svc))[KIT.child.table] ?? []).map((c: { name: string }) => c.name));
  const fc = KIT.filterColumn;
  markColumnCache = cand.find((c) => !items.has(c.name)) ?? null;
  filterHoldsMark = !!fc && !items.has(nameOn(fc.side, fc.column, childNames));
  markColumnDone = true;
  return markColumnCache;
}

// 画面を目印の行に絞り込めるか。絞り込みの欄がない画面は偽。目印の列があるとき(目印の列をまだ決めていないときを含む)と、絞り込みの欄が探す列が項目の列でないときは真。主キーの控えで見分け、絞り込みの欄が探す列が項目の列のときは、その列に目印を入れないので偽。
export const canNarrow = (): boolean => !!KIT.filter && (!markColumnDone || markColumnCache !== null || filterHoldsMark);

// 主キーの控え。目印の列がないときに、入れた点検用の行の主キーを、子の表と親の表ごとに書くファイル(work/worst-case/inserted-keys.json)。消すときと、前の実行の点検用の行を消すときに、この主キーで消す。
const KEYS_FILE = fileURLToPath(new URL('./inserted-keys.json', import.meta.url));
// child と parent は主キーの並び、rows は表ごとに、入った行の値(主キーと同じ並び)。
type Keys = { child: unknown[]; parent: unknown[]; rows: { child: Row[]; parent: Row[] } };
export function readKeys(): Keys {
  const list = (v: any) => (Array.isArray(v) ? v : []);
  try {
    const k = JSON.parse(readFileSync(KEYS_FILE, 'utf8'));
    return { child: list(k?.child), parent: list(k?.parent), rows: { child: list(k?.rows?.child), parent: list(k?.rows?.parent) } };
  } catch (e) { return { child: [], parent: [], rows: { child: [], parent: [] } }; }
}
const writeKeys = (k: Keys) => writeFileSync(KEYS_FILE, JSON.stringify(k, null, 2) + '\n');
// この実行(このテストのプロセス)が控えに書いた主キー(「<side>:<主キーの JSON の字>」)。前の実行が書いた主キーだけを、checkKept で確かめるため。
const ownKeys = new Set<string>();

// 控えに主キーと入った行の値を足す。入れるたびに書き、途中で止まっても、入れた行を次の実行で消せるようにする。
function addKeys(side: Side, keys: unknown[], rows: Row[]): void {
  const k = readKeys();
  k[side].push(...keys);
  k.rows[side].push(...rows);
  writeKeys(k);
  for (const id of keys) ownKeys.add(side + ':' + JSON.stringify(id));
}

// 前の実行が書いた控えの主キーの行が、控えに書いた行の値のままかを確かめる。違うときは、テスト用の DB を立て直して、同じ主キーがほかの行に使われたことがあるので、消さずに止まる。この実行が書いた主キーは見ない。
async function checkKept(svc: any, k: Keys): Promise<void> {
  for (const [side, table, key] of [['child', KIT.child.table, KIT.child.primaryKey], ...(KIT.parent ? [['parent', KIT.parent.table, KIT.parent.primaryKey]] : [])] as [Side, string, string][]) {
    for (const [i, id] of k[side].entries()) {
      const was = k.rows[side][i];
      if (!was || ownKeys.has(side + ':' + JSON.stringify(id))) continue;
      const now: Row[] = await svc.selectRows(table, { [key]: id });
      if (now.length > 1 || (now.length === 1 && Object.keys(was).some((c) => JSON.stringify(was[c]) !== JSON.stringify(now[0][c])))) throw new Error('主キーの控え(' + KEYS_FILE + ')の ' + table + '.' + key + ' が ' + JSON.stringify(id) + ' の行が、控えに書いた点検用の行と違う(テスト用の DB を立て直したことがある)。控えの行を確かめてから、控えのファイルを消して、実行し直す');
    }
  }
}

// 控えの主キーで、子から親の順に消し、控えを空にする。前の実行が書いた主キーは、先に checkKept で確かめる。親の行は、控えの主キーと parentIds を合わせ、その行に親に結ぶ列 joinColumn で結ぶ子の行も消す(子の主キーを控えに書く前に止まったときの子の行を消すため)。消せないときは、控えを残して止まる。
async function removeKeyed(svc: any, parentIds: unknown[]): Promise<void> {
  const k = readKeys();
  await checkKept(svc, k);
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  const pids: unknown[] = [...k.parent];
  for (const id of parentIds) if (!pids.some((p) => same(p, id))) pids.push(id);
  if (k.child.length) {
    const d = await svc.deleteRows(KIT.child.table, k.child.map((id) => ({ [KIT.child.primaryKey]: id })));
    if (d.failed.length) throw new Error('行を消せない: ' + d.failed[0].reason);
  }
  if (KIT.parent && pids.length) {
    const c = await svc.deleteRows(KIT.child.table, pids.map((id) => ({ [KIT.parent.joinColumn]: id })));
    if (c.failed.length) throw new Error('行を消せない: ' + c.failed[0].reason);
    const p = await svc.deleteRows(KIT.parent.table, pids.map((id) => ({ [KIT.parent.primaryKey]: id })));
    if (p.failed.length) throw new Error('親の行を消せない: ' + p.failed[0].reason);
  }
  writeKeys({ child: [], parent: [], rows: { child: [], parent: [] } });
}

// 表の今の主キーの値の集まり(JSON の字)。主キーを返さない insertRows のときに、入れる前とあとの差で、入れた行の主キーを決めるため。
async function keySet(svc: any, table: string, key: string): Promise<Set<string>> {
  return new Set<string>(((await svc.selectRows(table)) as Row[]).map((r) => JSON.stringify(r[key])));
}

// 入れた行の主キーの値を、入れた行の順に返し、主キーの控えに書く。値は、insertRows が返した行の主キー、ないときは入れた行の主キー(合わせ方の keys が入れた値)とする。どちらもない行があるときは、入れる前の主キーの集まり pre と、入れたあとの selectRows の主キーの差で決め、差の数が入った行の数と違うときは止まる。差で決めたときは、行との対応が決まらないので ordered を偽にする。
async function keptKeys(svc: any, side: Side, table: string, key: string, sent: Row[], got: Row[], pre: Set<string>): Promise<{ keys: unknown[]; ordered: boolean }> {
  const g: Row[] = Array.isArray(got) ? got : [];
  const keys = sent.map((s, k) => (g[k] && g[k][key] != null ? g[k][key] : s[key] != null ? s[key] : undefined));
  if (!keys.some((k) => k === undefined)) {
    // 控えに書く行の値は、返った行か、返った行が主キーを持たないときは、その主キーで selectRows で読んだ行とする(DB が持つ値の形で比べるため)。
    const rows: Row[] = [];
    for (const [k, id] of keys.entries()) rows.push(g[k] && g[k][key] != null ? g[k] : ((await svc.selectRows(table, { [key]: id })) as Row[])[0] ?? {});
    addKeys(side, keys, rows);
    return { keys, ordered: true };
  }
  const fresh = ((await svc.selectRows(table)) as Row[]).filter((r) => !pre.has(JSON.stringify(r[key])));
  if (fresh.length !== sent.length) throw new Error('表 ' + table + ' に入れた点検用の行の主キー ' + key + ' を、insertRows の返り値からも、入れる前とあとの selectRows の差からも決められず(入った行 ' + sent.length + ' 行、増えた主キー ' + fresh.length + ' 個)、点検用の行を見分けられない。DB の道では扱えない');
  addKeys(side, fresh.map((r) => r[key]), fresh);
  return { keys: fresh.map((r) => r[key]), ordered: sent.length <= 1 };
}

// 点検の前に、前の実行の主キーの控えが残っていれば、その主キーで消す(removeKeyed が、控えに書いた行の値のままかを先に確かめる)。そのあと、頭が WC の行が 1 行でもあれば止まる。目印の列は、項目がまだ決まらないことがあるので、候補のすべての列(子の表と親の表)で数える。絞り込みの欄が探す列が候補にないときは、その列(子の表か親の表)も数える。
export async function leftover(svc: any): Promise<void> {
  const k = readKeys();
  if (k.child.length || k.parent.length) await removeKeyed(svc, []);
  let n = 0;
  const cols: { side: Side; column: string }[] = await markCandidates(svc);
  const fc = KIT.filterColumn;
  if (fc && !cols.some((c) => c.side === fc.side && c.column === fc.column)) cols.push({ side: fc.side, column: fc.column });
  for (const c of cols) n += await svc.countWhere(tableOf(c.side), { [c.column]: { prefix: 'WC' } });
  if (n > 0) throw new Error('頭が WC の行が ' + n + ' 行残っている。消してから実行し直す');
}

// 行を入れる表ごとの件数。
export async function counts(svc: any): Promise<Record<string, number>> {
  const out: Record<string, number> = { [KIT.child.table]: await svc.countWhere(KIT.child.table) };
  if (KIT.parent) out[KIT.parent.table] = await svc.countWhere(KIT.parent.table);
  return out;
}

const order = (a: any, b: any) => (typeof a === 'number' && typeof b === 'number' ? a - b : String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0);

// 画面に出る子の表の行の条件。KIT.login があるときは、ログインした人に結ぶ列がその人の値(loginValue)の行、ないときは子の表の全部の行。
const shownWhere = async (svc: any): Promise<Row | null> => (KIT.login ? { [KIT.login.column]: await loginValue(svc) } : null);

// 画面に出る子の表の行の数。絞り込みの欄がない画面で、0 件と 1 件の状態を作れるかを、この数で決める。
export async function shownCount(svc: any): Promise<number> {
  const w = await shownWhere(svc);
  return w ? svc.countWhere(KIT.child.table, w) : svc.countWhere(KIT.child.table);
}

// 主キーの列か。準備の一式の listColumns は主キーかを返さないことがあるので、kit-db.json の primaryKey(表の定義の引用を根拠に持つ)でも見分ける。
const isKey = (c: { name: string; primaryKey?: boolean }, key: string) => c.primaryKey === true || c.name === key;
const NUM_TYPE = /int|num|dec|real|float|double|serial|money/i;
const BOOL_TYPE = /bool/i;

// 画面に出る子の表の行がないときの、ふだんの 1 行。準備の一式の listColumns の列の一覧から作る。主キーと値なしを許す列は null、値なしを許さない列は型ごとの決まった値(数の型は 0、真偽は false、ほかは空の文字)、ログインした人に結ぶ列はその人の値にする。親の表があるときは、結ぶ親の行を決められないので止まる。
async function builtRow(svc: any): Promise<Normal> {
  if (KIT.parent) throw new Error('画面に出る子の表 ' + KIT.child.table + ' の行がテスト用の DB になく、親の表 ' + KIT.parent.table + ' があるので、ふだんの 1 行が結ぶ親の行を決められない');
  const cols: { name: string; type: string; nullable?: boolean; primaryKey?: boolean }[] = (await allColumns(svc))[KIT.child.table] ?? [];
  if (cols.length === 0) throw new Error('画面に出る子の表 ' + KIT.child.table + ' の行がテスト用の DB になく、listColumns がこの表の列を返さないので、ふだんの 1 行を作れない');
  const child: Row = {};
  const who = await loginValue(svc);
  for (const c of cols) {
    if (KIT.login && c.name === KIT.login.column) child[c.name] = who;
    else if (isKey(c, KIT.child.primaryKey) || c.nullable === true) child[c.name] = null;
    else child[c.name] = NUM_TYPE.test(c.type) ? 0 : BOOL_TYPE.test(c.type) ? false : '';
  }
  return { child, parent: null, built: true };
}

// 親の表の列の、子の表に同じ名前の列があるときの名前。<親の表の名前(スキーマを除く)>__<列>。ふだんの 1 行は、子の表の列を上書きせず、この名前で親の表の列を並べる。名前の区切りに . を使わない(入れ子の項目として止まるため)。
export const parentColumnName = (c: string) => (KIT.parent ? KIT.parent.table.split('.').pop() : '') + '__' + c;

// ふだんの 1 行(kit-rows.json の row)。親の行の列に、子の行の列を並べる。子の表に同じ名前の列がある親の表の列は、parentColumnName の名前で持ち、子の表の値を上書きしない。
export function flatRow(normal: Normal): Row {
  const out: Row = {};
  if (normal.parent && KIT.parent) for (const [c, v] of Object.entries(normal.parent)) out[Object.hasOwn(normal.child, c) ? parentColumnName(c) : c] = v;
  return { ...out, ...normal.child };
}

// ふだんの 1 行の列ごとの、値なしを許すか(nullable)と主キーか(primaryKey)と型の名前(type)。準備の一式の listColumns が返すときだけ、既定の値を持つか(hasDefault)と長さの上限(maxLength)も持つ。row と同じく、親の表の列と子の表の列を並べ、同じ名前の列は親の表の列を parentColumnName の名前にする。
export async function columnsOf(svc: any): Promise<Record<string, { nullable: boolean; primaryKey: boolean; type: string; hasDefault?: boolean; maxLength?: number }>> {
  const all = await allColumns(svc);
  const out: Record<string, any> = {};
  const childNames = new Set<string>((all[KIT.child.table] ?? []).map((c: { name: string }) => c.name));
  const extra = (c: any) => Object.assign({}, typeof c.hasDefault === 'boolean' ? { hasDefault: c.hasDefault } : {}, typeof c.maxLength === 'number' ? { maxLength: c.maxLength } : {});
  const add = (table: string, key: string, rename: boolean) => { for (const c of all[table] ?? []) out[rename && childNames.has(c.name) ? parentColumnName(c.name) : c.name] = Object.assign({ nullable: c.nullable === true, primaryKey: isKey(c, key), type: String(c.type ?? '') }, extra(c)); };
  if (KIT.parent) add(KIT.parent.table, KIT.parent.primaryKey, true);
  add(KIT.child.table, KIT.child.primaryKey, false);
  return out;
}

// ふだんの 1 行。画面に出る子の表の行(KIT.login があるときは、その人の行)のうち主キーが最小の行と、その行が結ぶ親の行。画面に出る行がないときは、builtRow が作る。
export async function normalRow(svc: any): Promise<Normal> {
  const w = await shownWhere(svc);
  const rows: Row[] = w ? await svc.selectRows(KIT.child.table, w) : await svc.selectRows(KIT.child.table);
  if (rows.length === 0) return builtRow(svc);
  const pk = KIT.child.primaryKey;
  const child = rows.reduce((a, b) => (order(b[pk], a[pk]) < 0 ? b : a));
  if (!KIT.parent) return { child, parent: null };
  const ps: Row[] = await svc.selectRows(KIT.parent.table, { [KIT.parent.primaryKey]: child[KIT.parent.joinColumn] });
  if (ps.length !== 1) throw new Error('子の行が結ぶ親の行が 1 行でない(' + ps.length + ' 行)');
  return { child, parent: ps[0] };
}

// 値の組 1 行から、子の表の行と親の表の行を作る。値の組にない列は、ふだんの 1 行の値を使う。値の組の parentColumnName の名前の値は、親の行のその列に入れる。目印の列(markCol の side の表)には目印を、絞り込みの欄が探す列には、目印-行の番号(4 桁)を入れる(親の表の列なら親の行)。目印の列がない(markCol が null)ときは、目印を入れず、絞り込みの欄が探す列が項目の列なら、その列にも入れない(項目の値は、状態の値のまま入れる)。合わせ方の fill の列は、値なしのときだけ、その値を入れる。
export function build(normal: Normal, values: Row[], mark: string, markCol: MarkCol | null): { child: Row; parent: Row | null }[] {
  const fill = (row: Row, side: string) => { for (const f of ADJUST.fill ?? []) if (f.side === side && row[f.column] == null) row[f.column] = f.value; return row; };
  return buildRaw(normal, values, mark, markCol).map((b) => ({ child: fill(b.child, 'child'), parent: b.parent ? fill(b.parent, 'parent') : null }));
}

// 一意の列(子の表と親の表)のうち、項目の列であるもの。name は項目の名前の形、maxLength は記入の長さの上限(ないときは null)。項目でない一意の列には目印-連番を入れ、項目の一意の列は、状態の値を保って行ごとに違う値にする(distinctUnique)。
type UniqueCol = { side: Side; column: string; name: string; maxLength: number | null };
function uniqueItemList(childNames: Set<string>): UniqueCol[] {
  const items = itemNames();
  const list = (side: Side, us: { column: string; maxLength: number | null }[]) => us.map((u) => ({ side, column: u.column, name: nameOn(side, u.column, childNames), maxLength: u.maxLength })).filter((u) => items.has(u.name));
  return [...list('child', KIT.child.unique), ...(KIT.parent ? list('parent', KIT.parent.unique) : [])];
}

// 項目でない一意の列の値。目印-行の番号(記入の長さから決めた桁 digits)。桁が 3 に足りないときは、1,000 行の連番が入らないので止まる。
function uniqueMark(mark: string, i: number, u: { column: string; digits: number; maxLength: number | null }): string {
  if (u.digits < 3) throw new Error('一意の列 ' + u.column + ' の長さが ' + u.maxLength + ' 文字で、1,000 行の連番が入らない(連番の桁が ' + u.digits + ' になる)');
  return mark + '-' + String(i + 1).padStart(u.digits, '0');
}

function buildRaw(normal: Normal, values: Row[], mark: string, markCol: MarkCol | null): { child: Row; parent: Row | null }[] {
  const ck = Object.keys(normal.child);
  const pk = normal.parent ? Object.keys(normal.parent) : [];
  const own = new Set<string>(uniqueItemList(new Set<string>(ck)).map((u) => u.side + '.' + u.column));
  const fc0 = KIT.filterColumn;
  const fc = fc0 && (markCol !== null || !itemNames().has(nameOn(fc0.side, fc0.column, new Set<string>(ck)))) ? fc0 : null;
  return values.map((v, i) => {
    const named = pk.filter((c) => ck.includes(c)).map(parentColumnName);
    for (const k of Object.keys(v)) if (!ck.includes(k) && !pk.includes(k) && !named.includes(k)) throw new Error('項目 ' + k + ' が、表の列にない(ふだんの 1 行 kit-rows.json の列は、' + [...ck, ...named, ...pk].join('、') + ')');
    const child: Row = {};
    for (const c of ck) {
      if (c === KIT.child.primaryKey || (KIT.parent && c === KIT.parent.joinColumn)) continue;
      child[c] = Object.hasOwn(v, c) ? v[c] : normal.child[c];
    }
    if (markCol && markCol.side === 'child') child[markCol.column] = mark;
    const filterValue = mark + '-' + String(i + 1).padStart(4, '0');
    if (fc && fc.side === 'child') child[fc.column] = filterValue;
    for (const u of KIT.child.unique) if (!own.has('child.' + u.column)) child[u.column] = uniqueMark(mark, i, u);
    let parent: Row | null = null;
    if (normal.parent && KIT.parent) {
      parent = {};
      for (const c of pk) {
        if (c === KIT.parent.primaryKey) continue;
        parent[c] = Object.hasOwn(v, parentColumnName(c)) ? v[parentColumnName(c)] : Object.hasOwn(v, c) && !ck.includes(c) ? v[c] : normal.parent[c];
      }
      if (markCol && markCol.side === 'parent') parent[markCol.column] = mark;
      if (fc && fc.side === 'parent') parent[fc.column] = filterValue;
      for (const u of KIT.parent.unique) if (!own.has('parent.' + u.column)) parent[u.column] = uniqueMark(mark, i, u);
    }
    return { child, parent };
  });
}

// 項目の一意の列の値の、置き換える末尾の文字の数。行の番号を、この桁の数で入れる。
export const UNIQUE_TAIL = 4;

// 項目の一意の列の、行ごとに違う値。状態の値の末尾 UNIQUE_TAIL 文字(文字は Unicode の 1 字ずつで数える)を、番号 n の 4 桁に置き換える。長さの上限 max を超えるときは、頭を詰める。上限が 4 文字に足りないときと、番号が 4 桁を超えるときは止まる。
export function uniqueTail(v: string, n: number, max: number | null, column: string): string {
  const no = String(n).padStart(UNIQUE_TAIL, '0');
  if (no.length > UNIQUE_TAIL) throw new Error('一意の項目の列 ' + column + ' に、行ごとに違う値を ' + (10 ** UNIQUE_TAIL - 1) + ' 通りより多く作れない');
  if (max !== null && max < UNIQUE_TAIL) throw new Error('一意の項目の列 ' + column + ' の長さの上限 ' + max + ' 文字に、行ごとに違う値が入らない');
  const chars = [...v];
  const head = chars.slice(0, Math.max(0, chars.length - UNIQUE_TAIL));
  return head.slice(0, max === null ? head.length : max - UNIQUE_TAIL).join('') + no;
}

// 項目の一意の列の値を、行ごとに違う値にする。値が、同じ組の前の行か、テスト用の DB にすでにある行と重なるときだけ、uniqueTail で置き換える(重ならない値は、状態の値を保つため、そのまま入れる)。番号は 1 から振り、置き換えた値も重なれば進める。長さの上限は、記入の maxLength、ないときは準備の一式の listColumns の maxLength とする。文字でない値と値なしは変えない。
async function distinctUnique(svc: any, built: { child: Row; parent: Row | null }[], normal: Normal): Promise<void> {
  const all = await allColumns(svc);
  for (const u of uniqueItemList(new Set<string>(Object.keys(normal.child)))) {
    const table = tableOf(u.side);
    const col = (all[table] ?? []).find((c: any) => c.name === u.column);
    const max = u.maxLength ?? (col && typeof col.maxLength === 'number' ? col.maxLength : null);
    const used = new Set<string>();
    let n = 0;
    for (const b of built) {
      const row = u.side === 'child' ? b.child : b.parent;
      if (!row || typeof row[u.column] !== 'string') continue;
      let x: string = row[u.column];
      while (used.has(x) || (await svc.countWhere(table, { [u.column]: x })) > 0) { n++; x = uniqueTail(row[u.column], n, max, table + '.' + u.column); }
      used.add(x);
      row[u.column] = x;
    }
  }
}

// 測る道具に渡す、点検用の行ごとの値の文字(measure-breaks.js の rowStrings と同じ並び)。項目の一意の列の文字の値は、重なるときに末尾を番号に置き換えて入れるので、置き換えない頭の文字(3 文字以上のとき)で探す。頭が 3 文字に足りない短い値は、値のまま探す。
export function rowProbes(values: any, normal: Normal): string[][] {
  const names = new Map<string, string>();
  try { for (const it of read('items.json').items ?? []) names.set(it.label, it.name); } catch (e) { /* items.json がないときは、置き換えない */ }
  const uniq = new Set<string>(uniqueItemList(new Set<string>(Object.keys(normal.child))).map((u) => u.name));
  const head = (s: string) => { const c = [...s]; return c.length - UNIQUE_TAIL >= 3 ? c.slice(0, c.length - UNIQUE_TAIL).join('') : s; };
  return values.sets.worst.map((row: Row, i: number) => values.values.filter((v: any) => v.state === 'worst' && v.row === i).flatMap((v: any) => {
    const name = names.get(v.item) ?? '';
    return uniq.has(name) && typeof row[name] === 'string' ? v.search.map(head) : v.search;
  }));
}

// 主キーの列の長さの上限。準備の一式の listColumns が maxLength を返すときだけ数、ほかは null。
async function keyLength(svc: any, table: string, key: string): Promise<number | null> {
  const c = ((await allColumns(svc))[table] ?? []).find((x: any) => x.name === key);
  return c && typeof c.maxLength === 'number' ? c.maxLength : null;
}

// 文字の主キーの値。目印-行の番号(4 桁)とし、長さの上限が足りないときは、頭 W と目印の頭と番号を長さに詰める。5 文字に足りないときは作れないので止まる。
export function markKey(mark: string, n: number, len: number | null): string {
  const no = String(n).padStart(4, '0');
  const full = mark + '-' + no;
  if (len === null || full.length <= len) return full;
  if (len < 5) throw new Error('主キーの長さの上限 ' + len + ' 文字に、点検用の行の値が入らない');
  return 'W' + mark.slice(2, 2 + len - 1 - no.length) + no;
}

// 数の主キーの、今の最大の値。準備の一式が maxOf を持つときはそれを使い、持たないときは selectRows で読んだ行から決める。行がないときは 0。
export async function maxKey(svc: any, table: string, key: string): Promise<number> {
  if (typeof svc.maxOf === 'function') return Number((await svc.maxOf(table, key)) ?? 0);
  const rows: Row[] = await svc.selectRows(table);
  return rows.reduce((m, r) => (typeof r[key] === 'number' && r[key] > m ? r[key] : m), 0);
}

// 合わせ方の keys に従い、主キーを振らない表の行に主キーの値を入れる。mark は、目印-行の番号の文字で、入れる前に同じ値の行があれば番号を進める。max は、今の最大の値の続きの数。
async function assignKeys(svc: any, rows: Row[], side: 'child' | 'parent', table: string, key: string, mark: string): Promise<void> {
  const way = ADJUST.keys?.[side];
  if (way === 'max') { const top = await maxKey(svc, table, key); rows.forEach((r, i) => { r[key] = top + i + 1; }); return; }
  if (way !== 'mark') return;
  const len = await keyLength(svc, table, key);
  const used = new Set<string>();
  let n = 0;
  for (const r of rows) {
    let v = '';
    do { n++; v = markKey(mark, n, len); } while (used.has(v) || (await svc.countWhere(table, { [key]: v })) > 0);
    used.add(v);
    r[key] = v;
  }
}

// アダプタの patchRow が変えてはいけない列。項目の列(itemNames)、目印と絞り込みの列、一意の列、主キー、親に結ぶ列、ログインした人に結ぶ列。目印と絞り込みの列は、その列がある表(side)の行でだけ守る。
function guarded(side: Side, markCol: MarkCol | null): (c: string) => boolean {
  const items = itemNames();
  const here = (m: { side: string; column: string } | null) => (m && m.side === side ? [m.column] : []);
  const fixed = new Set<string>(side === 'child'
    ? [...here(markCol), KIT.child.primaryKey, ...KIT.child.unique.map((u: { column: string }) => u.column), ...(KIT.parent ? [KIT.parent.joinColumn] : []), ...(KIT.login ? [KIT.login.column] : []), ...here(KIT.filterColumn)]
    : [...here(markCol), ...(KIT.parent ? [KIT.parent.primaryKey, ...KIT.parent.unique.map((u: { column: string }) => u.column)] : []), ...here(KIT.filterColumn)]);
  return (c) => fixed.has(c) || items.has(c) || (side === 'parent' && items.has(parentColumnName(c)));
}

// アダプタの patchRow で行を直す。直した行が、変えてはいけない列の値を 1 字でも変えたか、列を消したときは止まる。patchRow が値を返さないときは、行をそのまま使う。
export async function patchRows(rows: Row[], side: Side, table: string, markCol: MarkCol | null): Promise<Row[]> {
  const keep = guarded(side, markCol);
  const out: Row[] = [];
  for (const [index, row] of rows.entries()) {
    const got = await ADAPTER.patchRow(JSON.parse(JSON.stringify(row)), { side, table, index, kit: KIT });
    if (got === undefined || got === null) { out.push(row); continue; }
    for (const c of Object.keys(row)) {
      if (!keep(c)) continue;
      if (!Object.hasOwn(got, c) || JSON.stringify(got[c]) !== JSON.stringify(row[c])) throw new Error('アダプタの patchRow が、変えてはいけない列 ' + table + '.' + c + ' の値を変えた(直してよいのは、項目でない列だけ)');
    }
    out.push(got);
  }
  return out;
}

// 組み立てた子の行の、ログインした人に結ぶ列に、その人の値(loginValue)を入れる。kit-rows.json を書いたあとにテスト用の環境を立て直しても、今の DB のその人の値で入れるため。
async function withLogin(svc: any, built: { child: Row; parent: Row | null }[]): Promise<{ child: Row; parent: Row | null }[]> {
  if (!KIT.login) return built;
  const who = await loginValue(svc);
  for (const b of built) b.child[KIT.login.column] = who;
  return built;
}

// 入れる行を組み立てる。build で行を作り、ログインした人に結ぶ列にその人の値を入れ、項目の一意の列を行ごとに違う値にする。行を入れる処理と、調べる道具が、同じ行を使うため。
async function prepared(svc: any, normal: Normal, values: Row[], mark: string, markCol: MarkCol | null): Promise<{ child: Row; parent: Row | null }[]> {
  const built = await withLogin(svc, build(normal, JSON.parse(JSON.stringify(values)), mark, markCol));
  await distinctUnique(svc, built, normal);
  return built;
}

// 状態の行を入れる。親があるときは、親の行を先に入れ、返った主キーを子の行の joinColumn に入れる。入れる前に、合わせ方の keys で主キーの値を入れ、アダプタの patchRow で行を直す。DB が受け付けなかった行は、行の番号と DB の理由を返す。
// 目印の列がないときは、入れるたびに、入った行の主キーを主キーの控えに書く(keptKeys)。親の行の主キーを返り値から取れず、2 行以上の子の行をどの親の行に結ぶかが決まらないときは、控えを書いてから止まる。
export async function insertState(svc: any, normal: Normal, values: Row[], mark: string, parentIds: unknown[]): Promise<{ index: number; reason: string }[]> {
  const markCol = await markColumnOf(svc);
  const keyed = markCol === null;
  const built = await prepared(svc, normal, values, mark, markCol);
  if (KIT.parent) {
    const ps = await patchRows(built.map((b) => b.parent as Row), 'parent', KIT.parent.table, markCol);
    await assignKeys(svc, ps, 'parent', KIT.parent.table, KIT.parent.primaryKey, mark);
    ps.forEach((p, i) => { built[i].parent = p; });
  }
  const cs = await patchRows(built.map((b) => b.child), 'child', KIT.child.table, markCol);
  await assignKeys(svc, cs, 'child', KIT.child.table, KIT.child.primaryKey, mark);
  cs.forEach((c, i) => { built[i].child = c; });
  const rejected: { index: number; reason: string }[] = [];
  let live = built.map((_, i) => i);
  if (KIT.parent) {
    const pre = keyed ? await keySet(svc, KIT.parent.table, KIT.parent.primaryKey) : null;
    const r = await svc.insertRows(KIT.parent.table, built.map((b) => b.parent));
    const bad = new Set<number>(r.failed.map((f: any) => f.index));
    for (const f of r.failed) rejected.push({ index: f.index, reason: f.reason });
    live = live.filter((i) => !bad.has(i));
    let ids: unknown[] = live.map((_, k) => r.inserted[k]?.[KIT.parent.primaryKey]);
    if (pre) {
      const kept = await keptKeys(svc, 'parent', KIT.parent.table, KIT.parent.primaryKey, live.map((i) => built[i].parent as Row), r.inserted, pre);
      if (!kept.ordered) throw new Error('親の表 ' + KIT.parent.table + ' に入れた点検用の行の主キー ' + KIT.parent.primaryKey + ' を insertRows の返り値から取れず、子の行をどの親の行に結ぶかが決まらない。DB の道では扱えない');
      ids = kept.keys;
    }
    live.forEach((i, k) => {
      parentIds.push(ids[k]);
      built[i].child[KIT.parent.joinColumn] = ids[k];
    });
  }
  const cpre = keyed ? await keySet(svc, KIT.child.table, KIT.child.primaryKey) : null;
  const c = await svc.insertRows(KIT.child.table, live.map((i) => built[i].child));
  for (const f of c.failed) rejected.push({ index: live[f.index], reason: f.reason });
  if (cpre) {
    const bad = new Set<number>(c.failed.map((f: any) => f.index));
    await keptKeys(svc, 'child', KIT.child.table, KIT.child.primaryKey, live.filter((_, k) => !bad.has(k)).map((i) => built[i].child), c.inserted, cpre);
  }
  return rejected.sort((a, b) => a.index - b.index);
}

// 点検用の行を、子から親の順に消す。目印の列がないときは、主キーの控えの主キーで消す(removeKeyed)。目印の列が子の表にあるときは、目印を持つ子の行を消す。親の表にあるときは、目印を持つ親の行を selectRows で読み、その行とこの実行で入れた親の行(parentIds)に、親に結ぶ列 joinColumn で結ぶ子の行を消す。そのあと、それらの親の行を消す。
export async function removeMarked(svc: any, mark: string, parentIds: unknown[]): Promise<void> {
  const m = await markColumnOf(svc);
  if (m === null) { await removeKeyed(svc, parentIds); parentIds.length = 0; return; }
  const ids: unknown[] = [...parentIds];
  if (m.side === 'parent' && KIT.parent) {
    for (const p of await svc.selectRows(KIT.parent.table, { [m.column]: { prefix: mark } })) if (!ids.includes(p[KIT.parent.primaryKey])) ids.push(p[KIT.parent.primaryKey]);
    const d = ids.length ? await svc.deleteRows(KIT.child.table, ids.map((id) => ({ [KIT.parent.joinColumn]: id }))) : { failed: [] };
    if (d.failed.length) throw new Error('行を消せない: ' + d.failed[0].reason);
  } else {
    const d = await svc.deleteRows(KIT.child.table, [{ [m.column]: { prefix: mark } }]);
    if (d.failed.length) throw new Error('行を消せない: ' + d.failed[0].reason);
  }
  if (KIT.parent && ids.length) {
    const p = await svc.deleteRows(KIT.parent.table, ids.map((id) => ({ [KIT.parent.primaryKey]: id })));
    if (p.failed.length) throw new Error('親の行を消せない: ' + p.failed[0].reason);
  }
  parentIds.length = 0;
}

// 一覧の部品(入れる欄と押すボタン)が画面にあり、押せる状態(disabled でなく、aria-disabled が true でない)になるまで待つ上限(ミリ秒)。
const CONTROLS_MS = 15_000;

// 入れる欄 field と、押すボタン button(null のときは見ない)が押せる状態になるまで、300 ミリ秒ごとに CONTROLS_MS まで待つ。なったら true、ならなければ false を返す。一覧の部品ができあがる前に検索を押して、行が出ないまま進まないため。
// セレクタは、オブジェクトでなく JSON の文字で browser.evaluate に渡す。テスト make-db-tests.test.js の偽のブラウザは、オブジェクトの引数を受けた evaluate を、目印を入れて送る narrow の呼び出しとして数えるので、文字で渡すと、偽のブラウザが、この待ちの呼び出しを narrow の呼び出しと見分けられるため。
export async function waitControls(browser: any, field: string, button: string | null, limit = CONTROLS_MS): Promise<boolean> {
  const end = Date.now() + limit;
  for (;;) {
    const ready: boolean = await browser.evaluate((s: string) => {
      const a = JSON.parse(s);
      const usable = (q: string | null) => { if (!q) return true; const e = document.querySelector(q) as any; return !!e && !e.disabled && e.getAttribute('aria-disabled') !== 'true'; };
      return usable(a.field) && usable(a.button);
    }, JSON.stringify({ field, button }));
    if (ready) return true;
    if (Date.now() >= end) return false;
    await sleep(300);
  }
}

// 画面を、目印の行だけに絞り込む。入れる欄と押すボタンが押せる状態になるまで待ってから(waitControls)、入れる欄に目印を入れ、送る操作(enter はフォームの送信、click はボタンの押下)を行う。絞り込めたときは true、絞り込めないときは false を返す。絞り込みの欄がない画面(KIT.filter が null)と、点検用の行が絞り込みの欄が探す列に目印を持たない画面(canNarrow が偽)は、何も操作せずに false を返す。
export async function narrow(browser: any, mark: string): Promise<boolean> {
  const F: any = KIT.filter;
  if (!F || !canNarrow()) return false;
  if (!(await waitControls(browser, F.field, F.submit === 'click' ? F.button : null))) return false;
  return browser.evaluate((a: { field: string; submit: string; button: string | null; mark: string }) => {
    const f = document.querySelector(a.field) as any;
    if (!f) return false;
    const set = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(f), 'value')?.set;
    if (set) set.call(f, a.mark); else f.value = a.mark;
    f.dispatchEvent(new Event('input', { bubbles: true }));
    f.dispatchEvent(new Event('change', { bubbles: true }));
    if (a.submit === 'click') {
      const b = a.button ? (document.querySelector(a.button) as any) : null;
      if (!b) return false;
      b.click();
      return true;
    }
    if (f.form && typeof f.form.requestSubmit === 'function') { f.form.requestSubmit(); return true; }
    for (const t of ['keydown', 'keypress', 'keyup']) f.dispatchEvent(new KeyboardEvent(t, { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true }));
    return true;
  }, { field: F.field, submit: F.submit, button: F.button, mark });
}

// 準備情報の画面の部品「表示し終わったことの見分け方」の部品を待つ。visible は出るまで、hidden は消えるまで、15 秒まで見る。行が 0 の状態では、visible の部品(行の表示のあとに出る部品)を待たない。
async function waitReady(browser: any, rows: Row[]): Promise<void> {
  const appear = KIT.ready.kind === 'visible';
  if (appear && rows.length === 0) return;
  if (!appear) await sleep(300);
  const end = Date.now() + 15_000;
  while (Date.now() < end) {
    const has: boolean = await browser.evaluate((s: string) => document.querySelector(s) !== null, KIT.ready.selector);
    if (has === appear) return;
    await sleep(300);
  }
}

// 絞り込んだあとに行が出なければ、絞り込みをやり直すまでの待ち(ミリ秒)。
const RETRY_MS = 5_000;

// 300 ミリ秒ごとに画面の文字を読む。行がある状態は、行の値の文字のどれかが出るまで、0 行の状態は、文字が 3 回続けて変わらなくなるまで見る。待ちの上限(ミリ秒)までに出たら true、出なければ false を返す。
export async function waitRows(browser: any, rows: Row[], limit = 15_000): Promise<boolean> {
  const needles = rows.slice(0, 20).flatMap((r) => Object.values(r)).filter((v): v is string => typeof v === 'string' && v.length > 0);
  const end = Date.now() + limit;
  let last: string | null = null, same = 0;
  while (Date.now() < end) {
    const text: string = await browser.evaluate(() => document.body.innerText);
    if (rows.length > 0) { if (needles.some((n) => text.includes(n))) return true; }
    else { same = text === last ? same + 1 : 1; last = text; if (same >= 3) return true; }
    await sleep(300);
  }
  return false;
}

// 絞り込みのやり直し。合わせ方の narrow がないときは、5 秒待って 3 回まで、開き直さない。
const NARROW = Object.assign({ tries: 3, waitMs: RETRY_MS, reopen: false }, ADJUST.narrow ?? {});

// アダプタの 4 つの差し込み口に渡す値。KIT は書き換えられない。
const hookCtx = (app: any, browser: any, mark: string, rows: Row[]) => ({ app, browser, mark, rows: JSON.parse(JSON.stringify(rows)), kit: KIT });

// 画面を開けたかの確かめ(ふだんの 1 行を読むテストの初めだけで使う)。絞り込みの欄(送る操作がボタンの押下のときは、そのボタンも)か、表示し終わったことの目印の部品(kind が visible のとき)のどちらかが、15 秒以内に画面に出なければ、その利用者で画面を開けないので、「画面を開く利用者で画面を開けない(画面の本文: <先頭 80 字>)」の Error を投げる。見る部品がない画面(絞り込みの欄がなく、目印が hidden)は確かめない。
export async function assertScreenUsable(browser: any, limit = CONTROLS_MS): Promise<void> {
  const F: any = KIT.filter, R: any = KIT.ready;
  const spec = { field: F ? F.field : null, button: F && F.submit === 'click' ? F.button : null, mark: R && R.kind === 'visible' ? R.selector : null };
  if (!spec.field && !spec.mark) return;
  const end = Date.now() + limit;
  for (;;) {
    const ok: boolean = await browser.evaluate((s: string) => {
      const a = JSON.parse(s);
      const has = (q: string | null) => !!q && document.querySelector(q) !== null;
      return (has(a.field) && (!a.button || has(a.button))) || has(a.mark);
    }, JSON.stringify(spec));
    if (ok) return;
    if (Date.now() >= end) break;
    await sleep(300);
  }
  const body: string = await browser.evaluate(() => document.body.innerText);
  throw new Error('画面を開く利用者で画面を開けない(画面の本文: ' + [...body.replace(/\s+/g, ' ').trim()].slice(0, 80).join('') + ')');
}

// 画面を開く。開いたあとに、アダプタの afterOpen を呼ぶ。
async function openScreen(app: any, browser: any, mark: string, rows: Row[]): Promise<void> {
  await app.open(KIT.screen);
  await ADAPTER.afterOpen(hookCtx(app, browser, mark, rows));
}

// 絞り込む。アダプタの narrow が真偽を返すときは、それを使い、返さないときは、雛形の narrow で絞り込む。
async function narrowWith(app: any, browser: any, mark: string, rows: Row[]): Promise<boolean> {
  const r = await ADAPTER.narrow(hookCtx(app, browser, mark, rows));
  return typeof r === 'boolean' ? r : narrow(browser, mark);
}

// 行が出るのを待つ。アダプタの waitShown が真偽を返すときは、それを使い、返さないときは、雛形の waitRows で待つ。
async function waitWith(app: any, browser: any, mark: string, rows: Row[], limit: number): Promise<boolean> {
  const r = await ADAPTER.waitShown(Object.assign(hookCtx(app, browser, mark, rows), { limit }));
  return typeof r === 'boolean' ? r : waitRows(browser, rows, limit);
}

// 画面を開き、目印の行に絞り込み、行が出るまで待つ。絞り込みの欄がある画面で行を見る状態は、絞り込んだあと NARROW.waitMs で行が出なければ、絞り込みをやり直す(NARROW.tries 回まで)。NARROW.reopen が真のときは、それでも出なければ、開き直して同じことをする。絞り込めたかを返す。
export async function show(app: any, browser: any, mark: string, rows: Row[]): Promise<boolean> {
  await openScreen(app, browser, mark, rows);
  const narrowed = await narrowWith(app, browser, mark, rows);
  await waitReady(browser, rows);
  if (!narrowed || rows.length === 0) { await waitWith(app, browser, mark, rows, 15_000); return narrowed; }
  for (let round = 0; round < (NARROW.reopen ? 2 : 1); round++) {
    if (round > 0) { await openScreen(app, browser, mark, rows); await narrowWith(app, browser, mark, rows); await waitReady(browser, rows); }
    if (await waitWith(app, browser, mark, rows, NARROW.waitMs)) return narrowed;
    for (let i = 0; i < NARROW.tries; i++) {
      await narrowWith(app, browser, mark, rows);
      if (await waitWith(app, browser, mark, rows, NARROW.waitMs)) return narrowed;
    }
  }
  return narrowed;
}

// 失敗の種類と中身。測るテストが、tag を持つ Error のときだけ、failure.json に書く。
export function failureOf(e: any): { tag: string; detail: unknown } | null {
  return e && ['not-shown', 'all-rejected', 'unknown-headings'].includes(e.tag) ? { tag: e.tag, detail: e.detail ?? null } : null;
}

// ある状態で、DB が点検用の行を 1 行も受け付けなかったときの Error(tag all-rejected)。行が 0 の状態と、処理が止まる値の状態は、見ない(処理が止まる値は、DB が受け付けないことがあるため)。
export function allRejectedError(state: string, rows: number, rejected: { index: number; reason: string }[]): Error | null {
  if (rows === 0 || state === 'stop' || state === 'empty' || rejected.length < rows) return null;
  return Object.assign(new Error('DB が、状態 ' + state + ' の点検用の行を 1 行も受け付けなかった(' + rejected[0].reason + ')'), { tag: 'all-rejected', detail: { state, reason: rejected[0].reason } });
}

// 調べる道具(行が出ないとき)。状態の 1 行目を入れたあとに呼ぶ。開いて絞り込み、出なければ絞り込みだけを 5 回までやり直し、それでも出なければ開き直して同じことをする。1 回ごとの、やり方 way(narrow か reopen)と、出たか shown と、待った秒 seconds を返す。
export async function probeShown(app: any, browser: any, mark: string, rows: Row[], waitMs = 5_000): Promise<{ way: string; shown: boolean; seconds: number }[]> {
  const tries: { way: string; shown: boolean; seconds: number }[] = [];
  for (const way of ['narrow', 'reopen']) {
    await openScreen(app, browser, mark, rows);
    for (let i = 0; i < 6; i++) {
      const t0 = Date.now();
      await narrowWith(app, browser, mark, rows);
      if (i === 0) await waitReady(browser, rows);
      const shown = await waitWith(app, browser, mark, rows, waitMs);
      tries.push({ way, shown, seconds: Math.round((Date.now() - t0) / 100) / 10 });
      if (shown) return tries;
    }
  }
  return tries;
}

// 主キーが文字の型か。文字の主キーは、DB が値を振らない。
const TEXT_KEY = /char|text|clob|string|uuid/i;

// 調べる道具(DB が受け付けないとき)。状態の 1 行目を、行を入れる処理と同じく組み立て(入れない)、列の一覧と突き合わせて、値なし(値がなく、値なしを許さず、既定の値を持たない列)、長さ(長さの上限を超える列)、採番なしの主キー(既定の値を持つと分かる主キーを除き、文字の型か、既定の値を持たないと分かる主キーで、値がない列)、一意の重なり(一意の列で、テスト用の DB に同じ値の行がある列)に当たる列を、親の表、子の表の順に返す。子の表の親に結ぶ列は見ない(親の行を入れたあとに、返った主キーを入れる列で、組み立てた時点ではいつも値がないため)。DB の誤りの文は読まない(DB ごとに文が違うため)。
export async function probeRejected(svc: any, normal: Normal, values: Row[], mark: string): Promise<{ table: string; column: string; why: string; type: string }[]> {
  const first = (await prepared(svc, normal, values.slice(0, 1), mark, await markColumnOf(svc)))[0];
  const all = await allColumns(svc);
  const out: { table: string; column: string; why: string; type: string }[] = [];
  const look = async (row: Row | null, table: string, key: string, unique: string[], skip: string[]) => {
    if (!row) return;
    for (const c of all[table] ?? []) {
      if (skip.includes(c.name)) continue;
      const v = row[c.name], type = String(c.type ?? '');
      if (isKey(c, key)) { if (v == null && c.hasDefault !== true && (TEXT_KEY.test(type) || c.hasDefault === false)) out.push({ table, column: c.name, why: '採番なしの主キー', type }); continue; }
      if (v == null && c.nullable === false && c.hasDefault !== true) out.push({ table, column: c.name, why: '値なし', type });
      else if (typeof v === 'string' && typeof c.maxLength === 'number' && [...v].length > c.maxLength) out.push({ table, column: c.name, why: '長さ', type });
      else if (v != null && unique.includes(c.name) && (await svc.countWhere(table, { [c.name]: v })) > 0) out.push({ table, column: c.name, why: '一意の重なり', type });
    }
  };
  const names = (us: { column: string }[]) => us.map((u) => u.column);
  if (KIT.parent) await look(first.parent, KIT.parent.table, KIT.parent.primaryKey, names(KIT.parent.unique), []);
  await look(first.child, KIT.child.table, KIT.child.primaryKey, names(KIT.child.unique), KIT.parent ? [KIT.parent.joinColumn] : []);
  return out;
}

// ブラウザの中で動く。点検する範囲の見える列の見出し(th と role=columnheader)ごとに、その列の行の文字が、ふだんの 1 行の値のどれかを含むかを返す。
function headingCells(o: { scope: string; needles: string[] }): { heading: string; holdsRowValue: boolean }[] {
  const root = o.scope ? document.querySelector(o.scope) : document.body;
  if (!root) return [];
  const flat = (e: Element | null) => (e ? ((e as HTMLElement).innerText || e.textContent || '') : '').replace(/[ \t\r\n]+/g, ' ').trim();
  const shown = (e: Element) => { const s = getComputedStyle(e), r = e.getBoundingClientRect(); return s.display !== 'none' && s.visibility !== 'hidden' && r.width > 0 && r.height > 0; };
  const out: { heading: string; holdsRowValue: boolean }[] = [];
  for (const h of [root, ...root.querySelectorAll('*')].filter((e) => e.matches('th, [role="columnheader"]') && shown(e))) {
    const heading = flat(h);
    if (!heading || out.some((x) => x.heading === heading)) continue;
    const idx = [...(h.parentElement?.children ?? [])].indexOf(h);
    const table = h.closest('table');
    const grid = table ? null : h.closest('[role="grid"], [role="table"], [role="treegrid"]');
    const rows: Element[] = table ? [...table.querySelectorAll('tr')].filter((r) => !r.contains(h)) : grid ? [...grid.querySelectorAll('[role="row"]')].filter((r) => !r.contains(h)) : [];
    const texts = rows.map((r) => flat(r.children[idx] ?? null)).filter(Boolean);
    out.push({ heading, holdsRowValue: texts.some((t) => o.needles.some((n) => t.includes(n))) });
  }
  return out;
}

// 調べる道具(項目にない見出しがあるとき)。ふだんの状態の 1 行を入れたあとに呼ぶ。画面を開いて絞り込み、点検する範囲の列ごとに、見出しと、列の行の文字がふだんの 1 行の値を含むか(holdsRowValue)を返す。
export async function probeHeadings(app: any, browser: any, mark: string, rows: Row[], normalRowFlat: Row, scope: string): Promise<{ heading: string; holdsRowValue: boolean }[]> {
  await show(app, browser, mark, rows);
  const needles = Object.values(normalRowFlat).filter((v) => (typeof v === 'string' && v.trim() !== '') || typeof v === 'number').map((v) => String(v).trim());
  return browser.evaluate(headingCells, { scope, needles });
}
