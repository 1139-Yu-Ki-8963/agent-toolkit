-- 目的: 雛形の {{名前}} のうち、入れる値がないものがあれば、build-report.mjs の fillTemplate が止まる文を決める
-- 入力「雛形」: 雛形に出る順の、名前ごとに入れる値があるかの真偽の配列。fillTemplate が流し、理由の {名前} を、場所の番号の名前に置き換えて Error を投げる
-- 名前は SQL を通すと字が変わることがあるので、渡さない
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('雛形');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT e.key, '雛形の {{{名前}}} に入れる値がない', '', 2 FROM ファイル, json_each(中身) e WHERE 名前 = '雛形' AND e.value = 0 ORDER BY e.key LIMIT 1;
