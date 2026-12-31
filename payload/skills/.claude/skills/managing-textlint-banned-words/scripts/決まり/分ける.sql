-- 追加と変更の語の例文と、前の試験で通らなかった項目の例文の形態素を、同じ語の今の項目と並べて出し、番号と形の一覧.json を書く
-- 使い方: node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" 決まり/分ける.sql --事実 道具を動かす.mjs 動作:=分ける 一時:=<一時フォルダのパス> ツール:=<ツールのフォルダのパス>。作業フォルダで実行する
-- 終了コード: 0 は出した。1 は JSON が形に合わない。2 は引数の不足。5 は、読めないか書けない。8 は前提ツールの Ajv 一式か kuromojin がないか、壊れている
-- 先に: 登録の状態.sql
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '一時フォルダ', 理由, 次, 終了 FROM (
  SELECT * FROM 共通の止まり UNION ALL SELECT 順, 理由, 次, 終了 FROM 止まる WHERE 名 = '試験の結果' UNION ALL SELECT * FROM 道具の止まり) ORDER BY 順;
CREATE TABLE 通らない AS SELECT e.key AS i, e.value ->> '語' AS 語, e.value ->> '使い方' AS 使い方, e.value -> '例文' AS 例文 FROM 読, json_each(j, '$.項目') e WHERE 名 = '試験の結果' AND e.value ->> '合否' = '通らない';
-- 変更の内容にない今の項目を直す組が 2 件以上あっても区別できるように、今の項目 1 件ごとに、変更の件数のあとの番号を割り当てる
CREATE TABLE 直す番号 AS SELECT n, n + (SELECT count(*) FROM 頼) AS 番 FROM 項;
CREATE TABLE 例 AS SELECT row_number() OVER (ORDER BY 組, i, o, k) AS e, * FROM (
  SELECT 1 AS 組, n AS i, 1 AS o, x.key AS k, '当てる例文' AS 札, x.value AS 文 FROM 頼, json_each(v, '$.当てる例文') x
  UNION ALL SELECT 1, n, 2, x.key, '当てない例文', x.value FROM 頼, json_each(v, '$.当てない例文') x
  UNION ALL SELECT 2, i, 1, x.key, '期待は「' || (x.value ->> '期待') || '」、実際は「' || (x.value ->> '実際') || '」の例文', x.value ->> '文' FROM 通らない, json_each(例文) x);
CREATE TABLE 語 AS SELECT e, t.key AS t, t.value ->> 'surface_form' AS 文中, t.value ->> 'basic_form' AS 見出し, t.value ->> 'pos' AS 品詞, t.value ->> 'pos_detail_1' AS 細 FROM ファイル f, json_each(f.中身) s, json_each(s.value) t JOIN 例 ON 例.文 = s.key WHERE f.名前 = '形態素';
-- 形が変わる品詞は、辞書の見出しの形で書くと、すべての活用に当たる。kuromojin が見出しを持たない語は「*」になるので、文中の形で書く
CREATE TABLE 分け AS SELECT e, group_concat(文中 || '/' || 品詞 || '/' || 細 || '/' || 見出し || '(' || iif(品詞 IN ('動詞', '形容詞', '助動詞') AND 見出し <> '*', 'basic_form', 'surface_form') || ')', ' | ' ORDER BY t) AS s FROM 語 GROUP BY e;
CREATE VIEW 行(組, i, o, k, s) AS
  SELECT 1, n, 0, 0, '変更の番号 ' || n || ': ' || 語 || '(種別: ' || (v ->> '種別') || '、使い方: ' || (v ->> '使い方') || '、言い換え: ' || (v ->> '言い換え') || ')' FROM 頼
  UNION ALL SELECT 組, i, o, k, '- ' || 札 || ': ' || 文 || char(10) || '  - 形態素: ' || ifnull(s, '') FROM 例 LEFT JOIN 分け USING (e)
  UNION ALL SELECT 1, 頼.n, 3, 項.n, '- 今の項目の番号 ' || 項.n || ': ' || 項.v FROM 頼 JOIN 項 USING (語)
  UNION ALL SELECT 2, i, 0, 0, '前の試験で通らなかった項目: ' || 語 || '(使い方: ' || 使い方 || ')' FROM 通らない
  UNION ALL SELECT 2, i, 3, n, '- 直す組の変更の番号: ' || 番 || char(10) || '- 今の項目の番号 ' || n || ': ' || v FROM 通らない JOIN 項 USING (語) JOIN 直す番号 USING (n) WHERE 語 NOT IN (SELECT 語 FROM 頼);
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '動かす', json_object('文', json((SELECT json_group_array(文) FROM (SELECT DISTINCT 文 FROM 例))))
  UNION ALL SELECT '表示', json_array(ifnull((SELECT group_concat(s, char(10) ORDER BY 組, i, o, k) FROM 行), ''))
  UNION ALL SELECT '書く', json_array(json_object('先', 道(tmp, '番号と形の一覧.json'), '形', '../references/番号と形の一覧.schema.json', 'json', json_object('版', '1',
    '変更の番号', json((SELECT json_group_array(n ORDER BY n) FROM (SELECT n FROM 頼 UNION SELECT 番 FROM 直す番号))), '今の項目の番号', json((SELECT json_group_array(n ORDER BY n) FROM 項)),
    '例文の形', json((SELECT json_group_array(f ORDER BY o) FROM (SELECT f, min(o) AS o FROM (SELECT 文中 AS f, e * 100000 + t * 2 AS o FROM 語 UNION ALL SELECT 見出し, e * 100000 + t * 2 + 1 FROM 語) GROUP BY f)))))) FROM 場
  UNION ALL SELECT '形の外れ', json_object('理由', '{先} が形のファイル {形} に合わない({最初})', '次', '外れの行の直し方のとおりに JSON を直してから、もう一度実行する', '終了', 1)
  UNION ALL SELECT '書けない', json_object('理由', '{先} に書けない', '次', 'フォルダに書けるかを確かめてから、もう一度実行する', '終了', 5);
