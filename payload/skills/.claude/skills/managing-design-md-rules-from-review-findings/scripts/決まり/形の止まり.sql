-- 目的: common.mjs の guardShape と guardRecordShape が流す決まり。JSON が形のファイルに合うかを確かめ、外れたときと確かめられないときの、止まる理由、次にすること、終了コードを決める
-- 引数: 形:=<形のファイル(JSON Schema)の道> 形の名:=<形の名前> 道:=<確かめる JSON の道> [中身の字:=<ファイルの代わりに確かめる値の JSON の字>]
-- 終了コード: 1 は形に合わない。2 は、読めないか、形を確かめられない
CREATE TABLE 要る入力 AS SELECT 名前 FROM (SELECT '形' AS 名前 UNION ALL SELECT '形の名' UNION ALL SELECT '道');
CREATE TABLE 入 AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '形') AS 形, (SELECT 値 FROM 値 WHERE 名前 = '形の名') AS 形の名, (SELECT 値 FROM 値 WHERE 名前 = '道') AS 道, (SELECT 値 FROM 値 WHERE 名前 = '中身の字') AS 字;
CREATE TABLE 読 AS SELECT *, iif(字 IS NULL, 形の外れ(形, 道), 形の外れ(形, 道, 字)) AS 外れ FROM 入;
-- 確かめられないときの文は、改行を空白 1 つにしてから、理由と次にすることに分ける
CREATE TABLE 行 AS SELECT 読.*, 外れ ->> 'code' AS code, (SELECT group_concat(value, char(10) ORDER BY key) FROM json_each(外れ, '$.lines')) AS 全行,
  (SELECT group_concat(value, ' ' ORDER BY key) FROM json_each(分ける(外れ ->> '$.lines[0]', '\s*\n\s*'))) AS 一行 FROM 読;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 道,
  名前(道) || CASE WHEN code = 2 THEN ' を確かめられない: ' || coalesce(全部の語('^(?:理由: )?(.*?)。(?:ユーザーが次にすること|直し方): ', 一行) ->> 0, 一行) || '。'
    ELSE ' が形「' || 形の名 || '」に合わない:' || char(10) || 刈る(全行) END,
  CASE WHEN code = 2 THEN coalesce(全部の語('。(?:ユーザーが次にすること|直し方): (.*)$', 一行) ->> 0, 'エラーの文が挙げるファイルと、スキルの前提ツールを確かめる') || '。そのあと、もう一度実行する。'
    ELSE '外れた欄の値を、形のファイルが決める値に直す' END, iif(code = 2, 2, 1) FROM 行 WHERE code <> 0;
