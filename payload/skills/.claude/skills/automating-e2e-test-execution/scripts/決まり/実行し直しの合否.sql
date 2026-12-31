-- e2e-write.mjs parts --rerun-result(step 3-13、5-14)の、実行し直しの結果から決める、部品の lastCheck。入力: 結果(実行し直しの結果の JSON の値)、違反(prep.violations の行を字にした配列)、検査4の頭:=(準備の検査 4 の report.json のパスと「:」)、次:=(止まるときの、ユーザーが次にすること)
-- 違反の行が検査 4 の report.json のパスで始まれば検査 4、ほかは検査 5 の不合格に数える。不合格なのに違反の行がないときは、決められないので止まる(終了コード 2)
-- 2 つ以上の step が使う理由: 引数の違い
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('結果'), ('違反'), ('検査4の頭'), ('次');
CREATE TABLE r AS SELECT 中身 AS j, ifnull(json_type(中身, '$.prep') = 'object' AND json_type(中身, '$.prep.passed') IN ('true', 'false') AND json_type(中身, '$.prep.violations') = 'array', 0) AS 形, (SELECT 値 FROM 値 WHERE 名前 = '検査4の頭') AS 頭, (SELECT 値 FROM 値 WHERE 名前 = '次') AS 次 FROM ファイル WHERE 名前 = '結果';
CREATE TABLE 落 AS SELECT DISTINCT iif(substr(x.value, 1, length(頭)) = 頭, '4', '5') AS 番 FROM r, ファイル v, json_each(v.中身) x WHERE v.名前 = '違反' AND 形 AND json_type(j, '$.prep.passed') = 'false';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT 'prep', '実行し直しの結果が、準備の検査 4 と 5 の合否(欄「prep」の passed と violations)を持たない。', 次, 2 FROM r WHERE NOT 形
  UNION ALL SELECT 'prep.violations', '実行し直しの結果の準備の検査が不合格なのに、違反の行がない。', 次, 2 FROM r WHERE 形 AND json_type(j, '$.prep.passed') = 'false' AND NOT EXISTS (SELECT 1 FROM 落);
CREATE VIEW 出す物(名前, 中身) AS SELECT 'lastCheck', json_quote(iif(json_type(j, '$.prep.passed') = 'true', '合格', '不合格: 準備の検査 ' || (SELECT group_concat(番, '、' ORDER BY 番) FROM 落) || ' が合格でない')) FROM r WHERE 形;
