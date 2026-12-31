-- read-target.js が、準備の一式に足りない部品を挙げる決まり。足りない部品は中止にせず、出す物の「足りない」(文の配列)で返す
-- 入力: 値 一式(フォルダの絶対パス)と 設定(e2e.config.ts の絶対パス)、置き場(形ごとの run、info、auth、data、users の相対パス。users は前の形では null)
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 置き場 AS SELECT k.key AS 種, k.value AS f, つなぐ((SELECT 値 FROM 値 WHERE 名前 = '一式'), k.value) AS p FROM ファイル, json_each(中身) k WHERE 名前 = '置き場' AND k.type = 'text';
CREATE VIEW 足りない(順, 文) AS
  SELECT 1, '設定のファイル(e2e.config.ts の defineConfig)' FROM 値 WHERE 名前 = '設定' AND NOT regexp('\bdefineConfig\s*\(', 全文(値))
  UNION ALL SELECT 2, 'e2e を呼ぶスクリプト(' || f || ')' FROM 置き場 WHERE 種 = 'run' AND NOT ファイルか(p)
  UNION ALL SELECT 3, '準備情報(' || f || ' の `データ.db`)' FROM (SELECT f, 読み解く(全文(p)) AS j FROM 置き場 WHERE 種 = 'info') WHERE json_type(j, '$.categories."データ".db.kind.value') IS NOT 'text' OR 刈る(j ->> '$.categories."データ".db.kind.value') IN ('', 'なし')
  UNION ALL SELECT 4, 'ログインの状態を保存する setup(' || f || ' の session.save)' FROM 置き場 WHERE 種 = 'auth' AND NOT regexp('session\.save\(', 全文(p))
  UNION ALL SELECT 5, '利用者を役割で引く部品(' || f || ' の userFor)' FROM 置き場 WHERE 種 = 'users' AND NOT regexp('\buserFor\b', 全文(p))
  UNION ALL SELECT 6, '汎用の DB の操作の 6 つの関数(' || f || ' の insertRows、selectRows、countWhere、listColumns、updateRows、deleteRows)' FROM 置き場 WHERE 種 = 'data' AND EXISTS (SELECT 1 FROM json_each('["insertRows","selectRows","countWhere","listColumns","updateRows","deleteRows"]') o WHERE NOT regexp('export\s+(async\s+)?function\s+' || o.value || '\s*\(', 全文(p)));
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 1 WHERE 0;
CREATE VIEW 出す物(名前, 中身) AS SELECT '足りない', (SELECT json_group_array(文 ORDER BY 順) FROM 足りない);
