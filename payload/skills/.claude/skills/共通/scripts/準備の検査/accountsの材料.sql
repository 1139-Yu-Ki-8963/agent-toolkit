-- accounts.sql の「先に」(表の形.sql のあと): 利用者を読むコードの注記を除いた字を、表「ファイル」の コード に、呼び名ごとの行の ID と保留にした行の ID を 呼び名 に入れる。合否は accounts.sql が決める
INSERT INTO ファイル SELECT 'コード', '(事実)', json_object('設定', JS空白(全文('e2e.config.ts')), '利用者', JS空白(全文('lib/users.mjs')), '認証', JS空白(全文('lib/auth.setup.e2e.ts')));
INSERT INTO 表の元(名前, 道, 見出し) SELECT '呼び名のケース', v, '-' FROM 引数 WHERE i = 0 AND ifnull(v, '') NOT IN ('', '-');
-- 前提条件が「だれ: 〜。画面: 〜。データ: 〜。」の形で、「データ:」が別の行の ID か「前の行」を指さない行
CREATE TABLE 呼_行 AS SELECT k, id, pre FROM (SELECT x.k, x.行 ->> '$.ID' AS id, ifnull(x.行 ->> '$."前提条件"', '') AS pre FROM 表の行 x WHERE x.名前 = '呼び名のケース')
  WHERE regexp('^だれ: [^。]+。画面: [^。]+。データ: .+。$', pre) AND NOT regexp('([A-Za-z]+-[0-9]+|前の行)', (SELECT group_concat(value, '' ORDER BY key) FROM json_each(分ける(pre, '(?:画面|だれ): [^。]+。'))));
-- 「だれ:」の語を、括弧と鉤括弧の外の「、」で分ける
CREATE TABLE 呼_語 AS WITH RECURSIVE w(k, id, n, 残り, 深さ, 今, 出) AS (
    SELECT k, id, 0, (全部の語('だれ: ([^。]+)。', pre) ->> 0) || '、', 0, '', NULL FROM 呼_行
    UNION ALL SELECT k, id, n + 1, substr(残り, 2), 深さ + CASE WHEN instr('(（「', substr(残り, 1, 1)) THEN 1 WHEN instr(')）」', substr(残り, 1, 1)) AND 深さ > 0 THEN -1 ELSE 0 END,
      CASE WHEN substr(残り, 1, 1) = '、' AND 深さ = 0 THEN '' WHEN length(残り) = 1 THEN '' ELSE 今 || substr(残り, 1, 1) END,
      CASE WHEN substr(残り, 1, 1) = '、' AND 深さ = 0 THEN 今 WHEN length(残り) = 1 THEN 今 END FROM w WHERE 残り <> '')
  SELECT k * 1000000 + n AS o, id, 刈る(出) AS 名 FROM w WHERE 刈る(出) NOT IN ('', 'ログインしていない');
CREATE TABLE 呼_保留 AS SELECT 刈る(x.value ->> '$.ID') AS id FROM (SELECT 読み解く(全文('cases/' || (読み解く(全文(v)) ->> '$."工程"') || '/テストデータの計画.json')) AS j FROM 引数 WHERE i = 0 AND ifnull(v, '') NOT IN ('', '-')),
  json_each(iif(json_type(j, '$."保留にした行"') = 'array', j -> '$."保留にした行"', '[]')) x
  WHERE json_type(x.value, '$.ID') = 'text' AND json_type(x.value, '$."理由"') = 'text' AND 刈る(x.value ->> '$.ID') <> '' AND 刈る(x.value ->> '$."理由"') <> '';
INSERT INTO ファイル SELECT '呼び名', '(事実)', json_object(
    '行', json((SELECT json_group_array(json_array(名, json((SELECT json_group_array(id ORDER BY f) FROM (SELECT id, min(o) AS f FROM 呼_語 b WHERE b.名 = a.名 GROUP BY id)))) ORDER BY o) FROM (SELECT 名, min(o) AS o FROM 呼_語 GROUP BY 名) a)),
    '保留', json((SELECT json_group_array(id) FROM 呼_保留)))
  FROM 引数 WHERE i = 0 AND ifnull(v, '') NOT IN ('', '-') AND (SELECT 中身 -> '$."列"' FROM ファイル WHERE 名前 = '呼び名のケース') IS NOT NULL;
