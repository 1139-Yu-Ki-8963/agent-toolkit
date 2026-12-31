-- read-target.js が、調べて合わせるサブエージェントの書いた target-fix.json の serverScripts を確かめる決まり。どの行も根拠 { file, line, quote }
-- 根拠のファイルは、探す範囲の下の、サーバーの言語のファイル(画面のファイルと、画面が読み込むファイルと、準備の一式のフォルダの下と、パスに auth、seed、secret、credential、password を含むファイルを除く)とする。除くファイルは開かない
-- 記入がない(target-fix.json がない)ときは、終了 0 の問題(調べて合わせるに回す理由)を 1 件出す
-- 入力: 値 対象(依頼の対象のパス)、記入(target-fix.json の中身を 1 件だけ持つ配列。ファイルがないときは空の配列)、画面(画面のファイルと、画面が読み込むファイルの絶対パス)、値 作業フォルダ、探す範囲、一式。出す物: 道(合った根拠のファイルの絶対パス)
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 一覧の形 AS SELECT 中身 -> '$[0].serverScripts' AS l FROM ファイル WHERE 名前 = '記入';
CREATE TABLE 根拠 AS SELECT e.key AS i, iif(e.type = 'object', e.value, '{}') AS v, つなぐ((SELECT 値 FROM 値 WHERE 名前 = '作業フォルダ'), e.value ->> '$.file') AS p FROM 一覧の形, json_each(l) e WHERE json_type(l) = 'array' AND e.type = 'object';
INSERT INTO 根拠 SELECT e.key, '{}', '' FROM 一覧の形, json_each(l) e WHERE json_type(l) = 'array' AND e.type <> 'object';
-- リンクの道で書いたパスも見分けるため、実体のパスで比べる。ない道は、ある所まで上へたどる
CREATE TABLE 実の道 AS WITH RECURSIVE 上(元, p, 残) AS (SELECT p, p, '' FROM 根拠 UNION SELECT つなぐ(値, ''), つなぐ(値, ''), '' FROM 値 WHERE 名前 = '一式' UNION ALL SELECT 元, 親(p), '/' || 名前(p) || 残 FROM 上 WHERE 実体(p) IS NULL AND 親(p) <> p)
  SELECT 元, rtrim(実体(p), '/') || 残 AS 実 FROM 上 WHERE 実体(p) IS NOT NULL;
CREATE TABLE 見る根拠 AS SELECT i, v, v ->> '$.file' AS f, v ->> '$.line' AS n, v ->> '$.quote' AS q, p, substr(p, length(範囲) + 2) AS 中の道,
  NOT (p = 範囲 OR substr(p, 1, length(範囲) + 1) = 範囲 || '/') OR substr(p, length(範囲) + 2, 2) = '..' OR (SELECT r.実 = k.実 OR substr(r.実, 1, length(k.実) + 1) = k.実 || '/' FROM 実の道 r, 実の道 k WHERE r.元 = p AND k.元 = 一式) AS 外
  FROM 根拠, (SELECT rtrim(つなぐ((SELECT 値 FROM 値 WHERE 名前 = '探す範囲'), ''), '/') AS 範囲, つなぐ((SELECT 値 FROM 値 WHERE 名前 = '一式'), '') AS 一式);
CREATE TABLE 前の外れ AS SELECT i, CASE
  WHEN json_type(v, '$.file') IS NOT 'text' OR json_type(v, '$.line') IS NOT 'integer' OR n < 1 OR json_type(v, '$.quote') IS NOT 'text' THEN ': file、line(1 以上の整数)、quote の形でない'
  WHEN length(q) < 4 THEN '.quote: 4 文字未満'
  WHEN 外 THEN '.file: ' || f || ' が、サーバーのコードを探す範囲の下にないか、準備の一式のフォルダの下にある'
  WHEN NOT regexp('[^/]\.(py|rb|php|js|mjs|cjs|ts|go|java|cs|kt|rs|ex|exs|pl|scala|groovy|swift)$', lower(p)) OR p IN (SELECT s.value FROM ファイル w, json_each(w.中身) s WHERE w.名前 = '画面') THEN '.file: ' || f || ' が、サーバーの言語のファイルでないか、画面のファイルか画面が読み込むファイル'
  WHEN regexp('auth|seed|secret|credential|password', lower(中の道)) THEN '.file: ' || f || ' のパスが、auth、seed、secret、credential、password のどれかを含む' END AS 理由 FROM 見る根拠;
CREATE TABLE 読む根拠 AS SELECT k.*, iif(全文(p) IS NULL, NULL, 分ける(全文(p), '\n')) AS 行 FROM 見る根拠 k JOIN 前の外れ m USING (i) WHERE m.理由 IS NULL;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 'target-fix.json', '外れ: target-fix.json の serverScripts' || 理由, '記入を直す', 1 FROM (
  SELECT -1 AS i, ': 1 つ以上の配列でない' AS 理由 FROM 一覧の形 WHERE NOT EXISTS (SELECT 1 FROM 根拠) AND (SELECT json_array_length(中身) FROM ファイル WHERE 名前 = '記入') > 0
  UNION ALL SELECT i, '[' || i || ']' || 理由 FROM 前の外れ WHERE 理由 IS NOT NULL
  UNION ALL SELECT i, '[' || i || ']' || 理由 FROM (SELECT i, CASE WHEN 行 IS NULL THEN '.file: ' || f || ' を読めない'
    WHEN n > json_array_length(行) THEN '.line: ' || f || ' は ' || json_array_length(行) || ' 行しかない'
    WHEN NOT instr(iif(substr(s, -1) = char(13), substr(s, 1, length(s) - 1), s), q) THEN '.quote: ' || f || ':' || n || ' の行にその文字がない' END AS 理由 FROM (SELECT *, 行 ->> ('$[' || (n - 1) || ']') AS s FROM 読む根拠)
-- 記入がないときは、根拠も外れもないので、この行だけになる
  ) WHERE 理由 IS NOT NULL ORDER BY 1)
  UNION ALL SELECT 'target-fix.json', (SELECT 値 FROM 値 WHERE 名前 = '対象') || ' と同じ名前か、画面が呼ぶ API のパスを持つサーバー側のスクリプトが 0 件で、画面に値を渡すサーバーのコードを見つけられない。', '記入を書く', 0 FROM ファイル WHERE 名前 = '記入' AND json_array_length(中身) = 0;
CREATE VIEW 出す物(名前, 中身) AS SELECT '道', json_group_array(p ORDER BY i) FROM 読む根拠;
