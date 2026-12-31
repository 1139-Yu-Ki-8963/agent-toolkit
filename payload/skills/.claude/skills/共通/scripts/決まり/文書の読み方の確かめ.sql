-- 文書の読み方の設定の欄を確かめ、既定の値の上に置き換えた読み方を「出す物」の 読み方 に返す。値「設定の道」(理由に出すパス)、「読めない」(JSON として読めないときの理由)、ファイル「設定」、「既定」を受ける
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 原 AS SELECT 中身 AS r FROM ファイル WHERE 名前 = '設定';
CREATE TABLE 組 AS SELECT r FROM 原 WHERE json_type(r) = 'object';
CREATE TABLE 欄組(o INTEGER, 欄 TEXT, 名 TEXT, 並 TEXT);
INSERT INTO 欄組 VALUES (3, '文書のフォルダ', '["要件","基本設計","詳細設計"]', '要件、基本設計、詳細設計'), (4, 'テストのフォルダ', '["単体","結合","総合"]', '単体、結合、総合');
CREATE TABLE 外(o INTEGER, i INTEGER, m TEXT);
INSERT INTO 外 SELECT 0, 0, '全体が組でない' FROM 原 WHERE json_type(r) <> 'object';
INSERT INTO 外 SELECT 1, e.id, '欄「' || e.key || '」は、決めた欄にない' FROM 組, json_each(r) e WHERE e.key NOT IN ('版', '文書のフォルダ', 'テストのフォルダ', '見出しの深さ', '文書の番号の形');
INSERT INTO 外 SELECT 2, 0, '欄「版」が "1" でない' FROM 組 WHERE json_type(r, '$.版') IS NOT NULL AND (json_type(r, '$.版') <> 'text' OR r ->> '$.版' <> '1');
INSERT INTO 外 SELECT o, 0, '欄「' || 欄 || '」が組でない' FROM 組, 欄組 WHERE coalesce(json_type(r, '$.' || 欄), 'object') <> 'object';
INSERT INTO 外 SELECT o, e.id, CASE WHEN NOT EXISTS (SELECT 1 FROM json_each(名) WHERE value = e.key) THEN '欄「' || 欄 || '」の「' || e.key || '」は、決めた名前(' || 並 || ')にない'
    ELSE '欄「' || 欄 || '」の「' || e.key || '」が、空でない相対のフォルダの名前でない' END
  FROM 組, 欄組, json_each(r, '$.' || 欄) e WHERE json_type(r, '$.' || 欄) = 'object' AND (NOT EXISTS (SELECT 1 FROM json_each(名) WHERE value = e.key)
    OR e.type <> 'text' OR e.value = '' OR substr(e.value, 1, 1) = '/' OR regexp('(^|[\\/])\.\.([\\/]|$)', e.value));
INSERT INTO 外 SELECT 5, 0, '欄「見出しの深さ」が 1 から 6 の整数でない' FROM 組 WHERE json_type(r, '$.見出しの深さ') IS NOT NULL
  AND (json_type(r, '$.見出しの深さ') NOT IN ('integer', 'real') OR r ->> '$.見出しの深さ' <> CAST(r ->> '$.見出しの深さ' AS INTEGER) OR r ->> '$.見出しの深さ' NOT BETWEEN 1 AND 6);
INSERT INTO 外 SELECT 6, 0, '欄「文書の番号の形」が空でない文でない' FROM 組 WHERE json_type(r, '$.文書の番号の形') IS NOT NULL AND (json_type(r, '$.文書の番号の形') <> 'text' OR r ->> '$.文書の番号の形' = '');
INSERT INTO 外 SELECT 7, 0, '欄「文書の番号の形」が正規表現として読めない' FROM 組 WHERE json_type(r, '$.文書の番号の形') = 'text' AND NOT 正規表現か(r -> '$.文書の番号の形');
CREATE VIEW 道(p) AS SELECT 値 FROM 値 WHERE 名前 = '設定の道';
-- ファイル「形の外れ」は、形のファイルの外れの文の配列。渡したときは、これだけで止めるかを決める
CREATE VIEW 理(理由, 直し方) AS
  SELECT '文書の読み方の設定 ' || p || ' を JSON として読めない(' || 値 || ')', '依頼の文で文書の読み方を指定して、もう一度実行する' FROM 道, 値 WHERE 名前 = '読めない'
  UNION ALL SELECT '文書の読み方の設定 ' || p || ' が形に合わない(' || m || ')', '依頼の文で文書の読み方を指定して、もう一度実行する' FROM 道, (SELECT m FROM 外 ORDER BY o, i LIMIT 1)
  UNION ALL SELECT '文書の読み方の設定 ' || p || ' が形に合わない(' || group_concat(e.value, '、' ORDER BY e.key) || ')', '依頼の文の設定の値を直して、もう一度実行する'
    FROM 道, ファイル f, json_each(f.中身) e WHERE f.名前 = '形の外れ' GROUP BY p;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '設定', 理由, 直し方, 1 FROM 理;
CREATE VIEW 出す物(名前, 中身) AS SELECT '読み方', json_patch(d.中身, coalesce((SELECT r FROM 組), '{}')) FROM ファイル d WHERE d.名前 = '既定';
