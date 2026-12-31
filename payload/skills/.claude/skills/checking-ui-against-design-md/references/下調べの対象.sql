-- 目的: search-violation-examples.js が流す決まり。ボタンの位置の規則、コードを探す規則、位置を決める CSS の指定を選ぶ
-- 引数: 対象=<{文: [規則の文]} か {探す: [[確かめる場所, 検索の形の数]]} か {指定: [[CSS のプロパティ, 値]]} の JSON>
-- 終了コード: 0 だけ(止まる条件はない)
-- 2 つ以上の step が使う理由: 引数の違い
-- 出す物: 位置の規則、探す規則、位置の指定のそれぞれに、選んだ要素の、渡した配列の中の位置(0 から)
-- 大文字と小文字を区別しない語は、regexp に区別しない指定がないので、[Aa] の形で書く
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('対象');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 入 AS SELECT 中身 FROM ファイル WHERE 名前 = '対象';
-- ボタンの位置の決まりは、DESIGN.md を作るたびに置く節が変わるので、節でなく規則の文で決める。ボタンの大きさや数の決まりを除くため、位置の語も見る
CREATE VIEW 位置の規則(位置) AS
  SELECT e.key FROM 入, json_each(入.中身, '$."文"') AS e
  WHERE regexp('ボタン|\b[Bb][Uu][Tt][Tt][Oo][Nn]', e.value)
    AND regexp('中央|左|右|端|上部|下部|配置|置く|揃え|そろえ|並べ|\b(?:[Cc][Ee][Nn][Tt][Ee][Rr]|[Ll][Ee][Ff][Tt]|[Rr][Ii][Gg][Hh][Tt]|[Aa][Ll][Ii][Gg][Nn])', e.value);
-- 画面だけで確かめる規則をコードで探さないため、確かめる場所に「コード」を含む規則のうち、検索の形を持つものを選ぶ
CREATE VIEW 探す規則(位置) AS
  SELECT e.key FROM 入, json_each(入.中身, '$."探す"') AS e
  WHERE regexp('コード', e.value ->> 0) AND (e.value ->> 1) > 0;
CREATE VIEW 位置の指定(位置) AS
  SELECT 位置 FROM (SELECT e.key AS 位置, lower(e.value ->> 0) AS プロパティ, e.value ->> 1 AS 値の字 FROM 入, json_each(入.中身, '$."指定"') AS e)
  WHERE CASE
    -- margin の数の値は間隔の指定で、位置をそろえる指定でないため、auto のときだけ数える
    WHEN プロパティ GLOB 'margin*' THEN regexp('\b[Aa][Uu][Tt][Oo]\b', 値の字)
    -- inherit などの値は、向きを自分で決めないため、寄せる向きの値だけを数える
    WHEN プロパティ = 'text-align' THEN regexp('\b(?:[Ll][Ee][Ff][Tt]|[Rr][Ii][Gg][Hh][Tt]|[Cc][Ee][Nn][Tt][Ee][Rr]|[Ss][Tt][Aa][Rr][Tt]|[Ee][Nn][Dd])\b', 値の字)
    -- none や inherit などの値は、位置を決めない指定なので除く
    ELSE NOT regexp('\b(?:[Nn][Oo][Nn][Ee]|[Ii][Nn][Hh][Ee][Rr][Ii][Tt]|[Ii][Nn][Ii][Tt][Ii][Aa][Ll]|[Uu][Nn][Ss][Ee][Tt])\b', 値の字)
  END;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '位置の規則', (SELECT json_group_array(位置) FROM 位置の規則)
  UNION ALL SELECT '探す規則', (SELECT json_group_array(位置) FROM 探す規則)
  UNION ALL SELECT '位置の指定', (SELECT json_group_array(位置) FROM 位置の指定);
