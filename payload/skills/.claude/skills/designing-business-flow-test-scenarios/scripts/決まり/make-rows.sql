-- 分類のファイルと下書きから行の表を作る。使い方: node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/make-rows.sql" フォルダ:=<一時フォルダ> 番号:=<部分の番号>
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW v AS SELECT (SELECT 値 FROM 値 WHERE 名前 = 'フォルダ') AS dir, (SELECT 値 FROM 値 WHERE 名前 = '番号') AS n;
CREATE VIEW 引数よい AS SELECT *, '束-' || n || '-行の下書き.json' AS a, '束-' || n || '-行の分類.json' AS b, '束-' || n || '-行の表.json' AS c FROM v
  WHERE ifnull(dir, '') <> '' AND ifnull(n, '') <> '' AND n NOT GLOB '*[^0-9]*' AND NOT EXISTS(SELECT 1 FROM 値 WHERE 名前 = '余り');
CREATE VIEW 読む AS SELECT a, b, 読み解く(全文(rtrim(dir, '/') || '/' || a)) AS 下書き, 読み解く(全文(rtrim(dir, '/') || '/' || b)) AS 分類 FROM 引数よい;
CREATE VIEW 下書き行 AS SELECT CAST(j.key AS INTEGER) + 1 AS 番号, j.value AS d FROM 読む, json_each(下書き, '$."行"') j;
CREATE VIEW 分類行 AS SELECT CAST(j.key AS INTEGER) AS i, json_extract(j.value, '$."番号"') AS 番号, json_type(j.value, '$."番号"') AS t, j.value AS r FROM 読む, json_each(分類, '$."行"') j;
-- 同じ番号が 2 回あるときは、後の行の分類を使う
CREATE VIEW 行 AS SELECT d.番号, d.d, (SELECT r FROM 分類行 c WHERE c.番号 = d.番号 AND c.t = 'integer' ORDER BY i DESC LIMIT 1) AS r FROM 下書き行 d;
CREATE VIEW 外れ(組, i, 文) AS
  SELECT 1, i, '番号 ' || ifnull(番号, 'undefined') || ': 下書きにない番号である' FROM 分類行 c WHERE NOT EXISTS(SELECT 1 FROM 下書き行 d WHERE d.番号 = c.番号 AND c.t = 'integer')
  UNION ALL SELECT 1, i, '番号 ' || 番号 || ': 同じ番号が 2 回ある' FROM 分類行 c WHERE t = 'integer' AND EXISTS(SELECT 1 FROM 下書き行 d WHERE d.番号 = c.番号) AND EXISTS(SELECT 1 FROM 分類行 p WHERE p.番号 = c.番号 AND p.i < c.i)
  UNION ALL SELECT 2, 番号, '番号 ' || 番号 || '(' || json_extract(d, '$."ファイル"') || ':' || json_extract(d, '$."行番号"') || '): 分類がない' FROM 行
    WHERE r IS NULL OR ifnull(json_type(r, '$."分類"'), '') <> 'array' OR json_array_length(r, '$."分類"') = 0
  UNION ALL SELECT 3, 0, '欄 足す行 がある: 読むのは下書きの行だけである' FROM 読む WHERE json_array_length(分類, '$."足す行"') > 0;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '引数が、node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/make-rows.sql" フォルダ:=<一時フォルダのパス> 番号:=<部分の番号> の形でない', '引数をこの形にそろえて、もう一度実行する', 2 WHERE NOT EXISTS(SELECT 1 FROM 引数よい)
  UNION ALL SELECT a, a || ' を JSON として読めない', 'ファイルを書いてから、もう一度実行する', 1 FROM 読む WHERE 下書き IS NULL
  UNION ALL SELECT b, b || ' を JSON として読めない', 'ファイルを書いてから、もう一度実行する', 1 FROM 読む WHERE 分類 IS NULL
  UNION ALL SELECT '行の分類', '行の分類に外れが ' || count(*) || ' 件ある' || char(10) || group_concat(文, char(10) ORDER BY 組, i), (SELECT b FROM 読む) || ' の外れの行を直してから、もう一度実行する', 1 FROM 外れ HAVING count(*) > 0;
-- 下書きのファイル、行番号、原文を写し、番号を除いた分類の欄を後ろに足す(null の欄も残す)
CREATE VIEW 表の行 AS SELECT 番号, json_object('ファイル', d -> '$."ファイル"', '行番号', d -> '$."行番号"', '原文', d -> '$."原文"') AS 元,
  json_remove(ifnull(r, '{}'), '$."番号"', '$."ファイル"', '$."行番号"', '$."原文"') AS 分 FROM 行;
CREATE VIEW 出力 AS SELECT rtrim(dir, '/') || '/' || c AS 先, (SELECT count(*) FROM 表の行) AS 件数,
  '{"行":[' || ifnull((SELECT group_concat(CASE WHEN 分 = '{}' THEN 元 ELSE substr(元, 1, length(元) - 1) || ',' || substr(分, 2) END, ',' ORDER BY 番号) FROM 表の行), '') || ']}' AS 表 FROM 引数よい;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', json_array(json_object('先', 先, 'json', json(表))) FROM 出力
  UNION ALL SELECT '書けない', json_object('理由', '{先} を書けない。', '次', '一時フォルダに書けるかを確かめてから、もう一度実行する') FROM 出力
  UNION ALL SELECT '表示', json_array(json_object('書いた', 先, '行の件数', 件数) || '') FROM 出力;
