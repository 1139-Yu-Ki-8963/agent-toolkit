-- prep <テストデータの計画> <工程> <report.json> [<テストケースの JSON>]: 作るデータが「なし」でない行ごとに、群「[準備] <工程>-<ID>」のテストが合格
-- テストケースの JSON を渡したときは、呼び名に当たる利用者のいない行と、保留にした行の群を求めない
-- 先に: 前.sql
-- 先に: 表の形.sql
-- 先に: 前提条件の語.sql
-- 先に: ../決まり/秘密.sql
-- 後に: 後.sql
CREATE VIEW 確かめ AS SELECT 'prep' AS 名, '上の行が挙げた ID の群を、cases/<工程>/準備の確かめ.e2e.ts に追加するか直し、npm run prep:check -- lib/ cases/<工程>/ を実行し直す' AS 直し方;
CREATE VIEW 形 AS SELECT '。直し方: 記録と準備の検査.md の章「準備の検査のコマンドと戻る phase」のコマンドの形で実行し直す' AS 末;
INSERT INTO 誤り SELECT 0, 'prep <テストデータの計画> <工程> <report.json> [<テストケースの JSON>]' || 末, 2 FROM 形 WHERE (SELECT count(*) FROM 引数 WHERE i < 3 AND ifnull(v, '') <> '') < 3;
INSERT INTO 誤り SELECT 1, 'secrets/ のファイルかテストケースの JSON を読めない(' || ifnull(nullif(符号, ''), '.env の形でない') || ')' || 末, 2 FROM 秘_場, 秘_誤り, 形 WHERE 元 IS NOT NULL AND 符号 IS NOT NULL;
INSERT INTO 読む(n, 道) SELECT i, v FROM 引数 WHERE i IN (0, 2) ORDER BY i;
INSERT INTO 誤り SELECT 2, iif(字 IS NULL, '読めない: ' || 道, 道 || ' を JSON として読めない') || '。直し方: そのファイルを作るか、パスを直してから実行し直す(ファイルを作る step は、記録と準備の検査.md の章の表の「0 でないときに戻る phase」が決める)', 2 FROM 読む WHERE n = 0 AND j IS NULL;
-- 前提条件から、利用者のいない呼び名を使う行の ID と、テストデータの計画の「保留にした行」の ID を、群を求めない行として集める(計画を読めないときは、保留にした行はない)
INSERT INTO 表の元(名前, 道, 見出し) SELECT 'ケース', 元, '-' FROM 秘_場 WHERE 元 IS NOT NULL;
INSERT INTO 前提の行(工程, id, pre) SELECT 工程, id, pre FROM 前提の元 ORDER BY k;
CREATE TABLE 求めない AS SELECT id FROM 前提の行 WHERE n IN (SELECT n FROM 前提の語 WHERE 工程 = '' AND 種 = 'だ' AND 語 IN (SELECT 名 FROM 秘_欠の表))
  UNION SELECT 刈る(h.value ->> '$.ID') FROM (SELECT 読み解く(全文('cases/' || (j ->> '$."工程"') || '/テストデータの計画.json')) AS 計 FROM 表の元 WHERE 名前 = 'ケース' AND 種 IS NOT NULL AND json_type(j, '$."工程"') = 'text') p,
    json_each(iif(json_type(計, '$."保留にした行"') = 'array', 計 -> '$."保留にした行"', '[]')) h WHERE h.type = 'object' AND json_type(h.value, '$.ID') = 'text' AND 刈る(h.value ->> '$.ID') <> '' AND json_type(h.value, '$."理由"') = 'text' AND 刈る(h.value ->> '$."理由"') <> '';
-- 最初の表の種類(テストケース、計画、突き合わせ)。計画だけが、列「作るデータ」を持つ
CREATE TABLE 表 AS SELECT 道, j, CASE WHEN json_type(j, '$."テストケース"') = 'array' THEN 0
    WHEN json_type(j, '$."作らない理由"') IS NOT NULL OR json_type(j, '$."決めた経緯"') IS NOT NULL OR EXISTS (SELECT 1 FROM json_each(j, '$."行"') x WHERE x.type = 'object' AND json_type(x.value, '$."作るデータ"') IS NOT NULL) THEN 1
    WHEN json_type(j, '$."行"') = 'array' OR json_type(j, '$."テストケースの修正の提案"') IS NOT NULL THEN 0 END AS 計画 FROM 読む WHERE n = 0 AND j IS NOT NULL;
INSERT INTO 誤り SELECT 3, 道 || ' に、見出し「-」の下の表がない' || 末, 2 FROM 表, 形 WHERE 計画 IS NULL;
INSERT INTO 外れ SELECT '列「作るデータ」がない(見出し「(最初の表)」の表)' FROM 表 WHERE 計画 = 0;
CREATE TABLE 行 AS SELECT x.key AS k, iif(json_type(x.value, '$.ID') = 'text', x.value ->> '$.ID', '') AS id, '[準備] ' || (SELECT v FROM 引数 WHERE i = 1) || '-' || iif(json_type(x.value, '$.ID') = 'text', x.value ->> '$.ID', '') AS 群 FROM 表, json_each(j, '$."行"') x
  WHERE 計画 = 1 AND x.type = 'object' AND x.value ->> '$."作るデータ"' IS NOT 'なし';
CREATE TABLE 試 AS SELECT x.key AS k, x.value ->> '$.titlePath[0]' AS 群, ifnull(x.value ->> '$.status', 'undefined') AS 果 FROM 読む, json_each(j, '$.run.results') x WHERE n = 2 AND x.value ->> '$.selected' AND x.value ->> '$.kind' = 'test';
INSERT INTO 外れ SELECT id || ': ' || iif(t.k IS NULL, '「' || r.群 || '」のテストがない', 果) FROM 行 r LEFT JOIN 試 t USING (群) WHERE 果 IS NOT 'passed' AND id NOT IN (SELECT id FROM 求めない) ORDER BY r.k, t.k;
