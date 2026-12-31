-- つながりと単位.sql の前に流す。シナリオの事実.sql の対象をファイル「シ」(シナリオの JSON)にし、基本の経路の共通.sql が読む 経路元 を作る
CREATE TABLE 呼び(名 TEXT);
INSERT INTO 呼び VALUES ('シ');
CREATE TABLE 経路元 AS SELECT ifnull((SELECT 中身 FROM ファイル WHERE 名前 = 'シ'), '{}') AS j;
