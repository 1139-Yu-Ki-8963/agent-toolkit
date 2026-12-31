-- 先に: 画面の字の入力.sql
-- 先に: ../../../共通/scripts/決まり/画面を開く呼び出し.sql
-- 先に: 画面を開く.sql
-- テストのファイルと、テストが呼ぶ準備の部品の静的な確かめ(step 3-14、終わりの条件)。入力は 静的:=<工程>。--事実 e2e-facts.mjs --伏せる e2e-facts.mjs:shownMasked を付け、<e2e のフォルダ> をカレントのフォルダにして実行する
-- 出すもの: 違反を 1 行 1 件と、最後の行「問題あり: 静的な確かめ <件数> 件」か「問題なし: 静的な確かめ」。秘密の値は、事実の部品が別の字に置き換えて渡し、出す直前に「<パスワードの字>」にする
-- 終了コード: 0 は合格、1 は違反あり(中止の 2 行は出さない)、2 は呼び出しの誤りか、読むファイルがないか読めない
-- 確かめること:
--   テストのファイルが 1 つ以上あり、どれも expect を持つ。コードのファイルが、AI の手順(agent)と、字のままのパスワードと、screen.locator( を持たない
--   画面を開く呼び出しと読む部品(決まり/画面を開く.sql)。画面の受け手(app、page)を、呼び出しの引数、オブジェクトや配列の要素、代入の右辺に置かない。テストのファイルでない部品が expect を持たない
--   確かめる文が、実行されない形か、失敗を捨てる形か、一致を弱める形でない。突き合わせる値が、その番号の期待結果、準備、前提条件の「」の値か欄の値と一字一句同じ
--   期待結果の番号ごとに、注記「// 期待結果 <番号>. <文>」と、そのあとの expect の文があり、「」の値をすべて持つ。1 つの節の 2 つ以上の「」の値は、1 つの文に揃う
--   session と credentials.user の引数が userFor('<呼び名>') で、呼び名がその行の前提条件のものか、分けた役割。「A か B」の行は、役割ごとのテストを持つ
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('静的');
-- 誤 は止める理由の文。工程、フォルダ、ファイルがないときはここで作り、ほかは事実の欄「誤り」のまま
CREATE TABLE a AS SELECT 中身 AS j, 中身 ->> '$."工程"' AS s, 中身 ->> '$."場"' AS 場,
    CASE 中身 ->> '$."ない"."種"' WHEN '工程' THEN '静的な確かめ 静的:=<工程>' WHEN 'フォルダ' THEN 'フォルダがない: ' || (中身 ->> '$."ない"."道"') WHEN 'ファイル' THEN 'ファイルがない: ' || (中身 ->> '$."ない"."道"') ELSE 中身 ->> '$."誤り"' END AS 誤
  FROM ファイル WHERE 名前 = '静';
-- テストのファイルは、<場> の直下の <工程>-*.e2e.ts。注 は注記を空白にした字、裸 は文字列の中身も空白にした字(2 単位の字は、位置をそろえるために 1 字に置き換えて読む)
CREATE TABLE フ AS SELECT f, 道, CASE WHEN 親(道) = 場 AND substr(名前(道), 1, length(s) + 1) = s || '-' AND 道 GLOB '*.e2e.ts' THEN 名前(道) END AS 名, コ, 部, 素, 注,
    JS空白((SELECT group_concat(value, char(65533) ORDER BY key) FROM json_each(分ける(注, '[\u{10000}-\u{10FFFF}]'))), 1) AS 裸
  FROM (SELECT x.key AS f, x.value ->> '$."道"' AS 道, a.場, a.s, x.value ->> '$."コード"' AS コ, x.value ->> '$."部品"' AS 部, x.value ->> '$."素"' AS 素, JS空白(x.value ->> '$."素"') AS 注 FROM a, json_each(a.j, '$."ファイル"') x);
CREATE TABLE 行 AS SELECT x.value ->> '$.ID' AS 件, x.value AS o FROM a, json_each(a.j, '$."行"') x;
-- テストケースの行があるテストのファイル
CREATE TABLE テ AS SELECT フ.*, 行.件, 行.o AS r FROM フ, a JOIN 行 ON フ.名 = s || '-' || 行.件 || '.e2e.ts';
CREATE TABLE 違(節 INTEGER, f INTEGER, 段 INTEGER, n INTEGER, k INTEGER, i INTEGER, 文 TEXT);
-- 字の決まり。式に当たった所ごとに 1 件。字は、注記と文字列を空白にした字(裸)か、注記だけを空白にした字(注)か、もとの字(素)。行の番号は、当たりの前の改行の数から出す
CREATE TABLE 字の決まり(段 INTEGER, 字 TEXT, 式 TEXT, 文 TEXT);
INSERT INTO 字の決まり VALUES
  (1, '裸', '\btest\s*(?:\.\s*[\w$]+\s*)*\.\s*(?:fixme|skip|only|fail)\s*\(|\bdescribe\s*\.\s*(?:fixme|skip|only|fail)\s*\(', 'test.fixme、test.skip、test.only、test.fail で確かめる文を実行しない形か、確かめが外れても合格にする形にしている'),
  (2, '裸', '\bexpect\s+as\b|\bexpect\s*\.\s*configure\s*\(|=\s*expect\s*[;,\n)]|\bexpect\s*\[', 'expect を別の名前か角括弧で呼んでいる'),
  (3, '注', '\[\s*(?:''(?:to[A-Z]\w*|not)''|"(?:to[A-Z]\w*|not)"|`(?:to[A-Z]\w*|not)`)\s*\]', 'マッチャーを角括弧で呼んでいる'),
  (0, '注', '\bscreen\s*\.\s*locator\s*\(', 'screen.locator( を呼んでいる(e2e の screen は locator を持たない。getByRole、getByLabel、getByText で取る)');
CREATE TABLE 片 AS SELECT 段, 文, f, 裸, x.key AS n, sum(length(x.value)) OVER w - length(x.value) AS 位, 1 + sum(length(x.value) - length(replace(x.value, char(10), ''))) OVER w - (length(x.value) - length(replace(x.value, char(10), ''))) AS 行
  FROM 字の決まり d JOIN フ t ON (d.段 = 0 AND コ) OR (d.段 > 0 AND f IN (SELECT f FROM テ)), json_each(分ける(CASE d.字 WHEN '裸' THEN 裸 ELSE 注 END, '(' || 式 || ')')) x WINDOW w AS (PARTITION BY 段, f, 式 ORDER BY x.key);
CREATE TABLE 決当 AS SELECT * FROM 片 WHERE n % 2 AND substr(裸, 位 + 1, 1) <> ' ';
-- ── ファイルの全体 ──
INSERT INTO 違 SELECT 1, 0, 0, 0, 0, 0, 場 || '/' || s || '-*.e2e.ts がない' FROM a WHERE NOT EXISTS (SELECT 1 FROM フ WHERE 名 IS NOT NULL);
INSERT INTO 違 SELECT 2, f, 0, 0, 0, 0, 道 || ': expect がない' FROM フ WHERE 名 IS NOT NULL AND NOT 素 REGEXP '\bexpect\s*(?:\.\s*(?:soft|poll)\s*)?\(';
INSERT INTO 違 SELECT 3, f, 1, 0, 0, 0, 道 || ': AI の手順(agent)を使っている' FROM フ WHERE コ AND 素 REGEXP '\bagent\s*\.|[{,]\s*agent\s*[,}]';
INSERT INTO 違 SELECT 3, f, 2, 0, 0, 0, 道 || ': パスワードを文字列で書いている' FROM フ WHERE コ AND 素 REGEXP 'password\s*:\s*[''"`][^''"`]+[''"`]';
INSERT INTO 違 SELECT 4, 0, 0, 0, 0, 0, 'e2e.config.ts: agents を持つ' FROM フ WHERE 道 = 'e2e.config.ts' AND 素 REGEXP '\bagents\s*:';
INSERT INTO 違 SELECT 5, f, 0, n, 0, 0, 道 || ':' || 行 || ': ' || 文 FROM 決当 JOIN フ USING (f) WHERE 段 = 0;
INSERT INTO 違 SELECT 6, 0, 0, x.key, 0, 0, x.value FROM a, json_each(j, '$."呼び名の誤り"') x;
-- 利用者のパスワードを字のまま持つ行。6 文字より短い値は、元のテストケースの JSON にあり、引用符か鉤括弧で囲んだ字のときだけ数える
INSERT INTO 違 SELECT 7, t.f, 0, u.key, l.key, 0, t.道 || ':' || (l.key + 1) || ': secrets/ の変数 E2E_USER_' || (u.value ->> '$.key') || '_PASSWORD の値を字のまま書いている(パスワードは credentials.user(userFor(''<呼び名>'')).password で入れ、元のテストケースの JSON から写す注記では「<パスワードの字>」に置き換える)'
  FROM フ t, a, json_each(a.j, '$."利用者"') u, json_each(分ける(t.素, '\n')) l
  WHERE t.コ AND u.value ->> '$.password' <> '' AND CASE WHEN length(u.value ->> '$.password') < 6
    THEN instr(a.j ->> '$."元"', u.value ->> '$.password') AND l.value REGEXP '[''"`「]' || 逃がす(u.value ->> '$.password') || '[''"`」]' ELSE instr(l.value, u.value ->> '$.password') END;
INSERT INTO 違 SELECT 8, 0, 0, 順, 0, 0, 文 FROM 開違;
INSERT INTO 違 SELECT 10, f, 0, 0, 0, 0, 道 || ': テストのファイルでない部品が expect を持つ(確かめはテストのファイルの中に書く)' FROM フ WHERE 部 AND NOT 道 REGEXP '\.e2e\.[a-z]+$' AND 裸 REGEXP '\bexpect\s*(?:\.\s*(?:soft|poll)\s*)?\(';
-- ── 確かめる文。節 11 の 段 は 1〜3 が字の決まり、4 が return、5 が文、6 が期待結果の番号 ──
INSERT INTO 違 SELECT 11, f, 段, n, 0, 0, 道 || ':' || 行 || ': ' || 文 FROM 決当 JOIN フ USING (f) WHERE 段 > 0;
-- テストのファイルの字句(関数 字句)。位置を 注 とそろえるため、注記を空白にした字を読む。c と e は、substr で使う字の位置(終は含まない)。q は、注記でない 1 つ前の字句
CREATE TABLE 生 AS SELECT テ.f, x.key AS i, x.value ->> '$."種"' AS 種, x.value ->> '$."字"' AS t, x.value ->> '$."深"' AS d, x.value ->> '$."親"' AS 親, x.value ->> '$."行"' AS 行, x.value ->> '$."始"' AS a, x.value ->> '$."終"' AS b FROM (SELECT f, 注 FROM フ WHERE 部 OR f IN (SELECT f FROM テ)) テ, json_each(字句(テ.注)) x;
CREATE TABLE 語 AS SELECT *, c + length(t) AS e, lag(i) OVER (PARTITION BY f ORDER BY i) AS q,
    CASE WHEN 種 = '記号' AND t IN ('(', '[', '{') THEN t WHEN 種 = '雛形' AND t GLOB '*${' THEN '{' END AS 開, 種 = '記号' AND t IN (')', ']', '}') OR 種 = '雛形' AND t GLOB '}*' AS 閉
  FROM (SELECT *, a - ifnull(sum(b - a - length(t)) OVER (PARTITION BY f ORDER BY i ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING), 0) AS c FROM 生) WHERE 種 <> '注記';
CREATE UNIQUE INDEX 語引 ON 語(f, i);
CREATE INDEX 語次 ON 語(f, q);
-- 括弧の対。同じ深さの括弧は、開きと閉じが交互に並ぶ
CREATE TABLE 対 AS SELECT * FROM (SELECT f, i AS o, 開, lead(i) OVER (PARTITION BY f, d ORDER BY i) AS z FROM 語 WHERE 開 IS NOT NULL OR 閉) WHERE 開 IS NOT NULL;
CREATE INDEX 対開 ON 対(f, o);
CREATE INDEX 対閉 ON 対(f, z);
-- ( の前の、. でつないだ名前の列(呼んでいる関数の名前)
CREATE TABLE 呼名 AS WITH RECURSIVE r(f, o, j, 列) AS (
    SELECT x.f, x.i, CASE WHEN p.t = '?' THEN p.q ELSE p.i END, '' FROM 語 x JOIN 語 p ON p.f = x.f AND p.i = x.q WHERE x.開 = '('
    UNION ALL SELECT r.f, r.o, CASE WHEN p.t IN ('.', '?.') THEN p.q END, w.t || CASE WHEN r.列 = '' THEN '' ELSE '.' || r.列 END
      FROM r JOIN 語 w ON w.f = r.f AND w.i = r.j AND w.種 = '名' AND w.t GLOB '[A-Za-z_$]*' LEFT JOIN 語 p ON p.f = w.f AND p.i = w.q)
  SELECT f, o, 列, max(length(列)) AS 長 FROM r GROUP BY f, o;
CREATE INDEX 呼名引 ON 呼名(f, o);
-- { が、どの呼び出しに渡した関数の本体か。始は、引数の ( か、function の語か、引数が 1 つのアロー関数の名前
CREATE TABLE 頭候 AS SELECT x.f, x.i AS o, b.t AS 前字, b.q AS q, x.q AS bi,
    CASE WHEN b.t = '=>' THEN (SELECT max(i) FROM 語 y WHERE y.f = x.f AND y.i <= b.q AND (y.種 = '記号' AND y.t GLOB '*[;{}()=]*' OR y.開 = '{' OR y.閉)) END AS 型
  FROM 語 x JOIN 語 b ON b.f = x.f AND b.i = x.q WHERE x.開 = '{';
CREATE TABLE 始 AS SELECT h.f, h.o, CASE
    WHEN h.前字 = '=>' THEN coalesce((SELECT 対.o FROM 語 y JOIN 語 n ON n.f = y.f AND n.q = y.i AND n.t = ':' JOIN 対 ON 対.f = y.f AND 対.z = y.i WHERE y.f = h.f AND y.i = h.型 AND y.t = ')'),
        (SELECT 対.o FROM 対 WHERE 対.f = h.f AND 対.z = h.q AND 対.開 = '('), h.q)
    WHEN h.前字 = ')' THEN (SELECT CASE WHEN w.t = 'function' THEN w.i WHEN (w.t = '*' OR w.種 = '名') AND v.t = 'function' THEN v.i WHEN w.種 = '名' AND v.t = '*' AND u.t = 'function' THEN u.i END
        FROM 対 JOIN 語 p ON p.f = 対.f AND p.i = 対.o JOIN 語 w ON w.f = p.f AND w.i = p.q LEFT JOIN 語 v ON v.f = w.f AND v.i = w.q LEFT JOIN 語 u ON u.f = v.f AND u.i = v.q WHERE 対.f = h.f AND 対.z = h.bi) END AS s
  FROM 頭候 h;
CREATE TABLE 持 AS SELECT 始.f, 始.o, ifnull(呼.列, '') AS 主 FROM 始 JOIN 語 s ON s.f = 始.f AND s.i = 始.s JOIN 語 k ON k.f = s.f AND k.i = s.q JOIN 語 k2 ON k2.f = k.f AND k2.i = CASE WHEN k.t = 'async' THEN k.q ELSE k.i END
  JOIN 語 c ON c.f = s.f AND c.i = s.親 AND c.開 = '(' LEFT JOIN 呼名 AS 呼 ON 呼.f = c.f AND 呼.o = c.i WHERE k2.t IN ('(', ',');
CREATE INDEX 持引 ON 持(f, o);
-- 画面の受け手(app、page と、それを受けた名前)を、値として置く形(関数の呼び出しの引数、オブジェクトや配列の要素、代入の右辺と、それを括弧、条件の演算子、論理の演算子で包んだ形)を集める。
-- 受け手を別の名前で関数やオブジェクトに渡すと、その先の open( の受け手を名前で追えないので、渡す形をすべて違反にする。
-- 違反にしない形: 受け手の呼び出しと添字(app.open、page.getByRole)、expect(<受け手>)、オブジェクトのキー、fixture の引数と分割代入の左辺の受ける名前、宣言と代入の左辺
-- ) のあとが、戻り値の型を挟んで => か { の ( は、引数の並び
CREATE TABLE 引数括弧 AS SELECT 対.f, 対.o FROM 対 JOIN 語 n ON n.f = 対.f AND n.q = 対.z WHERE 対.開 = '(' AND (n.t IN ('=>', '{')
  OR n.t = ':' AND (SELECT y.t FROM 語 y WHERE y.f = n.f AND y.i > n.i AND (y.種 = '記号' AND y.t GLOB '*[;{}()=]*' OR y.開 = '{' OR y.閉) ORDER BY y.i LIMIT 1) IN ('=>', '{'));
CREATE INDEX 引数引 ON 引数括弧(f, o);
-- 分割代入の左辺か、引数の分割の { と [
CREATE TABLE 分割括弧 AS SELECT 対.f, 対.o FROM 対 JOIN 語 u ON u.f = 対.f AND u.i = 対.o WHERE 対.開 IN ('{', '[') AND 対.z IS NOT NULL
  AND (EXISTS (SELECT 1 FROM 語 n WHERE n.f = 対.f AND n.q = 対.z AND n.t = '=') OR EXISTS (SELECT 1 FROM 引数括弧 a WHERE a.f = u.f AND a.o = u.親));
CREATE TABLE 渡 AS SELECT w.f, w.i, w.行, w.t AS 名, w.c, x.t AS 後, y.t AS 次, p.t AS 前, substr(p.t, -1) AS 前字, pp.t AS 前前, ifnull(pp.e = p.c, 0) AS 続, u.i AS o, u.開 AS 開, h.t AS 呼前, h.種 AS 呼前種,
    ifnull(呼.列, '') AS 呼列
  FROM フ JOIN 語 w ON w.f = フ.f AND w.種 = '名' AND 1
  LEFT JOIN 語 p ON p.f = w.f AND p.i = w.q LEFT JOIN 語 pp ON pp.f = p.f AND pp.i = p.q
  LEFT JOIN 語 x ON x.f = w.f AND x.q = w.i LEFT JOIN 語 y ON y.f = x.f AND y.q = x.i
  LEFT JOIN 語 u ON u.f = w.f AND u.i = w.親 LEFT JOIN 語 h ON h.f = u.f AND h.i = u.q LEFT JOIN 呼名 AS 呼 ON 呼.f = u.f AND 呼.o = u.i
  WHERE フ.部 AND w.t NOT IN ('window', 'location') AND instr((SELECT 名.列 FROM コード JOIN 名 USING (f) WHERE コード.道 = フ.道), ',' || w.t || ',') AND NOT ifnull(p.t GLOB '*.' AND p.e = w.c, 0)
    AND NOT ifnull(substr(x.t, 1, 1) IN ('.', '[', '(') OR x.t = '!' AND substr(y.t, 1, 1) = '.' OR x.t = '=', 0)
    AND NOT ifnull(p.t IN ('const', 'let', 'var', 'function', 'class'), 0);
CREATE TABLE 渡判 AS SELECT *, CASE
    -- = の直前が比較や演算の記号でないときだけ、代入とする
    WHEN 前 = '??=' OR 前 = '=' AND NOT (続 AND ifnull(前前 GLOB '*[=!<>+*/%&|^-]', 0)) THEN '代入の右辺'
    WHEN 開 = '(' AND (呼前 GLOB '*[)\]]' OR ifnull(呼前種 = '名' AND 呼前 GLOB '*[A-Za-z0-9_$]' AND 呼前 NOT IN ('if', 'for', 'while', 'switch', 'catch', 'return', 'typeof', 'await', 'new', 'in', 'of'), 0)) THEN '関数の呼び出しの引数'
    WHEN 開 = '[' THEN '配列の要素'
    WHEN 開 = '{' AND 前字 IN (':', '{', ',') THEN 'オブジェクトの要素'
    ELSE '式の値' END AS 形
  FROM 渡 r WHERE NOT ifnull(開 = '{' AND 前字 IN ('{', ',') AND 後 = ':', 0)
    AND NOT EXISTS (SELECT 1 FROM 引数括弧 a WHERE a.f = r.f AND a.o = r.o AND r.開 = '(') AND NOT EXISTS (SELECT 1 FROM 分割括弧 b WHERE b.f = r.f AND b.o = r.o)
    -- 確かめの相手として受け手を渡す expect(page) は許す
    AND NOT ifnull(開 = '(' AND (呼列 = 'expect' OR 呼列 GLOB 'expect.*') AND 前字 IN ('(', ','), 0);
-- 文の頭に受け手だけを置いた形(page; のような式の文)と、if (page) のような条件は、値を渡さない
INSERT INTO 違 SELECT 9, f, 0, i, 0, 0, 道 || ':' || 行 || ': 画面の受け手 ' || 名 || ' を' || 形 || 'に置いている(画面の受け手は、fixture の名前のまま、その受け手の呼び出しと expect( の引数だけに使う)' FROM 渡判 JOIN (SELECT f, 道 FROM フ) USING (f)
  WHERE NOT (形 = '式の値' AND (前 IS NULL OR 前字 IN (';', '{', '}') OR ifnull(開 = '(' AND 前字 = '(' AND (呼列 IN ('if', 'while', 'switch') OR 呼列 GLOB 'if.*' OR 呼列 GLOB 'while.*' OR 呼列 GLOB 'switch.*'), 0)));
-- expect の文の頭。コードの expect(、expect.soft(、expect.poll((文字列の中の字は、文にしない)
CREATE TABLE 始点 AS SELECT w.f, w.i, w.d, w.c, w.行 FROM 語 w JOIN テ ON テ.f = w.f
  JOIN 語 p ON p.f = w.f AND p.q = w.i LEFT JOIN 語 m ON m.f = p.f AND m.q = p.i LEFT JOIN 語 r ON r.f = m.f AND r.q = m.i
  WHERE w.種 = '名' AND w.t = 'expect' AND (p.t = '(' OR p.t = '.' AND m.t IN ('soft', 'poll') AND r.t = '(');
-- 文の終わりを探す字句。前末 は、1 つ前の字句が終わる行
CREATE TABLE 走 AS SELECT f, i, t, d, 閉, e, lag(e) OVER w AS 前e, 行, lag(行 + length(t) - length(replace(t, char(10), ''))) OVER w AS 前末
  FROM 語 WHERE f IN (SELECT f FROM テ) WINDOW w AS (PARTITION BY f ORDER BY i);
CREATE UNIQUE INDEX 走引 ON 走(f, i);
-- 文は、括弧の外の ; か、外へ出る閉じ括弧か、括弧の外で . で続かない改行まで
CREATE TABLE 文候 AS SELECT row_number() OVER (ORDER BY s.f, s.i) AS id, s.f, s.c, s.行, coalesce(
    (SELECT w.前e FROM 走 w WHERE w.f = s.f AND w.i > s.i AND (w.閉 AND w.d < s.d OR w.t = ';' AND w.d = s.d OR w.行 > w.前末 AND w.d + w.閉 = s.d AND substr(w.t, 1, 1) <> '.') ORDER BY w.i LIMIT 1),
    (SELECT e FROM 走 w WHERE w.f = s.f ORDER BY w.i DESC LIMIT 1)) AS e
  FROM 始点 s;
CREATE INDEX 文候引 ON 文候(f, c);
-- 前の文の中にある expect は、数え直さない
CREATE TABLE 文始 AS WITH RECURSIVE r(f, c, e, id, 行) AS (
    SELECT f, c, e, id, 行 FROM 文候 x WHERE c = (SELECT min(c) FROM 文候 y WHERE y.f = x.f)
    UNION ALL SELECT n.f, n.c, n.e, n.id, n.行 FROM r JOIN 文候 n ON n.f = r.f AND n.c = (SELECT min(c) FROM 文候 y WHERE y.f = r.f AND y.c >= r.e AND y.c > r.c))
  SELECT *, row_number() OVER (PARTITION BY f ORDER BY c) - 1 AS n FROM r;
-- expect の文の頭と return を囲む括弧
CREATE TABLE 的 AS SELECT s.f, s.n, w.i, w.親, w.c, w.q FROM 文始 s JOIN 語 w ON w.f = s.f AND w.c = s.c AND w.種 = '名';
CREATE TABLE 返 AS SELECT * FROM 語 w WHERE 種 = '名' AND t = 'return' AND c < (SELECT max(c) FROM 的 WHERE 的.f = w.f);
CREATE TABLE 祖 AS WITH RECURSIVE r(f, x, o) AS (
    SELECT f, i, 親 FROM (SELECT f, i, 親 FROM 的 UNION SELECT f, i, 親 FROM 返) WHERE 親 IS NOT NULL
    UNION ALL SELECT r.f, r.x, 語.親 FROM r JOIN 語 ON 語.f = r.f AND 語.i = r.o WHERE 語.親 IS NOT NULL)
  SELECT * FROM r;
CREATE INDEX 祖引 ON 祖(f, x);
-- 波括弧の種類。try、catch、if(else を含む)の中は、実行されないことがある
CREATE TABLE 条件括弧 AS SELECT x.f, x.i AS o FROM 語 x JOIN 語 p ON p.f = x.f AND p.i = x.q WHERE x.開 = '{' AND (p.t IN ('try', 'else')
    OR p.t = ')' AND (SELECT w.t FROM 対 JOIN 語 h ON h.f = 対.f AND h.i = 対.o JOIN 語 w ON w.f = h.f AND w.i = h.q WHERE 対.f = p.f AND 対.z = p.i) IN ('if', 'catch'));
INSERT INTO 違 SELECT 11, f, 4, i, 0, 0, 道 || ':' || 行 || ': テストの本体で、expect の文より前に return している' FROM 返 JOIN テ USING (f)
  WHERE (SELECT count(*) FROM 祖 JOIN 語 u ON u.f = 祖.f AND u.i = 祖.o AND u.開 = '{' WHERE 祖.f = 返.f AND 祖.x = 返.i) <= 1;
-- expect の文がある位置。最上段なら空の字。最上段は、test( と test.step( に渡した関数の本体の直下で、外側が describe( と test( のもの
CREATE TABLE テスト名(名 TEXT);
INSERT INTO テスト名 VALUES ('test'), ('test.only'), ('test.skip'), ('test.fixme'), ('test.slow');
CREATE TABLE 内 AS SELECT 的.*, m.o AS 内o, u.開 AS 内字, ifnull(持.主, '') AS 内主 FROM 的 LEFT JOIN (SELECT f, x, max(o) AS o FROM 祖 GROUP BY f, x) m ON m.f = 的.f AND m.x = 的.i
    LEFT JOIN 語 u ON u.f = m.f AND u.i = m.o LEFT JOIN 持 ON 持.f = m.f AND 持.o = m.o;
-- 直前の字句(await は飛ばす)と、その前の字句
CREATE TABLE 直 AS SELECT 内.f, 内.n, k.i, k.t, p.i AS pi, NOT ifnull(j.t IN ('.', '?.', '...') AND j.e = k.c, 0) AS 語頭 FROM 内 JOIN 語 a ON a.f = 内.f AND a.i = 内.q
    JOIN 語 k ON k.f = a.f AND k.i = CASE WHEN a.t = 'await' THEN a.q ELSE a.i END LEFT JOIN 語 j ON j.f = k.f AND j.i = k.q
    LEFT JOIN 対 ON 対.f = k.f AND 対.z = k.i AND k.t = ')' LEFT JOIN 語 p ON p.f = k.f AND p.i = 対.o;
-- ) で終わる条件か繰り返しの頭。do { } while ( ) の終わりの while は数えない
CREATE TABLE 条件頭 AS SELECT 直.f, 直.n FROM 直 JOIN 語 p ON p.f = 直.f AND p.i = 直.pi JOIN 語 h ON h.f = p.f AND h.i = p.q LEFT JOIN 語 j ON j.f = h.f AND j.i = h.q
  WHERE h.t IN ('for', 'while', 'if', 'with') AND NOT ifnull(j.t IN ('.', '?.', '...') AND j.e = h.c, 0)
    AND NOT (h.t = 'while' AND ifnull(j.t = '}', 0) AND ifnull((SELECT d.t FROM 対 JOIN 語 b ON b.f = 対.f AND b.i = 対.o JOIN 語 d ON d.f = b.f AND d.i = b.q WHERE 対.f = j.f AND 対.z = j.i) = 'do', 0));
CREATE TABLE 位 AS SELECT 内.f, 内.n, CASE
    WHEN 内o IS NULL THEN ''
    WHEN 内字 <> '{' THEN '呼び出しの引数か配列の中にある'
    WHEN 内主 NOT IN (SELECT 名 FROM テスト名) AND 内主 <> 'test.step' THEN '入れ子の関数かブロックの中にある'
    WHEN EXISTS (SELECT 1 FROM 祖 JOIN 語 u ON u.f = 祖.f AND u.i = 祖.o LEFT JOIN 呼名 AS 呼 ON 呼.f = u.f AND 呼.o = u.i LEFT JOIN 持 ON 持.f = u.f AND 持.o = u.i
        WHERE 祖.f = 内.f AND 祖.x = 内.i AND 祖.o <> 内.内o AND NOT ifnull(CASE u.開
          WHEN '(' THEN ifnull(呼.列, '') IN (SELECT 名 FROM テスト名) OR ifnull(呼.列, '') REGEXP '^(test\.)?describe(\.(only|skip|fixme|serial|parallel))*$' OR (内主 = 'test.step' AND 呼.列 = 'test.step')
          WHEN '{' THEN 持.主 REGEXP '^(test\.)?describe(\.(only|skip|fixme|serial|parallel))*$' OR (内主 = 'test.step' AND 持.主 IN (SELECT 名 FROM テスト名)) END, 0)) THEN '入れ子の関数かブロックの中にある'
    WHEN 内主 = 'test.step' AND NOT EXISTS (SELECT 1 FROM 祖 JOIN 持 ON 持.f = 祖.f AND 持.o = 祖.o WHERE 祖.f = 内.f AND 祖.x = 内.i AND 祖.o <> 内.内o AND 持.主 IN (SELECT 名 FROM テスト名)) THEN '入れ子の関数かブロックの中にある'
    WHEN 直.t = '=>' THEN 'アロー関数の本体の式にある'
    WHEN 直.t IN ('else', 'do') AND 直.語頭 THEN '条件か繰り返しの中にある'
    WHEN 条件頭.n IS NOT NULL THEN '条件か繰り返しの中にある'
    ELSE '' END AS 位置
  FROM 内 LEFT JOIN 直 USING (f, n) LEFT JOIN 条件頭 USING (f, n);
-- 文の字と、変数を expect に渡すときの、変数を作った字(作 = 1)。S は文の字の番号
CREATE TABLE 断 AS SELECT s.id * 2 AS S, s.f, s.n, 0 AS 作, substr(テ.注, s.c + 1, s.e - s.c) AS 本 FROM 文始 s JOIN テ ON テ.f = s.f;
CREATE TABLE 断語(S INTEGER, i INTEGER, 種 TEXT, t TEXT, d INTEGER, 親 INTEGER, c INTEGER, e INTEGER, 開 TEXT, 閉 INTEGER, PRIMARY KEY(S, i));
CREATE VIEW 断読 AS SELECT S, i, 種, t, d, 親, c, c + length(t) AS e, CASE WHEN 種 = '記号' AND t IN ('(', '[', '{') THEN t WHEN 種 = '雛形' AND t GLOB '*${' THEN '{' END AS 開, 種 = '記号' AND t IN (')', ']', '}') OR 種 = '雛形' AND t GLOB '}*' AS 閉
  FROM (SELECT S, i, 種, t, d, 親, a - ifnull(sum(b - a - length(t)) OVER (PARTITION BY S ORDER BY i ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING), 0) AS c FROM (
    SELECT 断.S, x.key AS i, x.value ->> '$."種"' AS 種, x.value ->> '$."字"' AS t, x.value ->> '$."深"' AS d, x.value ->> '$."親"' AS 親, x.value ->> '$."始"' AS a, x.value ->> '$."終"' AS b
      FROM 断, json_each(字句(断.本)) x WHERE 断.S NOT IN (SELECT S FROM 断語)));
INSERT INTO 断語 SELECT * FROM 断読;
-- expect の最初の引数(相手)。最初の ( の中の、最初の , まで
CREATE TABLE 相手 AS SELECT S, f, n, ifnull(刈る(substr(本, a + 1, coalesce(z, 末) - a)), '') AS 相手 FROM (
  SELECT 断.S, 断.f, 断.n, 断.本, o.e AS a,
      (SELECT y.c FROM 断語 y WHERE y.S = 断.S AND y.i > o.i AND (y.t = ',' AND y.親 = o.i OR y.閉 AND y.d = o.d) ORDER BY y.i LIMIT 1) AS z,
      (SELECT y.c FROM 断語 y WHERE y.S = 断.S ORDER BY y.i DESC LIMIT 1) AS 末
    FROM 断 JOIN 断語 o ON o.S = 断.S AND o.i = (SELECT min(i) FROM 断語 y WHERE y.S = 断.S AND y.開 = '('));
INSERT INTO 断 SELECT S + 1, f, n, 1, 作字 FROM (SELECT 相手.S, 相手.f, 相手.n, 全部の語('\b(?:const|let|var)\s+' || 相手.相手 || '\s*=\s*([^;]*)', テ.注) ->> 0 AS 作字
  FROM 相手 JOIN テ ON テ.f = 相手.f WHERE 相手.相手 REGEXP '^[A-Za-z_$][\w$]*$') WHERE 作字 <> '';
INSERT INTO 断語 SELECT * FROM 断読;
CREATE TABLE 断対 AS SELECT S, o, coalesce(z, 末) AS z FROM (SELECT S, i AS o, 開, lead(i) OVER (PARTITION BY S, d ORDER BY i) AS z, (SELECT max(i) FROM 断語 y WHERE y.S = 断語.S) AS 末 FROM 断語 WHERE 開 IS NOT NULL OR 閉) WHERE 開 IS NOT NULL;
-- 括弧の中を、その括弧の直下の , で分けた区切り(順は 0 から)。先と後は字句の番号
CREATE TABLE 区 AS SELECT S, o, row_number() OVER (PARTITION BY S, o ORDER BY b) - 1 AS 順, b + 1 AS 先, nb - 1 AS 後 FROM (
  SELECT S, o, b, lead(b) OVER (PARTITION BY S, o ORDER BY b) AS nb FROM (
    SELECT S, o, o AS b FROM 断対 UNION SELECT S, o, z FROM 断対 UNION SELECT y.S, y.親, y.i FROM 断語 y WHERE y.t = ',' AND y.親 IS NOT NULL)) WHERE nb IS NOT NULL;
CREATE INDEX 区引 ON 区(S, o);
CREATE VIEW 区字 AS SELECT 区.*, substr(断.本, a.c + 1, b.e - a.c) AS 字 FROM 区 JOIN 断 USING (S) JOIN 断語 a ON a.S = 区.S AND a.i = 区.先 JOIN 断語 b ON b.S = 区.S AND b.i = 区.後 WHERE 区.先 <= 区.後;
-- 呼び出し。点は、名前の前に . があるか
CREATE TABLE 呼先 AS SELECT w.S, w.i, w.t AS 名, ifnull(p.t GLOB '*.', 0) AS 点, x.i AS o FROM 断語 w JOIN 断語 x ON x.S = w.S AND x.i = w.i + 1 AND x.開 = '(' LEFT JOIN 断語 p ON p.S = w.S AND p.i = w.i - 1
  WHERE w.種 = '名' AND w.t GLOB '*[A-Za-z0-9_]';
-- 引数の値を、オブジェクトと配列の中までたどる。鍵は、オブジェクトの外から順のキー(「キー: 値」でない要素は空の字)。固は、それ以上分けない式
CREATE TABLE 値節 AS WITH RECURSIVE r(S, o, 引, 路, 鍵, 先, 後, 固) AS (
    SELECT 呼先.S, 呼先.o, 区.順, '', '[]', 区.先, 区.後, 0 FROM 呼先 JOIN 区 ON 区.S = 呼先.S AND 区.o = 呼先.o WHERE 区.先 <= 区.後
    UNION ALL SELECT r.S, r.o, r.引, r.路 || printf('%06d', p.順),
        CASE WHEN g.開 = '[' THEN r.鍵 ELSE json_insert(r.鍵, '$[#]', CASE WHEN p.字 REGEXP '^([''"]?)([^\s:''"{}\[\](),.]+)\1\s*:\s*([\s\S]+)$' THEN 全部の語('^[''"]?([^\s:''"{}\[\](),.]+)', p.字) ->> 0 ELSE '' END) END,
        p.先 + CASE WHEN g.開 = '{' AND p.字 REGEXP '^([''"]?)([^\s:''"{}\[\](),.]+)\1\s*:\s*([\s\S]+)$' THEN 2 ELSE 0 END, p.後,
        g.開 = '{' AND NOT p.字 REGEXP '^([''"]?)([^\s:''"{}\[\](),.]+)\1\s*:\s*([\s\S]+)$'
      FROM r JOIN 断語 g ON g.S = r.S AND g.i = r.先 AND g.開 IN ('{', '[') JOIN 断対 z ON z.S = r.S AND z.o = r.先 AND z.z = r.後 JOIN 区字 p ON p.S = r.S AND p.o = r.先 WHERE NOT r.固)
  SELECT r.*, substr(断.本, a.c + 1, b.e - a.c) AS 字 FROM r JOIN 断 USING (S) JOIN 断語 a ON a.S = r.S AND a.i = r.先 JOIN 断語 b ON b.S = r.S AND b.i = r.後
    WHERE r.固 OR NOT EXISTS (SELECT 1 FROM 断語 g JOIN 断対 z ON z.S = g.S AND z.o = g.i WHERE g.S = r.S AND g.i = r.先 AND g.開 IN ('{', '[') AND z.z = r.後);
-- 値の類(字、正規、数、式)。真偽と null と undefined は値にしない。字と正規表現は、\ の逃がしを外し、正規表現は錨も外す
CREATE TABLE 値葉 AS SELECT S, o, 引, 鍵, row_number() OVER (PARTITION BY S, o ORDER BY 引, 路) - 1 AS i, 類, CASE 類 WHEN '数' THEN 数(replace(字, '_', ''))
      WHEN '式' THEN 字 ELSE ifnull((SELECT group_concat(value, '' ORDER BY key) FROM json_each(分ける(中, '\\(.)'))), '') END AS v, CASE WHEN 類 = '正規' THEN 字 END AS 素
  FROM (SELECT *, CASE 類 WHEN '正規' THEN (SELECT group_concat(value, '' ORDER BY key) FROM json_each(分ける(全部の語('^/(.*)/[a-z]*$', 字) ->> 0, '^\^|\$$'))) ELSE substr(字, 2, length(字) - 2) END AS 中 FROM (
    SELECT *, CASE WHEN 固 THEN '式'
        WHEN 字 REGEXP '^([''"])((?:\\.|(?!\1)[^\\])*)\1$' THEN '字'
        WHEN 字 REGEXP '^`((?:\\.|[^`\\])*)`$' THEN iif(instr(字, '${'), '式', '字')
        WHEN 字 REGEXP '^\/((?:\\.|\[(?:\\.|[^\]\\])*\]|[^\/\\])+)\/[a-z]*$' THEN '正規'
        WHEN 字 REGEXP '^-?\d[\d_.]*$' THEN '数' ELSE '式' END AS 類
      FROM 値節 WHERE 固 OR 字 NOT IN ('', 'true', 'false', 'null', 'undefined')));
CREATE TABLE 文 AS SELECT テ.f, テ.件, 道, s.n, s.行, d.本 AS 字, ifnull(相手.相手, '') AS 相手,
    substr(テ.注, 1, s.c) REGEXP '\bawait\s*$' AS 待つ,
    EXISTS (SELECT 1 FROM 祖 JOIN 条件括弧 g ON g.f = 祖.f AND g.o = 祖.o WHERE 祖.f = 的.f AND 祖.x = 的.i) AS 条件の中,
    -- 文の前の字。直前の ; か { か } から、expect の前まで
    substr(テ.裸, length(rtrim(substr(テ.注, 1, s.c), replace(replace(replace(substr(テ.注, 1, s.c), ';', ''), '{', ''), '}', ''))) + 1,
        s.c - length(rtrim(substr(テ.注, 1, s.c), replace(replace(replace(substr(テ.注, 1, s.c), ';', ''), '{', ''), '}', '')))) AS 前,
    位.位置
  FROM テ JOIN 文始 s ON s.f = テ.f JOIN 断 d ON d.S = s.id * 2 LEFT JOIN 相手 ON 相手.S = d.S JOIN 的 ON 的.f = s.f AND 的.n = s.n JOIN 位 ON 位.f = s.f AND 位.n = s.n;
-- 期待結果の番号ごとの範囲。注記の行から、次の注記(期待結果、手順の番号、外した項目)の前まで。「A か B」の行は、役割ごとのテストが同じ注記を持つので、注記のすべての出現を範囲にする
CREATE TABLE 本 AS SELECT f, x.key AS 行, x.value AS 字 FROM テ, json_each(分ける(素, '\n')) x;
CREATE TABLE 注記 AS SELECT f, 行, 刈る(字) AS 字, lead(行) OVER (PARTITION BY f ORDER BY 行) AS 次 FROM 本 WHERE 字 REGEXP '^\s*//\s*(?:期待結果 \d+\.|\d+\.|外した項目)';
CREATE TABLE 期項 AS SELECT テ.f, テ.件, 道, x.key AS k, x.value ->> '$.n' AS 番, x.value ->> '$."文"' AS 文, x.value AS o FROM テ, json_each(r, '$."項"') x;
CREATE TABLE 範 AS SELECT 期項.*, 注記.行 AS 始, coalesce(注記.次, 1e9) AS 終, row_number() OVER (PARTITION BY 期項.f ORDER BY k, 注記.行) AS 域,
    文 REGEXP '(出ない|表示されない|ない|消える)。?$' OR instr(文, 'が出ない') > 0 AS 無, json_array_length(全部の語('「([^「」]+)」', 文)) AS 値数
  FROM 期項 LEFT JOIN 注記 ON 注記.f = 期項.f AND 注記.字 IN (SELECT value FROM json_each(期項.o, '$."形"'));
CREATE TABLE 結 AS SELECT 文.f, 文.n, (SELECT min(域) FROM 範 WHERE 範.f = 文.f AND 文.行 - 1 > 始 AND 文.行 - 1 < 終) AS 域 FROM 文;
CREATE TABLE 文域 AS SELECT 文.*, 範.域, 範.番, 範.文 AS 期, 範.無, 範.値数, 文.道 || ':' || 文.行 || ': ' AS 頭 FROM 文 JOIN 結 USING (f, n) LEFT JOIN 範 ON 範.f = 文.f AND 範.域 = 結.域;
-- 突き合わせる値。マッチャー(.to<名前>()はすべての引数、getByText などと locator と filter は第 1 引数、getByRole は第 2 引数(第 1 引数は役割の語)を読む。オブジェクトは、キー name と hasText の値だけを読み、toEqual と toMatchObject ではすべての値を読む
CREATE TABLE 葉 AS SELECT 断.f, 断.n, 断.作 * 100000 + c.i AS c, c.名 AS 種, x.i, x.類, x.v, x.素 FROM 呼先 c JOIN 断 USING (S) JOIN 値葉 x ON x.S = c.S AND x.o = c.o
  WHERE CASE WHEN c.名 GLOB 'to[A-Z]*' THEN c.点 AND NOT 断.作 WHEN c.名 = 'getByRole' THEN x.引 = 1
      WHEN c.名 IN ('getByText', 'getByLabel', 'getByPlaceholder', 'getByTestId', 'locator', 'filter') THEN x.引 = 0 ELSE 0 END
    AND (c.名 IN ('toEqual', 'toMatchObject') OR NOT EXISTS (SELECT 1 FROM json_each(x.鍵) WHERE value NOT IN ('name', 'hasText')));
-- 欄: vals は突き合わせる値、vars は変数か式、partial は錨(^ と $)の両方を持たない正規表現、icase はフラグ i の正規表現、nums は数
CREATE TABLE 呼値 AS SELECT f, n, c, 種, i, 'vals' AS 欄, v FROM 葉 WHERE 種 <> 'locator' AND 類 IN ('字', '正規')
  UNION ALL SELECT f, n, c, 種, i, 'vars', v FROM 葉 WHERE 類 = '式'
  UNION ALL SELECT f, n, c, 種, i, 'partial', 素 FROM 葉 WHERE 種 <> 'locator' AND 類 = '正規' AND NOT (素 REGEXP '^/\^' AND 素 REGEXP '(?<!\\)\$/[a-z]*$')
  UNION ALL SELECT f, n, c, 種, i, 'icase', 素 FROM 葉 WHERE 類 = '正規' AND 素 REGEXP '/[a-z]*i[a-z]*$'
  UNION ALL SELECT f, n, c, 種, i, 'nums', v FROM 葉 WHERE 種 <> 'locator' AND 類 = '数'
  -- locator は、'text=…' と ':has-text("…")' の字だけを突き合わせる値にし、外側の引用符を外す
  UNION ALL SELECT f, n, c, 種, i, 'vals', iif(t REGEXP '^([''"]).*\1$', substr(t, 2, length(t) - 2), t) FROM (SELECT *, CASE WHEN v GLOB 'text=*' THEN substr(v, 6) ELSE (SELECT substr(value, 2, length(value) - 2) FROM json_each(全部の語(':has-text\((''.*?''(?=\))|".*?"(?=\)))', v)) WHERE key = 0) END AS t FROM 葉 WHERE 種 = 'locator' AND 類 IN ('字', '正規')) WHERE t IS NOT NULL;
CREATE TABLE 値の決まり(k INTEGER, 式 TEXT, 文 TEXT);
INSERT INTO 値の決まり VALUES
  (3, '\.\s*(?:catch|then|finally)\s*\(', '.catch( などを続けて、expect の失敗を捨てている'),
  (4, '\bexact\s*:\s*false\b', 'exact: false で部分の一致にしている'),
  (6, '\.\s*toContainText\s*\(\s*\[?\s*[''"`]', '突き合わせの値が文字列の toContainText で、部分の一致にしている(文字列の値は toHaveText で全体を確かめる)');
INSERT INTO 違 SELECT 11, f, 5, n, 1, 0, 頭 || 'await のない expect の文' FROM 文域 WHERE NOT 待つ;
INSERT INTO 違 SELECT 11, f, 5, n, 2, 0, 頭 || 'try か catch か条件の中の expect の文' FROM 文域 WHERE 条件の中 OR 前 REGEXP '^\s*(?:else\b|if\s*\()|&&|\|\||\?';
INSERT INTO 違 SELECT 11, f, 5, n, k, 0, 頭 || d.文 FROM 文域 JOIN 値の決まり d ON 字 REGEXP 式;
INSERT INTO 違 SELECT 11, f, 5, n, 5, x.key, 頭 || x.value || ' で一致を弱めている(突き合わせる値は、期待結果の値と一字一句同じ字で確かめる)' FROM 文域, json_each(全部の語('\b(ignoreCase|useInnerText)\b', 字)) x;
INSERT INTO 違 SELECT 11, f, 5, n, 7, 0, 頭 || 'expect の最初の引数がリテラルだけで、画面を確かめていない' FROM 文域 WHERE 相手 REGEXP '^(?:true|false|null|undefined|-?\d[\d_.]*|([''"`])[^''"`]*\1)$';
INSERT INTO 違 SELECT 11, f, 5, n, 8, 0, 頭 || '期待結果 ' || 番 || ' の expect の文が、テストの本体の最上段(入れ子の関数とブロックの外)にない(' || 位置 || ')' FROM 文域 WHERE 域 IS NOT NULL AND 位置 <> '';
INSERT INTO 違 SELECT 11, f, 5, n, 9, c * 1000000 + 段 * 100000 + i, 頭 || '確かめる文の ' || 種 || CASE 段 WHEN 1 THEN ' の突き合わせる値「' || v || '」が変数か式で、' || 文域.件 || ' の期待結果と照らせない'
    WHEN 2 THEN ' の正規表現「' || v || '」が錨(^ と $)を持たず、部分の一致にしている' ELSE ' の正規表現「' || v || '」がフラグ i を持ち、大文字と小文字を区別しない一致で弱めている' END
  FROM 呼値 JOIN 文域 USING (f, n), (SELECT 1 AS 段, 'vars' AS 欄 UNION ALL SELECT 2, 'partial' UNION ALL SELECT 3, 'icase') g USING (欄);
-- 突き合わせる値に許す値。準備と前提条件の「」の値と欄の全体、準備の「<名前>: <値>」の値、その番号の期待結果の「」の値と文。toHaveURL は、始まりの画面の URL と、その番号の期待結果の文の中の URL
CREATE TABLE 欄値 AS SELECT DISTINCT f, x.value AS v FROM テ, json_each(json_array(r ->> '$."準備"', r ->> '$."前提条件"')) b, json_each(json_insert(全部の語('「([^「」]+)」', b.value), '$[#]', b.value)) x WHERE x.value <> ''
  UNION SELECT f, 刈る(substr(x.value, instr(x.value, ': ') + 2)) FROM テ, json_each(分ける(r ->> '$."準備"', '。')) x WHERE instr(x.value, ': ') AND 刈る(substr(x.value, instr(x.value, ': ') + 2)) <> '';
CREATE TABLE 期値 AS SELECT DISTINCT f, 域, x.value AS v FROM 範, json_each(json_insert(全部の語('「([^「」]+)」', 文), '$[#]', 文)) x;
CREATE TABLE 許URL AS SELECT f, NULL AS 域, x.value AS u FROM テ, json_each(r, '$."始"') x UNION SELECT f, 域, x.value FROM 範, json_each(全部の語('(?:https?://[^\s「」、。()()]+|/[\w\-./?=&%:#]+)', 文)) x;
CREATE TABLE 突 AS SELECT f, n, c, 種, i AS v順, v FROM 呼値 WHERE 欄 = 'vals';
INSERT OR IGNORE INTO URL SELECT u FROM 許URL UNION SELECT v FROM 突 WHERE 種 = 'toHaveURL';
INSERT INTO 正 SELECT * FROM URLの形 WHERE u NOT IN (SELECT u FROM 正);
-- 遅れて終わる処理の「終わったことが分かる値」。待つ処理にだけ使う値なので、突き合わせる値に書いた違反の行に、そのことを添える
CREATE TABLE 待値 AS SELECT DISTINCT f, x.value AS v FROM テ, a, json_each(a.j, '$."種類"') k, json_each(全部の語('「([^「」]+)」', coalesce(全部の語('終わったことが分かる値: ([^。]*)', ifnull(k.value ->> '$.asyncWork', '')) ->> 0, ''))) x
  WHERE k.type = 'object' AND ifnull(k.value ->> '$.name', '') <> '' AND EXISTS (SELECT 1 FROM json_each(r) y WHERE y.type = 'text' AND y.key IN (SELECT value FROM json_each('["ID","対象","テスト観点","確かめること","テスト技法","前提条件","つながる前の行","準備","手順","期待結果"]')) AND instr(y.value, k.value ->> '$.name'));
INSERT INTO 違 SELECT 11, f, 5, n, 9, c * 1000000 + 400000 + v順, 頭 || '確かめる文の ' || 種 || ' の値「' || v || '」が、' || 件 || ' の' || CASE WHEN 種 = 'toHaveURL' THEN '始まりの画面とその番号の期待結果の文の URL' ELSE 'その番号の期待結果、準備、前提条件の「」の値か欄の値' END || 'と一字一句同じでない'
    || CASE WHEN EXISTS (SELECT 1 FROM 待値 w WHERE w.f = x.f AND w.v = x.v) THEN '(準備情報の データ.kinds の asyncWork の終わったことが分かる値は、期待結果を確かめる前の待つ処理(ロケーターの waitFor か、待つための部品の関数)にだけ使い、expect の突き合わせる値にしない)' ELSE '' END
  FROM 突 x JOIN 文域 USING (f, n) WHERE NOT CASE WHEN 種 = 'toHaveURL'
    THEN EXISTS (SELECT 1 FROM 許URL p JOIN 正 b ON b.u = p.u JOIN 正 g ON g.u = v WHERE p.f = x.f AND (p.域 IS NULL OR p.域 = 文域.域) AND (g.源 = '' OR g.源 = b.源) AND g.正 REGEXP b.型)
    ELSE EXISTS (SELECT 1 FROM 欄値 p WHERE p.f = x.f AND p.v = x.v) OR EXISTS (SELECT 1 FROM 期値 p WHERE p.f = x.f AND p.域 = 文域.域 AND p.v = x.v)
      OR (域 IS NOT NULL AND 値数 = 0 AND 種 NOT GLOB 'to*' AND length(v) >= 2 AND instr(期, v)) END;
INSERT INTO 違 SELECT 11, f, 5, n, 9, c * 1000000 + 500000 + i, 頭 || 'toHaveCount(' || 字(v) || ') の数が、' || 件 || ' のその番号の期待結果の文にない' FROM 呼値 JOIN 文域 USING (f, n)
  WHERE 欄 = 'nums' AND 種 = 'toHaveCount' AND NOT (域 IS NOT NULL AND (期 REGEXP '(?<!\d)' || 字(v) || '(?!\d)' OR (v = 0 AND 無)));
-- 打ち消す形で、期待結果の値を打ち消していないか。番号の範囲にない文では、すべての番号の値を、打ち消してはいけない値にする
INSERT INTO 違 SELECT 11, f, 5, n, 10, 0, 頭 || '打ち消す形(.not.、toBeHidden、toHaveCount(0) など)で、' || 件 || ' の期待結果の値を打ち消している' FROM 文域 t
  WHERE 字 REGEXP '\.\s*not\s*\.|\[\s*([''"`])not\1\s*\]|\.\s*toBeHidden\s*\(|\.\s*toHaveCount\s*\(\s*0\s*\)|\.\s*toBe\s*\(\s*false\s*\)|\bvisible\s*:\s*false\b' AND NOT ifnull(無, 0)
    AND EXISTS (SELECT 1 FROM 突 x JOIN 期値 p ON p.f = x.f AND p.v = x.v WHERE x.f = t.f AND x.n = t.n AND (t.域 IS NULL OR p.域 = t.域));
-- 期待結果の番号ごと
CREATE TABLE 域値 AS SELECT DISTINCT x.f, 域, x.n, v FROM 突 x JOIN 結 USING (f, n) WHERE 域 IS NOT NULL;
INSERT INTO 違 SELECT 11, f, 6, 域, 0, 0, 道 || ': 注記「// 期待結果 ' || 番 || '. ' || 文 || '」がない' FROM 範 WHERE 始 IS NULL;
CREATE TABLE 文なし AS SELECT f, 域 FROM 範 WHERE 始 IS NOT NULL AND NOT EXISTS (SELECT 1 FROM 文 WHERE 文.f = 範.f AND 文.行 - 1 > 始 AND 文.行 - 1 < 終);
INSERT INTO 違 SELECT 11, f, 6, 域, 0, 0, 道 || ':' || (始 + 1) || ': 期待結果 ' || 番 || ' の注記のあとに、expect の文がない' FROM 範 JOIN 文なし USING (f, 域);
INSERT INTO 違 SELECT 11, f, 6, 域, 1, x.key, 道 || ':' || (始 + 1) || ': 期待結果 ' || 番 || ' の「' || x.value || '」を、注記のあとの expect の文の突き合わせる値に持たない' FROM 範 r, json_each(o, '$."残る値"') x
  WHERE 始 IS NOT NULL AND (f, 域) NOT IN (SELECT f, 域 FROM 文なし) AND NOT EXISTS (SELECT 1 FROM 域値 g WHERE g.f = r.f AND g.域 = r.域 AND g.v = x.value);
-- 期待結果の文を「」の外の読点で分けた節
CREATE TABLE 節 AS SELECT f, 域, x.key AS k, 全部の語('「([^「」]+)」', x.value) AS q FROM 範, json_each(分ける(文, '(?<!「[^「」]*)、|、(?![^「」]*」)')) x WHERE 始 IS NOT NULL AND (f, 域) NOT IN (SELECT f, 域 FROM 文なし);
INSERT INTO 違 SELECT 11, f, 6, 域, 2, 節.k, 道 || ':' || (始 + 1) || ': 期待結果 ' || 番 || ' の「' || (SELECT group_concat(value, '」「' ORDER BY key) FROM json_each(q)) || '」を、1 つの expect の文で確かめていない(ラベルと値を別々の確かめに分けず、その項目の部品への 1 つの確かめで見る)' FROM 節 JOIN 範 USING (f, 域)
  WHERE json_array_length(q) >= 2 AND NOT EXISTS (SELECT 1 FROM json_each(q) y WHERE NOT EXISTS (SELECT 1 FROM 域値 g WHERE g.f = 節.f AND g.域 = 節.域 AND g.v = y.value))
    AND NOT EXISTS (SELECT 1 FROM 結 s WHERE s.f = 節.f AND s.域 = 節.域 AND NOT EXISTS (SELECT 1 FROM json_each(q) y WHERE NOT EXISTS (SELECT 1 FROM 域値 g WHERE g.f = s.f AND g.n = s.n AND g.v = y.value)));
-- ── session と credentials.user の利用者 ──
CREATE TABLE 試片 AS SELECT f, x.key / 5 AS n, x.key % 5 AS c, x.value AS v FROM テ, json_each(分ける(注, '(\btest\s*\(\s*([''"`])((?:(?!\2).)*)\2\s*,\s*\{([^}]*)\})')) x;
CREATE TABLE 試 AS SELECT f, n, 1 + sum(sum(CASE WHEN c < 2 THEN length(v) - length(replace(v, char(10), '')) ELSE 0 END)) OVER (PARTITION BY f ORDER BY n) - sum(CASE WHEN c = 1 THEN length(v) - length(replace(v, char(10), '')) ELSE 0 END) AS 行,
    max(CASE WHEN c = 3 THEN v END) AS 題, 刈る(全部の語('\bsession\s*:\s*([^,}]+)', ifnull(max(CASE WHEN c = 4 THEN v END), '')) ->> 0) AS 元 FROM 試片 GROUP BY f, n HAVING count(*) = 5;
CREATE TABLE 組 AS SELECT 試.*, CASE WHEN 元 REGEXP '^userFor\s*\(\s*([''"`])([^''"`]+)\1\s*\)$' THEN 分ける(元, '[''"`]') ->> 1 END AS 名 FROM 試 WHERE 元 IS NOT NULL;
INSERT INTO 違 SELECT 12, f, 1, n, 0, 0, 道 || ':' || 行 || ': テスト「' || 題 || '」の session ' || CASE WHEN 組.名 IS NULL THEN 'が「' || 元 || '」で、userFor(''<呼び名>'') の形でない(利用者は lib/users.mjs の userFor で呼び名から引く)'
    ELSE 'の呼び名「' || 組.名 || '」が、' || 件 || ' の前提条件の「だれ:」の呼び名(' || coalesce((SELECT group_concat(value, '、' ORDER BY key) FROM json_each(r, '$."許す呼び名"')), 'なし') || ')にない' END
  FROM 組 JOIN テ USING (f) WHERE 組.名 IS NULL OR 組.名 NOT IN (SELECT value FROM json_each(r, '$."許す呼び名"'));
CREATE TABLE 資片 AS SELECT f, 道, x.key AS n, x.value AS v, 1 + sum(length(x.value) - length(replace(x.value, char(10), ''))) OVER (PARTITION BY f ORDER BY x.key) AS 後の行 FROM テ, json_each(分ける(注, '(\bcredentials\s*\.\s*user\s*\((?!\s*userFor\s*\(\s*([''"`])[^''"`]+\2\s*\)\s*\))[^\n]*)')) x;
INSERT INTO 違 SELECT 12, f, 2, n, 0, 0, 道 || ':' || (後の行 - (length(v) - length(replace(v, char(10), '')))) || ': credentials.user( の引数が「' || 刈る(分ける(v, '^credentials\s*\.\s*user\s*\(|\)[^)]*$') ->> 1) || '」で、userFor(''<呼び名>'') の形でない' FROM 資片 WHERE n % 3 = 1;
CREATE TABLE 役 AS SELECT f, 道, x.key AS k, x.value ->> '$[0]' AS 呼, y.key AS i, y.value ->> '$[0]' AS 役, json_array_length(x.value, '$[1]') AS 数 FROM テ, json_each(r, '$."役"') x, json_each(x.value, '$[1]') y;
INSERT INTO 違 SELECT 12, f, 3, k, i, 0, 道 || ': 呼び名「' || 呼 || '」' || CASE WHEN 数 = 1 THEN 'は、利用者の呼び名.json で役割「' || 役 || '」に引くので、session を userFor(''' || 役 || ''') にする'
    ELSE 'の役割「' || 役 || '」のテストがない(「A か B」の行は、役割を 1 つに選ばず、役割ごとに、題名の末尾が「(<役割>)」で session が userFor(''' || 役 || ''') のテストを書く)' END
  FROM 役 r WHERE CASE WHEN 数 = 1 THEN 役 <> 呼 AND EXISTS (SELECT 1 FROM 組 WHERE 組.f = r.f AND 組.名 = 呼) ELSE NOT EXISTS (SELECT 1 FROM 組 WHERE 組.f = r.f AND 組.名 = 役 AND substr(題, -length(役) - 2) = '(' || 役 || ')') END;
-- ── まとめ ──
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '静的な確かめ', '呼び出しの誤り: ' || 誤 || char(10) || '理由: 静的な確かめのスクリプトの呼び出しが誤っているか、読むファイルがない(呼び出しの誤り: ' || 誤 || ')。' || char(10)
    || 'ユーザーが次にすること: `' || ifnull(j ->> '$."今"', '<e2e のフォルダ>') || '/cases/' || ifnull(s, '<工程>') || '/` と `e2e.config.ts` と `info/準備情報.json` と、場所のファイル `cases/' || ifnull(s, '<工程>') || '/テストケースの場所.json` と、その欄が指す元のテストケースの JSON があるかと、`secrets/` のファイルを読めるかを確かめてから、もう一度実行する。', NULL, 2
  FROM a WHERE 誤 IS NOT NULL;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '表示', json_insert(json((SELECT json_group_array(文 ORDER BY 節, f, 段, n, k, i) FROM 違)), '$[#]', CASE WHEN EXISTS (SELECT 1 FROM 違) THEN '問題あり: 静的な確かめ ' || (SELECT count(*) FROM 違) || ' 件' ELSE '問題なし: 静的な確かめ' END)
  UNION ALL SELECT '終了', CAST(EXISTS (SELECT 1 FROM 違) AS TEXT);
