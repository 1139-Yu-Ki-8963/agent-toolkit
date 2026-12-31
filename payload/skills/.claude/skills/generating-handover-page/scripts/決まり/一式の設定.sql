-- 目的: 一式の設定のファイルの形と値を確かめ、外れを全件出す
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/一式の設定.sql 設定:=<一式の設定のファイル> 一式:=<一式のフォルダ>。render-page.sql は、この決まりを先に読む
-- 読むもの: 一式の設定、references/一式の設定.schema.json、一式のフォルダの中の名前(ファイルの中身は開かない。secrets の中は一覧しない)
-- 終了コード: 0 は外れなし。1 は外れがあるか、読めないか、Ajv がない。2 は引数の誤り
-- 先に: PCのパス.sql
-- 2 つ以上の step が使う理由: 書く前と書いたあとの確かめ
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 場 AS SELECT *, replace(実体(kit), '\', '/') AS 根, ltrim(全文(conf), char(65279)) AS 字 FROM (SELECT max(値) FILTER (WHERE 名前 = '設定') AS conf, max(値) FILTER (WHERE 名前 = '一式') AS kit, max(値) FILTER (WHERE 名前 = 'スキルのフォルダ') AS skill FROM 値);
CREATE TABLE 形 AS SELECT 形の外れ(skill || '/references/一式の設定.schema.json', conf) AS r, 読み解く(字) AS j FROM 場 WHERE ifnull(conf, '') <> '' AND フォルダか(根);
-- Ajv を読めないときの文は「理由:」と「ユーザーが次にすること:」を持つ
CREATE TABLE 止まった AS SELECT iif(案内, substr(m, 5, 案内 - 4), '一式の設定を確かめられない(' || m || ')。') AS 理由, iif(案内, substr(m, 案内 + 14), '一式の設定のファイルとスキルのフォルダを読めるかを確かめてから、もう一度頼む。') AS 次 FROM (SELECT m, iif(m GLOB '理由: *', instr(m, '。ユーザーが次にすること: '), 0) AS 案内 FROM (SELECT r ->> '$.lines[0]' AS m FROM 形 WHERE r ->> 'code' = 2 AND j IS NOT NULL));
-- 設定の値を、欄の場所(ptr)と、その 1 つ上の場所(親)を持つ行にする。形が違う設定でも、後の確かめが止まらない
CREATE TABLE 節 AS WITH 木 AS (SELECT t.* FROM 形, json_tree(j) t), 下(id, 親, k, ptr, type, v) AS (
  SELECT id, NULL, NULL, '', type, atom FROM 木 WHERE parent IS NULL UNION ALL SELECT 木.id, ptr, key, ptr || '/' || key, 木.type, atom FROM 下 JOIN 木 ON 木.parent = 下.id) SELECT * FROM 下;
CREATE INDEX 節の場所 ON 節(ptr);
CREATE TABLE 外れ(順, 二, 場所, 起きたこと, 直し方);
INSERT INTO 外れ SELECT 0, e.key, NULL, e.value || CASE WHEN e.value GLOB '*: 値が * のどれでもない。*' THEN '(いまの値: ' || ifnull(指す(j, substr(e.value, 1, instr(e.value, ': ') - 1)), 'なし') || ')' ELSE '' END, NULL FROM 形, json_each(r, '$.lines') e WHERE r ->> 'code' = 1;
INSERT INTO 文 SELECT DISTINCT v FROM 節 WHERE type = 'text';
INSERT INTO 外れ SELECT 1, id, ptr, 'PC のパスがある', 'パスを、一式の中の相対パスか、受け取る側の場所を言う言葉にする' FROM 節 WHERE type = 'text' AND v IN (SELECT s FROM PCのパスがある);
-- 同じ名前が 2 つあると、どちらを指すかが決まらない欄
CREATE VIEW 名(組, i, ptr, v) AS SELECT CASE WHEN ptr GLOB '/見本/種類/*/名前' THEN '種類' WHEN ptr GLOB '/見本/列/*' THEN '列' ELSE '値' END, id, ptr, v FROM 節 WHERE type = 'text' AND (ptr GLOB '/見本/種類/*/名前' OR ptr GLOB '/見本/列/*' OR ptr GLOB '/入力する値/*/名前');
INSERT INTO 外れ SELECT CASE 組 WHEN '値' THEN 7 ELSE 2 END, i, ptr, '名前「' || v || '」が重なる', '名前を 1 つにする' FROM 名 a WHERE EXISTS(SELECT 1 FROM 名 b WHERE b.組 = a.組 AND b.v = a.v AND b.i < a.i);
CREATE VIEW 見本 AS SELECT s.id, s.ptr, (SELECT v FROM 節 WHERE ptr = s.ptr || '/種類') AS 種類, (SELECT v FROM 節 WHERE ptr = s.ptr || '/列') AS 列 FROM 節 s WHERE 親 = '/見本/項目';
INSERT INTO 外れ SELECT 3, id, ptr || '/種類', '見本の種類にない種類「' || 種類 || '」', '見本の種類に同じ名前を足すか、種類を直す' FROM 見本 WHERE 種類 IS NOT NULL AND 種類 NOT IN (SELECT v FROM 名 WHERE 組 = '種類')
  UNION ALL SELECT 3, id, ptr || '/列', '見本に列があるのに欄がない', '列の並びにある列を書く' FROM 見本 WHERE 列 IS NULL AND EXISTS(SELECT 1 FROM 名 WHERE 組 = '列')
  UNION ALL SELECT 3, id, ptr || '/列', '列の並びにない列「' || 列 || '」', '列の並びに同じ名前を足すか、列を直す' FROM 見本 WHERE 列 IS NOT NULL AND 列 NOT IN (SELECT v FROM 名 WHERE 組 = '列');
INSERT INTO 外れ SELECT 4, id, ptr, '章の中身が ' || n || ' つある', 'ツール、箇条書き、お願い のうち、ちょうど 1 つを書く' FROM (SELECT id, ptr, (SELECT count(*) FROM 節 b WHERE b.親 = a.ptr AND b.k IN ('ツール', '箇条書き', 'お願い')) AS n FROM 節 a WHERE 親 = '/注意事項') WHERE n <> 1;
-- 一式の中のパス。載せないものは、一式の中になくてもよいので、書き方だけを確かめる。Windows の区切りは、リンクの先がずれるので受け付けない
CREATE TABLE 道筋 AS SELECT id, ptr, rel, 誤り, 組 = 1 AND 誤り IS NULL AS 見る, 実体(根 || '/' || rel) AS 先 FROM (SELECT id, ptr, v AS rel, ptr NOT GLOB '/載せないもの/*' AS 組, CASE WHEN regexp('^[/\\]|^[A-Za-z]:[\\/]', v) THEN '絶対パス(' || CASE WHEN v IN (SELECT s FROM PCのパスがある) THEN '値は出さない' ELSE v END || ')' WHEN instr(v, '\') THEN '区切りに \ がある(' || v || ')' END AS 誤り
  FROM 節 WHERE type = 'text' AND v <> '' AND (ptr GLOB '/載せないもの/*' OR ptr GLOB '/渡すもの/項目/*/パス/*' OR ptr GLOB '/見本/項目/*/パス' OR ptr GLOB '/補足資料/項目/*/パス/*' OR ptr GLOB '/注意事項/*/お願い/*/見本のパス/*')), 場;
INSERT INTO 外れ SELECT 5, id, ptr, 誤り, CASE WHEN 誤り GLOB '絶対*' THEN '一式のフォルダからの相対パスにする' ELSE '区切りを / にする' END FROM 道筋 WHERE 誤り IS NOT NULL
  UNION ALL SELECT 5, id, ptr, '指すファイルかフォルダがないか、読めない(' || rel || ')', '一式の中にある、読めるパスにする' FROM 道筋 WHERE 見る AND 先 IS NULL
  UNION ALL SELECT 5, id, ptr, '一式のフォルダ' || iif(先 = 根, 'そのもの', 'の外') || 'を指す(' || rel || ')', '一式の中に置いたものを指す' FROM (SELECT p.id, ptr, rel, replace(先, '\', '/') AS 先, 根 FROM 道筋 p, 場 WHERE 見る) WHERE 先 IS NOT NULL AND substr(先, 1, length(rtrim(根, '/')) + 1) <> rtrim(根, '/') || '/' OR 先 = 根;
-- 載っている名前。一式の中の名前と、同じ形にそろえて比べる(先頭の ./ と末尾の / を除き、濁点の表し方をそろえる)。一式の中に置いた設定と、リンクを通るパスの先の実体も、載っているとする
CREATE TABLE 載る AS SELECT DISTINCT NFC(rtrim(replace(道('', rel), '\', '/'), '/')) AS n FROM 道筋;
INSERT INTO 載る SELECT NFC(substr(p, length(rtrim(根, '/')) + 2)) FROM (SELECT replace(実体(根 || '/' || n), '\', '/') AS p FROM 場, 載る UNION SELECT replace(実体(conf), '\', '/') FROM 場), 場 WHERE substr(p, 1, length(rtrim(根, '/')) + 1) = rtrim(根, '/') || '/';
-- 一式のフォルダを、載っているパスの上のフォルダだけ下りて、1 段ずつ一覧する。リンクのフォルダはたどらず、パスワードを持つファイルの置き場(secrets)の中は一覧しない
CREATE TABLE 中 AS WITH RECURSIVE 歩(rel, 名, 通る, フォルダ, リンク) AS (SELECT '', '', 1, 1, 0 FROM 形 WHERE j IS NOT NULL
  UNION ALL SELECT rel || iif(rel = '', '', '/') || e.value, e.value, EXISTS(SELECT 1 FROM 載る WHERE substr(n, 1, length(NFC(rel || iif(rel = '', '', '/') || e.value)) + 1) = NFC(rel || iif(rel = '', '', '/') || e.value) || '/'), フォルダか(根 || '/' || rel || '/' || e.value), リンクか(根 || '/' || rel || '/' || e.value)
    FROM 歩, 場, json_each(CASE WHEN 通る AND フォルダ AND NOT リンク AND 名 <> 'secrets' AND NFC(rel) NOT IN (SELECT n FROM 載る) THEN 一覧(根 || '/' || rel, 0) ELSE '[]' END) e) SELECT * FROM 歩 WHERE rel <> '';
-- 読めないフォルダ: {"終了":1,"理由":"一式の設定に外れが 1 件ある({道}: フォルダを読めない({コード}))","次":"そのフォルダを読めるようにしてから、もう一度頼む。"}
INSERT INTO 外れ SELECT 6, rel, '/' || rel || '/', 'パスワードを持つファイルの置き場の、中のファイルだけが載っている', 'フォルダ ' || rel || '/ ごと載せる' FROM 中 WHERE 通る AND フォルダ AND NOT リンク AND 名 = 'secrets' AND NFC(rel) NOT IN (SELECT n FROM 載る)
  UNION ALL SELECT 6, rel, '/' || rel || iif(フォルダ AND NOT リンク, '/', ''), '一式のフォルダにあるのに、設定のどこにも載っていない', '渡すもの、見本、補足資料のパスに足すか、載せないものに書く' FROM 中 WHERE NOT (通る AND (フォルダ OR リンク)) AND NFC(rel) NOT IN (SELECT n FROM 載る UNION SELECT NFC('これだけお読みください.html'));
CREATE VIEW 値の数 AS SELECT (SELECT count(*) FROM 節 WHERE 親 = '/入力する値') AS 値, (SELECT count(*) FROM 節 WHERE ptr GLOB '/使い始め方/手順/*/値を入れる' AND type = 'true') AS 手順;
INSERT INTO 外れ SELECT 8, 0, '/使い始め方/手順', '値を入れる手順が ' || 手順 || ' つある', iif(値, '値を入れる手順を、ちょうど 1 つにする', '入力する値がないので、値を入れる手順をなくす') FROM 値の数 WHERE 手順 <> (値 > 0);
CREATE VIEW 頼む文 AS SELECT id, ptr, v FROM 節 WHERE type = 'text' AND ptr GLOB '/使い始め方/手順/*/プロンプト';
CREATE TABLE 差し込み AS SELECT p.id, p.ptr, e.value AS 名 FROM 頼む文 p, json_each(全部の語('\{\{([^{}]*)\}\}', v)) e;
INSERT INTO 外れ SELECT 9, id, ptr, '宣言のない差し込み {{' || 名 || '}}', '入力する値に同じ名前を足すか、差し込みを直す' FROM 差し込み WHERE 名 NOT IN (SELECT v FROM 名 WHERE 組 = '値')
  -- 対になった差し込みを除いても {{ か }} が残れば、閉じていない差し込みがある
  UNION ALL SELECT 9, id, ptr, '閉じていない差し込みがある', '{{値の名前}} の形にする' FROM 頼む文 WHERE regexp('\{\{|\}\}', (SELECT group_concat(value, '' ORDER BY key) FROM json_each(分ける(v, '\{\{[^{}]*\}\}'))))
  -- < と > で囲んだ、日本語を含む書き方は、受け取る AI に値が伝わらない
  UNION ALL SELECT 9, 頼む文.id, ptr, '値が伝わらない書き方 ' || e.value, '{{値の名前}} の差し込みにする' FROM 頼む文, json_each(全部の語('<[^<>]*[\u3040-\u30ff\u3400-\u9fff][^<>]*>', v)) e;
INSERT INTO 外れ SELECT 10, i, 親(ptr), 'どのプロンプトも使わない値「' || v || '」', '宣言を消すか、プロンプトに差し込む' FROM 名 WHERE 組 = '値' AND v NOT IN (SELECT 名 FROM 差し込み);
-- 確かめの結果: 理由の行と、次にすること。設定か一式のフォルダを読めないときは、作り直すのでなく、パスを直してもらう
CREATE TABLE 確かめ AS SELECT 理由, 次, 全件 FROM 止まった LEFT JOIN (SELECT NULL AS 全件)
  UNION ALL SELECT '一式の設定に外れが 1 件ある(' || w || ')', '理由の行の「直し方:」のとおりに確かめてから、もう一度頼む。', w FROM (SELECT CASE WHEN 根 IS NULL THEN '一式のフォルダ ' || kit || ' がないか、読めない。直し方: 一式のフォルダのパスを確かめる' WHEN NOT フォルダか(根) THEN '一式のフォルダ ' || kit || ' がフォルダでない。直し方: 一式のフォルダのパスを確かめる'
    WHEN 読み解く(字) IS NULL THEN '一式の設定のファイル ' || conf || ' を JSON として読めない。直し方: パスと JSON の書き方を確かめる' END AS w FROM 場 WHERE conf <> '' AND kit <> '') WHERE w IS NOT NULL
  UNION ALL SELECT '一式の設定に外れが ' || count(*) || ' 件ある(' || group_concat(文, ' / ' ORDER BY 順, 二) || ')', '外れの欄の正しい値を、一式の設定のファイルを作った AI に伝えて作り直させてから、もう一度頼む。', group_concat(文, char(10) ORDER BY 順, 二)
    FROM (SELECT 順, 二, ifnull(場所 || ': ', '') || 起きたこと || ifnull('。直し方: ' || 直し方, '') AS 文 FROM 外れ) WHERE NOT EXISTS(SELECT 1 FROM 止まった) HAVING count(*);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '引数', '引数が 2 つでない。', 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/一式の設定.sql" 設定:="<一式の設定のファイルのパス>" 一式:="<一式のフォルダのパス>" の形で実行する。', 2 FROM 場 WHERE ifnull(conf, '') = '' OR ifnull(kit, '') = '' OR EXISTS(SELECT 1 FROM 値 WHERE 名前 = '余り')
  UNION ALL SELECT '設定', ifnull(全件 || char(10), '') || '理由: ' || 理由 || char(10) || 'ユーザーが次にすること: ' || 次, NULL, 1 FROM 確かめ;
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', json_array('一式の設定の形と値: 合格');
