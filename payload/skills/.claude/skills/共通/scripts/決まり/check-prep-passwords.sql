-- 準備の検査/passwords.sql の違反の行を、直せる物(標準出力の行)と、users.env の利用者のパスワードを含む物(中止)に分ける。値は扱わず、変数の名前の行だけを読む
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/check-prep-passwords.sql users:=<check-users-env の標準出力> first:=<その最初の行> errors:=<準備の検査/passwords.sql の標準エラー> dir:=<e2e のフォルダ> usersEnv:=<users.env の道> next:=<確かめを実行できないときの次にすること>
-- 終了: 1 は直せる違反がある。2 は確かめを実行できない。6 は users.env の利用者のパスワードが含まれる
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 値の(n, v) AS SELECT 名前, 値 FROM 値;
CREATE VIEW 利用者(j) AS SELECT CASE WHEN json_valid((SELECT v FROM 値の WHERE n = 'users')) THEN (SELECT v FROM 値の WHERE n = 'users') END;
CREATE VIEW 行(i, l) AS
  WITH RECURSIVE s(i, l, rest) AS (
    SELECT 0, '', (SELECT v FROM 値の WHERE n = 'errors') || char(10)
    UNION ALL SELECT i + 1, substr(rest, 1, instr(rest, char(10)) - 1), substr(rest, instr(rest, char(10)) + 1) FROM s WHERE rest <> '')
  SELECT i, l FROM s WHERE l LIKE 'パスワードの変数 %';
CREATE VIEW 持ち主(i, k) AS
  SELECT i, substr(r, 1, instr(r, '_PASSWORD ') - 1) FROM (SELECT i, substr(l, length('パスワードの変数 E2E_USER_') + 1) AS r FROM 行 WHERE substr(l, 1, length('パスワードの変数 E2E_USER_')) = 'パスワードの変数 E2E_USER_')
  WHERE instr(r, '_PASSWORD ') > 1;
CREATE VIEW 変えられない(k, i) AS
  SELECT k, min(i) FROM 持ち主 WHERE k IN (SELECT u.value FROM 利用者, json_each(利用者.j, '$.users') u) GROUP BY k;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '入力', 'パスワードの確かめを実行できない(' || (SELECT v FROM 値の WHERE n = 'first') || ')。', (SELECT v FROM 値の WHERE n = 'next'), 2
    FROM 利用者 WHERE ifnull(json_type(j), 'null') = 'null'
  UNION ALL
  SELECT '利用者', 'users.env の利用者 ' || group_concat(k, '、') || ' のパスワードが、準備情報か準備のファイルの値と同じ字を持つ。',
    'その利用者のパスワードを、' || (SELECT v FROM 値の WHERE n = 'usersEnv') || ' とアプリの両方で変えてから、もう一度依頼する。', 6
    FROM (SELECT k FROM 変えられない ORDER BY i) HAVING count(*) > 0;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '表示', (SELECT json_group_array(l) FROM (SELECT l FROM 行 ORDER BY i))
  UNION ALL SELECT '終了', 1;
