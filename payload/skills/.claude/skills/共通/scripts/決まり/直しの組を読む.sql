-- 目的: apply-fixes.js が読む画面のファイルと直しの組の json を、読めるか、JSON か、直しの組の配列の形かで確かめて、中身を返す
-- 引数: 画面:=<画面のファイルのパス> 組:=<直しの組の json のパス>
-- 終了コード: 2 は、読めないか、JSON でないか、直しの組の配列の形と違う。場所は、理由の行の前に出す 1 行
CREATE TABLE 要る入力 AS SELECT 名前 FROM (SELECT '画面' AS 名前 UNION ALL SELECT '組');
CREATE TABLE 入 AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '画面') AS 画面, (SELECT 値 FROM 値 WHERE 名前 = '組') AS 組;
CREATE TABLE 読 AS SELECT 画面, 組, 全文(画面) AS 画面の字, 全文(組) AS 組の字, CASE WHEN 全文(組) IS NOT NULL AND JSONの誤り(組) IS NULL THEN 読み解く(全文(組)) END AS j FROM 入;
-- 組の形: numbers(1 つ以上の整数)、kind(省くか replace か insert)、文字列の after。追加する組は、空白だけでない after と文字列の insert_after。置き換えの組は、空でない quote と before(末尾の CR 1 字だけの文は、改行をそろえると空になるので、空とする)、1 以上の整数の occurrence
CREATE VIEW 外れた組(i) AS SELECT e.key FROM 読, json_each(読.j) e WHERE json_type(読.j) = 'array' AND NOT coalesce(CASE WHEN e.type <> 'object' THEN 0 ELSE
  json_type(e.value, '$.numbers') = 'array' AND json_array_length(e.value, '$.numbers') > 0
  AND NOT EXISTS (SELECT 1 FROM json_each(e.value, '$.numbers') n WHERE n.type NOT IN ('integer', 'real') OR NOT 整数か(n.value))
  AND (json_type(e.value, '$.kind') IS NULL OR (json_type(e.value, '$.kind') = 'text' AND e.value ->> '$.kind' IN ('replace', 'insert')))
  AND json_type(e.value, '$.after') = 'text'
  AND CASE WHEN json_type(e.value, '$.kind') = 'text' AND e.value ->> '$.kind' = 'insert' THEN 刈る(e.value ->> '$.after') <> '' AND json_type(e.value, '$.insert_after') = 'text'
    ELSE json_type(e.value, '$.quote') = 'text' AND json_type(e.value, '$.before') = 'text' AND e.value ->> '$.quote' NOT IN ('', char(13)) AND e.value ->> '$.before' NOT IN ('', char(13))
      AND json_type(e.value, '$.occurrence') IN ('integer', 'real') AND 整数か(e.value ->> '$.occurrence') AND e.value ->> '$.occurrence' >= 1 END END, 0);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '読めない: ' || 画面, '画面のファイル ' || 画面 || ' を読めない(' || coalesce(読めない理由(画面), 'ENOENT') || ')。', 'ファイルの場所と権限を確かめてから、もう一度返事をする。', 2 FROM 読 WHERE 画面の字 IS NULL
  UNION ALL SELECT '読めない: ' || 組, '直しの組の json ' || 組 || ' を読めない(' || coalesce(読めない理由(組), 'ENOENT') || ')。', 'もう一度返事をする。', 2 FROM 読 WHERE 画面の字 IS NOT NULL AND 組の字 IS NULL
  UNION ALL SELECT '読めない: ' || 組, '直しの組の json ' || 組 || ' を JSON として読めない(' || (分ける(JSONの誤り(組), char(10)) ->> 0) || ')。', 'もう一度返事をする。', 2 FROM 読 WHERE 画面の字 IS NOT NULL AND 組の字 IS NOT NULL AND j IS NULL
  UNION ALL SELECT '直しの組の配列でない: ' || 組, 組 || ' が直しの組の配列の形と違う。', 'もう一度返事をする。', 2 FROM 読 WHERE 画面の字 IS NOT NULL AND j IS NOT NULL AND (json_type(j) <> 'array' OR EXISTS (SELECT 1 FROM 外れた組));
CREATE VIEW 出す物(名前, 中身) AS SELECT '画面', json_quote(画面の字) FROM 読 UNION ALL SELECT '組', j FROM 読;
