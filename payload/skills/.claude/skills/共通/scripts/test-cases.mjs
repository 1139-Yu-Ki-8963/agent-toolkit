#!/usr/bin/env node
// 目的: テストケースの JSON(designing-black-box-test-cases が書く)と、突き合わせ.json、テストデータの計画.json、仕分け.json、記録.json の読み書きを 1 か所に集める。ほかのスクリプトは、この部品を通して JSON の欄を読む。
// 引数: なし(ほかのスクリプトが import する部品で、単体では実行しない)
// 読むもの: cases/<工程>/テストケースの場所.json、それが指すテストケースの JSON、突き合わせ.json、テストデータの計画.json、仕分け.json、記録.json、info/利用者の呼び名.json、このスキルの references/テストケースの JSON の形.schema.json と references/テストケースの JSON の形.つながり.json。合否の決まりの shared/まとめ.sql/記録.sql
// 書くもの: writeJson が渡されたパスに JSON を書く。形の確かめは、OS の一時フォルダの下の test-cases-shape-<乱数>/ に確かめる JSON を書き、終わる前に消す(スクリプト単体は何も書かない)
// 終了コード: 0(単体で実行しても何もせず終わる。読めないときの失敗は、import した側が受ける Error で返る)
// 欄の名前は、突き合わせ.json と テストデータの計画.json を書く setting-up-e2e-test-data と決める契約の値。決まりが変わるときは、このファイルの定数 MATCH_KEYS、PLAN_KEYS を直す。
import スキル from './スキル.js';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { runLinks as checkLinks, SQLで変わる字, 字を替える } from './shared/確かめる.mjs';
import { judgeSync } from './shared/確かめる.mjs';
import { e2ePath, withPublicPrefix } from './e2e-layout.mjs';

const SKILL = スキル.dir();
const errorLines = (rules, inputs) => judgeSync({ rules: path.join(SKILL, 'scripts', 'shared', rules), inputs: { ...inputs, スキルのフォルダ: { 値: SKILL } } }).出す物.行;
// 形と、形で書けない決まり(shared/まとめ.sql/テストケース.sql)を確かめ、外れの文字列の配列を返す
export function validate(obj) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'test-cases-shape-'));
  try {
    const p = path.join(dir, 'テストケース.json');
    fs.writeFileSync(p, JSON.stringify(obj));
    return errorLines('まとめ.sql/テストケース.sql', { 元: { 中身: obj }, 元のパス: { 値: p } });
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

const LINKS_FILE = スキル.part(fileURLToPath(new URL('../references/テストケースの JSON の形.つながり.json', スキル.anchor())));
// テストケースの JSON の引用(節「テストベースへの指摘」の欄「引用」)が、テストベースのファイルの行にあるかを、つながりの一覧(確かめる.mjs のつながり)で確かめ、外れの文字列の配列を返す。
// 基準のフォルダは 決まり/まとめ.sql/引用の基準.sql が決める。片方だけのサロゲートは、fs がファイル名にするときと同じ U+FFFD にしてから渡す
export function linkProblems(jsonPath, obj) {
  const input = JSON.parse(JSON.stringify({ テストベース: obj?.テストベース }, (_, v) => (typeof v === 'string' ? v.toWellFormed() : v)));
  const { 基準 } = judgeSync({ rules: fileURLToPath(new URL('./決まり/まとめ.sql/引用の基準.sql', import.meta.url)), inputs: { 道: { 値: jsonPath.toWellFormed() }, 中身: { 中身: input } } }).出す物;
  return checkLinks(LINKS_FILE, path.resolve(jsonPath), 基準).lines;
}

// 突き合わせ.json の欄の名前(setting-up-e2e-test-data と決める契約)
export const MATCH_KEYS = { rows: '行', proposals: 'テストケースの修正の提案' };
export const MATCH_COLS = ['ID', '種類', '扱い', 'アプリの実際', '不具合の候補', 'つながり', '根拠'];
export const PROPOSAL_COLS = ['ID', '元の文', '直す案', '根拠', '承認'];
// テストデータの計画.json の欄の名前(setting-up-e2e-test-data と決める契約)
export const PLAN_KEYS = { rows: '行' };
export const PLAN_COLS = ['ID', '作るデータ', '作るとき', '消すとき', '消し方', '読むデータ', 'fixture'];
// 仕分け.json の欄。行は、今の仕分けの表の 11 列と同じ名前を持つ。
export const SORT_COLS = ['ID', '落ちた実行', '分類', '原因', '4 点の点検', '判定(はいの数/人数)', '根拠', '直したファイル', '直したか', '変える前の確かめる文', '変えた後の確かめる文'];
export const SORT_KEYS = { rows: '行' };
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

// JSON の欄の確かめと止まる文は 決まり/まとめ.sql/JSONの欄.sql が決める。NUL と片方だけのサロゲートは SQL を通すと変わるので、道と誤りは私用領域の字に替えて渡し、文は元の字に戻す。
// 中身は空か文字列かだけを見るので、その字を x に替え、決まりが見る深さ(欄の中の行の欄の配列)より深い入れ子は空にする(DB の入れ子の上限に当てないため)
export function judgeFields(種, file, 誤り, j) {
  const all = file + String(誤り ?? '');
  const { 替える: enc, 戻す } = 字を替える(all);
  const safe = (s) => s.replace(SQLで変わる字, 'x');
  const cut = (v, depth) => {
    if (typeof v === 'string') return safe(v);
    if (v === null || typeof v !== 'object') return v;
    if (Array.isArray(v)) return depth > 3 ? [] : v.map((x) => cut(x, depth + 1));
    return depth > 3 ? {} : Object.fromEntries(Object.entries(v).map(([k, x]) => [safe(k), cut(x, depth + 1)]));
  };
  const inputs = { 種: { 値: 種 }, 道: { 値: enc(file) }, ...(誤り === undefined ? { 中身: { 中身: cut(j, 0) } } : { 誤り: { 値: enc(String(誤り)) } }) };
  const { 判定 } = judgeSync({ rules: fileURLToPath(new URL('./決まり/まとめ.sql/JSONの欄.sql', import.meta.url)), inputs }).出す物;
  return { 理由: 戻す(判定.理由), 行: 判定.行 };
}
// JSON を読んで欄を確かめる。戻り値: { j, 理由, 行 }。読めないときは j が undefined で、理由に 1 件入る
function readChecked(種, file) {
  let j;
  try { j = readJson(file); } catch (e) { return { j: undefined, ...judgeFields(種, file, e.code ?? e.message) }; }
  return { j, ...judgeFields(種, file, undefined, j) };
}
// 外れがあれば Error を投げ、なければ読んだ値を返す
function readOrThrow(種, file) {
  const { j, 理由 } = readChecked(種, file);
  if (理由.length > 0) throw new Error(理由[0]);
  return j;
}

// 場所のファイルが指すテストケースの JSON の絶対パスを返す。読めないときは Error を投げる(message は理由)。
export function caseJsonPath(e2e, stage) {
  const file = placeFile(e2e, stage);
  return readOrThrow('場所', file)['テストケースの JSON'].trim();
}

// テストケースの JSON を読み、形を確かめる。戻り値: { obj, errors }。読めないときは obj が null で、errors に理由を 1 件入れる。
export function loadCaseFile(file) {
  let obj;
  try { obj = readJson(file); } catch (e) { return { obj: null, errors: judgeFields('読むだけ', file, e.code ?? e.message).理由 }; }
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
  const j = readOrThrow('突き合わせ', matchFile(e2e, stage));
  const proposals = tableOf(MATCH_KEYS.proposals, PROPOSAL_COLS, j[MATCH_KEYS.proposals].map((p) => ({ ...p, 承認: approvalCell(p.承認) })));
  return [tableOf('', MATCH_COLS, j[MATCH_KEYS.rows]), proposals];
}
// 提案の配列(JSON の欄のまま)。ファイルがないときは空の配列。
export function proposalsOf(e2e, stage) {
  const file = matchFile(e2e, stage);
  if (!fs.existsSync(file)) return [];
  const j = readJson(file);
  // 欄が配列かは 決まり/まとめ.sql/JSONの欄.sql が決める。配列でないときは、止めずに空の配列にする
  return judgeFields('提案', file, undefined, j).理由.length ? [] : j[MATCH_KEYS.proposals];
}
export const planTable = (e2e, stage) => tableOf('', PLAN_COLS, readOrThrow('計画', planFile(e2e, stage))[PLAN_KEYS.rows]);
export const sortTable = (e2e, stage) => tableOf('', SORT_COLS, readOrThrow('仕分け', sortFile(e2e, stage))[SORT_KEYS.rows]);
export const emptySort = (stage) => ({ 工程: stage, [SORT_KEYS.rows]: [] });

// ── 記録.json ──
// 記録.json は { 工程, 節: [ 節, … ] }。節は、欄「スキル」(その節を書いたスキルの名前)と、手順ごとの時刻、実行したコマンド、判定、手順書で進められなかった点の 4 つの配列を持つ。
// 配列の 1 行は、shared/まとめ.sql/記録.sql が決める列の名前を欄の名前に持つ、空でない文字列の組。判定と手順書で進められなかった点は、ないときは空の配列。
// 合否は shared/まとめ.sql/記録.sql が決める
const recordProblems = (value, 単位) => errorLines('まとめ.sql/記録.sql', { 元: { 中身: value }, 単位: { 値: 単位 } });
export const validateRecordSection = (sec) => recordProblems(sec, '節');
// 記録.json 全体の形(欄「節」の各節が validateRecordSection に合う)を確かめる。外れの文字列の配列を返す。
// 単位が「ファイル」のときは、欄の外の欄と、欄「工程」の値も確かめる
export const validateRecord = (obj, 単位 = '全体') => recordProblems(obj, 単位);

// ── 総合の手順の途中で開いてよい URL。automating-e2e-test-execution の check-test-files.mjs と check-preparation-gates.mjs と、準備の検査/urls事実.mjs が使う。──
// 次の 3 つがそろう手順だけ、その手順の注記(// <番号>. )の下で、その URL を開いてよい。
//   - 工程が「総合」である。
//   - 手順の文が、「」で画面の名前を名指ししている。
//   - その画面の URL が、準備情報の 画面.caseScreens(画面ごとの URL の一覧)にある。
// 1 つでも欠けるときは空の配列を返し、始まりの画面の URL だけを許す(決まり/まとめ.sql/始まりのURL.sql が決める)。
// 名前の字を、NUL と片方だけのサロゲートも変えずに SQL で比べるための hex
const hex = (s) => Buffer.from(s, 'utf16le').toString('hex');
// 準備情報.json を読んだ値から、{ 画面の名前 → URL } の Map を返す。入れる行は 決まり/まとめ.sql/画面のURLの採否.sql が決める。
export function screenUrlMap(info) {
  const rows = info?.categories?.画面?.caseScreens;
  const got = (Array.isArray(rows) ? rows : []).map((r) => ({ name: typeof r?.name === 'string' ? r.name.trim() : '', url: typeof r?.url === 'string' ? r.url.trim() : '' }));
  // URL は頭の形だけを決めるので、頭の 8 字を渡す
  const facts = got.map((r) => ({ 名: hex(r.name), 頭: r.url.slice(0, 8).replace(SQLで変わる字, 'x') }));
  const { 行 } = judgeSync({ rules: fileURLToPath(new URL('./決まり/まとめ.sql/画面のURLの採否.sql', import.meta.url)), inputs: { 行: { 中身: { 行: facts } } } }).出す物;
  return new Map(行.map((i) => [got[i].name, got[i].url]));
}
// 手順の文の配列(1 番目が手順 1)から、[{ no, url, name }] を返す。url には公開パスの頭(head)を付ける。出す行は 決まり/まとめ.sql/途中で開けるURL.sql が決める。
export function middleUrlsOf(stage, steps, screens, head = '') {
  const found = [];
  // 手順を読めないときの誤りは、工程が対象のときだけ投げる
  let broken;
  if (screens instanceof Map) {
    try {
      (steps ?? []).forEach((text, i) => {
        // 手順の文の「」の中の字を、画面の名前の候補として取り出すため
        for (const m of String(text ?? '').matchAll(/「([^」]*)」/g)) found.push({ i, name: m[1].trim() });
      });
    } catch (e) { broken = { e }; }
  }
  const facts = {
    工程: typeof stage === 'string' ? stage.replace(SQLで変わる字, 'x') : '',
    画面: screens instanceof Map ? [...screens.keys()].filter((k) => typeof k === 'string').map(hex) : [],
    名: found.map((f) => ({ 手順: f.i, 名: hex(f.name) })),
  };
  const { 対象, 行 } = judgeSync({ rules: fileURLToPath(new URL('./決まり/まとめ.sql/途中で開けるURL.sql', import.meta.url)), inputs: { 手順: { 中身: facts } } }).出す物;
  if (対象 && broken) throw broken.e;
  return 行.map((k) => ({ no: found[k].i + 1, url: withPublicPrefix(screens.get(found[k].name), head), name: found[k].name }));
}
// 行の出力: 「<ID> の手順 <番号> の中で開いてよい URL: <URL>(「<画面の名前>」)」
export const middleUrlLine = (id, m) => `${id} の手順 ${m.no} の中で開いてよい URL: ${m.url}(「${m.name}」)`;

// ── 保留にした行(実行しない行)。テストデータの計画.json の欄「保留にした行」は、ID と理由の組の配列で、あってもなくてもよい。──
export const HELD_KEY = '保留にした行';
// 欄「保留にした行」を { ID → 理由 } の Map にする。欄がないときと配列でないときは空。入れる行は 決まり/まとめ.sql/保留の行の採否.sql が決める。
export function heldMap(plan) {
  const list = plan?.[HELD_KEY];
  const got = (Array.isArray(list) ? list : []).map((r) => ({ id: typeof r?.ID === 'string' ? r.ID.trim() : '', why: typeof r?.理由 === 'string' ? r.理由.trim() : '' }));
  const facts = got.map((r) => ({ ID: hex(r.id), 理由: Number(r.why !== '') }));
  const { 行 } = judgeSync({ rules: fileURLToPath(new URL('./決まり/まとめ.sql/保留の行の採否.sql', import.meta.url)), inputs: { 行: { 中身: { 行: facts } } } }).出す物;
  return new Map(行.map((i) => [got[i].id, got[i].why]));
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
  const { j, 理由: errors, 行 } = readChecked('利用者の呼び名', file);
  for (const i of 行) {
    const r = j.対応[i];
    const name = r.呼び名.trim();
    if (!map.has(name)) map.set(name, (Array.isArray(r.役割) ? r.役割 : [r.役割]).map((x) => x.trim()));
  }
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
