-- 先に: 直しの組.sql
-- 先に: 案.sql
-- 先に: 当てた中身.sql
-- 先に: 構文.sql
-- 先に: ../../../共通/scripts/決まり/上限の差.sql
-- 直しを当てた写しで、直しの組を書き直す箇所を、「まとめ直す: 」と「書き直す: 」の行で集める。入力: 前(直す前の文)、入れ子の数([{fi, 名, 入れ子: [class]}])
CREATE TABLE 行(行 TEXT);
-- 入力の上限は、指定された値か、定義の根拠を持つ値だけを書いてよい
CREATE TABLE 書く AS SELECT 組.*, 組.先 || ' の ' || (k + 1) || ' 件目(番号 ' || (SELECT group_concat(value, '、' ORDER BY key) FROM json_each(numbers)) AS 所, (length(after) - length(replace(after, '{値}', ''))) > (length(before) - length(replace(before, '{値}', ''))) AS 穴 FROM 組;
INSERT INTO 行 SELECT '書き直す: ' || 所 || ')が、値の決まっていない {値} を書く(直し方: 指定された値を書くか、直しの組から除く)' FROM 書く WHERE 穴;
CREATE TABLE 案の文 AS SELECT row_number() OVER () AS m, n, x, b, a FROM (
  SELECT n, x, before AS b, a.value AS a FROM 指摘, json_each(iif(json_type(x, '$.fix_after') = 'array', x -> 'fix_after', json_array(x ->> 'fix_after'))) a
  UNION ALL SELECT n, x, c.value ->> 'before', c.value ->> 'after' FROM 指摘, json_each(x, '$.other_changes') g, json_each(g.value) c);
INSERT INTO 上限の対 SELECT json_array('組', fi, k), ifnull(before, ''), ifnull(after, '') FROM 組 UNION ALL SELECT json_array('案', m), ifnull(b, ''), ifnull(a, '') FROM 案の文;
CREATE TABLE 組の上限 AS SELECT p ->> 1 AS fi, p ->> 2 AS k, name AS 名, value AS 値 FROM 増えた上限 WHERE p ->> 0 = '組';
CREATE TABLE 案の上限 AS SELECT n, x, name AS 名, value AS 値 FROM 増えた上限 JOIN 案の文 ON m = p ->> 1 WHERE p ->> 0 = '案';
INSERT OR IGNORE INTO 根拠の確かめ(e, v, project) SELECT e.value, 値, (SELECT j ->> 'project' FROM 案) FROM 案の上限, json_each(ifnull(x -> 'limit_basis', '[]')) e;
CREATE TABLE 根拠 AS SELECT DISTINCT n, 名, 値 FROM 案の上限 WHERE 値 = CAST(x ->> 'user_value' AS TEXT) OR EXISTS (SELECT 1 FROM json_each(ifnull(x -> 'limit_basis', '[]')) e JOIN 根拠の確かめ c ON c.e = e.value AND c.v = 値 AND c.理由 IS NULL);
INSERT INTO 行 SELECT '書き直す: ' || 所 || ')が、根拠のある値でも指定された値でもない ' || 名 || ' ' || 値 || ' を書く(直し方: 選んだ指摘の案にある値だけを書き、ほかの上限は直しの組から除く。上限を足すことが目的で値がない番号は、unresolved に理由「入力の上限の値は人が決める」で入れる)'
  FROM 書く JOIN 組の上限 USING (fi, k) WHERE NOT 穴 AND NOT EXISTS (SELECT 1 FROM 組の番号 b JOIN 根拠 r USING (n) WHERE b.fi = 書く.fi AND b.k = 書く.k AND r.名 = 組の上限.名 AND r.値 = 組の上限.値);
-- まとめた組の前の文が、組の行の範囲にある指摘の直す前の文を含むかと、後の文が同じイベントの処理を 2 か所以上に増やさないか
CREATE TABLE まとめ AS SELECT 書く.*, iif(a.value ->> 'status' = '書く', a.value ->> 'line', 0) AS 始, (a.value ->> 'line') + length(before) - length(replace(before, char(10), '')) AS 終 FROM 書く LEFT JOIN 当て USING (fi) LEFT JOIN json_each(出, '$.edits') a ON a.key = 書く.k WHERE json_array_length(numbers) > 1;
INSERT INTO 行 SELECT 'まとめ直す: ' || 所 || '、' || 始 || '〜' || 終 || ' 行目)の前の文が、指摘 ' || b.key || ' の直す前の文「' || substr(そろえ(b.value ->> 'before'), 1, 60) || '」を含まない(直し方: 前の文を、指摘 ' || b.key || ' の直す前の文を含む範囲に広げ、後の文にその指摘の直しを入れる)'
  FROM まとめ, json_each((SELECT j FROM 入 WHERE 名 = '前')) b WHERE kind <> 'insert' AND CAST(b.key AS INTEGER) IN (SELECT value FROM json_each(numbers)) AND instr(そろえ(before), そろえ(b.value ->> 'before')) = 0 AND 始 > 0
    AND b.value ->> 'line' BETWEEN 1 AND 終 AND (b.value ->> 'line') + length(b.value ->> 'before') - length(replace(b.value ->> 'before', char(10), '')) >= 始;
CREATE VIEW 処理(s, h, 数) AS SELECT s, (SELECT group_concat(value, ' ' ORDER BY key) FROM json_each(分ける(h.value, '\s+'))) AS h, count(*) FROM (SELECT before AS s FROM まとめ UNION SELECT after FROM まとめ), json_each(全部の語('\bon[A-Za-z]+\s*=\s*(?:"[^"]*"|''[^'']*''|\{[^{}]*\})', s)) h GROUP BY 1, 2;
INSERT INTO 行 SELECT 'まとめ直す: ' || 所 || '、' || iif(始 > 0, 始 || '〜' || 終 || ' 行目', '行は決まらない') || ')の後の文が、同じイベントの処理 ' || h || ' を ' || 数 || ' か所に持つ(直し方: そのイベントの処理を 1 か所だけに書く)' FROM まとめ JOIN 処理 p ON p.s = after WHERE 数 > 1 AND 数 > ifnull((SELECT 数 FROM 処理 q WHERE q.s = before AND q.h = p.h), 0);
CREATE VIEW 当てると(fi, 頭) AS SELECT fi, '書き直す: ' || 先 || ' の直しを当てると、' || file FROM 中;
INSERT INTO 行 SELECT 頭 || ' を JavaScript の構文として読めなくなる(直し方: 直しの組の前の文と後の文を、当てたあとの文がつながる形に書き直す)' FROM 当てると JOIN 中 USING (fi) WHERE 拡 IN ('.js', '.cjs', '.mjs') AND fi IN (SELECT fi FROM 壊れた)
  UNION ALL SELECT 頭 || ' で、' || 名 || ' の宣言が、' || 名 || ' を使う行に届かなくなる(直し方: ' || 名 || ' を try などのブロックの前で宣言し、ブロックの中では代入だけをする。使う行のすべてを、宣言と同じブロックに入れてもよい)' FROM 当てると JOIN 届かない USING (fi)
  UNION ALL SELECT 頭 || ' で、同じ呼び出し ' || substr(そろえ(文), 1, 60) || ' が try か catch の中と finally の両方にあり、2 回実行される(直し方: finally の 1 か所だけに残し、try と catch の中の同じ呼び出しを消す)' FROM 当てると JOIN 重なる呼び出し USING (fi)
  UNION ALL SELECT 頭 || ' で、2 件以上の指摘の直しにより、同じ class の囲み ' || (x.value ->> '名') || ' が入れ子になる(直し方: 重さが「直す」の指摘、同じ重さなら番号の小さい指摘の囲みだけを書き、ほかの番号をその直しの組の numbers に足して、ほかの指摘の囲みを足す変更は書かない)'
    FROM 当てると, ファイル, json_each(中身) x WHERE 名前 = '入れ子の数' AND x.value ->> 'fi' = fi AND x.value ->> '名' IN (SELECT value FROM json_each(x.value, '$.入れ子'));
-- 開きと閉じの数の差。タグは、コメントと、script と style の中を除いて、名前ごとに数える(中身のない要素と自分で閉じる要素は数えない)。括弧は、コメントと文字列の中を除いて数える
CREATE TABLE 側 AS SELECT fi, タグ, 0 AS 後か, ifnull((SELECT t FROM 空にした WHERE s = 前 AND 型), 前) AS s, 拡 FROM 中 JOIN 見る種類 USING (fi) UNION ALL SELECT fi, タグ, 1, ifnull((SELECT t FROM 空にした WHERE s = 後 AND 型), 後), 拡 FROM 中 JOIN 見る種類 USING (fi);
CREATE TABLE タグの字句 AS WITH タグ文(fi, 後か, s) AS MATERIALIZED (SELECT fi, 後か, (SELECT group_concat(iif(key % 3 = 2, '', value), '' ORDER BY key) FROM json_each(分ける((SELECT group_concat(value, '' ORDER BY key) FROM json_each(分ける(s, '<!--[\s\S]*?-->'))), '(<([sS][cC][rR][iI][pP][tT]|[sS][tT][yY][lL][eE])\b[^>]*>)[\s\S]*?(?=<\/\2>)'))) FROM 側 WHERE タグ),
  片 AS (SELECT fi, 後か, p.key AS i, p.value AS v, lag(p.value) OVER (PARTITION BY fi, 後か ORDER BY p.key) AS 前 FROM タグ文, json_each(分ける(s, '(<\/?[A-Za-z][\w.:-]*|["''{}>])')) p)
  SELECT fi, 後か, row_number() OVER (PARTITION BY fi, 後か ORDER BY i) AS i, v, 前 GLOB '*/' AS 閉 FROM 片 WHERE i % 2 UNION ALL SELECT fi, 後か, (max(i) + 2) / 2, '', max(v) FILTER (WHERE i = 末) GLOB '*/' FROM (SELECT *, max(i) OVER (PARTITION BY fi, 後か) AS 末 FROM 片) GROUP BY fi, 後か;
CREATE UNIQUE INDEX タグの字句のi ON タグの字句(fi, 後か, i);
-- 開くタグの終わりの「>」を、引用符の中と { } の中を飛ばして、深さで数えて探す。名 は、いま中にいる開くタグ。閉じる「>」がないまま文の終わり(空の字)に着いたタグも、開くタグに数える
CREATE TABLE タグ印 AS WITH RECURSIVE r(fi, 後か, i, 名, 引, 深, 出, d) AS (SELECT DISTINCT fi, 後か, 0, NULL, NULL, 0, NULL, 0 FROM タグの字句
  UNION ALL SELECT r.fi, r.後か, t.i, CASE WHEN 名 IS NULL THEN iif(v GLOB '<[A-Za-z]*', substr(v, 2), NULL) WHEN 引 IS NULL AND v = '>' AND 深 <= 0 THEN NULL ELSE 名 END,
    CASE WHEN 名 IS NULL OR v = 引 THEN NULL WHEN 引 IS NULL AND v IN ('"', '''') THEN v ELSE 引 END, CASE WHEN 名 IS NULL THEN 0 WHEN 引 IS NULL AND v = '{' THEN 深 + 1 WHEN 引 IS NULL AND v = '}' THEN 深 - 1 ELSE 深 END,
    CASE WHEN 名 IS NULL THEN iif(v GLOB '</*', substr(v, 3), NULL) WHEN (v = '' OR (引 IS NULL AND v = '>' AND 深 <= 0)) AND NOT ifnull(閉, 0) THEN 名 END, iif(名 IS NULL, -1, 1)
  FROM r JOIN タグの字句 t ON t.fi = r.fi AND t.後か = r.後か AND t.i = r.i + 1) SELECT fi, 後か, 出 AS 名, d FROM r WHERE 出 IS NOT NULL;
CREATE TABLE 数え AS WITH 印(fi, 後か, 名, d) AS (SELECT * FROM タグ印
    UNION ALL SELECT fi, 後か, CASE WHEN t.value IN ('{', '}') THEN '{}' WHEN t.value IN ('(', ')') THEN '()' ELSE '[]' END, iif(t.value IN ('{', '(', '['), 1, -1) FROM 側, json_each(全部の語('\/\*[\s\S]*?(?:\*\/|$)|' || iif(拡 IN (SELECT 拡 FROM 種類 WHERE 種 = 'スタイル'), '', '\/\/[^\n]*|') || '"(?:[^"\\\n]|\\[\s\S])*"?|''(?:[^''\\\n]|\\[\s\S])*''?|`(?:[^`\\]|\\[\s\S])*`?|[{}()[\]]', s)) t WHERE NOT タグ AND t.value IN ('{', '}', '(', ')', '[', ']'))
  SELECT fi, 名, total(d) FILTER (WHERE NOT 後か) AS 前, total(d) FILTER (WHERE 後か) AS 後 FROM 印 WHERE lower(名) NOT IN ('area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr') OR d < 0 GROUP BY fi, 名;
INSERT INTO 行 SELECT 頭 || iif(名 IN ('{}', '()', '[]'), ' の括弧', ' のタグ') || 'の開きと閉じのつり合いが変わる: ' || 名 || '(前 ' || CAST(前 AS INTEGER) || '、後 ' || CAST(後 AS INTEGER) || ')' FROM 数え JOIN 当てると USING (fi) WHERE 前 <> 後;
-- JavaScript と TypeScript のファイルで、直しの後の文に出て直す前のファイルにない名前のうち、書くだけで一度も読まない名前
CREATE TABLE 本文 AS SELECT fi, 前, (SELECT group_concat(value, '' ORDER BY key) FROM json_each(分ける((SELECT group_concat(value, '' ORDER BY key) FROM json_each(分ける(後, '\/\*[\s\S]*?\*\/'))), '(?<!:)\/\/[^\n]*'))) AS s FROM 中 WHERE 拡 REGEXP '^\.[cm]?[jt]sx?$';
CREATE TABLE 新しい名前 AS SELECT DISTINCT fi, m.value AS 名, '(?<![\w$.])' || 逃がす(m.value) || '(?![\w$])' AS 形 FROM (SELECT fi, 本文.前, (SELECT group_concat(value, '' ORDER BY key) FROM json_each(分ける((SELECT group_concat(value, '' ORDER BY key) FROM json_each(分ける(after, '\/\*[\s\S]*?\*\/'))), '(?<!:)\/\/[^\n]*'))) AS t FROM 本文 JOIN 組 USING (fi)),
    json_each(全部の語('(?<![\w$.])[A-Za-z_$][\w$]*(?![\w$])(?!\s*:)', (SELECT group_concat(value, '""' ORDER BY key) FROM json_each(分ける(t, '''(?:[^''\\\n]|\\.)*''|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`'))))) m
  WHERE instr(' break case catch class const continue debugger default delete do else enum export extends false finally for function if import in instanceof new null return super switch this throw true try typeof var void while with yield let static async await of undefined NaN Infinity interface type implements package private protected public as from get set ', ' ' || m.value || ' ') = 0;
DELETE FROM 新しい名前 WHERE EXISTS (SELECT 1 FROM 本文 WHERE 本文.fi = 新しい名前.fi AND 前 REGEXP 形);
-- 宣言するだけの所と、代入の左は、値を書くだけなので、読む所に数えない。export した宣言は、ほかのファイルが読むので、読む所に数える
DELETE FROM 新しい名前 WHERE EXISTS (SELECT 1 FROM 本文 WHERE 本文.fi = 新しい名前.fi AND s REGEXP '(?<!(?:const|let|var)\s+)' || 形 || '(?!\s*(?:=(?![=>])|(?:\+|-|\*|\/|%|\|\||&&|\?\?)=))|(?<=export\s+(?:const|let|var)\s+)' || 形);
-- 文字列の中の語と、開いたままのタグの中の属性の名前(<input autoFocus={true}> の autoFocus)は、コードの名前に数えない。構文として読めるファイルは、構文の名前で決める
-- 名前の所(読)ごとに、直前の 4,000 字にある近い 20 個のタグ(印)の始まりから名前までの文を、引用符と { } の中の正規表現を飛ばし、{ } の深さを数えて読む。{ } の外の「>」に会わずに名前に着くタグがあれば、属性とする
CREATE TABLE 出る所 AS SELECT n.fi, n.名, p.key AS 読, (SELECT group_concat(value, '' ORDER BY key) FROM json_each(分ける(s, '(' || n.形 || ')')) q WHERE q.key < p.key) AS 前 FROM 新しい名前 n JOIN 本文 USING (fi), json_each(分ける(s, '(' || n.形 || ')')) p WHERE p.key % 2 AND NOT EXISTS (SELECT 1 FROM 木 WHERE 木.fi = n.fi AND 側 = '後' AND 木 <> 'null');
CREATE TABLE 印の文 AS WITH 片 AS (SELECT fi, 名, 読, p.key AS k, p.value AS v, max(p.key) OVER (PARTITION BY fi, 名, 読) AS 末 FROM 出る所, json_each(分ける(substr(前, -4000), '(<[A-Za-z][\w.:-]*(?=\s))')) p WHERE NOT 前 REGEXP '(?:\b(?:let|const|var)|[;{(])\s*$')
  SELECT row_number() OVER () AS 目, fi, 名, 読, (SELECT group_concat(v, '' ORDER BY k) FROM 片 q WHERE q.fi = 片.fi AND q.名 = 片.名 AND q.読 = 片.読 AND q.k > 片.k) AS 文 FROM 片 WHERE k % 2 AND k > 末 - 41;
-- 終 は、その字から始まる引用か正規表現の終わりの位置(ほかの字は、その字の位置。閉じる引用符がないときは空)
CREATE TABLE 字句 AS SELECT 目, 所, v, CASE WHEN v IN ('"', '''', '`') THEN 所 + nullif(instr(substr(文, 所 + 1), v), 0)
    WHEN v = '/' AND substr(文, max(1, 所 - 20), min(20, 所 - 1)) REGEXP '(?:^|=>|[(,=:[!&|?{;]|\breturn)\s*$' THEN 所 - 1 + ifnull(length(全部の語('^\/(?![\/*])(?:[^\/\\\n[]|\\.|\[(?:[^\]\\\n]|\\.)*\])+\/', substr(文, 所)) ->> 0), 1) ELSE 所 END AS 終, v = '>' AND substr(文, 所 - 1, 1) IS NOT '=' AS 閉
  FROM (SELECT 目, 文, p.key AS k, p.value AS v, sum(length(p.value)) OVER (PARTITION BY 目 ORDER BY p.key) AS 所 FROM 印の文, json_each(分ける(文, '(["''`\/{}()>])')) p) WHERE k % 2;
CREATE UNIQUE INDEX 字句の所 ON 字句(目, 所);
CREATE TABLE 属性の所 AS WITH RECURSIVE r(目, p, 波, 丸) AS (SELECT 目, 0, 0, 0 FROM 印の文
  UNION ALL SELECT r.目, iif(v = '/' AND 波 <= 0, 所, 終), 波 + (v = '{') - (v = '}'), 丸 + iif(波 = 0, (v = '(') - (v = ')'), 0) FROM r JOIN 字句 t ON t.目 = r.目 AND t.所 = (SELECT min(所) FROM 字句 u WHERE u.目 = r.目 AND u.所 > p) WHERE 終 IS NOT NULL AND NOT (閉 AND 波 = 0))
  SELECT DISTINCT fi, 名, 読 FROM r JOIN 印の文 USING (目) WHERE 波 = 0 AND 丸 = 0 AND NOT EXISTS (SELECT 1 FROM 字句 u WHERE u.目 = r.目 AND u.所 > p);
INSERT INTO 行 SELECT 頭 || ' で、直しが新しく持ち込んだ名前 ' || 名 || ' を書く(代入する)だけで、一度も読まない(直し方: 同じ印や値を、別の直しと同じ名前で書く。名前を宣言して使う)' FROM 新しい名前 n JOIN 本文 USING (fi) JOIN 当てると USING (fi)
  WHERE CASE WHEN EXISTS (SELECT 1 FROM 木 WHERE 木.fi = n.fi AND 側 = '後' AND 木 <> 'null') THEN 名 IN (SELECT 名 FROM コードの名前 c WHERE c.fi = n.fi)
    ELSE EXISTS (SELECT 1 FROM 出る所 x WHERE x.fi = n.fi AND x.名 = n.名 AND (x.fi, x.名, x.読) NOT IN (SELECT fi, 名, 読 FROM 属性の所)) END;
CREATE VIEW 問題 AS SELECT '直しの組' AS 場所, 行 AS 理由, '行の直し方のとおりに直す' AS 直し方, 5 AS 終了 FROM 行;
CREATE VIEW 出す物(名前, 中身) AS SELECT '止め', json_object('終了', 5, '理由', '直しの組を書き直す箇所がある(' || count(*) || ' 件)。', '次', '標準エラーの「まとめ直す: 」と「書き直す: 」の行が指す直しの組を書き直し、apply-fixes.js と、決まり/e2eを動かす.json の行 check-fix-plan をもう一度実行する。') FROM 行 HAVING count(*) > 0;
