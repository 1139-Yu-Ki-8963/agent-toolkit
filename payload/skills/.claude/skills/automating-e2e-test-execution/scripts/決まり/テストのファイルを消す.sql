-- 「上書きと削除の一覧」の削除の件(この工程の試しのファイル work/.e2e/try-files/試し-<工程>-<ID>.e2e.ts と、cases/<工程>/<工程>-<ID>.e2e.ts のテストのファイル)を消す(step 3-8)
-- 入力は 消す工程:=<工程> 消す1:=<消すパス> 消す2:=<消すパス>…(<e2e のフォルダ> をカレントのフォルダにして実行する)。--事実 e2e-facts.mjs を付ける
-- 終了コード: 0 はすべて消した(はじめからないパスも消したとする。try-files の直下の「試し-」で始まる、.e2e.ts のファイルでない物は、消さずに「案内: 」の行を出す)。1 は普通のファイルでないパスか消せないパスがある。2 は呼び出しの誤り(消すパスが受ける形でない)。断るときは何も消さない
-- 消すのは、下の 2 つのフォルダの直下の普通のファイルだけ(フォルダとリンクは消さない)
-- 消してよい: {"フォルダ": "cases/{消す工程}", "名前": "{消す工程}-*.e2e.ts"}
-- 消してよい: {"フォルダ": "work/.e2e/try-files", "名前": "試し-*.e2e.ts"}
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE a AS SELECT coalesce((SELECT 値 FROM 値 WHERE 名前 = '消す工程'), '') AS s, (SELECT count(*) FROM 値 WHERE 名前 = '余り') AS 余;
-- 消すパスは、値の 消す<番号> を番号の順に並べる。工程の名前が受ける形でないときは、パスを調べない
CREATE TABLE 引 AS SELECT row_number() OVER (ORDER BY CAST(substr(名前, 3) AS INTEGER), 値.rowid) AS i, 値 AS p FROM 値, a WHERE regexp('^消す\d+$', 名前)
  AND s <> '' AND instr(s, '/') = 0 AND instr(s, char(92)) = 0 AND substr(s, 1, 1) <> '.';
-- 工程の名前が区切りの字を持たず . で始まらないことを確かめ、cases/<工程>/ の外のファイルを消さないため
CREATE TABLE 呼 AS SELECT s <> '' AND instr(s, '/') = 0 AND instr(s, char(92)) = 0 AND substr(s, 1, 1) <> '.' AND 余 = 0 AND EXISTS (SELECT 1 FROM 引) AS ok FROM a;
-- パスごとの事実。種の「ほか」は、普通のファイルでもフォルダでもリンクでもないもの(FIFO など)。途は、途中のフォルダがリンクで、消してよいフォルダの外を指せること
CREATE TABLE 事 AS SELECT i, p, rtrim(p, '/') AS q,
  CASE WHEN リンクか(coalesce(nullif(rtrim(p, '/'), ''), p)) THEN 'リンク' WHEN ファイルか(coalesce(nullif(rtrim(p, '/'), ''), p)) THEN 'ファイル'
    WHEN フォルダか(coalesce(nullif(rtrim(p, '/'), ''), p)) THEN 'フォルダ' WHEN 実体(coalesce(nullif(rtrim(p, '/'), ''), p)) IS NOT NULL THEN 'ほか' ELSE 'ない' END AS 種,
  実体(p) IS NOT NULL AS 在, フォルダか(rtrim(p, '/')) AS 指フ,
  coalesce(実体(親(解く(p))) <> CASE WHEN substr(親(解く(p)), 1, length(解く('.'))) = 解く('.') THEN 実体('.') || substr(親(解く(p)), length(解く('.')) + 1) ELSE 親(解く(p)) END, 0) AS 途,
  'work/.e2e/try-files/' AS 試, 'cases/' || s || '/' || s || '-' AS 頭 FROM 引, a;
-- 試しのファイルの持ち主の工程。名前の「試し-」と拡張子の間が <工程>-<ID> のときはその工程、ほかは本文のテスト名「試し <工程>-<ID>」で ID が同じ工程が 1 つのときだけ
CREATE TABLE 間 AS SELECT i, p, 全部の語('^試し-(.+)\.e2e\.[a-z]+$', substr(p, length(試) + 1)) ->> 0 AS 名 FROM 事 WHERE substr(p, 1, length(試)) = 試;
-- 本文は事実 試しの本文 から読む(全文() は NUL で字が切れるので使わない)
CREATE TABLE 本 AS SELECT i, 名, t.value AS t FROM 間, ファイル f, json_each(f.中身) t WHERE f.名前 = '試しの本文' AND t.key = p AND 名 IS NOT NULL AND NOT regexp('^(単体|結合|総合)-.+$', 名);
CREATE TABLE 持 AS SELECT i, substr(名, 1, 2) AS 主 FROM 間 WHERE regexp('^(単体|結合|総合)-.+$', 名)
  UNION ALL SELECT i, min(w.column1) FROM 本, (VALUES ('単体'), ('結合'), ('総合')) w
    WHERE EXISTS (SELECT 1 FROM json_each(全部の語('[''"`]試し ' || w.column1 || '-([^\s''"`()]+)', t)) m WHERE m.value = 本.名) GROUP BY i HAVING count(*) = 1;
CREATE TABLE r AS SELECT 事.*, 持.主 FROM 事 LEFT JOIN 持 USING (i);
-- try-files の直下の「試し-」で始まるもののうち、.e2e.ts のファイルでないもの(ほかの拡張子のファイルとフォルダ)は、消さずに案内する
CREATE TABLE c AS SELECT i, p, 種, 途, 主, 在,
  substr(q, 1, length(試) + 3) = 試 || '試し-' AND instr(substr(q, length(試) + 1), '/') = 0 AND instr(substr(q, length(試) + 1), char(92)) = 0
    AND (NOT (substr(q, -7) = '.e2e.ts' AND length(q) - length(試) > 10) OR 指フ) AS 案内,
  substr(p, 1, length(試) + 3) = 試 || '試し-' AND instr(substr(p, length(試) + 1), '/') = 0 AND instr(substr(p, length(試) + 1), char(92)) = 0
    AND substr(p, -7) = '.e2e.ts' AND length(p) - length(試) > 10 AS 試し,
  substr(p, 1, length(頭)) = 頭 AND instr(substr(p, length(頭) + 1), '/') = 0 AND instr(substr(p, length(頭) + 1), char(92)) = 0
    AND substr(p, -7) = '.e2e.ts' AND length(p) - length(頭) > 7 AS テスト, 試, 頭 FROM r;
-- 試しのファイルは、持ち主がこの工程のものだけを受ける。ないファイルは、名前がほかの工程のものでなければ、消したとする
CREATE TABLE 外 AS SELECT c.i, c.p FROM c, a WHERE NOT 案内 AND NOT テスト AND NOT (試し AND CASE WHEN 主 IS NOT NULL THEN 主 = a.s ELSE NOT 在 END);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '呼び出し', 'ファイルを消すスクリプトの呼び出しが誤っている(引数が <工程> と 1 つ以上の "<消すパス>" でない)。',
    'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/テストのファイルを消す.sql" --事実 e2e-facts.mjs 消す工程:=<工程> 消す1:="<消すパス>" 消す2:="<消すパス>"… を、<e2e のフォルダ> をカレントのフォルダにして、もう一度実行する。', 2 FROM 呼 WHERE NOT ok
  UNION ALL SELECT '形', '消すパス ' || (SELECT group_concat(p, '、' ORDER BY i) FROM 外) || ' が、この工程の試しのファイル ' || (SELECT 試 FROM c LIMIT 1) || '試し-' || s || '-<ID>.e2e.ts か、テストのファイル ' || (SELECT 頭 FROM c LIMIT 1) || '<ID>.e2e.ts の形でない。',
    '「上書きと削除の一覧」の削除の件のパスだけを渡して、もう一度実行する。', 2 FROM a, 呼 WHERE ok AND EXISTS (SELECT 1 FROM 外)
  UNION ALL SELECT '種類', (SELECT group_concat(p, '、' ORDER BY i) FROM c WHERE NOT 案内 AND (種 NOT IN ('ファイル', 'ない') OR 途)) || ' を消せない(普通のファイルでないか、途中のフォルダがリンクなので、何も消さない)。',
    'そのフォルダかリンクを確かめ、要らなければ自分で消すか e2e のフォルダの外に移してから、もう一度実行する。', 1 FROM 呼 WHERE ok AND EXISTS (SELECT 1 FROM c WHERE NOT 案内 AND (種 NOT IN ('ファイル', 'ない') OR 途));
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '表示', (SELECT json_group_array(t) FROM (SELECT '案内: ' || p || ': 試しのファイルの形(試し-<工程>-<ID>.e2e.ts のファイル)でないので、消さない。要らなければ e2e のフォルダの外に移す' AS t FROM c WHERE 案内 ORDER BY i))
  UNION ALL SELECT '消す', (SELECT json_group_array(p) FROM (SELECT p FROM c WHERE NOT 案内 ORDER BY i))
  UNION ALL SELECT '消した表示', json_quote('消した: {先}')
  UNION ALL SELECT '消せない', json_object('理由', '{先} を消せない({コード})。', '次', 'そのパスの権限を確かめてから、もう一度実行する。', '終了', 1);
