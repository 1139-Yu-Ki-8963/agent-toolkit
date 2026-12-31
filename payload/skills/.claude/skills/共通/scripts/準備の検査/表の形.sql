-- テストケース、テストデータの計画、突き合わせの JSON を、準備の検査の決まりが見る「表の形」(列の名前と、行ごとの字)に直す。字の形は test-cases-json.mjs の jsonTables と同じ
-- 使い方: 決まりの行「-- 先に: 」で 前.sql のあとに読み、表「表の元」に 名前、道、見出し(最初の表は '-')を入れると、表「ファイル」の同じ名前に {列, 行} か、読めないときの {誤り} か、表がないときの {} が入る
-- 引数: なし。終了コード: なし(合否は、読む側の決まりが決める)
CREATE TABLE 表の元(名前 TEXT PRIMARY KEY, 道 TEXT, 見出し TEXT, 字 TEXT, j TEXT, 種 TEXT);
CREATE TABLE 表の件(名前 TEXT, k INTEGER, o TEXT, 種 TEXT, PRIMARY KEY (名前, k));
CREATE VIEW 表の列 AS SELECT 'ケース' AS 種, '["ID","対象","テスト観点","確かめること","テスト技法","前提条件","つながる前の行","準備","手順","期待結果","結果"]' AS 列
  UNION ALL SELECT '計画', '["ID","作るデータ","作るとき","消すとき","消し方","読むデータ","fixture"]' UNION ALL SELECT '合わせ', '["ID","種類","扱い","アプリの実際","不具合の候補","つながり","根拠"]' UNION ALL SELECT '提案', '["ID","元の文","直す案","根拠","承認"]';
-- 前提条件の 1 文の部品。文末の「。」を 1 つ外す。仮の番号は、文がまだ「仮-<番号>」を持たないときだけ括弧で添える
CREATE VIEW 表の前提 AS SELECT 名前, k, 欄, iif(substr(t, -1) = '。', substr(t, 1, length(t) - 1), t) AS 字, 仮 FROM (SELECT 名前, k, f.key AS 欄, 刈る(iif(json_type(o, 根 || (f.value ->> 0)) = 'text', o ->> (根 || (f.value ->> 0)), '')) AS t,
    iif(json_type(o, 根 || (f.value ->> 1)) = 'array', (SELECT ifnull(group_concat('仮-' || n.value, '、' ORDER BY n.key), '') FROM json_each(o, 根 || (f.value ->> 1)) n WHERE n.type = 'integer'), '') AS 仮
  FROM (SELECT *, '$."前提条件".' AS 根 FROM 表の件 WHERE 種 = 'ケース'), json_each('{"役":["実施する利用者.役割","実施する利用者.仮の番号"],"画":["開始する画面.名前","開始する画面.仮の番号"],"デ":["事前のデータ.内容","事前のデータ.仮の番号"]}') f);
CREATE VIEW 表の手順 AS SELECT 名前, k, row_number() OVER (PARTITION BY 名前, k ORDER BY s.key) AS i, iif(json_type(s.value, '$."手順"') = 'text', s.value ->> '$."手順"', '') AS 手, iif(json_type(s.value, '$."期待結果"') = 'text', s.value ->> '$."期待結果"', '') AS 期
  FROM 表の件, json_each(iif(json_type(o, '$."手順"') = 'array', o -> '$."手順"', '[]')) s WHERE 種 = 'ケース' AND s.type = 'object';
CREATE VIEW 表の行 AS SELECT 名前, k, o, 種, (SELECT json_group_object(c.value, CASE WHEN 種 <> 'ケース' OR c.value NOT IN ('テスト技法', '前提条件', 'つながる前の行', '手順', '期待結果', '結果') THEN iif(json_type(o, '$."' || c.value || '"') = 'text' AND NOT (種 = '提案' AND c.value = '承認' AND o ->> '$."承認"' = '未承認'), o ->> ('$."' || c.value || '"'), '')
      WHEN c.value = 'テスト技法' THEN (SELECT ifnull(group_concat(ifnull(value, ''), '、' ORDER BY key), '') FROM json_each(iif(json_type(o, '$."テスト技法"') = 'array', o -> '$."テスト技法"', '[]')))
      WHEN c.value = 'つながる前の行' THEN (SELECT ifnull(group_concat(ifnull(value, ''), '、' ORDER BY key), 'なし') FROM json_each(iif(json_type(o, '$."先に行うテストケース"') = 'array', o -> '$."先に行うテストケース"', '[]')))
      WHEN c.value = '手順' THEN (SELECT ifnull(group_concat(i || '. ' || 手, '<br>' ORDER BY i), '') FROM 表の手順 s WHERE s.名前 = 件.名前 AND s.k = 件.k)
      WHEN c.value = '期待結果' THEN (SELECT ifnull(group_concat(i || '. ' || 期, '<br>' ORDER BY i), '') FROM 表の手順 s WHERE s.名前 = 件.名前 AND s.k = 件.k AND 期 <> '')
      WHEN c.value = '結果' THEN iif(json_type(o, '$."結果"."結果"') = 'text', o ->> '$."結果"."結果"', '')
      ELSE (SELECT 'だれ: ' || max(iif(欄 = '役', 添, NULL)) || '。画面: ' || max(iif(欄 = '画', 面, NULL)) || '。データ: ' || max(iif(欄 = 'デ', 添, NULL)) || '。' FROM (SELECT 欄, 字 || iif(仮 <> '' AND NOT regexp('仮-\d+', 字), '(' || 仮 || ')', '') AS 添,
          字 || iif(NOT regexp('^なし', 字) AND url || 仮 <> '', '(' || url || iif(url <> '' AND 仮 <> '', '、', '') || 仮 || ')', '') AS 面
        FROM (SELECT p.*, 刈る(iif(json_type(o, '$."前提条件"."開始する画面".URL') = 'text', o ->> '$."前提条件"."開始する画面".URL', '')) AS url FROM 表の前提 p WHERE p.名前 = 件.名前 AND p.k = 件.k))) END ORDER BY c.key) FROM json_each(列) c) AS 行
  FROM 表の件 件 JOIN 表の列 USING (種);
CREATE TRIGGER 表を作る AFTER INSERT ON 表の元 BEGIN
  UPDATE 表の元 SET 字 = 全文(NEW.道), j = 読み解く(全文(NEW.道)) WHERE 名前 = NEW.名前;
  -- JSON の種類。欄「テストケース」を持つ物、計画(作らない理由か決めた経緯を持つか、行が 作るデータ を持つ)、ほかの 行 か提案を持つ物は突き合わせ
  UPDATE 表の元 SET 種 = CASE WHEN json_type(j, '$."テストケース"') = 'array' THEN 'ケース'
      WHEN json_type(j, '$."作らない理由"') IS NOT NULL OR json_type(j, '$."決めた経緯"') IS NOT NULL OR EXISTS (SELECT 1 FROM json_each(iif(json_type(j, '$."行"') = 'array', j -> '$."行"', '[]')) x WHERE x.type = 'object' AND json_type(x.value, '$."作るデータ"') IS NOT NULL) THEN '計画'
      WHEN json_type(j, '$."行"') = 'array' OR json_type(j, '$."テストケースの修正の提案"') IS NOT NULL THEN '合わせ' END WHERE 名前 = NEW.名前 AND j IS NOT NULL;
  UPDATE 表の元 SET 種 = iif(種 = '合わせ' AND json_type(j, '$."テストケースの修正の提案"') = 'array', '提案', NULL) WHERE 名前 = NEW.名前 AND 見出し <> '-';
  INSERT INTO 表の件 SELECT 名前, x.key, x.value, 種 FROM 表の元, json_each(j -> CASE 種 WHEN 'ケース' THEN '$."テストケース"' WHEN '提案' THEN '$."テストケースの修正の提案"' ELSE '$."行"' END) x WHERE 名前 = NEW.名前 AND 種 IS NOT NULL AND typeof(x.key) = 'integer' AND x.type = 'object';
  INSERT INTO ファイル(名前, パス, 中身) SELECT 名前, 道, CASE WHEN 字 IS NULL THEN json_object('誤り', '読めない: ' || 道) WHEN j IS NULL THEN json_object('誤り', 道 || ' を JSON として読めない') WHEN 種 IS NULL THEN '{}'
    ELSE json_object('列', json((SELECT 列 FROM 表の列 c WHERE c.種 = 表の元.種)), '行', json((SELECT json_group_array(json(行) ORDER BY k) FROM 表の行 r WHERE r.名前 = 表の元.名前))) END FROM 表の元 WHERE 名前 = NEW.名前;
END;
-- 前提条件の「画面:」と手順と準備から決める、行の始まりの種類(url、external、api、undecided)。automating-e2e-test-execution の 決まり/始まりのURL.sql と同じ決め方
CREATE VIEW 始まり AS SELECT 名前, k, 前提, 手順, 準備, CASE WHEN 面 = '' OR (面 GLOB 'なし*' AND NOT regexp('^なし[(（]外部:', 面)) THEN 'api'
    WHEN 面 GLOB 'なし*' THEN iif(EXISTS (SELECT 1 FROM json_each(全部の語('「([^」]*)」', 手順)) WHERE regexp('^(https?:\/\/|\/)', 刈る(value))) OR EXISTS (SELECT 1 FROM json_each(全部の語('URL: ([^。\s]+)。', 準備)) WHERE regexp('^(https?:\/\/|\/)', value)), 'external', 'undecided')
    WHEN regexp('^(https?:\/\/|\/)', 刈る(分ける(ifnull(全部の語('[(（]([^)）]*)[)）]$', 面) ->> 0, ''), '、') ->> 0)) THEN 'url' ELSE 'undecided' END AS 種
  FROM (SELECT f.名前, x.key AS k, x.value ->> '$."前提条件"' AS 前提, ifnull(x.value ->> '$."手順"', '') AS 手順, ifnull(x.value ->> '$."準備"', '') AS 準備, 刈る(ifnull(全部の語('画面: ([^。]+)。', ifnull(x.value ->> '$."前提条件"', '')) ->> 0, '')) AS 面 FROM ファイル f, json_each(f.中身, '$."行"') x WHERE f.名前 = 'ケース');
-- 元の文を探す対象の字。表の形の字と、JSON の欄の字を「 | 」でつなぐ
CREATE VIEW 元の字 AS SELECT 名前, k, 行 ->> '$.ID' AS id, (SELECT group_concat(value, ' | ' ORDER BY key) FROM json_each((SELECT json_group_array(value) FROM json_each(行)))) || ifnull((SELECT group_concat(' | ' || 字, '' ORDER BY n) FROM (
    SELECT f.key AS n, o ->> f.value AS 字 FROM json_each('["$.\"前提条件\".\"実施する利用者\".\"役割\"","$.\"前提条件\".\"開始する画面\".\"名前\"","$.\"前提条件\".\"開始する画面\".URL","$.\"前提条件\".\"事前のデータ\".\"内容\"","$.\"準備\""]') f WHERE json_type(o, f.value) = 'text'
    UNION ALL SELECT 10 * i, 手 FROM 表の手順 s WHERE s.名前 = 行の.名前 AND s.k = 行の.k UNION ALL SELECT 10 * i + 1, 期 FROM 表の手順 s WHERE s.名前 = 行の.名前 AND s.k = 行の.k) WHERE 種 = 'ケース' AND 字 <> ''), '') AS 字 FROM 表の行 行の;
