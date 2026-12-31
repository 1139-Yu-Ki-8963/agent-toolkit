-- place の最後の行(問題あり、問題なし)と終了コードを決める。test-data.mjs の place が judgeSync で読む
-- 入力は 外れ(件数)、提案(件数)、比べ(--compare と --ask で比べた結果。ほかは空)、聞く(--ask のとき 1)
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('外れ'), ('提案'), ('比べ'), ('聞く');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE v AS SELECT CAST(max(値) FILTER (WHERE 名前 = '外れ') AS INTEGER) AS 外れ, max(値) FILTER (WHERE 名前 = '提案') AS 提案,
  max(値) FILTER (WHERE 名前 = '比べ') AS 比べ, max(値) FILTER (WHERE 名前 = '聞く') AS 聞く FROM 値;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '結果', json_object(
    '誤り', CASE WHEN 外れ > 0 THEN '問題あり: ' || 外れ || ' 件(提案 ' || 提案 || ' 件)。直し方: 上の行が挙げた箇所を、designing-black-box-test-cases で元の JSON の側で直し、ユーザーが承認してから、もう一度依頼してもらう' END,
    '文', CASE WHEN 外れ = 0 THEN '問題なし(提案 ' || 提案 || ' 件)' END,
    '終了', CASE WHEN 外れ > 0 THEN 1 WHEN 比べ = '違う' AND 聞く = '1' THEN 4 ELSE 0 END) FROM v;
