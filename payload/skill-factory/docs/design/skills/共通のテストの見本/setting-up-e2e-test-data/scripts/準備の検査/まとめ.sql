-- このフォルダの決まりを 1 本にまとめた物。行「-- ■ 名前.sql」から次の「-- ■」の前までが、道「まとめ.sql/名前.sql」の指す決まりになる
-- ■ schema.sql
-- schema <place か plan か matching> <JSON>: 場所の JSON、テストデータの計画の JSON、突き合わせの JSON が、欄の抜け、空の値、決まった値の外の値、決まった欄の外の欄を持たない。
-- 形は references/ の .schema.json(共有の 形の外れ で確かめる)、行をまたぐ合否は ../共通/references/まとめ.sql/準備の3つのJSON.sql が決める
-- 先に: まとめ.sql/schemaの中身.sql
-- 先に: ../../references/まとめ.sql/準備の3つのJSON.sql
DROP VIEW 問題;
DELETE FROM 要る入力;
CREATE TABLE 頼み AS SELECT a ->> '$[0]' AS 類, a ->> '$[1]' AS 道, CASE a ->> '$[0]' WHEN 'place' THEN 'テストケースの場所' WHEN 'plan' THEN 'テストデータの計画' WHEN 'matching' THEN '突き合わせ' END AS 形
  FROM (SELECT 値 AS a FROM 値 WHERE 名前 = '引数');
CREATE TABLE 誤り AS SELECT '呼び出しの誤り: schema <place か plan か matching> <JSON>。直し方: 記録と準備の検査.md の章「準備の検査のコマンドと戻る phase」のコマンドの形で実行し直す' AS 文 FROM 頼み WHERE 形 IS NULL OR ifnull(道, '') = '';
CREATE TABLE 読めず AS SELECT CASE WHEN 全文(道) IS NULL THEN '読めない: ' || 道 ELSE 道 || ' を JSON として読めない' END AS 文 FROM 頼み WHERE NOT EXISTS (SELECT 1 FROM 誤り) AND 読み解く(全文(道)) IS NULL;
CREATE TABLE 形の結果 AS SELECT 形の外れ(道((SELECT 値 FROM 値 WHERE 名前 = 'スキルのフォルダ'), 'references/' || 形 || '.schema.json'), 道) AS j FROM 頼み WHERE NOT EXISTS (SELECT 1 FROM 誤り) AND NOT EXISTS (SELECT 1 FROM 読めず);
CREATE TABLE 違(順 INTEGER PRIMARY KEY, 文 TEXT);
INSERT INTO 違(文) SELECT 文 FROM 読めず WHERE NOT EXISTS (SELECT 1 FROM 誤り);
INSERT INTO 違(文) SELECT 頼み.道 || ': ' || x.value FROM 頼み, 形の結果, json_each(形の結果.j, '$.lines') x ORDER BY x.key;
INSERT INTO 違(文) SELECT 頼み.道 || ': ' || 外れ.場所 || ': ' || 外れ.理由 FROM 頼み, 外れ WHERE EXISTS (SELECT 1 FROM 形の結果) ORDER BY 外れ.rowid;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '', 文, NULL, 2 FROM 誤り
  UNION ALL SELECT '', (SELECT group_concat(文, char(10)) FROM (SELECT 文 FROM 違 ORDER BY 順)) || char(10) || '問題あり: schema ' || (SELECT count(*) FROM 違) || ' 件。直し方: 上の行が挙げた JSON の欄を、リファレンス「テストデータの計画と突き合わせの形」の決まった形に合わせて直す', NULL, 1
    WHERE EXISTS (SELECT 1 FROM 違);
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', json_array('問題なし: schema');
-- ■ schemaの中身.sql
-- まとめ.sql/schema.sql の「先に」: 確かめる JSON を、表「ファイル」の 中身 に入れる。引数の形の誤りと、読めないことの文は まとめ.sql/schema.sql が出す
INSERT INTO ファイル SELECT '中身', 道, 読み解く(全文(道)) FROM (SELECT a ->> '$[0]' AS 類, a ->> '$[1]' AS 道 FROM (SELECT 値 AS a FROM 値 WHERE 名前 = '引数'))
  WHERE 類 IN ('place', 'plan', 'matching') AND 読み解く(全文(道)) IS NOT NULL;
