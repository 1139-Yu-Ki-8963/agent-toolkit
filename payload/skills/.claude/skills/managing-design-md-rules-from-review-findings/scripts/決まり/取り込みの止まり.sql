-- common.mjs の動作「取り込む」が、止まるかを決める。渡す事実は、呼ぶ場所で分かる物だけで、渡さない事実の行は問題にしない
--   名前: 結果のフォルダの名前。 回({base, id})と 指摘([{番号, 合わない, 推し量り}]): 画面の指摘の一覧の引用の突き合わせ。 外部({file, id})と 合わない: 外部の検査の指摘の突き合わせ。 出どころ({ui, lint, external}): 取り込む出どころの数
-- 出す物「空にする」は、止めずに行と引用を空にして残す指摘の、指摘の並びの番目
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('事実');
CREATE VIEW 事 AS SELECT 中身 AS j FROM ファイル WHERE 名前 = '事実';
CREATE VIEW 指摘 AS SELECT e.key AS 番目, e.value ->> '$."番号"' AS 番号, e.value ->> '$."合わない"' AS 合わない,
  -- 推し量ったファイルの画面の指摘は、突き合わせの側が引用を確かめずに書くので、合わなくても止めない
  json_type(e.value, '$."推し量り"') IS 'true' AS 推し量り
  FROM 事, json_each(j, '$."指摘"') e WHERE ifnull(e.value ->> '$."合わない"', '') <> '';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '', '結果のフォルダの名前 ' || (j ->> '$."名前"') || ' が <YYYY-MM-DD-HHMM> の形でない', '結果のフォルダを、名前が日時の形のフォルダにする', 2
    FROM 事 WHERE (j ->> '$."名前"') NOT GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]-[0-9][0-9][0-9][0-9]'
  UNION ALL SELECT '', (j ->> '$."回"."base"') || ' の指摘の一覧が、今のファイルと合わない:' || char(10) || (SELECT group_concat('指摘 ' || 番号 || ': ' || 合わない, char(10) ORDER BY 番目) FROM 指摘 WHERE NOT 推し量り), 'その回を --除く ' || (j ->> '$."回"."id"') || ' で外して実行し直す', 1
    FROM 事 WHERE EXISTS (SELECT 1 FROM 指摘 WHERE NOT 推し量り)
  UNION ALL SELECT '', (j ->> '$."外部"."file"') || ' の指摘が、今のファイルと合わない:' || char(10) || (SELECT group_concat(value, char(10) ORDER BY key) FROM json_each(j, '$."合わない"')), 'その回を --除く ' || (j ->> '$."外部"."id"') || ' で外して実行し直す', 1
    FROM 事 WHERE json_array_length(j, '$."合わない"') > 0 AND json_type(j, '$."外部"') IS 'object'
  UNION ALL SELECT '', '取り込む出どころが 0 件(結果の置き場に指摘の一覧.json を持つフォルダがない)', '--ui か --ui-root か --lint か --external に、指摘がある出どころを渡す', 2
    FROM 事 WHERE NOT (j ->> '$."出どころ"."ui"') AND NOT (j ->> '$."出どころ"."lint"') AND NOT (j ->> '$."出どころ"."external"');
CREATE VIEW 出す物(名前, 中身) AS SELECT '空にする', (SELECT json_group_array(番目) FROM 指摘 WHERE 推し量り);
