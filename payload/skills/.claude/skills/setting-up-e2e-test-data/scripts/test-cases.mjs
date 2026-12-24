#!/usr/bin/env node
// 目的: テストケースの JSON(designing-black-box-test-cases が書く)と、突き合わせ.json、テストデータの計画.json、仕分け.json、記録.json の読み書きを 1 か所に集める。ほかのスクリプトは、この部品を通して JSON の欄を読む。
// 引数: なし(ほかのスクリプトが import する部品で、単体では実行しない)
// 読むもの: cases/<工程>/テストケースの場所.json、それが指すテストケースの JSON、突き合わせ.json、テストデータの計画.json、仕分け.json、記録.json、info/利用者の呼び名.json、このスキルの references/テストケースの JSON の形.schema.json と references/テストケースの JSON の形.つながり.json
// 書くもの: writeJson が渡されたパスに JSON を書く。形の確かめは、OS の一時フォルダの下の test-cases-shape-<乱数>/ に確かめる JSON を書き、終わる前に消す(スクリプト単体は何も書かない)
// 終了コード: 0(単体で実行しても何もせず終わる。読めないときの失敗は、import した側が受ける Error で返る)
// 欄の名前は、突き合わせ.json と テストデータの計画.json を書く setting-up-e2e-test-data と決める契約の値。決まりが変わるときは、このファイルの定数 MATCH_KEYS、PLAN_KEYS を直す。
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { run as checkShape } from './check-shape.mjs';
import { run as checkLinks } from './check-links.mjs';
import { e2ePath, withPublicPrefix } from './e2e-layout.mjs';

const require = createRequire(import.meta.url);
// designing-black-box-test-cases の scripts/check-test-cases-json.js と同じ字のファイル(CommonJS)。テストが同じ字かを確かめる。
const rules = require('./check-test-cases-json.js').validate;
const SHAPE_FILE = fileURLToPath(new URL('../references/テストケースの JSON の形.schema.json', import.meta.url));
// 形(references/テストケースの JSON の形.schema.json を Ajv で)と、形で書けない決まり(check-test-cases-json.js)の順に確かめ、外れの文字列の配列を返す
export function validate(obj) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'test-cases-shape-'));
  try {
    const p = path.join(dir, 'テストケース.json');
    fs.writeFileSync(p, JSON.stringify(obj));
    const r = checkShape(SHAPE_FILE, p);
    return r.lines.length > 0 ? r.lines : rules(obj);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

const LINKS_FILE = fileURLToPath(new URL('../references/テストケースの JSON の形.つながり.json', import.meta.url));
// テストケースの JSON の引用(節「テストベースへの指摘」の欄「引用」)が、テストベースのファイルの行にあるかを、つながりの一覧(check-links.mjs)で確かめ、外れの文字列の配列を返す。
// 基準のフォルダは、JSON のフォルダから上へたどって、欄「テストベース」のファイルがすべてある最初のフォルダとし、なければ今のフォルダとする
export function linkProblems(jsonPath, obj) {
  const bases = Array.isArray(obj?.テストベース) ? obj.テストベース.filter((x) => typeof x === 'string') : [];
  let base = process.cwd();
  for (let d = path.dirname(path.resolve(jsonPath)); ; d = path.dirname(d)) {
    if (bases.length > 0 && bases.every((b) => fs.existsSync(path.resolve(d, b)))) { base = d; break; }
    if (path.dirname(d) === d) break;
  }
  return checkLinks(LINKS_FILE, path.resolve(jsonPath), base).lines;
}

// 突き合わせ.json の欄の名前(setting-up-e2e-test-data と決める契約)
export const MATCH_KEYS = { rows: '行', proposals: 'テストケースの修正の提案' };
export const MATCH_COLS = ['ID', '種類', '扱い', 'アプリの実際', '不具合の候補', 'つながり', '根拠'];
export const PROPOSAL_COLS = ['ID', '元の文', '直す案', '根拠', '承認'];
export const APPROVALS = ['未承認', 'する', 'しない'];
// テストデータの計画.json の欄の名前(setting-up-e2e-test-data と決める契約)
export const PLAN_KEYS = { rows: '行' };
export const PLAN_COLS = ['ID', '作るデータ', '作るとき', '消すとき', '消し方', '読むデータ', 'fixture'];
// 仕分け.json の欄。行は、今の仕分けの表の 11 列と同じ名前を持つ。
export const SORT_COLS = ['ID', '落ちた実行', '分類', '原因', '4 点の点検', '判定(はいの数/人数)', '根拠', '直したファイル', '直したか', '変える前の確かめる文', '変えた後の確かめる文'];
export const SORT_KEYS = { rows: '行' };
// 記録.json の節の欄
export const RECORD_KEYS = { sections: '節', skill: 'スキル', times: '手順ごとの時刻', commands: '実行したコマンド', judge: '判定', stuck: '手順書で進められなかった点' };
export const RECORD_TABLES = {
  手順ごとの時刻: ['段', '始めた時刻', '終えた時刻'],
  実行したコマンド: ['時刻', 'コマンド', 'サンドボックスの中か外か', '終了コード'],
  判定: ['ID', '判定者ごとの答え', '多数の答え'],
  手順書で進められなかった点: ['段', '起きたこと', 'どう進めたか'],
};

// 先頭の BOM があると JSON.parse が失敗するので、外す
export const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
export const writeJson = (file, obj) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(obj, null, 2)}\n`);
};
// 工程のフォルダのパスから、末尾の区切りの字を外すため
export const casesDir = (e2e, stage) => e2ePath(e2e, 'cases/<工程>/', { 工程: stage }).replace(/[\\/]+$/, '');
export const placeFile = (e2e, stage) => e2ePath(e2e, 'cases/<工程>/テストケースの場所.json', { 工程: stage });
export const matchFile = (e2e, stage) => e2ePath(e2e, 'cases/<工程>/突き合わせ.json', { 工程: stage });
export const planFile = (e2e, stage) => e2ePath(e2e, 'cases/<工程>/テストデータの計画.json', { 工程: stage });
export const sortFile = (e2e, stage) => e2ePath(e2e, 'cases/<工程>/仕分け.json', { 工程: stage });
export const recordFile = (e2e, stage) => e2ePath(e2e, 'cases/<工程>/記録.json', { 工程: stage });

// 場所のファイルが指すテストケースの JSON の絶対パスを返す。読めないときは Error を投げる(message は理由)。
export function caseJsonPath(e2e, stage) {
  const file = placeFile(e2e, stage);
  let j;
  try { j = readJson(file); } catch (e) { throw new Error(`${file} を JSON として読めない(${e.code ?? e.message})`); }
  const p = j?.['テストケースの JSON'];
  if (typeof p !== 'string' || p.trim() === '') throw new Error(`${file} に、欄「テストケースの JSON」の値がない`);
  return p.trim();
}

// テストケースの JSON を読み、形を確かめる。戻り値: { obj, errors }。読めないときは obj が null で、errors に理由を 1 件入れる。
export function loadCaseFile(file) {
  let obj;
  try { obj = readJson(file); } catch (e) { return { obj: null, errors: [`${file} を JSON として読めない(${e.code ?? e.message})`] }; }
  return { obj, errors: validate(obj) };
}

// 行ごとに、欄を読みやすい名前で並べた形にする。
export function rowsOf(obj) {
  return (obj?.テストケース ?? []).map((t) => {
    const pre = t.前提条件 ?? {};
    const steps = t.手順 ?? [];
    return {
      id: t.ID,
      対象: t.対象,
      テスト観点: t.テスト観点,
      確かめること: t.確かめること,
      技法: t.テスト技法 ?? [],
      役割: pre.実施する利用者?.役割 ?? '',
      役割の仮: pre.実施する利用者?.仮の番号 ?? [],
      画面名: pre.開始する画面?.名前 ?? '',
      // 画面を持たない行(API だけの行と外部の画面)は、欄 URL を「なし」で書く(スキーマが URL と仮の番号の両方が空の行を外れにするため)。検査は、「なし」を空と同じに読む。
      URL: (pre.開始する画面?.URL ?? '') === 'なし' ? '' : pre.開始する画面?.URL ?? '',
      画面の仮: pre.開始する画面?.仮の番号 ?? [],
      データ: pre.事前のデータ?.内容 ?? '',
      データの仮: pre.事前のデータ?.仮の番号 ?? [],
      先: t.先に行うテストケース ?? [],
      準備: t.準備 ?? '',
      手順: steps.map((s) => s.手順),
      期待結果: steps.map((s) => s.期待結果),
      結果: t.結果,
    };
  });
}

const kari = (nums) => nums.map((n) => `仮-${n}`);
const joinSteps = (list) => list.map((s, i) => (s === '' ? null : `${i + 1}. ${s}`)).filter((x) => x !== null).join(' ');

// 前提条件の欄を、「だれ: 〜。画面: 〜。データ: 〜。」の 1 つの文にする(正規表現で読む検査が、この文を読む)。
// 画面の括弧の中は、URL と仮の番号を読点で並べる。名前が「なし」で始まる画面(API だけの行と外部の画面)は、名前だけを書く。
// 利用者、画面、データの文の末尾の「。」は外す(仮の番号を「。」の前に付け、setting-up-e2e-test-data の preText と同じ文にする)。
// 文の中に仮の番号があるときは、足さない。
export function preText(r) {
  // 仮の番号を「。」の前に付けられるように、文の末尾の「。」を外す
  const noStop = (s) => String(s ?? '').trim().replace(/。+$/u, '');
  // 文の中に仮の番号があるかを見分け、番号を二重に付けないため
  const withKari = (text, nums) => (nums.length > 0 && !/仮-\d+/.test(text) ? `${text}(${kari(nums).join('、')})` : text);
  const who = withKari(noStop(r.役割), r.役割の仮);
  const name = noStop(r.画面名);
  const inner = [r.URL, ...kari(r.画面の仮)].filter((x) => x !== '');
  const screen = name.startsWith('なし') || inner.length === 0 ? name : `${name}(${inner.join('、')})`;
  const data = withKari(noStop(r.データ), r.データの仮);
  return `だれ: ${who}。画面: ${screen}。データ: ${data}。`;
}

// 前提条件の文の「だれ:」の呼び名か「データ:」が仮-番号を持つか(テストケースが利用者かデータを決めていない行)。automating-e2e-test-execution の check-preparation-gates.mjs の untriedRows と同じ条件。
export const undecidedPerson = (pre) => /仮-\d+/.test(String(pre ?? '').match(/だれ: ([^。]+)。/)?.[1] ?? '') || /仮-\d+/.test(String(pre ?? '').match(/データ: (.+)。\s*$/)?.[1] ?? '');

// テストケースの JSON を、列の名前と行の値(文字列)の表の形にする。検査は、この表の列「ID」「前提条件」「準備」「手順」「期待結果」を読む。
export const CASE_COLS = ['ID', '対象', 'テスト観点', '確かめること', 'テスト技法', '前提条件', 'つながる前の行', '準備', '手順', '期待結果'];
export function caseTable(obj) {
  const rows = rowsOf(obj).map((r) => [r.id, r.対象, r.テスト観点, r.確かめること, r.技法.join('、'), preText(r), r.先.length > 0 ? r.先.join('、') : 'なし', r.準備, joinSteps(r.手順), joinSteps(r.期待結果)]);
  return { head: '', cols: CASE_COLS, rows };
}

const tableOf = (head, cols, list) => ({ head, cols, rows: (list ?? []).map((o) => cols.map((c) => String(o?.[c] ?? ''))) });
// 承認の値を、表の列「承認」の値にする(未承認は、承認がまだ決まっていない行として、空の文字列で出す)。
const approvalCell = (v) => (v === '未承認' ? '' : String(v ?? ''));

// 突き合わせ.json を読み、表 2 つ(行の表と、見出し「テストケースの修正の提案」の表)にして返す。読めないときは Error を投げる。
export function matchTables(e2e, stage) {
  const file = matchFile(e2e, stage);
  let j;
  try { j = readJson(file); } catch (e) { throw new Error(`${file} を JSON として読めない(${e.code ?? e.message})`); }
  const prop = Array.isArray(j?.[MATCH_KEYS.proposals]) ? j[MATCH_KEYS.proposals] : null;
  if (!Array.isArray(j?.[MATCH_KEYS.rows]) || prop === null) throw new Error(`${file} に、欄「${MATCH_KEYS.rows}」か欄「${MATCH_KEYS.proposals}」の配列がない`);
  const proposals = tableOf(MATCH_KEYS.proposals, PROPOSAL_COLS, prop.map((p) => ({ ...p, 承認: approvalCell(p.承認) })));
  return [tableOf('', MATCH_COLS, j[MATCH_KEYS.rows]), proposals];
}
export function loadMatch(e2e, stage) {
  const file = matchFile(e2e, stage);
  let j;
  try { j = readJson(file); } catch (e) { throw new Error(`${file} を JSON として読めない(${e.code ?? e.message})`); }
  return { file, obj: j };
}
// 提案の配列(JSON の欄のまま)。ファイルがないときは空の配列。
export function proposalsOf(e2e, stage) {
  const file = matchFile(e2e, stage);
  if (!fs.existsSync(file)) return [];
  const j = readJson(file);
  return Array.isArray(j?.[MATCH_KEYS.proposals]) ? j[MATCH_KEYS.proposals] : [];
}
export function planTable(e2e, stage) {
  const file = planFile(e2e, stage);
  let j;
  try { j = readJson(file); } catch (e) { throw new Error(`${file} を JSON として読めない(${e.code ?? e.message})`); }
  if (!Array.isArray(j?.[PLAN_KEYS.rows])) throw new Error(`${file} に、欄「${PLAN_KEYS.rows}」の配列がない`);
  return tableOf('', PLAN_COLS, j[PLAN_KEYS.rows]);
}
export function sortTable(e2e, stage) {
  const file = sortFile(e2e, stage);
  let j;
  try { j = readJson(file); } catch (e) { throw new Error(`${file} を JSON として読めない(${e.code ?? e.message})`); }
  if (!Array.isArray(j?.[SORT_KEYS.rows])) throw new Error(`${file} に、欄「${SORT_KEYS.rows}」の配列がない`);
  return tableOf('', SORT_COLS, j[SORT_KEYS.rows]);
}
export const emptySort = (stage) => ({ 工程: stage, [SORT_KEYS.rows]: [] });

// ── 行の始まりの画面の URL。automating-e2e-test-execution の check-test-files.mjs、check-preparation-gates.mjs、list-start-urls.mjs が使う。──
// 前提条件の文(preText の形)と、列「手順」と「準備」の字から決める。括弧の中の読点のあとの語は読まない。戻り値: { kind, urls }。
// url: 括弧の頭が / か origin 付きの URL の画面。api: 「外部:」でない「なし(…)」(API だけの行)と、「画面:」のない行。urls は空。
// external: 「なし(外部: …)」で、手順の「」の中か、準備の「<名前>URL: <URL>。」に、/ か origin 付きの URL を持つ行。urls はその URL(テストケースが決めた URL)。
// undecided: 括弧の中が仮-番号の画面と、括弧のない画面と、URL を持たない「なし(外部: …)」。テストケースが始まりの URL を決めていないので、urls は空。
export function startOf(pre, steps = '', prep = '', head = '') {
  const isUrl = (u) => /^(https?:\/\/|\/)/.test(u);
  // 事前の文の「画面: 」から「。」の前までを、画面の欄として取り出すため
  const v = pre.match(/画面: ([^。]+)。/)?.[1]?.trim() ?? '';
  // 画面の欄が空か、外部でない「なし」のテストケースを、API だけのものと見分けるため
  if (v === '' || (v.startsWith('なし') && !/^なし[(（]外部:/.test(v))) return { kind: 'api', urls: [] };
  if (v.startsWith('なし')) {
    // 手順の「」の中の字と、準備の「URL: 」の値を集め、外部の URL の候補にするため
    const urls = [...new Set([...[...steps.matchAll(/「([^」]*)」/g)].map((m) => m[1].trim()), ...[...prep.matchAll(/URL: ([^。\s]+)。/g)].map((m) => m[1])].filter(isUrl))].map((u) => withPublicPrefix(u, head));
    return { kind: urls.length > 0 ? 'external' : 'undecided', urls };
  }
  // 画面の欄の末尾の括弧の中から、1 つ目の値を取り出すため
  const inner = v.match(/[(（]([^)）]*)[)）]$/)?.[1]?.split('、')[0]?.trim() ?? '';
  return isUrl(inner) ? { kind: 'url', urls: [withPublicPrefix(inner, head)] } : { kind: 'undecided', urls: [] };
}
// startOf が undecided とした行の、URL を決めていない形を 1 つの語にする。
export function undecidedWhy(pre) {
  // 事前の文の「画面: 」から「。」の前までを、画面の欄として取り出すため
  const v = pre.match(/画面: ([^。]+)。/)?.[1]?.trim() ?? '';
  if (v.startsWith('なし')) return '外部の URL がない';
  // 画面の欄の末尾に括弧があるかを見分け、その中身を取り出すため
  const paren = v.match(/[(（]([^)）]*)[)）]$/);
  if (!paren) return '括弧のない画面';
  // 括弧の中の 1 つ目の値が仮の番号なら、その番号を理由の語にするため
  return paren[1].split('、')[0].trim().match(/仮-\d+/)?.[0] ?? '括弧の中が URL でない';
}

// 場所のファイルが指すテストケースの JSON の、行の ID を上から集める。場所のファイルか JSON を読めないときと、スキーマの形を満たさないときは Error を投げる。
export function caseIds(e2e, stage) {
  const file = caseJsonPath(e2e, stage);
  const { obj, errors } = loadCaseFile(file);
  if (errors.length > 0) throw new Error(`${file} がスキーマの形を満たさない(${errors[0]})`);
  return obj.テストケース.map((t) => t.ID);
}

// 元のテストケースの JSON の行のうち、利用者か事前のデータが仮の番号の行の ID。
export function undecidedPersonIds(e2e, stage) {
  const { obj } = loadCaseFile(caseJsonPath(e2e, stage));
  return rowsOf(obj).filter((r) => undecidedPerson(preText(r))).map((r) => r.id);
}

// ── 記録.json ──
// 記録.json は { 工程, 節: [ 節, … ] }。節は、欄「スキル」(その節を書いたスキルの名前)と、手順ごとの時刻、実行したコマンド、判定、手順書で進められなかった点の 4 つの配列を持つ。
// 配列の 1 行は、RECORD_TABLES の列の名前を欄の名前に持つ、空でない文字列の組。判定と手順書で進められなかった点は、ないときは空の配列。
export function validateRecordSection(sec) {
  const errors = [];
  const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  if (!isObj(sec)) return ['節がオブジェクトでない'];
  const allowed = [RECORD_KEYS.skill, RECORD_KEYS.times, RECORD_KEYS.commands, RECORD_KEYS.judge, RECORD_KEYS.stuck];
  for (const k of allowed) if (!(k in sec)) errors.push(`${k}: 欄がない`);
  for (const k of Object.keys(sec)) if (!allowed.includes(k)) errors.push(`${k}: 決まった欄の外の欄`);
  if ((RECORD_KEYS.skill in sec) && (typeof sec[RECORD_KEYS.skill] !== 'string' || sec[RECORD_KEYS.skill].trim() === '')) errors.push(`${RECORD_KEYS.skill}: 空の値`);
  for (const [name, cols] of Object.entries(RECORD_TABLES)) {
    if (!(name in sec)) continue;
    if (!Array.isArray(sec[name])) { errors.push(`${name}: 配列でない`); continue; }
    sec[name].forEach((row, i) => {
      if (!isObj(row)) { errors.push(`${name}[${i}]: オブジェクトでない`); return; }
      for (const c of cols) if (typeof row[c] !== 'string' || row[c].trim() === '') errors.push(`${name}[${i}].${c}: 空の値か文字列でない`);
      for (const k of Object.keys(row)) if (!cols.includes(k)) errors.push(`${name}[${i}].${k}: 決まった欄の外の欄`);
    });
  }
  if (Array.isArray(sec[RECORD_KEYS.times]) && sec[RECORD_KEYS.times].length === 0) errors.push(`${RECORD_KEYS.times}: 空の配列`);
  if (Array.isArray(sec[RECORD_KEYS.commands]) && sec[RECORD_KEYS.commands].length === 0) errors.push(`${RECORD_KEYS.commands}: 空の配列`);
  return errors;
}
// 記録.json 全体の形(欄「節」の各節が validateRecordSection に合う)を確かめる。外れの文字列の配列を返す。
export function validateRecord(obj) {
  if (obj === null || typeof obj !== 'object' || Array.isArray(obj)) return ['記録がオブジェクトでない'];
  if (!Array.isArray(obj[RECORD_KEYS.sections])) return [`${RECORD_KEYS.sections}: 配列でない`];
  return obj[RECORD_KEYS.sections].flatMap((s, i) => validateRecordSection(s).map((m) => `${RECORD_KEYS.sections}[${i}].${m}`));
}

// ── 保留の行の確かめ(automating-e2e-test-execution の check-end-conditions.mjs と build-results-json.mjs が使う)──
// 引数: t は仕分けの表、p は表「テストケースの修正の提案」(どれも { cols, rows })。sortName と matchName は、違反の行に出す仕分けと突き合わせのファイルの名前。
// 保留の行は 4 点とも通る(役割か所属を決めていない提案を持つ保留(テストケースの修正の提案)の行だけは、1 点目が外れてもよい)。
// 保留(テストケースの修正の提案)の行は、突き合わせ.json の欄「テストケースの修正の提案」の欄「ID」に同じ ID の行を持つ。
// 戻り値: 違反の行の配列。
export function heldRows(t, p, sortName, matchName) {
  const ALL_PASSED = '操作する人 通った、事前データと場面 通った、手順のとおり 通った、確かめる文 通った';
  const NO_ROLE = 'テストケースが役割か所属を決めていない';
  const [idc, cls, four] = ['ID', '分類', '4 点の点検'].map((n) => t.cols.indexOf(n));
  const [pid, why] = ['ID', '根拠'].map((n) => p.cols.indexOf(n));
  const out = [];
  for (const r of t.rows) {
    const id = idc >= 0 ? r[idc] ?? '' : '';
    const v = cls >= 0 ? r[cls] ?? '' : '';
    const held = v === '保留(テストケースの修正の提案)';
    const role = pid >= 0 && why >= 0 && p.rows.some((x) => x[pid] === id && String(x[why] ?? '').startsWith(NO_ROLE));
    // 点検を通っていない行を保留にして結果を決めないため。役割か所属を決めていない提案を持つ行だけは、1 点目が外れてもよい。
    if (v.startsWith('保留(') && four >= 0 && r[four] !== ALL_PASSED && !(held && /^操作する人 外れた、/.test(r[four] ?? '') && role)) out.push(`${sortName}: ${id}: 分類が「${v}」で、4 点の点検が「${r[four]}」`);
    if (held && pid >= 0 && !p.rows.some((x) => x[pid] === id)) out.push(`${sortName}: ${id}: 分類が保留(テストケースの修正の提案)で、${matchName} の欄「テストケースの修正の提案」にこの ID の行がない`);
  }
  return out;
}

// ── 総合の手順の途中で開いてよい URL。automating-e2e-test-execution の check-test-files.mjs と check-preparation-gates.mjs と、setting-up-e2e-test-harness と setting-up-e2e-test-data の check-e2e-setup.mjs が使う。──
// 次の 3 つがそろう手順だけ、その手順の注記(// <番号>. )の下で、その URL を開いてよい。
//   - 工程が「総合」である。
//   - 手順の文が、「」で画面の名前を名指ししている。
//   - その画面の URL が、準備情報の 画面.caseScreens(画面ごとの URL の一覧)にある。
// 1 つでも欠けるときは空の配列を返し、始まりの画面の URL だけを許す(startOf の urls)。
export const MIDDLE_URL_STAGE = '総合';
// 準備情報.json を読んだ値から、{ 画面の名前 → URL } の Map を返す。URL が「なし」か、/ か origin 付きの URL でない行は入れない。
export function screenUrlMap(info) {
  const out = new Map();
  const rows = info?.categories?.画面?.caseScreens;
  for (const r of Array.isArray(rows) ? rows : []) {
    const name = typeof r?.name === 'string' ? r.name.trim() : '';
    const url = typeof r?.url === 'string' ? r.url.trim() : '';
    // http(s) で始まる URL か / で始まるパスを持つ行だけを、画面の一覧に入れるため
    if (name !== '' && /^(https?:\/\/|\/)/.test(url) && !out.has(name)) out.set(name, url);
  }
  return out;
}
// 手順の文の配列(1 番目が手順 1)から、[{ no, url, name }] を返す。url には公開パスの頭(head)を付ける。
export function middleUrlsOf(stage, steps, screens, head = '') {
  if (stage !== MIDDLE_URL_STAGE || !(screens instanceof Map)) return [];
  const out = [];
  (steps ?? []).forEach((text, i) => {
    // 手順の文の「」の中の字を、重ねずに画面の名前の候補として取り出すため
    const names = [...new Set([...String(text ?? '').matchAll(/「([^」]*)」/g)].map((m) => m[1].trim()))];
    for (const name of names) if (screens.has(name)) out.push({ no: i + 1, url: withPublicPrefix(screens.get(name), head), name });
  });
  return out;
}
// 行の出力: 「<ID> の手順 <番号> の中で開いてよい URL: <URL>(「<画面の名前>」)」
export const middleUrlLine = (id, m) => `${id} の手順 ${m.no} の中で開いてよい URL: ${m.url}(「${m.name}」)`;

// ── 保留にした行(実行しない行)。テストデータの計画.json の欄「保留にした行」は、ID と理由の組の配列で、あってもなくてもよい。──
export const HELD_KEY = '保留にした行';
// 欄「保留にした行」を { ID → 理由 } の Map にする。欄がないときと配列でないときは空。ID か理由が空の文字列の組は入れない。
export function heldMap(plan) {
  const out = new Map();
  const list = plan?.[HELD_KEY];
  for (const r of Array.isArray(list) ? list : []) {
    const id = typeof r?.ID === 'string' ? r.ID.trim() : '';
    const why = typeof r?.理由 === 'string' ? r.理由.trim() : '';
    if (id !== '' && why !== '' && !out.has(id)) out.set(id, why);
  }
  return out;
}
// 保留にした行を、欄「保留にした行」に足した新しい計画を返す(同じ ID があれば理由を置き換える)。元の plan は変えない。
export function withHeldRow(plan, id, reason) {
  const rest = (Array.isArray(plan?.[HELD_KEY]) ? plan[HELD_KEY] : []).filter((r) => r?.ID !== id);
  return { ...plan, [HELD_KEY]: [...rest, { ID: id, 理由: reason }] };
}
// 実行しない行かどうかを決める、ただ 1 つの関数。引数 existing は、提案の根拠などから前の step が決めた実行しない行の { ID → 理由 }(Map かオブジェクト。なければ空)。
// 欄「保留にした行」にある行は、提案の根拠によらず実行しない行にする(理由は欄の字)。戻り値: { 実行しない: boolean, 理由: string }
export function notRunRow(id, plan, existing) {
  const held = heldMap(plan);
  if (held.has(id)) return { 実行しない: true, 理由: held.get(id) };
  const why = existing instanceof Map ? existing.get(id) : existing?.[id];
  return why === undefined ? { 実行しない: false, 理由: '' } : { 実行しない: true, 理由: String(why) };
}

// ── テストケースの呼び名を利用者の役割に引く。利用者の呼び名.json は、アプリのリポジトリの e2e/info/ にあり、プロジェクトが持つ(スキルは書かず、上書きしない)。──
// 形: { "持ち主": "...", "対応": [{ "呼び名": "<テストケースの呼び名>", "役割": "<役割の名前>か[<役割の名前>, …]" }] }。ファイルは無くてもよい。
export const ROLE_MAP_FILE = 'info/利用者の呼び名.json';
export const roleMapFile = (e2e) => e2ePath(e2e, ROLE_MAP_FILE);
// 対応のファイルを読んで { map: Map(呼び名 → 役割の配列), errors } を返す。ファイルがないときは空の map と空の errors。形の外れは errors に入れ、その行は map に入れない。
export function loadRoleMap(e2e) {
  const file = roleMapFile(e2e);
  const map = new Map();
  if (!fs.existsSync(file)) return { map, errors: [] };
  let j;
  try { j = readJson(file); } catch (e) { return { map, errors: [`${file} を JSON として読めない(${e.code ?? e.message})`] }; }
  const errors = [];
  if (!Array.isArray(j?.対応)) return { map, errors: [`${file} に、欄「対応」の配列がない`] };
  j.対応.forEach((r, i) => {
    const name = typeof r?.呼び名 === 'string' ? r.呼び名.trim() : '';
    const roles = (Array.isArray(r?.役割) ? r.役割 : [r?.役割]).map((x) => (typeof x === 'string' ? x.trim() : ''));
    if (name === '' || roles.length === 0 || roles.some((x) => x === '')) errors.push(`${file}: 対応[${i}] の欄「呼び名」か欄「役割」が空か文字列でない`);
    else if (!map.has(name)) map.set(name, roles);
  });
  return { map, errors };
}
// 括弧(半角と全角)と鉤括弧の外の「か」で呼び名を分ける。
export function splitNameByKa(name) {
  const parts = [''];
  let depth = 0;
  for (const c of name) {
    if ('(（「'.includes(c)) depth++;
    else if (')）」'.includes(c) && depth > 0) depth--;
    if (c === 'か' && depth === 0) parts.push(''); else parts[parts.length - 1] += c;
  }
  return parts.map((x) => x.trim()).filter(Boolean);
}
// 呼び名から、当たる利用者を引く役割の一覧を返す。引く順: (1) 役割の名前が呼び名と一字も違わない利用者、(2) 対応のファイルで引いた役割の利用者、
// (3)「A か B」の呼び名を分けた役割(分けた役割も (1)(2) の順で引く)。users は { role } を持つ利用者の配列、roleMap は loadRoleMap の map。
// 戻り値: { roles: [{ role, users }], mapped: boolean }。mapped が false のとき、どの順でも当たる利用者がなく(roles は呼び名 1 つで users が空)、保留の理由は「呼び名の対応が無い」。
export function rolesForName(name, users, roleMap = new Map()) {
  const has = (r) => users.filter((u) => u.role === r);
  const byName = (n) => {
    if (has(n).length > 0) return [{ role: n, users: has(n) }];
    const via = roleMap.get(n);
    if (via && via.some((r) => has(r).length > 0)) return via.map((r) => ({ role: r, users: has(r) }));
    return null;
  };
  const direct = byName(name);
  if (direct) return { roles: direct, mapped: true };
  const parts = splitNameByKa(name);
  if (parts.length >= 2) {
    const got = parts.map((p) => byName(p));
    if (got.some((g) => g !== null)) return { roles: got.flatMap((g, i) => g ?? [{ role: parts[i], users: [] }]), mapped: true };
  }
  return { roles: [{ role: name, users: [] }], mapped: false };
}
export const NO_ROLE_MAP_REASON = '呼び名の対応が無い';
// 対応のファイルに足す行の形(JSON の 1 行)。
export const roleMapLine = (name) => `{ "呼び名": ${JSON.stringify(name)}, "役割": "<利用者のファイルの役割の名前>" }`;
