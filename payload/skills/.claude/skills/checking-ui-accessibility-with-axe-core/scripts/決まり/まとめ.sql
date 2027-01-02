-- このフォルダの決まりを 1 本にまとめた物。行「-- ■ 名前.sql」から次の「-- ■」の前までが、道「まとめ.sql/名前.sql」の指す決まりになる
-- ■ show-summary.sql
-- 検査結果と書いた結果の記録から、検査の概要の文面を出す。使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/show-summary.sql 一時:=<一時フォルダのパス>
-- 一時フォルダの JSON が読めるかと、形に合うかは、次の決まりが確かめる
-- 後に: まとめ.sql/検査の受け渡し.sql
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 渡す件 AS SELECT 一時, i, 名, 形, 道(一時, 名) AS 道, NULL AS 次 FROM (SELECT 解く(値) AS 一時 FROM 値 WHERE 名前 = '一時' AND 値 <> ''),
  (SELECT 0 AS i, 'inputs.json' AS 名, '検査の入力' AS 形 UNION ALL SELECT 1, 'raw.json', 'axe-core の生の結果' UNION ALL SELECT 2, 'result.json', 'アクセシビリティの検査結果' UNION ALL SELECT 3, 'write-status.json', '書いた結果の記録' UNION ALL SELECT 4, 'previous.json', 'アクセシビリティの検査結果')
  WHERE i < 4 OR ifnull(読み解く(全文(道(一時, 'inputs.json'))) ->> '前の回の結果', '') <> '';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '引数', '引数 --tmp にあたる 一時:= がないか、引数が多い(使い方: node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/まとめ.sql/show-summary.sql" 一時:="<一時フォルダ>")', 'もう一度依頼する。一時フォルダのファイルは、スキルが作り直す', 2
    WHERE NOT EXISTS (SELECT 1 FROM 渡す件) OR EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り')
  UNION ALL SELECT * FROM 渡しの問題;
CREATE VIEW f AS SELECT (SELECT j FROM 読 WHERE 名 = 'inputs.json') AS i, (SELECT j FROM 読 WHERE 名 = 'raw.json') AS raw, (SELECT j FROM 読 WHERE 名 = 'result.json') AS r,
  (SELECT j FROM 読 WHERE 名 = 'write-status.json') AS w, (SELECT j FROM 読 WHERE 名 = 'previous.json') AS p;
CREATE VIEW 件(側, i, k, 規則, 重さ, 文, n) AS SELECT 側, i, k, 規則, 重さ, 文, row_number() OVER (PARTITION BY 側, k, 規則 ORDER BY i) FROM (
  SELECT '前' AS 側, CAST(j.key AS INTEGER) AS i, j.value ->> '$.partialFingerprints."fileQuote/v1"' AS k, j.value ->> 'ruleId' AS 規則, j.value ->> 'level' AS 重さ, j.value ->> '$.message.text' AS 文 FROM f, json_each(f.p, '$.runs[0].results') j
  UNION ALL SELECT '今', CAST(j.key AS INTEGER), j.value ->> '$.partialFingerprints."fileQuote/v1"', j.value ->> 'ruleId', j.value ->> 'level', j.value ->> '$.message.text' FROM f, json_each(f.r, '$.runs[0].results') j);
-- 規則が同じ件を先に順に対応させ、残った件どうしは、同じ要素の指摘が別の規則に変わったとみなす
CREATE VIEW 対(k, 同じ) AS SELECT c.k, c.文 IS p.文 AND c.重さ IS p.重さ FROM 件 c JOIN 件 p ON p.側 = '前' AND c.側 = '今' AND p.k IS c.k AND p.規則 IS c.規則 AND p.n = c.n;
CREATE VIEW 残り(a, b) AS SELECT count(*) FILTER (WHERE 側 = '今') - (SELECT count(*) FROM 対 WHERE 対.k IS 件.k), count(*) FILTER (WHERE 側 = '前') - (SELECT count(*) FROM 対 WHERE 対.k IS 件.k) FROM 件 GROUP BY k;
CREATE VIEW 比較(s) AS SELECT '- 前の回との比較: 新しく出た ' || ifnull(sum(max(a - b, 0)), 0) || ' 件、変わらない ' || (SELECT count(*) FROM 対 WHERE 同じ) || ' 件、変わった ' || ((SELECT count(*) FROM 対 WHERE NOT 同じ) + ifnull(sum(min(a, b)), 0)) || ' 件、なくなった ' || ifnull(sum(max(b - a, 0)), 0) || ' 件' FROM 残り;
-- 同じ id の画面が 2 つあるときは、先の画面の利用者と注意を使う
CREATE VIEW 開き方(id, s) AS SELECT j.value ->> 'id', CASE WHEN ifnull(j.value ->> 'user', '') <> '' THEN '。利用者 ' || (j.value ->> 'user') || ' でログインして開いた' ELSE '' END
    || CASE WHEN j.value ->> 'password' THEN '。パスワードの欄がある画面を、ログインで変わらないまま検査した(ログインの画面なら、頼んだ画面を検査できていない)' ELSE '' END
  FROM f, json_each(f.raw, '$.screens') j WHERE j.key = (SELECT min(k.key) FROM json_each(f.raw, '$.screens') k WHERE k.value ->> 'id' IS j.value ->> 'id');
CREATE VIEW 画面(i, s) AS SELECT CAST(j.key AS INTEGER), '- ' || (j.value ->> 'id') || ' ' || (j.value ->> 'url') || ': ' || CASE WHEN j.value ->> '開けた'
    THEN '違反 ' || (j.value ->> '違反の数') || ' 件、要確認 ' || (j.value ->> '要確認の数') || ' 件(実行した規則 ' || (j.value ->> '実行した規則の数') || ' 件)' || ifnull((SELECT s FROM 開き方 WHERE id = j.value ->> 'id'), '')
    ELSE '開けなかった(' || (j.value ->> '理由') || ')' END
  FROM f, json_each(f.r, '$.runs[0].properties."画面"') j;
CREATE VIEW 行(a, i, s) AS
  SELECT 0, 0, '**アクセシビリティの検査結果(axe-core)**'
  UNION ALL SELECT 1, 0, '- 件数: 違反 ' || (r ->> '$.runs[0].properties."件数"."違反"') || ' 件、要確認 ' || (r ->> '$.runs[0].properties."件数"."要確認"') || ' 件、開けなかった画面 ' || (r ->> '$.runs[0].properties."件数"."開けなかった画面"') || ' 件' FROM f
  UNION ALL SELECT 2, i, s FROM 画面
  UNION ALL SELECT 3, 0, s FROM 比較, f WHERE f.p IS NOT NULL
  UNION ALL SELECT 4, 0, '- 結果の JSON: ' || (w ->> '$.json.path') || CASE WHEN w ->> '$.json.status' = '変更なし' THEN '(変更なし)' ELSE '' END FROM f
  UNION ALL SELECT 5, 0, '- 結果の HTML: ' || (w ->> '$.html.path') || CASE WHEN w ->> '$.html.status' = '変更なし' THEN '(変更なし)' ELSE '' END FROM f;
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', json_array((SELECT group_concat(s, char(10) ORDER BY a, i) FROM 行));
-- ■ 上書きの確認.sql
-- 目的: 中身の違う同名のファイルがあり、上書きの許可がないときに、書かずに止めるかを決める(write-outputs.mjs が動かす)
-- 入力: 上書き(真偽)、状態(書くファイルごとの「新しく書いた」「変更なし」「上書きした」の並び)
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 違い AS SELECT s.key AS 番号 FROM ファイル f, json_each(f.中身, '$."状態"') s
  WHERE f.名前 = '入力' AND s.value = '上書きした' AND NOT (f.中身 ->> '$."上書き"');
-- パスの字は SQL に通さず、番号ごとの札(私用領域の 1 字)を文に入れて返し、呼ぶ側がパスに戻す
CREATE VIEW 出す物(名前, 中身) AS SELECT '止める', CASE WHEN EXISTS (SELECT 1 FROM 違い) THEN json_object(
  '終了', 4, '番号', json((SELECT json_group_array(番号 ORDER BY 番号) FROM 違い)),
  '理由', '出力先に中身の違う同名のファイルがある(' || (SELECT group_concat(char(57344 + 番号), '、' ORDER BY 番号) FROM 違い) || ')',
  '直し方', '上書きしてよいかを答える') ELSE 'null' END;
-- ■ 検査の入力の確かめ.sql
-- 目的: 依頼から取った画面、e2e/ のフォルダ、ログインの状態のファイル、前の回の結果から検査の入力を決められるかを確かめ、e2e/ の準備情報の稼働中の URL を返す。decide-inputs.mjs が流す
-- 引数: スキルのフォルダ:=<SKILL.md があるフォルダ> 画面:=<依頼の画面の配列の JSON> e2e:=<絶対パスか NULL> ログイン:=<絶対パスか NULL> 前:=<絶対パスか NULL>
-- 終了コード: 2 は、入力が足りないか、URL の形でないか、読めないか、形に合わない
-- 準備情報の読み取りと形の確かめは、次の決まりが行う
-- 後に: まとめ.sql/検査の受け渡し.sql
CREATE TABLE 入 AS SELECT (SELECT 値 FROM 値 WHERE 名前 = 'e2e') AS e2e, (SELECT 値 FROM 値 WHERE 名前 = 'ログイン') AS ログイン, (SELECT 値 FROM 値 WHERE 名前 = '前') AS 前;
CREATE TABLE 画面 AS SELECT key AS i, value AS 字, substr(value, 1, 1) = '/' AS パスか FROM json_each((SELECT 値 FROM 値 WHERE 名前 = '画面'));
CREATE TABLE 渡す件 AS SELECT 0 AS i, '準備情報' AS 名, '準備情報' AS 形, 道(e2e, 'info/準備情報.json') AS 道, 'setting-up-e2e-test-harness で e2e/ の準備を作り直すか、画面の URL を http:// か https:// から始めて渡してから、もう一度依頼する' AS 次 FROM 入 WHERE e2e IS NOT NULL AND EXISTS (SELECT 1 FROM 画面 WHERE パスか);
-- 準備情報には「なし」のような文も入るので、ブラウザが開ける形のときだけ使う
CREATE VIEW 稼働中(url) AS SELECT j ->> '$.categories.環境.shape.runningUrl.value' FROM 読 WHERE j ->> '$.categories.環境.shape.runningUrl.value' REGEXP '^https?://';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 2 FROM (
  SELECT 0 AS 組, 0 AS i, 0 AS 順, '画面' AS 場所, '検査する画面の URL がない' AS 理由, '検査する画面を、http:// か https:// か file:// で始まる URL か、/ から始まるパスで 1 つ以上書いて、もう一度依頼する' AS 直し方 WHERE NOT EXISTS (SELECT 1 FROM 画面)
  UNION ALL SELECT 1, i, 0, 字, 'パス ' || 字 || ' を URL にする e2e/ のフォルダがない', 'e2e/ のフォルダを渡すか、http:// から始まる URL を渡してから、もう一度依頼する' FROM 画面, 入 WHERE パスか AND e2e IS NULL
  UNION ALL SELECT 1, (SELECT min(i) FROM 画面 WHERE パスか), 1, 場所, 理由, 直し方 FROM 渡しの問題
  UNION ALL SELECT 1, i, 2, 字, e2e || '/info/準備情報.json の稼働中の URL が「なし」か、URL の形でない(アプリが検査のたびに起動する形)', 'アプリを起動して、http:// から始まる URL を渡してから、もう一度依頼する' FROM 画面, 入 WHERE パスか AND e2e IS NOT NULL AND NOT EXISTS (SELECT 1 FROM 稼働中)
  -- 検査できるのは、ブラウザが開ける 3 つの URL の形だけなので、ほかの形は先頭の文字で止める
  UNION ALL SELECT 1, i, 0, 字, '画面 ' || 字 || ' が URL の形でない', 'http:// か https:// か file:// で始まる URL か、/ から始まるパスで書いて、もう一度依頼する' FROM 画面 WHERE NOT パスか AND NOT 字 REGEXP '^(https?|file)://'
  UNION ALL SELECT 2, 0, 0, ログイン, 'ログインの状態のファイル ' || ログイン || ' を JSON として読めない(' || ifnull(生の読めない文(ログイン) ->> '$."文"', iif(在るか(ログイン), 'JSON の書き方でないか、読む権限がない', 'ファイルがない')) || ')', 'e2e/ の準備のログインの setup を実行して、ログインの状態のファイルを作り直してから、もう一度依頼する' FROM 入 WHERE ログイン IS NOT NULL AND 読み解く(全文(ログイン)) IS NULL
  UNION ALL SELECT 3, 0, 0, 前, '前の回の結果 ' || 前 || ' がない', '前の回の結果のパスを確かめてから、もう一度依頼する' FROM 入 WHERE 前 IS NOT NULL AND NOT 在るか(前)
) ORDER BY 組, i, 順;
CREATE VIEW 出す物(名前, 中身) AS SELECT '稼働中のURL', json_quote((SELECT url FROM 稼働中));
-- ■ 検査の受け渡し.sql
-- 目的: スクリプトが受け渡す JSON を、読めるか、references/ の形に合うかで確かめて中身を返し、書いたファイルが、書くはずだった中身と同じかを確かめる。書いた直後と読む直前に流す
-- 引数: スキルのフォルダ:=<SKILL.md があるフォルダ> 読む:=<[{名, 形, 道, 次}] の JSON> 比べる:=<[{名, 道, 文}] の JSON>(任意)。決まり/まとめ.sql/show-summary.sql は、表「渡す件」を自分で作り、この決まりを「後に」で流す
-- 終了コード: 1 は、書いたファイルがないか中身が違う。2 は、読めないか、形に合わない。127 は、形の確かめを動かせない
-- 2 つ以上の step が使う理由: 引数の違い
CREATE TABLE IF NOT EXISTS 要る入力(名前 TEXT);
CREATE TABLE IF NOT EXISTS 渡す件 AS SELECT key AS i, value ->> '名' AS 名, value ->> '形' AS 形, value ->> '道' AS 道, value ->> '次' AS 次 FROM json_each((SELECT 値 FROM 値 WHERE 名前 = '読む'));
CREATE TABLE 読 AS SELECT *, CASE WHEN j IS NOT NULL THEN 形の外れ((SELECT 値 FROM 値 WHERE 名前 = 'スキルのフォルダ') || '/references/' || 形 || '.schema.json', 道) END AS 外れ FROM (SELECT *, 読み解く(全文(道)) AS j FROM 渡す件);
-- 原因ごとにユーザーがすることが違うので、読めない、形に合わない、確かめるパッケージがない、を分ける
CREATE VIEW 渡しの問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 終了 FROM (
  SELECT 0 AS 組, i, 場所,
    CASE WHEN 誤り IS NOT NULL THEN '想定していない失敗が起きた(' || 誤り || ')' ELSE 名 || ': ' || 場所 || iif(在る, ' の中身が、この回の検査結果と違う', ' がない') END AS 理由,
    CASE WHEN 誤り IS NOT NULL THEN '理由の行が指すファイルかフォルダを読み書きできるかを確かめてから、もう一度依頼する' WHEN 在る THEN '出力先に書くほかの処理がないかを確かめてから、もう一度依頼する' ELSE '出力先のファイルを消すほかの処理がないかを確かめてから、もう一度依頼する' END AS 直し方,
    iif(誤り IS NOT NULL, 2, 1) AS 終了
    -- 出力先にあるのに読めないときは、中身の違いと取り違えないように、読んだときの誤りで断る
    FROM (SELECT key AS i, value ->> '道' AS 場所, value ->> '名' AS 名, value ->> '文' AS 文, 在るか(value ->> '道') AS 在る,
        iif(在るか(value ->> '道'), 生の読めない文(value ->> '道') ->> '$."文"', NULL) AS 誤り FROM json_each((SELECT 値 FROM 値 WHERE 名前 = '比べる'))) WHERE 全文(場所) IS NOT 文
  UNION ALL SELECT 1, i, 道, 道 || CASE WHEN j IS NULL THEN ' を JSON として読めない(' || ifnull(生の読めない文(道) ->> '$."文"', CASE WHEN 在るか(道) THEN 'JSON の書き方でないか、読む権限がない' ELSE 'ファイルがない' END) || ')'
      WHEN 外れ ->> 'code' = 1 THEN ' が、形のファイル ' || 形 || '.schema.json に合わない(' || 行 || ')' ELSE ' の形を確かめられない(' || 行 || ')' END,
    CASE WHEN 外れ ->> 'code' > 1 THEN '理由の行が示す原因を除いてから、もう一度依頼する' ELSE ifnull(次, 'もう一度依頼する。一時フォルダのファイルは、スキルが作り直す') END, iif(外れ ->> 'code' > 1, 127, 2)
    FROM (SELECT *, (SELECT group_concat(replace(value, char(10), ' '), '、' ORDER BY key) FROM json_each(外れ, '$.lines') WHERE key < 3) AS 行 FROM 読) WHERE j IS NULL OR 外れ ->> 'code' <> 0
  ORDER BY 組, i);
CREATE VIEW IF NOT EXISTS 問題 AS SELECT * FROM 渡しの問題;
CREATE VIEW IF NOT EXISTS 出す物(名前, 中身) AS SELECT 名, j FROM 読;
-- ■ 開けたかの合否.sql
-- run-axe.mjs の、画面を開けたかとログインの成否の合否。入力は 件(中身)1 つで、欄「種」で分ける。出す物の 答え が結果
--   応答({状態}): 理由は、状態コードが 400 以上なら文、ほかは null
--   取り出し({ある, 終わり}): ログインの状態を取り出せたか。理由は文か null
--   利用者({前の指摘の識別コード, 後の識別コード, 後のパスワード欄, 前のパスワード欄}): 扱いは 採る、次、やめる。値「印」は、結果に「パスワード欄」と書くか
--   どれも開けない({前が開けた, 前のパスワード欄, 理由の並び}): 理由は、前の結果を使うときは null
--   値「印」({比べる, 同じ}): 「ログインの画面」と書くか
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
-- ■ 雛形の欄の確かめ.sql
-- 目的: 雛形の欄に入れる値がないときに、止める欄と文を決める(write-outputs.mjs が動かす)
-- 入力: 有る(雛形の欄の並びの順に、値があるかの真偽)。欄の名前は SQL に通さず、札(U+E000)を文に入れて返し、呼ぶ側が名前に戻す
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE VIEW 出す物(名前, 中身) AS SELECT '止める', coalesce((
  SELECT json_object('番号', s.key, '文', '雛形の {{' || char(57344) || '}} に入れる値がない')
  FROM ファイル f, json_each(f.中身, '$."有る"') s WHERE f.名前 = '入力' AND NOT s.value ORDER BY s.key LIMIT 1), 'null');
-- ■ 頼まれた画面か.sql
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
