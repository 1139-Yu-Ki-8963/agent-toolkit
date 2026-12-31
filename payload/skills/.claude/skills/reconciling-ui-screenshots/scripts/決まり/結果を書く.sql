-- 目的: 比べた結果のフォルダ(<一時>/result/)を、アプリのリポジトリの e2e/reports/見た目の差/ に書く。中身が同じなら書かず、違うときは、上書きの許しがあるときだけ、今回の中身に置き換える
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/結果を書く.sql --形 計画=../references/撮影の計画.schema.json:2:2 一時:="<一時フォルダ>" e2e:="<e2e のフォルダ>" 計画="<一時フォルダ>/plan.json" [上書き:=はい]
-- 終了: 0 は書いた。3 は、中身が同じで書かなかった。4 は、中身が違い、上書き:=はい がないので書かなかった(「違う:」の行)。2 は引数の誤りか、読むファイルがない
-- 消してよい: {"フォルダ":"{e2e}/reports/見た目の差","名前":"*.json"}
-- 消してよい: {"フォルダ":"{e2e}/reports/見た目の差","名前":"*.html"}
-- 消してよい: {"フォルダ":"{e2e}/reports/見た目の差","名前":".DS_Store"}
-- 消してよい: {"フォルダ":"{e2e}/reports/見た目の差/今の写真","名前":"*.png","空なら消す":true}
-- 消してよい: {"フォルダ":"{e2e}/reports/見た目の差/今の写真","名前":".DS_Store","空なら消す":true}
-- 消してよい: {"フォルダ":"{e2e}/reports/見た目の差/差の画像","名前":"*.png","空なら消す":true}
-- 消してよい: {"フォルダ":"{e2e}/reports/見た目の差/差の画像","名前":".DS_Store","空なら消す":true}
-- 2 つ以上の step が使う理由: 引数の違い
-- 案内: {"名": ["計画"], "ない": "報告の HTML を書く手順を先に行ってから、もう一度実行する"}
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 引 AS SELECT ifnull((SELECT 値 FROM 値 WHERE 名前 = '一時'), '') AS tmp, ifnull((SELECT 値 FROM 値 WHERE 名前 = 'e2e'), '') AS e2e, (SELECT 値 FROM 値 WHERE 名前 = '上書き') IS 'はい' AS 上書き;
CREATE TABLE 本 AS SELECT tmp, e2e, 上書き, 道(tmp, 'result') AS src, 道(道(e2e, 'reports'), '見た目の差') AS dest FROM 引;
CREATE TABLE 今回 AS SELECT n.value AS rel, ハッシュ(道(src, n.value)) AS h FROM 本, json_each(一覧(src, 1)) n WHERE ファイルか(道(src, n.value));
-- 前: このスキルが書く形の名前(下の「消してよい」と同じ)のファイルだけを見る。ほかのファイルは、比べず、消さない
CREATE TABLE 前 AS SELECT rel, ハッシュ(道(dest, rel)) AS h FROM (SELECT dest, n.value AS rel, CASE WHEN instr(n.value, '/') THEN substr(n.value, 1, instr(n.value, '/') - 1) ELSE '' END AS d, substr(n.value, instr(n.value, '/') + 1) AS name FROM 本, json_each(一覧(dest, 1)) n)
  WHERE ((d = '' AND (name GLOB '*.json' OR name GLOB '*.html' OR name = '.DS_Store')) OR (d IN ('今の写真', '差の画像') AND instr(name, '/') = 0 AND (name GLOB '*.png' OR name = '.DS_Store'))) AND ファイルか(道(dest, rel));
CREATE VIEW 違い AS SELECT rel FROM (SELECT rel, h FROM 今回 EXCEPT SELECT rel, h FROM 前) UNION SELECT rel FROM (SELECT rel, h FROM 前 EXCEPT SELECT rel, h FROM 今回);
-- 状: 0 は書く、3 は同じ、4 は違うのに許しがない
CREATE VIEW 状 AS SELECT CASE WHEN NOT 在るか(dest) THEN 0 WHEN NOT EXISTS(SELECT 1 FROM 違い) THEN 3 WHEN NOT 上書き THEN 4 ELSE 0 END AS s FROM 本;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 2 FROM (
  SELECT 1 順, '引数' 場所, '引数が足りない' 理由, '書き方: 決まり/結果を書く.sql 一時:="<一時フォルダ>" e2e:="<e2e のフォルダ>" 計画="<一時フォルダ>/plan.json" [上書き:=はい]' 直し方 FROM 引 WHERE tmp = '' OR e2e = ''
  UNION ALL SELECT 2, src, src || ' に見た目の差のレポート.html か、' || 道(tmp, 'plan.json') || ' がない', '報告の HTML を書く手順を先に行ってから、もう一度実行する' FROM 本 WHERE NOT (在るか(道(src, '見た目の差のレポート.html')) AND 在るか(道(tmp, 'plan.json')))
  UNION ALL SELECT 3, 'e2e', 'e2e:= が、撮影の計画の e2eDir と違う', '撮影の計画の e2eDir を e2e:= に渡して、もう一度実行する' FROM 本 WHERE 解く(e2e) IS NOT 解く((SELECT 読み解く(中身) ->> '$.e2eDir' FROM ファイル WHERE 名前 = '計画'))
) ORDER BY 順;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', (SELECT json_group_array(json_object('先', 解く(道(dest, rel)), '元', 解く(道(src, rel)), '読み直す', json('true'))) FROM (SELECT rel FROM 今回 ORDER BY rel), 本) FROM 状 WHERE s = 0
  UNION ALL SELECT '消す', (SELECT json_group_array(解く(道(dest, rel))) FROM (SELECT rel FROM 前 WHERE rel NOT IN (SELECT rel FROM 今回) ORDER BY rel), 本) FROM 状 WHERE s = 0
  UNION ALL SELECT '書けない', json_object('理由', '{先} を書けない', '次', '書く先に書けるかを確かめてから、もう一度実行する')
  UNION ALL SELECT '表示', CASE s WHEN 0 THEN json_array('書いた: ' || dest || '(' || (SELECT count(*) FROM 今回) || ' ファイル)') WHEN 3 THEN json_array('変更なし: ' || dest)
      ELSE (SELECT json_group_array('違う: ' || rel) FROM (SELECT rel FROM 違い ORDER BY rel)) END FROM 状, 本
  UNION ALL SELECT '終了', s FROM 状 WHERE s > 0;
