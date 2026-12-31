-- 写真の判定の合否と、画面の記録で決まる判定の置き換え。確かめる.mjs で流す。入力は 判定、一覧、案(置き換えだけのときは、案はなくてよい)
-- 外れの 1 行は「場所 || 理由 || '。直し方: ' || 直し方」
CREATE TABLE 写 AS SELECT (s.value ->> '画面のパス') || '(幅 ' || (s.value ->> '幅') || ')' AS 所, s.key AS k, s.value AS v FROM ファイル f, json_each(f.中身, '$.画面') s WHERE f.名前 = '一覧';
CREATE TABLE 後あり AS SELECT 所, k FROM 写 WHERE ifnull(v ->> '後の写真', '') <> '';
CREATE TABLE 写の最後 AS SELECT * FROM 写 w WHERE k = (SELECT max(k) FROM 写 x WHERE x.所 = w.所);
CREATE TABLE 判 AS SELECT j.key AS i, (j.value ->> '画面のパス') || '(幅 ' || (j.value ->> '幅') || ')' AS 所, j.value ->> '判定' AS 判定, j.value -> '指摘の番号' AS 番号, j.value AS v FROM ファイル f, json_each(f.中身, '$.判定') j WHERE f.名前 = '判定';
CREATE TABLE 直した AS SELECT DISTINCT x.value ->> 'number' AS n FROM ファイル f, json_each(f.中身, '$.files') d, json_each(d.value, '$.fixes') x WHERE f.名前 = '案' AND d.value ->> 'status' = '書く';
CREATE TABLE 指した AS SELECT b.i, x.key AS k, x.value AS n FROM 判 b, json_each(b.番号) x;
CREATE VIEW 除く AS SELECT n.value AS n FROM ファイル f, json_each(f.中身, '$.写真で確かめない番号') n WHERE f.名前 = '一覧';
-- 直しが画面に出ていないときと、写真が 2 回の撮影で違うときは、写真を見た判定を、直しの結果として使えないので「決まらない」に置き換える
CREATE VIEW 書換 AS SELECT b.i, b.v, CASE
   WHEN ifnull(s.v ->> '後の写真', '') = '' THEN NULL
   WHEN (SELECT f.中身 ->> '反映されていない疑い' FROM ファイル f WHERE f.名前 = '一覧') THEN '直す前と直したあとで変わった画面がなく、直しが画面に反映されていない疑いがある'
   WHEN s.v ->> '幅の結果' = '比べられない' THEN s.v ->> '比べられない理由'
   WHEN b.判定 = '崩れている' AND s.v ->> '画面の結果' = '変わらない' THEN '直す前と直したあとの写真が同じで、直しが画面に出ていない' END AS 理由
  FROM 判 b LEFT JOIN 写の最後 s USING (所);
CREATE VIEW 変わる AS SELECT i FROM 書換 WHERE 理由 IS NOT NULL AND NOT (ifnull(v ->> '判定', '') = '決まらない' AND (v ->> '理由') IS 理由);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 1 FROM (
  SELECT 1 AS a, i AS b, 1 AS c, 0 AS d, '/判定/' || i || '/画面のパス ' || 所 AS 場所, ' が、直したあとの写真がある画面と幅の組にない' AS 理由, '写真の一覧.json の画面の、画面のパスと幅にする' AS 直し方 FROM 判 WHERE 所 NOT IN (SELECT 所 FROM 後あり)
  UNION ALL SELECT 1, i, 2, k, '/判定/' || i || '/指摘の番号 ' || n, ' が、直した指摘にない(直した指摘: ' || ifnull((SELECT group_concat(n, '、' ORDER BY n) FROM 直した), 'なし') || ')', '直した指摘の番号にする' FROM 指した WHERE n NOT IN (SELECT n FROM 直した)
  UNION ALL SELECT 1, i, 3, 0, '/判定/' || i, ' が「崩れている」なのに指摘の番号が空である', '崩れた原因と考える直した指摘の番号を書く。決まらないときは、判定を「決まらない」にする' FROM 判 WHERE 判定 = '崩れている' AND i NOT IN (SELECT i FROM 変わる) AND json_array_length(番号) = 0
  UNION ALL SELECT 2, a.k, 1, 0, '画面 ' || a.所, ' の判定がない', '判定に 1 件書く' FROM 後あり a WHERE a.所 NOT IN (SELECT 所 FROM 判)
  UNION ALL SELECT 2, a.k, 2, 0, '画面 ' || a.所, ' の判定が ' || (SELECT count(*) FROM 判 x WHERE x.所 = a.所) || ' 件ある', '1 件にする' FROM 後あり a WHERE (SELECT count(*) FROM 判 x WHERE x.所 = a.所) > 1
  UNION ALL SELECT 3, n, 0, 0, '直した指摘 ' || n, ' が、どの判定の指摘の番号にもない', 'その指摘の直したあとの見た目を確かめた判定の指摘の番号に入れる' FROM 直した WHERE n NOT IN (SELECT n FROM 指した) AND n NOT IN (SELECT n FROM 除く)
) ORDER BY a, b, c, d;
CREATE VIEW 出す物(名前, 中身) AS SELECT '判定', json_set(f.中身, '$.判定', json((SELECT json_group_array(json(CASE WHEN i IN (SELECT i FROM 変わる) THEN json_set(v, '$."判定"', '決まらない', '$."理由"', 理由) ELSE v END) ORDER BY i) FROM 書換)))
  FROM ファイル f WHERE f.名前 = '判定' AND EXISTS (SELECT 1 FROM 変わる);
-- 渡し忘れた入力を「問題なし」と読み違えないために、要る名前を宣言する
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('判定'), ('一覧');
