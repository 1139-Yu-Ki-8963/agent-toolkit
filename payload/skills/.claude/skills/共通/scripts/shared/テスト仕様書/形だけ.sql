-- 画面.json の「確かめ」が、形(JSON Schema)の外れだけを受け取るための決まり(外れは、shared/テストケース.sql が受け取る)
CREATE TABLE 問題(場所 TEXT, 理由 TEXT, 直し方 TEXT, 終了 INTEGER);
CREATE TABLE 要る入力(名前 TEXT);
