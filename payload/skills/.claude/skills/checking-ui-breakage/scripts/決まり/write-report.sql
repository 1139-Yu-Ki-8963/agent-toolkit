-- write-report.js の合否。入力は 件(中身)1 つで、欄「種」で分ける。出す物の 答え が結果
--   読み({道, 誤り}): confirmed-input.json を読めないときは、問題の行(理由、直し方、終了 2)を出す
--   比べの失敗({道, 元, 誤り}): 書く中身(元)と書く先(道)を比べられない(compare.json が JSON でないときも含む)ときは、問題の行(終了 2)を出す
--   比べ({道, ある, ファイル, 同じ}): 書く先がファイルでなければ理由、ほかは結果(なし、同じ、違う)
--   書く({結果: [{to, result}]}): 違うファイルがあれば終了 4 で上書きするファイルの行、ほかは終了 0 で、行と、写すか
CREATE TABLE 要る入力 AS SELECT '件' AS 名前;
CREATE TABLE 件 AS SELECT 中身 AS j, 中身 ->> '$."種"' AS 種 FROM ファイル WHERE 名前 = '件';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT 種, (j ->> '$."道"') || ' を読めない(' || (j ->> '$."誤り"') || ')。', 'OS の一時フォルダを読めるかを確かめてから、もう一度実行する。', 2 FROM 件 WHERE 種 = '読み'
  UNION ALL SELECT 種, (j ->> '$."道"') || ' と ' || (j ->> '$."元"') || ' を比べられない(' || (j ->> '$."誤り"') || ')。', '標準エラーの理由を確かめ、そのファイルの権限を確かめてから、もう一度実行する。', 2 FROM 件 WHERE 種 = '比べの失敗';
CREATE TABLE 結 AS SELECT x.key AS k, x.value ->> 'to' AS 先, x.value ->> 'result' AS 結果 FROM 件, json_each(j, '$."結果"') x WHERE 種 = '書く';
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '答え', json_object('理由', iif(j ->> '$."ある"' AND NOT j ->> '$."ファイル"', '書く先がファイルでない: ' || (j ->> '$."道"'), NULL),
      '結果', CASE WHEN NOT j ->> '$."ある"' THEN 'なし' WHEN j ->> '$."同じ"' THEN '同じ' ELSE '違う' END) FROM 件 WHERE 種 = '比べ'
  UNION ALL SELECT '答え', iif(EXISTS (SELECT 1 FROM 結 WHERE 結果 = '違う'),
      json_object('終了', 4, '行', json((SELECT json_group_array(json_object('行', '上書きするファイル: ' || 先, '写す', json('false')) ORDER BY k) FROM 結 WHERE 結果 = '違う'))),
      json_object('終了', 0, '行', json((SELECT json_group_array(json_object('行', iif(結果 = '同じ', '変更なし: ', '書いた: ') || 先, '写す', json(iif(結果 = '同じ', 'false', 'true'))) ORDER BY k) FROM 結)))) FROM 件 WHERE 種 = '書く';
