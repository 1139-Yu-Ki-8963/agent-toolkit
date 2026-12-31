-- site.mjs の build、compare、place の合否。入力は 件(中身)1 つで、欄「種」で分ける。問題の終了が終了コード。出す物の 答え は、写すときの結果
--   出力先({道, ある}): 変換の下書きのフォルダがすでにあれば止まる
--   hugo({状態, 誤り行, HTMLがある}): 終了コードが 0 でないか、public/index.html がなければ止まる
--   上書き({数, 許可}): 答えの 止める は、違うファイルがあって許可がないとき
--   終了({止めた, 写した}): 答えの 終了 は、止めたパスがあれば 4、写したファイルがあれば 0、なければ 3
--   比べ({数}): 答えの 終了 は、上書きするファイルがあれば 4
CREATE TABLE 要る入力 AS SELECT '件' AS 名前;
CREATE TABLE 件 AS SELECT 中身 AS j, 中身 ->> '$."種"' AS 種 FROM ファイル WHERE 名前 = '件';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '出力先', (j ->> '$."道"') || ' がすでにある。', '別のフォルダを指定してから、もう一度実行する。', 5 FROM 件 WHERE 種 = '出力先' AND j ->> '$."ある"'
  UNION ALL SELECT 'hugo', 'HTML の生成が失敗した。' || ifnull((SELECT group_concat(x.value, '、' ORDER BY x.key) FROM json_each(j, '$."誤り行"') x),
      iif(j ->> '$."状態"' IS NOT 0, 'hugo の終了コードが 0 でなかった', 'public/index.html が作られなかった')) || '。', 'md 側を直してから、もう一度実行する。', iif(j ->> '$."状態"' IS NOT 0, 10, 11)
    FROM 件 WHERE 種 = 'hugo' AND (j ->> '$."状態"' IS NOT 0 OR NOT j ->> '$."HTMLがある"');
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '答え', json_object('止める', json(iif(j ->> '$."数"' > 0 AND NOT j ->> '$."許可"', 'true', 'false'))) FROM 件 WHERE 種 = '上書き'
  UNION ALL SELECT '答え', json_object('終了', CASE WHEN j ->> '$."止めた"' > 0 THEN 4 WHEN j ->> '$."写した"' > 0 THEN 0 ELSE 3 END) FROM 件 WHERE 種 = '終了'
  UNION ALL SELECT '答え', json_object('終了', iif(j ->> '$."数"' > 0, 4, 0)) FROM 件 WHERE 種 = '比べ';
