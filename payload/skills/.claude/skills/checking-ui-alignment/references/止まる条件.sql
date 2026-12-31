-- 整列の計測と調べ直しが、止まるかと終了コードを決める。build-candidates.mjs、measure-screens.mjs、recheck.mjs が、measure-screens.mjs の stopOf で動かす。入力: 条件 {場面, 場面ごとの事実}
-- 場面: 候補(数: 判定する候補の数)、直し(数: 直したファイルがある一覧の数)、前の一覧(直した、一覧あり)、拒み(拒んだ: 拒んだ行か null、外: --outside yes か)、選んだ線(指摘あり、案あり、番号、案)、画面(開けた、パス、理由)、候補の一覧(道、誤り、次、BOM)
-- 2 つ以上の step が使う理由: 引数の違い
-- 終了: 問題の行は、理由と次にすることを出して止まる。出す物の 終了 は、表示だけで終わるときの終了コード(6 は対象が 0 件)で、それ以外は null
CREATE TABLE 要る入力 AS SELECT '条件' AS 名前;
CREATE TABLE 事実 AS SELECT 中身 AS f, 中身 ->> '$.場面' AS 場面 FROM ファイル WHERE 名前 = '条件';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '前の一覧', '前の一覧がない', '整列の指摘の一覧のパスを添えて、もう一度依頼する', 2 FROM 事実 WHERE 場面 = '前の一覧' AND NOT (f ->> '$.直した') AND NOT (f ->> '$.一覧あり')
  UNION ALL SELECT '拒み', 'OS がポートの待ち受けかブラウザの起動を拒んだ(' || (f ->> '$.拒んだ') || ')', 'サンドボックスの外でポートの待ち受けとブラウザの起動ができる環境で、もう一度依頼する', iif(f ->> '$.外', 7, 5) FROM 事実 WHERE 場面 = '拒み' AND f ->> '$.拒んだ' IS NOT NULL
  UNION ALL SELECT '選んだ線', '選んだ線「' || (f ->> '$.番号') || ' は案 ' || (f ->> '$.案') || '」が、前の一覧にない', '前の一覧の「決めてほしい線」の番号と案を書いて、もう一度依頼する', 2 FROM 事実 WHERE 場面 = '選んだ線' AND NOT (f ->> '$.指摘あり' AND f ->> '$.案あり')
  UNION ALL SELECT '画面', '画面 ' || (f ->> '$.パス') || ' を測れなかった(' || (f ->> '$.理由') || ')', 'アプリと利用者のログインを確かめてから、もう一度依頼する', 8 FROM 事実 WHERE 場面 = '画面' AND NOT (f ->> '$.開けた')
  -- alignment-list.mjs の promptRows。BOM を持つ一覧は、候補を 0 件とせずに止める。BOM がなければ止めず、後の形の確かめに任せる
  UNION ALL SELECT '候補の一覧', (f ->> '$."道"') || ' を JSON として読めない(' || (f ->> '$."誤り"') || ')', (f ->> '$."次"'), 2 FROM 事実 WHERE 場面 = '候補の一覧' AND f ->> '$.BOM';
CREATE VIEW 出す物(名前, 中身) AS SELECT '終了', json_quote(iif(場面 IN ('候補', '直し') AND f ->> '$.数' = 0, 6, NULL)) FROM 事実;
