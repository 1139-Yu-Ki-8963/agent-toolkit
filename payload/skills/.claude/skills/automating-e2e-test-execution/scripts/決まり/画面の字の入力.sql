-- 共通の 決まり/画面を開く呼び出し.sql に渡す字の表。決まり/準備の検査.sql と 決まり/静的な確かめ.sql が、その決まりと 決まり/画面を開く.sql の前に「先に」で読む
CREATE TABLE コード(f INTEGER PRIMARY KEY, 道 TEXT, 本文 TEXT);
INSERT INTO コード SELECT x.key AS f, x.value ->> '$."道"' AS 道, x.value ->> '$."本文"' AS 本文 FROM ファイル, json_each(中身, '$."ファイル"') x WHERE 名前 = '開く';
-- 呼び出しは伏せていない本文から読み、出す字は、秘密の値を別の字にした本文から取る
CREATE TABLE 伏字(f INTEGER PRIMARY KEY, 本文 TEXT);
INSERT INTO 伏字 SELECT x.key, x.value ->> '$."伏せ"' FROM ファイル, json_each(中身, '$."ファイル"') x WHERE 名前 = '開く';
