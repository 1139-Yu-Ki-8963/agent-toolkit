-- verified <準備情報.json> <工程か -> <setup の report.json> <prep の report.json> [<テストケースの JSON>]: 利用者ごとに、題名「<利用者の名前> でログインする」のテストが合格し、データ.requiredData のすべての行が「できている」で、行ごとに根拠のテストが合格している
-- 根拠は、欄 caseIds の ID ごとの群「[準備] <工程>-<ID>」で、すべて合格し、題名「手順の最初の画面に対象のデータが出る」か「読む手段で対象のデータを読める」のテストを持つもの。工程が - のときは、利用者のログインだけを確かめる
-- テストケースの JSON を渡したときは、呼び名に当たる利用者のいない行と保留にした行の群と、先に準備したほかの工程だけが持つ行を求めない
-- 先に: 前.sql
-- 先に: 表の形.sql
-- 先に: 前提条件の語.sql
-- 先に: ../決まり/秘密.sql
-- 後に: 後.sql
CREATE VIEW 確かめ AS SELECT 'verified' AS 名, '上の行が挙げた利用者かデータの確かめのテストを直して合格させ、info/準備情報.json の状態を直す' AS 直し方;
CREATE VIEW 形 AS SELECT '。直し方: 記録と準備の検査.md の章「準備の検査のコマンドと戻る phase」のコマンドの形で実行し直す' AS 末;
INSERT INTO 誤り SELECT 0, 'verified <準備情報.json> <工程か -> <setup の report.json> <prep の report.json> [<テストケースの JSON>]' || 末, 2 FROM 形 WHERE (SELECT count(*) FROM 引数 WHERE i < 4 AND ifnull(v, '') <> '') < 4;
INSERT INTO 読む(n, 道) SELECT i, v FROM 引数 WHERE i IN (0, 2, 3) ORDER BY i;
INSERT INTO 誤り SELECT 1, 道 || ': JSON でない' || 末, 2 FROM 読む, 形 WHERE n = 0 AND 字 IS NOT NULL AND j IS NULL;
-- 前提条件から、利用者のいない呼び名を使う行の ID と、テストデータの計画の「保留にした行」の ID を、群を求めない行として集める(計画を読めないときは、保留にした行はない)
INSERT INTO 表の元(名前, 道, 見出し) SELECT 'ケース', 元, '-' FROM 秘_場 WHERE 元 IS NOT NULL;
INSERT INTO 表の元(名前, 道, 見出し) SELECT 名前, 道, '-' FROM 他の所, 秘_場 WHERE 実 <> ifnull(実体(元), 解く(元)) AND EXISTS (SELECT 1 FROM ファイル WHERE 名前 = 'ケース' AND 中身 -> '$."列"' IS NOT NULL) ORDER BY 名前;
INSERT INTO 前提の行(工程, id, pre) SELECT 工程, id, pre FROM 前提の元 ORDER BY 名前, k;
-- 要るデータの組(文と ID)。工程 '' はこのテストケース
CREATE TABLE 要る組 AS SELECT 工程, json_array(語, json_group_array(id ORDER BY id)) AS 組 FROM (SELECT DISTINCT 工程, 語, id FROM 前提の語 WHERE 種 = 'デ') GROUP BY 工程, 語;
CREATE TABLE 求めない AS SELECT id FROM 前提の行 WHERE n IN (SELECT n FROM 前提の語 WHERE 工程 = '' AND 種 = 'だ' AND 語 IN (SELECT 名 FROM 秘_欠の表))
  UNION SELECT 刈る(h.value ->> '$.ID') FROM (SELECT 読み解く(全文('cases/' || (j ->> '$."工程"') || '/テストデータの計画.json')) AS 計 FROM 表の元 WHERE 名前 = 'ケース' AND 種 IS NOT NULL AND json_type(j, '$."工程"') = 'text') p,
    json_each(iif(json_type(計, '$."保留にした行"') = 'array', 計 -> '$."保留にした行"', '[]')) h WHERE h.type = 'object' AND json_type(h.value, '$.ID') = 'text' AND 刈る(h.value ->> '$.ID') <> '' AND json_type(h.value, '$."理由"') = 'text' AND 刈る(h.value ->> '$."理由"') <> '';
INSERT INTO 誤り SELECT 2, 'secrets/ のファイル' || iif(元 IS NULL, '', 'かテストケースの JSON ') || 'を読めない(' || ifnull(nullif(符号, ''), '.env の形でない') || ')' || 末, 2 FROM 秘_場, 秘_誤り, 形 WHERE 符号 IS NOT NULL AND NOT EXISTS (SELECT 1 FROM 読む WHERE j IS NULL);
CREATE TABLE 試 AS SELECT x.value ->> '$.titlePath[0]' AS 群, x.value ->> '$.titlePath[#-1]' AS 題, ifnull(x.value ->> '$.status', '') = 'passed' AS 合 FROM 読む, json_each(j, '$.run.results') x WHERE n > 0 AND x.value ->> '$.selected';
CREATE INDEX 試の群 ON 試(群);
CREATE TABLE 人 AS SELECT i AS k, name AS 名, 名 AS 鍵, file AS 所 FROM 秘_人;
INSERT INTO 外れ SELECT 'secrets/users.env と secrets/generated.env に、利用者が 1 人もいない' WHERE NOT EXISTS (SELECT 1 FROM 人);
-- 追加の仕方が「テストの中で作る」のときは、generated.env の利用者がログインの setup を持たない
INSERT INTO 外れ SELECT 所 || ' の ' || 鍵 || ': 合格した「' || 名 || ' でログインする」のテストが report にない' FROM 人, 読む WHERE n = 0 AND NOT (所 = 'generated.env' AND substr((SELECT 刈る(iif(regexp('^`(.*)`$', v), substr(v, 2, length(v) - 2), v)) FROM (SELECT 刈る(ifnull(j ->> '$.categories."アカウント".addMethod.value', '')) AS v)), 1, 8) = 'テストの中で作る')
  AND NOT EXISTS (SELECT 1 FROM 試 WHERE 合 AND 題 = 名 || ' でログインする') ORDER BY k;
CREATE TABLE 工 AS SELECT v AS 工程, (SELECT j -> '$.categories."データ".requiredData' FROM 読む WHERE n = 0) AS 要, ifnull((SELECT v FROM 引数 WHERE i = 4), '') <> '' AS 元 FROM 引数 WHERE i = 1 AND v <> '-';
INSERT INTO 外れ SELECT '準備情報.json に、配列 データ.requiredData がない' FROM 工 WHERE json_type(要) IS NOT 'array';
CREATE TABLE 要 AS SELECT x.key AS k, x.value ->> '$.name' AS 名, x.value ->> '$.status' AS 状, json_type(x.value, '$.notCreated') IS NOT NULL AS 作らず,
    ifnull(regexp('仮-\d+', x.value ->> '$.name'), 0) AND json_type(x.value, '$.notCreated') IS 'text' AND NOT 空か(x.value ->> '$.notCreated') AS 残す, iif(json_type(x.value, '$.caseIds') = 'array', x.value -> '$.caseIds', '[]') AS 群ら,
    json_array(x.value ->> '$.name', json((SELECT json_group_array(value ORDER BY value) FROM (SELECT DISTINCT value FROM json_each(iif(json_type(x.value, '$.caseIds') = 'array', x.value -> '$.caseIds', '[]')))))) AS 組
  FROM 工, json_each(iif(json_type(工.要) = 'array', 工.要, '[]')) x;
DELETE FROM 要 WHERE (SELECT 元 FROM 工) AND 組 IN (SELECT 組 FROM 要る組 WHERE 工程 <> '') AND 組 NOT IN (SELECT 組 FROM 要る組 WHERE 工程 = '');
CREATE TABLE 求 AS SELECT k, i.key AS i, i.value AS id, '[準備] ' || 工程 || '-' || i.value AS 群 FROM 工, 要, json_each(群ら) i WHERE i.value NOT IN (SELECT id FROM 求めない);
CREATE VIEW 並 AS SELECT *, (SELECT ifnull(group_concat(value, '、' ORDER BY key), '') FROM json_each(群ら)) AS 名ら, NOT 残す AND (群ら = '[]' OR k IN (SELECT k FROM 求)) AS 見る FROM 要;
INSERT INTO 外れ SELECT 文 FROM (
  SELECT k, 0 AS o, 0 AS i, 'データ.requiredData ' || 名ら || ': 欄 notCreated を持ち、条件「' || ifnull(名, 'undefined') || '」が仮-番号を持たない' AS 文 FROM 並 WHERE 作らず AND NOT 残す
  UNION ALL SELECT k, 1, 0, 'データ.requiredData ' || 名ら || ': 状態が「' || ifnull(状, 'undefined') || '」' FROM 並 WHERE 見る AND 状 IS NOT 'できている'
  UNION ALL SELECT q.k, 2, q.i, 'データ.requiredData ' || id || ': 状態が「できている」で、群「' || 群 || '」に、すべて合格し「手順の最初の画面に対象のデータが出る」か「読む手段で対象のデータを読める」を持つテストがない' FROM 並 p JOIN 求 q ON q.k = p.k WHERE 見る AND 状 = 'できている'
    AND NOT ifnull((SELECT min(合) AND max(題 IN ('手順の最初の画面に対象のデータが出る', '読む手段で対象のデータを読める')) FROM 試 t WHERE t.群 = q.群), 0)
) ORDER BY k, o, i;
