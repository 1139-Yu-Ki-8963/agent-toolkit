-- e2e-write.mjs cases compare(step 3-2、5-9)の、上書きするテスト準備のファイルの一覧と終了コード。入力: 候補(書く候補ごとの {path, exists, same}。same は、今の中身と書く中身が伏せた形で同じか)、置き場({lib, match, plan}。lib/ と、突き合わせと、テストデータの計画のパス)
-- 上書きは、テスト準備のファイル(lib/ の下、突き合わせ、テストデータの計画)のうち、今あって中身が違う物。1 件以上あれば終了コード 4
-- 2 つ以上の step が使う理由: 引数の違い
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('候補'), ('置き場');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT NULL, NULL, NULL, NULL WHERE 0;
CREATE TABLE 上 AS SELECT x.key AS k, x.value ->> 'path' AS p FROM ファイル c, ファイル w, json_each(c.中身) x
  WHERE c.名前 = '候補' AND w.名前 = '置き場' AND (x.value ->> 'exists') AND NOT (x.value ->> 'same')
    AND (substr(x.value ->> 'path', 1, length(w.中身 ->> 'lib')) = w.中身 ->> 'lib' OR x.value ->> 'path' IN (w.中身 ->> 'match', w.中身 ->> 'plan'));
CREATE VIEW 出す物(名前, 中身) AS SELECT '上書き', (SELECT json_group_array(p ORDER BY k) FROM 上) UNION ALL SELECT '終了', (SELECT iif(count(*) > 0, 4, 0) FROM 上);
