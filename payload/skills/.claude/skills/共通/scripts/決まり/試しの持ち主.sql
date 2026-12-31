-- 目的: 試しのテストのファイルの持ち主の工程を 1 つに決め、決まらないときの違反と案内の文を持つ。e2e-layout.mjs の tryFileOwner と tryUnknown が judgeSync で読む
-- 入力: 事実 = {名前の工程: 名前が 試し-<工程>-<ID> のときの工程(ほかは null), テスト名の工程: [旧い名前のファイルの中の、ID が同じテスト名の工程]}
-- 出す物: 持ち主 = 名前の工程。ないときは、テスト名の工程が 1 種類ならその工程、ほかは null。案内 = 決まらないときの文(スキルは、このファイルを消さない)
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 元 AS SELECT 中身 AS j FROM ファイル WHERE 名前 = '事実';
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '持ち主', json_quote(coalesce(j ->> '$."名前の工程"',
    (SELECT CASE WHEN count(DISTINCT value) = 1 THEN min(value) END FROM json_each(元.j, '$."テスト名の工程"')))) FROM 元
  UNION ALL SELECT '案内', json_quote('試しのファイルの工程が決まらない(名前を 試し-<工程>-<ID>.e2e.ts に変えるか、e2e のフォルダの外に移す。同じ名前のファイルがあるときは、e2e のフォルダの外に移す)');
