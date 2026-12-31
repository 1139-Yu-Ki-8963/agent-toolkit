-- undecided <テストケースの JSON> <突き合わせ>: テストケースが値か画面の URL を決めていない行は、種類に「値を決めていない」を持ち、根拠の合う提案の行を持つ。
-- 画面の URL、利用者、データのどれかを決めていない行は、試しのテストのファイルを持たない(試しは、この行の始まりに届かないため)
-- 値を決めていない行: 準備、手順、期待結果、前提条件の「画面:」のほかに仮-番号を持つ行。画面の URL を決めていない行: 始まりが undecided の行(仮-番号の画面、括弧のない画面、URL を持たない「なし(外部: …)」)
-- 先に: 前.sql
-- 先に: 表の形.sql
-- 後に: 後.sql
CREATE VIEW 確かめ AS SELECT 'undecided' AS 名, '上の行が挙げた ID の種類と提案の行を直し、試しのファイルがあれば消す' AS 直し方;
CREATE VIEW 道 AS SELECT i, v, json_array('ケース', '合わせ') ->> i AS 名前 FROM 引数 WHERE i < 2;
INSERT INTO 表の元(名前, 道, 見出し) SELECT x.value ->> 0, v, x.value ->> 2 FROM json_each('[["ケース",0,"-"],["合わせ",1,"-"],["提案",1,"テストケースの修正の提案"]]') x JOIN 引数 ON i = x.value ->> 1 WHERE (SELECT count(*) FROM 引数 WHERE ifnull(v, '') <> '' AND i < 2) = 2 ORDER BY x.key;
INSERT INTO 誤り SELECT 0, 'undecided <テストケースの JSON> <突き合わせ>。直し方: 記録と準備の検査.md の章「準備の検査のコマンドと戻る phase」のコマンドの形で実行し直す', 2 WHERE (SELECT count(*) FROM 引数 WHERE ifnull(v, '') <> '' AND i < 2) < 2;
INSERT INTO 誤り SELECT 1 + i, ifnull((中身 ->> '$."誤り"') || '。直し方: そのファイルを作るか、パスを直してから実行し直す(ファイルを作る step は、記録と準備の検査.md の章の表の「0 でないときに戻る phase」が決める)',
  v || ' に、見出し「-」の下の表がない。直し方: 記録と準備の検査.md の章「準備の検査のコマンドと戻る phase」のコマンドの形で実行し直す'), 2 FROM 道 JOIN ファイル USING (名前) WHERE 中身 -> '$."列"' IS NULL;
INSERT INTO 外れ SELECT '列「' || 列 || '」がない(見出し「(最初の表)」の表)' FROM (SELECT x.key AS k, x.value ->> 0 AS 表, x.value ->> 1 AS 列 FROM json_each('[["ケース","ID"],["ケース","前提条件"],["ケース","準備"],["ケース","手順"],["ケース","期待結果"],["合わせ","種類"],["合わせ","ID"]]') x)
  JOIN ファイル ON 名前 = 表 WHERE 中身 -> '$."列"' IS NOT NULL AND NOT EXISTS (SELECT 1 FROM json_each(中身, '$."列"') WHERE value = 列) ORDER BY k LIMIT 1;
CREATE VIEW 行 AS SELECT 名前, x.key AS k, x.value AS o, x.value ->> '$.ID' AS id FROM ファイル, json_each(中身, '$."行"') x WHERE 名前 IN ('ケース', '合わせ', '提案');
CREATE TABLE 組 AS SELECT c.k, c.id, c.o, c.o ->> '$."前提条件"' AS 前提, (SELECT 種 FROM 始まり s WHERE s.k = c.k) = 'undecided' AS 画面なし,
  (SELECT o ->> '$."種類"' FROM 行 m WHERE m.名前 = '合わせ' AND m.id = c.id ORDER BY m.k LIMIT 1) AS 種類 FROM 行 c WHERE c.名前 = 'ケース' AND NOT EXISTS (SELECT 1 FROM 外れ);
-- 仮-番号を持つ欄。前提条件は、「画面: 〜。」を除いて見る
CREATE TABLE 欄 AS SELECT k, x.key AS n, x.value AS 列 FROM 組, json_each('["準備","手順","期待結果"]') x WHERE regexp('仮-\d+', o ->> ('$."' || x.value || '"'))
  UNION ALL SELECT k, 3, '前提条件' FROM 組 WHERE regexp('仮-\d+', replace(前提, ifnull(全部の語('画面: [^。]+。', 前提) ->> 0, ''), ''))
  UNION ALL SELECT k, 4, '前提条件の「画面:」' FROM 組 WHERE 画面なし;
CREATE VIEW 見 AS SELECT *, instr('、' || 種類 || '、', '、値を決めていない、') > 0 AS 種類あり, EXISTS (SELECT 1 FROM 欄 r WHERE r.k = 組.k AND n < 4) AS 値なし FROM 組;
CREATE VIEW 根拠 AS SELECT id, o ->> '$."根拠"' AS v FROM 行 WHERE 名前 = '提案';
INSERT INTO 外れ SELECT 文 FROM (
  SELECT k, 0 AS n, id || ': 列「' || (SELECT group_concat(列, '」「' ORDER BY n) FROM 欄 r WHERE r.k = 見.k) || '」に、テストケースが決めていない値か画面の URL があり、種類が「値を決めていない」を持たない' AS 文 FROM 見 WHERE 種類 IS NOT NULL AND NOT 種類あり AND (値なし OR 画面なし)
  UNION ALL SELECT k, 1, id || ': テストケースが値を決めていない行で、表「テストケースの修正の提案」に、根拠が「テストケースが値を決めていない」で始まるこの ID の行がない' FROM 見
    WHERE 種類 IS NOT NULL AND (値なし OR (種類あり AND NOT 画面なし)) AND NOT EXISTS (SELECT 1 FROM 根拠 p WHERE p.id = 見.id AND instr(v, 'テストケースが値を決めていない') = 1)
  UNION ALL SELECT k, 2, id || ': 前提条件の「画面:」の URL をテストケースが決めていない行で、表「テストケースの修正の提案」に、根拠が「テストケースが画面の URL を決めていない」で始まるこの ID の行がない' FROM 見
    WHERE 種類 IS NOT NULL AND 画面なし AND NOT EXISTS (SELECT 1 FROM 根拠 p WHERE p.id = 見.id AND instr(v, 'テストケースが画面の URL を決めていない') = 1)
) ORDER BY k, n;
-- 試しのファイル。持ち主がこの工程のものだけを見る。work/.e2e/try-files/ の持ち主は、名前「試し-<工程>-<ID>」か、旧い名前のときは、中のテスト名「試し <工程>-<ID>」が 1 つの工程だけを指すときの工程
CREATE VIEW 工程の AS SELECT j ->> '$."工程"' AS 工程 FROM 表の元 WHERE 名前 = 'ケース';
CREATE VIEW 試しの名 AS SELECT o * 100000 + x.key AS n, o, d || '/' || x.value AS 道, 全部の語('^試し-(.+)\.e2e\.[a-z]+$', x.value) ->> 0 AS 残 FROM (SELECT 0 AS o, 'cases/' || 工程 AS d FROM 工程の UNION ALL SELECT 1, 'work/.e2e/try-files') q, json_each(一覧(d, 0)) x WHERE regexp('^試し-[^/]+\.e2e\.[a-z]+$', x.value) AND ファイルか(d || '/' || x.value);
CREATE VIEW 試し AS SELECT n, 道, iif(o = 1 AND 名の工程 IS NOT NULL, substr(残, 4), 残) AS id FROM (SELECT *, 全部の語('^(単体|結合|総合)-.+$', 残) ->> 0 AS 名の工程 FROM 試しの名) q
  WHERE o = 0 OR ifnull(名の工程, (SELECT iif(count(*) = 1, max(s.value), NULL) FROM json_each('["単体","結合","総合"]') s WHERE EXISTS (SELECT 1 FROM json_each(全部の語('[''"`]試し ' || s.value || '-([^\s''"`()]+)', ifnull(全文(道), ''))) m WHERE m.value = 残))) = (SELECT 工程 FROM 工程の);
INSERT INTO 外れ SELECT c.id || ': ' || 理由 || 'に、試しのテストのファイル ' || t.道 || ' がある(試しを書かず、修正の提案だけにする)' FROM (
  SELECT k, id, CASE WHEN 画面なし THEN '前提条件の「画面:」の URL をテストケースが決めていない行'
    WHEN regexp('仮-\d+', ifnull(全部の語('だれ: ([^。]+)。', 前提) ->> 0, '')) OR regexp('データ: .*仮-\d+.*。\s*$', 前提) THEN '前提条件の「だれ:」の呼び名か「データ:」が仮-番号を持つ行(テストケースが利用者かデータを決めていない行)' END AS 理由 FROM 組) c
  JOIN 試し t ON t.id = c.id WHERE 理由 IS NOT NULL ORDER BY c.k, t.n;
