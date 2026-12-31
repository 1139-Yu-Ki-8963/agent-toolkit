-- 確かめに合格した説明の HTML を、一式のフォルダの直下「これだけお読みください.html」に置く。中身が同じファイルは、そのまま残す。
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/publish-page.sql source:=<確かめた HTML> kit:=<一式のフォルダ> [上書き:=--yes]
-- 終了コード: 0 は書いた。1 は読めないか書き先が通常のファイルでないか一式のフォルダがない。2 は引数の誤りか書けない。3 は同じ中身。4 は上書きの確認が要る
-- 2 つ以上の step が使う理由: 引数の違い
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW v AS SELECT ifnull((SELECT 値 FROM 値 WHERE 名前 = 'source'), '') AS source, ifnull((SELECT 値 FROM 値 WHERE 名前 = 'kit'), '') AS kit,
  ifnull((SELECT 値 FROM 値 WHERE 名前 = '上書き'), '') AS 上書き, EXISTS(SELECT 1 FROM 値 WHERE 名前 = '余り') AS 余り;
CREATE VIEW 先 AS SELECT *, rtrim(kit, '/\') || '/これだけお読みください.html' AS target FROM v;
CREATE VIEW 状態 AS SELECT *, ハッシュ(source) AS 新, (在るか(target) OR リンクか(target)) AS ある, (ファイルか(target) AND NOT リンクか(target)) AS 通常 FROM 先;
CREATE VIEW 判定 AS SELECT *, CASE WHEN ある AND 通常 THEN ハッシュ(target) END AS 今 FROM 状態;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '引数の形が違う。', 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/publish-page.sql" source:="<確かめた HTML のパス>" kit:="<一式のフォルダのパス>" [上書き:=--yes] の形で実行する。', 2 FROM v WHERE source = '' OR kit = '' OR 余り OR 上書き NOT IN ('', '--yes')
  UNION ALL SELECT source, '確かめた HTML ' || source || ' を読めない。', source || ' を読めるかを確かめてから、もう一度頼む。', 1 FROM 判定 WHERE source <> '' AND 新 IS NULL
  UNION ALL SELECT target, target || ' が通常のファイルでない。', target || ' を移してから、もう一度頼む。', 1 FROM 判定 WHERE ある AND NOT 通常
  UNION ALL SELECT target, '今ある ' || target || ' を読めない。', target || ' と一式のフォルダを読めるかを確かめてから、もう一度頼む。', 1 FROM 判定 WHERE ある AND 通常 AND 今 IS NULL
  UNION ALL SELECT target, target || ' を書けない(一式のフォルダがない)。', '一式のフォルダに書けるかを確かめてから、もう一度頼む。', 1 FROM 判定 WHERE kit <> '' AND NOT フォルダか(CASE WHEN rtrim(kit, '/\') = '' THEN '/' ELSE rtrim(kit, '/\') END);
CREATE VIEW 出す物(名前, 中身)
AS SELECT '書く', json_array(json_object('先', target, '元', source)) FROM 判定 WHERE NOT ある OR (今 <> 新 AND 上書き = '--yes')
  UNION ALL SELECT '書けない', json_object('理由', '{先} を書けない。', '次', '一式のフォルダに書けるかを確かめてから、もう一度頼む。', '終了', 1) FROM v
  UNION ALL SELECT '表示', json_array(target || CASE WHEN ある AND 今 = 新 THEN '(変更なし)' ELSE '' END) FROM 判定
  UNION ALL SELECT '終了', CASE WHEN ある AND 今 = 新 THEN '3' WHEN ある AND 上書き <> '--yes' THEN '4' ELSE '0' END FROM 判定;
