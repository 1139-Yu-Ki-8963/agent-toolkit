-- 比べた結果から、差のある画面と比べられなかった画面の一覧を出す。使い方: node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/show-results.sql" --形 結果=../references/比べた結果.schema.json:2 結果=<一時フォルダ>/result/結果.json [報告:=<報告の置き場>]
-- 案内: {"名": ["結果"], "ない": "写真を撮って比べる手順を先に行ってから、もう一度実行する"}
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW v AS SELECT ifnull((SELECT nullif(値, '') FROM 値 WHERE 名前 = '報告'), 'e2e/reports/見た目の差') AS dir, (SELECT 中身 FROM ファイル WHERE 名前 = '結果') AS j;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '引数', '引数 結果 がない', 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/show-results.sql" --形 結果=../references/比べた結果.schema.json:2 結果="<一時フォルダ>/result/結果.json" の形で実行する', 2 FROM v WHERE j IS NULL;
CREATE VIEW 画面 AS SELECT CAST(i.key AS INTEGER) AS k, i.value ->> 'number' AS 番号, i.value ->> 'url' AS url, i.value ->> 'width' AS 幅, i.value ->> 'scheme' AS 配色, i.value ->> 'status' AS 状態,
  i.value ->> 'diffPixels' AS 画素, i.value ->> 'diffRatio' AS 率, i.value ->> 'diffFile' AS 差, i.value ->> 'currentFile' AS 今, i.value ->> 'note' AS 備考 FROM v, json_each(j, '$.items') i;
CREATE VIEW 行(a, k, s) AS
  SELECT 0, 0, '**差のある画面と差の画像の一覧**' || char(10) || '- 件数: 差あり ' || (SELECT count(*) FROM 画面 WHERE 状態 IN ('差あり', '大きさが違う')) || ' 件、同じ ' || (j ->> '$.summary.same') || ' 件、そのほか ' || (SELECT count(*) FROM 画面 WHERE 状態 NOT IN ('同じ', '差あり', '大きさが違う')) || ' 件(全 ' || (j ->> '$.summary.total') || ' 件)' || char(10) || '- 報告: ' || dir || '/見た目の差のレポート.html' FROM v
  UNION ALL SELECT 1, k, char(10) || '**' || 番号 || ' ' || url || '(幅 ' || 幅 || 'px、' || 配色 || ')**' || char(10) || '- 状態: ' || 状態 || char(10) || '- 違う画素: ' || 画素 || '(' || printf('%.2f', 率 * 100) || '%)' || char(10) || '- 差の画像: ' || CASE WHEN ifnull(差, '') <> '' THEN dir || '/' || 差 ELSE 'なし(大きさが違うので、差の画像を作れない)' END || char(10) || '- 今の写真: ' || dir || '/' || ifnull(今, 'null') FROM 画面, v WHERE 状態 IN ('差あり', '大きさが違う')
  UNION ALL SELECT 2, -1, char(10) || '**比べられなかった画面の一覧**' WHERE EXISTS(SELECT 1 FROM 画面 WHERE 状態 NOT IN ('同じ', '差あり', '大きさが違う'))
  UNION ALL SELECT 2, k, '- ' || 番号 || ' ' || url || '(幅 ' || 幅 || 'px、' || 配色 || '): ' || 状態 || '。' || ifnull(備考, 'null') FROM 画面 WHERE 状態 NOT IN ('同じ', '差あり', '大きさが違う');
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', json_array((SELECT group_concat(s, char(10) ORDER BY a, k) FROM 行));
