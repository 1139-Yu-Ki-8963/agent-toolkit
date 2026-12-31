-- 決定の記録と画面の見た目の現状調査結果が、あるか、古い形でないか、項目の並び、番号が中身から作る番号と同じか、番号が指す先にあるか、引用がそのファイルのその行にあるかを確かめ、止める理由の文を決める。形は、この決まりの前に、共通の確かめが形のファイルで確かめる
-- 使い方: find-inputs.mjs の judgeInputs が、値として段(shape は形と引用の番号、links はつながり、all は両方)、プロジェクト、形の道、区切り(OS のパスの区切り。渡さないときは /)、決め直す・調べ直す・測り直す(次にすることの文)を渡して 3 回動かす
--   1 回目: 調査(最も新しい結果のフォルダとファイル)と古い形(古い形のときの理由と次にすること)。挙がらないときだけ先へ進む
--   2 回目: 決定の記録(前の版の欄を読み替えた中身)、画面の見た目の現状調査結果、引用の番号の外れ、引用の外れ。共通の確かめが、先に形を確かめる
--   3 回目: 挙がった(2 回目の問題の行)。出す物「そろえた」(形の外れの行の場所と直し方を整えた行)と「止める」を返す
-- 番号の作り方は content-id.mjs の頭の注釈「番号の決まり」、指す先は ../共通/references/DESIGN.mdの決定の記録.つながり.json と同じにする
--   read-decisions.mjs の parseDecisions は、段 本文 と、本文({読めた, 型})を渡し、出す物「本文」(値と部品を空にする理由の配列。{文} は読めなかった誤りの文の入る所)を使う
CREATE TABLE 要る入力 AS SELECT value 名前 FROM json_each('["段","プロジェクト","形の道","決め直す","調べ直す","測り直す"]');
CREATE VIEW 渡 AS SELECT max(値) FILTER (WHERE 名前 = '段') 段, max(値) FILTER (WHERE 名前 = 'プロジェクト') p, max(値) FILTER (WHERE 名前 = '形の道') 形, max(値) FILTER (WHERE 名前 = '決め直す') 決め, max(値) FILTER (WHERE 名前 = '調べ直す') 調べ,
    replace(道(max(値) FILTER (WHERE 名前 = 'プロジェクト'), 'DESIGN.mdの決定の記録.json'), ifnull(max(値) FILTER (WHERE 名前 = '区切り'), '/'), '/') 記録 FROM 値;
-- 読む前: 決定の記録と、最も新しい画面の見た目の現状調査結果.json があり、古い形でない
CREATE TABLE 前 AS SELECT 理由, 次 FROM (
  SELECT 1 o, '決定の記録 ' || 記録 || ' がない。' 理由, 決め 次 FROM 渡 WHERE EXISTS (SELECT 1 FROM ファイル WHERE 名前 = '調査') AND NOT 在るか(道(p, 'DESIGN.mdの決定の記録.json'))
  UNION ALL SELECT 2, CASE WHEN 中身 ->> '最新' IS NULL THEN '画面の見た目の現状調査結果のフォルダ ' || (中身 ->> 'フォルダ') || ' の下にフォルダがない。' ELSE '最も新しい画面の見た目の現状調査結果のフォルダ ' || (中身 ->> '最新') || ' に 画面の見た目の現状調査結果.json がない。' END, 調べ FROM ファイル, 渡 WHERE 名前 = '調査' AND 中身 ->> 'ファイル' IS NULL
  UNION ALL SELECT 3, 中身 ->> 'reason', 中身 ->> 'next' FROM ファイル WHERE 名前 = '古い形' AND json_type(中身) = 'object'
  ORDER BY o LIMIT 1);
CREATE TABLE 決定 AS SELECT k.value 種, e.key i, '/' || k.value || '/' || e.key 道, e.value v FROM ファイル, json_each('["値","部品","画面に出た部品の見た目"]') k, json_each(中身, '$.' || k.value) e WHERE 名前 = '決定の記録';
CREATE TABLE 作り AS SELECT i, b.key k, 道 || '/作り/' || b.key || '/部品の内容の番号' 道, b.value v FROM 決定, json_each(v, '$.作り') b WHERE 種 = '部品';
CREATE TABLE 先 AS SELECT '/値/*/内容の番号' 欄, NULL 使, e.value ->> '内容の番号' 番 FROM ファイル, json_each(中身, '$.値') c, json_each(c.value) e WHERE 名前 = '画面の見た目の現状調査結果'
  UNION ALL SELECT '/' || k.value || '/*/内容の番号', NULL, e.value ->> '内容の番号' FROM ファイル, json_each('["部品のまとまり","部品"]') k, json_each(中身, '$.' || k.value) e WHERE 名前 = '画面の見た目の現状調査結果'
  UNION ALL SELECT '/画面の測定/画面に出た部品/*/見た目の種類/*/内容の番号', u.value ->> '使いみち', e.value ->> '内容の番号' FROM ファイル, json_each(中身, '$.画面の測定.画面に出た部品') u, json_each(u.value, '$.見た目の種類') e WHERE 名前 = '画面の見た目の現状調査結果';
CREATE TABLE 指す番号 AS SELECT 道 || '/値の内容の番号' 道, '/値/*/内容の番号' 欄, NULL 使, v ->> '値の内容の番号' 番 FROM 決定 WHERE 種 = '値'
  UNION ALL SELECT 道 || '/まとまりの内容の番号', '/部品のまとまり/*/内容の番号', NULL, v ->> 'まとまりの内容の番号' FROM 決定 WHERE 種 = '部品'
  UNION ALL SELECT 道, '/部品/*/内容の番号', NULL, v ->> '部品の内容の番号' FROM 作り
  UNION ALL SELECT 道 || '/見た目の番号', '/画面の測定/画面に出た部品/*/見た目の種類/*/内容の番号', v ->> '使いみち', v ->> '見た目の番号' FROM 決定 WHERE 種 = '画面に出た部品の見た目';
CREATE TABLE 作る番号 AS SELECT 道, v ->> '部品の内容の番号' 今, '作りのタグと種類の属性とクラス' 材料, 'p-' || substr(sha256(刈る(NFC(v ->> 'タグ')) || char(10) || 刈る(NFC(ifnull(v ->> '種類の属性', ''))) || char(10) || ifnull((SELECT group_concat(c, ' ' ORDER BY c) FROM (SELECT DISTINCT 刈る(NFC(value)) c FROM json_each(v, '$.クラス'))), '')), 1, 16) 番 FROM 作り
  UNION ALL SELECT 道 || '/見た目の番号', v ->> '見た目の番号', '使いみちとタグと種類の属性とクラスと見た目', 'm-' || substr(sha256((SELECT json_group_array(json(x) ORDER BY 順) FROM (
      SELECT 0 順, json_quote(v ->> '使いみち') x UNION ALL SELECT 1, json_quote(lower(v ->> 'タグ')) UNION ALL SELECT 2, json_quote(v ->> '種類の属性') UNION ALL SELECT 3, ifnull(v -> 'クラス', '[]')
      UNION ALL SELECT 4 + f.key, json_quote(ifnull(v ->> ('$.見た目.' || f.value), '')) FROM json_each('["背景の色","文字の色","書体","文字の大きさ","文字の太さ","行の高さ","内側の余白","外側の余白","枠線","角の丸み"]') f))), 1, 16) FROM 決定 WHERE 種 = '画面に出た部品の見た目';
CREATE TABLE 根拠 AS SELECT 道 || '/根拠/' 道, v ->> '$.根拠.ファイル' f, v ->> '$.根拠.行' n, v ->> '$.根拠.引用' q, つなぐ(p, v ->> '$.根拠.ファイル') 先 FROM 決定, 渡 WHERE 種 <> '画面に出た部品の見た目' AND v ->> '$.根拠.引用' IS NOT NULL;
CREATE VIEW 並び AS SELECT (SELECT group_concat(key, '、' ORDER BY id) FROM json_each(中身)) 今, (SELECT group_concat(value, '、' ORDER BY key) FROM json_each(全文(形), '$.required')) 形 FROM ファイル, 渡 WHERE 名前 = '決定の記録';
CREATE TABLE 外れ AS SELECT 'links' 段, '決定の記録 /' 場所, '項目の並びが形のファイルの required の順(' || 形 || '。画面で測った見た目を使うときだけ、最後に 画面に出た部品の見た目)と違う。直し方: 項目を並べ直す' 理由, '決め直す' 次 FROM 並び WHERE 今 NOT IN (形, 形 || '、画面に出た部品の見た目')
  UNION ALL SELECT 'links', '決定の記録 ' || 道, '値 ' || 今 || ' が、' || 材料 || 'から作る番号 ' || 番 || ' と違う。直し方: 決定の記録を決め直す', '決め直す' FROM 作る番号 WHERE 今 IS NOT 番
  UNION ALL SELECT 'links', '決定の記録 ' || 道 || CASE WHEN 全文(先) IS NULL THEN 'ファイル' WHEN n > 行の数(先) THEN '行' ELSE '引用' END, CASE WHEN 全文(先) IS NULL THEN 'ファイル ' || f || ' がない' WHEN n > 行の数(先) THEN f || ' は ' || 字(行の数(先)) || ' 行で、' || n || ' 行がない' ELSE f || ' の ' || n || ' 行に引用がない' END || '。直し方: 決定の記録を決め直す', '決め直す'
    FROM 根拠 WHERE instr(ifnull(そろえ(行の文(先, n)), ''), そろえ(q)) = 0 OR 全文(先) IS NULL OR n > 行の数(先)
  UNION ALL SELECT iif(名前 = '引用の外れ', 'links', 'shape'), '画面の見た目の現状調査結果' || iif(e.value LIKE '/%: %', ' ' || substr(e.value, 1, instr(e.value, ': ') - 1), ''), iif(e.value LIKE '/%: %', substr(e.value, instr(e.value, ': ') + 2), e.value), '調べ直す' FROM ファイル, json_each(中身) e WHERE 名前 IN ('引用の番号の外れ', '引用の外れ') AND json_type(中身) = 'array' -- 配列でない中身は、調べが例外で止まったときの {誤り}。外れに数えない
  UNION ALL SELECT 'links', '決定の記録 ' || 道, '値 ' || 番 || ' が 画面の見た目の現状調査結果.json の ' || ifnull('使いみち ' || 使 || ' の見た目の種類', 欄 || ' ') || 'にない。直し方: 画面の見た目の現状調査を流し直し、決定の記録を決め直す', iif(EXISTS(SELECT 1 FROM 指す番号 b WHERE b.使 IS NOT NULL AND NOT EXISTS(SELECT 1 FROM 先 WHERE (先.欄, 先.番) = (b.欄, b.番) AND 先.使 IS b.使)), '測り直す', '調べ直す')
    FROM 指す番号 a WHERE NOT EXISTS(SELECT 1 FROM 先 WHERE (先.欄, 先.番) = (a.欄, a.番) AND 先.使 IS a.使);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 1 FROM (
  SELECT 0 o, 0 順, '入力' 場所, 理由, 次 直し方 FROM 前
  UNION ALL SELECT 1 + (次 <> '決め直す'), 外れ.rowid, 場所, 理由, (SELECT 値 FROM 値 WHERE 名前 = 次) FROM 外れ, 渡 WHERE 渡.段 IN ('all', 外れ.段)) ORDER BY o, 順;
-- 場所が「<名前> の /<欄>」の行(形の外れ)は、場所を「<名前> /<欄>」に、理由に直し方を続けた文にし、次にすることを、決定の記録なら決め直す、ほかは調べ直すにする
CREATE TABLE 整えた AS SELECT 順, iif(k, substr(場所, 1, k - 1) || ' /' || substr(場所, k + 4), 場所) 場所, iif(k, 理由 || '。直し方: ' || 直し方, 理由) 理由, iif(k, iif(substr(場所, 1, 5) = '決定の記録', 決め, 調べ), 直し方) 直し方
  FROM (SELECT e.key 順, e.value ->> '場所' 場所, e.value ->> '理由' 理由, e.value ->> '直し方' 直し方, instr(e.value ->> '場所', ' の /') k FROM ファイル, json_each(中身) e WHERE 名前 = '挙がった'), 渡;
-- 止める理由: 決定の記録を決め直す外れがあれば、その外れだけを、なければ先頭の外れと同じ次にすることの外れを、3 件まで並べる。場所が「入力」の行は、そのまま出す
CREATE VIEW 選 AS SELECT * FROM 整えた, 渡 ORDER BY 直し方 IS NOT 決め, 順 LIMIT 1;
CREATE VIEW 出す物(名前, 中身) AS SELECT 'そろえた', json_group_array(json_object('場所', 場所, '理由', 理由, '直し方', 直し方) ORDER BY 順) FROM 整えた
  UNION ALL SELECT '止める', ifnull((SELECT iif(場所 = '入力', json_object('reason', 理由, 'next', 直し方), json_object('reason', iif(直し方 = 決め, '決定の記録 ' || 記録 || ' が、決めた形と合わない(', '決定の記録か画面の見た目の現状調査結果.json が、' || iif(段 = 'shape', '形', 'つながりか形') || 'と合わない(')
      || (SELECT group_concat(場所 || ': ' || 理由, '。' ORDER BY 順) FROM (SELECT * FROM 整えた b WHERE b.直し方 = 選.直し方 ORDER BY 順 LIMIT 3)) || ')。', 'next', 直し方)) FROM 選), 'null')
  UNION ALL SELECT '本文', json_group_array(iif(中身 ->> '読めた', '決定の記録が、JSON の組(オブジェクト)でない', 'JSON として読めない({文})')) FROM ファイル WHERE 名前 = '本文' AND NOT (中身 ->> '読めた' AND 中身 ->> '型' IS 'object');
