-- 調べた画面ごとの、ずれ、決めてほしい線、参考の件数と、レポートと一覧のパス(作業フォルダからの相対パス)を出す
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/show-summary.sql --形 範囲=../references/調べる範囲.schema.json:2 --形 記録=../references/書いたファイルの記録.schema.json:2 範囲=<一時>/調べる範囲.json 記録=<一時>/書いたファイルの記録.json
-- 終了: 0 は出した。6 は出し、終わり方が「修正まで」で、選べる指摘が 1 件以上ある。2 は呼び出しの誤りか、読めないファイル
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 範 AS SELECT 中身 AS v FROM ファイル WHERE 名前 = '範囲';
CREATE VIEW 記 AS SELECT 中身 AS v FROM ファイル WHERE 名前 = '記録';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', 'show-summary の呼び出しの形が違う', 'もう一度依頼する。一時フォルダのファイルは、スキルが作り直す', 2
    WHERE EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り') OR NOT EXISTS (SELECT 1 FROM 範) OR NOT EXISTS (SELECT 1 FROM 記);
CREATE VIEW 画(k, v) AS SELECT CAST(j.key AS INTEGER), j.value FROM 記, json_each(記.v, '$.画面') j;
CREATE VIEW 道(k, 種, f) AS SELECT k, 'レポート', v ->> 'レポート' FROM 画 UNION ALL SELECT k, '一覧', v ->> '一覧' FROM 画;
-- 作業フォルダからの相対パス。同じ先頭の段を飛ばし、残りの作業フォルダの段の数だけ .. を置く
CREATE VIEW 根(i, s) AS SELECT CAST(j.key AS INTEGER), j.value FROM 範, json_each(分ける(解く(範.v ->> '作業フォルダ'), '[/\\]')) j WHERE j.value <> '';
CREATE VIEW 段(k, 種, i, s) AS SELECT 道.k, 道.種, CAST(j.key AS INTEGER), j.value FROM 道, json_each(分ける(解く(道.f), '[/\\]')) j WHERE j.value <> '';
CREATE VIEW 別れ(k, 種, n) AS SELECT 道.k, 道.種, COALESCE(
    (SELECT MIN(根.i) FROM 根 WHERE NOT EXISTS (SELECT 1 FROM 段 d WHERE d.k = 道.k AND d.種 = 道.種 AND d.i = 根.i AND d.s = 根.s)
       OR EXISTS (SELECT 1 FROM 根 p WHERE p.i < 根.i AND NOT EXISTS (SELECT 1 FROM 段 d WHERE d.k = 道.k AND d.種 = 道.種 AND d.i = p.i AND d.s = p.s))),
    (SELECT COALESCE(MAX(i), 0) + 1 FROM 根)) FROM 道;
CREATE VIEW 相対(k, 種, f) AS SELECT k, 種, COALESCE((SELECT group_concat(s, '/' ORDER BY 組, i) FROM (
    SELECT 0 AS 組, 根.i, '..' AS s FROM 根 WHERE 根.i >= 別れ.n UNION ALL SELECT 1, d.i, d.s FROM 段 d WHERE d.k = 別れ.k AND d.種 = 別れ.種 AND d.i >= 別れ.n)), '') FROM 別れ;
CREATE VIEW 行(組, k, i, 文) AS
  SELECT 0, 0, 0, '**画面の整列のずれ**'
  UNION ALL SELECT 1, k, 0, '' FROM 画
  UNION ALL SELECT 1, k, 1, '**' || (v ->> 'パス') || '**' FROM 画
  UNION ALL SELECT 1, k, 2, '- 件数: ずれ ' || (v ->> 'ずれ') || ' 件、決めてほしい線 ' || (v ->> '決めてほしい線') || ' 件、参考 ' || (v ->> '参考') || ' 件' FROM 画
  UNION ALL SELECT 1, k, 3, '- 整列のレポート: ' || (SELECT f FROM 相対 r WHERE r.k = 画.k AND r.種 = 'レポート') || iif(v ->> 'レポートの状態' = '変更なし', '(変更なし)', '') FROM 画
  UNION ALL SELECT 1, k, 4, '- 整列の指摘の一覧: ' || (SELECT f FROM 相対 r WHERE r.k = 画.k AND r.種 = '一覧') || iif(v ->> '一覧の状態' = '変更なし', '(変更なし)', '') FROM 画
  UNION ALL SELECT 2, CAST(j.key AS INTEGER), 0, '' FROM 記, json_each(記.v, '$.調べなかった画面') j
  UNION ALL SELECT 2, CAST(j.key AS INTEGER), 1, '**' || (j.value ->> 'パス') || '**' FROM 記, json_each(記.v, '$.調べなかった画面') j
  UNION ALL SELECT 2, CAST(j.key AS INTEGER), 2, '- 調べていない理由: ' || (j.value ->> '理由') FROM 記, json_each(記.v, '$.調べなかった画面') j;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '表示', (SELECT json_group_array(文 ORDER BY 組, k, i) FROM 行)
  UNION ALL SELECT '終了', 6 FROM 範 WHERE v ->> '終わり方' = '修正まで' AND EXISTS (SELECT 1 FROM 画 WHERE 画.v ->> '選べる指摘' > 0);
