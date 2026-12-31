-- step 8-1: 組み立てた一覧を確かめてから、指摘の一覧.json(調べ直しは調べ直しの結果.json)、直さないと決めた箇所の一覧.json(当たらなくなった記録があるとき)、一時フォルダの 一覧の指摘.json を書く。外れがあれば何も書かない。直さないと決めた箇所の一覧が壊れているときは、一覧だけを書いて終了コード 1。書けないときの終了コードは、指摘の一覧と記録が 1、一覧の指摘.json が 2
-- 呼び方は assets/手順の進め方/流れ.md の step 8-1
-- 先に: 一覧を組み立てる.sql
-- 先に: 一覧の確かめ.sql
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 記 AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '記録の路') AS 路, (SELECT 値 FROM 値 WHERE 名前 = '記録の誤り文') AS 誤り;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 終了 FROM (
  SELECT 0 AS 順, '引数' AS 場所, '一時フォルダのファイルの引数が足りないか、余っている。' AS 理由, 'assets/手順の進め方/流れ.md の step 8-1 の形で、もう一度実行する。' AS 直し方, 2 AS 終了
    WHERE ifnull((SELECT 値 FROM 値 WHERE 名前 = '一時'), '') = '' OR EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り') OR EXISTS (SELECT 1 FROM 読 WHERE 路 IS NULL)
  UNION ALL SELECT 順, 路, 路 || iif(在るか(路), ' を JSON として読めない(' || 誤り, ' を読めない(' || substr(誤り, 1, instr(誤り || ':', ':') - 1)) || ')。', 書く元 || ' で ' || 名前(路) || ' を書き直してから、もう一度実行する。', 2 FROM 読 WHERE 誤り IS NOT NULL AND (NOT 任意 OR 在るか(路))
  UNION ALL SELECT 順, 路, 路 || ' が形のファイル ' || 形 || '.schema.json に合わない(' || replace(点, '中身 の ', '') || ')。', 書く元 || ' で ' || 名前(路) || ' を書き直してから、もう一度実行する。', 1 FROM 読 WHERE 点 IS NOT NULL
  UNION ALL SELECT 10, 路, (SELECT coalesce(group_concat(行, char(10) ORDER BY 群, k) || char(10), '') FROM 外 WHERE 全文((SELECT 設計 FROM 確路)) IS NOT NULL) || '理由: 書いた ' || 路 || ' が指摘の一覧の確かめに合わない(' || CASE WHEN 全文((SELECT 設計 FROM 確路)) IS NULL THEN 'DESIGN.md ' || (SELECT 設計 FROM 確路) || ' を読めない。直し方: パスを確かめる' ELSE (SELECT group_concat(行, ' / ') FROM (SELECT 行 FROM 外 ORDER BY 群, k LIMIT 3)) END || ')。' || char(10) || 'ユーザーが次にすること: このスクリプトか形のファイル(../共通/references/指摘の一覧.schema.json)の誤りなので、標準エラーの外れの行を添えて知らせる。', NULL, 1 FROM 出先 WHERE EXISTS (SELECT 1 FROM 外) OR 全文((SELECT 設計 FROM 確路)) IS NULL
) ORDER BY 順;

CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', json_group_array(json(w) ORDER BY o) FROM (
    SELECT 1 AS o, json_object('先', (SELECT 路 FROM 出先), 'json', json((SELECT v FROM 組上)), '形', '../references/指摘の一覧.schema.json') AS w
    UNION ALL SELECT 2, json_object('先', (SELECT 路 FROM 記), 'json', json((SELECT v FROM 材 WHERE 名 = '残す記録')), '形', '../references/直さないと決めた箇所の一覧.schema.json') WHERE EXISTS (SELECT 1 FROM 材 WHERE 名 = '残す記録') AND (SELECT 誤り FROM 記) IS NULL
    UNION ALL SELECT 3, json_object('先', (SELECT 値 FROM 値 WHERE 名前 = '一時') || '/一覧の指摘.json', 'json', json((SELECT v FROM 材 WHERE 名 = '表示用')), '形', '../references/一覧の指摘.schema.json') WHERE (SELECT 誤り FROM 記) IS NULL)
  -- 直さない記録が壊れているときは、一覧だけを書いてから中止する
  UNION ALL SELECT '後で中止', json_object('理由', 誤り || '。', '次', '直さないと決めた箇所の一覧.json を確かめてから、もう一度実行する。', '終了', 1) FROM 記 WHERE 誤り IS NOT NULL
  UNION ALL SELECT '形の外れ', json_object('理由', '{先} が形のファイル {形} に合わない({件数} 件。{最初})。', '次', 'このスクリプトか読んだファイルの誤りなので、標準エラーの外れの行を添えて知らせる。', '終了', 1)
  -- 最初に書けなかった所で止める。終了コードと文は、指摘の一覧、直さない記録、一覧の指摘.json の順で違う
  UNION ALL SELECT '書けない', json_object(
    '理由', CASE WHEN r IS NOT NULL THEN r || '。' ELSE '{先} を書けない({コード})。' END,
    '次', CASE WHEN r IS NOT NULL THEN '直さないと決めた箇所の一覧.json を確かめてから、もう一度実行する。' WHEN t THEN '一時ファイルを置くフォルダ(環境変数 TMPDIR のフォルダ)に書けるかを確かめてから、もう一度実行する。' ELSE 'フォルダの権限を確かめてから、もう一度依頼する。' END,
    '終了', iif(t, 2, 1), '止める', json('true'))
    FROM (SELECT r, r IS NULL AND NOT 一覧 AND EXISTS (SELECT 1 FROM 値 WHERE 名前 = '書けない表示') AS t
      FROM (SELECT 一覧, CASE WHEN NOT 一覧 AND EXISTS (SELECT 1 FROM 材 WHERE 名 = '残す記録') THEN (SELECT 値 FROM 値 WHERE 名前 = '書けない記録') END AS r
        FROM (SELECT EXISTS (SELECT 1 FROM 値 WHERE 名前 = '書けない一覧') AS 一覧)))
  UNION ALL SELECT '表示', json_array('書いた: ' || (SELECT 路 FROM 出先) || '(' || (SELECT json_array_length(比, '$.results') FROM 基) || ' 件)') WHERE (SELECT 誤り FROM 記) IS NULL;
