-- 画面の記録.mjs の record-screens が受け取る依頼の JSON の、値の決まりを確かめる。はじめの外れの 1 件を、画面の記録.mjs が中止の理由にする
-- 引数: 依頼=<依頼の JSON のパス>(アプリのリポジトリは、--repo のフォルダで補ったあとの値)
--       区切り:=<道の区切りの字>(Windows の絶対パスを見分けるため)
-- 終了コード: 0 は合う。2 は、依頼の JSON の値が決まりに合わない
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('依頼'), ('区切り');
CREATE VIEW 元 AS SELECT 中身 AS j, CASE WHEN json_type(中身, '$.動作')='text' THEN 中身->>'$.動作' END AS 動作 FROM ファイル WHERE 名前='依頼';
-- 欄の道が決まっている字の欄。良い は、空白でない字を持つとき 1
CREATE VIEW 字の欄 AS SELECT k.value AS 欄, json_type(j, k.value) AS 型, json_type(j, k.value) IS 'text' AND NOT 空か(j->>k.value) AS 良い, substr(j->>k.value, 1, 1)='/' OR ((SELECT 値 FROM 値 WHERE 名前='区切り')='\' AND (j->>k.value) REGEXP '^(?:[A-Za-z]:)?[\\/]') AS 絶対
  FROM 元, json_each('["$.アプリのリポジトリ","$.証跡のフォルダ"]') k;
CREATE VIEW 画面の行 AS SELECT s.key AS n, CASE WHEN s.type='object' THEN s.value ELSE '{}' END AS v FROM 元, json_each(j, '$.画面') s WHERE json_type(j, '$.画面')='array';
-- 修正は、文か、番号とファイルを持つ形({"番号","文","ファイル"})のどちらか
CREATE VIEW 修正の行 AS
  SELECT '修正の一覧' AS 欄, f.type AS 型, f.value AS v FROM 元, json_each(j, '$.修正の一覧') m, json_each(CASE WHEN m.type='object' THEN m.value ELSE '{}' END, '$.修正') f
  UNION ALL SELECT '画面が決まらない修正', f.type, f.value FROM 元, json_each(j, '$.画面が決まらない修正') f;
CREATE VIEW 悪い修正 AS SELECT 欄 FROM 修正の行 WHERE CASE 型
  WHEN 'text' THEN 空か(v)
  WHEN 'object' THEN NOT (ifnull(json_type(v, '$.番号'), '') IN ('integer', 'real') AND v->>'$.番号' > 0 AND round(v->>'$.番号') = v->>'$.番号'
    AND json_type(v, '$.文') IS 'text' AND NOT 空か(v->>'$.文') AND json_type(v, '$.ファイル') IS 'array'
    AND NOT EXISTS (SELECT 1 FROM json_each(v, '$.ファイル') x WHERE x.type<>'text' OR 空か(x.value)))
  ELSE 1 END;
CREATE VIEW 外れ(順, 小順, 種, 文) AS
  SELECT 1, 0, 0, '動作は「前」か「後」' FROM 元 WHERE ifnull(動作, '') NOT IN ('前', '後')
  UNION ALL SELECT 2, 0, 0, 'アプリのリポジトリは絶対パス' FROM 元, 字の欄 WHERE 動作='前' AND 欄='$.アプリのリポジトリ' AND NOT (良い AND 絶対)
  UNION ALL SELECT 3, 0, 0, '画面は 1 件以上の配列' FROM 元 WHERE 動作='前' AND NOT EXISTS (SELECT 1 FROM 画面の行)
  UNION ALL SELECT 4, n, 1, '画面のパスは / で始まるアプリの中のパス' FROM 元, 画面の行 WHERE 動作='前' AND NOT (json_type(v, '$.パス') IS 'text' AND substr(v->>'$.パス', 1, 1)='/' AND substr(v->>'$.パス', 1, 2)<>'//')
  UNION ALL SELECT 4, n, 2, '画面のパス ' || (v->>'$.パス') || ' が 2 回ある' FROM 元, 画面の行 a WHERE 動作='前' AND EXISTS (SELECT 1 FROM 画面の行 b WHERE b.n<a.n AND b.v->>'$.パス' = a.v->>'$.パス')
  UNION ALL SELECT 4, n, 3, '利用者の候補は文字列の配列' FROM 元, 画面の行 WHERE 動作='前' AND json_type(v, '$.利用者の候補') IS NOT NULL
    AND (json_type(v, '$.利用者の候補')<>'array' OR EXISTS (SELECT 1 FROM json_each(v, '$.利用者の候補') x WHERE x.type<>'text' OR 空か(x.value)))
  UNION ALL SELECT 5, 0, 0, '証跡のフォルダは絶対パス' FROM 元, 字の欄 WHERE 動作='後' AND 欄='$.証跡のフォルダ' AND 型 IS NOT NULL AND NOT (良い AND 絶対)
  UNION ALL SELECT 6, 0, 0, '修正の一覧は {"パス","修正":[文か {"番号","文","ファイル"}]} の配列' FROM 元 WHERE 動作='後' AND json_type(j, '$.修正の一覧') IS NOT NULL
    AND (json_type(j, '$.修正の一覧')<>'array' OR EXISTS (SELECT 1 FROM 悪い修正 WHERE 欄='修正の一覧')
      OR EXISTS (SELECT 1 FROM json_each(j, '$.修正の一覧') m WHERE CASE m.type WHEN 'object' THEN json_type(m.value, '$.パス') IS NOT 'text' OR 空か(m.value->>'$.パス') OR json_type(m.value, '$.修正') IS NOT 'array' ELSE 1 END))
  UNION ALL SELECT 7, 0, 0, '画面が決まらない修正は、文か {"番号","文","ファイル"} の配列' FROM 元 WHERE 動作='後' AND json_type(j, '$.画面が決まらない修正') IS NOT NULL
    AND (json_type(j, '$.画面が決まらない修正')<>'array' OR EXISTS (SELECT 1 FROM 悪い修正 WHERE 欄='画面が決まらない修正'));
CREATE VIEW 問題 AS SELECT '依頼の JSON' AS 場所, '依頼の JSON の形が違う(' || 文 || ')' AS 理由, '依頼の JSON を直してから、もう一度実行する' AS 直し方, 2 AS 終了 FROM 外れ ORDER BY 順, 小順, 種;
