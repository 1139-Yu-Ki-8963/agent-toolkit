-- spec.db の表が、書き出しを決めた表だけかを決める。台帳の部品.mjs の dumpLedgerSql が、入力 表(中身 = { 知る: 書き出しを決めた表の名前, 表: DB の表の名前(作った順) })を渡す。表の名前は、NUL と片方だけのサロゲートが SQL で変わらないように、JSON の字の中身の書き方で渡す。場所は、はじめの知らない表の番号(0 から)
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT t.key, 'spec.db に、書き出しを決めていない表 ' || t.value || ' がある', 'この spec.db を作ったスキルの版に合わせてから、もう一度実行する', 1
    FROM ファイル f, json_each(f.中身, '$."表"') t
    WHERE f.名前 = '表' AND t.value NOT IN (SELECT k.value FROM ファイル g, json_each(g.中身, '$."知る"') k WHERE g.名前 = '表')
    ORDER BY t.key LIMIT 1;
