-- 判定者に渡す指示文を書き(step:=指示文)、判定者の答えを候補ごとに数えて決まった候補の一覧を書く。2 人の答えが割れた候補は、3 人目の指示文を書き、3 人目の答えがあれば多数で決める
-- 使い方(指示文): node ../共通/scripts/shared/書き出す.mjs 決まり/settle-judgement.sql --形 候補=../references/ずれの候補の一覧.schema.json:2 --事実 alignment-list.mjs step:=指示文 tmp:=<一時> 候補=<一時>/ずれの候補の一覧.json
-- 使い方(確定): node ../共通/scripts/shared/書き出す.mjs 決まり/settle-judgement.sql --形 候補=…:2 --確かめ 答1=../references/判定者の答え.schema.json:決まり/形だけ.sql --確かめ 答2=(同じ) --確かめ 答3=(同じ) --事実 alignment-list.mjs tmp:=<一時> 候補=… 答1=<一時>/判定者の答え-1.json 答2=…-2.json 答3=…-3.json
-- 終了: 0 は決まり(指摘が 1 件以上)か指示文を書いた。6 は答えが割れ、3 人目の答えがない。7 は決まり、指摘が 0 件。1 は答えの番号が合わない。2 は呼び出しの誤りか、読めないファイル
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 指示(yes) AS SELECT EXISTS (SELECT 1 FROM 値 WHERE 名前 = 'step' AND 値 = '指示文');
CREATE VIEW 一時(d) AS SELECT 値 FROM 値 WHERE 名前 = 'tmp' AND 値 <> '';
CREATE VIEW 候(k, 番, c) AS SELECT CAST(j.key AS INTEGER), j.value ->> '番号', j.value FROM ファイル f, json_each(f.中身, '$.候補') j WHERE f.名前 = '候補';
CREATE VIEW 塊(番, 文) AS SELECT j.value ->> '番号', j.value ->> '文' FROM ファイル f, json_each(f.中身) j WHERE f.名前 = '塊';
CREATE VIEW 答(n, i, 番, 答, 理由) AS
  SELECT CAST(substr(f.名前, 2) AS INTEGER), CAST(j.key AS INTEGER), j.value ->> '番号', j.value ->> '答え', j.value ->> '理由'
  FROM ファイル f, json_each(f.中身, '$.判定') j
  WHERE f.名前 IN ('答1', '答2', '答3') AND NOT EXISTS (SELECT 1 FROM ファイル x, json_each(x.中身) WHERE x.名前 = f.名前 || 'の外れ');
CREATE VIEW 割れ(k, 番) AS SELECT c.k, c.番 FROM 候 c
  WHERE (SELECT 答 FROM 答 WHERE n = 1 AND 答.番 = c.番) IS NOT (SELECT 答 FROM 答 WHERE n = 2 AND 答.番 = c.番);
-- 3 人目の答えは、割れた候補があり、ファイルがあるときだけ読む
CREATE VIEW 三(yes) AS SELECT EXISTS (SELECT 1 FROM 割れ) AND EXISTS (SELECT 1 FROM 値 WHERE 名前 = '答3のパス' AND ファイルか(値));
CREATE VIEW 読む(n) AS SELECT 1 WHERE NOT (SELECT yes FROM 指示) UNION ALL SELECT 2 WHERE NOT (SELECT yes FROM 指示) UNION ALL SELECT 3 WHERE NOT (SELECT yes FROM 指示) AND (SELECT yes FROM 三);
CREATE VIEW 聞く(n, k, 番) AS SELECT 読む.n, 候.k, 候.番 FROM 読む, 候 WHERE 読む.n < 3 UNION ALL SELECT 3, k, 番 FROM 割れ WHERE (SELECT yes FROM 三);
CREATE VIEW 違う番(n, 組, i, 文) AS
  SELECT n, 0, k, '番号 ' || 番 || ' の答えが 1 件でない' FROM 聞く q WHERE (SELECT COUNT(*) FROM 答 a WHERE a.n = q.n AND a.番 = q.番) <> 1
  UNION ALL SELECT n, 1, i, '番号 ' || 番 || ' は、判定する候補にない' FROM 答 a WHERE a.n IN (SELECT n FROM 読む) AND NOT EXISTS (SELECT 1 FROM 聞く q WHERE q.n = a.n AND q.番 = a.番);
CREATE VIEW 本文(t) AS SELECT substr(b, 1, instr(b, '````') - 1) FROM (
  SELECT substr(a, instr(a, '````text' || char(10)) + 9) AS b FROM (
    SELECT substr(t, instr(t, '## 委任の指示文')) AS a FROM (SELECT 全文(値 || '/references/整列の判定.md') AS t FROM 値 WHERE 名前 = 'スキルのフォルダ') WHERE instr(t, '## 委任の指示文') > 0)
  WHERE instr(a, '````text' || char(10)) > 0) WHERE instr(b, '````') > 1;
CREATE VIEW 外(n, 順, 理由, 直し方, 終了) AS
  SELECT 0, 0, '引数が、settle-judgement の使い方に合わない', 'もう一度依頼する。一時フォルダのファイルは、スキルが作り直す', 2
    WHERE EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り' OR (名前 = 'step' AND 値 <> '指示文') OR (名前 NOT GLOB '*[^-A-Za-z0-9_]*' AND 名前 NOT IN ('step', 'tmp')))
       OR NOT EXISTS (SELECT 1 FROM 一時) OR NOT EXISTS (SELECT 1 FROM ファイル WHERE 名前 = '候補')
       OR (NOT (SELECT yes FROM 指示) AND (SELECT COUNT(*) FROM 値 WHERE 名前 IN ('答1のパス', '答2のパス', '答3のパス')) <> 3)
  UNION ALL SELECT n, 1, p.値 || ' を JSON として読めない(' || e.値 || ')', '判定者の返り値を取り直すために、もう一度依頼する', 2
    FROM 読む JOIN 値 e ON e.名前 = '答' || n || 'の誤り' JOIN 値 p ON p.名前 = '答' || n || 'のパス'
  UNION ALL SELECT n, 2, p.値 || ' が、形のファイル 判定者の答え.schema.json に合わない(' || (SELECT group_concat(value, '、' ORDER BY key) FROM json_each(f.中身) WHERE key < 3) || ')', '判定者の返り値を取り直すために、もう一度依頼する', 2
    FROM 読む JOIN ファイル f ON f.名前 = '答' || n || 'の外れ' JOIN 値 p ON p.名前 = '答' || n || 'のパス' WHERE json_array_length(f.中身) > 0
  UNION ALL SELECT n, 3, '判定者の答え-' || n || '.json の番号が合わない(' || group_concat(文, '、' ORDER BY 組, i) || ')', '判定者の返り値を取り直すために、もう一度依頼する', 1
    FROM 違う番 GROUP BY n
  UNION ALL SELECT 4, 0, 'references/整列の判定.md に、委任の指示文がない', 'スキルを入れ直してから、もう一度依頼する', 2
    WHERE ((SELECT yes FROM 指示) OR (EXISTS (SELECT 1 FROM 割れ) AND NOT (SELECT yes FROM 三))) AND NOT EXISTS (SELECT 1 FROM 本文);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '判定', 理由, 直し方, 終了 FROM 外 ORDER BY n, 順;
CREATE VIEW 対象(k, 番) AS SELECT k, 番 FROM 候 WHERE (SELECT yes FROM 指示) UNION ALL SELECT k, 番 FROM 割れ WHERE NOT (SELECT yes FROM 指示);
CREATE VIEW 指示文(t) AS SELECT substr(t, 1, instr(t, '<候補の一覧>') - 1)
    || COALESCE((SELECT group_concat(塊.文, char(10) ORDER BY 対象.k) FROM 対象 JOIN 塊 ON 塊.番 = 対象.番), '')
    || substr(t, instr(t, '<候補の一覧>') + length('<候補の一覧>')) FROM 本文;
CREATE VIEW 票(k, 番, 答) AS SELECT c.k, c.番, a.答 FROM 候 c JOIN 答 a ON a.番 = c.番 AND (a.n < 3 OR (SELECT yes FROM 三));
CREATE VIEW 決(k, 番, 指紋, 答) AS SELECT k, 番, c ->> '指紋', COALESCE(
  (SELECT 答 FROM 票 WHERE 票.番 = 候.番 AND 答 = 'はい' GROUP BY 答 HAVING COUNT(*) >= 2),
  (SELECT 答 FROM 票 WHERE 票.番 = 候.番 AND 答 = 'いいえ' GROUP BY 答 HAVING COUNT(*) >= 2), '決まらない') FROM 候;
CREATE VIEW 指摘(a) AS SELECT json_group_array(番 ORDER BY k) FROM 決 WHERE 答 = 'はい';
CREATE VIEW 人(a) AS SELECT json_group_array(番 ORDER BY k) FROM 決 WHERE 答 = '決まらない';
CREATE VIEW 外れた(a) AS SELECT json_group_array(json_object('番号', 番, '指紋', 指紋, '理由',
  (SELECT 理由 FROM 答 WHERE 答.番 = 決.番 AND 答.答 = 'いいえ' AND (n < 3 OR (SELECT yes FROM 三)) ORDER BY n LIMIT 1)) ORDER BY k) FROM 決 WHERE 答 = 'いいえ';
CREATE VIEW 並び(j) AS SELECT json_object(
  '指摘', COALESCE((SELECT group_concat(value, '、' ORDER BY key) FROM json_each((SELECT a FROM 指摘))), 'なし'),
  '人', COALESCE((SELECT group_concat(value, '、' ORDER BY key) FROM json_each((SELECT a FROM 人))), 'なし'),
  '外', COALESCE((SELECT group_concat(value ->> '番号', '、' ORDER BY key) FROM json_each((SELECT a FROM 外れた))), 'なし'));
CREATE VIEW 場(m) AS SELECT CASE WHEN (SELECT yes FROM 指示) THEN '指示' WHEN EXISTS (SELECT 1 FROM 割れ) AND NOT (SELECT yes FROM 三) THEN '割れ' ELSE '決定' END;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', json_array(json_object('先', (SELECT d FROM 一時) || '/判定者の指示文.md', '中身', (SELECT t FROM 指示文))) FROM 場 WHERE m = '指示'
  UNION ALL SELECT '書く', json_array(json_object('先', (SELECT d FROM 一時) || '/割れた候補の指示文.md', '中身', (SELECT t FROM 指示文))) FROM 場 WHERE m = '割れ'
  UNION ALL SELECT '書く', json_array(json_object('先', (SELECT d FROM 一時) || '/決まった候補の一覧.json', '形', '../references/決まった候補の一覧.schema.json',
      'json', json_object('指摘', json((SELECT a FROM 指摘)), '人が決める件', json((SELECT a FROM 人)), '対象外', json((SELECT a FROM 外れた))))) FROM 場 WHERE m = '決定'
  UNION ALL SELECT '書けない', json_object('理由', '{先} を書けない。', '次', '理由の行が指すファイルかフォルダを読み書きできるかを確かめてから、もう一度依頼する')
  UNION ALL SELECT '表示', json_array('答えが割れた候補: ' || (SELECT group_concat(番, '、' ORDER BY k) FROM 割れ)) FROM 場 WHERE m = '割れ'
  UNION ALL SELECT '表示', json_array('指摘: ' || (j ->> '指摘') || '。人が決める件: ' || (j ->> '人') || '。ずれでない: ' || (j ->> '外')) FROM 並び, 場 WHERE m = '決定'
  UNION ALL SELECT '終了', 6 FROM 場 WHERE m = '割れ'
  UNION ALL SELECT '終了', 7 FROM 場 WHERE m = '決定' AND json_array_length((SELECT a FROM 指摘)) + json_array_length((SELECT a FROM 人)) = 0;
