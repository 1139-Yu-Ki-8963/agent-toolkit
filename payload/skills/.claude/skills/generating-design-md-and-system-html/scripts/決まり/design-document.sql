-- 目的: DESIGN.md の文を、front matter、節(## )、規則の塊(### )の行と、front matter のトークンに分けた表にする。ほかの決まりが「-- 先に:」で読み、表「文書」に文を 1 行入れると、残りの表が埋まる
-- 使い方: INSERT INTO 文書 VALUES('<どれ>', <全文>)
-- 書くもの: 表 文書の行(部は front か body。節は 0 が最初の「## 」の前、塊は 0 が節の最初の「### 」の前。見出しは、2 が「## 」、3 が「### 」、ほかは 0)、表 文書の節、表 文書のトークン(名は colors.primary の形。囲みの引用符と後ろの注を除いた値)
-- 終了コード: なし
CREATE TABLE 文書(どれ TEXT PRIMARY KEY, 文 TEXT);
CREATE TABLE 生の行(どれ TEXT, i INTEGER, l TEXT, 部 TEXT, 囲み TEXT, PRIMARY KEY (どれ, i));
CREATE TABLE 文書の節(どれ TEXT, 節 INTEGER, i INTEGER, 題 TEXT, PRIMARY KEY (どれ, 節));
CREATE TABLE 文書の行(どれ TEXT, i INTEGER, l TEXT, 部 TEXT, 見出し INTEGER, 節 INTEGER, 塊 INTEGER, 番号 TEXT, PRIMARY KEY (どれ, i));
CREATE TABLE キー(どれ TEXT, i INTEGER, 深さ INTEGER, キー TEXT, 値 TEXT, 名 TEXT, 上 INTEGER, PRIMARY KEY (どれ, i));
CREATE INDEX キーの上 ON キー(どれ, 上);
CREATE VIEW 文書のトークン(どれ, i, 名, 値, 行) AS SELECT k.どれ, k.i, k.名, k.値, 刈る(l) FROM キー k JOIN 生の行 USING (どれ, i) WHERE k.値 <> '' AND regexp('^(colors|typography|rounded|spacing|components)\.', k.名);
CREATE TRIGGER 文書を分ける AFTER INSERT ON 文書 WHEN NEW.文 IS NOT NULL BEGIN
  -- 先頭の BOM と CRLF と、末尾の改行 1 つを除く。
  INSERT INTO 生の行 SELECT NEW.どれ, key, value, 'body', NULL FROM json_each(分ける(replace(CASE WHEN substr(NEW.文, 1, 1) = char(65279) THEN substr(NEW.文, 2) ELSE NEW.文 END, char(13, 10), char(10)), '\n'));
  DELETE FROM 生の行 WHERE どれ = NEW.どれ AND l = '' AND i = (SELECT max(i) FROM 生の行 WHERE どれ = NEW.どれ);
  UPDATE 生の行 SET 部 = CASE WHEN i = 0 OR i = e THEN '---' ELSE 'front' END FROM (SELECT min(i) AS e FROM 生の行 WHERE どれ = NEW.どれ AND i > 0 AND 刈る(l) = '---')
    WHERE どれ = NEW.どれ AND i <= e AND 刈る((SELECT l FROM 生の行 WHERE どれ = NEW.どれ AND i = 0)) = '---';
  -- コードブロックの中の見出しを数えないように、囲みの行の後ろの状態(開いた囲みの字。閉じたら空)を、囲みの行だけをたどって決める。
  UPDATE 生の行 SET 囲み = c FROM (WITH RECURSIVE f(n, i, c) AS (SELECT row_number() OVER (ORDER BY i), i, substr(ltrim(刈る(l)), 1, 1) FROM 生の行 WHERE どれ = NEW.どれ AND 部 = 'body' AND regexp('^\s*(```|~~~)', l)),
    s(n, i, c) AS (SELECT n, i, c FROM f WHERE n = 1 UNION ALL SELECT f.n, f.i, CASE WHEN s.c = '' THEN f.c WHEN s.c = f.c THEN '' ELSE s.c END FROM s JOIN f ON f.n = s.n + 1) SELECT i AS j, c FROM s) WHERE どれ = NEW.どれ AND i = j;
  INSERT INTO 文書の行 SELECT どれ, i, l, 部, 見出し, sum(見出し = 2) OVER (ORDER BY i), sum(見出し = 3) OVER (PARTITION BY 節 ORDER BY i), CASE WHEN 見出し = 3 THEN json_extract(全部の語('^###\s+(\S+?-\d{2,}): ', l), '$[0]') END
    FROM (SELECT *, sum(見出し = 2) OVER (ORDER BY i) AS 節 FROM (SELECT *, CASE WHEN 部 <> 'body' OR ifnull((SELECT b.囲み FROM 生の行 b WHERE b.どれ = a.どれ AND b.i = a.j), '') <> '' THEN 0
      WHEN regexp('^##\s+\S', l) THEN 2 WHEN regexp('^###\s', l) THEN 3 ELSE 0 END AS 見出し FROM (SELECT *, max(CASE WHEN 囲み IS NOT NULL THEN i END) OVER (ORDER BY i) AS j FROM 生の行 WHERE どれ = NEW.どれ) a));
  INSERT INTO 文書の節 SELECT どれ, 節, i, json_extract(全部の語('^##\s+(.+?)\s*$', l), '$[0]') FROM 文書の行 WHERE どれ = NEW.どれ AND 見出し = 2;
  INSERT INTO キー SELECT どれ, i, length(l) - length(ltrim(l, ' ')), json_extract(全部の語('^ *(?:"[^"]*"|''[^'']*''|[^\s:#-][^:]*):(?:\s+(.*))?$', l), '$[0]'), NULL, NULL, NULL
    FROM 生の行 WHERE どれ = NEW.どれ AND 部 = 'front' AND regexp('^ *("[^"]*"|''[^'']*''|[^\s:#-][^:]*):(\s+(.*))?$', l);
  UPDATE キー SET 値 = 刈る(CASE WHEN キー = l AND NOT regexp(':\s', l) THEN '' ELSE キー END), キー = 刈る(json_extract(全部の語('^ *("[^"]*"|''[^'']*''|[^\s:#-][^:]*):(?:\s|$)', l), '$[0]')) FROM 生の行 r WHERE r.どれ = キー.どれ AND r.i = キー.i AND キー.どれ = NEW.どれ;
  UPDATE キー SET キー = 刈る(CASE WHEN substr(キー, 1, 1) IN ('"', '''') THEN substr(キー, 2, length(キー) - 2) ELSE キー END), 値 = CASE WHEN regexp('^"[^"]*"', 値) THEN json_extract(全部の語('^"([^"]*)"', 値), '$[0]') WHEN regexp('^''[^'']*''', 値) THEN json_extract(全部の語('^''([^'']*)''', 値), '$[0]') ELSE json_extract(全部の語('^([\s\S]*?)(?:\s+#.*)?$', 値), '$[0]') END WHERE どれ = NEW.どれ;
  UPDATE キー SET 上 = (SELECT p.i FROM キー p WHERE p.どれ = キー.どれ AND p.i < キー.i AND p.深さ < キー.深さ ORDER BY p.i DESC LIMIT 1) WHERE どれ = NEW.どれ;
  UPDATE キー SET 名 = n FROM (WITH RECURSIVE t(i, n) AS (SELECT i, キー FROM キー WHERE どれ = NEW.どれ AND 上 IS NULL UNION ALL SELECT k.i, t.n || '.' || k.キー FROM t JOIN キー k ON k.どれ = NEW.どれ AND k.上 = t.i) SELECT i AS j, n FROM t) WHERE どれ = NEW.どれ AND i = j;
END;
