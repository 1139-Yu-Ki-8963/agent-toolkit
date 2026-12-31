-- 仕様管理票の結果の表示。値: 先=<仕様管理のフォルダ> 要確認=<件数> 仕様=<件数> 変更なし1..=<変更なしのファイルのパス>(0 個以上)
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE v AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '先') dir, (SELECT 値 FROM 値 WHERE 名前 = '要確認') n, (SELECT 値 FROM 値 WHERE 名前 = '仕様') t;
-- OS と渡されたパスの書き方によらず同じ形で表示するため、末尾の区切りを除き、「\」を「/」にそろえる
CREATE TABLE b AS SELECT replace(rtrim(coalesce(dir, ''), '/\'), '\', '/') base FROM v;
CREATE TABLE 同 AS SELECT replace(値, '\', '/') p FROM 値 WHERE 名前 GLOB '変更なし*';
CREATE TABLE 名(順 INTEGER, x TEXT);
INSERT INTO 名 VALUES (1, 'spec.db'), (2, 'spec.sql'), (3, '仕様管理票.html');
CREATE TABLE 行 AS SELECT 順, '- ' || x || ': ' || base || '/' || x || CASE WHEN EXISTS(SELECT 1 FROM 同 WHERE p = x OR substr(p, -length(x) - 1) = '/' || x) THEN '(変更なし)' ELSE '' END l FROM 名, b;
INSERT INTO 行 SELECT 0, '**仕様管理票を作りました**';
INSERT INTO 行 SELECT 8, '- 要確認の件数: ' || CAST(n AS INTEGER) || ' 件' FROM v;
INSERT INTO 行 SELECT 9, '- 仕様の件数: ' || CAST(t AS INTEGER) || ' 件' FROM v;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '表示の引数が、先:= と、0 以上の整数の 要確認:= と 仕様:= と、変更なし<番号>:=(書き出すファイルのパス。0 個以上)の形でない', 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/表示の結果.sql" 先:="<仕様管理のフォルダ>" 要確認:=<要確認の件数> 仕様:=<仕様の件数> [変更なし1:="<パス>"...] の形で、もう一度実行する', 2
  FROM v WHERE coalesce(dir, '') = '' OR NOT regexp('^[0-9]+$', coalesce(n, '')) OR NOT regexp('^[0-9]+$', coalesce(t, '')) OR EXISTS(SELECT 1 FROM 同 WHERE NOT EXISTS(SELECT 1 FROM 名 WHERE p = x OR substr(p, -length(x) - 1) = '/' || x));
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', json_group_array(l) FROM (SELECT l FROM 行 ORDER BY 順);
