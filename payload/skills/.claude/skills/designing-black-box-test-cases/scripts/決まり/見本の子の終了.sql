-- make-sample.mjs が流した HTMLを作る.mjs が 0 でない終了コードで終わったときに、続けるかと、文と、終了コードを決める。値「終了コード」は終了コードの字
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 1 WHERE 0;
CREATE VIEW 出す物(名前, 中身) AS SELECT '答え', CASE 値
  -- 3 は、見本のフォルダに同じ中身の HTML があって書かなかったことなので、失敗にしない。文の後ろに、呼ぶ側が書き先を足す
  WHEN '3' THEN json_object('続ける', json('true'), '文', '変更なし: ')
  ELSE json_object('続ける', json('false'), '文', 'HTMLを作る.mjs が終了コード ' || 値 || ' で失敗した。上の標準エラーの理由を直してから、もう一度実行してください。', '終了', 1)
  END FROM 値 WHERE 名前 = '終了コード';
