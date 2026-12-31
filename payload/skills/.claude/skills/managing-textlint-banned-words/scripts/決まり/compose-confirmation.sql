-- 書く中身の案を今の中身と比べた結果から、書く一覧と、書く前にユーザーに見せる確認の文面を作る
-- 使い方: node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" 決まり/compose-confirmation.sql 一時:=<一時フォルダのパス> ツール:=<ツールのフォルダのパス>。作業フォルダで実行する
-- 終了コード: 0 は、書くファイルがすべて新しい。3 は、すべてのファイルが今の中身と同じ。4 は、中身の違うファイルを上書きする。1 は一時フォルダの JSON が形に合わない。2 は引数の不足。8 は前提ツールの Ajv 一式がない。5 は読めない
-- 先に: 登録の状態.sql
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '一時フォルダ', 理由, 次, 終了 FROM (
  SELECT * FROM 共通の止まり
  UNION ALL SELECT 45, 案道 || ' がないか、JSON として解析できない', 'スキルを最初から実行し直す', 5 FROM 今 WHERE (案 IS NULL AND (i < 2 OR 在るか(案道)))
  UNION ALL SELECT 順, 理由, 次, 終了 FROM 止まる WHERE 名 = '見送った項目') ORDER BY 順;
CREATE TABLE 前 AS SELECT DISTINCT 語 FROM 項;
CREATE TABLE 後の項 AS SELECT e.key AS i, e.value AS v, e.value ->> 'word' AS 語 FROM 今, json_each(案, '$.entries') e WHERE 今.i = 0;
CREATE TABLE 後 AS SELECT DISTINCT 語 FROM 後の項;
-- 追加と変更の語(同じ語は、最初の位置で 1 回)
CREATE VIEW 依頼の語 AS SELECT 語, min(n) AS i, max(v ->> '種別' = '変更') AS 変更 FROM 頼 GROUP BY 1;
CREATE VIEW 削る語 AS SELECT 語, min(i) AS i FROM 削 GROUP BY 1;
CREATE VIEW 見送る語 AS SELECT i, v ->> '語' AS 語, v FROM 見送り;
-- 中身が同じかは、欄の順に左右されないようにそろえて比べる
CREATE VIEW ファイルの状態 AS SELECT i, 名 AS 名前, 道 AS パス, replace(案道, 区切り, '/') AS 一時のパス, j IS NULL AS ない, 案 IS NULL OR 鍵(json_object('x', json(案)), 'x', '') = 鍵(json_object('x', json(j)), 'x', '') AS 同じ FROM 今, 場;
-- 依頼の文と見比べやすいように、追加、変更、削除の順に言う。辞書にまだない語は「辞書に」、ある語は「辞書の」と言い分ける
CREATE VIEW 見出しの語(順, i, 語) AS
  SELECT 1, i, 語 FROM 依頼の語 WHERE 語 IN (SELECT 語 FROM 後) AND 語 NOT IN (SELECT 語 FROM 前)
  UNION ALL SELECT 2, i, 語 FROM 依頼の語 WHERE 語 IN (SELECT 語 FROM 後) AND 語 IN (SELECT 語 FROM 前)
  UNION ALL SELECT 3, i, 語 FROM 削る語 WHERE 語 IN (SELECT 語 FROM 前);
CREATE VIEW 部分(順, s) AS
  SELECT 順, CASE 順 WHEN 1 THEN '辞書に' ELSE '辞書の' END || group_concat('「' || 語 || '」', '' ORDER BY i) || CASE 順 WHEN 1 THEN 'を追加します' WHEN 2 THEN 'を変更します' ELSE 'を削除します' END FROM 見出しの語 GROUP BY 順
  UNION ALL SELECT 4, group_concat('「' || 語 || '」', '' ORDER BY i) || 'は辞書に追加できません' FROM (SELECT 語, min(i) AS i FROM 見送る語 GROUP BY 語) HAVING count(*) > 0;
CREATE VIEW 行(a, i, s) AS
  SELECT 0, 0, '**' || coalesce((SELECT group_concat(s, '。' ORDER BY 順) FROM 部分),
    CASE WHEN EXISTS(SELECT 1 FROM ファイルの状態 WHERE NOT 同じ) THEN '辞書と設定と hooks のうち、ないものを作ります' ELSE '辞書と設定と hooks は、今のままです' END) || '**'
  UNION ALL SELECT 1, i, '- ' || (v ->> 'word') || ': 止める形は、' || (v ->> 'usage') || '。止める例は' || ifnull('「' || (v ->> '$.flagged[0]') || '」', '') || '、止めない例は' || ifnull('「' || (v ->> '$.allowed[0]') || '」', '') || '、言い換えは「' || (v ->> 'replacement') || '」です。' FROM 後の項 WHERE NOT EXISTS(SELECT 1 FROM 項 WHERE 鍵(json_object('x', json(項.v)), 'x', '') = 鍵(json_object('x', json(後の項.v)), 'x', ''))
  UNION ALL SELECT 2, i, '- ' || 語 || ': 変更の依頼ですが、今の辞書にないので、新しく追加します。' FROM 依頼の語 WHERE 変更 AND 語 NOT IN (SELECT 語 FROM 前)
  UNION ALL SELECT 3, i, '- ' || 語 || ': ' || CASE WHEN 語 IN (SELECT 語 FROM 前) THEN '辞書のすべての項目を除きます。' ELSE '今の辞書にないので、何も除きません。' END FROM 削る語
  UNION ALL SELECT 4, i, '- ' || 語 || ': ' || (v ->> '使い方') || 'の形は、' || (v ->> '理由') || 'ため、辞書に入れません。代わりに、' || (v ->> '代わり') || 'ことを勧めます。' || CASE WHEN 語 IN (SELECT 語 FROM 前) AND 語 NOT IN (SELECT 語 FROM 後) THEN '今の辞書にある同じ語の項目も除きます。' ELSE '' END FROM 見送る語
  UNION ALL SELECT 5, 0, '- hooks の登録: md と HTML を書くたびに検査する項目を、settings.json に追加します。' FROM 状態 WHERE hooks = 'なし'
  UNION ALL SELECT 6, 0, '- hooks の置き換え: settings.json の古い形の項目を、HTML の見える文も検査する新しい項目に置き換えます。' FROM 状態 WHERE hooks = '古い形'
  UNION ALL SELECT 7, i, '- 書き込む先(' || CASE WHEN ない THEN '新しく作る' ELSE '上書きする' END || '): ' || 名前 || ' ' || パス FROM ファイルの状態 WHERE NOT 同じ
  UNION ALL SELECT 8, 0, '- 書き込む先: なし(すべてのファイルが、今の中身と同じです)' WHERE NOT EXISTS(SELECT 1 FROM ファイルの状態 WHERE NOT 同じ);
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '表示', json_array(json_object(
    '確認の文面', (SELECT group_concat(s, char(10) ORDER BY a, i) FROM 行),
    '書く一覧', json((SELECT json_group_array(json_object('一時のパス', 一時のパス, '書く先', パス) ORDER BY i) FROM ファイルの状態 WHERE NOT 同じ)),
    '上書きするパス', json((SELECT json_group_array(パス ORDER BY i) FROM ファイルの状態 WHERE NOT 同じ AND NOT ない)),
    '変更のないファイル', json((SELECT json_group_array(パス ORDER BY i) FROM ファイルの状態 WHERE 同じ AND NOT ない))))
  UNION ALL SELECT '終了', CASE WHEN NOT EXISTS(SELECT 1 FROM ファイルの状態 WHERE NOT 同じ) THEN '3' WHEN EXISTS(SELECT 1 FROM ファイルの状態 WHERE NOT 同じ AND NOT ない) THEN '4' ELSE '0' END;
