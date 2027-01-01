-- このフォルダの決まりを 1 本にまとめた物。行「-- ■ 名前.sql」から次の「-- ■」の前までが、道「まとめ.sql/名前.sql」の指す決まりになる
-- ■ 語の項目.sql
-- 目的: AI が決めた語の項目が、変更の内容のすべての語とすべての例文を持ち、今の辞書にある項目だけを置き換え、形態素の形を例文か使い方から取っているかを確かめる
-- 使い方: <作業フォルダ>で node "<SKILL.md があるフォルダ>/../共通/scripts/shared/確かめる.mjs" まとめ.sql/語の項目.sql --形 三つ の形 語=<語の項目.json> 変更=<変更の内容.json> 形一覧=<番号と形の一覧.json>。辞書は <変更の内容の 設定のフォルダ>/ai-words-dict.json を読む
-- 終了: 0 は合う。1 は形か中身の外れ。2 は引数の不足。5 はファイルがないか読めない。6 は「決まらない」がある
-- 案内: {"名": ["語", "形一覧"], "ない": "一時フォルダに書けるかを確かめてから、もう一度実行する"}
-- 案内: {"名": ["変更"], "ない": "スキルを最初から実行し直す"}
CREATE TABLE 要る入力(名前 TEXT, 理由 TEXT, 直し方 TEXT);
INSERT INTO 要る入力 VALUES ('語', '引数が足りないか、語の項目.json がない', '一時フォルダに書けるかを確かめてから、もう一度実行する'), ('変更', '引数が足りないか、変更の内容.json がない', 'スキルを最初から実行し直す'), ('形一覧', '引数が足りないか、番号と形の一覧.json がない', '一時フォルダに書けるかを確かめてから、もう一度実行する');
CREATE TABLE d AS SELECT 中身 j FROM ファイル WHERE 名前 = '語';
CREATE TABLE c AS SELECT 中身 j FROM ファイル WHERE 名前 = '変更';
CREATE TABLE 形 AS SELECT e.value v FROM ファイル f, json_each(f.中身, '$.例文の形') e WHERE f.名前 = '形一覧';
CREATE TABLE 辞p AS SELECT つなぐ(解く(j ->> '$."設定のフォルダ"'), 'ai-words-dict.json') p FROM c;
CREATE TABLE 辞 AS SELECT p, 在るか(p) 在る, CASE WHEN 在るか(p) THEN 読み解く(全文(p)) END j FROM 辞p;
CREATE TABLE 辞誤 AS SELECT p FROM 辞 WHERE 在る AND (j IS NULL OR (j <> 'null' AND (ifnull(json_type(j, '$.entries'), '') <> 'array' OR EXISTS (SELECT 1 FROM json_each(CASE WHEN json_type(j, '$.entries') = 'array' THEN j -> '$.entries' ELSE '[]' END) x WHERE x.type NOT IN ('object', 'array')))));
CREATE TABLE 項 AS SELECT e.key + 1 n, e.value v FROM 辞, json_each(CASE WHEN json_type(辞.j, '$.entries') = 'array' AND NOT EXISTS (SELECT 1 FROM 辞誤) THEN 辞.j -> '$.entries' ELSE '[]' END) e;
CREATE TABLE 頼 AS SELECT e.key + 1 n, e.value v FROM c, json_each(c.j, '$."追加と変更"') e;
CREATE TABLE 組 AS SELECT e.key k, e.value ->> '$."変更の番号"' n, e.value v FROM d, json_each(d.j, '$."項目の組"') e;
CREATE TABLE 置 AS SELECT e.key k, e.value ->> '$."変更の番号"' n, e.value ->> '$."今の項目の番号"' 今 FROM d, json_each(d.j, '$."置き換え"') e;
CREATE TABLE 外れ(a INTEGER, b INTEGER, c INTEGER, 理由 TEXT, 直し方 TEXT);
INSERT INTO 外れ SELECT 1, n, 0, '変更の番号 ' || n || '(' || (v ->> '$."語"') || ')の組が ' || (SELECT count(*) FROM 組 WHERE 組.n = 頼.n) || ' 件ある', '1 件にする' FROM 頼 WHERE (SELECT count(*) FROM 組 WHERE 組.n = 頼.n) <> 1;
INSERT INTO 外れ SELECT 2, k, 0, '置き換えの変更の番号 ' || n || ' の組がない', '同じ番号の組を加えるか、置き換えから除く' FROM 置 WHERE n NOT IN (SELECT n FROM 組);
-- 組ごと。fixed は、今の辞書の項目を直す番号のときの項目の番号(なければ 0)
CREATE TABLE 組情 AS SELECT 組.k, 組.n, 組.v, (SELECT v FROM 頼 WHERE 頼.n = 組.n) 頼v, ifnull((SELECT 項.n FROM 項 WHERE 項.n = 組.n - (SELECT count(*) FROM 頼)), 0) fixed, 組.n > (SELECT count(*) FROM 頼) 直し,
  ifnull((SELECT group_concat(今, ',' ORDER BY 置.k) FROM 置 WHERE 置.n = 組.n), '') 置字 FROM 組;
INSERT INTO 外れ SELECT 3, k, 1, '変更の番号 ' || n || ' の組 の番号が、変更の内容にも今の辞書にもない', '形態素の一覧の番号を書く' FROM 組情 WHERE 頼v IS NULL AND fixed = 0;
INSERT INTO 外れ SELECT 3, k, 2, '変更の番号 ' || n || ' の組 の置き換えが、今の項目の番号 ' || fixed || ' の 1 件でない', '置き換えに、変更の番号 ' || n || ' と今の項目の番号 ' || fixed || ' の組を 1 件書く' FROM 組情 WHERE (頼v IS NOT NULL OR fixed > 0) AND 直し AND 置字 <> CAST(fixed AS TEXT);
CREATE TABLE 見 AS SELECT * FROM 組情 WHERE (頼v IS NOT NULL OR fixed > 0) AND NOT (直し AND 置字 <> CAST(fixed AS TEXT));
CREATE TABLE 使 AS SELECT 見.k, 見.n gn, 置.k j, 置.今 m, 見.頼v FROM 見 JOIN 置 ON 置.n = 見.n;
INSERT INTO 外れ SELECT 3, k, 1000 + j * 3, '変更の番号 ' || gn || ' の組 の置き換える項目 ' || m || ' が、今の辞書にない', '形態素の一覧の「今の項目の番号」を書く' FROM 使 WHERE m NOT IN (SELECT n FROM 項);
INSERT INTO 外れ SELECT 3, k, 1001 + j * 3, '変更の番号 ' || gn || ' の組 の置き換える項目 ' || m || ' の語が「' || (頼v ->> '$."語"') || '」でない', '同じ語の項目の番号を書く' FROM 使 JOIN 項 ON 項.n = 使.m WHERE 頼v IS NOT NULL AND (項.v ->> '$.word') IS NOT (頼v ->> '$."語"');
INSERT INTO 外れ SELECT 3, k, 1002 + j * 3, '変更の番号 ' || gn || ' の組 の置き換える項目 ' || m || ' を、別の組も持つ', '1 つの組だけに書く' FROM 使 a WHERE EXISTS (SELECT 1 FROM 使 b WHERE b.m = a.m AND (b.k < a.k OR (b.k = a.k AND b.j < a.j)));
-- 例文の集まりを比べる。元は、変更の内容の例文か、置き換える先頭の今の項目の例文
CREATE TABLE 元 AS SELECT 見.k, f.欄, e.key i, e.value s FROM 見, (SELECT 'flagged' 欄, '当てる例文' 頼欄 UNION ALL SELECT 'allowed', '当てない例文') f,
  json_each(CASE WHEN 見.頼v IS NOT NULL THEN ifnull(見.頼v -> ('$."' || f.頼欄 || '"'), '[]') ELSE ifnull((SELECT 項.v -> ('$.' || f.欄) FROM 置, 項 WHERE 置.n = 見.n AND 項.n = 置.今 ORDER BY 置.k LIMIT 1), '[]') END) e;
CREATE TABLE 書 AS SELECT 見.k, f.欄, x.key * 100000 + e.key i, e.value s FROM 見, (SELECT 'flagged' 欄 UNION ALL SELECT 'allowed') f, json_each(見.v, '$."項目"') x, json_each(x.value, '$.' || f.欄) e;
INSERT INTO 外れ SELECT 3, 元.k, 100000000 + (元.欄 = 'allowed') * 10000000 + i, '変更の番号 ' || 見.n || ' の組 の ' || 欄 || ' に「' || s || '」がない', 'どれかの項目の ' || 欄 || ' に加える' FROM 元 JOIN 見 ON 見.k = 元.k WHERE NOT EXISTS (SELECT 1 FROM 書 WHERE 書.k = 元.k AND 書.欄 = 元.欄 AND 書.s = 元.s);
INSERT INTO 外れ SELECT 3, 書.k, 100000000 + (書.欄 = 'allowed') * 10000000 + 5000000 + i, '変更の番号 ' || 見.n || ' の組 の ' || 欄 || ' の「' || s || '」が、元の例文にない', '元の例文を 1 字も変えずに書く' FROM 書 JOIN 見 ON 見.k = 書.k WHERE NOT EXISTS (SELECT 1 FROM 元 WHERE 元.k = 書.k AND 元.欄 = 書.欄 AND 元.s = 書.s);
-- 形態素の形は、例文の形態素か、同じ語の今の項目の形か、使い方の文にあるもの
CREATE TABLE 同 AS SELECT 見.k, 項.n, 項.v FROM 見, 項 WHERE CASE WHEN 見.頼v IS NOT NULL THEN (項.v ->> '$.word') = (見.頼v ->> '$."語"') ELSE 項.n = 見.fixed END;
CREATE TABLE 形書 AS SELECT 見.k, x.key * 1000000 + t.key * 1000 + (s.key = 'basic_form') * 500 + ifnull(a.key, 0) o, a.value f FROM 見, json_each(見.v, '$."項目"') x, json_each(x.value, '$.tokens') t, json_each(t.value) s,
  json_each(CASE WHEN s.type = 'array' THEN s.value ELSE json_array(s.value) END) a WHERE s.key IN ('surface_form', 'basic_form');
CREATE TABLE 形知 AS SELECT 同.k, a.value f FROM 同, json_each(CASE WHEN json_type(同.v, '$.tokens') = 'array' THEN 同.v -> '$.tokens' ELSE '[]' END) t, json_each(CASE WHEN t.type = 'object' THEN t.value ELSE '{}' END) s,
  json_each(CASE WHEN s.type = 'array' THEN s.value ELSE json_array(s.value) END) a WHERE s.key IN ('surface_form', 'basic_form');
CREATE TABLE 文 AS SELECT 見.k, ifnull(見.頼v ->> '$."使い方"', '') || ifnull((SELECT char(10) || group_concat(ifnull(v ->> '$.usage', ''), char(10) ORDER BY n) FROM 同 WHERE 同.k = 見.k), '') t FROM 見;
INSERT INTO 外れ SELECT 3, k, 200000000 + min(o), '変更の番号 ' || 見n || ' の組 の tokens の「' || f || '」が、例文の形態素にも使い方にもない', '形態素の一覧にある形か、使い方が挙げる語を書く' FROM (SELECT 形書.*, 見.n 見n FROM 形書 JOIN 見 USING (k)) q
  WHERE f NOT IN (SELECT v FROM 形) AND NOT EXISTS (SELECT 1 FROM 形知 WHERE 形知.k = q.k AND 形知.f = q.f) GROUP BY k, f;
INSERT INTO 外れ SELECT 3, 見.k, 300000000 + x.key, '変更の番号 ' || 見.n || ' の組 の ' || (x.key + 1) || ' 件目の tokens が、_skippable でない条件を持たない', '語に当てる条件を加える' FROM 見, json_each(見.v, '$."項目"') x
  WHERE NOT EXISTS (SELECT 1 FROM json_each(x.value, '$.tokens') t WHERE ifnull(t.value ->> '$._skippable', 0) = 0);
CREATE TABLE 決まらず AS SELECT group_concat((e.value ->> '$."語"') || ': ' || (e.value ->> '$."理由"'), ' / ' ORDER BY e.key) s FROM d, json_each(d.j, '$."決まらない"') e;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 終了 FROM (
  SELECT '辞書' 場所, p || ' が、項目の配列 entries を持つ JSON でない' 理由, '辞書のファイルを、entries の配列を持つ形に直してから、もう一度実行する' 直し方, 5 終了, 0 a, 0 b, 0 c FROM 辞誤
  UNION ALL SELECT '決まらない', '語の項目が決まらない(' || s || ')', '挙がった語の使い方と例文を書き加えてから、もう一度依頼する', 6, 0, 0, 0 FROM 決まらず WHERE s IS NOT NULL AND NOT EXISTS (SELECT 1 FROM 辞誤)
  UNION ALL SELECT '語の項目', 理由, 直し方, 1, a, b, c FROM 外れ WHERE NOT EXISTS (SELECT 1 FROM 辞誤) AND (SELECT s FROM 決まらず) IS NULL
) ORDER BY a, b, c;
