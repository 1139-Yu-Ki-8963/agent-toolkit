-- make-sample.mjs が流した 直しを書く.mjs の終了コードから、見本を書くかと、書かないときの終了コードを決める。値「終了コード」は終了コードの字
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 1 WHERE 0;
CREATE VIEW 出す物(名前, 中身) AS SELECT '答え', json_object('書く', json(iif(値 = '0', 'true', 'false')), '終了', 1) FROM 値 WHERE 名前 = '終了コード';
