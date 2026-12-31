-- DESIGN.md の下書きの組み立てを止めるかを決める。build-design-md.mjs の build が、ファイル「事実」に、その位置でわかる事実だけを渡し、問題の 1 件目で止まる。渡さない事実の行は、問題にしない。字は、NUL と片方だけのサロゲートを私用領域の字に替えた物を受け取る
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('事実');
CREATE TABLE 事 AS SELECT
  中身 ->> '$."形の字"' AS 形, 中身 ->> '$."形は字"' AS 形は字, 中身 ->> '$."今の形"' AS 今の形,
  中身 ->> '$."記録のsha"' AS 記録のsha, 中身 ->> '$."今のsha"' AS 今のsha,
  中身 ->> '$."雛形を使う"' AS 雛形を使う, 中身 ->> '$."雛形を読めた"' AS 雛形を読めた,
  中身 ->> '$."規則"' AS 規則, 中身 ->> '$."由来"' AS 由来,
  中身 ->> '$."雛形の行がある"' AS 雛形の行がある, 中身 ->> '$."雛形の場所"' AS 雛形の場所, 中身 ->> '$."雛形の版"' AS 雛形の版,
  中身 ->> '$."作り直し"' AS 作り直し,
  中身 ->> '$."一覧"' AS 一覧, 中身 ->> '$."一覧の終了"' AS 一覧の終了, 中身 -> '$."一覧の外れ"' AS 一覧の外れ
FROM ファイル WHERE 名前 = '事実';
-- 順は、2 つ以上に当たる入力で、先の確かめの文で止まるための順
-- 雛形の一覧が形に合わないときの文。場所は、呼ぶ側が投げる Error の文で、理由は、それを包んだ止まる文
CREATE VIEW 一覧の文 AS SELECT 一覧 || ' が、形のファイルと合わない(' || ifnull((SELECT group_concat(value, '。' ORDER BY key) FROM json_each(一覧の外れ) WHERE key < 5), '') || ')。' AS 文 FROM 事 WHERE 一覧の終了 <> 0;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
SELECT 場所, 理由, 直し方, 終了 FROM (
  SELECT 0 AS 順, 文 AS 場所, '雛形の一覧 ../共通/assets/雛形の一覧.json を読めない(' || 文 || ')。' AS 理由, 'スキルを入れ直してから、もう一度依頼する。' AS 直し方, 2 AS 終了 FROM 一覧の文
  UNION ALL SELECT 1, 'DESIGN.md' AS 場所, 'DESIGN.md の形が、決定の記録を書いたときの「' || 形 || '」から「' || 今の形 || '」に変わっている。' AS 理由, 作り直し AS 直し方, 1 AS 終了
    FROM 事 WHERE 今の形 IS NOT NULL AND (NOT 形は字 OR 形 IS NOT 今の形)
  -- 記録の sha256 が字でないときは、NULL を受け取り、違うとする
  UNION ALL SELECT 2, 'DESIGN.md', '決定の記録を書いたあとに、DESIGN.md が変わっている(読んだ DESIGN.md の sha256 が今の DESIGN.md と違う)。', 作り直し, 1
    FROM 事 WHERE 今のsha IS NOT NULL AND 記録のsha IS NOT 'なし' AND 記録のsha IS NOT 今のsha
  UNION ALL SELECT 3, '雛形', '決定の記録が雛形を使うとしているのに、雛形をスキルの references/ から読めない。', 'スキルを入れ直してから、もう一度依頼する。', 2
    FROM 事 WHERE 雛形を使う AND NOT 雛形を読めた
  -- 規則は、番号が既にある規則と重なるものだけを受け取る
  UNION ALL SELECT 4, '規則', '規則 ' || 規則 || ' の番号が、既にある DESIGN.md の規則と重なっている(番号の由来が「新規」)。', 作り直し, 1
    FROM 事 WHERE 由来 GLOB '新規*'
  UNION ALL SELECT 5, '雛形', '雛形の一覧 ../共通/assets/雛形の一覧.json に、決定の記録の雛形(場所 ' || 雛形の場所 || '、version ' || 雛形の版 || ')の行がない。', 'スキルを入れ直すか、generating-design-decision-record を流して決定の記録を作り直してから、もう一度依頼する。', 2
    FROM 事 WHERE NOT 雛形の行がある
) ORDER BY 順;
