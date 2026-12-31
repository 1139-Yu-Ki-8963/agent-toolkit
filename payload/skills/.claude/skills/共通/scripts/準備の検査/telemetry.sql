-- telemetry: 保存した利用データの送信の設定が止めた状態で、e2e の telemetry の出力が Status: disabled を持つ
-- 事実: 準備の検査/telemetryの事実.mjs
-- 先に: 前.sql
-- 後に: 後.sql
CREATE VIEW 確かめ AS SELECT 'telemetry' AS 名, 'lib/run-e2e.mjs と .config/e2e/telemetry.json を、利用データの送信を止める形に直す' AS 直し方;
INSERT INTO 読む(道) VALUES ('.config/e2e/telemetry.json');
INSERT INTO 外れ SELECT '.config/e2e/telemetry.json の enabled が false でない' FROM 読む WHERE json_type(j, '$.enabled') IS NOT 'false';
INSERT INTO 外れ SELECT 'e2e の telemetry の出力が「Status: disabled」を持たない' FROM ファイル WHERE 名前 = '実行' AND NOT (中身 ->> '$."終了"' IS 0 AND instr(中身 ->> '$."出力"', 'Status: disabled') > 0);
