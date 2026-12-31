-- 目的: 形と引用の行の確かめに合った利用者の結果を、伏せて読んだ行と比べ、合えば利用者の一覧.json を書く。users.env の名前は、ID を英大文字にし、英数字でない字を _ にしたもの(同じ名前の 2 つ目から _2)
-- 引数: node ../共通/scripts/shared/書き出す.mjs 決まり/check-users.sql --形 一覧=../references/読むファイルの一覧.schema.json:2 --事実 list-account-files.mjs 結果="<利用者の結果の JSON>" repo:="<アプリのリポジトリのパス>" 一覧="<一時フォルダのパス>/読むファイルの一覧.json" 先:="<一時フォルダのパス>/利用者の一覧.json"
-- 読むもの: 事実「伏せた行」(読むファイルの一覧のファイルの、パスワードを伏せたあとの行)。元のファイルの字は、この決まりに渡らない
-- 終了コード: 0 は合う。1 は合わない箇所があり、結果を直せる。2 は呼び出しの誤りか、読めないか、書けないか、形に合わない。5 は「決まらない」の行がある(ほかに合わない箇所があるときも 5)
-- 案内: {"名": ["一覧"], "読めない": "前の step がこのファイルを書いたかを確かめてから、もう一度実行する。", "形": "前の step がこのファイルを書いたかを確かめてから、もう一度実行する。"}
CREATE TABLE 要る入力(名前 TEXT, 理由 TEXT, 直し方 TEXT);
INSERT INTO 要る入力 SELECT value, '利用者の結果の確かめの引数が足りない', '結果=、repo:=、一覧=、先:= の 4 つを渡して、もう一度実行する。' FROM json_each('["結果のパス","repo","一覧","先"]');
CREATE TABLE 元 AS SELECT 中身 AS j FROM ファイル WHERE 名前 = '結果';
CREATE TABLE 欄 AS SELECT key AS 順, value AS 名, ifnull(json_type(j, '$.' || value), '') = 'array' AS 配列 FROM json_each('["declared","users","roleColumns","passwords","outside","undecided"]'), 元;
CREATE TABLE 件 AS SELECT 名 AS 節, e.key AS i, '/' || 名 || '/' || e.key AS at, e.value AS v, e.value ->> 'path' AS path, json_type(e.value, '$.line') = 'integer' AND e.value ->> 'line' >= 1 AS 番か, e.value ->> 'line' AS line,
  e.value ->> 'quote' AS quote, e.value ->> 'idQuote' AS id, e.value ->> 'roleQuote' AS role FROM 欄, 元, json_each(j, '$.' || 名) e WHERE (SELECT min(配列) FROM 欄);
CREATE TABLE 行(道, n, 文, 欄, PRIMARY KEY(道, n));
INSERT INTO 行 SELECT f.key, l.key + 1, l.value, CASE WHEN 刈る(l.value) LIKE '|%' THEN (SELECT json_group_array(刈る(value) ORDER BY key) FROM json_each(分ける(CASE WHEN length(刈る(l.value)) > 1 AND 刈る(l.value) LIKE '%|' THEN substr(刈る(l.value), 2, length(刈る(l.value)) - 2) ELSE substr(刈る(l.value), 2) END, '\|'))) END
  FROM ファイル, json_each(中身) f, json_each(f.value) l WHERE 名前 = '伏せた行' AND f.type = 'array';
-- 根拠の行: パスと行の番号と引用のどれが外れかと、伏せたあとの行
CREATE VIEW 根拠 AS SELECT k.*, r.文, r.欄, CASE
    WHEN ifnull(空か(k.path), 1) OR NOT ifnull(番か, 0) OR 空か(k.引用) THEN at || ': path、line(1 以上の整数)、' || 引用名 || ' のどれかがない。根拠の行のパスと行の番号と引用を入れる'
    WHEN k.path REGEXP '^/|(^|[/\\])(\.\.|secrets)([/\\]|$)|(^|/)\.env[^/]*/*$' THEN at || '/path: ' || k.path || ' は、アプリのリポジトリからの相対パスでないか、読まないファイルを指す。直し方: read-masked.mjs で読んだファイルの相対パスにする'
    WHEN k.path NOT IN (SELECT value FROM ファイル, json_each(中身, '$.files') WHERE 名前 = '一覧') THEN at || '/path: ' || k.path || ' は、読むファイルの一覧(step 3-3)にない。直し方: read-masked.mjs で読んだファイルの相対パスにする'
    WHEN r.文 IS NULL THEN at || ': ' || k.path || ' の ' || k.line || ' 行目を読めない。直し方: パスと行の番号を直す'
    WHEN instr(r.文, k.引用) = 0 THEN at || '/' || 引用名 || ': ' || k.path || ' の ' || k.line || ' 行目の伏せたあとの字に、引用「' || k.引用 || '」がない。直し方: read-masked.mjs の出力の行の字をそのまま写す' END AS 外れ
  FROM (SELECT *, iif(節 = 'users', id, quote) AS 引用, iif(節 = 'users', 'idQuote', 'quote') AS 引用名 FROM 件) k LEFT JOIN 行 r ON r.道 = k.path AND r.n = k.line;
CREATE TABLE 証 AS SELECT * FROM 根拠;
CREATE TABLE 宣言 AS SELECT * FROM 件 WHERE 節 = 'declared' AND i = 0;
-- 利用者のパスワードを見る行(同じ利用者の 2 件目からは「番」が 2 以上)
CREATE TABLE 鍵 AS SELECT p.i, p.at, p.path, p.line, p.文, p.外れ, p.v ->> 'userPath' AS 道, p.v ->> 'userLine' AS 行番, p.v ->> 'userIdQuote' AS id, row_number() OVER (PARTITION BY p.v ->> 'userPath', p.v ->> 'userLine', p.v ->> 'userIdQuote' ORDER BY p.i) AS 番,
  EXISTS (SELECT 1 FROM 件 u WHERE u.節 = 'users' AND u.path IS p.v ->> 'userPath' AND u.line IS p.v ->> 'userLine' AND u.id IS p.v ->> 'userIdQuote') AS いる FROM 証 p WHERE 節 = 'passwords';
-- 利用者の行と同じ表の見出し: 見出しの行から利用者の行までが、すべて | で始まる行
CREATE TABLE 人 AS SELECT u.*, k.at AS 鍵at, k.path AS 鍵道, k.line AS 鍵行, k.文 AS 鍵文, k.外れ AS 鍵外れ, (SELECT min(h.i) FROM 件 h WHERE h.節 = 'roleColumns' AND h.path = u.path AND h.番か AND h.line < u.line AND NOT EXISTS (SELECT 1 FROM 行 r WHERE r.道 = u.path AND r.n BETWEEN h.line AND u.line AND r.欄 IS NULL)) AS 頭
  FROM 証 u LEFT JOIN 鍵 k ON k.番 = 1 AND k.いる AND k.道 IS u.path AND k.行番 IS u.line AND k.id IS u.id WHERE u.節 = 'users';
CREATE TABLE 表の人 AS SELECT u.i, u.at, u.path || ':' || u.line AS 所, u.role, u.欄, h.at AS 頭at, h.path || ':' || h.line AS 頭所, h.quote AS 見出し, h.外れ AS 頭外れ,
  (SELECT min(c.key) FROM json_each(h.欄) c WHERE 刈る(replace(replace(c.value, '*', ''), '`', '')) = 刈る(replace(replace(h.quote, '*', ''), '`', ''))) AS 位置
  FROM 人 u LEFT JOIN 証 h ON h.節 = 'roleColumns' AND h.i = u.頭 WHERE u.外れ IS NULL AND u.欄 IS NOT NULL AND NOT 空か(u.role) AND instr(u.文, u.role) > 0;
CREATE TABLE 外れ(大, 番, 小, 文);
INSERT INTO 外れ
  SELECT 0, 0, 0, '/: オブジェクトでない。直し方: references/利用者の決め方.md の章「利用者の結果の形」の形で書く' FROM 元 WHERE json_type(j) NOT IN ('object', 'array')
  UNION ALL SELECT 0, 順, 1, '/' || 名 || ': 配列でない。直し方: ないときは [] を書く' FROM 欄, 元 WHERE NOT 配列 AND json_type(j) IN ('object', 'array')
  UNION ALL SELECT CASE 節 WHEN 'undecided' THEN 1 WHEN 'declared' THEN 2 WHEN 'users' THEN 6 ELSE 8 END, i, 0, 外れ FROM 証 WHERE 外れ IS NOT NULL AND (節 IN ('undecided', 'users', 'outside') OR (節 = 'declared' AND i = 0))
  UNION ALL SELECT 1, i, 1, at || ': ' || path || ':' || line || ' の行は、' || (v ->> 'question') || 'が「決まらない」。この行を、アプリのリポジトリのファイルで確かめる' FROM 件 WHERE 節 = 'undecided'
  UNION ALL SELECT 3, 0, 0, '/users: 利用者が 0 人。直し方: アカウントの行を持つファイルの行を、問い 2 で決め直す' WHERE (SELECT min(配列) FROM 欄) AND NOT EXISTS (SELECT 1 FROM 人)
  UNION ALL SELECT 4, i, 0, at || ': ' || 道 || ':' || 行番 || ' の「' || id || iif(いる, '」の件が 2 件以上ある。直し方: 利用者ごとに 1 件にする', '」の利用者が users にない。直し方: userPath、userLine、userIdQuote を、users の件の path、line、idQuote と同じ値にする') FROM 鍵 WHERE NOT いる OR 番 > 1
  UNION ALL SELECT 5, i, 0, at || ': ' || path || ':' || line || ' は、利用者の行と同じ表の見出しの行でないか、同じ表の 2 件目。直し方: この件を消すか、利用者の行がある表の見出しの行にする' FROM 件 h WHERE 節 = 'roleColumns' AND NOT EXISTS (SELECT 1 FROM 人 u WHERE u.頭 = h.i AND EXISTS (SELECT 1 FROM 行 r WHERE r.道 = u.path))
  UNION ALL SELECT 6, i, 1, at || '/idQuote: ID「' || id || '」が、根拠の行 ' || path || ':' || line || ' の' || iif(欄 IS NULL, '伏せたあとの字の、ほかの語の一部になっている', 'セルの字と完全に同じでない') || '。直し方: ID の欄の字だけを写す' FROM 人 WHERE 外れ IS NULL
    AND NOT iif(欄 IS NULL, 文 REGEXP ('(?<![A-Za-z0-9_.@-])' || 逃がす(id) || '(?![A-Za-z0-9_@-]|\.[A-Za-z0-9_@-])'), id IN (SELECT value FROM json_each(欄)))
  UNION ALL SELECT 6, i, 2, at || '/roleQuote: ' || path || ':' || line || ' の伏せたあとの字に、呼び名「' || ifnull(role, '') || '」がない。直し方: 呼び名の欄の字をそのまま写す' FROM 人 WHERE 外れ IS NULL AND (空か(role) OR instr(文, role) = 0)
  UNION ALL SELECT 6, i, 3, CASE WHEN 頭at IS NULL THEN at || ': Markdown の表の行なのに、同じ表の見出しの行の件が roleColumns にない。直し方: その表の見出しの行の path と line と、呼び名の欄の見出しの字(quote)を roleColumns に書く'
      WHEN 頭外れ IS NOT NULL THEN 頭外れ
      WHEN 位置 IS NULL THEN 頭at || '/quote: ' || 頭所 || ' の行に、見出し「' || 見出し || '」のセルがない。直し方: 呼び名の欄の見出しの行と字にする'
      ELSE at || '/roleQuote: 呼び名「' || role || '」が、根拠の行 ' || 所 || ' の、見出し「' || 見出し || '」の位置のセルの字「' || ifnull(欄 ->> 位置, '') || '」と同じでない。直し方: その欄の字をそのまま写す' END
    FROM 表の人 WHERE 頭at IS NULL OR 頭外れ IS NOT NULL OR 位置 IS NULL OR 欄 ->> 位置 IS NOT role
  UNION ALL SELECT 6, u.i, 4, u.at || ': 根拠の行 ' || u.path || ':' || u.line || ' は、宣言したファイル ' || d.path || ' の外の行。直し方: outside に移す' FROM 人 u, 宣言 d WHERE u.path IS NOT d.path
  UNION ALL SELECT 6, i, 5, ifnull(鍵外れ, 鍵at || ': ' || 鍵道 || ':' || 鍵行 || ' の伏せたあとの字は <パスワードの字> を持たない。直し方: パスワードの欄の値がある行にするか、リポジトリにないときは、この件を消す') FROM 人 WHERE 鍵at IS NOT NULL AND (鍵外れ IS NOT NULL OR instr(鍵文, '<パスワードの字>') = 0)
  UNION ALL SELECT 7, min(i), 0, '/users: 呼び名「' || 呼 || '」を、' || group_concat(at, '、' ORDER BY i) || ' が持つ。直し方: 呼び名が件ごとに違う欄を、references/利用者の決め方.md の問い 4 で選び直す' FROM (SELECT i, at, replace(replace(role, '（', '('), '）', ')') AS 呼 FROM 人) GROUP BY 呼 HAVING count(*) > 1
  UNION ALL SELECT 8, o.i, 1, o.at || iif(d.at IS NULL, ': 宣言したファイル(declared)がないのに、宣言したファイルの外の行を持つ。直し方: 宣言がないときは、すべての利用者を users に書く', ': 根拠の行は、宣言したファイル ' || d.path || ' の行。直し方: users に移す') FROM 件 o LEFT JOIN 宣言 d WHERE o.節 = 'outside' AND (d.at IS NULL OR o.path = d.path);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '利用者の結果の確かめの引数の形が違う(' || 値 || ')', '結果=、repo:=、一覧=、先:= の 4 つを渡して、もう一度実行する。', 2 FROM 値 WHERE 名前 = '余り'
  UNION ALL SELECT '結果', (SELECT 値 FROM 値 WHERE 名前 = '結果のパス') || ' を JSON として読めない(' || 値 || ')。', '前の step がこのファイルを書いたかを確かめてから、もう一度実行する。', 2 FROM 値 WHERE 名前 = '結果の誤り'
  UNION ALL SELECT '結果', (SELECT group_concat(文, char(10) ORDER BY 大, 番, 小) FROM 外れ) || char(10) || '理由: ' || ifnull((SELECT '「決まらない」の行がある(' || group_concat((v ->> 'question') || ' ' || path || ':' || line, '、' ORDER BY i) || ')。' FROM 件 WHERE 節 = 'undecided' HAVING count(*) > 0),
      '利用者の結果が、伏せて読んだ中身とのつながりの確かめに外れた(直す箇所は上の ' || (SELECT count(*) FROM 外れ) || ' 行)。') || char(10) || 'ユーザーが次にすること: 直す箇所が指すアプリのリポジトリのファイルを見直してから、もう一度依頼する。', NULL, iif(EXISTS (SELECT 1 FROM 件 WHERE 節 = 'undecided'), 5, 1) WHERE EXISTS (SELECT 1 FROM 外れ);
CREATE VIEW 名 AS SELECT *, 元名 || iif(重 > 1, '_' || 重, '') AS 名前 FROM (SELECT *, row_number() OVER (PARTITION BY 元名 ORDER BY i) AS 重 FROM (SELECT *, (SELECT group_concat(value, '_' ORDER BY key) FROM json_each(分ける(upper(人.id), '[^A-Z0-9]'))) AS 元名 FROM 人));
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', json_array(json_object('先', (SELECT 値 FROM 値 WHERE 名前 = '先'), '形', '../references/利用者の一覧.schema.json', 'json', json_object(
    'declared', json((SELECT json(v) FROM 宣言)),
    'users', json((SELECT json_group_array(json_object('name', 名前, 'id', id, 'role', role, 'evidence', json_object('path', path, 'line', line), 'password', iif(鍵at IS NULL, NULL, json_object('path', 鍵道, 'line', 鍵行))) ORDER BY i) FROM 名)),
    'outside', json((SELECT json_group_array(json_object('id', quote, 'evidence', json_object('path', path, 'line', line)) ORDER BY i) FROM 件 WHERE 節 = 'outside')))))
  UNION ALL SELECT '表示', json_array('利用者の結果: ' || (SELECT count(*) FROM 人) || ' 人、確かめに合う');
