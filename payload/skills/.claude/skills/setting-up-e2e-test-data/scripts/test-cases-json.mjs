#!/usr/bin/env node
// 目的: テストケースの JSON、テストデータの計画の JSON、突き合わせの JSON、テストケースの場所の JSON を読み、準備の検査と手順のスクリプトが使う「表の形」(列の名前と、行ごとの文字列の配列)に直す部品を渡す
// 引数: なし(部品として import する。直接実行しない)
// 読むもの: 渡された JSON のファイル
// 書くもの: なし
// 終了コード: なし(読めないか JSON でないときは、読む関数が Error を投げる)
// 表の形は、前の版の md の表と同じ列の名前と字にそろえる。前提条件は「だれ: <役割>。画面: <名前>(<URL か 仮-番号>)。データ: <内容>。」の 1 文、
// 手順と期待結果は「<番号>. <文>」を <br> でつないだ字、承認の「未承認」は空の字にする。これで、前提条件の文を読む検査(whoNames、dataSentences、startOf)が同じ字を受ける。
import fs from 'node:fs';
import { validate, startOf } from './test-cases.mjs';

export const CASE_COLS = ['ID', '対象', 'テスト観点', '確かめること', 'テスト技法', '前提条件', 'つながる前の行', '準備', '手順', '期待結果', '結果'];
export const PLAN_COLS = ['ID', '作るデータ', '作るとき', '消すとき', '消し方', '読むデータ', 'fixture'];
export const MATCH_COLS = ['ID', '種類', '扱い', 'アプリの実際', '不具合の候補', 'つながり', '根拠'];
export const PROPOSAL_COLS = ['ID', '元の文', '直す案', '根拠', '承認'];
export const PROPOSAL_HEAD = 'テストケースの修正の提案';
export const APPROVAL_NONE = '未承認';

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const str = (v) => (typeof v === 'string' ? v : '');
const list = (v) => (Array.isArray(v) ? v : []);
// 文末の「。」を 1 つ外すため
const noStop = (s) => str(s).trim().replace(/。$/u, '');
// 仮の番号を「仮-3、仮-5」の字にするため
const kari = (nums) => list(nums).filter(Number.isInteger).map((n) => `仮-${n}`).join('、');

export function readJsonFile(file) {
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch (e) { throw new Error(`読めない: ${file}`); }
  try { return JSON.parse(text); } catch (e) { throw new Error(`${file} を JSON として読めない(${e.message})`); }
}

// テストケースの JSON の形を、designing-black-box-test-cases と同じ検査で確かめる。外れの文字列の配列を返す
export function validateCases(obj) { return validate(obj); }

// 前提条件の 1 文を作る。仮の番号は、文字列にまだ「仮-<番号>」がないときだけ、括弧で添える
export function preconditionText(c) {
  const pre = isObj(c?.前提条件) ? c.前提条件 : {};
  const who = isObj(pre.実施する利用者) ? pre.実施する利用者 : {};
  const scr = isObj(pre.開始する画面) ? pre.開始する画面 : {};
  const dat = isObj(pre.事前のデータ) ? pre.事前のデータ : {};
  // 文が「仮-数字」をまだ持たないときを見分け、仮の番号を括弧で添えるため
  const withKari = (text, nums) => (kari(nums) !== '' && !/仮-\d+/.test(text) ? `${text}(${kari(nums)})` : text);
  const role = withKari(noStop(who.役割), who.仮の番号);
  const name = noStop(scr.名前);
  const url = str(scr.URL).trim();
  let screen = name;
  // 「なし(外部: …)」と「なし(API: …)」の画面は、名前が括弧を持つので、URL の括弧を足さない
  if (!/^なし/.test(name)) {
    const inner = [url, kari(scr.仮の番号)].filter((x) => x !== '').join('、');
    if (inner !== '') screen = `${name}(${inner})`;
  }
  const data = withKari(noStop(dat.内容), dat.仮の番号);
  return `だれ: ${role}。画面: ${screen}。データ: ${data}。`;
}

// テストケース 1 件を、列 CASE_COLS の字の配列にする。raw は、元の文を探すための、JSON の欄の字をつないだ字
export function caseRow(c) {
  const steps = list(c?.手順).filter(isObj);
  const row = [
    str(c?.ID), str(c?.対象), str(c?.テスト観点), str(c?.確かめること),
    list(c?.テスト技法).join('、'),
    preconditionText(c),
    list(c?.先に行うテストケース).length > 0 ? list(c.先に行うテストケース).join('、') : 'なし',
    str(c?.準備),
    steps.map((s, i) => `${i + 1}. ${str(s.手順)}`).join('<br>'),
    steps.map((s, i) => [i, str(s.期待結果)]).filter(([, e]) => e !== '').map(([i, e]) => `${i + 1}. ${e}`).join('<br>'),
    str(c?.結果?.結果),
  ];
  const pre = isObj(c?.前提条件) ? c.前提条件 : {};
  const raw = [
    str(pre.実施する利用者?.役割), str(pre.開始する画面?.名前), str(pre.開始する画面?.URL), str(pre.事前のデータ?.内容),
    str(c?.準備), ...steps.flatMap((s) => [str(s.手順), str(s.期待結果)]),
  ].filter((x) => x !== '');
  Object.defineProperty(row, 'raw', { value: raw, enumerable: false });
  return row;
}

// 元の文を探す対象の字: 表の形の字と、JSON の欄の字
export const rowHaystack = (row) => [...row, ...(row.raw ?? [])].join(' | ');

// 画面の URL を決めていない提案が、元の JSON で片づいたか(元の文の名前の画面が、いまは仮の番号のない URL を持つか)。
// 画面の名前は URL を決めても変わらず、元の文が行に残り続けるので、名前でなく URL で見分ける。
export const URL_BASIS = 'テストケースが画面の URL を決めていない';
export const urlDecided = (row, from, basis) => {
  if (from === '' || !basis.startsWith(URL_BASIS)) return false;
  // 「なし(外部: …)」の行の元の文は、画面の名前でなく手順の文なので、startOf が手順と準備から読む URL で見分ける。仮の値を持つ URL が 1 つでもあれば、決まっていない
  const cell = (name) => row[CASE_COLS.indexOf(name)] ?? '';
  const start = startOf(cell('前提条件'), cell('手順'), cell('準備'));
  const unsettled = (s) => /仮-\d+|<決める値/.test(s);
  // startOf は URL の形の値だけを返すので、手順の「」と準備の「URL:」の生の値で、仮の値が残るかを見る
  if (start.kind === 'external') return ![...cell('手順').matchAll(/「([^」]*)」/g), ...cell('準備').matchAll(/URL: ([^。]*)。/g)].some((m) => unsettled(m[1]));
  // 「なし(外部: …)」の行の提案で、画面が URL を持つ画面に直された行は、元の文が画面の名前でないので、今の画面の括弧の中で見る
  if (start.kind === 'url' && /^テストケースが画面の URL を決めていない[(（]外部[::]/.test(basis)) return !unsettled(cell('前提条件').match(/画面: ([^。]+)。/)?.[1] ?? '');
  const head = `画面: ${from}(`;
  const hay = rowHaystack(row);
  const at = hay.indexOf(head);
  if (at < 0) return false;
  const inner = hay.slice(at + head.length).split(')')[0];
  // 括弧の中が http の URL か / で始まるパスかを見分けるため
  return /^(https?:\/\/|\/)/.test(inner.trim()) && !unsettled(inner);
};

export function casesTable(obj) {
  return { head: '', cols: CASE_COLS, rows: list(obj?.テストケース).filter(isObj).map(caseRow) };
}

export function planTable(obj) {
  return { head: '', cols: PLAN_COLS, rows: list(obj?.行).filter(isObj).map((x) => PLAN_COLS.map((k) => str(x[k]))) };
}

export function matchingTables(obj) {
  const out = [{ head: '', cols: MATCH_COLS, rows: list(obj?.行).filter(isObj).map((x) => MATCH_COLS.map((k) => str(x[k]))) }];
  // 提案の欄を持たない JSON は、提案の表を持たないものとして扱うため
  if (Array.isArray(obj?.[PROPOSAL_HEAD])) {
    out.push({
      head: PROPOSAL_HEAD,
      cols: PROPOSAL_COLS,
      rows: obj[PROPOSAL_HEAD].filter(isObj).map((x) => PROPOSAL_COLS.map((k) => (k === '承認' && x[k] === APPROVAL_NONE ? '' : str(x[k])))),
    });
  }
  return out;
}

// JSON の形を見分けて、表の配列を返す。欄「テストケース」を持つ JSON はテストケース、欄「作らない理由」か「決めた経緯」を持つか、行が欄「作るデータ」を持つ JSON はテストデータの計画、ほかの欄「行」の JSON は突き合わせとする
export function tablesOf(obj) {
  if (Array.isArray(obj?.テストケース)) return [casesTable(obj)];
  const rows = Array.isArray(obj?.行) ? obj.行 : [];
  if ('作らない理由' in (obj ?? {}) || '決めた経緯' in (obj ?? {}) || rows.some((x) => isObj(x) && '作るデータ' in x)) return [planTable(obj)];
  if (Array.isArray(obj?.行) || PROPOSAL_HEAD in (obj ?? {})) return matchingTables(obj);
  return [];
}

export function jsonTables(file) { return tablesOf(readJsonFile(file)); }
