-- 辞書の案のすべての項目の例文を textlint で検査した結果から、試験の結果.json を書き、次に行うことと残っている問題を出す
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/試験する.sql --事実 道具を動かす.mjs 動作:=試験する 一時:=<一時フォルダのパス> ツール:=<ツールのフォルダのパス>
-- 終了コード: 0 は試した。1 は前の試験の結果が形に合わない。2 は引数の不足。8 は前提ツールがないか、壊れている。5 は、読めないか書けないか、textlint が動かない
-- 先に: 登録の状態.sql
CREATE TABLE 案 AS SELECT 道(tmp, '案') AS 道, 読み解く(全文(道(tmp, '案/ai-words-dict.json'))) AS j FROM 場;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '一時フォルダ', 理由, 次, 終了 FROM (
  SELECT * FROM 共通の止まり WHERE 順 = 0
  UNION ALL SELECT 1, 道 || ' に辞書か設定の案がない', 'スキルを最初から実行し直す', 5 FROM 案 WHERE ifnull(j, 'null') = 'null' OR NOT 在るか(道(道, '.textlintrc.json'))
  UNION ALL SELECT 順, 理由, 次, 終了 FROM 止まる WHERE 名 = '試験の結果'
  -- textlint の終了コードが 0 か 1 で、指摘の行を読めたときだけ、検査できたとする
  UNION ALL SELECT 60, 'textlint が検査できない(' || (SELECT 中身 ->> 0 FROM ファイル WHERE 名前 = 'textlint の一行') || ')', iif(具, '前提ツールを入れてよいかを 1 回だけ聞き、入れて、同じコマンドを実行し直して続ける(SKILL.md の全体の決まりの「終了コード 8」)。', '辞書と設定の JSON の形を確かめてから、もう一度実行する'), iif(具, 8, 5)
    FROM ファイル, (SELECT EXISTS(SELECT 1 FROM ファイル WHERE 名前 = '道具がない' AND 中身 = 'true') AS 具) WHERE 名前 = 'textlint の終了' AND NOT (中身 IN ('0', '1') AND EXISTS(SELECT 1 FROM ファイル WHERE 名前 = '行'))
  UNION ALL SELECT * FROM 道具の止まり) ORDER BY 順;
CREATE TABLE 辞 AS SELECT e.key AS i, e.value AS v FROM 案, json_each(j, '$.entries') e;
-- 例文は 1 行おきに書くので、k 番目(0 から数える)の例文は、2k + 1 行目にある
CREATE TABLE 例 AS SELECT row_number() OVER (ORDER BY i, o, x) - 1 AS k, i, 文, 期待 FROM (
  SELECT i, 0 AS o, x.key AS x, x.value AS 文, '当たる' AS 期待 FROM 辞, json_each(v, '$.flagged') x UNION ALL SELECT i, 1, x.key, x.value, '当たらない' FROM 辞, json_each(v, '$.allowed') x);
CREATE TABLE 当 AS SELECT DISTINCT value AS 行 FROM ファイル, json_each(中身) WHERE 名前 = '行';
CREATE TABLE 見た AS SELECT *, CASE WHEN 2 * k + 1 IN (SELECT 行 FROM 当) THEN '当たる' ELSE '当たらない' END AS 実際 FROM 例;
CREATE TABLE 項目 AS SELECT i, 字(ifnull(v ->> 'word', '語の欄がない項目')) AS 語, 字(ifnull(v ->> 'usage', '使い方の欄がない')) AS 使い方, (SELECT count(*) FROM 見た WHERE 見た.i = 辞.i AND 期待 <> 実際) AS 外れ,
  (SELECT json_group_array(json_object('文', 文, '期待', 期待, '実際', 実際) ORDER BY k) FROM 見た WHERE 見た.i = 辞.i) AS 例文 FROM 辞;
-- 使い方の文は直すたびに変わり得るので、語と例文が同じ項目を、前の回と同じ項目と見なす
CREATE TABLE 残り AS SELECT 今回, 語, (SELECT json_group_array(x.value ->> '文' ORDER BY x.key) FROM json_each(例文) x) AS 文 FROM (
  SELECT 1 AS 今回, 語, 例文 FROM 項目 WHERE 外れ UNION ALL SELECT 0, e.value ->> '語', e.value -> '例文' FROM 読, json_each(j, '$.項目') e WHERE 名 = '試験の結果' AND e.value ->> '合否' = '通らない');
CREATE VIEW 次 AS SELECT CASE WHEN 今 = 0 THEN '書く前の確認へ進む' WHEN 前 = 0 THEN '項目を直す' WHEN 今 >= 前 OR EXISTS(SELECT 1 FROM 残り a JOIN 残り b USING (語, 文) WHERE a.今回 AND NOT b.今回) THEN '進展がないので聞く' ELSE '項目を直す' END AS 行う FROM (SELECT ifnull(sum(今回), 0) AS 今, count(*) - ifnull(sum(今回), 0) AS 前 FROM 残り);
CREATE VIEW 外れた文 AS SELECT i, 期待, group_concat('「' || 文 || '」', '' ORDER BY k) AS s FROM 見た WHERE 期待 <> 実際 GROUP BY i, 期待;
CREATE VIEW 残っている問題 AS SELECT ifnull('残っている問題:' || char(10) || group_concat('- ' || 語 || '(' || 使い方 || '): 当たらなかった当てる例文は' || ifnull((SELECT s FROM 外れた文 o WHERE o.i = 項目.i AND 期待 = '当たる'), 'なし') || '、当たった当てない例文は' || ifnull((SELECT s FROM 外れた文 o WHERE o.i = 項目.i AND 期待 = '当たらない'), 'なし'), char(10) ORDER BY i)
  || char(10) || '原因の見立て: 当てる例文と当てない例文の前後の形が同じで、意味だけが違う', 'なし') AS s FROM 項目 WHERE 外れ;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '動かす', json_object('文', json((SELECT json_group_array(文 ORDER BY k) FROM 例)), 'ファイル', 道(tmp, '試験の例文.md'), '設定', 道(道, '.textlintrc.json')) FROM 案, 場
  UNION ALL SELECT '表示', json_array(json_object('次に行うこと', 行う, '残っている問題', s)) FROM 次, 残っている問題
  UNION ALL SELECT '書く', json_array(json_object('先', 道(tmp, '試験の結果.json'), '形', '../references/試験の結果.schema.json', 'json', json_object('版', '1', '項目',
    json((SELECT json_group_array(json_object('語', 語, '使い方', 使い方, '合否', iif(外れ, '通らない', '通った'), '例文', json(例文)) ORDER BY i) FROM 項目))))) FROM 場
  UNION ALL SELECT '形の外れ', json_object('理由', '{先} が形のファイル {形} に合わない({最初})', '次', '外れの行の直し方のとおりに JSON を直してから、もう一度実行する', '終了', 1)
  UNION ALL SELECT '書けない', json_object('理由', '{先} に書けない', '次', 'フォルダに書けるかを確かめてから、もう一度実行する', '終了', 5);
