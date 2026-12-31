-- 元のテストケースの JSON のバイト列が、step 3-2 で記録したハッシュと同じかを確かめる(step 7-4)。入力は 元(テストケースの JSON のパス)と 一時(一時フォルダのパス)
CREATE TABLE 要る入力(名前 TEXT, 理由 TEXT, 直し方 TEXT);
INSERT INTO 要る入力 SELECT column1, '引数が 2 個でない。', 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/確かめる.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/元の書き換え.sql" 元:="<テストケースの JSON>" 一時:="<一時フォルダ>" の形で、もう一度実行する。' FROM (VALUES ('元'), ('一時'));
CREATE VIEW 引数 AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '元') AS 元, (SELECT 値 FROM 値 WHERE 名前 = '一時') AS 一時;
CREATE VIEW 記録 AS SELECT rtrim(一時, '/') || '/元のハッシュ.json' AS パス, CASE WHEN json_valid(全文(つなぐ(一時, '元のハッシュ.json'))) THEN 全文(つなぐ(一時, '元のハッシュ.json')) END AS j FROM 引数;
CREATE VIEW 形に合う記録 AS SELECT j->>'元のハッシュ' AS h FROM 記録 WHERE json_type(j) = 'object' AND (SELECT count(*) FROM json_each(j) WHERE key NOT IN ('版', '元のハッシュ')) = 0
  AND json_type(j, '$."版"') = 'text' AND j->>'版' = '1' AND json_type(j, '$."元のハッシュ"') = 'text' AND (j->>'元のハッシュ') REGEXP '^[0-9a-f]{64}$';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '引数が 2 個でない。', 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/確かめる.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/元の書き換え.sql" 元:="<テストケースの JSON>" 一時:="<一時フォルダ>" の形で、もう一度実行する。', 2 FROM 引数 WHERE 元 = '' OR 一時 = ''
  UNION ALL SELECT パス, パス || ' が形のファイル 元のハッシュ.schema.json に外れる(' || CASE WHEN j IS NULL THEN '確かめる JSON を読めない' WHEN json_type(j) <> 'object' THEN '/: 値の型が object でない'
      ELSE concat_ws(' / ', (SELECT group_concat('/' || key || ': 形にない欄がある', ' / ') FROM json_each(j) WHERE key NOT IN ('版', '元のハッシュ')), CASE WHEN j->>'版' IS NOT '1' THEN '/版: 値が "1" でない' END,
        CASE WHEN json_type(j, '$."元のハッシュ"') IS NULL THEN '/元のハッシュ: 必須の欄がない' WHEN json_type(j, '$."元のハッシュ"') <> 'text' OR (j->>'元のハッシュ') NOT REGEXP '^[0-9a-f]{64}$' THEN '/元のハッシュ: 値が正規表現 ^[0-9a-f]{64}$ に合わない' END) END || ')', '外れた箇所のファイルを作った step を、もう一度実行する', 1
    FROM 記録, 引数 WHERE 元 <> '' AND 一時 <> '' AND NOT EXISTS (SELECT 1 FROM 形に合う記録)
  UNION ALL SELECT 元, '元のハッシュか ' || 元 || ' を読めない。', 'step 3-2 を実行したか、ファイルの場所を確かめてから、もう一度実行する。', 1 FROM 引数, 形に合う記録 WHERE 元 <> '' AND ハッシュ(元) IS NULL
  UNION ALL SELECT 元, '元のテストケースの JSON ' || 元 || ' が、step 3-2 のあとに変わった。', '元の JSON を step 3-2 の時点の中身に戻してから、もう一度実行する。', 1 FROM 引数, 形に合う記録 WHERE ハッシュ(元) <> h;
