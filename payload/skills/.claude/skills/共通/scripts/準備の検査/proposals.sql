-- proposals <突き合わせ> <前の突き合わせの写し> <テストケースの JSON>: 表「テストケースの修正の提案」の承認が、空(未承認)か、前の写しの同じ ID、元の文、直す案の行と同じ「する」か「しない」である
-- 前の写しで承認を持つ行は、今の表に同じ組と同じ承認で残る。元の文か直す案が変わったときは「承認が外れた提案」として知らせる。前の写しは、突き合わせがまだないときも prepare-e2e-folder が作るので、ないときは違反
-- 元の JSON で片づいた提案: 元の文が、元の JSON の同じ ID の行にないか、画面の URL が決まった提案。前の行なら消えてよく、知らせるだけ。今の表に承認を持ったまま残れば違反(承認が「する」の行が残ると、テストを実行する step が中止し続けるため)
-- 先に: 前.sql
-- 先に: 表の形.sql
-- 後に: 後.sql
CREATE VIEW 確かめ AS SELECT 'proposals' AS 名, '上の行が挙げた ID の行の承認、元の文、直す案を、前の写しの同じ行に合わせて戻す' AS 直し方;
CREATE VIEW 道 AS SELECT i, v, json_array('今', '前', 'ケース') ->> i AS 名前, json_array('テストケースの修正の提案', '', '-') ->> i AS 見出し, json_array(1, 3, 2) ->> i AS 順 FROM 引数 WHERE i < 3;
INSERT INTO 表の元(名前, 道, 見出し) SELECT 名前, v, iif(i = 2, '-', 'テストケースの修正の提案') FROM 道 WHERE (SELECT count(*) FROM 引数 WHERE ifnull(v, '') <> '' AND i < 3) = 3 AND (i <> 1 OR 在るか(v)) ORDER BY i;
INSERT INTO ファイル SELECT 名前, v, '{"写しがない":true}' FROM 道 WHERE i = 1 AND ifnull(v, '') <> '' AND NOT 在るか(v);
INSERT INTO 誤り SELECT 0, 'proposals <突き合わせ> <前の突き合わせの写し> <テストケースの JSON>。直し方: 記録と準備の検査.md の章「準備の検査のコマンドと戻る phase」のコマンドの形で実行し直す', 2 WHERE (SELECT count(*) FROM 引数 WHERE ifnull(v, '') <> '' AND i < 3) < 3;
INSERT INTO 誤り SELECT 順, ifnull((中身 ->> '$."誤り"') || '。直し方: そのファイルを作るか、パスを直してから実行し直す(ファイルを作る step は、記録と準備の検査.md の章の表の「0 でないときに戻る phase」が決める)',
  v || ' に、見出し「' || 見出し || '」の下の表がない。直し方: 記録と準備の検査.md の章「準備の検査のコマンドと戻る phase」のコマンドの形で実行し直す'), 2 FROM 道 JOIN ファイル USING (名前) WHERE 中身 -> '$."列"' IS NULL AND (名前 <> '前' OR 中身 -> '$."誤り"' IS NOT NULL);
-- 提案の行ごとの、元の JSON の同じ ID の行の字と、画面の URL が決まったか。画面の名前は URL を決めても変わらず、元の文が行に残り続けるので、名前でなく URL で見分ける
CREATE TABLE 元の行 AS SELECT r.k, r.id, r.字, s.種, s.前提, s.手順, s.準備 FROM 元の字 r JOIN 始まり s USING (名前, k) WHERE r.名前 = 'ケース' ORDER BY r.k;
CREATE TABLE 提案の行 AS SELECT p.名前, p.k, p.o, m.字 AS 元の行, 種, 前提, 手順, 準備, o ->> '$."元の文"' AS 文, o ->> '$."根拠"' AS 根拠 FROM (SELECT f.名前, x.key AS k, x.value AS o FROM ファイル f, json_each(中身, '$."行"') x WHERE f.名前 IN ('今', '前')) p
  LEFT JOIN 元の行 m ON m.k = (SELECT min(k) FROM 元の行 q WHERE q.id = p.o ->> '$.ID');
CREATE VIEW 決まった画面 AS SELECT 名前, k, CASE WHEN 元の行 IS NULL OR 文 = '' OR instr(根拠, 'テストケースが画面の URL を決めていない') <> 1 THEN 0
    WHEN 種 = 'external' THEN NOT EXISTS (SELECT 1 FROM (SELECT value FROM json_each(全部の語('「([^」]*)」', 手順)) UNION ALL SELECT value FROM json_each(全部の語('URL: ([^。]*)。', 準備))) WHERE regexp('仮-\d+|<決める値', value))
    WHEN 種 = 'url' AND regexp('^テストケースが画面の URL を決めていない[(（]外部[::]', 根拠) THEN NOT regexp('仮-\d+|<決める値', ifnull(全部の語('画面: ([^。]+)。', 前提) ->> 0, ''))
    WHEN instr(元の行, '画面: ' || 文 || '(') = 0 THEN 0
    ELSE (SELECT regexp('^(https?:\/\/|\/)', 刈る(中)) AND NOT regexp('仮-\d+|<決める値', 中) FROM (SELECT 分ける(substr(元の行, instr(元の行, '画面: ' || 文 || '(') + length('画面: ' || 文 || '(')), '\)') ->> 0 AS 中)) END AS 決 FROM 提案の行;
-- 元の文の「<パスワードの字>」は、字のまま書いたパスワードを写さずに置き換えた字なので、空でない字の並びに当てる
CREATE TABLE 行 AS SELECT 名前, k, o ->> '$.ID' AS id, json_array(o ->> '$.ID', o ->> '$."元の文"', o ->> '$."直す案"') AS 組, o ->> '$."承認"' AS 承認,
  元の行 IS NULL OR 決 OR NOT regexp(replace(逃がす(o ->> '$."元の文"'), '<パスワードの字>', '.+?'), 元の行) AS 片づいた
  FROM 提案の行 JOIN 決まった画面 USING (名前, k);
CREATE VIEW 今 AS SELECT * FROM 行 WHERE 名前 = '今';
CREATE VIEW 前 AS SELECT * FROM 行 WHERE 名前 = '前';
INSERT INTO 外れ SELECT id || ': 承認が「' || 承認 || '」で、元の文が ' || (SELECT v FROM 道 WHERE 名前 = 'ケース') || ' の同じ ID の行にないか、画面の URL が決まった(元の JSON で片づいた提案は、今の突き合わせから消す)' FROM 今 WHERE 承認 <> '' AND 片づいた ORDER BY k;
INSERT INTO 外れ SELECT v || CASE WHEN 中身 ->> '$."写しがない"' THEN ': 前の突き合わせの写しがない(作業のフォルダを書く step の e2eを動かす.mjs prepare-e2e-folder が、突き合わせの写しか、見出しと列の行だけの写しを作る)'
  ELSE ': 見出し「テストケースの修正の提案」の下に、列 ID、元の文、直す案、承認の表がない' END FROM 道 JOIN ファイル USING (名前) WHERE 名前 = '前' AND 中身 -> '$."列"' IS NULL;
-- 前の写しと比べる
CREATE TABLE 比べ AS SELECT 中身 -> '$."列"' IS NOT NULL AS 可 FROM ファイル WHERE 名前 = '前';
INSERT INTO 外れ SELECT id || ': 承認が「' || 承認 || '」で、' || CASE WHEN 承認 NOT IN ('する', 'しない') THEN '「する」か「しない」か未承認でない' WHEN 前の IS NULL THEN '前の突き合わせに ID、元の文、直す案が同じ行がない(このスキルが追加する行の承認は 未承認 にする)' ELSE '前の突き合わせの同じ行の承認「' || 前の || '」と違う' END
  FROM (SELECT *, (SELECT 承認 FROM 前 p WHERE p.組 = 今.組 ORDER BY p.k LIMIT 1) AS 前の FROM 今) WHERE (SELECT 可 FROM 比べ) AND 承認 <> '' AND (承認 NOT IN ('する', 'しない') OR 前の IS NOT 承認) ORDER BY k;
CREATE TABLE 消えた AS SELECT *, 今の IS NULL AND 片づいた AS 済, 今の IS NULL AND EXISTS (SELECT 1 FROM 今 t WHERE t.id = q.id) AS 変 FROM (SELECT *, (SELECT 承認 FROM 今 t WHERE t.組 = 前.組 ORDER BY t.k LIMIT 1) AS 今の FROM 前) q WHERE 承認 <> '' AND 今の IS NOT 承認 ORDER BY k;
INSERT INTO 注記 SELECT CASE WHEN 済 THEN '元の JSON で片づいた提案: ' ELSE '承認が外れた提案: ' END || id || '(前の承認「' || 承認 || '」。' || CASE WHEN 済 THEN '元の文が元の JSON の同じ ID の行にないか、画面の URL が決まった' ELSE '元の文か直す案が変わった' END || ')' FROM 消えた WHERE 済 OR 変 ORDER BY k;
INSERT INTO 外れ SELECT id || ': 前の突き合わせの承認「' || 承認 || '」の行が、' || iif(今の IS NULL, '消されて', '承認を 未承認 か別の値にして') || '、今の突き合わせに残っていない' FROM 消えた WHERE NOT (済 OR 変) ORDER BY k;
