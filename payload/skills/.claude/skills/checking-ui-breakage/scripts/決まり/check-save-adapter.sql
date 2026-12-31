-- save-adapter.mjs が、一時フォルダの記入を読めないときと、書く先に中身の違うものがあるときに止める決まり
-- 入力は次のどれか: 値 読めない(記入を読めなかったとき)。差し込み口({型(adapter-notes.json の hooks が「配列」か「ほか」)})。上書き({answer(ないときは空の字), preview(project-parts.mjs record-preview の出力), 組(写すファイルごとの なし、同じ、違う)})。
-- 理由の {0}、{1} は、save-adapter.mjs がパスと訳の字に替える
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '一時フォルダ', '{0} を読めない({1})。', 'OS の一時フォルダを読めるかを確かめてから、もう一度実行する。', 2 FROM 値 WHERE 名前 = '読めない'
  -- 答えがないまま、中身の違うファイルか準備情報の記録があるときは、何も書かずに止める
  UNION ALL SELECT '書く先', '**上書きするアダプタと記録と準備情報**', '', 4 FROM 上書き WHERE 中身 ->> '$.answer' = '' AND (EXISTS (SELECT 1 FROM json_each(中身, '$."組"') WHERE value = '違う') OR substr(中身 ->> '$.preview', 1, 3) = '違う:');
CREATE VIEW 上書き AS SELECT 中身 FROM ファイル WHERE 名前 = '上書き';
-- 行は、止めるときに見出しに続ける行の [組の番号(準備情報の行は null), 文]
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '記録が違う', iif(EXISTS (SELECT 1 FROM 上書き WHERE substr(中身 ->> '$.preview', 1, 3) = '違う:'), 'true', 'false')
  -- hooks が配列でないときは、ない扱いにして先へ進む
  UNION ALL SELECT '差し込み口を読む', iif(EXISTS (SELECT 1 FROM ファイル WHERE 名前 = '差し込み口' AND 中身 ->> '$."型"' = '配列'), 'true', 'false')
  UNION ALL SELECT '行', json_group_array(json_array(k, t) ORDER BY n) FROM (
    SELECT p.key AS n, p.key AS k, '- {0}: 中身が違う' AS t FROM 上書き, json_each(中身, '$."組"') p WHERE p.value = '違う'
    UNION ALL SELECT 1000, NULL, '- {0}: 欄「プロジェクトが持つ部品」の screens/{1}/adapter.ts の件を追加するか直し、項目の「識別」と「番号」と、空の字の値を補う' FROM 上書き WHERE substr(中身 ->> '$.preview', 1, 3) = '違う:');
