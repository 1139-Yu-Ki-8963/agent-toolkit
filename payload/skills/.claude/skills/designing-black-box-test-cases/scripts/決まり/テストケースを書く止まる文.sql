-- write-test-cases-json.js が止まる条件と文。入力は、次の 4 つのうち 1 つ
--   読めない = {何, 道, 符号, 文}(読めなかった JSON と、誤りの e.code と e.message)
--   上書き = {在る, 同じ, yes, 道}(書く先があるか、中身が同じか、--yes があるか)
--   前の形 = {道, 行}(前の回の JSON の形の外れ)
--   工程 = {終了, 出力, 誤り}(工程の範囲の決まりを流した子の終了コード、標準出力の末尾の空白を除いた字、標準エラー)
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 読 AS SELECT 中身 ->> '$."何"' AS 何, 中身 ->> '$."道"' AS 道, 中身 ->> '$."符号"' AS 符号, 中身 ->> '$."文"' AS 文 FROM ファイル WHERE 名前 = '読めない';
CREATE TABLE 上 AS SELECT 中身 ->> '$."在る"' AS 在る, 中身 ->> '$."同じ"' AS 同じ, 中身 ->> '$."yes"' AS yes, 中身 ->> '$."道"' AS 道 FROM ファイル WHERE 名前 = '上書き';
CREATE TABLE 前 AS SELECT CAST(e.key AS INTEGER) AS o, '前の回の JSON ' || (f.中身 ->> '$."道"') || ' が形を満たさない: ' || e.value AS 文 FROM ファイル f, json_each(f.中身, '$."行"') e WHERE f.名前 = '前の形';
CREATE TABLE 工 AS SELECT 中身 ->> '$."終了"' AS 終, 中身 ->> '$."出力"' AS 出, 中身 ->> '$."誤り"' AS 誤 FROM ファイル WHERE 名前 = '工程';
CREATE VIEW 工の行(o, 文) AS
  SELECT CAST(e.key AS INTEGER), e.value FROM 工, json_each(分ける(出, '\n(?=違反: )')) e WHERE 終 IN (0, 1) AND substr(e.value, 1, 4) = '違反: '
  UNION ALL SELECT 0, 刈る(CASE WHEN substr(誤, 1, 4) = '失敗: ' THEN substr(誤, 5) ELSE 誤 END) FROM 工 WHERE 終 IS NULL OR 終 NOT IN (0, 1);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '読めない', 何 || ' ' || 道 || ' を JSON として読めない(' || coalesce(nullif(符号, ''), 文) || ')', '', 1 FROM 読
  UNION ALL SELECT '上書き', '上書き: ' || 道, '', 3 FROM 上 WHERE 在る AND NOT 同じ AND NOT yes
  UNION ALL SELECT '前の形', 文, '', 1 FROM (SELECT 文 FROM 前 ORDER BY o)
  UNION ALL SELECT '工程', 文, '', 1 FROM (SELECT 文 FROM 工の行 ORDER BY o);
