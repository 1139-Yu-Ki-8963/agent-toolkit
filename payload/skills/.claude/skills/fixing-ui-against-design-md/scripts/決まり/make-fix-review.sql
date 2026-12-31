-- 目的: make-fix-review.mjs が止まる条件と、理由の文、次にすること、終了コードを決める
-- 入力「材料」: 欄を 1 つだけ持つ JSON。欄の名前が調べる場面で、下の問題の行が 1 場面ずつ読む。NUL と片方だけのサロゲートは、呼ぶ側が私用領域の字に替えて渡し、戻す
-- 終了コード: 1 は査読の回が上限を超えた。2 はほかの止まり。127 は形の確かめを動かせない。5 は「書く」のファイルが 0 件(呼ぶ側は、理由の文だけを標準出力に出す)。場所は、理由の行の前に出す行(ないときは NULL)
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 材 AS SELECT 中身 AS j FROM ファイル WHERE 名前 = '材料';
-- 形の外れの行。if と then を持つ形の「must match "then" schema」の行は、直す場所を指さないので除き、同じ行は 1 つにする(除いて 0 行になるときは、除く前の行)
CREATE TABLE 全行 AS SELECT e.key AS i, e.value AS 文 FROM 材, json_each(材.j, '$."形"."外れ".lines') e;
CREATE TABLE 絞った行 AS SELECT min(i) AS i, 文 FROM 全行 WHERE NOT regexp('must match "(?:then|else)" schema', 文) GROUP BY 文;
CREATE VIEW 外れ行 AS SELECT i, 文 FROM 絞った行 UNION ALL SELECT i, 文 FROM 全行 WHERE NOT EXISTS (SELECT 1 FROM 絞った行);
-- 指示文の雛形の空欄の名前と、埋める値の名前
CREATE TABLE 雛形の名 AS SELECT e.key AS i, e.value AS 名 FROM 材, json_each(材.j, '$."空欄"."雛形"') e;
CREATE TABLE 値の名 AS SELECT e.key AS i, e.value AS 名 FROM 材, json_each(材.j, '$."空欄"."値"') e;
CREATE VIEW 合わない AS SELECT
  (SELECT group_concat(名, '、' ORDER BY i) FROM 雛形の名 WHERE 名 NOT IN (SELECT 名 FROM 値の名)) AS 値なし,
  (SELECT group_concat(名, '、' ORDER BY i) FROM 値の名 WHERE 名 NOT IN (SELECT 名 FROM 雛形の名)) AS 空欄なし;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT NULL, 'make-fix-review.mjs の引数が、一時フォルダのパス 1 つでない。', 'node "<SKILL.md があるフォルダ>/scripts/make-fix-review.mjs" "<一時フォルダのパス>" の形で、もう一度実行する。', 2
    FROM 材 WHERE j ->> '$."引数"."数"' <> 1 OR j ->> '$."引数"."空"' = 1
  UNION ALL SELECT NULL, (j ->> '$."消せない"') || ' を消せない。', '一時フォルダに書けるかを確かめてから、もう一度返事をする。', 2 FROM 材 WHERE j ->> '$."消せない"' IS NOT NULL
  UNION ALL SELECT NULL, (j ->> '$."読めない字"."道"') || ' を読めない。', 'step 3-2 から、もう一度返事をする。', 2 FROM 材 WHERE j -> '$."読めない字"' IS NOT NULL
  -- 形を確かめて読む JSON。読めない、JSON でない、形を確かめられない、形に合わない
  UNION ALL SELECT NULL, (j ->> '$."読めない"."道"') || ' がない。', j ->> '$."読めない"."次"', 2 FROM 材 WHERE j ->> '$."読めない"."符号"' = 'ENOENT'
  UNION ALL SELECT NULL, (j ->> '$."読めない"."道"') || ' を読めない(' || (j ->> '$."読めない"."符号"') || ')。', (j ->> '$."読めない"."道"') || ' の権限と、ファイルであることを確かめてから、もう一度返事をする。', 2
    FROM 材 WHERE j ->> '$."読めない"."符号"' <> 'ENOENT'
  UNION ALL SELECT NULL, (j ->> '$."壊れ"."道"') || ' を JSON として読めない(' || (分ける(j ->> '$."壊れ"."誤り"', char(10)) ->> 0) || ')。', j ->> '$."壊れ"."次"', 2 FROM 材 WHERE j -> '$."壊れ"' IS NOT NULL
  UNION ALL SELECT (SELECT group_concat(文, char(10) ORDER BY i) FROM 全行), (j ->> '$."形"."道"') || ' の形の確かめを実行できない。', '理由の行が示す原因を除いてから、もう一度返事をする。', 127
    FROM 材 WHERE j ->> '$."形"."外れ".code' = 2
  UNION ALL SELECT (SELECT group_concat(文, char(10) ORDER BY i) FROM 外れ行),
      (j ->> '$."形"."道"') || ' の中身が、形のファイル ' || (j ->> '$."形"."名"') || '.schema.json に合わない(' || (SELECT count(*) FROM 外れ行) || ' 件。' || (SELECT 文 FROM 外れ行 ORDER BY i LIMIT 1) || ')。',
      j ->> '$."形"."次"', 2
    FROM 材 WHERE j ->> '$."形"."外れ".code' NOT IN (0, 2) AND EXISTS (SELECT 1 FROM 外れ行)
  -- 査読の回と、材料を作る途中
  UNION ALL SELECT NULL, '書くファイルが 0 件なので、査読の材料を作らない', '', 5 FROM 材 WHERE j ->> '$."書くファイル"' = 0
  UNION ALL SELECT NULL, '直しの査読を ' || (j ->> '$."回"."上限"') || ' 回行っても、査読に合格する直しにならない(画面のファイルは書き換えていない。最後の回に問題が挙がった指摘の番号: '
      || coalesce((SELECT group_concat(value, '、' ORDER BY key) FROM json_each(材.j, '$."回"."番号"')), 'なし') || ')。',
      '理由の行の番号の指摘を直さない番号にして、もう一度返事をする。番号が「なし」のときは、そのままもう一度返事をする。', 1
    FROM 材 WHERE j ->> '$."回"."番"' > j ->> '$."回"."上限"'
  UNION ALL SELECT NULL, (j ->> '$."書けない"') || ' を書けない。', '一時フォルダに書けるかを確かめてから、もう一度返事をする。', 2 FROM 材 WHERE j ->> '$."書けない"' IS NOT NULL
  UNION ALL SELECT NULL, '直しの組か画面のファイルを読めない。', 'step 3-2 から、もう一度返事をする。', 2 FROM 材 WHERE j -> '$."組を読めない"' IS NOT NULL
  UNION ALL SELECT NULL, (j ->> '$."写せない"') || ' を読めないか、一時フォルダに写せない。', 'ファイルの権限と、一時フォルダに書けるかを確かめてから、もう一度返事をする。', 2 FROM 材 WHERE j ->> '$."写せない"' IS NOT NULL
  -- written が false でも、「書く」の組があれば、当てたあとの中身が今と同じだったので、当てられたとする
  UNION ALL SELECT NULL, (j ->> '$."当て"."画面"') || ' に ' || (j ->> '$."当て"."組"') || ' の直しを当てられない(apply-fixes.js の終了コード ' || coalesce(j ->> '$."当て"."終了"', 'null') || ')。', 'step 3-2 から、もう一度返事をする。', 2
    FROM 材 WHERE j -> '$."当て"' IS NOT NULL AND (j ->> '$."当て"."終了"' IS NOT 0 OR j ->> '$."当て"."出力"' IS NOT 1
      OR (j ->> '$."当て"."書いた"' IS NOT 1 AND NOT EXISTS (SELECT 1 FROM json_each(材.j, '$."当て"."状態"') WHERE value = '書く')))
  -- 番号の順で、最初に欠ける指摘を 1 件だけ出す
  UNION ALL SELECT * FROM (SELECT NULL,
      CASE WHEN e.value ->> '$."あり"' = 0 THEN '選んだ指摘の中身.json に、直しの組の番号 ' || (e.value ->> '$."番号"') || ' の指摘がない。'
        ELSE '指摘 ' || (e.value ->> '$."番号"') || ' の案 ' || (e.value ->> '$."案"') || ' の文が、選んだ指摘の中身.json にない。' END,
      'step 3-2 から、もう一度返事をする。', 2
    FROM 材, json_each(材.j, '$."指摘"') e
    -- 案の文がないまま材料にすると、削除の変更に読めるので、止める
    WHERE e.value ->> '$."あり"' = 0 OR e.value ->> '$."型"' <> 'string' ORDER BY e.key LIMIT 1)
  UNION ALL SELECT NULL, (j ->> '$."設計の道"."一覧"') || ' を読めないか、DESIGN.md のパスがない。', 'checking-ui-against-design-md で突き合わせ、指摘の一覧のフォルダを確かめてから、もう一度依頼する。', 2
    FROM 材 WHERE j ->> '$."設計の道"."ある"' = 0
  UNION ALL SELECT NULL, 'DESIGN.md(' || (j ->> '$."設計を読めない"') || ')を読めない。', 'DESIGN.md の場所と権限を確かめてから、もう一度返事をする。', 2 FROM 材 WHERE j ->> '$."設計を読めない"' IS NOT NULL
  -- 写しを作る間に画面のファイルか直しの組が変わると、写しと違う中身の値を材料に書くので、止める
  UNION ALL SELECT NULL, '査読の材料を作る間に、直しの組か画面のファイルが変わった。', 'step 3-2 から、もう一度返事をする。', 2 FROM 材 WHERE j ->> '$."直し"."後"' <> j ->> '$."直し"."前"'
  UNION ALL SELECT NULL, '査読の指示文を作れない(' || (分ける(j ->> '$."指示文の誤り"', char(10)) ->> 0) || ')。', 'スキルのフォルダの references/直しの査読.md を確かめてから、もう一度返事をする。', 2
    FROM 材 WHERE j ->> '$."指示文の誤り"' IS NOT NULL
  -- 指示文の雛形の形。呼ぶ側は、理由の文を例外にする
  UNION ALL SELECT NULL, (j ->> '$."章"."道"') || ' に「## ' || (j ->> '$."章"."名"') || '」の章がない', '', 2 FROM 材 WHERE j ->> '$."章"."ある"' = 0
  UNION ALL SELECT NULL, (j ->> '$."囲み"."道"') || ' の「' || (j ->> '$."囲み"."名"') || '」の章に、text のコードブロックがない', '', 2 FROM 材 WHERE j ->> '$."囲み"."ある"' = 0
  UNION ALL SELECT NULL, (j ->> '$."空欄"."道"') || ' の「' || (j ->> '$."空欄"."名"') || '」の章の空欄が、埋める値と合わない(値のない空欄: ' || coalesce(nullif(値なし, ''), 'なし') || '。空欄のない値: ' || coalesce(nullif(空欄なし, ''), 'なし') || ')', '', 2
    FROM 材, 合わない WHERE j -> '$."空欄"' IS NOT NULL AND (値なし IS NOT NULL OR 空欄なし IS NOT NULL);
