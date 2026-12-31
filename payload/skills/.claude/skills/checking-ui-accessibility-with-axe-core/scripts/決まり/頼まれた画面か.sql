-- 開いたページが頼まれた画面かを決める。run-axe.mjs の wrongScreen が judgeSync で動かす。入力: 画面(頼んだ道、着いた道、パスワード欄、見出し、本文、本文の長さ。パスで頼まれていない画面は空の値)。出す物の 理由 は、頼まれた画面のときとパスで頼まれていないときは null、ほかは理由の文
-- 2 つ以上の step が使う理由: 引数の違い
CREATE TABLE 要る入力 AS SELECT '画面' AS 名前;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
-- 末尾の / の有無だけの違いを、別の画面と取り違えないように除く。言語ごとのアドレス(/ja、/en-US)に移るアプリがあり、その移りを別の画面と取り違えないように、言語の部分を見分ける
CREATE TABLE 画 AS SELECT 中身 AS f, rtrim(中身 ->> '$.頼んだ道', '/') AS 頼, 中身 ->> '$.着いた道' AS 生, rtrim(中身 ->> '$.着いた道', '/') AS 着, '^/[a-z]{2}(-[A-Za-z]{2})?$' AS 言語,
  -- 権限の誤りの画面を、状態コード 200 で返すアプリがあるので、画面に出る決まり文句で見分ける(英字は小文字にそろえて比べる)
  '権限がありません|権限がない|アクセス権限?がありません|アクセスする権限がありません|アクセスできません|アクセスが許可されていません|閲覧できません|403 forbidden|access denied|not authorized|unauthorized' AS 誤り FROM ファイル WHERE 名前 = '画面';
CREATE VIEW 比べ(同じ) AS SELECT 着 = 頼 OR (頼 = '' AND regexp(言語, 着)) OR (頼 <> '' AND substr(着, 1, length(頼) + 1) = 頼 || '/')
  OR (頼 <> '' AND length(着) >= length(頼) AND substr(着, length(着) - length(頼) + 1) = 頼 AND regexp(言語, substr(着, 1, length(着) - length(頼)))) FROM 画;
CREATE VIEW 出す物(名前, 中身) AS SELECT '理由', json_quote(CASE
  WHEN 頼 IS NULL THEN NULL
  WHEN NOT (SELECT 同じ FROM 比べ) THEN iif(f ->> '$.パスワード欄', 'ログインの画面が出た(' || 生 || ')', '別の画面(' || 生 || ')に移った')
  -- 長い本文では、決まり文句が説明や記事の中に出ることがあるので、誤りの表示だけの画面に収まる 200 字以下のときだけ、本文でも見分ける
  WHEN regexp(誤り, lower(f ->> '$.見出し')) OR (f ->> '$.本文の長さ' <= 200 AND regexp(誤り, lower(f ->> '$.本文'))) THEN '権限の誤りの画面が出た'
END) FROM 画;
