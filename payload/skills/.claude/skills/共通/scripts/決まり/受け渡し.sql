-- 目的: スキルが作って読み直す JSON を、書いた直後と読む直前に、読めるか、形のファイルに合うかで確かめて、中身を返す
-- 引数: 形:=<形のファイル(JSON Schema)のパス> 道:=<確かめる JSON のパス> [呼び名:=<理由の文でのファイルの呼び名。渡すと、形のファイルの名前は出さない>] [次:=<読めないか形に合わないときの、ユーザーが次にすること>](ないときは、ファイルの名前と、一時フォルダの JSON のための文)
-- 終了コード: 2 は、読めないか、形に合わないか、形を確かめられない。原因ごとにユーザーがすることが違うので、理由と直し方を 3 つに分ける
CREATE TABLE 要る入力 AS SELECT 名前 FROM (SELECT '形' AS 名前 UNION ALL SELECT '道');
CREATE TABLE 読 AS SELECT *, CASE WHEN j IS NOT NULL THEN 形の外れ(形, 道) END AS 外れ
  FROM (SELECT 形, 道, CASE WHEN EXISTS (SELECT 1 FROM 値 WHERE 名前 = '呼び名') THEN '' ELSE ' ' || 名前(形) || ' ' END AS 形の名, coalesce((SELECT 値 FROM 値 WHERE 名前 = '呼び名'), 名前(道)) AS 名, 読み解く(全文(道)) AS j FROM (SELECT (SELECT 値 FROM 値 WHERE 名前 = '形') AS 形, (SELECT 値 FROM 値 WHERE 名前 = '道') AS 道));
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 道,
    名 || CASE WHEN j IS NULL THEN ' を読めない(' || coalesce(nullif(分ける(JSONの誤り(道), char(10)) ->> 0, ''), 生の読めない文(道) ->> '$."文"', '') || ')。'
      WHEN 外れ ->> 'code' = 1 THEN ' が形のファイル' || 形の名 || 'に合わない(' || 行 || ')。' ELSE ' を形のファイル' || 形の名 || 'で確かめられない(' || 行 || ')。' END,
    CASE WHEN 外れ ->> 'code' > 1 THEN '中止せずに、AI が、step 1-2 の道具の確かめをもう一度行う。足りないツールがあるときは、step 1-3 で入れてよいかを 1 回だけ聞き、入れるなら step 1-4 で AI が入れて、止まったコマンドを実行し直して続ける。足りないツールがないときは、理由の行が指すファイルを直してから、もう一度依頼する。' ELSE coalesce((SELECT 値 FROM 値 WHERE 名前 = '次'), 'もう一度依頼する。一時フォルダのファイルは、スキルが作り直す。') END, 2
  FROM (SELECT *, (SELECT group_concat(value, '、' ORDER BY key) FROM json_each(外れ, '$.lines') WHERE key < 3) AS 行 FROM 読) WHERE j IS NULL OR 外れ ->> 'code' <> 0;
CREATE VIEW 出す物(名前, 中身) AS SELECT '中身', j FROM 読;
