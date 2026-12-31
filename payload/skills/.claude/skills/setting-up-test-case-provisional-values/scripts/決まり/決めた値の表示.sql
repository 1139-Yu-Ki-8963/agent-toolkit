-- 決めた値の一覧から、決めた仮と今は決めない仮を、仮の番号の順の塊にして出す(step 6-2)。入力は 一覧(決めた値の一覧.json。--形 で確かめる)
-- 案内: {"名": ["一覧"], "読めない": "外れた箇所のファイルを作った step を、もう一度実行する", "形": "外れた箇所のファイルを作った step を、もう一度実行する"}
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '引数が 1 個でない。', 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" 決まり/決めた値の表示.sql --形 一覧=../references/決めた値の一覧.schema.json 一覧="<決めた値の一覧.json>" の形で、もう一度実行する。', 2
  WHERE NOT EXISTS (SELECT 1 FROM 値 WHERE 名前 = '一覧のパス') OR EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り');
CREATE VIEW 塊 AS
  SELECT v.value ->> '仮の番号' AS n, '**仮-' || (v.value ->> '仮の番号') || '**' || char(10)
    || CASE WHEN json_type(v.value, '$."前の値"') IS NULL THEN '- 値: ' || (v.value ->> '決めた値') ELSE '- 前の値: ' || (v.value ->> '前の値') || char(10) || '- 新しい値: ' || (v.value ->> '決めた値') END
    || char(10) || '- 決めた人: ' || (v.value ->> '決めた人') || char(10) || '- 決めた日: ' || (v.value ->> '決めた日') || char(10) || '- 由来: ' || (v.value ->> '由来') AS 字
  FROM ファイル f, json_each(f.中身, '$."決めた値"') v WHERE f.名前 = '一覧'
  UNION ALL SELECT v.value, '**仮-' || v.value || '**' || char(10) || '- 値: 今は決めない' FROM ファイル f, json_each(f.中身, '$."今は決めない"') v WHERE f.名前 = '一覧';
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', json_array(ifnull((SELECT group_concat(字, char(10, 10) ORDER BY n) FROM 塊), '決めた仮も、今は決めない仮もありません。'));
