#!/usr/bin/env node
// 目的: 仕様管理票の疎通の印を、固定の SQL だけで決める部品。要件 1 件ごとに、基本設計、詳細設計、コード、単体テスト、結合テスト、総合テストの 6 列の重さを返す。AI の出力を読む箇所を持たない。重さは ✕=4、△(承認のあとの変更)=3、？(問い合わせ中)=2、●=1、−(書かないと承認済み)=0 とし、上流の列に疎通がないために下流をたどれない欄は 5 とする。読んだファイルが 1 本もない工程の列は、対象外=6 とする。つながりの表は、列 state が「有効」の行だけを使い、端の仕様が削除のつながりを疎通に数えない
// 引数: なし(import して使う。直接実行すると何もせず終了コード 0 で終わる)
// 読むもの: 引数の DB の source_file、requirement、basic_design、detailed_design、code_symbol、test_case、req_basic_link、basic_detail_link、detail_code_link、test_link、no_downstream、pending
// 書くもの: DB の temp の view 11 本(一時のもので、DB のファイルには残らない)
// 終了コード: 0 は正常
import { isMain } from './ledger-db.mjs';

export const COLS = ['基本設計', '詳細設計', 'コード', '単体テスト', '結合テスト', '総合テスト'];
export const SEV = { 疎通なし: 4, 承認のあとの変更: 3, 問い合わせ中: 2, 疎通あり: 1, 書かないと承認済み: 0, たどれない: 5, 対象外: 6 };
// 表に ✕ を出す重さ(抜け、承認のあとの変更、問い合わせ中)
export const needCheck = (sev) => sev >= 2 && sev <= 4;
// 表に出す印。● は疎通あり、− は書かないと承認済み、✕ は要確認、空は上流の列が ✕ か対象外のためにたどれない欄
export const markOf = (sev) => (needCheck(sev) ? '✕' : sev === 5 ? '' : sev === 6 ? '対象外' : sev === 0 ? '−' : '●');
// 読んだファイルが 1 本もない工程の列。この列は、抜けにも、人に聞く候補にも、検査の指摘にも数えない
export function absentCols(db) {
  const have = new Set(db.prepare("SELECT DISTINCT layer FROM source_file WHERE status = '解析した'").all().map((r) => r.layer));
  return new Set(COLS.filter((c) => !have.has(c)));
}

// 固定の SQL。値を文字列で組み立てず、工程ごとの列の名前と表の名前は、文に直接書く。raw は、たどる先がないときの -1(たどれない)と NULL(道がない)を持つ
export const MARK_SQL = [
  // 基本設計の列
  `CREATE TEMP VIEW IF NOT EXISTS v_raw_bd AS
   SELECT r.spec_no AS req, CASE
     WHEN r.status <> '有効' THEN 4
     WHEN NOT EXISTS(SELECT 1 FROM req_basic_link l WHERE l.req = r.spec_no AND l.state = '有効') THEN
       CASE WHEN EXISTS(SELECT 1 FROM no_downstream n WHERE n.no = r.spec_no AND n.layer = '基本設計' AND n.fp_at_approval = r.fp) THEN 0 ELSE 4 END
     ELSE (SELECT MAX(CASE WHEN b.spec_no IS NULL OR b.status <> '有効' THEN 4 WHEN l.bd_fp <> b.fp OR l.req_fp <> r.fp THEN 3 ELSE 1 END)
           FROM req_basic_link l LEFT JOIN basic_design b ON b.spec_no = l.bd WHERE l.req = r.spec_no AND l.state = '有効') END AS raw,
     EXISTS(SELECT 1 FROM pending p WHERE p.req = r.spec_no AND p.col = '基本設計') AS pend
   FROM requirement r`,
  `CREATE TEMP VIEW IF NOT EXISTS v_mark_bd AS
   SELECT req, CASE WHEN pend = 1 AND raw IN (0, 1) THEN 2 ELSE raw END AS sev FROM v_raw_bd`,
  // 詳細設計の列。基本設計の疎通がない道は -1(たどれない)とし、ほかの道の重さを隠さない
  `CREATE TEMP VIEW IF NOT EXISTS v_raw_dd AS
   SELECT r.spec_no AS req, CASE
     WHEN r.status <> '有効' THEN 4
     WHEN NOT EXISTS(SELECT 1 FROM req_basic_link l WHERE l.req = r.spec_no AND l.state = '有効')
       AND EXISTS(SELECT 1 FROM no_downstream n WHERE n.no = r.spec_no AND n.layer = '基本設計' AND n.fp_at_approval = r.fp) THEN 0
     ELSE (SELECT MAX(CASE
         WHEN b.spec_no IS NULL OR b.status <> '有効' THEN -1
         WHEN NOT EXISTS(SELECT 1 FROM basic_detail_link y WHERE y.bd = l.bd AND y.state = '有効') THEN
           CASE WHEN EXISTS(SELECT 1 FROM no_downstream n WHERE n.no = l.bd AND n.layer = '詳細設計' AND n.fp_at_approval = b.fp) THEN 0 ELSE 4 END
         ELSE (SELECT MAX(CASE WHEN d.spec_no IS NULL OR d.status <> '有効' THEN 4 WHEN y.dd_fp <> d.fp OR y.bd_fp <> b.fp THEN 3 ELSE 1 END)
               FROM basic_detail_link y LEFT JOIN detailed_design d ON d.spec_no = y.dd WHERE y.bd = l.bd AND y.state = '有効') END)
       FROM req_basic_link l LEFT JOIN basic_design b ON b.spec_no = l.bd WHERE l.req = r.spec_no AND l.state = '有効') END AS raw,
     EXISTS(SELECT 1 FROM pending p WHERE p.req = r.spec_no AND p.col = '詳細設計') AS pend
   FROM requirement r`,
  `CREATE TEMP VIEW IF NOT EXISTS v_mark_dd AS
   SELECT req, CASE WHEN raw IS NULL OR raw = -1 THEN (CASE WHEN pend = 1 THEN 2 ELSE 5 END) WHEN pend = 1 AND raw IN (0, 1) THEN 2 ELSE raw END AS sev FROM v_raw_dd`,
  // コードの列。基本設計と詳細設計の有効な道ごとに見る。道がないときは、詳細設計の列が ー なら ー、そのほかはたどれない
  `CREATE TEMP VIEW IF NOT EXISTS v_raw_code AS
   SELECT r.spec_no AS req, (SELECT MAX(CASE
         WHEN NOT EXISTS(SELECT 1 FROM detail_code_link c WHERE c.dd = d.spec_no AND c.state = '有効') THEN
           CASE WHEN EXISTS(SELECT 1 FROM no_downstream n WHERE n.no = d.spec_no AND n.layer = 'コード' AND n.fp_at_approval = d.fp) THEN 0 ELSE 4 END
         ELSE (SELECT MAX(CASE WHEN s.sym_key IS NULL OR c.sym_fp <> s.fp OR c.dd_fp <> d.fp THEN 3 ELSE 1 END)
               FROM detail_code_link c LEFT JOIN code_symbol s ON s.sym_key = c.sym_key WHERE c.dd = d.spec_no AND c.state = '有効') END)
       FROM req_basic_link l JOIN basic_design b ON b.spec_no = l.bd AND b.status = '有効'
       JOIN basic_detail_link y ON y.bd = b.spec_no AND y.state = '有効' JOIN detailed_design d ON d.spec_no = y.dd AND d.status = '有効'
       WHERE l.req = r.spec_no AND l.state = '有効') AS raw,
     EXISTS(SELECT 1 FROM pending p WHERE p.req = r.spec_no AND p.col = 'コード') AS pend
   FROM requirement r`,
  `CREATE TEMP VIEW IF NOT EXISTS v_mark_code AS
   SELECT r.spec_no AS req, CASE
     WHEN r.status <> '有効' THEN 4
     WHEN c.raw IS NOT NULL THEN (CASE WHEN c.pend = 1 AND c.raw IN (0, 1) THEN 2 ELSE c.raw END)
     WHEN c.pend = 1 THEN 2
     WHEN d.sev = 0 THEN 0
     ELSE 5 END AS sev
   FROM requirement r JOIN v_raw_code c ON c.req = r.spec_no JOIN v_mark_dd d ON d.req = r.spec_no`,
  // 単体テストの列。コードがない詳細設計の単体テストの抜けは、コードの抜けの側で数え、-1(たどれない)にする
  `CREATE TEMP VIEW IF NOT EXISTS v_raw_unit AS
   SELECT r.spec_no AS req, (SELECT MAX(CASE
         WHEN EXISTS(SELECT 1 FROM test_case t WHERE t.ref_no = d.spec_no AND t.level = '単体') THEN 1
         WHEN EXISTS(SELECT 1 FROM test_link k WHERE k.spec_no = d.spec_no AND k.state = '有効' AND k.level = '単体') THEN
           (SELECT MAX(CASE WHEN t.test_key IS NULL OR t.fp <> k.test_fp OR k.spec_fp <> d.fp THEN 3 ELSE 1 END)
            FROM test_link k LEFT JOIN test_case t ON t.test_key = k.test_key WHERE k.spec_no = d.spec_no AND k.state = '有効' AND k.level = '単体')
         WHEN EXISTS(SELECT 1 FROM no_downstream n WHERE n.no = d.spec_no AND n.layer = '単体テスト' AND n.fp_at_approval = d.fp) THEN 0
         WHEN NOT EXISTS(SELECT 1 FROM detail_code_link c WHERE c.dd = d.spec_no AND c.state = '有効')
           AND EXISTS(SELECT 1 FROM source_file f WHERE f.layer = 'コード' AND f.status = '解析した') THEN
           CASE WHEN EXISTS(SELECT 1 FROM no_downstream n WHERE n.no = d.spec_no AND n.layer = 'コード' AND n.fp_at_approval = d.fp) THEN 0 ELSE -1 END
         ELSE 4 END)
       FROM req_basic_link l JOIN basic_design b ON b.spec_no = l.bd AND b.status = '有効'
       JOIN basic_detail_link y ON y.bd = b.spec_no AND y.state = '有効' JOIN detailed_design d ON d.spec_no = y.dd AND d.status = '有効'
       WHERE l.req = r.spec_no AND l.state = '有効') AS raw,
     EXISTS(SELECT 1 FROM pending p WHERE p.req = r.spec_no AND p.col = '単体テスト') AS pend
   FROM requirement r`,
  `CREATE TEMP VIEW IF NOT EXISTS v_mark_unit AS
   SELECT r.spec_no AS req, CASE
     WHEN r.status <> '有効' THEN 4
     WHEN u.raw IS NULL THEN (CASE WHEN u.pend = 1 THEN 2 WHEN d.sev = 0 THEN 0 ELSE 5 END)
     WHEN u.raw = -1 THEN (CASE WHEN u.pend = 1 THEN 2 ELSE 5 END)
     WHEN u.pend = 1 AND u.raw IN (0, 1) THEN 2
     ELSE u.raw END AS sev
   FROM requirement r JOIN v_raw_unit u ON u.req = r.spec_no JOIN v_mark_dd d ON d.req = r.spec_no`,
  // 結合テストの列。基本設計の有効な道ごとに、基本設計の番号を持つ結合テストを見る
  `CREATE TEMP VIEW IF NOT EXISTS v_raw_integ AS
   SELECT r.spec_no AS req, (SELECT MAX(CASE
         WHEN EXISTS(SELECT 1 FROM test_case t WHERE t.ref_no = b.spec_no AND t.level = '結合') THEN 1
         WHEN EXISTS(SELECT 1 FROM test_link k WHERE k.spec_no = b.spec_no AND k.state = '有効' AND k.level = '結合') THEN
           (SELECT MAX(CASE WHEN t.test_key IS NULL OR t.fp <> k.test_fp OR k.spec_fp <> b.fp THEN 3 ELSE 1 END)
            FROM test_link k LEFT JOIN test_case t ON t.test_key = k.test_key WHERE k.spec_no = b.spec_no AND k.state = '有効' AND k.level = '結合')
         WHEN EXISTS(SELECT 1 FROM no_downstream n WHERE n.no = b.spec_no AND n.layer = '結合テスト' AND n.fp_at_approval = b.fp) THEN 0
         ELSE 4 END)
       FROM req_basic_link l JOIN basic_design b ON b.spec_no = l.bd AND b.status = '有効' WHERE l.req = r.spec_no AND l.state = '有効') AS raw,
     EXISTS(SELECT 1 FROM pending p WHERE p.req = r.spec_no AND p.col = '結合テスト') AS pend
   FROM requirement r`,
  `CREATE TEMP VIEW IF NOT EXISTS v_mark_integ AS
   SELECT r.spec_no AS req, CASE
     WHEN r.status <> '有効' THEN 4
     WHEN i.raw IS NULL THEN (CASE WHEN i.pend = 1 THEN 2 WHEN b.sev = 0 THEN 0 ELSE 5 END)
     WHEN i.pend = 1 AND i.raw IN (0, 1) THEN 2
     ELSE i.raw END AS sev
   FROM requirement r JOIN v_raw_integ i ON i.req = r.spec_no JOIN v_mark_bd b ON b.req = r.spec_no`,
  // 総合テストの列。要件の番号を持つ総合テストの有無で決める
  `CREATE TEMP VIEW IF NOT EXISTS v_mark_e2e AS
   SELECT r.spec_no AS req, CASE
     WHEN r.status <> '有効' THEN 4
     WHEN EXISTS(SELECT 1 FROM pending p WHERE p.req = r.spec_no AND p.col = '総合テスト') THEN 2
     WHEN EXISTS(SELECT 1 FROM test_case t WHERE t.ref_no = r.spec_no AND t.level = '総合') THEN 1
     WHEN EXISTS(SELECT 1 FROM test_link k WHERE k.spec_no = r.spec_no AND k.state = '有効' AND k.level = '総合') THEN
       (SELECT MAX(CASE WHEN t.test_key IS NULL OR t.fp <> k.test_fp OR k.spec_fp <> r.fp THEN 3 ELSE 1 END)
        FROM test_link k LEFT JOIN test_case t ON t.test_key = k.test_key WHERE k.spec_no = r.spec_no AND k.state = '有効' AND k.level = '総合')
     WHEN EXISTS(SELECT 1 FROM no_downstream n WHERE n.no = r.spec_no AND n.layer = '総合テスト' AND n.fp_at_approval = r.fp) THEN 0
     ELSE 4 END AS sev
   FROM requirement r`,
];
const SELECT_MARKS = [
  'SELECT req, sev FROM v_mark_bd',
  'SELECT req, sev FROM v_mark_dd',
  'SELECT req, sev FROM v_mark_code',
  'SELECT req, sev FROM v_mark_unit',
  'SELECT req, sev FROM v_mark_integ',
  'SELECT req, sev FROM v_mark_e2e',
];
// 要件の番号ごとに、6 列の重さの配列を返す(Map)
export function decideMarks(db) {
  for (const sql of MARK_SQL) db.exec(sql);
  const out = new Map();
  SELECT_MARKS.forEach((sql, i) => {
    for (const row of db.prepare(sql).all()) {
      let a = out.get(row.req);
      if (!a) { a = [0, 0, 0, 0, 0, 0]; out.set(row.req, a); }
      a[i] = Number(row.sev);
    }
  });
  const absent = absentCols(db);
  if (absent.size === 0) return out;
  for (const a of out.values()) COLS.forEach((c, i) => { if (absent.has(c)) a[i] = SEV.対象外; });
  // 「同じ仕様か」の問い合わせは工程の抜けではないので、置く列が対象外のときは、対象外でない最初の列に出す
  const first = COLS.findIndex((c) => !absent.has(c));
  if (first >= 0) {
    for (const p of db.prepare("SELECT req, col FROM pending WHERE kind = '同じ仕様か'").all()) {
      const a = out.get(p.req);
      if (a && absent.has(p.col) && !needCheck(a[first])) a[first] = SEV.問い合わせ中;
    }
  }
  return out;
}
// 仕様(要件の行)の数と、要確認(どれかの欄が ✕)の行の数
export function summarize(marks) {
  let needs = 0;
  for (const a of marks.values()) if (a.some(needCheck)) needs++;
  return { 要確認: needs, 仕様: marks.size };
}

if (isMain(import.meta.url)) process.exit(0);
