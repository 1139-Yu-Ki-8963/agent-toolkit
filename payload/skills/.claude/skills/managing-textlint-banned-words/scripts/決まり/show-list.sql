-- 禁止語の一覧(語の数と項目の数の見出しと、項目ごとの表)を出す。使い方: node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" 決まり/show-list.sql 一時:=<一時フォルダのパス> ツール:=<ツールのフォルダのパス>。作業フォルダで実行する
-- 先に: 登録の状態.sql
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '一時フォルダ', 理由, 次, 終了 FROM (SELECT * FROM 共通の止まり UNION ALL SELECT 29, 道 || ' がない', '設定のフォルダのパスを確かめてから、もう一度実行する', 5 FROM 今 WHERE i = 0 AND j IS NULL) ORDER BY 順;
CREATE VIEW 項目 AS SELECT n AS i, v, 語 FROM 項;
-- 表の列の区切りと行の区切りに読まれないように、| の前に \ を置き、改行を空白にする
CREATE VIEW 欄(i, n, s) AS SELECT i, n, replace(replace(replace(ifnull(s, ''), '|', '\|'), char(13, 10), ' '), char(10), ' ') FROM (
  SELECT i, 0 AS n, 語 AS s FROM 項目
  UNION ALL SELECT i, 1, v ->> 'usage' FROM 項目
  UNION ALL SELECT i, 2, (SELECT group_concat(k.value, ' / ' ORDER BY k.key) FROM json_each(v, '$.flagged') k) FROM 項目
  UNION ALL SELECT i, 3, (SELECT group_concat(k.value, ' / ' ORDER BY k.key) FROM json_each(v, '$.allowed') k) FROM 項目
  UNION ALL SELECT i, 4, v ->> 'replacement' FROM 項目);
CREATE VIEW 行(a, i, s) AS
  SELECT 0, 0, '禁止語の一覧(' || count(DISTINCT ifnull(語, '')) || ' 語、' || count(*) || ' 項目)' || char(10) FROM 項目
  UNION ALL SELECT 1, 0, '登録された語はありません。' WHERE NOT EXISTS(SELECT 1 FROM 項目)
  UNION ALL SELECT 1, 0, '| 語 | 止める形 | 当てる例文 | 当てない例文 | 言い換え |' || char(10) || '|---|---|---|---|---|' WHERE EXISTS(SELECT 1 FROM 項目)
  UNION ALL SELECT 2, i, '| ' || group_concat(s, ' | ' ORDER BY n) || ' |' FROM 欄 GROUP BY i;
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', json_array((SELECT group_concat(s, char(10) ORDER BY a, i) FROM 行));
