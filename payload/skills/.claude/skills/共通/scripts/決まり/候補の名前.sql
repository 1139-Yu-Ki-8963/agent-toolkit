-- 崩れの候補の文を、読点で分けた名前の並びにする。かぎ括弧と丸括弧の中の読点では分けない。parse-reply.js の splitCandidates が、judgeSync で動かす
-- 値「文」は候補の文。出す物の labels は、前後の空白を除いた、空でない名前の並び
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('文');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
-- JavaScript の trim が除く空白の字
CREATE TABLE 空白 AS SELECT char(9, 10, 11, 12, 13, 32, 160, 5760, 8192, 8193, 8194, 8195, 8196, 8197, 8198, 8199, 8200, 8201, 8202, 8232, 8233, 8239, 8287, 12288, 65279) AS 字;
-- 深さは、開く括弧で 1 増え、閉じる括弧で 1 減る(0 より下げない)。深さ 0 の読点で切る
CREATE TABLE 字 AS WITH RECURSIVE 文(t) AS (SELECT 値 FROM 値 WHERE 名前 = '文'), 読む(i, c, 深さ, 組) AS (
  SELECT 0, '', 0, 0
  UNION ALL
  SELECT i + 1, substr(t, i + 1, 1),
    CASE WHEN instr('「(（', substr(t, i + 1, 1)) THEN 深さ + 1 WHEN instr('」)）', substr(t, i + 1, 1)) THEN max(0, 深さ - 1) ELSE 深さ END,
    組 + (深さ = 0 AND c = '、')
  FROM 読む, 文 WHERE i < length(t))
  SELECT i, c, 深さ = 0 AND c = '、' AS 切る, 組 FROM 読む WHERE i > 0;
CREATE VIEW 名前の並び(組, 名前) AS SELECT 組, trim(group_concat(c, '' ORDER BY i), (SELECT 字 FROM 空白)) FROM 字 WHERE NOT 切る GROUP BY 組;
CREATE VIEW 出す物(名前, 中身) AS SELECT 'labels', json_group_array(名前 ORDER BY 組) FROM 名前の並び WHERE 名前 <> '';
