-- 目的: 共通の 決まり/調査結果を読む.sql が読んだ 画面の見た目の現状調査結果.json を使えないときの、理由、ユーザーが次にすること、外れの行を 1 つにする
-- 使い方: 決まりの「-- 先に:」か「-- 後に:」で、決まり/調査結果を読む.sql の次に読む。ビュー「調査の理由」(種, 理由, 次, 行)は、使えるときは 0 行。ビュー「調査の次」(次)は、調査結果を作り直すときの、ユーザーが次にすること。種は、古い(古い形)、読めない(読めないか、形を確かめられない)、形(形のファイルか、引用の番号に外れる)
CREATE VIEW 調査の次(次) AS SELECT 'reporting-repository-design-inventory で画面の見た目の現状調査を流し直す。画面で測った値も使うときは、続けて reporting-measured-screen-appearance を流す。そのあとに、もう一度依頼する。';
CREATE VIEW 調査の理由(種, 理由, 次, 行) AS WITH 調査の名 AS (SELECT 調査.*, iif(substr(スキル, 1, 1) = '/', 調査.道, replace(調査.道, char(92), '/')) 名 FROM 調査, 調査の引) SELECT 種, 理由, 次, 行 FROM 調査の次, (
  SELECT '古い' 種, 古い形 ->> 'reason' 理由, json_array(古い形 ->> 'reason') 行 FROM 調査 WHERE 古い形 IS NOT NULL
  UNION ALL SELECT iif(形 ->> 'code' = 2, '読めない', '形'), 名 || iif(形 ->> 'code' = 2, ' を確かめられない(', ' が形のファイルに合わない(') || (SELECT group_concat(value, '、' ORDER BY key) FROM json_each(形, '$.lines') WHERE key < 3) || ')。', 形 -> 'lines' FROM 調査の名 WHERE 形 ->> 'code' <> 0
  UNION ALL SELECT '形', 名 || ' の引用の番号が、引用の一覧と合わない(' || (SELECT group_concat(value, '、' ORDER BY key) FROM json_each(番号の外れ) WHERE key < 3) || ')。', 番号の外れ FROM 調査の名 WHERE 形 ->> 'code' = 0 AND json_array_length(番号の外れ) > 0);
