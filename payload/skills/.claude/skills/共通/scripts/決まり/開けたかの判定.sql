-- 画面が開けたかを決める。screen-collect.mjs の judgeOpened が、judgeSync で動かす。状態(stateScript の結果)を中身で、依頼(依頼の画面のパス)を値で渡す。開く途中で止まったときは、状態と依頼の代わりに、途中(例外の字を JSON の字の中身にした物)を値で渡す。出す物の 理由 は、開けたときは null、開けなかったときは理由の文。open-screen.mjs は、e2e を流したあとに judgeValue で動かし、材料(中身: 結果がある、起動の誤り、終了コード、末尾)を渡す。出す物の 止まり は、結果があるときは null、ないときは {理由, 次, 終了}
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 状 AS SELECT 中身 ->> '$.応答の状態' AS 応答, 中身 ->> '$.最終のパス' AS 最終, 中身 ->> '$.パスワード欄あり' AS 欄, lower(ifnull(中身 ->> '$.見出し', '')) AS 見出し FROM ファイル WHERE 名前 = '状態';
CREATE TABLE 依 AS SELECT 値 AS 依頼 FROM 値 WHERE 名前 = '依頼';
-- 検索の条件や末尾の / だけが違う同じ画面を、別の画面に移ったと取り違えないため、外してから比べる
CREATE VIEW 比べ(最終, 依頼) AS SELECT
  coalesce(nullif(rtrim(分ける(ifnull(最終, 'undefined'), '[?#]') ->> 0, '/'), ''), '/'),
  coalesce(nullif(rtrim(分ける(依頼, '[?#]') ->> 0, '/'), ''), '/') FROM 状, 依;
CREATE VIEW 出す物(名前, 中身) AS SELECT '理由', json_quote(CASE
  WHEN ifnull(数(応答) >= 400, 0) THEN '応答の状態が ' || 応答 || ' だった'
  WHEN (SELECT 最終 IS NOT 依頼 FROM 比べ) THEN '別の画面(' || ifnull(最終, 'undefined') || ')に移った'
  -- ログインの画面そのものを頼まれたときは、パスワードの欄があっても正しく開けているため、除く
  WHEN ifnull(欄, 0) NOT IN (0, '') AND NOT regexp('login|signin|sign-in|ログイン', lower(依頼)) THEN 'ログインの画面が出た'
  -- 権限の誤りを、応答の状態 200 のまま文だけで出すアプリがあるので、文でも見分ける。403 は、金額などの数字の一部に当てないため、語の境目を付ける
  WHEN regexp('権限がありません|権限がない|アクセスできません|アクセス権|許可されていません|閲覧できません|forbidden|access denied|not authorized|unauthorized|\b403\b', 見出し) THEN '権限の誤りの画面が出た'
END) FROM 状, 依
UNION ALL SELECT '理由', '"画面を開く途中で止まった(' || 値 || ')"' FROM 値 WHERE 名前 = '途中'
UNION ALL SELECT '止まり', CASE WHEN 中身 ->> '$."結果がある"' THEN 'null' ELSE json_object(
  '理由', CASE WHEN 中身 ->> '$."起動の誤り"' IS NOT NULL THEN 'e2e を実行できなかった(' || (中身 ->> '$."起動の誤り"') || ')'
    ELSE 'e2e の実行が結果を書かずに終わった(終了コード ' || ifnull(中身 ->> '$."終了コード"', 'null') || '。' || (中身 ->> '$."末尾"') || ')' END,
  '次', 'e2e/ の準備の検査を確かめてから、もう一度実行する', '終了', 2) END FROM ファイル WHERE 名前 = '材料';
