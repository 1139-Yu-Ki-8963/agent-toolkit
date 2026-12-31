-- 先に: 直しの組.sql
-- 先に: 案.sql
-- 囲みの差を数える対と、直しを当てる画面のファイルを出す
CREATE VIEW 問題 AS SELECT NULL AS 場所, NULL AS 理由, NULL AS 直し方, 0 AS 終了 WHERE 0;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '囲み', json_group_array(json_object('b', before, 'a', after)) FROM (SELECT before, after FROM 変更 UNION SELECT before, after FROM 組 WHERE json_array_length(numbers) > 1)
  -- 直しを当てる画面のファイルと、写しの名前(拡張子は、apply-fixes.js が見るので残す)
  UNION ALL SELECT '写し', json_group_array(json_object('fi', fi, 'path', path, '先', 先, '名', fi || ifnull(全部の語('[^\/](\.[^.\/]*)$', path) ->> 0, '')) ORDER BY fi) FROM 頁 WHERE 全文(path) IS NOT NULL AND fi IN (SELECT fi FROM 組);
