-- 突き合わせ.json の承認が「する」と「未承認」の行の ID と数を出す(step 2-6)。「する」が 1 件以上なら終了 1
-- 入力は 工程:= と 突き合わせ=<cases/<工程>/突き合わせ.json>
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE a AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '工程') AS s, (SELECT count(*) FROM 値 WHERE 名前 = '余り') AS 余, (SELECT 中身 FROM ファイル WHERE 名前 = '突き合わせ') AS j;
CREATE TABLE 呼 AS SELECT coalesce(s <> '' AND 余 = 0 AND instr(s, '/') = 0 AND instr(s, char(92)) = 0 AND substr(s, 1, 1) <> '.', 0) AS ok, 'cases/' || s || '/突き合わせ.json' AS f FROM a;
CREATE TABLE p AS SELECT x.key AS i, coalesce(CASE WHEN x.type = 'object' THEN x.value ->> '$.ID' END, '(ID なし)') AS id, CASE WHEN x.type = 'object' THEN x.value ->> '$."承認"' END AS 承,
    CASE WHEN x.type = 'object' THEN x.value -> '$."承認"' END AS 承の字
  FROM a, json_each(CASE WHEN json_type(a.j, '$."テストケースの修正の提案"') = 'array' THEN a.j -> '$."テストケースの修正の提案"' ELSE '[]' END) x;
CREATE TABLE 誤(順 INTEGER, m TEXT, 直 TEXT);
INSERT INTO 誤 SELECT 1, '呼び出しの誤り: 引数が <工程> の 1 つでない', '工程:=<工程> と 突き合わせ=cases/<工程>/突き合わせ.json の形で、<e2e のフォルダ> をカレントのフォルダにして実行する' FROM 呼 WHERE NOT ok;
INSERT INTO 誤 SELECT 2, f || ' を JSON として読めない', 'setting-up-e2e-test-data でテスト準備をしてから、もう一度実行する' FROM a, 呼 WHERE j IS NULL;
INSERT INTO 誤 SELECT 3, f || ' に、欄「テストケースの修正の提案」の配列がない', 'setting-up-e2e-test-data で突き合わせを作り直してから、もう一度実行する' FROM a, 呼 WHERE json_type(j, '$."テストケースの修正の提案"') IS NOT 'array';
INSERT INTO 誤 SELECT 4, f || ' の欄「承認」が決まった値(未承認、する、しない)の外: ' || (SELECT group_concat(id || ': ' || coalesce(承の字, 'undefined'), '、') FROM p WHERE coalesce(承 NOT IN ('未承認', 'する', 'しない'), 1)), 'setting-up-e2e-test-data で突き合わせを作り直してから、もう一度実行する'
  FROM 呼 WHERE EXISTS (SELECT 1 FROM p WHERE coalesce(承 NOT IN ('未承認', 'する', 'しない'), 1));
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '承認', '承認を数えるスクリプトの呼び出しが誤っているか、突き合わせ.json の欄「テストケースの修正の提案」を読めない(' || m || '。直し方: ' || 直 || ')。', 'setting-up-e2e-test-data で突き合わせを作り直してから、もう一度依頼する。', 2 FROM 誤 ORDER BY 順;
CREATE VIEW 数(順, 承, n, 並) AS SELECT v.column1, v.column2, (SELECT count(*) FROM p WHERE p.承 = v.column2), coalesce((SELECT group_concat(id, '、') FROM (SELECT id FROM p WHERE p.承 = v.column2 ORDER BY i)), 'なし') FROM (VALUES (1, '未承認'), (2, 'する')) v;
CREATE VIEW 行(順, t) AS
  SELECT 順 * 10, '承認が「' || 承 || '」の行: ' || n || ' 件' FROM 数
  UNION ALL SELECT 順 * 10 + 1, '承認が「' || 承 || '」の ID: ' || 並 FROM 数
  UNION ALL SELECT 90, '理由: 突き合わせ.json の欄「テストケースの修正の提案」に、承認が「する」の提案 ' || 並 || ' がある。このスキルは提案を元のテストケースの JSON に入れないので、このまま実行すると、承認した中身と違う中身を確かめることになる。' FROM 数 WHERE 承 = 'する' AND n > 0
  UNION ALL SELECT 91, 'ユーザーが次にすること: designing-black-box-test-cases で元のテストケースの JSON を直し、setting-up-e2e-test-data から実行し直してから、もう一度依頼する。' FROM 数 WHERE 承 = 'する' AND n > 0;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '表示', (SELECT json_group_array(t) FROM (SELECT t FROM 行 ORDER BY 順))
  UNION ALL SELECT '終了', CASE WHEN (SELECT n FROM 数 WHERE 承 = 'する') > 0 THEN '1' ELSE '0' END;
