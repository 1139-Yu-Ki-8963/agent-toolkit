#!/usr/bin/env node
// 目的: テストの見本を、行の多い表の字で短く書き、テストケースの JSON、突き合わせの JSON、テストデータの計画の JSON に直す部品を、テストに渡す
// 引数: なし(テストが import する)
// 読むもの: なし
// 書くもの: なし
// 終了コード: なし
// 見本は、前の版の md の表と同じ列(ID、前提条件、準備、手順、期待結果、つながる前の行)の字で書き、JSON の欄に分ける。見本の値は、すべて架空の値とする。
// 欄の一部だけを持つ見本も受けるので、直した JSON は、検査 check-test-cases-json.js の形に合うとは限らない(形の検査のテストは、別の見本を使う)。

import { createRequire } from 'node:module';

const { assignIdentities } = createRequire(import.meta.url)('../check-test-cases-json.js');

// 表の行を、両端の | を除いて、逆斜線で逃がした \| では分けないセルにする
const cells = (s) => s.trim().replace(/^\|/, '').replace(/\|$/, '').split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, '|'));

// md の表を、直前の見出しとともに取り出す
export function tablesOfText(text) {
  const lines = text.split('\n');
  const out = [];
  let head = '';
  let fence = false;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    // コードの囲みの始まりと終わりの行を見分け、囲みの中の表を読まないため
    if (/^\s*(```|~~~)/.test(l)) { fence = !fence; continue; }
    if (fence) continue;
    // 見出しの行を見分け、# を除いた見出しの字を取り出すため
    const h = l.match(/^#{1,6}\s+(.*)$/);
    if (h) { head = h[1].trim(); continue; }
    // 次の行が区切りの行である | で始まる行を、表の見出しの行と見分けるため
    if (l.trim().startsWith('|') && /^\s*\|[\s:|-]+\|\s*$/.test(lines[i + 1] ?? '')) {
      const t = { head, cols: cells(l), rows: [] };
      i += 2;
      while (i < lines.length && lines[i].trim().startsWith('|')) { t.rows.push(cells(lines[i])); i++; }
      i--;
      out.push(t);
    }
  }
  return out;
}

// 1 行目の「# <工程>の<文書の種類>」の見出しから、工程の名前を取り出すため
const stageOf = (text, fallback) => text.split('\n')[0].match(/^#\s+(.+?)の(?:テストケース|突き合わせ|テストデータの計画)\s*$/)?.[1] ?? fallback;
// 字の中の「仮-数字」をすべて探し、番号を数にして取り出すため
const kariNums = (s) => [...String(s).matchAll(/仮-(\d+)/g)].map((m) => Number(m[1]));

// 前提条件の 1 文を、役割、画面、事前のデータに分ける。1 文の形に合わないときは、全体を事前のデータの内容にする
function preconditionOf(pre) {
  // 前提条件の字を、だれ、画面、データの 3 つに分けるため
  const m = pre.match(/^だれ: (.*?)。画面: (.*?)。データ: (.*)。$/u);
  if (!m) return { 実施する利用者: { 役割: 'ログインしていない', 仮の番号: [] }, 開始する画面: { 名前: '一覧', URL: '/', 仮の番号: [] }, 事前のデータ: { 内容: pre, 仮の番号: [] } };
  const [, role, screen, data] = m;
  let name = screen;
  let url = '';
  let nums = [];
  // 「なし(外部: …)」と「なし(API: …)」は、名前が括弧を持つので分けない
  const p = screen.match(/^(.*?)[(（]([^)）]*)[)）]$/u);
  // 画面の字が「名前(中身)」の形で、「なし」で始まらないときを見分けるため
  if (p && !/^なし/.test(screen)) {
    name = p[1];
    const first = p[2].split('、')[0].trim();
    // 括弧の中の最初の字が、http の URL か / で始まるパスのときだけ URL にするため
    if (/^(https?:\/\/|\/)/.test(first)) url = first;
    nums = kariNums(p[2]);
  }
  return { 実施する利用者: { 役割: role, 仮の番号: [] }, 開始する画面: { 名前: name, URL: url, 仮の番号: nums }, 事前のデータ: { 内容: data, 仮の番号: [] } };
}

// 「1. 押す 2. 出る」のように番号で始まる字を、番号ごとの文に分ける
function numbered(cell) {
  // 番号と点の前の <br> か空白で区切り、番号ごとの文に分けるため
  const parts = cell.split(/(?:<br>|\s)(?=\d+\.\s)/u).map((x) => x.trim()).filter(Boolean);
  const map = new Map();
  for (const x of parts) {
    // 各文を、番号と本文に分けるため
    const m = x.match(/^(\d+)\.\s*(.*)$/su);
    if (m) map.set(Number(m[1]), m[2]);
    else if (x !== '') map.set(map.size + 1, x);
  }
  return map;
}

// 表の字(最初の表がテストケースの表)を、テストケースの JSON にする
export function casesFromTable(text, stageFallback = '結合') {
  const t = tablesOfText(text)[0] ?? { cols: [], rows: [] };
  const at = (r, n) => (t.cols.includes(n) ? r[t.cols.indexOf(n)] ?? '' : '');
  const cases = t.rows.map((r) => {
    const steps = numbered(at(r, '手順'));
    const exp = numbered(at(r, '期待結果'));
    const top = Math.max(0, ...steps.keys(), ...exp.keys());
    const list = [];
    for (let n = 1; n <= top; n++) list.push({ 手順: steps.get(n) ?? '', 期待結果: exp.get(n) ?? '' });
    const prev = at(r, 'つながる前の行');
    return {
      ID: at(r, 'ID'),
      対象: at(r, '対象') || '画面',
      テスト観点: at(r, 'テスト観点') || '観点',
      確かめること: at(r, '確かめること') || '確かめること',
      テスト技法: [],
      前提条件: preconditionOf(at(r, '前提条件')),
      先に行うテストケース: prev === '' || prev === 'なし' ? [] : prev.split('、').map((x) => x.trim()).filter(Boolean),
      準備: t.cols.includes('準備') ? at(r, '準備') : 'なし',
      手順: list,
      結果: { 結果: '実行前', 実際の結果: [], 判定: '', 実施日: '', 実施者: '', 実施した環境: '', 証跡: [], 保留の理由: '', 修正の提案: [] },
    };
  });
  // 識別は、対象とテスト観点と確かめることとテスト技法から、スクリプトが作る値(スクリプトの検査が確かめる)
  const ids = assignIdentities(cases, 'テストケース');
  const stage = stageOf(text, stageFallback);
  const typeOf = { 結合: { テストの種類: 'インターフェーステスト' }, 総合: { テストの種類: '業務シナリオ' } }[stage];
  // テストの種類は、結合と総合のテストケースの必須の欄
  const withIds = cases.map((c, i) => ({ ID: c.ID, 識別: ids[i], ...typeOf, ...c }));
  return { 工程: stage, テストベース: ['docs/設計.md'], 確かめる範囲: '見本の範囲', テスト環境: '', テストケース: withIds, 節: {} };
}

// 表の字を、欄の名前と値の組の配列にする。空の字の承認は「未承認」にする
function rowsOf(t) { return t.rows.map((r) => Object.fromEntries(t.cols.map((c, i) => [c, c === '承認' && (r[i] ?? '') === '' ? '未承認' : r[i] ?? '']))); }

// 表の字(最初の表が行の表、見出し「テストケースの修正の提案」の表が提案)を、突き合わせの JSON にする
export function matchingFromTable(text, stageFallback = '結合') {
  const ts = tablesOfText(text);
  const rows = ts.find((x) => x.head !== 'テストケースの修正の提案' && x.cols.includes('ID'));
  const prop = ts.find((x) => x.head === 'テストケースの修正の提案');
  const out = { 工程: stageOf(text, stageFallback), 行: rows ? rowsOf(rows) : [] };
  if (prop) out['テストケースの修正の提案'] = rowsOf(prop);
  return out;
}

// 表の字を、テストデータの計画の JSON にする
export function planFromTable(text, stageFallback = '結合') {
  const t = tablesOfText(text)[0] ?? { cols: [], rows: [] };
  return { 工程: stageOf(text, stageFallback), 行: rowsOf(t), 作らない理由: [], fixtureごとの作るデータ: [], 決めた経緯: ['見本'], アプリが書く表: [] };
}

// テストが e2e のフォルダに書く字を、書く先のパスで見分けて JSON にする。JSON の字は、そのまま返す
export function jsonFor(rel, text) {
  if (typeof text !== 'string') return text;
  // { か [ で始まる、すでに JSON の字を見分け、変えずに返すため
  if (/^\s*[{[]/.test(text)) return text;
  // パスの cases/ の下か前の写しの名前から、工程の名前を取り出すため
  const stage = rel.match(/cases\/([^/]+)\//)?.[1] ?? rel.match(/突き合わせ-([^.]+)\.前/)?.[1] ?? '結合';
  // テストケースのファイルを見分け、表をテストケースの JSON にするため
  if (/(^|\/)元\/.*\.json$/.test(rel) || /テストケース[^/]*\.json$/.test(rel)) return JSON.stringify(casesFromTable(text, stage), null, 2);
  // 突き合わせのファイルを見分け、表を突き合わせの JSON にするため
  if (/突き合わせ[^/]*\.json$/.test(rel)) return JSON.stringify(matchingFromTable(text, stage), null, 2);
  // テストデータの計画のファイルを見分け、表を計画の JSON にするため
  if (/テストデータの計画[^/]*\.json$/.test(rel)) return JSON.stringify(planFromTable(text, stage), null, 2);
  return text;
}

// check-test-cases-json.js の形に合うテストケースの JSON を、表の字から作る。ID は TC-<番号> の形、欄は空でない字とし、節は 0 件の形で持つ。
export function validCases(text, stage = '結合') {
  const obj = casesFromTable(text, stage);
  obj.工程 = stage;
  for (const c of obj.テストケース) {
    c.前提条件.実施する利用者.役割 ||= 'ログインしていない';
    c.前提条件.開始する画面.名前 ||= '一覧';
    if (c.前提条件.開始する画面.URL === '' && c.前提条件.開始する画面.仮の番号.length === 0) c.前提条件.開始する画面.URL = '/';
    c.前提条件.事前のデータ.内容 ||= 'なし';
    c.準備 ||= 'なし';
    if (c.手順.length === 0) c.手順.push({ 手順: '画面を開く。', 期待結果: '一覧が出る。' });
    for (const s of c.手順) s.手順 ||= '画面を操作する。';
    if (!c.手順.some((s) => s.期待結果 !== '')) c.手順[c.手順.length - 1].期待結果 = '期待どおりに出る。';
  }
  // ID の数字以外の字を除き、いちばん大きい番号を求めるため
  const max = Math.max(0, ...obj.テストケース.map((c) => Number(String(c.ID).replace(/\D/g, '')) || 0));
  obj.節 = {
    今回の状態: { 指摘の状態: [], 回: '1 回目', 前の回: 'なし', 調べた候補: '依頼の文面で指定した', 消えた指摘: [], 増えた指摘: [], 残った指摘: [], 仮に決めた点の件数: { 前の回: null, 今回: 0 }, この工程に影響のある指摘: [], 追加したテストケース: [], 消したテストケース: [], 中身が変わったテストケース: [], これまでに振った最大の番号: { TC: max, 仮: 0 } },
    網羅: [], トレーサビリティ: [], テスト技法の選定: [], 仮に決めた点: [], 足りない箇所: [],
    テストしない範囲: ['ホワイトボックステスト', '経験ベースの技法', '受け入れテスト', '移行と業務(運用など)の領域', 'システム統合テスト(結合に仮に置いた)'].map((x) => ({ 範囲の外と決めたもの: x, 理由: '範囲の外と決めたため' })),
    読んだ範囲: { ファイル: [], 候補: [] }, 見出しの分け方: [], テストベースへの指摘: [],
  };
  return obj;
}
