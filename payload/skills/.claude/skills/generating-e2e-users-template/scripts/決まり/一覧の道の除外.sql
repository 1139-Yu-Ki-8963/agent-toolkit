-- 読むファイルの一覧の道のうち、読まない道を除く。list-account-files.mjs の maskedLines が judgeSync で動かす。入力: 一覧 {道: [道の字。NUL は別の字にしてある]}
-- 読まない道は、/ で始まる道、区切りの間が .. か secrets の道、名前が .env で始まるファイル。出す物の 番号 は、読む道の番号
CREATE TABLE 要る入力 AS SELECT '一覧' AS 名前;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE VIEW 出す物(名前, 中身) AS SELECT '番号', json_group_array(CAST(e.key AS INTEGER)) FROM ファイル f, json_each(f.中身, '$.道') e
  WHERE f.名前 = '一覧' AND NOT regexp('^\/|(^|[/\\])(\.\.|secrets)([/\\]|$)|(^|\/)\.env[^/]*\/*$', e.value);
