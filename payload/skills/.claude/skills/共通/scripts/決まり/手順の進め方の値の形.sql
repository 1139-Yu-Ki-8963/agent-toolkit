-- 目的: 手順の進め方の値.json(next.mjs の runFlow が読んで書く)が使える形かと、--set で渡した値が形に合うかを決める。step のスクリプトの出力のどこを JSON として使うかと、比べた結果の状態の字を受け取るかも決める
-- 入力: 値の 動作(読む か 渡した値 か 出力の読み方 か 状態)。出力の読み方 と 状態 は、材料(中身)を渡し、出す物の 答え を受け取る。材料は、出力の読み方 が { 空, 全文, 一行目 }(空の字か、全文と 1 行目を JSON として読めたか)、状態 が { 字 }(文字列でなければ null)。ほかの値は、道(手順の進め方の値.json のパス。読む のとき)、形(references/手順の進め方の値.schema.json のパス。形のファイルを持たないスキルは渡さない)、中身(--set を入れたあとの値の JSON の字。渡した値 のとき)
-- 終了コード: どちらも 2(渡した値 で形を確かめられないときだけ、直し方が NULL で 1。呼ぶ側が理由を誤りとして投げる)。読む は、読めない、JSON でない(先頭の BOM を含む)、形に合わない、形を確かめられない、を同じ 1 つの文にする(元の try/catch と同じ)
CREATE TABLE 要る入力 AS SELECT '動作' AS 名前;
CREATE TABLE 入 AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '動作') AS 動作, (SELECT 値 FROM 値 WHERE 名前 = '道') AS 道, (SELECT 値 FROM 値 WHERE 名前 = '形') AS 形, (SELECT 値 FROM 値 WHERE 名前 = '中身') AS 中身;
-- 読む: 形のファイルがあるときは、外れが 1 行でもあれば使えない。ないときは、オブジェクトでなければ使えない
CREATE TABLE 読 AS SELECT 道, 読み解く(全文(道)) AS j, JSONの誤り(道) AS 誤り FROM 入 WHERE 動作 = '読む';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT 読.道, '読めないファイル: ' || 読.道 || '。', '渡し方: ' || 読.道 || ' を JSON の形に直すか消してから、--set で値を渡し直す。', 2 FROM 読, 入
    WHERE j IS NULL OR 誤り IS NOT NULL
      OR CASE WHEN 入.形 IS NULL THEN json_type(j) IS NOT 'object' ELSE 形の外れ(入.形, NULL, j) ->> 'code' <> 0 END
  UNION ALL
  SELECT '--set', '呼び出しの誤り: --set の値が、手順の進め方の値の形に合わない(' || (SELECT group_concat(value, '、' ORDER BY key) FROM json_each(形の外れ(形, NULL, 中身), '$.lines')) || ')。',
    '渡し方: 値の名前を、references/手順の進め方の値.schema.json の properties の名前と型に合わせて渡す。', 2 FROM 入
    WHERE 動作 = '渡した値' AND 形 IS NOT NULL AND 形の外れ(形, NULL, 中身) ->> 'code' <> 2 AND json_array_length(形の外れ(形, NULL, 中身), '$.lines') > 0
  UNION ALL
  -- 形を確かめられないとき(形のファイルを読めないなど)は、元と同じく、最初の行を誤りとして投げさせる(直し方が NULL、終了 1)
  SELECT '--set', 形の外れ(形, NULL, 中身) ->> '$.lines[0]', NULL, 1 FROM 入 WHERE 動作 = '渡した値' AND 形 IS NOT NULL AND 形の外れ(形, NULL, 中身) ->> 'code' = 2;
-- 出力の読み方: 全文を読めれば 全文、読めず 1 行目だけ読めれば 一行目、どちらでもなければ なし(呼ぶ側は黙って null にして進む)
-- 状態: 「同じ」「違う」「ない」か、それに「(」で始まる添え書きが続く字だけを受け取る。write-prep-templates.mjs は、プロジェクトが持つファイルに「(プロジェクトが持つ。書かない)」を添えて出し、step 7-20 がその添え書きで行き先を分けるので、添え書きつきの値もそのまま残す
CREATE TABLE 材 AS SELECT 中身 AS j FROM ファイル WHERE 名前 = '材料';
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '答え', json_quote(CASE WHEN j ->> '$."空"' THEN 'なし' WHEN j ->> '$."全文"' THEN '全文' WHEN j ->> '$."一行目"' THEN '一行目' ELSE 'なし' END) FROM 材, 入 WHERE 動作 = '出力の読み方'
  UNION ALL
  SELECT '答え', CASE WHEN EXISTS(SELECT 1 FROM (SELECT '同じ' AS x UNION ALL SELECT '違う' UNION ALL SELECT 'ない') WHERE j ->> '$."字"' = x OR substr(j ->> '$."字"', 1, length(x) + 1) = x || '(') THEN 'true' ELSE 'false' END FROM 材, 入 WHERE 動作 = '状態';
