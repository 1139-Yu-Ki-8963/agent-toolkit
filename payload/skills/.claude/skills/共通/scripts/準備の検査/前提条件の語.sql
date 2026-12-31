-- テストケースの前提条件「だれ: 〜。画面: 〜。データ: 〜。」を、呼び名と「データ:」の文に分ける。分け方は e2e-code-scan.mjs の needsFrom と同じ
-- 使い方: 決まりの行「-- 先に: 」で 表の形.sql のあとに読む。表「表の元」に 'ケース' と、ビュー「他の所」の行を入れ、ビュー「前提の元」の行を表「前提の行」に入れると、ビュー「前提の語」が読める
-- 引数: なし。終了コード: なし(合否は、読む側の決まりが決める)
-- ほかの工程のテストケースの JSON の道。場所のファイルを読めない工程は、行を見分けられないので飛ばす。実 は、同じファイルかを比べる道
CREATE VIEW 他の所 AS SELECT 名前, 道, ifnull(実体(道), 解く(道)) AS 実 FROM (SELECT printf('他:%06d:', n) || d AS 名前, 刈る(p ->> '$."テストケースの JSON"') AS 道 FROM (SELECT x.key AS n, x.value AS d, 読み解く(全文('cases/' || x.value || '/テストケースの場所.json')) AS p FROM json_each(一覧('cases', 0)) x)
  WHERE json_type(p, '$."テストケースの JSON"') = 'text');
-- 工程 '' はこのテストケース
CREATE VIEW 前提の元 AS SELECT iif(名前 = 'ケース', '', substr(名前, 10)) AS 工程, 名前, x.key AS k, x.value ->> '$.ID' AS id, x.value ->> '$."前提条件"' AS pre FROM ファイル, json_each(中身, '$."行"') x
  WHERE (名前 = 'ケース' OR 名前 GLOB '他:*') AND EXISTS (SELECT 1 FROM json_each(中身, '$."列"') WHERE value = '前提条件');
CREATE TABLE 前提の行(n INTEGER PRIMARY KEY, 工程 TEXT, id TEXT, pre TEXT);
-- 形に合う行は「だれ: 〜。画面: 〜。データ: 〜。」で、「データ:」が別の行の ID か「前の行」を指さない
CREATE VIEW 前提の形 AS SELECT n, 工程, id, pre, regexp('^だれ: [^。]+。画面: [^。]+。データ: .+。$', pre)
  AND NOT regexp('([A-Za-z]+-[0-9]+|前の行)', (SELECT group_concat(value, '' ORDER BY key) FROM json_each(分ける(pre, '(?:画面|だれ): [^。]+。')))) AS 合 FROM 前提の行;
-- 種 'デ' は「データ:」のあとの字を「。」で、種 'だ' は「だれ:」の語を「、」で分けた語。括弧と鉤括弧の中では分けない
CREATE VIEW 前提の語 AS WITH RECURSIVE w(n, 種, 区, k, 残り, 深さ, 今, 出) AS (
    SELECT n, 'デ', '。', 0, substr(pre, instr(pre, 'データ: ') + 5), 0, '', NULL FROM 前提の形 WHERE 合
    UNION ALL SELECT n, 'だ', '、', 0, 全部の語('だれ: ([^。]+)。', pre) ->> 0, 0, '', NULL FROM 前提の形 WHERE 合
    UNION ALL SELECT n, 種, 区, k + 1, substr(残り, 2), 深さ + CASE WHEN instr('(（「', substr(残り, 1, 1)) THEN 1 WHEN instr(')）」', substr(残り, 1, 1)) AND 深さ > 0 THEN -1 ELSE 0 END,
      iif(substr(残り, 1, 1) = 区 AND 深さ = 0, '', 今 || substr(残り, 1, 1)), iif(substr(残り, 1, 1) = 区 AND 深さ = 0, 今, NULL) FROM w WHERE 残り <> '')
  SELECT r.工程, w.n, 種, k, 刈る(ifnull(出, 今)) AS 語, r.id FROM w JOIN 前提の行 r USING (n) WHERE (出 IS NOT NULL OR 残り = '') AND 刈る(ifnull(出, 今)) NOT IN ('', iif(種 = 'デ', 'なし', 'ログインしていない'));
