-- 目的: scripts/merge-findings.js が流す決まり。指摘の規則が、入力の上限(桁数、文字数)の決まりかを決める
-- 引数: 文=<指摘ごとの「規則の引用、改行、規則の番号と文」の配列の JSON>
-- 出す物: 結果(文の順の真偽)
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES('文');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
-- 規則の番号はプロジェクトごとに違い、番号では上限の決まりを見分けられないため、規則の文の語で見分ける。maxlength と minlength は、大文字と小文字を分けない
CREATE VIEW 出す物(名前, 中身) AS SELECT '結果', (SELECT json_group_array(json(iif(
    regexp('[Mm][Aa][Xx][Ll][Ee][Nn][Gg][Tt][Hh]|[Mm][Ii][Nn][Ll][Ee][Nn][Gg][Tt][Hh]|入力桁数|(入力|文字)[^。]{0,10}(桁数|文字数|上限)', e.value), 'true', 'false')) ORDER BY e.key)
  FROM ファイル f, json_each(f.中身) e WHERE f.名前 = '文');
