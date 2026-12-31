-- 目的: 実行者が一時フォルダに書いた記録の節 1 つを記録の形で確かめて、記録へ書く。工程を受け取るスキルは cases/<工程>/記録.json の欄「節」の末尾に追加し(末尾が同じ節なら書かない)、受け取らないスキルは info/記録.json を {工程: なし, 節: [節]} にする(同じ中身なら書かない)
-- 引数: node ../共通/scripts/shared/書き出す.mjs 決まり/write-record.sql 節="<記録の節のパス>" フォルダ:="<e2e のフォルダ>" [工程:=<工程>]
-- 書くもの: 記録のファイル。標準出力に「同じ: <パス>」「違う: <パス>」「ない: <パス>」の 1 行
-- 終了コード: 0 は書いたか、同じで書かなかった。1 は節か今の記録が記録の形に合わない。2 は呼び出しの誤りか、読めないか書けない
-- 先に: 記録の入力.sql
-- 先に: ../shared/記録.sql
DROP VIEW 問題;
DROP VIEW 出す物;
DROP TABLE 要る入力;
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 引 AS SELECT
  (SELECT 値 FROM 値 WHERE 名前 = '節のパス') AS 節のパス, (SELECT 値 FROM 値 WHERE 名前 = 'フォルダ') AS dir, (SELECT 値 FROM 値 WHERE 名前 = '工程') AS stage,
  ifnull((SELECT json_extract(読み解く(全文(s.値 || '/assets/共通のスクリプトの値.json')), '$."工程と元のJSONを受け取る"') FROM 値 s WHERE s.名前 = 'スキルのフォルダ'), 0) AS 工程あり;
CREATE VIEW 先の道 AS SELECT *, rtrim(dir, '/') || CASE WHEN 工程あり THEN '/cases/' || stage || '/記録.json' ELSE '/info/記録.json' END AS 先 FROM 引;
CREATE VIEW 今の AS SELECT *, 在るか(先) AS ある, 全文(先) AS t FROM 先の道;
CREATE VIEW 足す AS SELECT json(中身) AS s FROM ファイル WHERE 名前 = '節';
CREATE VIEW 状態 AS SELECT *, CASE WHEN NOT ある THEN 'ない' WHEN 工程あり THEN CASE WHEN (SELECT json(j.value) FROM json_each(t, '$."節"') j ORDER BY j.key DESC LIMIT 1) IS (SELECT s FROM 足す) THEN '同じ' ELSE '違う' END
    WHEN t = (SELECT 中身 FROM 書く中身) THEN '同じ' ELSE '違う' END AS 状 FROM 今の;
CREATE VIEW 書く中身 AS SELECT json_pretty(json_object('工程', 'なし', '節', json_array(json(s))), '  ') || char(10) AS 中身 FROM 足す;
-- 足す節の番号(確かめる記録の最後)。これより前の番号の外れは、今の記録のもの
CREATE VIEW 末 AS SELECT ifnull(json_array_length(中身, '$."節"'), 0) - 1 AS n FROM ファイル WHERE 名前 = '元';
CREATE VIEW 節の外れ AS SELECT CASE WHEN (SELECT 工程あり FROM 引) AND 文 GLOB '節[[]*' THEN substr(文, instr(文, '.') + 1) ELSE 文 END AS 文, s, a, b, c, e FROM 外れ, 末 WHERE s = n;
CREATE VIEW 前の外れ AS SELECT 文, s, a, b, c, e FROM 外れ, 末 WHERE s < n OR n < 0;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT 場所, 理由, 直し方, 終了 FROM (
  SELECT 1 AS o, '引数' AS 場所, '決まり/write-record.sql の引数が足りないか多い' AS 理由, CASE WHEN 工程あり THEN '"<記録の節のパス>" "<e2e のフォルダ>" <工程> を渡して、もう一度実行する。' ELSE '"<記録の節のファイルのパス>" "<e2e のフォルダ>" を渡して、もう一度実行する。' END AS 直し方, 2 AS 終了 FROM 引
    WHERE ifnull(節のパス, '') = '' OR ifnull(dir, '') = '' OR EXISTS(SELECT 1 FROM 値 WHERE 名前 = '余り') OR CASE WHEN 工程あり THEN ifnull(stage, '') = '' OR stage GLOB '.*' OR instr(stage, '/') OR instr(stage, '\') ELSE stage IS NOT NULL END
  UNION ALL SELECT 2, 節のパス, 節のパス || ' を JSON として読めない(' || e.値 || ')', CASE WHEN 工程あり THEN 'references/記録と準備の検査.md の章「記録の雛形」の形の節 1 つの JSON を一時フォルダに書いてから、もう一度実行する。' ELSE '記録の節の JSON を一時フォルダに書いてから、もう一度実行する。' END, 2 FROM 引, 値 e WHERE e.名前 = '節の誤り'
  UNION ALL SELECT 3, '節', (SELECT group_concat(CASE WHEN 工程あり THEN '記録の節の形の外: ' || 文 ELSE '記録の節が記録の形に合わない: ' || 文 || '。references/記録と準備の検査.md の章「記録の雛形」の形で書き直す。' END, char(10)) FROM (SELECT * FROM 節の外れ ORDER BY s, a, b, c, e)) || CASE WHEN 工程あり THEN char(10) || 'references/記録と準備の検査.md の章「記録の雛形」の形で節を書き直す。' ELSE '' END, NULL, 1 FROM 引 WHERE EXISTS(SELECT 1 FROM 節の外れ)
  UNION ALL SELECT 4, 先, 先 || ' を JSON として読めない', 先 || ' を直すか別の場所に写してから、もう一度依頼する。', 2 FROM 今の WHERE 工程あり AND ある AND ifnull(json_valid(t), 0) = 0
  UNION ALL SELECT 4, 先, 先 || ' を読めない', 先 || ' の読み取りの権限を確かめてから、もう一度依頼する。', 2 FROM 今の WHERE NOT 工程あり AND ある AND t IS NULL
  UNION ALL SELECT 5, 先, ifnull((SELECT group_concat('今の記録.json の形の外: ' || 文, char(10)) || char(10) FROM (SELECT * FROM 前の外れ ORDER BY s, a, b, c, e)), '') || 先 || ' が記録の形に合わない。' || 先 || ' を直すか別の場所に写してから、もう一度依頼する。', NULL, 1 FROM 今の
    WHERE 工程あり AND ある AND (EXISTS(SELECT 1 FROM 前の外れ) OR json_extract(t, '$."工程"') IS NOT stage OR (SELECT count(*) FROM json_each(t) WHERE key NOT IN ('工程', '節')) > 0)
  ) ORDER BY o;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', json_array(json_object('先', 先, '中身', CASE WHEN 工程あり THEN json_pretty(CASE WHEN ある THEN json_insert(t, '$."節"[#]', json((SELECT s FROM 足す))) ELSE json_object('工程', stage, '節', json_array(json((SELECT s FROM 足す)))) END, '  ') || char(10) ELSE (SELECT 中身 FROM 書く中身) END)) FROM 状態 WHERE 状 <> '同じ'
  UNION ALL SELECT '表示', json_array(状 || ': ' || 先) FROM 状態
  UNION ALL SELECT '書けない', json_object('理由', '{先} を書けない', '次', dir || '/ に書けるかを確かめてから、もう一度依頼する。') FROM 引;
