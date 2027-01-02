-- 使い方: node 確かめる.mjs つながり "<つながりの一覧>" "<確かめる JSON>" "<基準フォルダ>"(この決まりは つながり が読む)
-- つながりの合否をここで決める。入力は 一覧 と 中身。事実(ファイルの全文、行の数、行の文、JSON の値)は 確かめる.mjs の関数が集める
CREATE TABLE つ AS SELECT l.key AS li, l.value->>'種類' AS 種類, l.value->>'配列' AS 配列, l.value->>'欄' AS 欄, l.value->>'先の形式' AS 形式, l.value->>'先のファイル' AS 先, l.value->>'先の欄' AS 先の欄,
  l.value->>'ファイルの欄' AS f欄, l.value->>'行の欄' AS n欄, l.value->>'引用の欄' AS q欄, 指す(d.中身, l.value->>'配列') AS 配列の中身
  FROM ファイル a, json_each(a.中身, '$."つながり"') l, ファイル d WHERE a.名前 = '一覧' AND d.名前 = '中身';
CREATE TABLE 件 AS SELECT つ.li, つ.種類, つ.配列, つ.欄, つ.形式, つ.先, つ.先の欄, つ.f欄, つ.n欄, つ.q欄, j.key AS i, CASE WHEN j.type IN ('object', 'array') THEN j.value ELSE '{}' END AS o
  FROM つ, json_each(CASE WHEN json_type(つ.配列の中身) = 'array' THEN つ.配列の中身 ELSE '[]' END) j;
-- 先のファイルは、つながり 1 件につき 1 回だけ読み解く
CREATE TABLE 先の中身 AS SELECT li, 読み解く(全文(基準内(先))) AS 中身 FROM つ WHERE 種類 = '番号' AND 形式 = 'json' AND ifnull(先の欄, '') <> '';
CREATE TABLE 先の値 AS SELECT DISTINCT p.li, e.value AS 値 FROM 先の中身 p JOIN つ USING (li), json_each(ifnull(集める(p.中身, つ.先の欄), '[]')) e WHERE p.中身 IS NOT NULL AND p.中身 <> 'null';
CREATE INDEX 先の値の索引 ON 先の値(li, 値);
-- 欄の値は、名前が同じ 1 件を引く(欄の名前に点や引用符があってもよいように)
CREATE TABLE 番号の件 AS SELECT 件.*, (SELECT CASE WHEN e.type IN ('text', 'integer', 'real') THEN 字(e.value) END FROM json_each(件.o) e WHERE CAST(e.key AS TEXT) = 件.欄) AS 値 FROM 件 WHERE 種類 = '番号';
CREATE TABLE 引用の件 AS SELECT 件.*, (SELECT e.value FROM json_each(件.o) e WHERE CAST(e.key AS TEXT) = 件.f欄 AND e.type = 'text') AS f,
  (SELECT e.value FROM json_each(件.o) e WHERE CAST(e.key AS TEXT) = 件.n欄 AND e.type IN ('integer', 'real') AND 整数か(e.value)) AS n,
  (SELECT e.value FROM json_each(件.o) e WHERE CAST(e.key AS TEXT) = 件.q欄 AND e.type = 'text') AS q FROM 件 WHERE 種類 = '引用';
CREATE TABLE 外れ(li INTEGER, i INTEGER, 場所 TEXT, 理由 TEXT, 直し方 TEXT);
INSERT INTO 外れ SELECT li, -1, 配列, 'つながりの一覧 /つながり/' || li || ' が指す配列がない', '配列の場所を直すか、JSON に配列を足す' FROM つ WHERE json_type(配列の中身) IS NOT 'array';
-- 番号。1 件につき、初めに当たる 1 つだけを出す
INSERT INTO 外れ SELECT li, i, 配列 || '/' || i || '/' || 欄の道(欄), 理由, 直し方 FROM (
  SELECT b.*, CASE
    WHEN 値 IS NULL THEN '欄がないか、文字列でも数でもない'
    WHEN 形式 = 'text' AND 全文(基準内(先)) IS NULL THEN '先のファイル ' || 先 || ' がない'
    WHEN 形式 = 'text' THEN CASE WHEN NOT 全文(基準内(先)) REGEXP ('(?<![A-Za-z0-9_\-])' || 逃がす(値) || '(?![A-Za-z0-9_\-])') THEN '値 ' || 値 || ' が ' || 先 || ' に語としてない' END
    WHEN ifnull(先の欄, '') = '' THEN 'つながりの一覧 /つながり/' || li || ' の先の形式が json なのに先の欄がない'
    WHEN (SELECT 中身 IS NULL OR 中身 = 'null' FROM 先の中身 p WHERE p.li = b.li) THEN '先のファイル ' || 先 || ' がないか、JSON として読めない'
    WHEN NOT EXISTS (SELECT 1 FROM 先の値 v WHERE v.li = b.li AND v.値 = b.値) THEN '値 ' || 値 || ' が ' || 先 || ' の ' || 先の欄 || ' にない' END AS 理由,
  CASE
    WHEN 値 IS NULL THEN '欄を足すか値を直す'
    WHEN 形式 = 'text' AND 全文(基準内(先)) IS NULL THEN '基準フォルダにファイルを置くか、つながりの一覧のパスを直す'
    WHEN 形式 = 'text' THEN '値を ' || 先 || ' にある番号に直す'
    WHEN ifnull(先の欄, '') = '' THEN '先の欄を足す'
    WHEN (SELECT 中身 IS NULL OR 中身 = 'null' FROM 先の中身 p WHERE p.li = b.li) THEN 'ファイルを置くか、JSON の書き方を直す'
    ELSE '値を先の値に直す' END AS 直し方
  FROM 番号の件 b) WHERE 理由 IS NOT NULL;
-- 引用
INSERT INTO 外れ SELECT li, i, 配列 || '/' || i || '/' || 欄の道(CASE 種 WHEN 1 THEN f欄 WHEN 2 THEN n欄 WHEN 3 THEN q欄 WHEN 4 THEN f欄 WHEN 5 THEN n欄 ELSE q欄 END),
  CASE 種 WHEN 1 THEN 'ファイルの欄がないか、空' WHEN 2 THEN '行の欄がないか、1 以上の整数でない' WHEN 3 THEN '引用の欄がないか、空' WHEN 4 THEN 'ファイル ' || f || ' がない'
    WHEN 5 THEN f || ' は ' || 字(行の数(基準内(f))) || ' 行で、' || 字(n) || ' 行がない' ELSE f || ' の ' || 字(n) || ' 行に引用がない' END,
  CASE 種 WHEN 1 THEN '基準フォルダからのパスを書く' WHEN 2 THEN '1 から数えた行の番号を書く' WHEN 3 THEN '行にある文を書く' WHEN 4 THEN 'パスを直す' WHEN 5 THEN '行の番号を直す' ELSE '行の番号か引用を直す' END
  FROM (SELECT b.*, CASE
    WHEN ifnull(f, '') = '' THEN 1
    WHEN n IS NULL OR n < 1 THEN 2
    WHEN そろえ(q) = '' THEN 3
    WHEN 全文(基準内(f)) IS NULL THEN 4
    WHEN n > 行の数(基準内(f)) THEN 5
    WHEN instr(そろえ(行の文(基準内(f), n)), そろえ(q)) = 0 THEN 6 END AS 種 FROM 引用の件 b) WHERE 種 IS NOT NULL;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 1 FROM 外れ ORDER BY li, i;
-- 渡し忘れた入力を「問題なし」と読み違えないために、要る名前を宣言する
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('一覧'), ('中身');
