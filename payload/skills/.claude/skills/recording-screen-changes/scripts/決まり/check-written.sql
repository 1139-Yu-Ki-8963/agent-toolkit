-- 画面の記録.mjs の record-screens が書いた 出力.json と、前の記録.json か 結果.json とレポートがあり、形のファイルに合うかを確かめて、後の step が使う値を出す
-- 引数: 一時:=<一時フォルダ>
-- 終了コード: 0 は合う。2 は引数の誤り。5 はファイルがないか、形に合わない
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 引数 AS SELECT (SELECT 値 FROM 値 WHERE 名前='一時') AS 一時, (SELECT 値 FROM 値 WHERE 名前='スキルのフォルダ') AS 根;
CREATE VIEW 出力元 AS SELECT 道, 読み解く(全文(道)) AS j FROM (SELECT 道(一時, '出力.json') AS 道 FROM 引数 WHERE COALESCE(一時,'')<>'');
CREATE VIEW 値の組 AS SELECT j->>'$.アプリのリポジトリ' AS アプリ, j->>'$.証跡のフォルダ' AS 証跡, j->>'$.後のフォルダ' AS 後 FROM 出力元 WHERE j IS NOT NULL;
-- 順に確かめる形(順, 形の名前, ファイル)
CREATE VIEW 確かめる形 AS
  SELECT 1 AS 順, '出力' AS 形, 道 AS 道 FROM 出力元
  UNION ALL SELECT 2, '結果', 道(後, '結果.json') FROM 値の組 WHERE COALESCE(後,'')<>''
  UNION ALL SELECT 4, '前の記録', 道(証跡, '前の記録.json') FROM 値の組 WHERE COALESCE(後,'')='';
CREATE VIEW 外れ AS SELECT 順, 道, 形の外れ(道(根, 'references/' || 形 || '.schema.json'), 道) AS r FROM 確かめる形, 引数;
CREATE VIEW 問題順 AS
  SELECT 0 AS 順, '引数' AS 場所, '引数の一時フォルダがない' AS 理由, 'node ../共通/scripts/shared/書き出す.mjs 決まり/check-written.sql 一時:="<一時フォルダ>" の形で実行する' AS 直し方, 2 AS 終了 FROM 引数 WHERE COALESCE(一時,'')=''
  UNION ALL SELECT 0.5, 道, '出力の値(' || 道 || ')を読めない', 道 || ' があり、JSON として正しいかを確かめてから、もう一度実行する', 5 FROM 出力元 WHERE j IS NULL
  UNION ALL SELECT 順, 道, 道 || ' が形に合わない(' || (SELECT group_concat(value, '、' ORDER BY key) FROM json_each(r, '$.lines')) || ')', 道 || ' の外れの欄を直してから、もう一度実行する', 5 FROM 外れ WHERE r->>'$.code'<>0 AND EXISTS(SELECT 1 FROM 出力元 WHERE j IS NOT NULL)
  UNION ALL SELECT 3, 'レポート', 'レポートがない', 'step 3-1 からやり直す', 5 FROM 値の組 WHERE COALESCE(後,'')<>'' AND NOT 在るか(道(後, '作業の前後のレポート.html'));
CREATE VIEW 問題 AS SELECT 場所, 理由, 直し方, 終了 FROM 問題順 ORDER BY 順;
CREATE VIEW 出す物 AS SELECT '表示' AS 名前, json_array(CAST(json_object('アプリのリポジトリ', アプリ, '証跡のフォルダ', 証跡, '後のフォルダ', COALESCE(後, 証跡 || '/後なし')) AS TEXT) || '') AS 中身 FROM 値の組;
