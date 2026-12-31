-- 先に: 置き場の共通.sql
-- シナリオの JSON の欄「確定した置き場」を、読む設計書の見出しの単位の行の範囲にして出す(step 2-3)。何も書かない
-- 入力は 元=<シナリオの JSON のパス> 作業:=<作業フォルダ> [種類:=<業務の資料|詳細設計>]。終了は 0、1(ファイルか見出しがない置き場がある)、2(引数、置き場を読めない)
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW v AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '元のパス') AS src, (SELECT 値 FROM 値 WHERE 名前 = '作業' AND 値 <> '') AS root,
  (SELECT 値 FROM 値 WHERE 名前 = '種類') AS 種類, (SELECT 中身 -> '$."確定した置き場"' FROM ファイル WHERE 名前 = '元' AND json_type(中身, '$."確定した置き場"') = 'array') AS 場所;
INSERT INTO 置き場元 SELECT 場所, root, 種類 FROM v;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 終了 FROM (
  SELECT 1 AS 順, '引数' AS 場所, '引数が 元=<シナリオの JSON のパス> 作業:=<作業フォルダ> [種類:=業務の資料|詳細設計] の形でない' AS 理由, '引数をこの形にそろえて、もう一度実行する' AS 直し方, 2 AS 終了 FROM v
    WHERE src IS NULL OR root IS NULL OR 種類 NOT IN ('業務の資料', '詳細設計') OR EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り')
  UNION ALL SELECT 2, src, src || ' から欄「確定した置き場」を読めない', 'シナリオを作り直してから、もう一度実行する', 2 FROM v WHERE 場所 IS NULL
  UNION ALL SELECT 3, src, '確定した置き場が、今の資料と合わない' || char(10) || (SELECT group_concat(文, char(10) ORDER BY 順) FROM 置き場の外れ), 'シナリオを作り直してから、もう一度実行する', 1 FROM v WHERE EXISTS (SELECT 1 FROM 置き場の外れ)) ORDER BY 順;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '表示', json_array(json((SELECT json_group_array(json(json_patch(json_object('情報', json(情報)), json_object('種類', 種類, 'ファイル', ファイル, '見出し', 見出し, '行の範囲', 行の範囲))) ORDER BY 順) FROM 見出しの結果)));
