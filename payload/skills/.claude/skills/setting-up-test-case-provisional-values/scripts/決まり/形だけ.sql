-- 書き出す.mjs の「--確かめ」で、形(JSON Schema)の確かめだけを行う決まり(外れは、呼んだ決まりが受け取る)
-- 2 つ以上の step が使う理由: 引数の違い
CREATE TABLE 問題(場所 TEXT, 理由 TEXT, 直し方 TEXT, 終了 INTEGER);
CREATE TABLE 要る入力(名前 TEXT);
