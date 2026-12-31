-- step 8-4 の画面の定義(決まり/一覧の画面.json)の SQL。一時フォルダのパス(一時:=)を、後で呼ぶ list-report.mjs の htmlOf に渡す
CREATE VIEW 出力 AS SELECT json_object('一時', (SELECT 本文 FROM ファイル WHERE 名 = '一時')) AS json;
