-- このフォルダの決まりを 1 本にまとめた物。行「-- ■ 名前.sql」から次の「-- ■」の前までが、道「まとめ.sql/名前.sql」の指す決まりになる
-- ■ 作ると写すの合否.sql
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
-- ■ 切れたリンク.sql
-- md のリンク先のうち、切れている相対パスのリンクを決める。site.mjs の brokenLinks が、judgeSync で動かす
-- リンク(中身)は、{先: 「#」より前の書かれたリンク先, 道: 読み解いた先の絶対パス} の並び。出す物の 切れた は、空と「<英字>:」か「/」で始まるものを除き、ファイルがない先の並び
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE VIEW 出す物(名前, 中身) AS SELECT '切れた', json_group_array(e.value ->> '$.先' ORDER BY e.key) FROM ファイル, json_each(中身) e
  WHERE 名前 = 'リンク' AND e.value ->> '$.先' <> '' AND NOT regexp('^[A-Za-z]+:', e.value ->> '$.先') AND substr(e.value ->> '$.先', 1, 1) <> '/' AND 実体(e.value ->> '$.道') IS NULL;
-- ■ 変換のフォルダの確かめ.sql
-- 目的: 変換のフォルダが、md のコピー、作った設定ファイル、Relearn のテーマ、HTML を、決めたとおりに持つかを確かめ、外れの全件を 1 行にまとめる
-- 使い方: site.mjs の check が、judgeSync で動かす。md、下書き、出力先(引数のまま)、先(出力先の末尾の区切りを除いたパス)、テーマ(出力先からのパス)を値で、下書きのファイルの一覧(ファイル 作った物)を中身で渡す。開けないファイルがあったときは、値 開けない に誤りの文を渡す
-- site.mjs の compare も動かす。出力先、フォルダでない(出力先があってフォルダでないときは 1)を値で、下書きと出力先の中の一覧({rel, folder})を中身(下書きの中、出力先の中)で渡す
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 引数 AS SELECT max(値) FILTER (WHERE 名前 = 'md') AS md, max(値) FILTER (WHERE 名前 = '下書き') AS 下, max(値) FILTER (WHERE 名前 = '先') AS 先, max(値) FILTER (WHERE 名前 = 'テーマ') AS テーマ, max(値) FILTER (WHERE 名前 = '出力先') || ' の中身を確かめて消してから、もう一度実行する' AS 直す FROM 値 HAVING md IS NOT NULL AND max(値) FILTER (WHERE 名前 = '開けない') IS NULL;
-- check は、下書きを開けないときは、中身の違いと取り違えないように、この 1 件だけを出す(引数の行を作らず、ほかの確かめを動かさない)
-- compare は、変換のフォルダでない中身を持つフォルダに書かないように、下書きにない道と、フォルダかファイルかが違う道を数える
CREATE TABLE 作らない物 AS SELECT e.key AS i, e.value ->> 'rel' AS 道 FROM ファイル, json_each(中身) e WHERE 名前 = '出力先の中'
  AND (e.value ->> 'rel', e.value ->> 'folder') NOT IN (SELECT m.value ->> 'rel', m.value ->> 'folder' FROM ファイル, json_each(中身) m WHERE 名前 = '下書きの中');
CREATE TABLE 出力先の外れ AS SELECT 'フォルダでない' AS 何 FROM 値 WHERE 名前 = 'フォルダでない' AND 値 = '1'
  UNION ALL SELECT 'このスキルが作らないもの(' || (SELECT group_concat(道, '、' ORDER BY i) FROM (SELECT i, 道 FROM 作らない物 ORDER BY i LIMIT 5)) || iif(count(*) > 5, ' など ' || count(*) || ' 件', '') || ')を持つ' FROM 作らない物 HAVING count(*) > 0;
CREATE TABLE 外れ AS SELECT 1 AS n, 0 AS i, iif(ハッシュ(md) IS NULL, md || ' を読めない', 先 || '/content/_index.md が ' || md || ' と同じ中身でない') AS 文, iif(ハッシュ(md) IS NULL, md || ' があるかを確かめてから、もう一度実行する', '実行の間に md を書き換えていないかを確かめ、' || 直す) AS 直 FROM 引数 WHERE ハッシュ(md) IS NULL OR ハッシュ(先 || '/content/_index.md') IS NOT ハッシュ(md)
  UNION ALL SELECT 2, e.key, 先 || '/' || e.value || ' が、作った中身と同じでない', 直す FROM 引数, ファイル, json_each(中身) e WHERE 名前 = '作った物' AND e.value <> 'content/_index.md' AND ハッシュ(先 || '/' || e.value) IS NOT ハッシュ(下 || '/' || e.value)
  UNION ALL SELECT 3, 0, 先 || '/' || テーマ || ' に Relearn のテーマの theme.toml がない', 'github.com に接続できるかを確かめ、' || 直す FROM 引数 WHERE 実体(先 || '/' || テーマ || '/theme.toml') IS NULL
  UNION ALL SELECT 3, 0, 先 || '/' || テーマ || ' に、除くはずの .git か .claude か CLAUDE.md がある', 直す FROM 引数 WHERE 実体(先 || '/' || テーマ || '/theme.toml') IS NOT NULL AND EXISTS(SELECT 1 FROM json_each(一覧(先 || '/' || テーマ, 1)) e WHERE e.value IN ('.git', '.claude') OR 名前(e.value) = 'CLAUDE.md')
  UNION ALL SELECT 4, 0, 先 || '/public/index.html がないか、空である', 'md 側を直し、' || 直す FROM 引数 WHERE ifnull(全文(先 || '/public/index.html'), '') = '';
-- 同じ直し方の外れが 2 件以上あるときは、直し方を 1 回だけ出す
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '変換のフォルダ', group_concat(文, '、' ORDER BY n, i) || '。', (SELECT group_concat(直, '。' ORDER BY m) FROM (SELECT 直, min(n * 1000000 + i) AS m FROM 外れ GROUP BY 直)) || '。', 1 FROM 外れ HAVING count(*) > 0
  UNION ALL SELECT '変換の下書き', '変換の下書きか出力先のフォルダを読めない。' || 値 || '。', (SELECT 値 FROM 値 WHERE 名前 = '出力先') || ' の権限を確かめてから、もう一度実行する。', 5 FROM 値 WHERE 名前 = '開けない'
  UNION ALL SELECT '出力先', (SELECT 値 FROM 値 WHERE 名前 = '出力先') || ' がすでにあり、' || 何 || '。', '別の出力先のフォルダを指定するか、そのパスの中身を確かめて要らなければ消してから、もう一度実行する。', 5 FROM 出力先の外れ;
