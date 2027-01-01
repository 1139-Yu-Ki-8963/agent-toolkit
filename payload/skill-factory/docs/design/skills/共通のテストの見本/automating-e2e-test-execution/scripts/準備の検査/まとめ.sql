-- このフォルダの決まりを 1 本にまとめた物。行「-- ■ 名前.sql」から次の「-- ■」の前までが、道「まとめ.sql/名前.sql」の指す決まりになる
-- ■ 前.sql
-- 準備の検査の確かめの決まりの、共通の表とビュー。各決まりは、表「外れ」(違反の行)と表「読む」(読むファイル)を埋める
-- 引数(e2e のフォルダで流す): node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" 準備の検査/<確かめの名前>.sql 引数:=<確かめごとの引数の JSON の配列>
-- 終了コード: 0 は合格。1 は不合格。2 は呼び出しの誤りか、読むファイルがない
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 引数 AS SELECT key AS i, value AS v FROM json_each((SELECT 値 FROM 値 WHERE 名前 = '引数'));
CREATE TABLE 外れ(文 TEXT);
-- 違反にせずに知らせる行。合格のときも不合格のときも標準出力に出す
CREATE TABLE 注記(文 TEXT);
-- 読むファイル(n は読む順)。読めないものがあれば、呼び出しの誤りで止める
CREATE TABLE 読む(n INTEGER PRIMARY KEY, 道 TEXT, 字 TEXT, j TEXT);
CREATE TRIGGER 読んだ AFTER INSERT ON 読む BEGIN UPDATE 読む SET 字 = 全文(NEW.道), j = 読み解く(全文(NEW.道)) WHERE n = NEW.n; END;
-- 呼び出しの誤り(1 件でもあれば、違反の行を出さない)
CREATE TABLE 誤り(o INTEGER, 文 TEXT, 終了 INTEGER);
CREATE VIEW 止 AS
  SELECT -1 AS o, 0 AS n, '呼び出しの誤り: ' || 文 AS 文, 終了 FROM (SELECT * FROM 誤り ORDER BY o LIMIT 1)
  UNION ALL SELECT 0, n, CASE WHEN 字 IS NULL THEN '呼び出しの誤り: 読めない: ' || 道 || '。直し方: そのファイルを作るか、パスを直してから実行し直す(ファイルを作る step は、記録と準備の検査.md の章の表の「戻る phase」が指す)'
    ELSE 道 || ': JSON でない' END, CASE WHEN 字 IS NULL THEN 2 ELSE 1 END FROM 読む WHERE 字 IS NULL OR (j IS NULL AND 道 GLOB '*.json');
