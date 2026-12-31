-- write-scenarios-json.js が止まる条件と文。入力は、次の 3 つのうち 1 つ
--   読めない = {何, 道, 符号, 文}(読めなかった JSON と、誤りの e.code と e.message)
--   上書き = {在る, 同じ, yes}(書く先があるか、中身が同じか、--yes があるか)
--   外れ = {形, 行, 次}(形 は 引用 か 全部。行 は外れの文の配列。次 はシナリオの決まりが返した次にすること)
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 読 AS SELECT 中身 ->> '$."何"' AS 何, 中身 ->> '$."道"' AS 道, 中身 ->> '$."符号"' AS 符号, 中身 ->> '$."文"' AS 文 FROM ファイル WHERE 名前 = '読めない';
CREATE TABLE 上 AS SELECT 中身 ->> '$."在る"' AS 在る, 中身 ->> '$."同じ"' AS 同じ, 中身 ->> '$."yes"' AS yes FROM ファイル WHERE 名前 = '上書き';
CREATE TABLE 外 AS SELECT 中身 ->> '$."形"' AS 形, coalesce(中身 ->> '$."次"', '上の行の箇所を直してから、もう一度実行する') AS 次,
  (SELECT count(*) FROM json_each(中身, '$."行"')) AS 件,
  (SELECT group_concat(value, CASE f.中身 ->> '$."形"' WHEN '引用' THEN ' / ' ELSE char(10) END ORDER BY key) FROM json_each(f.中身, '$."行"')) AS 並び
  FROM ファイル f WHERE 名前 = '外れ';
-- 次にすることの、最初に出る「上の行の箇所を直して…」だけを、部分の JSON を直す文に替える
CREATE VIEW 直す次(次) AS SELECT CASE WHEN instr(次, 前) THEN substr(次, 1, instr(次, 前) - 1) || '外れの行の箇所を、部分の JSON で直してから、もう一度実行する' || substr(次, instr(次, 前) + length(前)) ELSE 次 END
  FROM 外, (SELECT '上の行の箇所を直してから、もう一度実行する' AS 前);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '読めない', 何 || ' ' || 道 || ' を JSON として読めない(' || coalesce(nullif(符号, ''), 文) || ')', 'パスと中身の書き方を確かめてから、もう一度実行する', 1 FROM 読
  UNION ALL SELECT '上書き', '書く先に違う中身のファイルがある', '', 3 FROM 上 WHERE 在る AND NOT 同じ AND NOT yes
  UNION ALL SELECT '引用', 'できた JSON に ' || 件 || ' 件の外れがある(' || 並び || ')', '業務の資料のパスと行を直すか、--root を渡してから、もう一度実行する。何も書いていない', 1 FROM 外 WHERE 形 = '引用' AND 件 > 0
  UNION ALL SELECT '全部', 'できた JSON に ' || 件 || ' 件の外れがある' || char(10) || 並び, (SELECT 次 FROM 直す次) || '。何も書いていない', 1 FROM 外 WHERE 形 = '全部' AND 件 > 0;
