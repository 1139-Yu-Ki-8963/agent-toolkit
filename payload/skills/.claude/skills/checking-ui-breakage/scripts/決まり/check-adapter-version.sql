-- project-parts.mjs の compare が、プロジェクトの adapter.ts と雛形の、頭の 1 行「// 雛形: <名前> <版>」の版を比べる決まり
-- NUL の字は SQL の関数に渡すと字がそこで切れるので、x に替えてから 1 行目を読む(部品の雛形の名前は出さないので、出す行は変わらない)
-- 入力: 値 部品 と 雛形(ファイルのパス)。出す物: 行(出す行の配列)と、差分(雛形のほうが新しく、差分を出すとき 1)
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 頭 AS SELECT 名前, 値 AS p, 全文(値) AS s, 分ける(分ける(replace(replace(json_quote(全文(値)), '\\', '\u005c'), '\u0000', 'x') ->> '$', '\n') ->> '$[0]', '^// 雛形: (\S+) (\d+)\.(\d+)\.(\d+)$') AS m , 在るか(値) AS 在 FROM 値 WHERE 名前 IN ('部品', '雛形');
CREATE VIEW 版 AS SELECT 名前, p, m ->> '$[1]' AS 雛, (m ->> '$[2]') || '.' || (m ->> '$[3]') || '.' || (m ->> '$[4]') AS 字, CAST(m ->> '$[2]' AS INTEGER) AS a, CAST(m ->> '$[3]' AS INTEGER) AS b, CAST(m ->> '$[4]' AS INTEGER) AS c, NOT 在 AS ない, s IS NULL AS 読めない FROM 頭;
CREATE VIEW 比べ AS SELECT c.p, c.ない, c.読めない, c.字 AS 今, t.字 AS 元, t.雛, (t.a, t.b, t.c) > (c.a, c.b, c.c) AS 古い FROM 版 c, 版 t WHERE c.名前 = '部品' AND t.名前 = '雛形';
-- 部品がないときは雛形も部品も読まない。あるのに読めないときは、雛形、部品の順に、読んだときの誤りの文で断る(「なし」と取り違えて上書きしないため)
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 名前, 生の読めない文(p) ->> '$."文"', 'ファイルの権限と、ファイルであることを確かめる', 2 FROM 版
    WHERE 読めない AND NOT (SELECT ない FROM 比べ) AND (名前 = '雛形' OR NOT EXISTS (SELECT 1 FROM 版 WHERE 名前 = '雛形' AND 読めない))
  UNION ALL SELECT '雛形', '雛形 ' || p || ' の 1 行目が「// 雛形: <名前> <版>」の形でない。', 'スキルを入れ直す', 2 FROM 版 WHERE 名前 = '雛形' AND 字 IS NULL AND NOT (SELECT ない OR 読めない FROM 比べ);
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '差分', 1 FROM 比べ WHERE NOT ない AND (今 IS NULL OR 古い)
  UNION ALL SELECT '行', CASE WHEN ない THEN json_array('なし: ' || p || '(初回なので、雛形から作る)')
    WHEN 今 IS NULL THEN json_array('雛形が新しい: ' || p || ' の 1 行目に雛形の名前と版がない(雛形は ' || 雛 || ' ' || 元 || ')', '直す提案: 次の差分のうち、4 つの差し込み口の外の行を、プロジェクトの adapter.ts に追加する。差し込み口の中身は変えない。')
    WHEN 古い THEN json_array('雛形が新しい: ' || p || ' は ' || 今 || '、雛形は ' || 元, '直す提案: 次の差分のうち、4 つの差し込み口の外の行を、プロジェクトの adapter.ts に追加し、頭の版の行を雛形の版にする。差し込み口の中身は変えない。')
    ELSE json_array('同じか新しい: ' || p || '(' || 今 || '。雛形は ' || 元 || ')') END FROM 比べ;
