-- 決まり/e2eを動かす.json の表の手順の中の合否。e2eを動かす.mjs が流し、材料の欄で、次の 4 つのどれかを決める
--   手順の条件の葉: 材料は {条件, 値の型, 値の字, 当たり, 在, 同じ, 条件の字} のうち、条件に要る欄。結果は 成り立つ。知らない条件は 条件の文 に出す
--   消す先と張る先の合否: 材料は {型, 先, 絶対, 親が空}。外れは 文 に 1 つ出す
--   「読む」の JSON を読めないとき: 材料は {解析に失敗, 止め方(表の「読めないとき」)}。止めるときの止め方を 止め に出す(止めないときは null)
--   「テストを動かす」の report.json がこの実行で新しく書かれたか: 材料は {新しさ, 前, 後}。前と後は、実行の前後の更新時刻(ナノ秒の整数の字。ファイルがないときは null)。結果は 新しい
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE VIEW 出す物(名前, 中身) AS
WITH 材(型, 先, 絶対, 親が空) AS (SELECT 中身 ->> '$."型"', 中身 ->> '$."先"', 中身 ->> '$."絶対"', 中身 ->> '$."親が空"' FROM ファイル WHERE 名前 = '材料')
SELECT '文', json_quote(CASE
  WHEN 型 <> 'string' OR 先 = '' OR 先 = '.' OR instr(先, '{{') > 0 OR 絶対 OR instr('/' || replace(先, '\', '/') || '/', '/../') > 0 THEN '消す先が、表に字で書いた相対パスでない: ' || 先
  WHEN 親が空 THEN '消す先の親が空' END) FROM 材
UNION ALL SELECT '止め', iif(中身 ->> '$."解析に失敗"', 中身 -> '$."止め方"', 'null') FROM ファイル WHERE 名前 = '材料'
UNION ALL SELECT '新しい', iif(中身 ->> '$."後"' IS NOT NULL AND (中身 ->> '$."前"' IS NULL OR CAST(中身 ->> '$."後"' AS INTEGER) > CAST(中身 ->> '$."前"' AS INTEGER)), 'true', 'false') FROM ファイル WHERE 名前 = '材料'
UNION ALL SELECT '条件の文', json_quote(iif(中身 ->> '$."条件"' = '知らない', '知らない条件 ' || (中身 ->> '$."条件の字"'), NULL)) FROM ファイル WHERE 名前 = '材料'
UNION ALL SELECT '成り立つ', CASE 中身 ->> '$."条件"'
  WHEN '字' THEN iif(中身 ->> '$."値の型"' = 'string', 'true', 'false')
  WHEN '空' THEN iif(中身 ->> '$."値の型"' IN ('undefined', 'null') OR ifnull(中身 ->> '$."値の型"' = 'string' AND 中身 ->> '$."値の字"' = '', 0), 'true', 'false')
  WHEN '値' THEN iif(中身 ->> '$."値の型"' IN ('undefined', 'null')
    OR ifnull(中身 ->> '$."値の型"' = 'string' AND 中身 ->> '$."値の字"' = '', 0)
    OR ifnull(中身 ->> '$."値の型"' = 'boolean' AND 中身 ->> '$."値の字"' = 'false', 0)
    OR ifnull(中身 ->> '$."値の型"' IN ('number', 'bigint') AND 中身 ->> '$."値の字"' IN ('0', 'NaN'), 0), 'false', 'true')
  WHEN '合う' THEN iif(中身 ->> '$."値の型"' NOT IN ('undefined', 'null') AND NOT ifnull(中身 ->> '$."値の型"' = 'string' AND 中身 ->> '$."値の字"' = '', 0) AND 中身 ->> '$."当たり"', 'true', 'false')
  WHEN 'ある' THEN iif(中身 ->> '$."在"', 'true', 'false')
  WHEN 'ない' THEN iif(中身 ->> '$."在"', 'false', 'true')
  WHEN '等しい' THEN iif(中身 ->> '$."同じ"', 'true', 'false')
  ELSE 'null' END FROM ファイル WHERE 名前 = '材料';
