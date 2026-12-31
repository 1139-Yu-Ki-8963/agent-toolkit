-- run-axe.mjs の、画面を開けたかとログインの成否の合否。入力は 件(中身)1 つで、欄「種」で分ける。出す物の 答え が結果
--   応答({状態}): 理由は、状態コードが 400 以上なら文、ほかは null
--   取り出し({ある, 終わり}): ログインの状態を取り出せたか。理由は文か null
--   利用者({前の指紋, 後の指紋, 後のパスワード欄, 前のパスワード欄}): 扱いは 採る、次、やめる。印は、結果にパスワード欄の印を付けるか
--   どれも開けない({前が開けた, 前のパスワード欄, 理由の並び}): 理由は、前の結果を使うときは null
--   印({比べる, 同じ}): ログインの画面の印を付けるか
--   結果({画面: [{id, url, 開けた, 理由}]}): 行は開けなかった画面の行、終了は終了コード
--   起動({行: [[失敗の文の行, 前後の空白を除いて 300 字に切った字]], 一行目, 置き場}): chromium の本体があるのに起動できないときの 理由、次、終了
--   画面の形({url}): 確かめる は、頼まれた画面かとパスワード欄を確かめるか
--   打ち切り({経過, 上限, 出した}): 打ち切る は、ログインしていない利用者を試すのをやめるか。理由は、初めてやめるときだけの文
--   全体の時間({経過, 上限, 全件, 済み}): 超えたときの 理由、次、終了。超えないときは 理由 が null
--   外でも拒み({終了, 外, 文}): サンドボックスの外でも起動が拒まれたときの 理由、次、終了。当たらないときは 理由 が null
CREATE TABLE 要る入力 AS SELECT '件' AS 名前;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 件 AS SELECT 中身 AS j, 中身 ->> '$."種"' AS 種 FROM ファイル WHERE 名前 = '件';
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '答え', json_object('理由', iif(j ->> '$."状態"' >= 400, 'HTTP ' || (j ->> '$."状態"'), NULL)) FROM 件 WHERE 種 = '応答'
  UNION ALL SELECT '答え', json_object('理由', iif(j ->> '$."ある"', NULL, 'e2e の実行でログインの状態を取り出せない(' || (j ->> '$."終わり"') || ')')) FROM 件 WHERE 種 = '取り出し'
  UNION ALL SELECT '答え', json_object('扱い', CASE WHEN j ->> '$."後の指紋"' IS NOT j ->> '$."前の指紋"' THEN '採る' WHEN j ->> '$."前のパスワード欄"' THEN '次' ELSE 'やめる' END,
      '印', json(iif(j ->> '$."後のパスワード欄"' AND j ->> '$."前の指紋"' IS NULL, 'true', 'false'))) FROM 件 WHERE 種 = '利用者'
  UNION ALL SELECT '答え', json_object('理由', iif(j ->> '$."前が開けた"' AND NOT j ->> '$."前のパスワード欄"', NULL,
      'どの利用者でも開けなかった(' || ifnull((SELECT group_concat(x.value, '。' ORDER BY x.key) FROM json_each(j, '$."理由の並び"') x), '試す利用者がない') || ')。ログインや登録の画面を検査するときは、URL で頼む')) FROM 件 WHERE 種 = 'どれも開けない'
  UNION ALL SELECT '答え', json_object('印', json(iif(NOT j ->> '$."比べる"' OR j ->> '$."同じ"', 'true', 'false'))) FROM 件 WHERE 種 = '印'
  UNION ALL SELECT '答え', json_object('行', json((SELECT json_group_array((x.value ->> 'id') || ' ' || (x.value ->> 'url') || ': 開けなかった(' || ifnull(x.value ->> '理由', 'null') || ')' ORDER BY x.key) FROM json_each(j, '$."画面"') x WHERE NOT x.value ->> '開けた')),
      '終了', iif(EXISTS (SELECT 1 FROM json_each(j, '$."画面"') x WHERE NOT x.value ->> '開けた'), 6, 0)) FROM 件 WHERE 種 = '結果'
  -- OS が操作を拒んだ語を持つ行があれば、ブラウザの壊れや足りない部品と分けて、承認を受けて外で実行するために終了 5 にする。ほかは、聞いてから本体を取り直すために終了 126 にする
  UNION ALL SELECT '答え', iif(拒み IS NOT NULL, json_object('理由', 'サンドボックスがブラウザの起動を止めた(' || 拒み || ')', '次', 'サンドボックスの外でブラウザを起動できる環境で、もう一度依頼する', '終了', 5),
      json_object('理由', 'ブラウザを起動できない(' || (j ->> '$."一行目"') || ')', '次', '理由の行が示す原因を除いてから、もう一度依頼する', '終了', 126))
    FROM (SELECT j, (SELECT x.value ->> 1 FROM json_each(j, '$."行"') x WHERE regexp('Operation not permitted|Permission denied|\bEPERM\b|\bEACCES\b', x.value ->> 0) ORDER BY x.key LIMIT 1) AS 拒み FROM 件 WHERE 種 = '起動')
  -- file:// の画面は、ログインと画面の移りがないので、サーバーが返す画面だけを確かめる
  UNION ALL SELECT '答え', json_object('確かめる', json(iif(regexp('^https?:', j ->> '$."url"'), 'true', 'false'))) FROM 件 WHERE 種 = '画面の形'
  UNION ALL SELECT '答え', json_object('打ち切る', json(iif(j ->> '$."経過"' > j ->> '$."上限"', 'true', 'false')),
      '理由', iif(j ->> '$."経過"' > j ->> '$."上限"' AND NOT j ->> '$."出した"', '時間の上限を超えたので、残りの利用者を試していない', NULL)) FROM 件 WHERE 種 = '打ち切り'
  UNION ALL SELECT '答え', iif(j ->> '$."経過"' > j ->> '$."上限"', json_object('理由', '画面の検査が時間の上限で終わらない(' || (j ->> '$."全件"') || ' 件のうち ' || (j ->> '$."済み"') || ' 件まで検査した)', '次', '検査する画面を減らしてから、もう一度依頼する', '終了', 7), json_object('理由', NULL)) FROM 件 WHERE 種 = '全体の時間'
  UNION ALL SELECT '答え', iif(j ->> '$."終了"' = 5 AND j ->> '$."外"' = 'yes', json_object('理由', 'サンドボックスの外でも、ブラウザを起動できない(' || (j ->> '$."文"') || ')', '次', 'かっこの中の文が示す原因を除いてから、もう一度依頼する', '終了', 7), json_object('理由', NULL)) FROM 件 WHERE 種 = '外でも拒み';
