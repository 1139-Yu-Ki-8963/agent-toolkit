-- 決まりの行の JSON の 1 行ごとが、ファイルの行と、見出しの一覧の分け方と、AI が書く扱いの決まりに合うかを決める。make-trace.mjs が、トレーサビリティの部分の JSON を書く前に呼ぶ
-- 入力(すべて中身): 決まりの行=欄「行」の配列、ファイル=見出しの一覧のファイルの [{名, 行の数}]、見た=ファイルの行に当たった決まりの行の [{順(決まりの行の位置), 種(見出し か 空の行 か 空の字), 一覧外, 分け方, 指されない, 引かれた(どれかのシナリオの出典に入る)}]
-- 問題 は、外れごとに 1 行(ファイル、行の番号の順。終了 1)
CREATE TABLE 要る入力 AS SELECT column1 AS 名前 FROM (VALUES ('決まりの行'), ('ファイル'), ('見た'));
-- AI が書く扱い。決まり=1 は決まりを持つ扱い、0 は理由だけを持つ扱い
CREATE TABLE 扱い AS SELECT key AS 順, value AS 名, key < 2 AS 決まり FROM json_each('["決まりを挙げた","参照の見出しの決まり(候補の外)","テストケースにしていない候補","別の工程で扱う(単体)","別の工程で扱う(結合)","別の工程で扱う(総合)","候補の外"]');
CREATE TABLE 帳 AS SELECT e.key AS f, e.value ->> '$.名' AS 名, e.value ->> '$.行の数' AS 行の数 FROM ファイル x, json_each(x.中身) e WHERE x.名前 = 'ファイル';
-- 要素が字などで object か array でないときは、欄のない行として扱う(字を JSON として読まない)
CREATE TABLE 決 AS SELECT e.key AS i, e.value AS r, 表示(e.value -> '$.ファイル') AS ファイル, 表示(e.value -> '$.行') AS 行, 表示(e.value -> '$.扱い') AS 扱い,
    json_type(e.value, '$.期待結果の導き方か理由') IS 'text' AND NOT 空か(e.value ->> '$.期待結果の導き方か理由') AS 理由あり FROM ファイル x, (SELECT key, iif(type IN ('object', 'array'), value, '{}') AS value FROM ファイル y, json_each(y.中身) WHERE y.名前 = '決まりの行') e WHERE x.名前 = '決まりの行';
CREATE TABLE 見 AS SELECT 決.*, 帳.f, 決.ファイル || ':' || 決.行 AS 所, v.value ->> '$.種' AS 種, v.value ->> '$.一覧外' AS 一覧外, v.value ->> '$.分け方' AS 分け方, v.value ->> '$.指されない' AS 指されない, v.value ->> '$.引かれた' AS 引かれた
  FROM ファイル x, json_each(x.中身) v JOIN 決 ON 決.i = v.value ->> '$.順' JOIN 帳 ON 帳.名 = 決.ファイル WHERE x.名前 = '見た';
CREATE VIEW 本文 AS SELECT * FROM 見 WHERE 種 = '';
CREATE VIEW 外れ(f, n, 段, i, 文) AS
  SELECT f, r ->> '$.行', 1, 0, 所 || ': ' || 種 || 'の行に、決まりの行がある。直し方: 決まりの文がある行の番号にする' FROM 見 WHERE 種 <> '' GROUP BY f, 行
  UNION ALL SELECT f, r ->> '$.行', 2, 0, 所 || ': 見出しの一覧にない見出しの下の行を、扱い「候補の外」にしている。直し方: この行の決まりの行を消す' FROM 本文 WHERE 一覧外 AND 扱い = '候補の外' GROUP BY f, 行
  UNION ALL SELECT f, r ->> '$.行', 3, 0, 所 || ': 1 つの行に、2 つ以上の扱いがある。直し方: 決まりを持たない扱いの行は、1 行にする' FROM 本文 GROUP BY f, 行 HAVING count(*) > 1 AND sum(扱い IN (SELECT 名 FROM 扱い WHERE 決まり)) < count(*)
  UNION ALL SELECT f, r ->> '$.行', 4, i, 所 || ': ' || CASE
      WHEN 扱い NOT IN (SELECT 名 FROM 扱い) THEN '扱い「' || 扱い || '」は、AI が書く扱いでない。直し方: ' || (SELECT group_concat(名, '、' ORDER BY 順) FROM 扱い) || ' のどれかにする(見出し、空の行、決まりを含まない行は書かない)'
      WHEN 扱い = '参照の見出しの決まり(候補の外)' AND 分け方 <> '参照' THEN '参照の見出しでない行を、扱い「' || 扱い || '」にしている。直し方: 扱いを「候補の外」にする'
      WHEN 扱い = '候補の外' AND 分け方 = '参照' AND NOT 指されない AND 引かれた THEN '指されている参照か名前で触れた参照の見出しの行を、扱い「候補の外」にしている。直し方: 扱いを「参照の見出しの決まり(候補の外)」にする'
      WHEN 扱い = '決まりを挙げた' AND NOT (json_type(r, '$.決まり.文') IS 'text' AND NOT 空か(r ->> '$.決まり.文') AND json_type(r, '$.挙げた人') IS 'text' AND NOT 空か(r ->> '$.挙げた人') AND 理由あり) THEN '扱い「決まりを挙げた」の行に、決まり、挙げた人、期待結果の導き方か理由のどれかがない。直し方: 3 つの欄を書く'
      WHEN 扱い IN (SELECT 名 FROM 扱い WHERE NOT 決まり) AND NOT 理由あり THEN '扱い「' || 扱い || '」の行に、理由がない。直し方: 欄「期待結果の導き方か理由」を書く' END FROM 本文
  UNION ALL SELECT f, 1e18, 5, i, ファイル || ':' || 行 || ': ファイルの行の番号でない。直し方: 1 から ' || 行の数 || ' の番号にする' FROM 決 JOIN 帳 ON 帳.名 = 決.ファイル
    WHERE NOT (ifnull(json_type(r, '$.行'), '') IN ('integer', 'real') AND 整数か(r ->> '$.行') AND (r ->> '$.行') BETWEEN 1 AND 行の数)
  UNION ALL SELECT 1e18, 0, 6, i, ファイル || ': 見出しの一覧にないファイルの行がある。直し方: 欄「ファイル」を、見出しの一覧のファイルにする' FROM 決 WHERE json_type(r, '$.ファイル') IS NOT 'text' OR ファイル NOT IN (SELECT 名 FROM 帳);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '決まりの行', 文, NULL, 1 FROM 外れ WHERE 文 IS NOT NULL ORDER BY f, n, 段, i;
