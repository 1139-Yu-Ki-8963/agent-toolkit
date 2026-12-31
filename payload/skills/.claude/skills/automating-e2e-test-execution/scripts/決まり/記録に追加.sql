-- 記録 cases/<工程>/記録.json の欄「節」の末尾に、節のファイルの節を追加した全文を作り、今の中身と比べるか(compare)、記録.json に書く(write)(step 7-2、7-4)
-- 入力は 動作:=<compare か write>、e2e:=<e2e のフォルダ>、工程:=、節ファイル:=<節のファイル>。作業フォルダで実行する
-- 終了コード: compare は、0 は記録.json がない、3 は今の末尾の節が追加する節と同じ、4 は違う。write は 0 は書けた。どちらも、1 は記録.json があるのに読めないか形が違うか書けない。2 は呼び出しの誤りか、節のファイルを読めないか形が違うか、記録の全文.json を書けない
-- 2 つ以上の step が使う理由: 引数の違い
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE a AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '動作') AS m, (SELECT 値 FROM 値 WHERE 名前 = 'e2e') AS e, (SELECT 値 FROM 値 WHERE 名前 = '工程') AS s,
  (SELECT 値 FROM 値 WHERE 名前 = '節ファイル') AS f, (SELECT count(*) FROM 値 WHERE 名前 = '余り') AS 余,
  (SELECT 値 FROM 値 WHERE 名前 = 'スキルのフォルダ') || '/scripts/shared/記録.sql' AS 形決;
CREATE TABLE 呼 AS SELECT coalesce(m IN ('compare', 'write') AND e <> '' AND s <> '' AND f <> '' AND 余 = 0 AND instr(s, '/') = 0 AND instr(s, char(92)) = 0 AND substr(s, 1, 1) <> '.', 0) AS ok FROM a;
-- 節のファイルと記録.json の今の中身。記録の形の外れは、shared/記録.sql に確かめさせる
CREATE TABLE 読 AS SELECT 全文(f) AS 節字, 道(e, 'cases/' || s || '/記録.json') AS 道, つなぐ(親(f), '記録の全文.json') AS 全道 FROM a, 呼 WHERE ok;
CREATE TABLE 読2 AS SELECT 道, 全道, 節字, 読み解く(節字) AS 節, 全文(道) AS 今字, 読み解く(全文(道)) AS 今読 FROM 読;
CREATE TABLE b AS SELECT CASE WHEN 節 IS NULL THEN coalesce(読めない理由(f), JSONの誤り(f), 'ENOENT') END AS 節誤, 道, 全道,
  -- 親のパスがファイルのときも、記録.json はないとする
  CASE WHEN 節 IS NULL THEN NULL WHEN 今字 IS NULL THEN CASE WHEN ifnull(読めない理由(道), 'ENOTDIR') <> 'ENOTDIR' THEN '読めない' ELSE 'ない' END WHEN 今読 IS NULL THEN '壊れた' ELSE 'ある' END AS 状,
  節, coalesce(今読, json_object('工程', s, '節', json_array())) AS 今 FROM 読2, a;
CREATE VIEW 節の外れ(n, t) AS SELECT x.key, x.value FROM a, b, json_each(決まりの結果(a.形決, json_object('元', json_object('中身', json(b.節)), '単位', json_object('値', '節')), '.') -> '$."出す物"."行"') x WHERE b.節 IS NOT NULL;
CREATE VIEW 記録の外れ(n, t) AS SELECT x.key, x.value FROM a, b, json_each(決まりの結果(a.形決, json_object('元', json_object('中身', json(b.今)), '単位', json_object('値', '全体')), '.') -> '$."出す物"."行"') x WHERE b.状 = 'ある';
CREATE TABLE 文(t TEXT);
INSERT INTO 文 VALUES ('記録に追加する節を、リファレンス references/書くファイルの形.md の「記録の雛形」の章の形の JSON で節のファイルに書いてから、もう一度実行する。');
CREATE TABLE 誤(順 INTEGER, 理 TEXT, 次 TEXT, 終 INTEGER);
INSERT INTO 誤 SELECT 1, '記録に節を追加するスクリプトの呼び出しが誤っている(引数が <compare か write> と "<e2e のフォルダ>" と <工程> と "<節のファイル>" の 4 つでない)。',
  'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/記録に追加.sql" 動作:=<compare か write> e2e:="<e2e のフォルダ>" 工程:=<工程> 節ファイル:="<節のファイル>" の形で、作業フォルダで、もう一度実行する。', 2 FROM 呼 WHERE NOT ok;
INSERT INTO 誤 SELECT 2, '記録に追加する節のファイル ' || f || ' を JSON として読めない(' || 節誤 || ')。', t, 2 FROM a, b, 文 WHERE 節誤 IS NOT NULL;
INSERT INTO 誤 SELECT 3, '記録に追加する節のファイル ' || f || ' が、記録の節の形に合わない(' || (SELECT group_concat(t, '、' ORDER BY n) FROM 節の外れ WHERE n < 5)
  || CASE WHEN (SELECT count(*) FROM 節の外れ) > 5 THEN '、ほか ' || ((SELECT count(*) FROM 節の外れ) - 5) || ' 件' ELSE '' END || ')。', 文.t, 2 FROM a, 文 WHERE EXISTS (SELECT 1 FROM 節の外れ);
INSERT INTO 誤 SELECT 4, 道 || ' を読めない。', 'ファイルの権限を確かめてから、もう一度実行する。', 1 FROM b WHERE 状 = '読めない';
INSERT INTO 誤 SELECT 5, 道 || ' を JSON として読めない。', '記録.json を直すか別の場所に写してから、もう一度実行する。', 1 FROM b WHERE 状 = '壊れた';
INSERT INTO 誤 SELECT 6, 道 || ' が記録の形に合わない(' || (SELECT group_concat(t, '、' ORDER BY n) FROM 記録の外れ WHERE n < 5) || ')。', '記録.json を直すか別の場所に写してから、もう一度実行する。', 1
  FROM b WHERE EXISTS (SELECT 1 FROM 記録の外れ);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '記録', 理, 次, 終 FROM 誤 ORDER BY 順;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', json_array(json_object('先', CASE m WHEN 'compare' THEN 全道 ELSE 道 END, 'json', json(json_insert(今, '$."節"[#]', json(節))))) FROM a, b
  UNION ALL SELECT '表示', json_array(CASE m WHEN 'compare' THEN '記録の全文: ' || 全道 ELSE '書いた: ' || 道 END) FROM a, b
  -- 同じ節がもう末尾に入っているときは 3(同じ節を 2 回追加しない)
  UNION ALL SELECT '終了', CASE WHEN m = 'write' OR 状 = 'ない' THEN '0' WHEN 今 -> '$."節"[#-1]' IS 節 THEN '3' ELSE '4' END FROM a, b
  UNION ALL SELECT '書けない', json_object('理由', '{先} を書けない。',
    '次', CASE m WHEN 'compare' THEN (SELECT 親(全道) FROM b) || ' に書けるかを確かめてから、もう一度実行する。' ELSE 'フォルダの権限を確かめてから、もう一度実行する。' END,
    '終了', CASE m WHEN 'compare' THEN 2 ELSE 1 END) FROM a;
