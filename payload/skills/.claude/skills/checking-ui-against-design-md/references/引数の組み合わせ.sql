-- resolve-inputs.mjs の引数の組み合わせ、--temp のフォルダを空にしてよいか、結果のフォルダ、前の回の指摘の一覧、DESIGN.md の有無を確かめる。入力「引数」は、読み取った引数。入力「一時」は {dir: 絶対パス, 残す: [消してはいけない絶対パス]}。入力「道」は {種: 結果のフォルダ|前の回の指摘の一覧|DESIGN.md, 調べる: 有無を見る絶対パス(なければ null), 道: 文に出すパス, 作る先: DESIGN.md を作る先}。どれか 1 つだけを渡す。先頭の 1 件が止まる理由になる
-- 2 つ以上の step が使う理由: 引数の違い
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 引数 AS SELECT 中身 AS j, 中身 ->> '$.end' AS 終わり, 中身 ->> '$.afterFix' AS 直後, json_array_length(中身, '$.fixed') AS 直した数 FROM ファイル WHERE 名前 = '引数';
-- 依頼の文から決める値を、引数でも受けると、どちらに従うかが決まらないので、一緒に使わせない
CREATE VIEW 一緒 AS SELECT group_concat(名, '、' ORDER BY 順) AS 名 FROM (
  SELECT 1 AS 順, '--end' AS 名, 終わり IS NOT NULL AS 使う, j FROM 引数 UNION ALL SELECT 2, '--fixed', 直した数 > 0, j FROM 引数 UNION ALL SELECT 3, '--fixed-none', j ->> '$.fixedNone', j FROM 引数
  UNION ALL SELECT 4, '--recheck', j ->> '$.recheck', j FROM 引数 UNION ALL SELECT 5, '--entry', j ->> '$.entry', j FROM 引数 UNION ALL SELECT 6, '--after-fix', 直後, j FROM 引数) WHERE 使う AND j ->> '$.requestFile' IS NOT NULL;
-- 名前の頭は、step 2-2 が mktemp で作る一時フォルダの名前の頭。ほかのフォルダを空にしないために、名前で見分ける
CREATE VIEW 一時 AS SELECT 中身 ->> '$.dir' AS dir, 中身 -> '$.残す' AS 残す, 'checking-ui-against-design-md-' AS 頭 FROM ファイル WHERE 名前 = '一時';
CREATE VIEW 中 AS SELECT dir, k.value AS 物 FROM 一時, json_each(残す) k WHERE k.value = dir OR substr(k.value, 1, length(dir) + 1) = dir || '/' ORDER BY k.key LIMIT 1;
CREATE VIEW 有無 AS SELECT 中身 ->> '$.種' AS 種, 在るか(中身 ->> '$.調べる') AS 在る, 中身 ->> '$.道' AS 道, 中身 ->> '$.作る先' AS 作る先 FROM ファイル WHERE 名前 = '道';
CREATE VIEW 外れ(順, 理由, 直し方) AS
  SELECT 0, '依頼の文のファイル ' || (中身 ->> '$.道') || ' が空', 中身 ->> '$.直し方' FROM ファイル WHERE 名前 = '依頼の文' AND 空か(中身 ->> '$.文')
  UNION ALL
  SELECT 1, '--request-file は、' || 名 || ' と一緒には使えない', 名 || ' を外すか、--request-file を外して、もう一度実行する。' FROM 一緒 WHERE 名 IS NOT NULL
  UNION ALL SELECT 2, '--end の値 ' || 終わり || ' が「報告まで」か「修正まで」でない', '--end に「報告まで」か「修正まで」を渡して、もう一度実行する。' FROM 引数 WHERE 終わり NOT IN ('報告まで', '修正まで')
  UNION ALL SELECT 3, '--after-fix は、--fixed を付けたときだけ使える', '--fixed に直したファイルを付けるか、--after-fix を外して、もう一度実行する。' FROM 引数 WHERE 直後 AND 直した数 = 0
  UNION ALL SELECT 4, '--after-fix は、--end と一緒には使えない', '--after-fix か --end のどちらかを外して、もう一度実行する。' FROM 引数 WHERE 直後 AND 終わり IS NOT NULL
  UNION ALL SELECT 5, '--temp のフォルダ ' || dir || ' の名前が ' || 頭 || ' で始まらない', NULL FROM 一時 WHERE substr(名前(dir), 1, length(頭)) <> 頭
  -- リンクは、名前が合っていても、指す先が一時フォルダと限らないので、受けない
  UNION ALL SELECT 6, '--temp のフォルダ ' || dir || ' がない', NULL FROM 一時 WHERE リンクか(dir) OR NOT フォルダか(dir)
  UNION ALL SELECT 7, '--temp のフォルダ ' || dir || ' の中に、突き合わせに使う ' || 物 || ' がある', NULL FROM 中
  UNION ALL SELECT 8, '結果のフォルダ ' || 道 || ' が既にある', '別の結果のフォルダを書くか、1 分おいてから、もう一度依頼する。' FROM 有無 WHERE 種 = '結果のフォルダ' AND 在る
  UNION ALL SELECT 9, '前の回の指摘の一覧がない(' || 道 || ')', '前の回の結果のフォルダを書いて、もう一度依頼する。' FROM 有無 WHERE 種 = '前の回の指摘の一覧' AND NOT 在る
  UNION ALL SELECT 10, 'DESIGN.md ' || 道 || ' がない', 'generating-design-decision-record で、画面の見た目の現状調査結果とルールの文書から決定の記録を決め、そのあとに generating-design-md-and-system-html で ' || 作る先 || ' を作ってから、もう一度依頼する。' FROM 有無 WHERE 種 = 'DESIGN.md' AND NOT 在る;
-- 順 8 からは、呼び出しの誤りでなく中止なので、終了コードは 1
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT NULL, 理由, ifnull(直し方, 'step 2-2 で作った一時フォルダのパスを --temp に渡して、もう一度実行する。'), iif(順 < 8, 2, 1) FROM 外れ ORDER BY 順;
