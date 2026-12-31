-- make-fix-request.mjs に番号を渡したとき(step 9-6)に、渡せる番号かを確かめる。入力「渡す」は {番号: [小さい順の番号], 表示: 渡せる指摘の表示の名前}、入力「一覧」は直す対象の一覧の表示用の指摘 [{number, display, needs_value}]
-- 終了 1 は、表示が違う指摘の番号がある。終了 6 は、残りが値を人が決める指摘だけ(理由は、ユーザーに出す 1 行)。出す物「残り」は、値の要らない番号
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES('渡す'), ('一覧');
CREATE TABLE 先 AS SELECT e.key AS 順, e.value ->> '$.number' AS number, e.value ->> '$.display' AS display, e.value ->> '$.needs_value' AS need FROM ファイル, json_each(中身) e WHERE 名前 = '一覧';
-- 同じ番号の指摘が 2 件以上あるときは、後ろの 1 件の「値が要る」を見る
CREATE TABLE 番 AS SELECT e.key AS 順, e.value AS number, f.中身 ->> '$.表示' AS 表示, (SELECT need FROM 先 WHERE 先.number = e.value ORDER BY 先.順 DESC LIMIT 1) AS need FROM ファイル f, json_each(f.中身, '$.番号') e WHERE f.名前 = '渡す';
CREATE VIEW 外れ(理由, 終了) AS
  SELECT '番号 ' || group_concat(number, '、' ORDER BY 順) || ' は、最新の調べ直しの結果で、表示が「' || 表示 || '」の指摘でない。', 1 FROM 番 WHERE NOT EXISTS (SELECT 1 FROM 先 WHERE 先.number = 番.number AND 先.display = 番.表示) HAVING count(*) > 0
  UNION ALL SELECT '残りは値を人が決める指摘だけなので、直しを頼みません。' || ifnull('指摘 ' || group_concat(number, '、' ORDER BY 順) FILTER (WHERE need = '値') || ' は、値を決めて「' || min(number) FILTER (WHERE need = '値') || ' は (値) で直して」の形で頼んでください。', '値の決まらない箇所は手で直してください。'), 6
    FROM 番 HAVING count(*) > 0 AND count(*) FILTER (WHERE need IS NULL) = 0;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT NULL, 理由, NULL, 終了 FROM 外れ ORDER BY 終了;
CREATE VIEW 出す物(名前, 中身) AS SELECT '残り', json_group_array(number ORDER BY 順) FROM 番 WHERE need IS NULL;
