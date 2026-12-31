-- 行の表の決まり(決まり/extract-rows.sql、決まり/check-rows.sql)が読む材料を、表「ファイル」に入れる。束の一覧、行の下書き、行の表は {中身} か {誤り} の形、資料は伏せた行だけを持つ
-- 2 つ以上の step が使う理由: 書く前と書いたあとの確かめ
CREATE TABLE 読む物 AS SELECT v.column1 AS 名前, 道(a.値, CASE v.column1 WHEN '束' THEN v.column2 ELSE '束-' || b.値 || v.column2 END) AS p
  FROM (VALUES ('束', '束の一覧.json'), ('下書き', '-行の下書き.json'), ('表', '-行の表.json')) v, 値 a, 値 b
  WHERE a.名前 = '一時' AND b.名前 = '部分' AND a.値 <> '';
-- JSON の合否は、ファイルを自分で読む関数で決める(NUL の字で切れた全文を、JSON として通さないため)
INSERT INTO ファイル SELECT 名前, '(事実)', CASE
  WHEN 生の読めない文(p, 0) IS NOT NULL THEN json_object('誤り', coalesce(生の読めない文(p, 0) ->> '$."符号"', 生の読めない文(p, 0) ->> '$."文"'))
  WHEN JSONの誤り(p) IS NOT NULL THEN json_object('誤り', JSONの誤り(p))
  ELSE json_object('中身', json(読み解く(全文(p)))) END FROM 読む物;
CREATE TABLE 材料の束 AS SELECT e.value AS b FROM ファイル f, 値 n, json_each(CASE WHEN json_type(f.中身, '$."中身"') = 'array' THEN f.中身 -> '$."中身"' ELSE '[]' END) e
  WHERE f.名前 = '束' AND n.名前 = '部分' AND json_type(CASE WHEN e.type = 'object' THEN e.value ELSE '{}' END, '$."部分の番号"') IN ('integer', 'real')
    AND CASE WHEN e.type = 'object' THEN e.value ->> '$."部分の番号"' END = 数(n.値) ORDER BY e.key LIMIT 1;
-- 束の欄「見出し」が並びにできない形のときと、ファイル名にする値が字にできない形のときは、止める
-- 字にできないのは、キー toString を持つオブジェクトと、それを(入れ子の)配列の中に持つ値(JavaScript の String と同じ)
CREATE TABLE 壊れの候補(順 INTEGER, 理由 TEXT);
INSERT INTO 壊れの候補 SELECT -1, CASE json_type(b, '$."見出し"')
    WHEN 'object' THEN 'object is not iterable (cannot read property Symbol(Symbol.iterator))'
    WHEN 'true' THEN 'boolean true is not iterable (cannot read property Symbol(Symbol.iterator))'
    WHEN 'false' THEN 'boolean false is not iterable (cannot read property Symbol(Symbol.iterator))'
    ELSE 'number ' || 字(b ->> '$."見出し"') || ' is not iterable (cannot read property Symbol(Symbol.iterator))' END
  FROM 材料の束 WHERE json_type(b, '$."見出し"') IN ('object', 'true', 'false', 'integer', 'real');
INSERT INTO 壊れの候補 SELECT h.key, CASE WHEN h.type = 'null' THEN 'Cannot read properties of null (reading ''ファイル'')' ELSE 'Cannot convert object to primitive value' END
  FROM 材料の束, json_each(CASE WHEN json_type(b, '$."見出し"') = 'array' THEN b -> '$."見出し"' ELSE '[]' END) h
  WHERE h.type = 'null' OR EXISTS (SELECT 1 FROM json_tree(CASE WHEN h.type = 'object' THEN ifnull(h.value -> '$."ファイル"', 'null') ELSE 'null' END) t WHERE t.key = 'toString' AND regexp('^\$(\[\d+\])*$', t.path));
-- 行の表の、条件の関係の行(条件は 1 つか配列)
CREATE VIEW 指す値(順, j) AS SELECT 1000000, CASE WHEN v.type = 'object' THEN v.value -> '$."関係"."行"' END
  FROM ファイル t, json_each(CASE WHEN json_type(t.中身, '$."中身"."行"') = 'array' THEN t.中身 -> '$."中身"."行"' ELSE '[]' END) r,
    json_each(CASE WHEN r.type <> 'object' THEN '[]' WHEN json_type(r.value, '$."条件"') = 'array' THEN r.value -> '$."条件"'
      WHEN json_type(r.value, '$."条件"') = 'object' THEN json_array(json(r.value -> '$."条件"')) ELSE '[]' END) v
  WHERE t.名前 = '表';
INSERT INTO 壊れの候補 SELECT 順, 'Cannot convert object to primitive value' FROM 指す値
  WHERE EXISTS (SELECT 1 FROM json_tree(ifnull(j, 'null')) t WHERE t.key = 'toString' AND regexp('^\$(\[\d+\])*$', t.path));
CREATE TABLE 束の壊れ AS SELECT '書き出しの決まりを実行できない(' || 理由 || ')' AS 理由 FROM 壊れの候補 ORDER BY 順 LIMIT 1;
-- 伏せる資料は、束の見出しのファイルと、行の表の条件の関係が指すファイル
CREATE TABLE 資料の名前 AS
  SELECT h.value ->> '$."ファイル"' AS f FROM 材料の束, json_each(CASE WHEN json_type(b, '$."見出し"') = 'array' THEN b -> '$."見出し"' ELSE '[]' END) h
    WHERE CASE WHEN h.type = 'object' THEN json_type(h.value, '$."ファイル"') END = 'text'
  UNION SELECT json_extract(全部の語('^(.+):\d+$', 指す), '$[0]') FROM (SELECT CASE WHEN json_type(j) = 'text' THEN j ->> '$' END AS 指す FROM 指す値)
    WHERE instr(指す, char(0)) = 0 AND 指す REGEXP '^.+:\d+$';
-- NUL の字を持つ名前は、関数に渡すと字が切れて別のファイルを読むので、読めないとする。json_group_object も名前を NUL で切るので、json_quote でつなぐ
INSERT INTO ファイル SELECT '資料', '(事実)', json('{' || ifnull(group_concat(json_quote(f) || ':' || CASE WHEN instr(f, char(0)) > 0 THEN json_object('誤り', 'ERR_INVALID_ARG_VALUE')
    ELSE 伏せた行(つなぐ(ifnull((SELECT 値 FROM 値 WHERE 名前 = '作業'), '.'), f)) END, ','), '') || '}')
  FROM 資料の名前 WHERE f IS NOT NULL AND EXISTS (SELECT 1 FROM 読む物);
