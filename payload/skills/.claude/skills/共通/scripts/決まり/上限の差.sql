-- 入力の上限(maxlength、minlength、max、min、pattern)の指定を読み取り、直しで増えた指定と、その値の根拠にできない理由を出す。ほかの決まりが「-- 先に:」で読む
-- 使い方: 表「上限の対」(p, b, a)に直す前と直した後の文を入れると、ビュー「増えた上限」(p, at, name, value)に、後の文にだけ残る指定が出る。表「根拠の確かめ」(e=根拠の JSON, v=値, project)に入れると、欄「理由」に、根拠にできない理由が入る(NULL は根拠にできる)
-- 書き方は 3 つ。属性とオブジェクト(max、min、pattern は、同じ名前の変数を拾わないように「=」だけ)、[maxlength]="…" と [attr.maxlength]="…"、setAttribute("maxlength", …)。値は {値}、引用符の中、引用符のない並びの順に読み、JSX の {80} の波括弧は含めない
CREATE TABLE 上限の書き方(i INTEGER PRIMARY KEY, re TEXT);
INSERT INTO 上限の書き方(re) VALUES
  ('(?<![\w.\-])()(?:([mM][aA][xX][lL][eE][nN][gG][tT][hH]|[mM][iI][nN][lL][eE][nN][gG][tT][hH])(\s*:\s*\[\s*|\s*[=:]\s*(?:(?:\{\s*)?\{[^{}]*?(?<![\w$])["'']?[vV][aA][lL][uU][eE]["'']?\s*:\s*|\{\s*(?!["'']?[\w$]+["'']?\s*:)|))|([mM][aA][xX]|[mM][iI][nN]|[pP][aA][tT][tT][eE][rR][nN])(=(?:(?:\{\s*)?\{[^{}]*?(?<![\w$])["'']?[vV][aA][lL][uU][eE]["'']?\s*:\s*|\{\s*(?!["'']?[\w$]+["'']?\s*:)|)))(?=\{値\}|["''\w\[^.\-/$])(?:(")([^"]*)"|('')([^'']*)''|(\{値\})|([^\s>;,{}"'')]*))'),
  ('(\[(?:[aA][tT][tT][rR]\.)?)([mM][aA][xX][lL][eE][nN][gG][tT][hH]|[mM][iI][nN][lL][eE][nN][gG][tT][hH])(\]\s*=\s*\{?\s*)()()(?=\{値\}|["''\w\[^.\-/$])(?:(")([^"]*)"|('')([^'']*)''|(\{値\})|([^\s>;,{}"'')]*))'),
  ('([sS][eE][tT][aA][tT][tT][rR][iI][bB][uU][tT][eE]\(\s*["''])([mM][aA][xX][lL][eE][nN][gG][tT][hH]|[mM][iI][nN][lL][eE][nN][gG][tT][hH])(["'']\s*,\s*)()()(?=\{値\}|["''\w\[^.\-/$])(?:(")([^"]*)"|('')([^'']*)''|(\{値\})|([^\s>;,{}"'')]*))');
CREATE TABLE 上限の文(s TEXT PRIMARY KEY);
CREATE TABLE 上限(s TEXT, at INTEGER, i INTEGER, name TEXT, value TEXT);
CREATE INDEX 上限のs ON 上限(s);
-- 文を式で分けると、文と、式の 11 個の組が並ぶ(12 個で 1 回分)。長さを足して、値の位置を出す
CREATE TRIGGER 上限を読む AFTER INSERT ON 上限の文 BEGIN
  INSERT INTO 上限 SELECT NEW.s, 始 + 前, i, name, value FROM (
    SELECT *, sum(長) OVER (PARTITION BY i ORDER BY n) - 長 + length(文) AS 始 FROM (
      SELECT r.i, x.key / 12 AS n, max(x.value) FILTER (WHERE x.key % 12 = 0) AS 文, sum(length(x.value)) + count(x.value) FILTER (WHERE x.key % 12 IN (6, 8)) AS 長,
        lower(max(x.value) FILTER (WHERE x.key % 12 IN (2, 4) AND x.value <> '')) AS name, max(x.value) FILTER (WHERE x.key % 12 = 4 AND x.value <> '') AS 範,
        sum(length(x.value)) FILTER (WHERE x.key % 12 BETWEEN 1 AND 6 OR x.key % 12 = 8) AS 前,
        -- 引用符のない値は、次の空白か > まで読むので、<input max=5/> の閉じの「/」を外す
        coalesce(max(x.value) FILTER (WHERE x.key % 12 IN (7, 9, 10)), max(iif(substr(x.value, -1) = '/', substr(x.value, 1, length(x.value) - 1), x.value)) FILTER (WHERE x.key % 12 = 11)) AS value
      FROM 上限の書き方 r, json_each(分ける(NEW.s, r.re)) x GROUP BY r.i, x.key / 12))
  WHERE name IS NOT NULL
    -- 進み具合の表示や書式を変える部品の max と min は、入力の上限でないので、直前のタグの名前で除く
    AND NOT (範 IS NOT NULL AND ifnull(lower(全部の語('<([A-Za-z][\w.:-]*)', substr(NEW.s, 1, 始)) ->> '$[#-1]') REGEXP 'format|convert|^(?:progress|meter)$', 0));
END;
CREATE TABLE 上限の対(p, b TEXT, a TEXT);
CREATE TRIGGER 上限の対を読む AFTER INSERT ON 上限の対 BEGIN INSERT OR IGNORE INTO 上限の文 VALUES (NEW.b); INSERT OR IGNORE INTO 上限の文 VALUES (NEW.a); END;
-- 名前と値の組を 1 対 1 で消し込む
CREATE VIEW 増えた上限 AS SELECT p, at, i, name, value FROM (SELECT p, at, i, name, value, b, row_number() OVER (PARTITION BY p, name, value ORDER BY at, i) AS 番 FROM 上限の対 JOIN 上限 ON s = a) x WHERE 番 > (SELECT count(*) FROM 上限 o WHERE o.s = x.b AND o.name = x.name AND o.value = x.value);
CREATE TABLE 根拠の確かめ(e TEXT, v TEXT, project TEXT, 理由 TEXT, PRIMARY KEY (e, v));
CREATE TABLE 欄の書き方(字 INTEGER, re TEXT);
-- 値を決める定義でなく、画面の入力欄を写した引用を見分ける(字が 1 の行は、英字の大小を区別しない)
INSERT INTO 欄の書き方 VALUES (1, '<\/?\s*(?:input|textarea|select|imart)(?![\w\-])'), (1, '<\/?\s*[\w.:\-]*(?:input|textfield)(?![\w.:\-])'), (1, '(?<![\w\-])(?:maxlength|minlength)\]?\s*=\s*["''{]'), (1, '(?<![\w.\-])(?:max|min|pattern)=["''{]'), (1, 'setattribute\(\s*["''](?:maxlength|minlength|max|min|pattern)["'']'), (0, '(?<![\w\-])(?:inputProps|slotProps)(?![\w\-])');
CREATE TRIGGER 根拠を確かめる AFTER INSERT ON 根拠の確かめ BEGIN
  UPDATE 根拠の確かめ SET 理由 = (SELECT CASE
      WHEN 形 THEN '根拠が {file, line, quote} の形でない'
      WHEN ifnull(NEW.project, '') = '' OR file = '' THEN 'プロジェクトのフォルダかファイルがない'
      WHEN 実 = 根 OR substr(実, 1, length(根) + 1) <> rtrim(根, '/') || '/' AND 根 <> '/' THEN 'プロジェクトの外のファイル'
      WHEN '/' || rtrim(相, replace(相, '/', '')) REGEXP '/(?:ui-check-results|design-inventory-results|e2e|test|tests|__tests__|node_modules|\.git)/' THEN '結果か試験か外部の部品のフォルダのファイル'
      WHEN lower(全部の語('[^/]\.([^./]*)$', 相) ->> 0) IN ('html','htm','xhtml','jsp','vue','jsx','tsx','svelte','cshtml','erb','astro','ejs','hbs','handlebars','mustache','twig','njk','liquid','pug','haml','css','scss','sass','less','styl') THEN '画面と見た目のファイル'
      WHEN 全文(つなぐ(NEW.project, file)) IS NULL THEN 'ファイルを読めない'
      WHEN quote = '' THEN '引用が空'
      WHEN instr(ifnull(行の文(つなぐ(NEW.project, file), line), ''), quote) = 0 THEN 'その行に引用がない'
      WHEN EXISTS (SELECT 1 FROM 欄の書き方 WHERE iif(字, lower(quote), quote) REGEXP re) THEN '引用が画面の入力欄の書き方'
      WHEN NEW.v IN ('', '{値}') THEN '値がない'
      -- 数の値は、80 が 180 や 80.5 の一部に当たらないように、前後に数字と小数点がないことも見る
      WHEN NOT iif(NEW.v REGEXP '^\d+(?:\.\d+)?$', quote REGEXP '(?<![\d.])' || 逃がす(NEW.v) || '(?![\d.])', instr(quote, NEW.v) > 0) THEN '引用に値がない' END
    FROM (SELECT *, substr(実, length(rtrim(根, '/')) + 2) AS 相 FROM (SELECT ifnull(json_type(NEW.e), '') <> 'object' OR ifnull(json_type(NEW.e, '$.file'), '') <> 'text' OR ifnull(json_type(NEW.e, '$.line'), '') <> 'integer' OR ifnull(json_type(NEW.e, '$.quote'), '') <> 'text' AS 形,
      NEW.e ->> '$.file' AS file, NEW.e ->> '$.line' AS line, 刈る(NEW.e ->> '$.quote') AS quote, ifnull(実体(NEW.project), 解く(NEW.project)) AS 根, ifnull(実体(つなぐ(NEW.project, NEW.e ->> '$.file')), つなぐ(NEW.project, NEW.e ->> '$.file')) AS 実)))
  WHERE e = NEW.e AND v = NEW.v;
END;
