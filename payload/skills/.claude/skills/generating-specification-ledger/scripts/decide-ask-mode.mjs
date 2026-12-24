#!/usr/bin/env node
// 目的: 人に承認してもらう候補を集め、聞き方を決める。候補は、上流か下流のつながりがなく、承認も却下も今は決めないの答えもない記載(find-unanswered-items.mjs が見つけ、このスクリプトが pending の表に「上流なし」か「下流なし」の候補として書く)と、作業中の spec.db の pending の表の行(今の回で「今は決めない」と答えたものを除く)と、承認したときの両端の指紋が今の中身と違う承認(使わずに、その分だけ聞き直す)とする。対象外(読んだファイルが 1 本もない)の工程の行と承認は、「同じ仕様か」を除いて候補にしない。聞き方は、0 件が「なし」、1 件から 4 件が「ユーザー確認」、5 件から 10 件が「番号付きの一覧」、11 件以上が「組」(10 件ずつ)とする。前の回がなく、候補が 51 件以上のときは、欄「初回で多いか」を「はい」にし、候補を機能の名前の順に並べてから番号を振る
// 引数: "<一時フォルダのパス>"
// 読むもの: <一時フォルダのパス>/spec.db の source_file、pending、approval、つながりの表、no_downstream、no_upstream、仕様の表、run、entry_version、code_symbol、test_case、feature、../references/承認の候補の一覧.schema.json、../.tools/node_modules(Ajv 一式。環境変数 SKILL_DATA_CHECK_TOOLS があるときはそのフォルダの node_modules)
// 書くもの: <一時フォルダのパス>/spec.db の pending(答えを持たない記載の候補の行)と、<一時フォルダのパス>/承認の候補の一覧.json と、標準出力に同じ JSON(聞き方が「組」のときは、欄「聞き方」「初回で多いか」「候補の件数」だけ。前の聞き方の <一時フォルダのパス>/答え/、組の一覧.json、承認の候補を見る.html は、候補の番号が変わるので消す)({"候補": [{"候補の番号", "種類", "機能", "上流の記載", "下流の記載", "質問の文", "元"}], "聞き方", "初回で多いか", "質問の文"(番号付きの一覧のときだけ)})。止まるときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行。環境変数 TMPDIR の下に、形を確かめる一時のファイルを作り、終わる前に消す
// 終了コード: 0 は候補を集めた(0 件でも 0)。1 は作業中の spec.db を開けないか、承認の候補の一覧が形に合わないか、Ajv 一式を読めない。2 は引数の誤り。5 は node:sqlite を使えない
import fs from 'node:fs';
import { writeShaped } from './shape-guard.mjs';
import path from 'node:path';
import { LedgerError, guard, isMain, openWork } from './ledger-db.mjs';
import { reqOfSpec } from './assign-spec-numbers.mjs';
import { insertUnansweredPending } from './find-unanswered-items.mjs';
import { absentCols } from './decide-marks.mjs';
import { excerpt } from './match-entries.mjs';

export const ANSWER_HELP = '答えの書き方: 承認 1,2 却下 3 今は決めない 4(書かなかった番号は、今は決めない)';
export const FIRST_MANY = 51;

function oldText(db, no, fp) {
  // 同じ指紋の文が 2 つ以上の回にあるときは、いちばん新しい回の文を使うため、新しい回を先頭にする
  return db.prepare('SELECT text FROM entry_version WHERE spec_no = ? AND fp = ? ORDER BY run_id DESC LIMIT 1').get(no, fp)?.text ?? null;
}
// 承認したあとに中身が変わった承認の一覧(聞き直す候補)。固定の文で探す
const STALE = [
  { 表: 'req_basic_link', sql: "SELECT l.req AS up, l.bd AS down, l.req_fp AS upfp, l.bd_fp AS downfp, r.fp AS upnow, b.fp AS downnow, r.text AS uptext, b.text AS downtext, 'つながり' AS what FROM req_basic_link l JOIN requirement r ON r.spec_no = l.req AND r.status = '有効' JOIN basic_design b ON b.spec_no = l.bd AND b.status = '有効' WHERE l.origin = '承認' AND l.state = '有効' AND (l.req_fp <> r.fp OR l.bd_fp <> b.fp)", layer: '要件' },
  { 表: 'basic_detail_link', sql: "SELECT l.bd AS up, l.dd AS down, l.bd_fp AS upfp, l.dd_fp AS downfp, b.fp AS upnow, d.fp AS downnow, b.text AS uptext, d.text AS downtext, 'つながり' AS what FROM basic_detail_link l JOIN basic_design b ON b.spec_no = l.bd AND b.status = '有効' JOIN detailed_design d ON d.spec_no = l.dd AND d.status = '有効' WHERE l.origin = '承認' AND l.state = '有効' AND (l.bd_fp <> b.fp OR l.dd_fp <> d.fp)", layer: '基本設計' },
  { 表: 'detail_code_link', sql: "SELECT l.dd AS up, l.sym_key AS down, l.dd_fp AS upfp, l.sym_fp AS downfp, d.fp AS upnow, s.fp AS downnow, d.text AS uptext, s.name AS downtext, 'つながり' AS what FROM detail_code_link l JOIN detailed_design d ON d.spec_no = l.dd AND d.status = '有効' LEFT JOIN code_symbol s ON s.sym_key = l.sym_key WHERE l.origin = '承認' AND l.state = '有効' AND (l.dd_fp <> d.fp OR s.sym_key IS NULL OR l.sym_fp <> s.fp)", layer: '詳細設計' },
  { 表: 'test_link', sql: "SELECT k.level AS level, k.spec_no AS up, k.test_key AS down, k.spec_fp AS upfp, k.test_fp AS downfp, x.fp AS upnow, t.fp AS downnow, x.text AS uptext, t.name AS downtext, 'つながり' AS what FROM test_link k JOIN (SELECT spec_no, fp, text FROM requirement WHERE status = '有効' UNION ALL SELECT spec_no, fp, text FROM basic_design WHERE status = '有効' UNION ALL SELECT spec_no, fp, text FROM detailed_design WHERE status = '有効') x ON x.spec_no = k.spec_no LEFT JOIN test_case t ON t.test_key = k.test_key WHERE k.origin = '承認' AND k.state = '有効' AND (k.spec_fp <> x.fp OR t.test_key IS NULL OR k.test_fp <> t.fp)", layer: null },
  { 表: 'no_downstream', sql: "SELECT n.layer AS layer2, n.no AS up, NULL AS down, n.fp_at_approval AS upfp, NULL AS downfp, x.fp AS upnow, NULL AS downnow, x.text AS uptext, NULL AS downtext, n.layer || 'に書かない' AS what FROM no_downstream n JOIN (SELECT spec_no, fp, text FROM requirement WHERE status = '有効' UNION ALL SELECT spec_no, fp, text FROM basic_design WHERE status = '有効' UNION ALL SELECT spec_no, fp, text FROM detailed_design WHERE status = '有効') x ON x.spec_no = n.no WHERE n.fp_at_approval <> x.fp", layer: null },
  { 表: 'no_upstream', sql: "SELECT n.layer AS layer2, n.no AS up, NULL AS down, n.fp_at_approval AS upfp, NULL AS downfp, x.fp AS upnow, NULL AS downnow, x.text AS uptext, NULL AS downtext, '上流に書かない' AS what FROM no_upstream n JOIN (SELECT spec_no AS k, fp, text FROM basic_design WHERE status = '有効' UNION ALL SELECT spec_no, fp, text FROM detailed_design WHERE status = '有効' UNION ALL SELECT sym_key, fp, name FROM code_symbol UNION ALL SELECT test_key, fp, name FROM test_case) x ON x.k = n.no WHERE n.fp_at_approval <> x.fp", layer: null },
];

// 聞き直しの行が関わる工程の列。表ごとの両端と、「書かない」の承認の工程
// 候補を仕様管理票のどの列に出すかを決めるため、仕様の番号の頭の文字(BD-、DD-)から、その仕様の工程の列を決める。要件は列を持たないので null にする
const PREFIX_LAYER = (no) => (/^BD-/.test(no) ? '基本設計' : /^DD-/.test(no) ? '詳細設計' : null);
const staleLayers = (table, r) => ({
  req_basic_link: ['基本設計'], basic_detail_link: ['基本設計', '詳細設計'], detail_code_link: ['詳細設計', 'コード'],
  test_link: [PREFIX_LAYER(r.up), `${r.level}テスト`], no_downstream: [PREFIX_LAYER(r.up), r.layer2], no_upstream: [r.layer2],
}[table]);

export function collectCandidates(db) {
  const absent = absentCols(db);
  const featureOf = (req) => (req ? db.prepare('SELECT f.name AS name FROM requirement r JOIN feature f ON f.id = r.feature WHERE r.spec_no = ?').get(req)?.name : null) ?? '(機能なし)';
  const cands = [];
  const deferred = [];
  // 候補の番号を、同じ spec.db ならいつも同じにするため、書いた順(pending_id)に並べる
  for (const p of db.prepare('SELECT pending_id, kind, col, req, up_no, down_no, question, detail FROM pending ORDER BY pending_id').all()) {
    const detail = JSON.parse(p.detail ?? '{}');
    if (detail.deferred) { deferred.push(detail.元 ? JSON.stringify(detail.元) : null); continue; }
    // 「同じ仕様か」は工程の抜けではないので、対象外の列でも聞く
    if (p.kind !== '同じ仕様か' && [p.col, detail.上流の工程].some((c) => absent.has(c))) continue;
    cands.push({ 種類: p.kind, 機能: featureOf(p.req), 上流の記載: p.up_no, 下流の記載: p.down_no, 質問の文: p.question, 元: { 表: 'pending', pending_id: p.pending_id } });
  }
  const deferredSet = new Set(deferred.filter(Boolean));
  for (const s of STALE) {
    for (const r of db.prepare(s.sql).all()) {
      const 元 = { 表: s.表, 上流: r.up, 下流: r.down, ...(r.layer2 ? { 工程: r.layer2 } : {}) };
      if (deferredSet.has(JSON.stringify(元)) || staleLayers(s.表, r).some((c) => absent.has(c))) continue;
      // 上流の番号の前の部分(REQ-、BD-、DD-)で、上流の記載がどの工程の仕様かを決めるため
      const layer = s.layer ?? (/^REQ-/.test(r.up) ? '要件' : /^BD-/.test(r.up) ? '基本設計' : /^DD-/.test(r.up) ? '詳細設計' : null);
      const old = oldText(db, r.up, r.upfp);
      // 下流が文書の仕様の番号(REQ-、BD-、DD-で始まる)のときだけ、承認したときの文を探し、コードとテストの名前では探さないため
      const oldDown = r.down && /^(REQ|BD|DD)-/.test(r.down) ? oldText(db, r.down, r.downfp) : null;
      const parts = [`承認した「${r.what}」(${r.up}${r.down ? ` と ${r.down}` : ''})は、承認したあとに記載が変わりました`];
      if (r.upfp !== r.upnow) parts.push(`${r.up} の承認したときの文: 「${old ? excerpt(old, [r.uptext]) : '残っていない'}」、今の文: 「${excerpt(r.uptext, old ? [old] : [])}」`);
      if (r.down && r.downfp !== r.downnow) parts.push(`${r.down} の承認したときの文: 「${oldDown ? excerpt(oldDown, [r.downtext ?? '']) : '残っていない'}」、今の文: 「${r.downtext ? excerpt(r.downtext, oldDown ? [oldDown] : []) : '今の文書、コード、テストにない'}」`);
      cands.push({ 種類: '聞き直し', 機能: featureOf(layer ? reqOfSpec(db, layer, r.up) : null), 上流の記載: r.up, 下流の記載: r.down, 質問の文: `${parts.join('。')}。今の中身でも承認しますか。`, 元 });
    }
  }
  return cands.map((c, i) => ({ 候補の番号: i + 1, ...c }));
}

export function askModeOf(n) {
  return n === 0 ? 'なし' : n <= 4 ? 'ユーザー確認' : n <= 10 ? '番号付きの一覧' : '組';
}
export const listText = (cands) => `承認の候補が ${cands.length} 件あります。${ANSWER_HELP}\n${cands.map((c) => `${c.候補の番号}. [${c.種類}] ${c.質問の文}`).join('\n')}`;

function main() {
  const args = process.argv.slice(2);
  if (args.length !== 1) {
    console.error('理由: 聞き方を決めるスクリプトの引数が、"<一時フォルダのパス>" の 1 つでない');
    console.error('ユーザーが次にすること: node "<SKILL.md があるフォルダ>/scripts/decide-ask-mode.mjs" "<一時フォルダのパス>" の形で、もう一度実行する');
    process.exit(2);
  }
  const db = openWork(args[0]);
  // 上流か下流のつながりがなく、答えもない記載を、「上流なし」か「下流なし」の候補にして、人に聞く
  insertUnansweredPending(db);
  const cands = collectCandidates(db);
  const runs = Number(db.prepare('SELECT COUNT(*) AS n FROM run').get().n);
  db.close();
  const mode = askModeOf(cands.length);
  const many = runs <= 1 && cands.length >= FIRST_MANY;
  // 初回で多いときは、同じ機能の候補が続く番号になるように、機能の名前の順に並べてから番号を振り直す。組は番号の順に切る
  if (many) cands.sort((a, b) => (a.機能 < b.機能 ? -1 : a.機能 > b.機能 ? 1 : 0)).forEach((c, i) => { c.候補の番号 = i + 1; });
  const out = { 候補: cands, 聞き方: mode, 初回で多いか: many ? 'はい' : 'いいえ' };
  if (mode === '番号付きの一覧') out.質問の文 = listText(cands);
  // 前の聞き方の答えの文と組の一覧と見る HTML は、候補の番号が変わるので、消す
  for (const name of ['答え', '組の一覧.json', '承認の候補を見る.html']) fs.rmSync(path.join(args[0], name), { recursive: true, force: true });
  fs.mkdirSync(args[0], { recursive: true });
  const shape = writeShaped('承認の候補の一覧', path.join(args[0], '承認の候補の一覧.json'), out);
  if (shape.length > 0) throw new LedgerError(1, `承認の候補の一覧が形に合わない(${shape.join('、')})`, '作業中の spec.db の pending の表の中身を確かめてから、もう一度実行する');
  // 聞き方が「組」のときは、候補が多いので、標準出力には聞き方と件数だけを出し、候補の全件は承認の候補の一覧.json に置く(組に分ける step が、そのファイルを読む)
  console.log(JSON.stringify(mode === '組' ? { 聞き方: mode, 初回で多いか: out.初回で多いか, 候補の件数: cands.length } : out));
}
if (isMain(import.meta.url)) guard(main);
