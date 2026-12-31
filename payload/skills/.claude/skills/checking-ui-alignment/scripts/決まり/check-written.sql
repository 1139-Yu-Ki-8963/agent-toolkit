-- 出力先に書いた一覧とレポートが、この回に組み立てた中身と同じで、一覧と、直さないと決めたずれの一覧(あるとき)が形のファイルに合うかを確かめる
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/check-written.sql 記録=<一時フォルダ>/書いたファイルの記録.json 範囲=<一時フォルダ>/調べる範囲.json
--   調べ直しの結果を確かめるときは、記録=<一時フォルダ>/調べ直しの記録.json
-- 終了: 0 は同じ。1 は、ファイルがないか、中身が違うか、形に合わない。2 は呼び出しの誤りか、記録と範囲を読めないか形に合わない。127 は、形の確かめを動かせない
-- 2 つ以上の step が使う理由: 引数の違い
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 文(次 TEXT, 再 TEXT, 道具 TEXT);
INSERT INTO 文 VALUES ('出力先に書くほかの処理がないかを確かめてから、もう一度依頼する', 'もう一度依頼する。一時フォルダのファイルは、スキルが作り直す', '理由の行が示す原因を除いてから、もう一度依頼する');
CREATE VIEW 道(名, p) AS SELECT substr(名前, 1, length(名前) - 3), 値 FROM 値 WHERE 名前 IN ('記録のパス', '範囲のパス');
CREATE VIEW 記 AS SELECT 中身 AS v FROM ファイル WHERE 名前 = '記録';
CREATE VIEW 範 AS SELECT 中身 AS v FROM ファイル WHERE 名前 = '範囲';
CREATE VIEW 画(k, v) AS SELECT CAST(j.key AS INTEGER), j.value FROM 記, json_each(記.v, '$.画面') j;
-- 形を確かめるファイル。順は、記録 0、画面ごとの一覧 10 以降、範囲 900000、直さないと決めたずれの一覧 900002
CREATE VIEW 対象(順, 形, p, 型) AS
  SELECT 0, iif(p LIKE '%調べ直しの記録.json', '調べ直しの記録', '書いたファイルの記録'), p, '記録' FROM 道 WHERE 名 = '記録' AND NOT EXISTS (SELECT 1 FROM 値 WHERE 名前 = '記録の誤り')
  UNION ALL SELECT 10 + k * 10 + 4, '整列の指摘の一覧', v ->> '一覧', '一覧' FROM 画 WHERE 在るか(v ->> '一覧') AND 在るか(v ->> 'レポート')
  UNION ALL SELECT 900001, '調べる範囲', p, '記録' FROM 道 WHERE 名 = '範囲' AND NOT EXISTS (SELECT 1 FROM 値 WHERE 名前 = '範囲の誤り')
  UNION ALL SELECT 900002, '直さないと決めたずれの一覧', 道(道(v ->> '作業フォルダ', 'ui-check-results'), '直さないと決めたずれの一覧.json'), '一覧' FROM 範 WHERE 在るか(道(道(v ->> '作業フォルダ', 'ui-check-results'), '直さないと決めたずれの一覧.json'));
CREATE VIEW 形結果(順, 形, p, 型, r) AS
  SELECT 順, 形, p, 型, 形の外れ((SELECT 値 FROM 値 WHERE 名前 = 'スキルのフォルダ') || '/references/' || 形 || '.schema.json', p) FROM 対象;
CREATE VIEW 外れ字(順, s) AS SELECT 順, (SELECT group_concat(value, '、' ORDER BY CAST(key AS INTEGER)) FROM json_each(r, '$.lines') WHERE CAST(key AS INTEGER) < iif(r ->> 'code' > 1, 1000000, 3)) FROM 形結果;
CREATE VIEW 外(順, 場所, 理由, 直し方, 終了) AS
  SELECT -1, '引数', '引数が、使い方(記録=<記録の JSON> 範囲=<調べる範囲の JSON>)に合わない', 文.再, 2 FROM 文
    WHERE EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り') OR (SELECT COUNT(*) FROM 道) < 2
  UNION ALL SELECT iif(道.名 = '記録', 0, 900000), 道.p, 道.p || ' を JSON として読めない(' || e.値 || ')', 文.再, 2 FROM 道 JOIN 値 e ON e.名前 = 道.名 || 'の誤り', 文
  UNION ALL SELECT f.順, f.p,
      iif(f.r ->> 'code' > 1, f.p || ' の形を確かめられない(' || s.s || ')',
        iif(f.型 = '記録', f.p || ' が、形のファイル ' || f.形 || '.schema.json に合わない(' || s.s || ')', f.p || ' が形に合わない(' || s.s || ')')),
      iif(f.r ->> 'code' > 1, 文.道具, iif(f.型 = '記録', 文.再, 文.次)),
      CASE WHEN f.r ->> 'code' > 1 THEN 127 WHEN f.型 = '記録' THEN 2 ELSE 1 END
    FROM 形結果 f JOIN 外れ字 s ON s.順 = f.順, 文 WHERE json_array_length(f.r, '$.lines') > 0 OR f.r ->> 'code' > 1
  UNION ALL SELECT 10 + k * 10 + n, f, f || iif(在るか(f), ' の中身が、この回に書いた中身と違う', ' がない'), 文.次, 1
    FROM (SELECT k, 0 AS n, v ->> '一覧' AS f, v ->> '一覧のハッシュ' AS h FROM 画 UNION ALL SELECT k, 2, v ->> 'レポート', v ->> 'レポートのハッシュ' FROM 画), 文
    WHERE NOT 在るか(f) OR ハッシュ(f) IS NOT h;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT 場所, replace(replace(理由, char(13), ''), char(10), ' '), 直し方, 終了 FROM 外 ORDER BY 順;
CREATE VIEW 出す物(名前, 中身) AS SELECT '終了', 0;
