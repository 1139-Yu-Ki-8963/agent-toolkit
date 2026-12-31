-- 目的: 指摘の一覧の場所ごとに、引用と同じ行のうち、元の行番号に最も近い今の行の番号を求める(決まり/e2eを動かす.json の行 select-misalignments と select-breaks が使う)
-- 引数: 値(名前, 中身=JSON)の results(指摘の配列)、project(プロジェクトのフォルダ)、trim(true のときは、行と引用の両端の空白を除いて比べる)
-- 読むもの: project の下の、指摘の場所のファイル
-- 書くもの: なし。表「出力」の places に、{指摘の番号: [{file, line, quote}]} を返す(同じ行がないか、ファイルを読めないときの line は 0)
-- 終了コード: なし(手順 SQL が読む)
CREATE VIEW r AS SELECT CAST(j.key AS INTEGER) AS i, j.value AS x FROM json_each((SELECT 中身 FROM 値 WHERE 名前 = 'results')) j;
CREATE VIEW 場所 AS SELECT r.i, CAST(l.key AS INTEGER) AS k, l.value ->> '$.physicalLocation.artifactLocation.uri' AS uri, l.value ->> '$.physicalLocation.region.snippet.text' AS quote,
    l.value ->> '$.physicalLocation.region.startLine' AS at, つなぐ((SELECT 中身 ->> '$' FROM 値 WHERE 名前 = 'project'), l.value ->> '$.physicalLocation.artifactLocation.uri') AS 道
  FROM r, json_each(r.x, '$.locations') l WHERE json_type(l.value, '$.physicalLocation') = 'object';
CREATE VIEW 当たり AS SELECT p.i, p.k, e.key + 1 AS n, abs(e.key + 1 - p.at) AS 差 FROM 場所 p, json_each(分ける(全文(p.道), '\r?\n')) e
  WHERE 全文(p.道) IS NOT NULL AND CASE WHEN (SELECT 中身 FROM 値 WHERE 名前 = 'trim') = 'true' THEN 刈る(e.value) = 刈る(p.quote) ELSE e.value = p.quote END;
CREATE VIEW 今 AS SELECT i, k, json_object('file', uri, 'line', ifnull((SELECT a.n FROM 当たり a WHERE a.i = 場所.i AND a.k = 場所.k ORDER BY a.差, a.n LIMIT 1), 0), 'quote', quote) AS j FROM 場所;
CREATE TABLE 出力(名前 TEXT, 値 TEXT);
INSERT INTO 出力 SELECT 'places', ifnull(json_group_object(n, json(list)), '{}') FROM (SELECT r.x ->> '$.properties.number' AS n,
    ifnull((SELECT json_group_array(json(j) ORDER BY k) FROM 今 WHERE 今.i = r.i), '[]') AS list FROM r ORDER BY r.i);
