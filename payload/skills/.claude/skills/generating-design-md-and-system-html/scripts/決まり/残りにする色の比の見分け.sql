-- 目的: 検査の指摘 1 件ごとに、直すか、残りにするか、何もしないかと、残りの文を決める。最後に、残りの全部の文と終了コード(残りがあれば 5)を決める。fix-draft.mjs の fix が渡す
-- 追加でない(既にある)部品の色の比の指摘は、決めた値を指す部品の分を承認の材料に並べるので、残りにしない
-- 入力: 材料(中身の欄「種」は error、contrast、violation、終わり。ほかの欄は、種ごとの事実)
-- 出す物: 判定。終わり以外は {扱い, 残り(残りの文)}、終わりは {残り(文の配列), 終了}
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('材料');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE VIEW 元(d, 種) AS SELECT 中身, 中身 ->> '$."種"' FROM ファイル WHERE 名前 = '材料';
CREATE VIEW 扱い(扱い, 残り) AS
  SELECT iif(json_type(d, '$."規則"') IS 'text' AND d ->> '$."規則"' = 'broken-ref' AND d ->> '$."参照あり"' AND d ->> '$."部品あり"' AND NOT d ->> '$."既存"' AND d ->> '$."消す行あり"', '直す', '残り'),
    (d ->> '$."規則の字"') || ' ' || (d ->> '$."場所の字"') || ' ' || (d ->> '$."文"') FROM 元 WHERE 種 = 'error'
  UNION ALL SELECT CASE WHEN NOT d ->> '$."部品あり"' THEN '残り'
      WHEN d ->> '$."既存"' THEN iif(EXISTS (SELECT 1 FROM json_each(d, '$."決めた"') e WHERE e.type = 'text' AND e.value = d ->> '$."場所の字"'), '何もしない', '残り')
      WHEN NOT d ->> '$."背景あり"' OR NOT d ->> '$."文字あり"' THEN '残り' ELSE '直す' END,
    'contrast-ratio ' || (d ->> '$."場所の字"') || iif(d ->> '$."部品あり"', ' ' || (d ->> '$."文"'), '') FROM 元 WHERE 種 = 'contrast'
  UNION ALL SELECT CASE WHEN json_type(d, '$."種類"') IS 'text' AND d ->> '$."種類"' = '既にあるトークンの値が変わった' AND d ->> '$."旧あり"' AND NOT d ->> '$."決めた"' THEN '戻す'
      WHEN json_type(d, '$."種類"') IS 'text' AND d ->> '$."種類"' = '既にあるトークンと同じ値の新しい名前' AND d ->> '$."同じ値の名前あり"' THEN 'まとめる' ELSE '残り' END,
    (d ->> '$."種類の字"') || ' ' || (d ->> '$."場所の字"') FROM 元 WHERE 種 = 'violation';
CREATE VIEW 全部(順, k, 文) AS
  SELECT 0, e.key, e.value FROM 元, json_each(d, '$."残り"') e WHERE 種 = '終わり'
  UNION ALL SELECT 1, e.key, 'missing ' || (e.value ->> '$."行"') || ' ' || (e.value ->> '$."文"') FROM 元, json_each(d, '$."missing"') e WHERE 種 = '終わり'
  UNION ALL SELECT 2, e.key, 'unreflected ' || e.value FROM 元, json_each(d, '$."unreflected"') e WHERE 種 = '終わり';
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '判定', json_object('扱い', 扱い, '残り', 残り) FROM 扱い
  UNION ALL SELECT '判定', json_object('残り', json((SELECT json_group_array(文 ORDER BY 順, k) FROM 全部)), '終了', iif(EXISTS (SELECT 1 FROM 全部), 5, 0)) FROM 元 WHERE 種 = '終わり';
