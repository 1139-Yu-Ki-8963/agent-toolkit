-- このフォルダの決まりを 1 本にまとめた物。行「-- ■ 名前.sql」から次の「-- ■」の前までが、道「まとめ.sql/名前.sql」の指す決まりになる
-- ■ check-generated-users.sql
-- 決まり/まとめ.sql/check-users-env.sql(見る:=追加)の出力に、追加する利用者の名前(names)のうち generated にない物の欄 missing を足して出す
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/check-generated-users.sql status:=<check-users-env の終了コード> found:=<その標準出力> first:=<出力の最初の行> dir:=<e2e のフォルダ> names:=<名前の JSON の配列>
-- 終了: 0 は追加する利用者がすべてあり generated.env の問題がない。5 は足りないか問題がある。2 は確かめられない
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 値の(n, v) AS SELECT 名前, 値 FROM 値;
CREATE VIEW 入(f) AS SELECT CASE WHEN (SELECT v FROM 値の WHERE n = 'status') = '0' AND json_valid((SELECT v FROM 値の WHERE n = 'found')) THEN json((SELECT v FROM 値の WHERE n = 'found')) END;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '入力', '追加した利用者のファイルを確かめられない(' || (SELECT v FROM 値の WHERE n = 'first') || ')。',
    'スキルのフォルダに ../共通/scripts/決まり/まとめ.sql/check-users-env.sql があるかと、' || (SELECT v FROM 値の WHERE n = 'dir') || ' を読めるかを確かめてから、もう一度依頼する。', 2
  FROM 入 WHERE ifnull(json_type(f), '') <> 'object';
CREATE VIEW 足りない(m) AS SELECT json_group_array(value) FROM (
  SELECT x.value FROM json_each((SELECT v FROM 値の WHERE n = 'names')) x
  WHERE x.value NOT IN (SELECT g.value FROM 入, json_each(入.f, '$.generated') g) ORDER BY x.key);
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '表示', (SELECT json_array(json_set(f, '$.missing', json((SELECT m FROM 足りない)))) FROM 入)
  UNION ALL SELECT '終了', (SELECT CASE WHEN json_array_length((SELECT m FROM 足りない)) = 0 AND ifnull(json_array_length(f, '$.problems'), 0) = 0 THEN 0 ELSE 5 END FROM 入);
-- ■ e2eを動かす-try.sql
-- 行ごとの種類と扱いの決定から、試しを書く行と、中身のない行を読む
CREATE VIEW d AS SELECT 中身 AS j FROM 値 WHERE 名前 = 'd';
CREATE VIEW 行 AS SELECT x.key AS n, json_extract(x.value, '$.ID') AS id, json_type(x.value, '$."試しのファイルの中身"') AS kind, json_extract(x.value, '$."試しのファイルの中身"') AS body
  FROM d, json_each(CASE WHEN json_type(d.j, '$."行"') = 'array' THEN json_extract(d.j, '$."行"') ELSE '[]' END) AS x
  WHERE x.type = 'object' AND json_type(x.value, '$."試しを書く"') = 'true';
CREATE VIEW 出力(名前, 値) AS
  SELECT 'hasRows', CASE WHEN (SELECT json_type(j, '$."行"') FROM d) = 'array' THEN 'true' ELSE 'false' END
  UNION ALL SELECT 'noBody', json_quote(coalesce((SELECT group_concat(coalesce(id, ''), '、') FROM (SELECT id FROM 行 WHERE kind IS NOT 'text' OR body = '' ORDER BY n)), ''))
  UNION ALL SELECT 'rows', (SELECT json_group_array(json_object('ID', id, 'body', body)) FROM (SELECT id, body FROM 行 ORDER BY n));
-- ■ hold-rows.sql
-- 目的: 準備の確かめが直しても通らない行を、テストデータの計画.json の欄「保留にした行」に、ID と理由の組で足す(同じ ID があれば理由を置き換え、ほかの欄は変えない)
-- 引数: node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/hold-rows.sql 保留="<保留にする行の JSON のパス>" フォルダ:="<e2e のフォルダ>" 工程:=<工程>
-- 書くもの: cases/<工程>/テストデータの計画.json。標準出力に「保留にした: <ID>(<理由>)」の行
-- 終了コード: 0 は書いた。2 は呼び出しの誤りか、読めないか書けないか、計画にない ID か空の理由
-- 先に: まとめ.sql/保留の入力.sql
-- 先に: ../../references/まとめ.sql/準備の3つのJSON.sql
CREATE TABLE 形の外れ AS SELECT 場所, 理由 FROM 問題;
DROP VIEW 問題;
DROP TABLE 要る入力;
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 計画ID AS SELECT x.key AS i, x.value ->> '$."ID"' AS id FROM 計画, json_each(CASE WHEN json_type(j, '$."行"') = 'array' THEN j -> '$."行"' ELSE '[]' END) x;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 2 FROM (
  SELECT 1 AS o, 0 AS i, '引数' AS 場所, 'hold-rows の引数の形が違う' AS 理由, 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/まとめ.sql/hold-rows.sql" 保留="<保留にする行の JSON のパス>" フォルダ:="<e2e のフォルダ>" 工程:=<工程> の形で実行し直す。' AS 直し方 FROM 引
    WHERE ifnull(dir, '') = '' OR ifnull(stage, '') = '' OR ifnull(一覧, '') = '' OR EXISTS(SELECT 1 FROM 値 WHERE 名前 = '余り')
  UNION ALL SELECT 2, 0, 先, 先 || ' を JSON として読めない', 'step 6-4 から 6-7 でテストデータの計画を書いてから、もう一度実行する。' FROM 計画の先 WHERE (SELECT j FROM 計画) IS NULL
  UNION ALL SELECT 3, 0, 一覧, 一覧 || ' を JSON として読めない', '[{ "ID": "…", "理由": "…" }] の形の JSON を書いてから、もう一度実行する。' FROM 引 WHERE EXISTS(SELECT 1 FROM 値 WHERE 名前 = '保留の誤り')
  UNION ALL SELECT 4, 0, 一覧, 一覧 || ' が、1 件以上の配列でない', '保留にする行を、ID と理由の組の配列にしてから、もう一度実行する。' FROM 引 WHERE NOT EXISTS(SELECT 1 FROM 渡した行)
  UNION ALL SELECT 5, r.i * 2, '行', 'ID「' || ifnull(r.id, 'undefined') || '」が、テストデータの計画の行にない', 'ID を、計画の行の ID(' || ifnull((SELECT group_concat(id, '、') FROM (SELECT id FROM 計画ID ORDER BY i)), '') || ')のどれかにしてから、もう一度実行する。' FROM 渡した r WHERE r.id IS NULL OR r.id NOT IN (SELECT id FROM 計画ID WHERE id IS NOT NULL)
  UNION ALL SELECT 5, r.i * 2 + 1, '行', r.id || ' の理由が空', '理由に、保留にする理由を書いてから、もう一度実行する。' FROM 渡した r WHERE r.理由 IS NULL OR r.理由 = ''
  UNION ALL SELECT 6, rowid, '計画', '保留にした後の計画が決まった形でない(' || 場所 || ': ' || 理由 || ')', '計画の欄を確かめてから、もう一度実行する。' FROM 形の外れ
) ORDER BY o, i;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', json_array(json_object('先', 先, 'json', json((SELECT j FROM 後)), '形', '../references/テストデータの計画.schema.json')) FROM 計画の先
  UNION ALL SELECT '形の外れ', json_object('理由', '保留にした後の計画が決まった形でない({最初})', '次', '計画の欄を確かめてから、もう一度実行する。')
  UNION ALL SELECT '表示', json_group_array('保留にした: ' || (v ->> '$."ID"') || '(' || (v ->> '$."理由"') || ')') FROM (SELECT v FROM 保留の行 WHERE (v ->> '$."ID"') IN (SELECT id FROM 渡した) ORDER BY o, i)
  UNION ALL SELECT '書けない', json_object('理由', '{先} を書けない', '次', dir || ' に書けるかを確かめてから、もう一度実行する。') FROM 引;
-- ■ next.sql
-- 目的: next.mjs の 2 つの合否(追加する利用者の一覧の形と、突き合わせの比べた結果を記録するか)を決める
-- 入力: 材料(中身){段: '追加', 一覧: 配列か null(配列でない)} か {段: '比べた結果', 値}
-- 出す物: 段 '追加' は 残す(名前が空の字、0、false、null でない件の番号)。段 '比べた結果' は 記録(記録するか)
-- 名前に NUL の字があっても字が切れないように、値は JSON の書き方のまま比べる
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 事 AS SELECT 中身 AS d FROM ファイル WHERE 名前 = '材料';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '値', '足りない値: 追加する利用者の一覧。渡し方: --set 追加する利用者の一覧=<値> を付けて、もう一度実行する。', '', 2 FROM 事 WHERE d ->> '$."段"' = '追加' AND json_type(d, '$."一覧"') IS NOT 'array';
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '残す', (SELECT json_group_array(e.key ORDER BY e.key) FROM json_each(事.d, '$."一覧"') e WHERE 事.d -> e.fullkey NOT IN ('""', '0', 'false', 'null')) FROM 事 WHERE d ->> '$."段"' = '追加'
  -- 決まった語か、決まった語に添え書きが付いた値だけを記録する
  UNION ALL SELECT '記録', json(iif(d -> '$."値"' IN ('"同じ"', '"違う"', '"ない"') OR substr(d -> '$."値"', 1, 4) IN ('"同じ(', '"違う(') OR substr(d -> '$."値"', 1, 4) = '"ない(', 'true', 'false')) FROM 事 WHERE d ->> '$."段"' = '比べた結果';
-- ■ write-prep-decision-files.sql
-- 準備のファイルの決定の JSON の欄「中身」のファイル(cases/<工程>/ の下、lib/fixtures.ts、lib/services/ の下、lib/users.mjs、info/準備情報.json)を、今の中身と比べて書く。使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/write-prep-decision-files.sql 決定=<決定の JSON> フォルダ:=<e2e のフォルダ> 控え:=<この実行で書いたファイルの一覧の JSON> [yes:=1]
-- 2 つ以上の step が使う理由: 引数の違い
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW v AS SELECT (SELECT 値 FROM 値 WHERE 名前 = 'フォルダ') AS dir, (SELECT 値 FROM 値 WHERE 名前 = '控え') AS 控え, (SELECT 値 FROM 値 WHERE 名前 = '決定のパス') AS 決定, EXISTS(SELECT 1 FROM 値 WHERE 名前 = 'yes' AND 値 = '1') AS yes;
CREATE VIEW 中身の欄 AS SELECT json_type(中身, '$."中身"') AS t, json_extract(中身, '$."中身"') AS x, 中身 FROM ファイル WHERE 名前 = '決定';
CREATE VIEW ファイルの行 AS SELECT CAST(j.key AS TEXT) AS rel, j.type AS 型, j.value AS body, rtrim(dir, '/') || '/' || j.key AS 先 FROM v, 中身の欄 f, json_each(f.中身, '$."中身"') j WHERE f.t IN ('object', 'array')
  UNION ALL SELECT '0', 'text', x, rtrim(dir, '/') || '/0' FROM v, 中身の欄 WHERE t = 'text' AND x <> '';
-- このスキルが書いてよいのは、テストケースに結び付くファイル、テストデータの計画の行の fixture と関数を追加する部品、利用者の追加の仕方の違反を直す部品、準備情報だけ。ほかの部品は setting-up-e2e-test-harness が書く。英字の大小を区別して比べる
CREATE VIEW ほか AS SELECT group_concat(rel, '、') AS s FROM ファイルの行 WHERE rel NOT GLOB 'cases/*' AND rel NOT GLOB 'lib/services/*' AND rel NOT IN ('lib/fixtures.ts', 'lib/users.mjs', 'info/準備情報.json');
CREATE VIEW 比べた AS SELECT *, CASE WHEN NOT 在るか(先) THEN 'ない' WHEN 全文(先) IS NULL THEN '読めない' WHEN 型 = 'text' AND 全文(先) = body THEN '同じ' ELSE '違う' END AS s FROM ファイルの行;
CREATE VIEW 控えの行 AS SELECT j.value AS rel, j.type AS 型 FROM v, json_each(CASE WHEN json_type(読み解く(全文(控え))) = 'array' THEN 全文(控え) ELSE '[]' END) j;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', 'write-prep-decision-files.mjs の引数の形が違う', 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/まとめ.sql/write-prep-decision-files.sql" 決定="<準備のファイルの決定の JSON>" フォルダ:="<e2e のフォルダ>" 控え:="<この実行で書いたファイルの一覧の JSON>" [yes:=1] の形で実行し直す。', 2 FROM v WHERE 決定 IS NULL OR 決定 = '' OR ifnull(dir, '') = '' OR ifnull(控え, '') = '' OR EXISTS(SELECT 1 FROM 値 WHERE 名前 = '余り')
  UNION ALL SELECT 決定, 決定 || ' を読めない(' || e.値 || ')。', '準備のファイルの中身を決める step からやり直す。', 2 FROM v, 値 e WHERE e.名前 = '決定の誤り'
  UNION ALL SELECT '決定', '準備のファイルの決定の欄「中身」が、このスキルが書かないファイル ' || s || ' を持つ。', s || ' の違反は、setting-up-e2e-test-harness を実行し直して直してから、もう一度依頼する。', 2 FROM ほか WHERE s IS NOT NULL
  UNION ALL SELECT 'フォルダ', group_concat(先, '、') || ' を読めない。', (SELECT dir FROM v) || ' の読み取りの権限を確かめてから、もう一度依頼する。', 2 FROM 比べた WHERE s = '読めない' HAVING count(*) > 0
  UNION ALL SELECT 控え, 控え || ' が、この実行で書いたファイルのパスの配列の JSON でない。', 控え || ' を消してから、もう一度依頼する。', 2 FROM v WHERE 在るか(控え) AND (ifnull(json_type(読み解く(全文(控え))), '') <> 'array' OR EXISTS(SELECT 1 FROM 控えの行 WHERE 型 <> 'text' OR rel = '') OR (SELECT count(*) - count(DISTINCT rel) FROM 控えの行) > 0);
-- この実行の前からあり中身が違うファイルだけを、書く前に聞く
CREATE VIEW 聞く AS SELECT rel FROM 比べた, v WHERE s = '違う' AND NOT yes AND rel NOT IN (SELECT rel FROM 控えの行);
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '表示', json_group_array('上書き: ' || rel) FROM 聞く HAVING count(*) > 0
  UNION ALL SELECT '終了', '4' WHERE EXISTS(SELECT 1 FROM 聞く)
  UNION ALL SELECT '書く', (SELECT json_group_array(json_object('先', 先, '中身', CASE WHEN 型 = 'text' THEN body END, '控え', rel)) FROM 比べた WHERE s <> '同じ') WHERE NOT EXISTS(SELECT 1 FROM 聞く)
  UNION ALL SELECT '控え', json_quote(控え) FROM v
  UNION ALL SELECT '書けない', json_object('理由', '{先} を書けない。', '次', dir || ' に書けるかを確かめてから、もう一度依頼する。') FROM v
  UNION ALL SELECT '表示', json_array(json_object('compared', json((SELECT json_group_object(rel, s) FROM 比べた)), 'written', json((SELECT json_group_array(rel) FROM 比べた WHERE s <> '同じ')), 'notes', json('[]'))) WHERE NOT EXISTS(SELECT 1 FROM 聞く);
-- ■ write-record.sql
-- 目的: 実行者が一時フォルダに書いた記録の節 1 つを記録の形で確かめて、記録へ書く。工程を受け取るスキルは cases/<工程>/記録.json の欄「節」の末尾に追加し(末尾が同じ節なら書かない)、受け取らないスキルは info/記録.json を {工程: なし, 節: [節]} にする(同じ中身なら書かない)
-- 引数: node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/write-record.sql 節="<記録の節のパス>" フォルダ:="<e2e のフォルダ>" [工程:=<工程>]
-- 書くもの: 記録のファイル。標準出力に「同じ: <パス>」「違う: <パス>」「ない: <パス>」の 1 行
-- 終了コード: 0 は書いたか、同じで書かなかった。1 は節か今の記録が記録の形に合わない。2 は呼び出しの誤りか、読めないか書けない
-- 先に: まとめ.sql/記録の入力.sql
-- 先に: ../shared/まとめ.sql/記録.sql
DROP VIEW 問題;
DROP VIEW 出す物;
DROP TABLE 要る入力;
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 引 AS SELECT
  (SELECT 値 FROM 値 WHERE 名前 = '節のパス') AS 節のパス, (SELECT 値 FROM 値 WHERE 名前 = 'フォルダ') AS dir, (SELECT 値 FROM 値 WHERE 名前 = '工程') AS stage,
  ifnull((SELECT json_extract(読み解く(全文(s.値 || '/assets/共通のスクリプトの値.json')), '$."工程と元のJSONを受け取る"') FROM 値 s WHERE s.名前 = 'スキルのフォルダ'), 0) AS 工程あり;
CREATE VIEW 先の道 AS SELECT *, rtrim(dir, '/') || CASE WHEN 工程あり THEN '/cases/' || stage || '/記録.json' ELSE '/info/記録.json' END AS 先 FROM 引;
CREATE VIEW 今の AS SELECT *, 在るか(先) AS ある, 全文(先) AS t FROM 先の道;
CREATE VIEW 足す AS SELECT json(中身) AS s FROM ファイル WHERE 名前 = '節';
CREATE VIEW 状態 AS SELECT *, CASE WHEN NOT ある THEN 'ない' WHEN 工程あり THEN CASE WHEN (SELECT json(j.value) FROM json_each(t, '$."節"') j ORDER BY j.key DESC LIMIT 1) IS (SELECT s FROM 足す) THEN '同じ' ELSE '違う' END
    WHEN t = (SELECT 中身 FROM 書く中身) THEN '同じ' ELSE '違う' END AS 状 FROM 今の;
CREATE VIEW 書く中身 AS SELECT json_pretty(json_object('工程', 'なし', '節', json_array(json(s))), '  ') || char(10) AS 中身 FROM 足す;
-- 足す節の番号(確かめる記録の最後)。これより前の番号の外れは、今の記録のもの
CREATE VIEW 末 AS SELECT ifnull(json_array_length(中身, '$."節"'), 0) - 1 AS n FROM ファイル WHERE 名前 = '元';
CREATE VIEW 節の外れ AS SELECT CASE WHEN (SELECT 工程あり FROM 引) AND 文 GLOB '節[[]*' THEN substr(文, instr(文, '.') + 1) ELSE 文 END AS 文, s, a, b, c, e FROM 外れ, 末 WHERE s = n;
CREATE VIEW 前の外れ AS SELECT 文, s, a, b, c, e FROM 外れ, 末 WHERE s < n OR n < 0;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT 場所, 理由, 直し方, 終了 FROM (
  SELECT 1 AS o, '引数' AS 場所, 'write-record.mjs の引数が足りないか多い' AS 理由, CASE WHEN 工程あり THEN '"<記録の節のパス>" "<e2e のフォルダ>" <工程> を渡して、もう一度実行する。' ELSE '"<記録の節のファイルのパス>" "<e2e のフォルダ>" を渡して、もう一度実行する。' END AS 直し方, 2 AS 終了 FROM 引
    WHERE ifnull(節のパス, '') = '' OR ifnull(dir, '') = '' OR EXISTS(SELECT 1 FROM 値 WHERE 名前 = '余り') OR CASE WHEN 工程あり THEN ifnull(stage, '') = '' OR stage GLOB '.*' OR instr(stage, '/') OR instr(stage, '\') ELSE stage IS NOT NULL END
  UNION ALL SELECT 2, 節のパス, 節のパス || ' を JSON として読めない(' || e.値 || ')', CASE WHEN 工程あり THEN 'references/記録と準備の検査.md の章「記録の雛形」の形の節 1 つの JSON を一時フォルダに書いてから、もう一度実行する。' ELSE '記録の節の JSON を一時フォルダに書いてから、もう一度実行する。' END, 2 FROM 引, 値 e WHERE e.名前 = '節の誤り'
  UNION ALL SELECT 3, '節', (SELECT group_concat(CASE WHEN 工程あり THEN '記録の節の形の外: ' || 文 ELSE '記録の節が記録の形に合わない: ' || 文 || '。references/記録と準備の検査.md の章「記録の雛形」の形で書き直す。' END, char(10)) FROM (SELECT * FROM 節の外れ ORDER BY s, a, b, c, e)) || CASE WHEN 工程あり THEN char(10) || 'references/記録と準備の検査.md の章「記録の雛形」の形で節を書き直す。' ELSE '' END, NULL, 1 FROM 引 WHERE EXISTS(SELECT 1 FROM 節の外れ)
  UNION ALL SELECT 4, 先, 先 || ' を JSON として読めない', 先 || ' を直すか別の場所に写してから、もう一度依頼する。', 2 FROM 今の WHERE 工程あり AND ある AND ifnull(json_valid(t), 0) = 0
  UNION ALL SELECT 4, 先, 先 || ' を読めない', 先 || ' の読み取りの権限を確かめてから、もう一度依頼する。', 2 FROM 今の WHERE NOT 工程あり AND ある AND t IS NULL
  UNION ALL SELECT 5, 先, ifnull((SELECT group_concat('今の記録.json の形の外: ' || 文, char(10)) || char(10) FROM (SELECT * FROM 前の外れ ORDER BY s, a, b, c, e)), '') || 先 || ' が記録の形に合わない。' || 先 || ' を直すか別の場所に写してから、もう一度依頼する。', NULL, 1 FROM 今の
    WHERE 工程あり AND ある AND (EXISTS(SELECT 1 FROM 前の外れ) OR json_extract(t, '$."工程"') IS NOT stage OR (SELECT count(*) FROM json_each(t) WHERE key NOT IN ('工程', '節')) > 0)
  ) ORDER BY o;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', json_array(json_object('先', 先, '中身', CASE WHEN 工程あり THEN json_pretty(CASE WHEN ある THEN json_insert(t, '$."節"[#]', json((SELECT s FROM 足す))) ELSE json_object('工程', stage, '節', json_array(json((SELECT s FROM 足す)))) END, '  ') || char(10) ELSE (SELECT 中身 FROM 書く中身) END)) FROM 状態 WHERE 状 <> '同じ'
  UNION ALL SELECT '表示', json_array(状 || ': ' || 先) FROM 状態
  UNION ALL SELECT '書けない', json_object('理由', '{先} を書けない', '次', dir || '/ に書けるかを確かめてから、もう一度依頼する。') FROM 引;
-- ■ write-test-data-plan.sql
-- テストデータの計画の下書きを確かめて cases/<工程>/テストデータの計画.json に書く。使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/write-test-data-plan.sql --確かめ 下書き=../references/テストデータの計画.schema.json:../../共通/references/まとめ.sql/準備の3つのJSON.sql 下書き=<下書きの JSON> フォルダ:=<e2e> 工程:=<工程> 控え:=<書いたファイルの一覧> [yes:=1]
-- 2 つ以上の step が使う理由: 引数の違い
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW v AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '下書きのパス') AS draft, (SELECT 値 FROM 値 WHERE 名前 = 'フォルダ') AS dir, (SELECT 値 FROM 値 WHERE 名前 = '工程') AS 工程,
  (SELECT 値 FROM 値 WHERE 名前 = '控え') AS 控え, EXISTS(SELECT 1 FROM 値 WHERE 名前 = 'yes' AND 値 = '1') AS yes, (SELECT 値 FROM 値 WHERE 名前 = '下書きの整形') AS body;
CREATE VIEW 先 AS SELECT *, 'cases/' || 工程 || '/テストデータの計画.json' AS rel, rtrim(dir, '/') || '/cases/' || 工程 || '/テストデータの計画.json' AS 先 FROM v;
CREATE VIEW 比べた AS SELECT *, CASE WHEN NOT 在るか(先) THEN 'ない' WHEN 全文(先) IS NULL THEN '読めない' WHEN 全文(先) = body THEN '同じ' ELSE '違う' END AS s FROM 先;
CREATE VIEW 控えの行 AS SELECT j.value AS rel, j.type AS 型 FROM v, json_each(CASE WHEN json_type(読み解く(全文(控え))) = 'array' THEN 全文(控え) ELSE '[]' END) j;
CREATE VIEW 外れの行 AS SELECT CAST(j.key AS INTEGER) AS k, j.value AS 文 FROM ファイル f, json_each(f.中身) j WHERE f.名前 = '下書きの外れ';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', 'write-test-data-plan.mjs の引数の形が違う', 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/まとめ.sql/write-test-data-plan.sql" --確かめ 下書き=../references/テストデータの計画.schema.json:../references/まとめ.sql/準備の3つのJSON.sql 下書き="<下書きの JSON>" フォルダ:="<e2e のフォルダ>" 工程:=<工程> 控え:="<この実行で書いたファイルの一覧の JSON>" [yes:=1] の形で実行し直す。', 2 FROM v WHERE ifnull(draft, '') = '' OR ifnull(dir, '') = '' OR ifnull(工程, '') = '' OR ifnull(控え, '') = '' OR EXISTS(SELECT 1 FROM 値 WHERE 名前 = '余り')
  UNION ALL SELECT draft, draft || CASE WHEN 全文(draft) IS NULL THEN ' を読めない。' ELSE ' を JSON として読めない(' || e.値 || ')。' END, CASE WHEN 全文(draft) IS NULL THEN draft || ' があるかを確かめてから、もう一度実行する。' ELSE '決める step で、決まった形の JSON に書き直してから、もう一度実行する。' END, 2 FROM v, 値 e WHERE e.名前 = '下書きの誤り'
  UNION ALL SELECT draft, draft || ' が、テストデータの計画の決まった形でない(' || count(*) || ' 件。最初の外れ: ' || (SELECT 文 FROM 外れの行 ORDER BY k LIMIT 1) || ')。' || char(10) || group_concat(文, char(10) ORDER BY k), 'リファレンス「テストデータの計画と突き合わせの形」の章「テストデータの計画の形」に合わせて、下書きを書き直してから、もう一度実行する。', 2 FROM 外れの行, v HAVING count(*) > 0
  UNION ALL SELECT 先, 先 || ' を読めない。', 'そのファイルの読み取りの権限を確かめてから、もう一度依頼する。', 2 FROM 比べた WHERE s = '読めない'
  UNION ALL SELECT 控え, 控え || ' が、この実行で書いたファイルのパスの配列の JSON でない。', 控え || ' を消してから、もう一度依頼する。', 2 FROM v WHERE 在るか(控え) AND (ifnull(json_type(読み解く(全文(控え))), '') <> 'array' OR EXISTS(SELECT 1 FROM 控えの行 WHERE 型 <> 'text' OR rel = '') OR (SELECT count(*) - count(DISTINCT rel) FROM 控えの行) > 0);
-- この実行の前からあり中身が違うファイルだけを、上書きの前に聞く
CREATE VIEW 結果 AS SELECT *, CASE WHEN s = '同じ' THEN '同じ' WHEN s = '違う' AND NOT yes AND rel NOT IN (SELECT rel FROM 控えの行) THEN '上書き' ELSE '書いた' END AS 語 FROM 比べた;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '表示', json_array(語 || ': ' || rel) FROM 結果
  UNION ALL SELECT '終了', '4' FROM 結果 WHERE 語 = '上書き'
  UNION ALL SELECT '書く', json_array(json_object('先', 先, '中身', body, '控え', rel)) FROM 結果 WHERE 語 = '書いた'
  UNION ALL SELECT '控え', json_quote(控え) FROM v
  UNION ALL SELECT '書けない', json_object('理由', '{先} を書けない。', '次', dir || ' に書けるかを確かめてから、もう一度依頼する。') FROM v;
-- ■ 保留の入力.sql
-- 決まり/まとめ.sql/hold-rows.sql が、保留にした行を足した後の計画を、../共通/references/まとめ.sql/準備の3つのJSON.sql の入力「中身」にするために置く
CREATE VIEW 引 AS SELECT (SELECT 値 FROM 値 WHERE 名前 = 'フォルダ') AS dir, (SELECT 値 FROM 値 WHERE 名前 = '工程') AS stage, (SELECT 値 FROM 値 WHERE 名前 = '保留のパス') AS 一覧;
CREATE VIEW 計画の先 AS SELECT *, rtrim(dir, '/') || '/cases/' || stage || '/テストデータの計画.json' AS 先 FROM 引;
CREATE TABLE 計画 AS SELECT 読み解く(全文(先)) AS j FROM 計画の先;
CREATE TABLE 渡した行 AS SELECT x.key AS i, x.type, CASE WHEN x.type = 'object' THEN x.value END AS o FROM ファイル f, json_each(CASE WHEN json_type(f.中身) = 'array' THEN f.中身 ELSE '[]' END) x WHERE f.名前 = '保留';
CREATE VIEW 渡した AS SELECT i, CASE WHEN json_type(o, '$."ID"') = 'text' THEN o ->> '$."ID"' END AS id,
  CASE WHEN json_type(o, '$."理由"') = 'text' THEN trim(o ->> '$."理由"', char(32, 9, 10, 11, 12, 13, 160, 12288, 65279)) END AS 理由 FROM 渡した行;
-- 同じ ID は理由を置き換える。前からある行を残し、渡した行を(同じ ID は後の物)後ろに足す
CREATE TABLE 保留の行 AS
  SELECT 0 AS o, x.key AS i, x.value AS v FROM 計画, json_each(CASE WHEN json_type(j, '$."保留にした行"') = 'array' THEN j -> '$."保留にした行"' ELSE '[]' END) x
    WHERE NOT EXISTS (SELECT 1 FROM 渡した r WHERE r.id IS (x.value ->> '$."ID"'))
  UNION ALL SELECT 1, i, json_object('ID', id, '理由', 理由) FROM 渡した a WHERE NOT EXISTS (SELECT 1 FROM 渡した b WHERE b.id IS a.id AND b.i > a.i);
CREATE TABLE 後 AS SELECT json_set(CASE WHEN json_type(j) = 'object' THEN j ELSE '{}' END, '$."保留にした行"', json((SELECT json_group_array(json(v)) FROM (SELECT v FROM 保留の行 ORDER BY o, i)))) AS j FROM 計画;
INSERT INTO ファイル SELECT '中身', '', j FROM 後;
-- ■ 見本の失敗.sql
-- 目的: make-sample.mjs が流した build-preparation-info.mjs が失敗したかと、止まる文を決める
-- 入力: 実行=<{ 終了コード: 文(シグナルで終わったときは null の字), 出力: 標準出力と標準エラーをつないで前後の空白を除いた文 }>
-- 終了コード: 0 は成功した。2 は終了コードが 0 でない
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('実行');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '実行', 'build-preparation-info.mjs が終了コード ' || (中身 ->> '$."終了コード"') || ' で終わった(' || (中身 ->> '$."出力"') || ')。章「前提ツール」の eta と minisearch が入っているかを確かめてください。', '', 2
    FROM ファイル WHERE 名前 = '実行' AND 中身 ->> '$."終了コード"' <> '0';
