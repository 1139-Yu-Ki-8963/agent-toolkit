-- 目的: 決まり/e2eを動かす.json の行が受け渡す JSON を、読む直前と書いた直後に、読めるか、形のファイルに合うか、書くはずだった中身と同じかで確かめる(手順 {"SQL": "../../共通/scripts/決まり/表の受け渡し.sql", "渡す": {…}})
-- 引数(表「値」): 動作(読む、形、字、書いた)、パス(JSON のパス。表の「渡す」では、名前「道」は道をつなぐ式として読まれるので使わない)、形(references/ の形の名前。読む では任意)、スキル(SKILL.md があるフォルダ)、次(止めるときの、ユーザーが次にすること)、終了(止めるときの終了コード。ないときは 2)、値(字 のときの、書く値)、字(書いた のときの、書くはずだった字)
-- 出力: 受け({中身, 止める})。止める は null か {終了, 理由, 次, 行}。字 のときは、字(字下げ 2 の JSON と改行)と 同じ(今のファイルの中身と同じなら 1)も出す
-- 2 つ以上の step が使う理由: 引数の違い
CREATE TABLE 入 AS SELECT (SELECT 中身 ->> '$' FROM 値 WHERE 名前 = '動作') AS 動作, (SELECT 中身 ->> '$' FROM 値 WHERE 名前 = 'パス') AS 道,
  (SELECT 中身 ->> '$' FROM 値 WHERE 名前 = '形') AS 形, (SELECT 中身 ->> '$' FROM 値 WHERE 名前 = 'スキル') AS スキル,
  coalesce((SELECT 中身 ->> '$' FROM 値 WHERE 名前 = '次'), 'もう一度返事をする。') AS 次, coalesce((SELECT 中身 ->> '$' FROM 値 WHERE 名前 = '終了'), 2) AS 終了,
  (SELECT 中身 FROM 値 WHERE 名前 = '値') AS 値, (SELECT 中身 ->> '$' FROM 値 WHERE 名前 = '字') AS 字;
-- 読めるか。ない、読めない、JSON でない、を別の理由にする。先頭に BOM を持つ JSON は、JSON でないとする
CREATE TABLE 読 AS SELECT CASE WHEN 道 = '' OR (全文(道) IS NULL AND 読めない理由(道) IS NULL) THEN 道 || ' がない。'
    WHEN 全文(道) IS NULL THEN 道 || ' を読めない(' || 読めない理由(道) || ')。'
    ELSE 道 || ' を JSON として読めない(' || (分ける(JSONの誤り(道), char(10)) ->> 0) || ')。' END AS 理由,
  CASE WHEN 道 <> '' AND 全文(道) IS NULL AND 読めない理由(道) IS NOT NULL THEN 道 || ' の権限と、ファイルであることを確かめてから、もう一度返事をする。' ELSE 次 END AS 次
  FROM 入 WHERE 動作 = '読む' AND (道 = '' OR 全文(道) IS NULL OR JSONの誤り(道) IS NOT NULL);
-- 書いた中身が、書くはずだった字と同じか
CREATE TABLE 書 AS SELECT 道 || ' に書いた中身が、書くはずだった中身と違う。' AS 理由, 'ほかのプログラムが ' || 道 || ' を書き換えていないかと、ディスクの空きを確かめ、' || 道 || ' の中身を見てから、もう一度返事をする。' AS 次
  FROM 入 WHERE 動作 = '書いた' AND 全文(道) IS NOT 字;
-- 形に合うか。if と then を持つ形の「must match "then" schema」の行は、直す場所を指さないので除き、同じ行は 1 つにする(除いて 0 行になるときは、除く前の行)
CREATE TABLE 外れ AS SELECT 形の外れ(道(道(スキル, 'references'), 形 || '.schema.json'), 道) AS r FROM 入
  WHERE 形 IS NOT NULL AND 動作 IN ('読む', '形', '書いた') AND NOT EXISTS (SELECT 1 FROM 読) AND NOT EXISTS (SELECT 1 FROM 書);
CREATE TABLE 行 AS SELECT min(key) AS k, value AS 文 FROM 外れ, json_each(r, '$.lines') WHERE NOT regexp('must match "(?:then|else)" schema', value) GROUP BY value;
CREATE VIEW 出す行(j, 数, 最初) AS SELECT CASE WHEN (SELECT count(*) FROM 行) > 0 THEN (SELECT json_group_array(文 ORDER BY k) FROM 行) ELSE r -> '$.lines' END,
  CASE WHEN (SELECT count(*) FROM 行) > 0 THEN (SELECT count(*) FROM 行) ELSE json_array_length(r, '$.lines') END,
  CASE WHEN (SELECT count(*) FROM 行) > 0 THEN (SELECT 文 FROM 行 ORDER BY k LIMIT 1) ELSE r ->> '$.lines[0]' END FROM 外れ;
CREATE VIEW 止める(j) AS
  SELECT json_object('終了', 終了, '理由', 理由, '次', 読.次, '行', json_array()) FROM 読, 入
  UNION ALL SELECT json_object('終了', 2, '理由', 理由, '次', 次, '行', json_array()) FROM 書
  UNION ALL SELECT json_object('終了', 2, '理由', 道 || ' の形の確かめを実行できない。', '次', '中止せずに、AI が、step 1-2 の道具の確かめをもう一度行う。足りないツールがあるときは、step 1-3 で入れてよいかを 1 回だけ聞き、入れるなら step 1-4 で AI が入れて、止まったコマンドを実行し直して続ける。足りないツールがないときは、理由の行が指すファイルを直してから、もう一度実行する。', '行', json(r -> '$.lines')) FROM 外れ, 入 WHERE r ->> 'code' = 2
  UNION ALL SELECT json_object('終了', 終了, '理由', 道 || ' の中身が、形のファイル ' || 形 || '.schema.json に合わない(' || 数 || ' 件。' || 最初 || ')。', '次', 次, '行', json(j)) FROM 外れ, 入, 出す行 WHERE r ->> 'code' = 1 AND 数 > 0;
CREATE TABLE 出力(名前 TEXT, 値 TEXT);
INSERT INTO 出力 SELECT '受け', json_object('中身', CASE WHEN 動作 = '読む' AND NOT EXISTS (SELECT 1 FROM 読) THEN json(読み解く(全文(道))) END, '止める', json((SELECT j FROM 止める LIMIT 1))) FROM 入;
INSERT INTO 出力 SELECT '字', json_quote(json_pretty(値, '  ') || char(10)) FROM 入 WHERE 動作 = '字';
INSERT INTO 出力 SELECT '同じ', iif(全文(道) IS json_pretty(値, '  ') || char(10), 1, 0) FROM 入 WHERE 動作 = '字';
