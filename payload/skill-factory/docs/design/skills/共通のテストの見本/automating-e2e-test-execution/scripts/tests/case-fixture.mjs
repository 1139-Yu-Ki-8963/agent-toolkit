#!/usr/bin/env node
// 目的: テストが架空のテストケースの JSON と、場所のファイル、突き合わせ.json、テストデータの計画.json を作る部品(テストのファイルではない)
// 引数: なし(テストが import する部品で、単体では実行しない)
// 読むもの: 引数の文字列だけ
// 書くもの: writeCaseSet と writeMatch と writePlan が、渡されたフォルダの下に JSON を書く
// 終了コード: 0(単体で実行しても何もせず終わる)
// テストケースの表の形の文字列(15 列の行)から、スキーマ(designing-black-box-test-cases の ../共通/references/テストケースの JSON の形.md)を満たすテストケースの JSON を作る。
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const { assignIdentities } = createRequire(import.meta.url)('./テストケースの確かめ.js');

export const CASE_HEAD = '| ID | 対象 | テスト観点 | 確かめること | テスト技法 | 前提条件 | つながる前の行 | 準備 | 手順 | 期待結果 | 結果(合格、不合格、保留) | 実際の結果 | 実施日 | 実施者 | 証跡と不具合の番号 |\n|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|';
// 表の行の両端の | を外し、\| でない | で欄に分けて、欄の中の \| は | に戻すため
const cells = (s) => s.trim().replace(/^\|/, '').replace(/\|$/, '').split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, '|'));
// 文の中の「仮-番号」の番号をすべて取り出すため
const nums = (s) => [...s.matchAll(/仮-(\d+)/g)].map((m) => Number(m[1]));
// 文から仮-番号の並びとその括弧を消し、末尾に残る読点と空白も落とすため
const stripKari = (s) => s.replace(/[(（]?\s*仮-\d+(、\s*仮-\d+)*\s*[)）]?/g, '').replace(/[、\s]+$/, '').trim();

// 「1. 〜 2. 〜」の形の字を、番号と文の組にする。
function numbered(s) {
  // 「1. 」のような番号の区切りで分け、番号と文を組で取り出すため
  const parts = s.split(/(?:^|\s)(\d+)\.\s/).slice(1);
  const out = [];
  for (let i = 0; i < parts.length; i += 2) out.push([Number(parts[i]), parts[i + 1].trim()]);
  return out;
}

function parseScreen(v) {
  if (v === undefined || v === '') return { 名前: 'なし(API だけ)', URL: 'なし', 仮の番号: [] };
  if (v.startsWith('なし')) return { 名前: v, URL: 'なし', 仮の番号: [] };
  // 「名前(URL など)」の形の値を、名前と括弧の中に分けるため
  const m = v.match(/^(.*?)[(（]([^)）]*)[)）]$/);
  if (!m) return { 名前: v, URL: 'なし', 仮の番号: [] };
  const parts = m[2].split('、').map((x) => x.trim());
  // 括弧の中の仮-番号でない部分を、URL として取り出すため
  return { 名前: m[1].trim(), URL: parts.find((p) => !/^仮-\d+$/.test(p)) ?? (nums(m[2]).length > 0 ? '' : 'なし'), 仮の番号: nums(m[2]) };
}

// 表の 1 行(15 列の値の配列)から、テストケース 1 件にする。
export function caseFromCells(c) {
  const [id, target, view, what, tech, pre, prev, prep, steps, expected] = c;
  // 前提条件を「だれ:」「画面:」「データ:」の 3 つの中身に分けるため
  const m = pre.match(/^だれ: ([^。]+)。(?:画面: ([^。]+)。)?(?:データ: (.+)。)?\s*$/u) ?? [];
  const roleRaw = m[1] ?? 'ログインしていない';
  const dataRaw = m[3] ?? 'なし';
  const role = stripKari(roleRaw) || '仮の利用者';
  const data = stripKari(dataRaw) || 'なし';
  const st = numbered(steps);
  const ex = new Map(numbered(expected));
  const base = st.length > 0 ? st : [[1, steps || '操作する。']];
  // 期待結果の番号が手順の数を超えるときは、手順を、番号まで「操作する。」で足す。
  for (let n = base.length + 1; n <= Math.max(0, ...ex.keys()); n++) base.push([n, '操作する。']);
  const list = base.map(([n, t], i) => ({ 手順: t, 期待結果: ex.get(i + 1) ?? '' }));
  // 期待結果の頭の番号「1. 」を外し、最後の手順の期待結果にするため
  if (!list.some((x) => x.期待結果 !== '')) list[list.length - 1].期待結果 = expected.replace(/^\d+\.\s*/, '') || '期待どおりになる。';
  return {
    ID: id,
    対象: target || '対象',
    テスト観点: view || '観点',
    確かめること: what || 'こと',
    テスト技法: tech && tech !== 'なし' ? tech.split('、') : [],
    前提条件: { 実施する利用者: { 役割: role, 仮の番号: nums(roleRaw) }, 開始する画面: parseScreen(m[2]), 事前のデータ: { 内容: data, 仮の番号: nums(dataRaw) } },
    先に行うテストケース: !prev || prev === 'なし' ? [] : prev.split('、').map((x) => x.trim()),
    準備: prep || 'なし',
    手順: list,
    結果: { 結果: '実行前', 実際の結果: [], 判定: '', 実施日: '', 実施者: '', 実施した環境: '', 証跡: [], 保留の理由: '', 修正の提案: [] },
  };
}

// テストケースの JSON の節。使う仮の番号だけ、節「仮に決めた点」に持つ。
function sections(used) {
  return {
    今回の状態: { 指摘の状態: [], 回: '1 回目', 前の回: 'なし', 調べた候補: '候補がない', 消えた指摘: [], 増えた指摘: [], 残った指摘: [], 仮に決めた点の件数: { 前の回: null, 今回: used.length }, この工程に影響のある指摘: [], 追加したテストケース: [], 消したテストケース: [], 中身が変わったテストケース: [], これまでに振った最大の番号: { TC: 1, 仮: Math.max(0, ...used) } },
    網羅: [],
    トレーサビリティ: [],
    テスト技法の選定: [],
    仮に決めた点: used.map((n) => ({ 番号: n, テストベースのどこが読めなかったか: '節 1 は、値を持たない', 仮に決めた中身: '値を決めない', 確かめる相手: '設計書の作成者', 指摘: '' })),
    足りない箇所: [],
    テストしない範囲: ['ホワイトボックステスト', '経験ベースの技法', '受け入れテスト', '移行と業務(運用など)の領域', 'システム統合テスト(結合に仮に置いた)'].map((x) => ({ 範囲の外と決めたもの: x, 理由: '範囲の外と決めたため' })),
    読んだ範囲: { ファイル: [], 候補: [] },
    見出しの分け方: [],
    テストベースへの指摘: [],
  };
}

// 表の形の文字列(見出しの行と区切りの行のあとに行が続く文字列、または行の配列)から、テストケースの JSON のオブジェクトを作る。
export function caseJsonFromRows(rows, stage = '結合') {
  const list = rows.map((r) => caseFromCells(cells(r)));
  // 使った仮-番号を重なりなく集め、番号の小さい順に並べるため
  const used = [...new Set(list.flatMap((t) => [...t.前提条件.実施する利用者.仮の番号, ...t.前提条件.開始する画面.仮の番号, ...t.前提条件.事前のデータ.仮の番号]))].sort((a, b) => a - b);
  // 識別は、対象とテスト観点と確かめることとテスト技法から、スクリプトが作る値(スクリプトの検査が確かめる)
  const ids = assignIdentities(list, 'テストケース');
  const typeOf = { 結合: { テストの種類: 'インターフェーステスト' }, 総合: { テストの種類: '業務シナリオ' } }[stage];
  // テストの種類は、結合と総合のテストケースの必須の欄
  const cases = list.map((c, i) => ({ ID: c.ID, 識別: ids[i], ...typeOf, ...c }));
  const sec = sections(used);
  const pIds = assignIdentities(sec.仮に決めた点, '仮');
  sec.仮に決めた点 = sec.仮に決めた点.map((r, i) => ({ 番号: r.番号, 識別: pIds[i], ...r }));
  return { 工程: stage, テストベース: ['設計書.md'], 確かめる範囲: 'テスト対象と、その中で確かめることの 1 文', テスト環境: '', テストケース: cases, 節: sec };
}

// e2e のフォルダ、テストケースの JSON(e2e のフォルダの隣)、場所のファイルを作る。
export function writeCaseSet(e2e, rows, { stage = '結合', obj = null } = {}) {
  fs.mkdirSync(path.join(e2e, 'cases', stage), { recursive: true });
  const json = path.join(`${e2e}-docs`, `テストケース-${stage}.json`);
  fs.mkdirSync(path.dirname(json), { recursive: true });
  fs.writeFileSync(json, `${JSON.stringify(obj ?? caseJsonFromRows(rows, stage), null, 2)}\n`);
  writePlace(e2e, stage, json);
  return json;
}
export function writePlace(e2e, stage, json) {
  fs.mkdirSync(path.join(e2e, 'cases', stage), { recursive: true });
  fs.writeFileSync(path.join(e2e, 'cases', stage, 'テストケースの場所.json'), `${JSON.stringify({ 'テストケースの JSON': json }, null, 2)}\n`);
}

// 突き合わせ.json。proposals は { ID, 元の文, 直す案, 根拠, 承認 } の配列(承認の省略は「未承認」)。
export function writeMatch(e2e, stage, { rows = [], proposals = [] } = {}) {
  fs.mkdirSync(path.join(e2e, 'cases', stage), { recursive: true });
  const file = path.join(e2e, 'cases', stage, '突き合わせ.json');
  fs.writeFileSync(file, `${JSON.stringify({ 工程: stage, 行: rows, テストケースの修正の提案: proposals.map((p) => ({ 承認: '未承認', ...p })) }, null, 2)}\n`);
  return file;
}
export function writePlan(e2e, stage, rows = []) {
  fs.mkdirSync(path.join(e2e, 'cases', stage), { recursive: true });
  const file = path.join(e2e, 'cases', stage, 'テストデータの計画.json');
  fs.writeFileSync(file, `${JSON.stringify({ 工程: stage, 行: rows }, null, 2)}\n`);
  return file;
}

// ID だけが要るテスト用に、ID の配列から、同じ前提条件のテストケースの JSON と場所のファイルを作る。
export function writeIdCaseSet(e2e, ids, { stage = '結合' } = {}) {
  const rows = ids.map((id) => `| ${id} | 対象 | 観点 | こと | 技法 | だれ: 店員。画面: 一覧(/list)。データ: データが 1 件ある。 | なし | 値 | 1. 押す。 | 1. 出る。 |  |  |  |  |  |`);
  return writeCaseSet(e2e, rows, { stage });
}

// ── 表の形の文字列(古い md の形の見本)から、JSON のファイルの中身を作る部品。テストの見本の文を、JSON のファイルに変えて使うため。──
export function parseTables(md) {
  // md を改行の種類によらず行に分けるため
  const lines = md.split(/\r?\n/);
  const out = [];
  let head = '';
  let fence = false;
  for (let i = 0; i < lines.length; i++) {
    // コードの囲みの始まりと終わりを見分け、中の行を表や見出しに数えないため
    if (/^\s*(```|~~~)/.test(lines[i])) { fence = !fence; continue; }
    if (fence) continue;
    // 見出しの行から # を除いた名前を取り出し、表の見出しにするため
    const h = lines[i].match(/^#{1,6}\s+(.*)$/);
    if (h) { head = h[1].trim(); continue; }
    // 次の行が |---| の区切りの行であることを確かめ、表の始まりを見分けるため
    if (lines[i].trim().startsWith('|') && /^\s*\|[\s:|-]+\|\s*$/.test(lines[i + 1] ?? '')) {
      let j = i + 2;
      while (j < lines.length && lines[j].trim().startsWith('|')) j++;
      out.push({ head, cols: cells(lines[i]), rows: lines.slice(i + 2, j).map(cells) });
      i = j - 1;
    }
  }
  return out;
}
const asObjects = (t) => t.rows.map((r) => Object.fromEntries(t.cols.map((c, n) => [c, r[n] ?? ''])));
const CASE_DEFAULT = { 対象: '対象', テスト観点: '観点', 確かめること: 'こと', テスト技法: 'なし', 前提条件: 'だれ: 店員。画面: 一覧(/list)。データ: データが 1 件ある。', つながる前の行: 'なし', 準備: '値', 手順: '1. 押す。', 期待結果: '1. 出る。' };
// テストケースの表(列は ID だけが必須。ない列は決まった値で埋める)から、テストケースの JSON の文字列を作る。
export function caseJsonTextFromMd(md, stage = '結合') {
  const t = parseTables(md)[0];
  const rows = asObjects(t).map((o) => {
    const v = { ...CASE_DEFAULT, ...o };
    // 値の中の | を \| にして、表の欄が分かれないようにするため
    return `| ${['ID', '対象', 'テスト観点', '確かめること', 'テスト技法', '前提条件', 'つながる前の行', '準備', '手順', '期待結果'].map((c) => String(v[c]).replace(/\|/g, '\\|')).join(' | ')} |`;
  });
  return `${JSON.stringify(caseJsonFromRows(rows, stage), null, 2)}\n`;
}
// 突き合わせの形の文字列から、突き合わせ.json の文字列を作る。最初の表が行の表で、見出し「テストケースの修正の提案」の表が提案(承認の空は「未承認」)。
export function matchJsonTextFromMd(md, stage = '結合') {
  const ts = parseTables(md);
  const prop = ts.find((x) => x.head === 'テストケースの修正の提案');
  const first = ts.find((x) => x !== prop);
  return `${JSON.stringify({ 工程: stage, 行: first ? asObjects(first) : [], テストケースの修正の提案: prop ? asObjects(prop).map((p) => ({ ...p, 承認: p.承認 === '' ? '未承認' : p.承認 })) : [] }, null, 2)}\n`;
}
// 最初の表の行を、列の名前を欄の名前にして 行 の配列に持つ JSON の文字列を作る(仕分け.json とテストデータの計画.json の見本)。
export function rowsJsonTextFromMd(md, stage = '結合') {
  const t = parseTables(md)[0];
  return `${JSON.stringify({ 工程: stage, 行: t ? asObjects(t) : [] }, null, 2)}\n`;
}
// e2e のフォルダの下のパスと、古い形の見本の中身から、JSON のファイルのパスと中身にする。変える対象でないパスは、そのまま返す。
export function jsonFixture(rel, content, stage = '結合') {
  if (typeof content !== 'string') return [rel, content];
  // md の形で書く突き合わせ、仕分け、テストデータの計画を、パスで見分けて工程の名前を取るため
  const m = rel.match(/^cases\/([^/]+)\/(突き合わせ|仕分け|テストデータの計画)\.md$/);
  if (!m) return [rel, content];
  // 拡張子の .md を .json に変えて、書く先の名前にするため
  const to = rel.replace(/\.md$/, '.json');
  if (m[2] === '突き合わせ') return [to, content.startsWith('{') ? content : matchJsonTextFromMd(content, m[1])];
  return [to, content.startsWith('{') ? content : rowsJsonTextFromMd(content, m[1])];
}

// 見本の文は、古い形(表の md)で書き、md のファイルと、JSON のファイル(スクリプトが読む)の両方に書く。
export const at = (dir, p) => { const m = p.match(/^元\/(テストケース-.+\.md)$/); return m ? path.join(`${dir}-docs`, m[1]) : path.join(dir, p); };
export const w = (dir, p, s) => {
  const to = at(dir, p);
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.writeFileSync(to, s);
  // 元のテストケースの md のパスを見分け、工程の名前を取り出すため
  const m = p.match(/^元\/テストケース-(.+)\.md$/);
  if (m) {
    // 書いた md と同じ名前で、拡張子が .json の書き先を作るため
    const json = to.replace(/\.md$/, '.json');
    fs.writeFileSync(json, caseJsonTextFromMd(s, m[1]));
    fs.mkdirSync(path.join(dir, 'cases', m[1]), { recursive: true });
    fs.writeFileSync(path.join(dir, 'cases', m[1], 'テストケースの場所.json'), `${JSON.stringify({ 'テストケースの JSON': json })}\n`);
    return;
  }
  // cases/<工程>/ のパスから工程の名前を取り、JSON の形の見本に直すため
  const [jp, js] = jsonFixture(p, s, p.match(/^cases\/([^/]+)\//)?.[1]);
  if (jp !== p) fs.writeFileSync(path.join(dir, jp), js);
};
// secrets/ のファイルの、利用者 1 人の 3 行(<名前>、ID、_ROLE の呼び名、パスワード)。
export const user = (key, id, role, pw) => `E2E_USER_${key}_ID=${id}\nE2E_USER_${key}_ROLE=${role}\nE2E_USER_${key}_PASSWORD=${pw}\n`;
