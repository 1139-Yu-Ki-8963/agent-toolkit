-- 調べ直しの結果の、4 つの状態の件数と、残ったずれの番号と理由と、書いた 2 つのファイルのパス(作業フォルダからの相対パス)を、チャットに出す形で出す
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/show-recheck.sql 記録=<一時フォルダ>/調べ直しの記録.json
-- 終了: 0 は出した。2 は、引数がないか、記録か結果を読めない。127 は、形の確かめを動かせない
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 文(再 TEXT, 道具 TEXT, 一覧 TEXT);
INSERT INTO 文 VALUES ('もう一度依頼する。一時フォルダのファイルは、スキルが作り直す', '理由の行が示す原因を除いてから、もう一度依頼する',
  'checking-ui-alignment が書いた、名前が .整列の指摘の一覧.json か 調べ直しの結果.json で終わる一覧のパスを渡して、もう一度依頼する');
CREATE VIEW 記道(p) AS SELECT 値 FROM 値 WHERE 名前 = '記録のパス';
CREATE VIEW 記 AS SELECT 中身 AS v FROM ファイル WHERE 名前 = '記録';
CREATE VIEW 画(k, f) AS SELECT CAST(j.key AS INTEGER), j.value ->> '一覧' FROM 記, json_each(記.v, '$.画面') j;
CREATE VIEW 対象(順, 形, p) AS
  SELECT -1, '調べ直しの記録', p FROM 記道 WHERE EXISTS (SELECT 1 FROM 記)
  UNION ALL SELECT k, '整列の指摘の一覧', f FROM 画 WHERE json_valid(全文(f));
CREATE VIEW 形結果(順, p, r) AS
  SELECT 順, p, 形の外れ((SELECT 値 FROM 値 WHERE 名前 = 'スキルのフォルダ') || '/references/' || 形 || '.schema.json', p) FROM 対象;
CREATE VIEW 外(順, 場所, 理由, 直し方, 終了) AS
  SELECT -3, '引数', '引数が、使い方(記録=<調べ直しの記録.json>)に合わない', 文.再, 2 FROM 文
    WHERE EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り') OR NOT EXISTS (SELECT 1 FROM 記道)
  UNION ALL SELECT -2, 記道.p, 記道.p || ' を JSON として読めない(' || e.値 || ')', 文.再, 2 FROM 記道 JOIN 値 e ON e.名前 = '記録の誤り', 文
  UNION ALL SELECT k, f, '一覧 ' || f || ' を読めない(' || iif(在るか(f), 'JSON として読めない', 'ENOENT: no such file or directory, open ''' || f || '''') || ')', 文.一覧, 2
    FROM 画, 文 WHERE json_valid(全文(f)) IS NOT 1
  UNION ALL SELECT f.順, f.p,
      iif(f.r ->> 'code' > 1, f.p || ' の形を確かめられない(', f.p || iif(f.順 < 0, ' が、形のファイル 調べ直しの記録.schema.json に合わない(', ' が、整列の指摘の一覧の形に合わない('))
        || (SELECT group_concat(value, '、' ORDER BY CAST(key AS INTEGER)) FROM json_each(f.r, '$.lines') WHERE CAST(key AS INTEGER) < iif(f.r ->> 'code' > 1, 1000000, 3)) || ')',
      iif(f.r ->> 'code' > 1, 文.道具, iif(f.順 < 0, 文.再, 文.一覧)), iif(f.r ->> 'code' > 1, 127, 2)
    FROM 形結果 f, 文 WHERE json_array_length(f.r, '$.lines') > 0 OR f.r ->> 'code' > 1;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT 場所, replace(replace(理由, char(13), ''), char(10), ' '), 直し方, 終了 FROM 外 ORDER BY 順;
CREATE VIEW 中(k, f, v) AS SELECT k, f, 全文(f) FROM 画 WHERE json_valid(全文(f));
CREATE VIEW 件(k, i, 状態, 失, 番, 文) AS
  SELECT k, CAST(j.key AS INTEGER), j.value ->> '$.properties.状態', ifnull(j.value ->> '$.properties.測れなかった', 0), j.value ->> '$.properties.number', j.value ->> '$.message.text'
  FROM 中, json_each(中.v, '$.runs[0].results') j;
CREATE TABLE 状(n INTEGER, s TEXT);
INSERT INTO 状 VALUES (0, 'なくなった'), (1, '変わらない'), (2, '変わった'), (3, '新しく出た');
CREATE VIEW 道々(k, 種, f) AS
  SELECT k, 'html', 道(親(f), '調べ直しの結果.html') FROM 中 UNION ALL SELECT k, 'json', f FROM 中;
-- 作業フォルダからの相対パス。同じ先頭の段を飛ばし、残りの作業フォルダの段の数だけ .. を置く
CREATE VIEW 根(k, i, s) AS SELECT 中.k, CAST(j.key AS INTEGER), j.value FROM 中, json_each(分ける(つなぐ(親(中.f), 中.v ->> '$.runs[0].properties.プロジェクトの場所'), '[/\\]')) j WHERE j.value <> '';
CREATE VIEW 段(k, 種, i, s) AS SELECT 道々.k, 道々.種, CAST(j.key AS INTEGER), j.value FROM 道々, json_each(分ける(解く(道々.f), '[/\\]')) j WHERE j.value <> '';
CREATE VIEW 別れ(k, 種, n) AS SELECT 道々.k, 道々.種, COALESCE(
    (SELECT MIN(r.i) FROM 根 r WHERE r.k = 道々.k AND (NOT EXISTS (SELECT 1 FROM 段 d WHERE d.k = 道々.k AND d.種 = 道々.種 AND d.i = r.i AND d.s = r.s)
       OR EXISTS (SELECT 1 FROM 根 p WHERE p.k = r.k AND p.i < r.i AND NOT EXISTS (SELECT 1 FROM 段 d WHERE d.k = 道々.k AND d.種 = 道々.種 AND d.i = p.i AND d.s = p.s)))),
    (SELECT COALESCE(MAX(i), 0) + 1 FROM 根 r WHERE r.k = 道々.k)) FROM 道々;
CREATE VIEW 相対(k, 種, f) AS SELECT k, 種, COALESCE((SELECT group_concat(s, '/' ORDER BY 組, i) FROM (
    SELECT 0 AS 組, r.i, '..' AS s FROM 根 r WHERE r.k = 別れ.k AND r.i >= 別れ.n UNION ALL SELECT 1, d.i, d.s FROM 段 d WHERE d.k = 別れ.k AND d.種 = 別れ.種 AND d.i >= 別れ.n)), '') FROM 別れ;
CREATE VIEW 行(k, 組, j, i, 文) AS
  SELECT -1, 0, 0, 0, '**調べ直しの結果**'
  UNION ALL SELECT k, 0, 0, 0, '' FROM 中
  UNION ALL SELECT k, 1, 0, 0, '**' || (v ->> '$.runs[0].properties.画面のパス') || '(' || (v ->> '$.runs[0].properties.回') || ' 回目)**' FROM 中
  UNION ALL SELECT k, 2, 0, 0, '- 件数: ' || (SELECT group_concat(状.s || ' ' || (SELECT COUNT(*) FROM 件 WHERE 件.k = 中.k AND 件.状態 = 状.s) || ' 件'
      || iif(状.s = '変わらない' AND EXISTS (SELECT 1 FROM 件 WHERE 件.k = 中.k AND 件.失), '(うち測れなかった ' || (SELECT COUNT(*) FROM 件 WHERE 件.k = 中.k AND 件.失) || ' 件)', ''), '、' ORDER BY 状.n) FROM 状) FROM 中
  UNION ALL SELECT k, 3, 0, 0, '- 残ったずれ: ' || iif(EXISTS (SELECT 1 FROM 件, 状 WHERE 件.k = 中.k AND 件.状態 = 状.s AND 状.n > 0), '', 'なし') FROM 中
  UNION ALL SELECT k, 4, 状.n, 件.i, '  - ' || 件.番 || '(' || 件.状態 || iif(件.失, '。今回は測れなかった', '') || '): ' || 件.文 FROM 件 JOIN 状 ON 状.s = 件.状態 AND 状.n > 0
  UNION ALL SELECT k, 5, 0, 0, '- 調べ直しの結果.html: ' || (SELECT f FROM 相対 r WHERE r.k = 中.k AND r.種 = 'html') FROM 中
  UNION ALL SELECT k, 6, 0, 0, '- 調べ直しの結果.json: ' || (SELECT f FROM 相対 r WHERE r.k = 中.k AND r.種 = 'json') FROM 中;
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', (SELECT json_group_array(文 ORDER BY k, 組, j, i) FROM 行);
