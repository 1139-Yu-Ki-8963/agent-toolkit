-- 見た目の差.mjs が受け渡す JSON を、読む直前と書いた直後に、形のファイルで確かめる。入力: 形:=<形のファイル> 道:=<確かめる JSON> 理由:=<外れたときの理由の頭> 次:=<ユーザーが次にすること>
-- 終了コード: 2 は、形に合わないか、読めないか、形を確かめられない。理由は、理由の頭に外れの 1 件目を括弧で添える
-- 2 つ以上の step が使う理由: 引数の違い
CREATE TABLE 要る入力 AS SELECT '形' AS 名前 UNION ALL SELECT '道' UNION ALL SELECT '理由' UNION ALL SELECT '次';
CREATE TABLE 引 AS SELECT 形の外れ((SELECT 値 FROM 値 WHERE 名前 = '形'), (SELECT 値 FROM 値 WHERE 名前 = '道')) AS 外れ;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '道'), (SELECT 値 FROM 値 WHERE 名前 = '理由') || '(' || (外れ ->> '$.lines[0]') || ')', (SELECT 値 FROM 値 WHERE 名前 = '次'), 2 FROM 引 WHERE 外れ ->> 'code' <> 0;
