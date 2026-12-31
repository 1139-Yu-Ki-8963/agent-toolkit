-- 開いた画面が頼まれた画面かを決める。measure-screens.mjs の wrongScreen が judgeSync で動かす。入力: 画面(依頼、パス、パスワード欄、見出し、本文、本文の長さ、本文の欠け)。出す物の 理由 は、頼まれた画面のときは null、ほかは理由の文
-- 2 つ以上の step が使う理由: 引数の違い
CREATE TABLE 要る入力 AS SELECT '画面' AS 名前;
-- 末尾の / の有無と ?# より後ろの違いを、別の画面と取り違えないように除く。言語ごとのアドレス(/ja、/en-US)に移るアプリの移りを見分ける
CREATE TABLE 画 AS SELECT 中身 AS f,
  rtrim(分ける(中身 ->> '$.依頼', '[?#][^\n\r\u2028\u2029]*$') ->> 0, '/') AS 頼,
  rtrim(分ける(中身 ->> '$.パス', '[?#][^\n\r\u2028\u2029]*$') ->> 0, '/') AS 着,
  '^/[a-z]{2}(-[A-Za-z]{2})?$' AS 言語,
  -- 権限の誤りの画面を、状態コード 200 で返すアプリがあるので、画面に出る決まり文句で見分ける(英字は小文字にそろえて比べる)
  '権限がありません|権限がない|アクセスできません|アクセスが許可されていません|閲覧できません|403 forbidden|access denied|not authorized|unauthorized' AS 誤り FROM ファイル WHERE 名前 = '画面';
CREATE VIEW 比べ(同じ) AS SELECT 着 = 頼 OR (頼 = '' AND regexp(言語, 着)) OR (頼 <> '' AND substr(着, 1, length(頼) + 1) = 頼 || '/')
  OR (頼 <> '' AND length(着) >= length(頼) AND substr(着, length(着) - length(頼) + 1) = 頼 AND regexp(言語, substr(着, 1, length(着) - length(頼)))) FROM 画;
CREATE VIEW 判(理由) AS SELECT CASE
  -- ログインが切れたことを、ほかの画面への移動と分けて知らせるため、移った先のパスと見出しの語で見分ける
  WHEN NOT (SELECT 同じ FROM 比べ) THEN iif(f ->> '$.パスワード欄' OR regexp('login|signin|ログイン', lower(着 || char(10) || (f ->> '$.見出し'))),
    'ログインの画面が出た(' || (f ->> '$.パス') || ')', '別の画面(' || (f ->> '$.パス') || ')に移った')
  -- 長い本文では、決まり文句が説明の中に出ることがあるので、誤りの表示だけの画面に収まる 200 字以下のときだけ、本文でも見分ける
  WHEN regexp(誤り, lower(f ->> '$.見出し')) OR (f ->> '$.本文の長さ' <= 200 AND regexp(誤り, lower(f ->> '$.本文'))) THEN '権限の誤りの画面が出た'
END FROM 画;
CREATE VIEW 出す物(名前, 中身) AS SELECT '理由', json_quote(理由) FROM 判;
-- 本文がない状態(欄 本文の欠け が null か undefined)は、頼まれた画面として通さない。理由は、呼ぶ側がそのまま誤りの文にする
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '画面', 'Cannot read properties of ' || (f ->> '$."本文の欠け"') || ' (reading ''length'')', '', 2 FROM 画 WHERE f ->> '$."本文の欠け"' IS NOT NULL AND (SELECT 理由 FROM 判) IS NULL;
