-- TypeScript のコードの字から、画面を開く呼び出しと、読む部品を集める一般の事実。合否は読む側の決まりが決める
-- 入力(読む側が先に作る): 表 コード(f INTEGER PRIMARY KEY, 道 TEXT, 本文 TEXT)。出力や理由に出してはいけない値は、伏せた本文を入れる
-- 伏せた字(任意): 表 伏字(f INTEGER PRIMARY KEY, 本文 TEXT)。出してはいけない値を、字の位置を変えずに別の字にした本文。呼び出しは 本文 から読み、出る url、字、部品は 伏字 から取る
-- 出る表: 開呼(f, 位, 行, url, 字) と 読部(f, 位, 行, 部品, 元, 字)。元は伏せていない部品の字で、判定だけに使い、出さない。位は字の位置(0 始まり)、行は 1 始まり。どちらも (f, 位) の順がファイルの中の順
-- 開呼: url は、第 1 引数が文字列のリテラルだけのときの字(${…} は U+F8FF の 1 字)。違反の形(呼び出しでない参照、式の URL、history、setContent ほか)は url が NULL
-- 読部: 型だけの import と export は入れない。部品は、文字列のリテラルでないときと createRequire のときは NULL
-- 位置を JavaScript の字とそろえるため、2 単位の字は 1 字に置き換えて読む
CREATE TABLE IF NOT EXISTS 伏字(f INTEGER PRIMARY KEY, 本文 TEXT);
CREATE TABLE 原(f INTEGER PRIMARY KEY, t TEXT, s TEXT, b TEXT, 行 TEXT, 隠 TEXT, 隠行 TEXT);
INSERT INTO 原 SELECT f, 本文, JS空白(q), JS空白(q, 1), 分ける(本文, '\n'), 隠, 分ける(隠, '\n') FROM (SELECT f, コード.本文, coalesce(伏字.本文, コード.本文) AS 隠,
  (SELECT group_concat(value, char(65533) ORDER BY key) FROM json_each(分ける(コード.本文, '[\u{10000}-\u{10FFFF}]'))) AS q FROM コード LEFT JOIN 伏字 USING (f));

-- 型ごとの当たり。型は外側の括弧 1 つだけを持つので、分けた結果の奇数番目が当たりになる
CREATE TABLE 型(種 TEXT PRIMARY KEY, re TEXT);
INSERT INTO 型 VALUES
  ('宣言', '(\b(?:const|let|var)\s+[A-Za-z_$][\w$]*\s*=\s*(?:await\s+)?[^;\n]*)'),
  ('分割', '(\{[^{}]*\}\s*(?:=(?![=>])\s*(?:await\s+)?(?:[A-Za-z_$][\w$.]*)?|\)\s*=>|\)\s*\{|,))'),
  ('呼', '(\.\s*(?:open|goto|navigate|visit)(?![\w$])|\[\s*(?:''(?:open|goto|navigate|visit)''|"(?:open|goto|navigate|visit)"|`(?:open|goto|navigate|visit)`)\s*\]|(?<![.\w$])(?:open|goto)(?![\w$])|\blocation\s*\.\s*(?:assign|replace)(?![\w$]))'),
  ('添字', '(\[[^\]\n]*\]\s*\()'),
  ('代入', '(\blocation\s*(?:(?:\.\s*[\w$]+|\[[^\]\n]*\])\s*)*=(?![=>]))'),
  ('添代', '(\[\s*(?:''location''|"location"|`location`)\s*\]\s*(?:(?:\.\s*[\w$]+|\[[^\]\n]*\])\s*)*=(?![=>]))'),
  ('履歴', '(\bhistory\s*\.\s*(?:pushState|replaceState)\s*\()'),
  ('差替', '(\.\s*(?:setContent|route)\s*\()'),
  ('中で', '(\b(?:evaluate|addInitScript)\s*\()'),
  ('受分', '(\{[^{}]*\}\s*=(?![=>])\s*(?:await\s+)?[A-Za-z_$][\w$.]*)'),
  ('読', '(\b(?:import|export)\b[^;''"`]*?\bfrom\s*(?:''[^''"\n]*''|"[^''"\n]*")|\bimport\s*(?:''[^''"\n]*''|"[^''"\n]*")|\b(?:import|require)\s*\(\s*(?:(?:''[^''"\n]*''|"[^''"\n]*")\s*,?\s*\)|(?![''"]))|\bcreateRequire\s*\()'),
  ('括', '([()])');
CREATE TABLE 字当(種 TEXT, f INTEGER, p INTEGER, m TEXT, PRIMARY KEY(種, f, p));
INSERT INTO 字当 SELECT 種, f, p, m FROM (
  SELECT 型.種, 原.f, x.key AS k, x.value AS m, sum(length(x.value)) OVER (PARTITION BY 型.種, 原.f ORDER BY x.key) - length(x.value) AS p
  FROM 原, 型, json_each(分ける(原.s, 型.re)) x WHERE 型.種 <> '括') WHERE k % 2 = 1;
-- 括弧は、文字列の中を空白にした字で数える
INSERT INTO 字当 SELECT '括', f, p, m FROM (
  SELECT 原.f, x.key AS k, x.value AS m, sum(length(x.value)) OVER (PARTITION BY 原.f ORDER BY x.key) - length(x.value) AS p
  FROM 原, 型, json_each(分ける(原.b, 型.re)) x WHERE 型.種 = '括') WHERE k % 2 = 1;

-- 画面の受け手の名前。宣言と分割代入を、書かれた順に 3 回たどる(宣言は名前を外すこともあるので順番が要る)
CREATE TABLE 名項(f INTEGER, n INTEGER, 足 TEXT, 根 TEXT, 消 TEXT, 常 INTEGER, PRIMARY KEY(f, n));
INSERT INTO 名項 SELECT f, row_number() OVER (PARTITION BY f ORDER BY 段, p, k), 足, 根, 消, 常 FROM (
  SELECT f, 0 AS 段, p, 0 AS k, 名 AS 足,
      CASE WHEN NOT 初 REGEXP '^\s*[A-Za-z_$][\w$]*\s*\(' THEN 全部の語('^\s*([A-Za-z_$][\w$]*)', 初) ->> 0 END AS 根,
      CASE WHEN 名 IN ('app', 'page', 'window', 'location') AND 初 REGEXP '^\s*([''"`\d\[{]|true\b|false\b|null\b)' THEN 名 END AS 消, 0 AS 常
    FROM (SELECT f, p, 全部の語('^(?:const|let|var)\s+([A-Za-z_$][\w$]*)', m) ->> 0 AS 名, 全部の語('^(?:const|let|var)\s+[A-Za-z_$][\w$]*\s*=\s*(?:await\s+)?([^;\n]*)', m) ->> 0 AS 初 FROM 字当 WHERE 種 = '宣言')
  UNION ALL
  SELECT f, 1, p, k, coalesce(全部の語('^[A-Za-z_$][\w$]*\s*:\s*([A-Za-z_$][\w$]*)', part) ->> 0, 鍵), 全部の語('^\s*([A-Za-z_$][\w$]*)', coalesce(元, '')) ->> 0, NULL, 鍵 IN ('app', 'page')
    FROM (SELECT f, p, x.key AS k, 刈る(x.value) AS part, 全部の語('^([A-Za-z_$][\w$]*)', 刈る(x.value)) ->> 0 AS 鍵,
        全部の語('^\{[^{}]*\}\s*=\s*(?:await\s+)?([A-Za-z_$][\w$.]*)', m) ->> 0 AS 元
      FROM 字当, json_each(分ける(全部の語('^\{([^{}]*)\}', m) ->> 0, ',')) x WHERE 種 = '分割')
    WHERE 鍵 IS NOT NULL);
CREATE TABLE 名(f INTEGER PRIMARY KEY, 列 TEXT);
INSERT INTO 名 WITH RECURSIVE 数(f, n) AS (SELECT f, count(*) FROM 名項 GROUP BY f),
  歩(f, i, 列) AS (
    SELECT f, 0, ',app,page,window,location,' FROM 原
    UNION ALL
    SELECT 歩.f, 歩.i + 1, CASE
        WHEN 名項.常 OR instr(歩.列, ',' || 名項.根 || ',') THEN CASE WHEN instr(歩.列, ',' || 名項.足 || ',') THEN 歩.列 ELSE 歩.列 || 名項.足 || ',' END
        WHEN 名項.消 IS NOT NULL THEN replace(歩.列, ',' || 名項.消 || ',', ',')
        ELSE 歩.列 END
      FROM 歩 JOIN 数 ON 数.f = 歩.f JOIN 名項 ON 名項.f = 歩.f AND 名項.n = 歩.i % 数.n + 1 WHERE 歩.i < 3 * 数.n)
  SELECT f, 列 FROM 歩 WHERE i = 3 * coalesce((SELECT n FROM 数 WHERE 数.f = 歩.f), 0);

-- 当たりの位置の前の「.」でつないだ名前の列。受: 画面の操作の受け手か。場: location の持ち主が画面の受け手か大域の名前か。添: ['location'] の代入の受け手か
CREATE TABLE 鎖 AS SELECT 種, f, p, CASE WHEN 前 REGEXP '[)\]]\??\s*$' THEN NULL ELSE 全部の語('[A-Za-z_$][\w$]*',
    coalesce(全部の語('((?:[A-Za-z_$][\w$]*\??\s*(?<!\.)\.\s*)*[A-Za-z_$][\w$]*\??\s*)$', 前) ->> 0, '')) END AS c
  FROM (SELECT 字当.種, 字当.f, 字当.p, substr(原.s, max(1, 字当.p - 399), min(字当.p, 400)) AS 前 FROM 字当 JOIN 原 USING (f) WHERE 字当.種 IN ('呼', '添字', '代入', '添代'));
CREATE TABLE 受(種 TEXT, f INTEGER, p INTEGER, 受 INTEGER, 場 INTEGER, 添 INTEGER, PRIMARY KEY(種, f, p));
INSERT INTO 受 SELECT 種, f, p,
    c IS NULL OR (json_array_length(c) > 0 AND (instr(列, ',' || (c ->> 0) || ',') > 0 OR EXISTS (SELECT 1 FROM json_each(c) WHERE key > 0 AND value IN ('app', 'page')))),
    c IS NOT NULL AND CASE WHEN json_array_length(c) = 0 THEN instr(列, ',location,') > 0 ELSE instr(列, ',' || (c ->> 0) || ',') > 0 OR (c ->> 0) IN ('window', 'document', 'globalThis', 'self') END,
    c IS NULL OR coalesce(instr(列, ',' || (c ->> 0) || ',') > 0 OR (c ->> 0) IN ('window', 'document', 'globalThis', 'self'), 0)
  FROM 鎖 JOIN 名 USING (f);

-- 画面を開く呼び出し。at から後ろを順に読む
CREATE TABLE 呼前 AS SELECT 字当.f, 字当.p, 字当.m, 字当.p + length(字当.m) AS e FROM 字当 JOIN 原 USING (f) JOIN 受 USING (種, f, p)
  WHERE 字当.種 = '呼' AND substr(原.b, 字当.p + 1, 1) = substr(原.s, 字当.p + 1, 1)
    AND CASE WHEN substr(字当.m, 1, 1) IN ('.', '[') THEN 受.受 WHEN 字当.m GLOB 'location*' THEN 受.場 ELSE (SELECT instr(列, ',' || 字当.m || ',') > 0 FROM 名 WHERE 名.f = 字当.f) END;
CREATE TABLE 呼括 AS SELECT f, p, m, e + length(全部の語('^\s*', substr(s, e + 1)) ->> 0) AS a FROM 呼前 JOIN 原 USING (f);
CREATE TABLE 呼引 AS SELECT f, p, m, a, substr(s, a + 1, 1) = '(' AS 括,
    a + 1 + length(全部の語('^\s*', substr(s, a + 2)) ->> 0) AS g FROM 呼括 JOIN 原 USING (f)
  WHERE NOT (m IN ('open', 'goto') AND substr(s, a + 1) REGEXP '^\??\s*:(?!:)');
CREATE TABLE 呼頭 AS SELECT f, p, a, 括, g + length(coalesce(全部の語('^process\s*\.\s*env\s*\.\s*[A-Za-z_$][\w$]*\s*\+\s*', substr(s, g + 1)) ->> 0, '')) AS h FROM 呼引 JOIN 原 USING (f);
CREATE TABLE 呼字 AS SELECT f, p, a, 括, h, substr(s, h + 1, 1) AS q,
    全部の語(CASE substr(s, h + 1, 1) WHEN '''' THEN '^''(?:\\[\s\S]|[^''\\])*''' WHEN '"' THEN '^"(?:\\[\s\S]|[^"\\])*"' WHEN '`' THEN '^`(?:\\[\s\S]|[^`\\])*`' ELSE '(?!)' END, substr(s, h + 1)) ->> 0 AS 全
  FROM 呼頭 JOIN 原 USING (f);
CREATE TABLE 呼中 AS SELECT f, p, a, 括, q, 全, h + length(全) AS 後,
    h + 1 + length(coalesce(全部の語('^\$\{\s*process\s*\.\s*env\s*\.\s*[A-Za-z_$][\w$]*\s*\}', coalesce(substr(全, 2, length(全) - 2), '')) ->> 0, '')) AS 始,
    length(全) - 2 - length(coalesce(全部の語('^\$\{\s*process\s*\.\s*env\s*\.\s*[A-Za-z_$][\w$]*\s*\}', coalesce(substr(全, 2, length(全) - 2), '')) ->> 0, '')) AS 長
  FROM 呼字;
CREATE TABLE 呼判 AS SELECT f, p, a, 括, q, substr(t, 始 + 1, 長) AS lit,
    括 AND (全 IS NULL OR NOT substr(s, 後 + 1) REGEXP '^\s*,?\s*\)'
      OR (q = '`' AND EXISTS (SELECT 1 FROM json_each(全部の語('\$\{([^}]*)\}', coalesce(substr(t, 始 + 1, 長), ''))) WHERE value REGEXP '[''"`?#&]'))) AS 式
  FROM 呼中 JOIN 原 USING (f);

-- 違反と呼び出し。段は、同じ位置に 2 つの形が当たったときに先に取る順。始と長は、字として出す範囲(1 始まり)。始が NULL の行は、あとで行の字を入れる
CREATE TABLE 候(f INTEGER, p INTEGER, 段 INTEGER, url TEXT, 始 INTEGER, 長 INTEGER);
INSERT INTO 候 SELECT f, p, 1, NULL, NULL, NULL FROM 呼判 WHERE NOT 括;
INSERT INTO 候 SELECT f, p, 1, NULL, g + 1 + length(全部の語('^\s*', x) ->> 0), length(刈る(x)) FROM (
  SELECT f, p, g, (SELECT group_concat(value, '' ORDER BY key) FROM json_each(分ける(分ける(substr(s, g + 1), '\n') ->> 0, '\)\s*;?\s*$'))) AS x
  FROM (SELECT f, p, s, a + 1 + length(全部の語('^\s*', substr(s, a + 2)) ->> 0)
        + length(coalesce(全部の語('^process\s*\.\s*env\s*\.\s*[A-Za-z_$][\w$]*\s*\+\s*', substr(s, a + 2 + length(全部の語('^\s*', substr(s, a + 2)) ->> 0))) ->> 0, '')) AS g
      FROM 呼判 JOIN 原 USING (f) WHERE 括 AND 式));
-- 文字列の URL。テンプレートの ${…} は、伏せていない字で範囲を決めて、U+F8FF の 1 字にする
INSERT INTO 候 SELECT f, p, 1, CASE WHEN q = '`' THEN
    (SELECT group_concat(CASE WHEN key % 2 THEN char(63743) ELSE substr(隠, 始 + 1 + 前, length(value)) END, '' ORDER BY key)
      FROM (SELECT key, value, sum(length(value)) OVER (ORDER BY key) - length(value) AS 前 FROM json_each(分ける(lit, '(\$\{[^}]*\})'))))
    ELSE substr(隠, 始 + 1, 長) END, 始 + 1, 長 FROM 呼判 JOIN (SELECT f, p, 始, 長 FROM 呼中) USING (f, p) JOIN 原 USING (f) WHERE 括 AND NOT 式;
-- 組み立てた添字の呼び出し
INSERT INTO 候 SELECT f, p, 2, NULL, NULL, NULL FROM 字当 JOIN 原 USING (f) JOIN 受 USING (種, f, p)
  WHERE 種 = '添字' AND 受 AND substr(b, p + 1, 1) = substr(s, p + 1, 1)
    AND NOT substr(b, p + 2, length(全部の語('^\[([^\]\n]*)\]', m) ->> 0)) REGEXP '^\s*(?:''[^''"`]*''|"[^''"`]*"|`[^''"`]*`)\s*$';
-- location への代入(宣言を除く)
INSERT INTO 候 SELECT f, p, 3, NULL, NULL, NULL FROM 字当 JOIN 原 USING (f) JOIN 受 USING (種, f, p)
  WHERE 種 = '代入' AND 場 AND substr(b, p + 1, 1) = substr(s, p + 1, 1) AND NOT substr(s, 1, p) REGEXP '\b(?:const|let|var)\s+$';
INSERT INTO 候 SELECT f, p, 4, NULL, NULL, NULL FROM 字当 JOIN 原 USING (f) JOIN 受 USING (種, f, p) WHERE 種 = '添代' AND 添 AND substr(b, p + 1, 1) = substr(s, p + 1, 1);
INSERT INTO 候 SELECT f, p, CASE 種 WHEN '履歴' THEN 5 ELSE 6 END, NULL, NULL, NULL FROM 字当 JOIN 原 USING (f) WHERE 種 IN ('履歴', '差替') AND substr(b, p + 1, 1) = substr(s, p + 1, 1);
-- ブラウザの中で動かす字。呼び出しの括弧の中の、文字列の中身だけを残した字に、画面を動かす語があるか
CREATE TABLE 深(f INTEGER, p INTEGER, m TEXT, d INTEGER, PRIMARY KEY(f, p));
INSERT INTO 深 SELECT f, p, m, sum(CASE m WHEN '(' THEN 1 ELSE -1 END) OVER (PARTITION BY f ORDER BY p) FROM 字当 WHERE 種 = '括';
CREATE TABLE 中 AS SELECT 字当.f, 字当.p, 字当.p + length(字当.m) - 1 AS a FROM 字当 JOIN 原 USING (f) WHERE 字当.種 = '中で' AND substr(b, 字当.p + 1, 1) = substr(s, 字当.p + 1, 1);
INSERT INTO 候 SELECT f, p, 7, NULL, NULL, NULL FROM (
  SELECT 中.f, 中.p, 中.a, 原.s, 原.b, coalesce((SELECT min(z.p) + 1 FROM 深 o, 深 z WHERE o.f = 中.f AND o.p = 中.a AND z.f = 中.f AND z.p > 中.a AND z.d = o.d - 1), length(原.b)) AS z FROM 中 JOIN 原 USING (f)) c
  WHERE (SELECT group_concat(CASE WHEN substr(c.b, c.a + x.key + 1, 1) = x.value THEN ' ' ELSE x.value END, '' ORDER BY x.key) FROM json_each(分ける(substr(c.s, c.a + 1, c.z - c.a), '')) x) REGEXP 'location|goto\s*\(|open\s*\(';
-- open、goto、location を受ける分割代入
INSERT INTO 候 SELECT f, p, 8, NULL, NULL, NULL FROM (
  SELECT f, p, 列, 分ける(全部の語('([A-Za-z_$][\w$.]*)$', m) ->> 0, '\.') AS c FROM 字当 JOIN 原 USING (f) JOIN 名 USING (f)
  WHERE 種 = '受分' AND substr(b, p + 1, 1) = substr(s, p + 1, 1) AND substr(b, p + 1, length(m)) REGEXP '(?<![.\w$])(?:open|goto|location)(?![\w$])')
  WHERE instr(列, ',' || 刈る(c ->> 0) || ',') > 0 OR EXISTS (SELECT 1 FROM json_each(c) WHERE key > 0 AND 刈る(value) IN ('app', 'page'));

-- 字は、伏せた本文の同じ範囲から取る。注記を空白にした位置は空白にする
CREATE TABLE 開呼(f INTEGER, 位 INTEGER, 行 INTEGER, url TEXT, 字 TEXT, PRIMARY KEY(f, 位));
INSERT OR IGNORE INTO 開呼 SELECT f, p, 行, url, CASE WHEN 始 IS NULL THEN 刈る(隠行 ->> (行 - 1)) ELSE
    (SELECT coalesce(group_concat(CASE WHEN value = ' ' AND substr(t, 始 + key, 1) <> ' ' THEN ' ' ELSE substr(隠, 始 + key, 1) END, '' ORDER BY key), '') FROM json_each(分ける(substr(s, 始, 長), ''))) END FROM (
  SELECT 候.f, 候.p, 候.段, 候.url, 候.始, 候.長, 原.t, 原.s, 原.隠, 原.隠行, length(substr(原.s, 1, 候.p)) - length(replace(substr(原.s, 1, 候.p), char(10), '')) + 1 AS 行 FROM 候 JOIN 原 USING (f)) ORDER BY f, p, 段;

CREATE TABLE 読部(f INTEGER, 位 INTEGER, 行 INTEGER, 部品 TEXT, 元 TEXT, 字 TEXT, PRIMARY KEY(f, 位));
INSERT INTO 読部 SELECT f, p, length(substr(s, 1, p)) - length(replace(substr(s, 1, p), char(10), '')) + 1,
    CASE WHEN 元 IS NOT NULL THEN substr(隠, p + 2 + length(全部の語('^[^''"]*', m) ->> 0), length(元)) END, 元,
    (SELECT coalesce(group_concat(CASE WHEN value = ' ' AND substr(t, p + 1 + key, 1) <> ' ' THEN ' ' ELSE substr(隠, p + 1 + key, 1) END, '' ORDER BY key), '') FROM json_each(分ける(刈る(分ける(substr(s, p + 1), '\n') ->> 0), '')))
  FROM (SELECT f, p, m, s, t, 隠, CASE WHEN m NOT GLOB 'createRequire*' THEN 全部の語('[''"]([^''"\n]*)[''"]', m) ->> 0 END AS 元
    FROM 字当 JOIN 原 USING (f) WHERE 種 = '読' AND NOT m REGEXP '^(?:import|export)\s+type\b');
