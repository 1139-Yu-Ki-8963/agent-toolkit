-- 書く先のフォルダと、結果のフォルダの .gitignore を作る。前の版が道具のフォルダに置いた npm のキャッシュは消す。使い方: SKILL.md の step
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW v AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '書く先') AS 書く先, (SELECT 値 FROM 値 WHERE 名前 = '結果') AS 結果, (SELECT 値 FROM 値 WHERE 名前 = 'スキル') AS スキル;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '引数', '書く先のフォルダと結果のフォルダを 1 つずつ渡していない。', 'SKILL.md の step の形で、もう一度実行する。', 2 FROM v WHERE ifnull(書く先, '') = '' OR ifnull(結果, '') = '' OR ifnull(スキル, '') = '' OR EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り');
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '道具を消す', json_array(rtrim(スキル, '/') || '/.tools/.npm-cache') FROM v
  UNION ALL SELECT 'フォルダ', json_array(書く先) FROM v
  UNION ALL SELECT '書く', CASE WHEN 在るか(rtrim(結果, '/') || '/.gitignore') THEN '[]' ELSE json_array(json_object('先', rtrim(結果, '/') || '/.gitignore', '中身', '*' || char(10))) END FROM v
  UNION ALL SELECT '書けない', json_object('理由', '書く先のフォルダ ' || 書く先 || ' か、.gitignore を作れない({先})。', '次', 'フォルダの権限を確かめてから、もう一度依頼する。', '終了', 1) FROM v
  UNION ALL SELECT '表示', json_array('作った: ' || 書く先) FROM v;
