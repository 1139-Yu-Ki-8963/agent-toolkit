-- ユーザーの直すずれの答えの文を、画面ごとの fixing-ui-alignment への依頼の文に分けて、<一時フォルダ>/直しの依頼.json に書き、依頼の番号を出す
-- 入力: 範囲=<一時フォルダ>/調べる範囲.json、記録=<一時フォルダ>/書いたファイルの記録.json(どちらも形を確かめる)、tmp:=<一時フォルダ>
-- 読むもの: <一時フォルダ>/直すずれの答え.txt
-- 終了: 0 は書いた。6 は直さずに終える答え。8 は答えがどの画面の一覧を指すかが決まらない。2 は呼び出しの誤りか、読めないファイル
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 引数 AS SELECT (SELECT 値 FROM 値 WHERE 名前='tmp') AS tmp;
CREATE VIEW 答え AS SELECT 全文(つなぐ(tmp, '直すずれの答え.txt')) AS 文, 在るか(つなぐ(tmp, '直すずれの答え.txt')) AS ある FROM 引数;
CREATE VIEW 作業 AS SELECT json_extract(中身, '$.作業フォルダ') AS 作業 FROM ファイル WHERE 名前='範囲';
CREATE VIEW 一覧 AS SELECT CAST(s.key AS INTEGER) AS 順, json_extract(s.value, '$.一覧') AS 一覧 FROM ファイル f, json_each(f.中身, '$.画面') s WHERE f.名前='記録';
-- 「直さない。」のように句点を付けた答えも、同じ答えとして読む
CREATE VIEW やめる AS SELECT 1 FROM (SELECT 刈る(文) AS t FROM 答え) WHERE CASE WHEN substr(t, -1)='。' THEN substr(t, 1, length(t)-1) ELSE t END IN ('直さない', 'あとで');
CREATE VIEW 行 AS SELECT CAST(j.key AS INTEGER) AS 順, j.value AS 生, 刈る(j.value) AS t, ' の指摘を直して。' AS 頭 FROM 答え, json_each(分ける(文, '\r?\n')) j;
CREATE VIEW 行と始まり AS SELECT 順, 生, t, 頭, (length(t)>=length(頭) AND substr(t, -length(頭))=頭) AS 始まり FROM 行;
CREATE VIEW 行と組 AS SELECT 順, 生, t, 頭, 始まり, SUM(始まり) OVER (ORDER BY 順) AS 組 FROM 行と始まり;
CREATE VIEW 前の文 AS SELECT 刈る(COALESCE(group_concat(生, char(10) ORDER BY 順), '')) AS typed FROM 行と組 WHERE 組=0;
CREATE VIEW 貼った組 AS SELECT 組,
  (SELECT つなぐ(作業, substr(h.t, 1, length(h.t)-length(h.頭))) FROM 行と組 h, 作業 WHERE h.組=g.組 AND h.始まり) AS 一覧,
  刈る(group_concat(CASE WHEN 始まり THEN t ELSE 生 END, char(10) ORDER BY 順)) AS 文 FROM 行と組 g WHERE 組>0 GROUP BY 組;
-- 番号だけを手で書いた答えは、調べた画面が 1 つのときだけ、その画面の一覧を指すとする
CREATE VIEW 見つけた AS
  SELECT 組 AS 番号, 一覧, 文 FROM 貼った組
  UNION ALL SELECT 1, l.一覧, 刈る(l.一覧 || ' の指摘を直して。' || char(10) || p.typed) FROM 前の文 p, 一覧 l
    WHERE NOT EXISTS(SELECT 1 FROM 貼った組) AND p.typed<>'' AND (SELECT COUNT(*) FROM 一覧)=1;
CREATE VIEW 決まらない AS SELECT 1 WHERE NOT EXISTS(SELECT 1 FROM 見つけた)
  OR (EXISTS(SELECT 1 FROM 貼った組) AND (SELECT typed FROM 前の文)<>'')
  OR EXISTS(SELECT 1 FROM 見つけた WHERE 一覧 NOT IN (SELECT 一覧 FROM 一覧));
CREATE VIEW 中止 AS
  SELECT 1 AS 順, '引数「' || 名前 || '」が、使い方に合わない' AS 理由, 'もう一度依頼する。一時フォルダのファイルは、スキルが作り直す' AS 直し方, 2 AS 終了 FROM 値 WHERE (名前 = '余り' OR 名前 NOT GLOB '*[^-A-Za-z0-9_]*') AND 名前 NOT IN ('tmp','範囲のパス','記録のパス')
  UNION ALL SELECT 2, '引数 --tmp が 1 つでない', 'もう一度依頼する。一時フォルダのファイルは、スキルが作り直す', 2 FROM 引数 WHERE tmp IS NULL
  UNION ALL SELECT 3, つなぐ(tmp, '直すずれの答え.txt') || ' がない', 'もう一度依頼する。一時フォルダのファイルは、スキルが作り直す', 2 FROM 引数, 答え WHERE NOT ある
  UNION ALL SELECT 4, つなぐ(tmp, '直すずれの答え.txt') || ' を読めない', '理由の行が指すファイルかフォルダを読み書きできるかを確かめてから、もう一度依頼する', 2 FROM 引数, 答え WHERE ある AND 文 IS NULL
  UNION ALL SELECT 5, '答えが、どの画面の整列の指摘の一覧を指すかが決まらない', 'レポートの「チャットに貼る文をコピー」で作った文を、1 行目から変えずに貼る', 8 FROM 答え WHERE 文 IS NOT NULL AND NOT EXISTS(SELECT 1 FROM やめる) AND EXISTS(SELECT 1 FROM 決まらない);
CREATE VIEW 問題 AS SELECT '答え' AS 場所, 理由, 直し方, 終了 FROM 中止 ORDER BY 順;
CREATE VIEW 出す物 AS
  SELECT '終了' AS 名前, '6' AS 中身 WHERE EXISTS(SELECT 1 FROM やめる)
  UNION ALL SELECT '書く', json_array(json_object('先', つなぐ(tmp, '直しの依頼.json'), 'json', json_object('依頼',
    json((SELECT json_group_array(json_object('番号', 番号, '一覧', 一覧, '文', 文) ORDER BY 番号) FROM 見つけた))))) FROM 引数 WHERE NOT EXISTS(SELECT 1 FROM やめる)
  UNION ALL SELECT '表示', (SELECT json_group_array(番号 ORDER BY 番号) FROM 見つけた) WHERE NOT EXISTS(SELECT 1 FROM やめる)
  UNION ALL SELECT '書けない', json_object('理由', '{先} を書けない。', '次', '理由の行が指すファイルかフォルダを読み書きできるかを確かめてから、もう一度依頼する');
