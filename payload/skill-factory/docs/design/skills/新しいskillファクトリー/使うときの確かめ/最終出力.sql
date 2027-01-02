-- 使い方: node 確かめる.mjs 最終出力.sql skill:=<SKILL.md> 作業:=<作業フォルダ> [埋:<名前>:=<値>]
-- check-final-outputs.mjs の置き換え(配るスキルの全部で使う)。入力: skill:=<SKILL.md> 作業:=<作業フォルダ> 埋:<名前>:=<値>…
CREATE VIEW 文書の行 AS SELECT j.key AS n, j.value AS s FROM 値 v, json_each(全部の語('(?:^|\n)([^\r\n]*)', 全文(v.値))) j WHERE v.名前 = 'skill';
CREATE VIEW 見出し AS SELECT min(n) AS a FROM 文書の行 WHERE 刈る(s) = '### 最終出力';
CREATE VIEW 表 AS SELECT n, 表のセル(s) AS c FROM 文書の行, 見出し WHERE n > a AND n < ifnull((SELECT min(n) FROM 文書の行 x WHERE x.n > a AND x.s LIKE '#%'), 1000000000);
CREATE VIEW 出力の行 AS SELECT n, c ->> 0 AS 名, c ->> 1 AS 種類, c ->> 2 AS 見分け, c ->> 3 AS ゼロ可 FROM 表 WHERE json_array_length(c) = 4 AND c ->> 1 IN ('ファイル', 'フォルダ');
-- 逆引用符の中の字(1 つ目がパス)。逆引用符がないときは、括弧の前まで
CREATE VIEW 引用符 AS SELECT o.n, j.key AS k, j.value AS t FROM 出力の行 o, json_each(全部の語('`([^`]+)`', o.見分け)) j;
CREATE VIEW 元の型 AS SELECT o.n, ifnull((SELECT t FROM 引用符 q WHERE q.n = o.n AND k = 0), 刈る((全部の語('^([^(（]*)', o.見分け)) ->> 0)) AS t FROM 出力の行 o;
CREATE VIEW 埋める値 AS SELECT row_number() OVER () AS i, '<' || substr(名前, 3) || '>' AS k, 値 AS v FROM 値 WHERE 名前 LIKE '埋:%';
CREATE VIEW 埋めた AS WITH RECURSIVE r(n, i, t) AS (SELECT n, 0, t FROM 元の型 UNION ALL SELECT r.n, e.i, replace(r.t, e.k, e.v) FROM r JOIN 埋める値 e ON e.i = r.i + 1)
  SELECT n, t FROM r WHERE i = (SELECT count(*) FROM 埋める値);
CREATE VIEW 行き先 AS SELECT o.*, つなぐ((SELECT 値 FROM 値 WHERE 名前 = '作業'), e.t) AS 全, e.t AS 型 FROM 出力の行 o JOIN 埋めた e USING (n);
CREATE VIEW 当たり AS SELECT g.n FROM 行き先 g, json_each(一覧(親(全), 0)) f WHERE 型に合う(名前(全), f.value);
-- 表「前提ツール」に区分「スキルごとのツール」の行がないスキルは、ツールを入れないので、ツールのフォルダを作らない
CREATE VIEW 入れないツール AS SELECT n FROM 元の型 WHERE t = '<ツールのフォルダのパス>/' AND NOT EXISTS (SELECT 1 FROM 文書の行 WHERE s LIKE '|%| スキルごとのツール |%');
CREATE VIEW 中身 AS SELECT g.n, g.名, g.全, f.value AS 子 FROM 行き先 g, json_each(一覧(g.全, 0)) f
  WHERE g.種類 = 'フォルダ' AND instr(g.見分け, '(既にあるファイルと並べて書く)') = 0 AND instr(g.見分け, '(別のスキルを動かす作業用のフォルダ)') = 0;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', 'skill と 作業 の 2 つの値がない', 'skill:=<SKILL.md のパス> 作業:=<作業フォルダ> を渡す', 2 WHERE (SELECT count(*) FROM 値 WHERE 名前 IN ('skill', '作業')) < 2
  UNION ALL SELECT '引数', 'SKILL.md を読めない', 'SKILL.md のパスを直す', 2 FROM 値 WHERE 名前 = 'skill' AND 全文(値) IS NULL
  UNION ALL SELECT '最終出力の表の行「' || 名 || '」', '見分け方 ' || 型 || ' の山かっこを埋める値がない', '埋:<名前>:=<値> を引数に追加する', 2 FROM 行き先 WHERE 型 REGEXP '<[^<>]+>'
  UNION ALL SELECT '最終出力の表の行「' || 名 || '」', 全 || ' に当たるものがない', 'このパスに書いたかを確かめる', 1 FROM 行き先 g WHERE ゼロ可 = 'いいえ' AND NOT 型 REGEXP '<[^<>]+>' AND NOT EXISTS (SELECT 1 FROM 当たり a WHERE a.n = g.n) AND NOT EXISTS (SELECT 1 FROM 入れないツール d WHERE d.n = g.n)
  UNION ALL SELECT '最終出力の表の行「' || 名 || '」', つなぐ(全, 子) || ' が最終出力の表のどの行にも当たらない', '表の行を追加するか、このファイルを書く手順を直す', 1 FROM 中身 c
    WHERE NOT EXISTS (SELECT 1 FROM 引用符 q WHERE q.n = c.n AND k > 0 AND rtrim(t, '/') = 子) AND NOT EXISTS (SELECT 1 FROM 行き先 o WHERE o.n <> c.n AND 親(o.全) = c.全 AND 型に合う(名前(o.全), c.子));
-- 渡し忘れた入力を「問題なし」と読み違えないために、要る名前を宣言する
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('skill'), ('作業');
