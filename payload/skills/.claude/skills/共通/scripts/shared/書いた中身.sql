-- 目的: 確かめる.mjs の writeChanged が、ファイルをその場に書いたあとに、書けたか、読み直した中身が書くはずだった中身と同じかを決める
-- 引数: 道:=<書いたファイルのパス> 親:=<そのフォルダ> 誤り:=<書けなかったときの誤りの符号か文。書けたときは空> 同じ:=<読み直した中身が、書くはずだった中身とバイト単位で同じなら 1>
-- 出す物: 符号 は、書けたのに中身が違うときは「読み直した中身が違う」、ほかは null。書き出す.mjs が「書けない」の {コード} に使う
-- 終了コード: 2 は、書けないか、書いた中身が違う
CREATE TABLE 要る入力 AS SELECT 名前 FROM (SELECT '道' AS 名前 UNION ALL SELECT '親' UNION ALL SELECT '誤り' UNION ALL SELECT '同じ');
CREATE VIEW 入 AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '道') AS 道, (SELECT 値 FROM 値 WHERE 名前 = '親') AS 親, (SELECT 値 FROM 値 WHERE 名前 = '誤り') AS 誤り, (SELECT 値 FROM 値 WHERE 名前 = '同じ') AS 同じ;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT 道, 道 || ' を書けない(' || 誤り || ')。', 親 || ' に書けるかと、ファイルの権限を確かめてから、もう一度返事をする。', 2 FROM 入 WHERE 誤り <> ''
  UNION ALL SELECT 道, 道 || ' に書いた中身が、書くはずだった中身と違う。', 'ほかのプログラムが ' || 道 || ' を書き換えていないかと、ディスクの空きを確かめ、' || 道 || ' の中身を見てから、もう一度返事をする。', 2 FROM 入 WHERE 誤り = '' AND 同じ <> '1';
CREATE VIEW 出す物(名前, 中身) AS SELECT '符号', json_quote(CASE WHEN 誤り = '' AND 同じ <> '1' THEN '読み直した中身が違う' END) FROM 入;
