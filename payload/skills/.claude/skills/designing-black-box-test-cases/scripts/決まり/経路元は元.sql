-- 基本の経路の共通.sql が読む 経路元 を、ファイル「元」(シナリオの JSON)にする
CREATE TABLE 経路元 AS SELECT ifnull((SELECT 中身 FROM ファイル WHERE 名前 = '元'), '{}') AS j;
