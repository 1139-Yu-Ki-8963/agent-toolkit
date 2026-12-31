-- 目的: 決まり/補った版の確かめ.sql が、元の結果と補った版の 2 つを 1 つずつ読むために、画面の見た目の現状調査結果.json 1 つの、中身、戻した形、使えない理由、引用の外れを返す
-- 使い方: 決まり/補った版の確かめ.sql が 決まりの結果() で、値 元 か 結果(結果のフォルダ)、プロジェクト、スキルのフォルダを渡して流す。出す物「中」の 理由 が NULL なら使える。種 が 止まる は、BOM を持つ JSON
-- 先に: ../../../共通/scripts/決まり/調査結果を読む.sql
-- 先に: 調査の理由.sql
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
-- 形の確かめは BOM を除いて読むので、形が合っても JSON として読めないファイル(BOM を持つ)は、ここで止める
CREATE TABLE 止まる理由 AS SELECT '止まる' 種, '書き出しの決まりを実行できない(' || (分ける(JSONの誤り(道), char(10)) ->> 0) || ')' 理由, 'スキルを入れ直してから、もう一度実行する。' 次, '[]' 行 FROM 調査 WHERE 形 ->> 'code' = 0 AND 中身 IS NULL
  UNION ALL SELECT * FROM 調査の理由;
CREATE VIEW 出す物(名前, 中身) AS SELECT '中', json_object('種', s.種, '理由', s.理由, '次', s.次, '行', json(s.行), '中身', json(中身), '戻した形', json(戻した形), '引用の外れ', json(引用の外れ)) FROM 調査 LEFT JOIN (SELECT * FROM 止まる理由 LIMIT 1) s;
