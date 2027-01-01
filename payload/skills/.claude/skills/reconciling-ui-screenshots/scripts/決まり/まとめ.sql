-- このフォルダの決まりを 1 本にまとめた物。行「-- ■ 名前.sql」から次の「-- ■」の前までが、道「まとめ.sql/名前.sql」の指す決まりになる
-- ■ read-request.sql
-- 依頼の記入 request.json を依頼の文 request.txt の引用で確かめ、既定の値を入れた確定した依頼 confirmed-request.json を書いて表示する。
-- 先に shared/確かめる.mjs の 形 で request.json を references/依頼の記入.schema.json に通してから使う。
-- 使い方: node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/まとめ.sql/read-request.sql" 一時:=<一時フォルダ> [cwd:=<今のフォルダ>]
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW v AS SELECT ifnull((SELECT 値 FROM 値 WHERE 名前 = '一時'), '') AS tmp, ifnull(nullif((SELECT 値 FROM 値 WHERE 名前 = 'cwd'), ''), '.') AS cwd;
CREATE VIEW 入 AS SELECT *, tmp || '/request.json' AS jf, tmp || '/request.txt' AS tf FROM v;
CREATE VIEW 中 AS SELECT *, 読み解く(全文(jf)) AS r, そろえ(全文(tf)) AS 本文 FROM 入;
CREATE VIEW 欄(順, 名, 無い, 引用) AS
  SELECT 1, 'repo', json_extract(r, '$.repo.answer') = 'ない', json_extract(r, '$.repo.quote') FROM 中
  UNION ALL SELECT 2, 'screens', json_array_length(r, '$.screens.answers') = 0, json_extract(r, '$.screens.quote') FROM 中
  UNION ALL SELECT 3, 'mode', json_extract(r, '$.mode.answer') = 'ない', json_extract(r, '$.mode.quote') FROM 中
  UNION ALL SELECT 4, 'widths', json_array_length(r, '$.widths.answers') = 0, json_extract(r, '$.widths.quote') FROM 中
  UNION ALL SELECT 5, 'schemes', json_array_length(r, '$.schemes.answers') = 0, json_extract(r, '$.schemes.quote') FROM 中
  UNION ALL SELECT 6, 'user', json_extract(r, '$.user.answer') = 'ない', json_extract(r, '$.user.quote') FROM 中;
CREATE VIEW 外れ(順, 行) AS
  SELECT 順, '外れ: ' || 名 || '.quote: 値がないのに引用が「ない」でない。直し方: 引用を「ない」にする' FROM 欄 WHERE 無い AND 引用 <> 'ない'
  UNION ALL SELECT 順, '外れ: ' || 名 || '.quote: 引用が依頼の文にない。直し方: 依頼の文の文字をそのまま写す' FROM 欄, 中 WHERE NOT 無い AND (引用 = 'ない' OR instr(本文, そろえ(引用)) = 0)
  UNION ALL SELECT 10 + j.key, '外れ: screens.answers: 「' || j.value || '」が / で始まらない。直し方: アプリの公開パス(例: /orders)で書く' FROM 中, json_each(中.r, '$.screens.answers') j WHERE substr(j.value, 1, 1) <> '/';
CREATE VIEW 決まらない AS SELECT group_concat(s, 'と') AS s FROM (SELECT '動作' AS s FROM 中 WHERE json_extract(r, '$.mode.answer') = '決まらない' UNION ALL SELECT '配色' FROM 中 WHERE EXISTS(SELECT 1 FROM json_each(r, '$.schemes.answers') WHERE value = '決まらない'));
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '引数 一時 がない', 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/まとめ.sql/read-request.sql" 一時:="<一時フォルダ>" の形で実行する', 2 FROM v WHERE tmp = ''
  UNION ALL SELECT tmp, tmp || ' に request.json か request.txt がない', '依頼の記入を書いてから、もう一度実行する', 2 FROM 入 WHERE tmp <> '' AND NOT (在るか(jf) AND 在るか(tf))
  UNION ALL SELECT jf, 'request.json を読めない', 'JSON の書き方を直してから、もう一度実行する', 2 FROM 中 WHERE tmp <> '' AND 在るか(jf) AND 在るか(tf) AND r IS NULL
  UNION ALL SELECT 'request.json', (SELECT group_concat(行, char(10)) FROM (SELECT 行 FROM 外れ ORDER BY 順)), '外れの行が挙げた欄を直して、もう一度実行する', 1 WHERE EXISTS(SELECT 1 FROM 外れ)
  UNION ALL SELECT '依頼', '依頼の文が、' || s || 'を決めていない(問いの答えが「決まらない」)', '動作は「比べる」「基準を作る」「基準を作り直す」のどれか、配色は明るい配色か暗い配色かを依頼に書いてから、もう一度実行する', 3 FROM 決まらない WHERE s IS NOT NULL;
CREATE VIEW 確定 AS SELECT json_object(
    'repo', 解く(CASE WHEN json_extract(r, '$.repo.answer') = 'ない' THEN cwd ELSE json_extract(r, '$.repo.answer') END),
    'screens', json((SELECT json_group_array(value) FROM (SELECT value, min(key) AS k FROM json_each(中.r, '$.screens.answers') GROUP BY value ORDER BY k))),
    'mode', CASE json_extract(r, '$.mode.answer') WHEN 'ない' THEN '比べる' ELSE json_extract(r, '$.mode.answer') END,
    'widths', json(CASE WHEN json_array_length(r, '$.widths.answers') = 0 THEN '[1280,375]' ELSE (SELECT json_group_array(value) FROM (SELECT DISTINCT value FROM json_each(中.r, '$.widths.answers') ORDER BY value DESC)) END),
    'schemes', json(CASE WHEN json_array_length(r, '$.schemes.answers') = 0 THEN '["light"]' ELSE (SELECT json_group_array(value) FROM (SELECT value, min(key) AS k FROM json_each(中.r, '$.schemes.answers') GROUP BY value ORDER BY k)) END),
    'user', CASE json_extract(r, '$.user.answer') WHEN 'ない' THEN '既定' ELSE json_extract(r, '$.user.answer') END) AS j FROM 中;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', json_array(json_object('先', 解く(tmp) || '/confirmed-request.json', 'json', json(j))) FROM v, 確定
  UNION ALL SELECT '書けない', json_object('理由', '{先} を書けない。', '次', '一時フォルダに書けるかを確かめてから、もう一度実行する', '終了', 1) FROM v
  UNION ALL SELECT '表示', json_array(json(j)) FROM 確定;
-- ■ render-report.sql
-- 見た目の差のレポート(入力は result/結果.json)と、基準の確認のページ(入力は baseline-set.json)の本体。画像は data URL で埋める
-- 2 つ以上の step が使う理由: 引数の違い
CREATE VIEW 元 AS SELECT j, json_type(j, '$.files') IS NOT NULL AS 確認,
  (SELECT 本文 FROM ファイル WHERE 名 = '入力の場所') AS 場所,
  (SELECT 本文 ->> '$.e2eDir' FROM ファイル WHERE 名 = 'plan') AS e2e,
  CASE WHEN json_type(j, '$.files') IS NULL THEN j ELSE (SELECT 本文 FROM ファイル WHERE 名 = '結果') END AS 結果 FROM 入力;
CREATE VIEW 項目 AS SELECT CAST(i.key AS INTEGER) AS k, i.value AS v FROM 元, json_each(元.結果, '$.items') i;
CREATE VIEW 名 AS SELECT '同じ' AS 同じ, '差あり' AS 差, '大きさが違う' AS 大;

-- ===== 結果の HTML =====
CREATE VIEW 行 AS SELECT k, '<tr><td>' || esc(v ->> 'number') || '</td><td>' || esc(v ->> 'url') || '</td><td>' || (v ->> 'width') || 'px</td><td>' || esc(v ->> 'scheme')
  || '</td><td><span class="so-tag ' || CASE v ->> 'status' WHEN '同じ' THEN 'so-tag-ok' WHEN '差あり' THEN 'so-tag-fix' WHEN '大きさが違う' THEN 'so-tag-fix' ELSE 'so-tag-warn' END
  || '">' || esc(v ->> 'status') || '</span></td><td>' || (v ->> 'diffPixels') || '(' || 固定((v ->> 'diffRatio') * 100.0, 2) || '%)</td><td>' || esc(v ->> 'note') || '</td></tr>' AS s FROM 項目;
CREATE VIEW 札 AS SELECT k, v FROM 項目 WHERE v ->> 'status' IN ('差あり', '大きさが違う');
CREATE VIEW 図 AS SELECT k, o, CASE WHEN coalesce(f, '') = '' THEN '' ELSE '<figure><img alt="' || esc(cap) || '" src="'
    || 画像(CASE WHEN kind = 'baseline' THEN 道(e2e, f) ELSE 道(場所, f) END) || '"><figcaption>' || esc(cap) || '</figcaption></figure>' END AS s
  FROM (SELECT k, 0 AS o, '前の写真(基準の画像)' AS cap, 'baseline' AS kind, v ->> 'baselineFile' AS f FROM 札
        UNION ALL SELECT k, 1, '今の写真', 'result', v ->> 'currentFile' FROM 札
        UNION ALL SELECT k, 2, '差の画像(違う画素が赤)', 'result', v ->> 'diffFile' FROM 札) x, 元;
CREATE VIEW 札の字 AS SELECT k, '<section class="so-card" id="' || esc(v ->> 'number') || '">' || char(10)
  || '<h3>' || esc(v ->> 'number') || ' ' || esc((v ->> 'url') || '(幅 ' || (v ->> 'width') || 'px、' || CASE v ->> 'scheme' WHEN 'dark' THEN '暗い配色' ELSE '明るい配色' END || ')') || '</h3>' || char(10)
  || '<p>' || esc(v ->> 'note') || '</p>' || char(10)
  || CASE WHEN v ->> '$.box' IS NOT NULL THEN '<p class="so-sub">違う画素を囲む箱: x ' || (v ->> '$.box.x') || '、y ' || (v ->> '$.box.y') || '、幅 ' || (v ->> '$.box.width') || '、高さ ' || (v ->> '$.box.height') || '</p>' ELSE '' END || char(10)
  || '<div class="shots">' || char(10) || (SELECT group_concat(s, char(10) ORDER BY o) FROM 図 g WHERE g.k = 札.k) || char(10) || '</div>' || char(10) || '</section>' AS s FROM 札;
CREATE VIEW 結果の本体 AS SELECT '<h1>見た目の差のレポート</h1>' || char(10)
  || '<p class="so-sub">動作: ' || esc(j ->> '$.mode') || '。環境: ' || esc(j ->> '$.environment.platform') || '、ブラウザ ' || esc(j ->> '$.environment.browserVersion') || '、画素比 ' || (j ->> '$.environment.devicePixelRatio') || '、' || esc(j ->> '$.environment.locale') || '、' || esc(j ->> '$.environment.timezone') || '</p>' || char(10)
  || '<p><span class="so-tag so-tag-ok">同じ ' || (j ->> '$.summary.same') || ' 件</span> <span class="so-tag so-tag-fix">差あり ' || (j ->> '$.summary.diff') || ' 件</span> <span class="so-tag so-tag-warn">そのほか ' || (j ->> '$.summary.other') || ' 件</span></p>' || char(10)
  || '<h2>画面ごとの状態</h2>' || char(10)
  || '<div class="so-card"><table class="so-table"><thead><tr><th>番号</th><th>画面</th><th>幅</th><th>配色</th><th>状態</th><th>違う画素</th><th>備考</th></tr></thead><tbody>' || char(10)
  || coalesce((SELECT group_concat(s, char(10) ORDER BY k) FROM 行), '') || char(10) || '</tbody></table></div>' || char(10)
  || CASE WHEN EXISTS (SELECT 1 FROM 札) THEN '<h2>差のある画面</h2>' || char(10) || '<div class="cards">' || char(10) || (SELECT group_concat(s, char(10) ORDER BY k) FROM 札の字) || char(10) || '</div>'
     ELSE '<h2>差のある画面</h2>' || char(10) || '<p>差のある画面はない。</p>' END AS body FROM 元 WHERE NOT 確認;

-- ===== 基準の確認の HTML =====
CREATE VIEW 書く AS SELECT CAST(f.key AS INTEGER) AS k, f.value AS v,
  (SELECT i.v FROM 項目 i WHERE i.v ->> 'id' = f.value ->> 'id' ORDER BY i.k LIMIT 1) AS 前 FROM 元, json_each(元.j, '$.files') f WHERE 確認;
CREATE VIEW 足す図 AS SELECT k, o, '<figure><img alt="' || cap || '" src="' || 画像(CASE WHEN kind = 'baseline' THEN 道(e2e, f) ELSE 道(場所, 'result', f) END) || '"><figcaption>' || cap || '</figcaption></figure>' AS s
  FROM (SELECT k, 0 AS o, '前の基準の画像' AS cap, 'baseline' AS kind, 前 ->> 'baselineFile' AS f FROM 書く
        UNION ALL SELECT k, 1, '差の画像(違う画素が赤)', 'result', 前 ->> 'diffFile' FROM 書く) x, 元 WHERE coalesce(f, '') <> '';
CREATE VIEW 書く字 AS SELECT k, '<section class="so-card">' || char(10)
  || '<h3>' || esc((v ->> 'url') || '(幅 ' || (v ->> 'width') || 'px、' || CASE v ->> 'scheme' WHEN 'dark' THEN '暗い配色' ELSE '明るい配色' END || ')') || ' <span class="so-tag ' || CASE v ->> 'change' WHEN '同じ' THEN 'so-tag-ok' ELSE 'so-tag-warn' END || '">' || esc(v ->> 'change') || '</span></h3>' || char(10)
  || '<p class="so-sub">書く先: ' || esc(v ->> 'to') || '、' || (v ->> 'imageWidth') || 'x' || (v ->> 'imageHeight') || CASE WHEN v ->> 'truncated' THEN '(ページが上限の高さを超えるので、先頭だけ)' ELSE '' END || '</p>' || char(10)
  || '<div class="shots"><figure><img alt="書く写真" src="' || 画像(道(場所, 'result', v ->> 'from')) || '"><figcaption>書く写真</figcaption></figure>' || coalesce((SELECT group_concat(s, '' ORDER BY o) FROM 足す図 g WHERE g.k = 書く.k), '') || '</div>' || char(10) || '</section>' AS s FROM 書く, 元;
CREATE VIEW 確認の本体 AS SELECT '<h1>基準の画像の確認</h1>' || char(10) || '<p>動作: 基準の画像を' || esc(j ->> '$.action') || '。写真の集まりの識別: <span class="so-code">' || esc(j ->> '$.setId') || '</span></p>' || char(10)
  || '<p class="so-sub">この確認のページは見るだけで、承認はチャットで答える。</p>' || char(10) || '<div class="cards">' || char(10) || coalesce((SELECT group_concat(s, char(10) ORDER BY k) FROM 書く字), '') || char(10) || '</div>' AS body FROM 元 WHERE 確認;

CREATE VIEW 出力 AS SELECT json_object('題', CASE WHEN 確認 THEN '基準の画像の確認' ELSE '見た目の差のレポート' END,
  'body', CASE WHEN 確認 THEN (SELECT body FROM 確認の本体) ELSE (SELECT body FROM 結果の本体) END) AS json FROM 元;
-- ■ show-results.sql
-- 比べた結果から、差のある画面と比べられなかった画面の一覧を出す。使い方: node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/まとめ.sql/show-results.sql" --形 結果=../references/比べた結果.schema.json:2 結果=<一時フォルダ>/result/結果.json [報告:=<報告の置き場>]
-- 案内: {"名": ["結果"], "ない": "写真を撮って比べる手順を先に行ってから、もう一度実行する"}
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW v AS SELECT ifnull((SELECT nullif(値, '') FROM 値 WHERE 名前 = '報告'), 'e2e/reports/見た目の差') AS dir, (SELECT 中身 FROM ファイル WHERE 名前 = '結果') AS j;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '引数', '引数 結果 がない', 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/まとめ.sql/show-results.sql" --形 結果=../references/比べた結果.schema.json:2 結果="<一時フォルダ>/result/結果.json" の形で実行する', 2 FROM v WHERE j IS NULL;
CREATE VIEW 画面 AS SELECT CAST(i.key AS INTEGER) AS k, i.value ->> 'number' AS 番号, i.value ->> 'url' AS url, i.value ->> 'width' AS 幅, i.value ->> 'scheme' AS 配色, i.value ->> 'status' AS 状態,
  i.value ->> 'diffPixels' AS 画素, i.value ->> 'diffRatio' AS 率, i.value ->> 'diffFile' AS 差, i.value ->> 'currentFile' AS 今, i.value ->> 'note' AS 備考 FROM v, json_each(j, '$.items') i;
CREATE VIEW 行(a, k, s) AS
  SELECT 0, 0, '**差のある画面と差の画像の一覧**' || char(10) || '- 件数: 差あり ' || (SELECT count(*) FROM 画面 WHERE 状態 IN ('差あり', '大きさが違う')) || ' 件、同じ ' || (j ->> '$.summary.same') || ' 件、そのほか ' || (SELECT count(*) FROM 画面 WHERE 状態 NOT IN ('同じ', '差あり', '大きさが違う')) || ' 件(全 ' || (j ->> '$.summary.total') || ' 件)' || char(10) || '- 報告: ' || dir || '/見た目の差のレポート.html' FROM v
  UNION ALL SELECT 1, k, char(10) || '**' || 番号 || ' ' || url || '(幅 ' || 幅 || 'px、' || 配色 || ')**' || char(10) || '- 状態: ' || 状態 || char(10) || '- 違う画素: ' || 画素 || '(' || printf('%.2f', 率 * 100) || '%)' || char(10) || '- 差の画像: ' || CASE WHEN ifnull(差, '') <> '' THEN dir || '/' || 差 ELSE 'なし(大きさが違うので、差の画像を作れない)' END || char(10) || '- 今の写真: ' || dir || '/' || ifnull(今, 'null') FROM 画面, v WHERE 状態 IN ('差あり', '大きさが違う')
  UNION ALL SELECT 2, -1, char(10) || '**比べられなかった画面の一覧**' WHERE EXISTS(SELECT 1 FROM 画面 WHERE 状態 NOT IN ('同じ', '差あり', '大きさが違う'))
  UNION ALL SELECT 2, k, '- ' || 番号 || ' ' || url || '(幅 ' || 幅 || 'px、' || 配色 || '): ' || 状態 || '。' || ifnull(備考, 'null') FROM 画面 WHERE 状態 NOT IN ('同じ', '差あり', '大きさが違う');
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', json_array((SELECT group_concat(s, char(10) ORDER BY a, k) FROM 行));
-- ■ 写真の状態.sql
-- 写真 1 件の状態と、その説明を決める。見た目の差.mjs の judge が、事実を追加しながら judgeSync で動かす。事実(中身)の欄は、失敗(文の並び)、枚数、安定(全部の写真が安定したら 1)、切れた、二枚目、基準、記録、比べ
-- compare の 2 枚の画素を比べるときは、欄 画素(baseWidth、baseHeight、curWidth、curHeight、数えたあとは diffPixels と maxDiffPixels)だけを渡す。決定 は {状態}(大きさが違う、同じ、差あり)か {要る: diffPixels}
-- 出す物の 決定 は、{要る: 次に調べる欄} か、{状態, 説明, 違い: 写真の違い(二枚目か比べ)を結果に書くときの欄の名前}。画素を比べる、ファイルを読む仕事は呼ぶ側がする
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 事 AS SELECT 中身 AS f, iif(中身 ->> '$.切れた', '。ページが上限の高さを超えるので、先頭だけを撮った', '') AS 切 FROM ファイル WHERE 名前 = '事実';
-- 基準を作った環境と今の環境で、描画が変わる値を比べる。ブラウザの版は、主版だけを比べる
CREATE VIEW 環境の違い(n, 名) AS SELECT 0, 'platform' FROM 事 WHERE f ->> '$.記録.環境.platform' IS NOT f ->> '$.記録.今の環境.platform'
  UNION ALL SELECT 1, 'browserVersion' FROM 事 WHERE 分ける(ifnull(f ->> '$.記録.環境.browserVersion', 'undefined'), '\.') ->> 0 IS NOT 分ける(ifnull(f ->> '$.記録.今の環境.browserVersion', 'undefined'), '\.') ->> 0
  UNION ALL SELECT 2, 'devicePixelRatio' FROM 事 WHERE f ->> '$.記録.環境.devicePixelRatio' IS NOT f ->> '$.記録.今の環境.devicePixelRatio'
  UNION ALL SELECT 3, 'locale' FROM 事 WHERE f ->> '$.記録.環境.locale' IS NOT f ->> '$.記録.今の環境.locale'
  UNION ALL SELECT 4, 'timezone' FROM 事 WHERE f ->> '$.記録.環境.timezone' IS NOT f ->> '$.記録.今の環境.timezone';
CREATE VIEW 出す物(名前, 中身) AS SELECT '決定', CASE
  WHEN json_type(f, '$.画素') IS NOT NULL THEN CASE
    WHEN f ->> '$.画素.baseWidth' <> f ->> '$.画素.curWidth' OR f ->> '$.画素.baseHeight' <> f ->> '$.画素.curHeight' THEN json_object('状態', '大きさが違う')
    WHEN json_type(f, '$.画素.diffPixels') IS NULL THEN json_object('要る', 'diffPixels')
    WHEN f ->> '$.画素.diffPixels' <= f ->> '$.画素.maxDiffPixels' THEN json_object('状態', '同じ')
    ELSE json_object('状態', '差あり') END
  WHEN json_array_length(f, '$.失敗') > 0 OR f ->> '$.枚数' = 0 THEN json_object('状態', '撮れない', '説明', coalesce((SELECT group_concat(value, ' / ' ORDER BY key) FROM json_each(f, '$.失敗')), '写真がない'))
  WHEN NOT f ->> '$.安定' THEN json_object('状態', '安定しない', '説明', '連続して撮った 2 枚が同じにならなかった' || 切)
  WHEN f ->> '$.枚数' > 1 AND json_type(f, '$.二枚目') IS NULL THEN json_object('要る', '二枚目')
  WHEN f ->> '$.二枚目.status' <> '同じ' THEN json_object('状態', '安定しない', '説明', '2 回開いて撮った写真が違う(違う画素 ' || (f ->> '$.二枚目.diffPixels') || ')' || 切, '違い', '二枚目')
  WHEN json_type(f, '$.基準') IS NULL THEN json_object('要る', '基準')
  WHEN NOT f ->> '$.基準.ある' THEN json_object('状態', '基準なし', '説明', '基準の画像がない' || 切)
  WHEN f ->> '$.基準.比べる動作' AND json_type(f, '$.記録') IS NULL THEN json_object('要る', '記録')
  WHEN f ->> '$.基準.比べる動作' AND EXISTS (SELECT 1 FROM 環境の違い) THEN json_object('状態', '環境が違う', '説明', '基準を作った環境と、' || (SELECT group_concat(名, '、' ORDER BY n) FROM 環境の違い) || ' が違う' || 切)
  -- 承認のときに基準の記録へ残した SHA-256 と、今の基準の画像の SHA-256 が違うときは、承認していない画像なので比べに使わない
  WHEN f ->> '$.基準.比べる動作' AND json_type(f, '$.記録.承認') = 'object' AND f ->> '$.記録.承認.sha256' IS NOT f ->> '$.基準.sha256' THEN json_object('状態', '基準が承認と違う', '説明', '基準の画像の SHA-256 が、承認のときに基準の記録へ残した値と違う' || 切)
  WHEN json_type(f, '$.比べ') IS NULL THEN json_object('要る', '比べ')
  ELSE json_object('状態', f ->> '$.比べ.status', '違い', '比べ', '説明', CASE f ->> '$.比べ.status'
    WHEN '同じ' THEN '差なし'
    WHEN '大きさが違う' THEN '基準は ' || (f ->> '$.比べ.baseWidth') || 'x' || (f ->> '$.比べ.baseHeight') || '、今は ' || (f ->> '$.比べ.curWidth') || 'x' || (f ->> '$.比べ.curHeight')
    ELSE '違う画素 ' || (f ->> '$.比べ.diffPixels') || '(' || (f ->> '$.比べ.百分') || '%)' END || 切)
END FROM 事;
-- ■ 基準の一覧.sql
-- 目的: 撮影の計画、撮った写真の一覧、比べた結果から、書く基準の写真の一覧と、写真の集まりの識別(識別と SHA-256 の組を並べて連ねた字の SHA-256)を決め、baseline-set.json に書く
-- 使い方: node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/まとめ.sql/基準の一覧.sql" 一時:="<一時フォルダ>"
-- 終了: 0 は書いた。1 は基準を書けない写真がある(外れの行だけを出す)。2 は引数の誤りか、ファイルがないか形に合わないか、動作が「比べる」
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 引 AS SELECT ifnull((SELECT 値 FROM 値 WHERE 名前 = '一時'), '') AS tmp, (SELECT 値 FROM 値 WHERE 名前 = 'スキルのフォルダ') || '/references/' AS 形の道;
CREATE TABLE 材料(順 INTEGER, 名 TEXT, 道 TEXT, 有 INTEGER, 外れ TEXT);
INSERT INTO 材料 SELECT v.column1, v.column2, 道(tmp, v.column2), 在るか(道(tmp, v.column2)), CASE WHEN 在るか(道(tmp, v.column2)) THEN 形の外れ(形の道 || v.column3 || '.schema.json', 道(tmp, v.column2)) END
  FROM 引, (VALUES (1, 'plan.json', '撮影の計画'), (2, 'shots.json', '撮った写真の一覧'), (3, 'result/結果.json', '比べた結果')) v WHERE tmp <> '';
CREATE VIEW 合う AS SELECT 順, 道 FROM 材料 WHERE 有 AND 外れ ->> '$.code' = 0;
CREATE TABLE 本 AS SELECT (SELECT 読み直す(全文(道)) FROM 合う WHERE 順 = 1) AS p, (SELECT 読み直す(全文(道)) FROM 合う WHERE 順 = 2) AS s, (SELECT 読み直す(全文(道)) FROM 合う WHERE 順 = 3) AS r;
CREATE TABLE 撮 AS SELECT CAST(c.key AS INTEGER) AS k, c.value AS c, c.value ->> '$.id' AS id, i.value AS i
  FROM 本, json_each(本.p, '$.captures') c LEFT JOIN json_each(本.r, '$.items') i ON i.value ->> '$.id' = c.value ->> '$.id';
CREATE VIEW 外れ AS SELECT k, CASE
    WHEN i IS NULL OR i ->> '$.status' IN ('撮れない', '安定しない') THEN '外れ: ' || id || ': 状態が「' || ifnull(i ->> '$.status', 'なし') || '」で、基準にできない(' || CASE WHEN i IS NULL THEN '結果にない' ELSE ifnull(i ->> '$.note', 'undefined') END || ')。直し方: 撮れない原因か、揺れる箇所を直してから、もう一度行う'
    WHEN 本.p ->> '$.mode' = '基準を作る' AND c ->> '$.hasBaseline' THEN '外れ: ' || id || ': 基準の画像が既にある。直し方: 作り直すときは、動作を「基準を作り直す」にする' END AS 行
  FROM 撮, 本;
CREATE TABLE 写 AS SELECT k, id, c, i, 本.p ->> '$.e2eDir' AS e2e, ハッシュ(道(道((SELECT tmp FROM 引), 'result'), i ->> '$.currentFile')) AS h,
    (SELECT x.value FROM json_each(本.s, '$.shots') x WHERE x.value ->> '$.id' = 撮.id AND x.value ->> '$.repeat' = 1 ORDER BY x.key LIMIT 1) AS shot
  FROM 撮, 本 WHERE NOT EXISTS(SELECT 1 FROM 外れ WHERE 行 IS NOT NULL);
CREATE VIEW 一覧の行 AS SELECT k, json_object('identity', c ->> '$.identity', 'id', id, 'screen', c ->> '$.screen', 'url', c ->> '$.url', 'width', json(c -> '$.width'), 'scheme', c ->> '$.scheme',
    'from', i ->> '$.currentFile', 'to', c ->> '$.baselineFile', 'sha256', h, 'imageWidth', json(shot -> '$.width'), 'imageHeight', json(shot -> '$.height'), 'truncated', json(shot -> '$.truncated'),
    'change', CASE WHEN NOT 在るか(道(e2e, c ->> '$.baselineFile')) THEN '新規' WHEN ハッシュ(道(e2e, c ->> '$.baselineFile')) = i ->> '$.currentSha256' THEN '同じ' ELSE '変更' END) AS j FROM 写;
CREATE VIEW 集まり AS SELECT sha256(ifnull((SELECT group_concat(x, char(10) ORDER BY x) FROM (SELECT (j ->> '$.identity') || ':' || (j ->> '$.sha256') AS x FROM 一覧の行)), '')) AS setId;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 終了 FROM (
  SELECT '引数' 場所, '引数が足りない' 理由, 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/まとめ.sql/基準の一覧.sql" 一時:="<一時フォルダ>" の形で実行する' 直し方, 2 終了, 0 順 FROM 引 WHERE tmp = ''
  UNION ALL SELECT 道, 道 || ' がない', '写真を撮って比べる手順を先に行ってから、もう一度実行する', 2, 順 FROM 材料 WHERE NOT 有
  UNION ALL SELECT 道, 名 || ' が形に合わない(' || (外れ ->> '$.lines[0]') || ')', '写真を撮って比べる手順をやり直す', 2, 順 FROM 材料 WHERE 有 AND 外れ ->> '$.code' <> 0
  UNION ALL SELECT '動作', '動作が「比べる」で、基準を書く動作ではない', '動作を「基準を作る」か「基準を作り直す」にして、撮影の計画を作り直す', 2, 4 FROM 本 WHERE p ->> '$.mode' = '比べる'
  UNION ALL SELECT '写真', (SELECT group_concat(行, char(10) ORDER BY k) FROM 外れ), NULL, 1, 5 WHERE EXISTS(SELECT 1 FROM 外れ WHERE 行 IS NOT NULL)
) ORDER BY 順 LIMIT 1;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', json_array(json_object('先', 解く(道(tmp, 'baseline-set.json')), '形', '../references/書く基準の一覧.schema.json', 'json',
      json_object('action', CASE p ->> '$.mode' WHEN '基準を作る' THEN '作る' ELSE '作り直す' END, 'setId', (SELECT setId FROM 集まり), 'environment', json(s -> '$.environment'),
        'files', json((SELECT json_group_array(json(j) ORDER BY k) FROM 一覧の行))))) FROM 引, 本
  UNION ALL SELECT '形の外れ', json_object('理由', 'baseline-set.json が形に合わない({最初})', '次', 'スクリプトの不具合なので、作者に伝える', '終了', 2)
  UNION ALL SELECT '表示', json_array('書く基準の画像: ' || count(*) || ' 枚(新規 ' || count(*) FILTER (WHERE j ->> '$.change' = '新規') || '、変更 ' || count(*) FILTER (WHERE j ->> '$.change' = '変更') || '、同じ ' || count(*) FILTER (WHERE j ->> '$.change' = '同じ') || ')', '写真の集まりの識別: ' || (SELECT setId FROM 集まり)) FROM 一覧の行;
-- ■ 基準を書く.sql
-- 目的: ユーザーの承認の答えが「書く」で、承認した写真の集まりの識別が今の写真の識別と同じときだけ、基準の画像と、画面ごとの基準の記録(番号、隠す箇所と根拠、承認の記録)を書く。中身が同じファイルは書かない
-- 使い方: node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/まとめ.sql/基準を書く.sql" 一時:="<一時フォルダ>" 答え:="<ユーザーの答えの文を書いたファイル>"
-- 終了: 0 は書いた(「書いた:」「変更なし:」の行)。1 は、環境が違う基準が残る、隠す箇所の根拠がない、書けない。2 は引数の誤りか、ファイルがない。3 は答えが「書く」でない。4 は識別が違う
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 引 AS SELECT ifnull((SELECT 値 FROM 値 WHERE 名前 = '一時'), '') AS tmp, ifnull((SELECT 値 FROM 値 WHERE 名前 = '答え'), '') AS af;
CREATE TABLE 本 AS SELECT tmp, af, 道(tmp, 'baseline-set.json') AS sf, 刈る(全文(af)) AS 答, 読み解く(全文(道(tmp, 'baseline-set.json'))) AS s, 読み解く(全文(道(tmp, 'plan.json'))) AS p, 読み解く(全文(道(tmp, 'masks.json'))) AS m FROM 引;
CREATE TABLE 写 AS SELECT CAST(f.key AS INTEGER) AS k, f.value AS f, f.value ->> '$.screen' AS screen, f.value ->> '$.identity' AS identity, ハッシュ(道(道(tmp, 'result'), f.value ->> '$.from')) AS h FROM 本, json_each(本.s, '$.files') f;
CREATE VIEW 今の識別 AS SELECT sha256(ifnull((SELECT group_concat(x, char(10) ORDER BY x) FROM (SELECT identity || ':' || h AS x FROM 写)), '')) AS id;
-- 画面ごと(一覧に出た順)の、既にある記録
CREATE TABLE 画面 AS SELECT screen, min(k) AS 順, (SELECT f ->> '$.url' FROM 写 y WHERE y.screen = x.screen ORDER BY y.k LIMIT 1) AS url, 道(道(道(道(p ->> '$.e2eDir', 'screens'), screen), 'vrt'), '基準.json') AS 記録 FROM 写 x, 本 GROUP BY screen;
CREATE TABLE 旧 AS SELECT screen, 読み解く(全文(記録)) AS o FROM 画面;
CREATE TABLE 旧項 AS SELECT screen, CAST(i.key AS INTEGER) AS k, i.value AS v, i.value ->> '$.identity' AS identity, CAST(substr(i.value ->> '$.number', 2) AS INTEGER) AS n FROM 旧, json_each(旧.o, '$.items') i;
CREATE TABLE 旧隠 AS SELECT screen, CAST(i.key AS INTEGER) AS k, i.value AS v, i.value ->> '$.selector' AS selector, CAST(substr(i.value ->> '$.number', 2) AS INTEGER) AS n FROM 旧, json_each(旧.o, '$.masks') i;
-- 記録の項目: 既にある項目は番号を変えずに置き換え、新しい項目は次の番号で後ろに足す
CREATE VIEW 項 AS
  SELECT w.screen, w.k, w.identity, w.f, (SELECT min(k) FROM 旧項 o WHERE o.screen = w.screen AND o.identity = w.identity) AS 旧k FROM 写 w;
CREATE VIEW 新項 AS SELECT screen, k, identity, f, ifnull((SELECT max(n) FROM 旧項 o WHERE o.screen = 項.screen), 0) + row_number() OVER (PARTITION BY screen ORDER BY k) AS n FROM 項 WHERE 旧k IS NULL;
CREATE VIEW 項の並び(screen, 順, j) AS
  SELECT o.screen, o.k, CASE WHEN w.f IS NULL THEN json(o.v) ELSE json_object('identity', w.identity, 'number', json(o.v -> '$.number'), 'width', json(w.f -> '$.width'), 'scheme', w.f ->> '$.scheme', 'file', w.f ->> '$.to', 'sha256', w.f ->> '$.sha256', 'imageWidth', json(w.f -> '$.imageWidth'), 'imageHeight', json(w.f -> '$.imageHeight'), 'truncated', json(w.f -> '$.truncated')) END
    FROM 旧項 o LEFT JOIN 項 w ON w.screen = o.screen AND w.旧k = o.k
  UNION ALL SELECT screen, 1000000 + k, json_object('identity', identity, 'number', printf('V%03d', n), 'width', json(f -> '$.width'), 'scheme', f ->> '$.scheme', 'file', f ->> '$.to', 'sha256', f ->> '$.sha256', 'imageWidth', json(f -> '$.imageWidth'), 'imageHeight', json(f -> '$.imageHeight'), 'truncated', json(f -> '$.truncated')) FROM 新項;
-- 隠す箇所: 計画の画面のセレクタのうち、記録にない物を、根拠を付けて足す
CREATE TABLE 要る隠 AS SELECT g.screen, g.url, m.value AS selector, min(CAST(c.key AS INTEGER) * 1000000 + CAST(m.key AS INTEGER)) AS 順
  FROM 画面 g, 本, json_each(本.p, '$.captures') c, json_each(c.value, '$.masks') m
  WHERE c.value ->> '$.screen' = g.screen AND NOT EXISTS(SELECT 1 FROM 旧隠 o WHERE o.screen = g.screen AND o.selector = m.value) GROUP BY g.screen, m.value;
CREATE VIEW 根拠 AS SELECT n.*, (SELECT e.value FROM 本, json_each(本.m, '$.masks') e WHERE e.value ->> '$.url' = n.url AND e.value ->> '$.selector' = n.selector ORDER BY e.key LIMIT 1) AS e FROM 要る隠 n;
CREATE VIEW 隠の並び(screen, 順, j) AS
  SELECT screen, k, json(v) FROM 旧隠
  UNION ALL SELECT screen, 1000000 + 順, json_object('identity', sha256(url || char(10) || selector), 'number', printf('M%03d', ifnull((SELECT max(n) FROM 旧隠 o WHERE o.screen = 根拠.screen), 0) + row_number() OVER (PARTITION BY screen ORDER BY 順)),
    'selector', selector, 'file', e ->> '$.file', 'line', json(e -> '$.line'), 'quote', e ->> '$.quote') FROM 根拠 WHERE e IS NOT NULL;
-- 承認の記録は追記だけ。同じ写真の集まりの識別は 2 回追記しない
CREATE VIEW 承認の並び(screen, 順, j) AS
  SELECT screen, CAST(a.key AS INTEGER), json(a.value) FROM 旧, json_each(旧.o, '$.approvals') a
  UNION ALL SELECT g.screen, 1000000, json_object('identity', s ->> '$.setId', 'number', printf('A%03d', ifnull((SELECT json_array_length(o, '$.approvals') FROM 旧 WHERE 旧.screen = g.screen), 0) + 1), 'action', s ->> '$.action', 'answer', 答)
    FROM 画面 g, 本 WHERE NOT EXISTS(SELECT 1 FROM 旧, json_each(旧.o, '$.approvals') a WHERE 旧.screen = g.screen AND a.value ->> '$.identity' = s ->> '$.setId');
CREATE VIEW 記録の字 AS SELECT g.screen, g.順, g.記録, o.o IS NOT NULL AS 旧あり, 全文(g.記録) AS 旧字,
    json_pretty(読み直す(json_object('version', 1, 'url', g.url, 'screen', g.screen, 'environment', json(s -> '$.environment'),
      'items', json((SELECT json_group_array(json(j) ORDER BY 順) FROM 項の並び x WHERE x.screen = g.screen)),
      'masks', json((SELECT json_group_array(json(j) ORDER BY 順) FROM 隠の並び x WHERE x.screen = g.screen)),
      'approvals', json((SELECT json_group_array(json(j) ORDER BY 順) FROM 承認の並び x WHERE x.screen = g.screen)))), '  ') || char(10) AS 字
  FROM 画面 g JOIN 旧 o ON o.screen = g.screen, 本;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 終了 FROM (
  SELECT '引数' 場所, '引数が足りない' 理由, 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/まとめ.sql/基準を書く.sql" 一時:="<一時フォルダ>" 答え:="<答えのファイル>" の形で実行する' 直し方, 2 終了, 0 a, 0 b FROM 引 WHERE tmp = '' OR af = ''
  UNION ALL SELECT sf, sf || ' か ' || af || ' がない', '書く一覧を決める手順と、承認を聞く手順を先に行ってから、もう一度実行する', 2, 1, 0 FROM 本 WHERE NOT (在るか(sf) AND 在るか(af))
  UNION ALL SELECT '答え', '承認の答えが「書く」と同じでない(答え: ' || substr(答, 1, 40) || ')', '承認を、選択肢「書く」か「やめる」でもう一度聞く', 3, 2, 0 FROM 本 WHERE 答 <> '書く'
  UNION ALL SELECT sf, sf || ' か、撮影の計画を読めない', '書く一覧を決める手順からやり直す', 1, 3, 0 FROM 本 WHERE s IS NULL OR p IS NULL
  UNION ALL SELECT '識別', '承認した写真の集まりの識別が、今の写真の集まりの識別と違う(承認のあとに写真が変わった)', '書く一覧を決める手順からやり直し、承認をもう一度聞く', 4, 4, 0 FROM 本 WHERE (SELECT id FROM 今の識別) IS NOT s ->> '$.setId'
  UNION ALL SELECT g.screen, g.screen || ' の基準を作った環境と今の環境が違い、今回書かない条件の基準が残る(環境が違う基準の画像が混ざる)', 'その画面のすべての幅と配色を、同じ実行で作り直す', 1, 5 + g.順, 0
    FROM 画面 g JOIN 旧 o ON o.screen = g.screen, 本 WHERE o.o IS NOT NULL AND 読み直す(o.o -> '$.environment') IS NOT 読み直す(s -> '$.environment')
      AND EXISTS(SELECT 1 FROM 旧項 i WHERE i.screen = g.screen AND NOT EXISTS(SELECT 1 FROM 写 w WHERE w.screen = g.screen AND w.identity = i.identity))
  UNION ALL SELECT screen, screen || ' の隠す箇所 ' || group_concat(selector, '、' ORDER BY 順) || ' に、根拠(ファイル、行、引用)がない', '隠す箇所を決める手順をやり直して、根拠を付ける', 1, 5 + (SELECT 順 FROM 画面 g WHERE g.screen = 根拠.screen), 1 FROM 根拠 WHERE e IS NULL GROUP BY screen
) ORDER BY a, b;
CREATE VIEW 書き物 AS
  SELECT g.順, 0 AS t, w.k, w.f ->> '$.to' AS 名, ハッシュ(道(p ->> '$.e2eDir', w.f ->> '$.to')) IS w.f ->> '$.sha256' AS 同じ,
      json_object('先', 解く(道(p ->> '$.e2eDir', w.f ->> '$.to')), '元', 解く(道(道(tmp, 'result'), w.f ->> '$.from')), '読み直す', json('true')) AS 行 FROM 写 w JOIN 画面 g ON g.screen = w.screen, 本
  UNION ALL SELECT r.順, 1, 0, 'screens/' || r.screen || '/vrt/基準.json', r.旧あり AND r.旧字 IS r.字, json_object('先', 解く(r.記録), '中身', r.字, '形', '../references/基準の記録.schema.json') FROM 記録の字 r;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', (SELECT json_group_array(json(行) ORDER BY 順, t, k) FROM 書き物 WHERE NOT 同じ)
  UNION ALL SELECT '形の外れ', json_object('理由', '{先} が基準の記録の形に合わない({最初})', '次', 'スクリプトの不具合なので、作者に伝える', '終了', 1)
  UNION ALL SELECT '書けない', json_object('理由', '{先} を書いたあとの SHA-256 が合わない', '次', '書く先に書けるかを確かめてから、もう一度実行する', '終了', 1, '止める', json('true'))
  UNION ALL SELECT '表示', (SELECT json_group_array(CASE WHEN 同じ THEN '変更なし: ' ELSE '書いた: ' END || 名 ORDER BY 順, t, k) FROM 書き物);
-- ■ 形の確かめ.sql
-- 見た目の差.mjs が受け渡す JSON を、読む直前と書いた直後に、形のファイルで確かめる。入力: 形:=<形のファイル> 道:=<確かめる JSON> 理由:=<外れたときの理由の頭> 次:=<ユーザーが次にすること>
-- 終了コード: 2 は、形に合わないか、読めないか、形を確かめられない。理由は、理由の頭に外れの 1 件目を括弧で添える
-- 2 つ以上の step が使う理由: 引数の違い
CREATE TABLE 要る入力 AS SELECT '形' AS 名前 UNION ALL SELECT '道' UNION ALL SELECT '理由' UNION ALL SELECT '次';
CREATE TABLE 引 AS SELECT 形の外れ((SELECT 値 FROM 値 WHERE 名前 = '形'), (SELECT 値 FROM 値 WHERE 名前 = '道')) AS 外れ;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '道'), (SELECT 値 FROM 値 WHERE 名前 = '理由') || '(' || (外れ ->> '$.lines[0]') || ')', (SELECT 値 FROM 値 WHERE 名前 = '次'), 2 FROM 引 WHERE 外れ ->> 'code' <> 0;
-- ■ 撮った写真.sql
-- 一時のテストが書いた写真と撮影の記録から、撮れた写真と撮れなかった写真を分ける。見た目の差.mjs の collect が judgeSync で動かす
-- 入力: 指示(captures と outDir)、形:=<撮影の記録の形のファイル>。出す物: 写真(撮れた写真の id、repeat、file、stable、truncated)、失敗(id、repeat、message)、環境(最初に撮れた写真の記録の environment。ないときは null)。PNG の幅と高さと SHA-256 は呼ぶ側が読む
CREATE TABLE 要る入力 AS SELECT '指示' AS 名前 UNION ALL SELECT '形';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 写 AS SELECT CAST(c.key AS INTEGER) AS k, c.value ->> 'id' AS id, c.value ->> 'repeat' AS repeat, (c.value ->> 'id') || '.' || (c.value ->> 'repeat') AS 名, 道(中身 ->> '$.outDir', (c.value ->> 'id') || '.' || (c.value ->> 'repeat')) AS 基 FROM ファイル, json_each(中身, '$.captures') c WHERE 名前 = '指示';
-- 記録は、読む直前に形のファイルで確かめる
CREATE TABLE 読 AS SELECT *, CASE WHEN 在るか(基 || '.json') THEN 形の外れ((SELECT 値 FROM 値 WHERE 名前 = '形'), 基 || '.json') END AS 外れ FROM 写;
CREATE TABLE 記 AS SELECT *, CASE WHEN 外れ ->> 'code' = 0 THEN 読み直す(全文(基 || '.json')) END AS r FROM 読;
CREATE TABLE 分 AS SELECT *, CASE
  WHEN 外れ IS NULL THEN 'テストが結果を書かずに終わった(時間切れか、サーバーが起動しなかった)'
  WHEN r IS NULL THEN '撮影の記録が形に合わない(' || (外れ ->> '$.lines[0]') || ')'
  WHEN NOT (r ->> '$.ok') OR NOT 在るか(基 || '.png') THEN coalesce(nullif(r ->> '$.error', ''), '写真を書けなかった') END AS 撮れない FROM 記;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '写真', (SELECT json_group_array(json_object('id', id, 'repeat', repeat, 'file', 名 || '.png', 'stable', json(iif(ifnull(r ->> '$.stable', 0), 'true', 'false')), 'truncated', json(iif(ifnull(r ->> '$.truncated', 0), 'true', 'false'))) ORDER BY k) FROM 分 WHERE 撮れない IS NULL)
  -- 隠す箇所のセレクタに当たる要素がない写真は、撮れた写真にも入れる
  UNION ALL SELECT '失敗', (SELECT json_group_array(json_object('id', id, 'repeat', repeat, 'message', coalesce(撮れない, '隠す箇所のセレクタ ' || (SELECT group_concat(value, '、' ORDER BY key) FROM json_each(r, '$.masksMissing')) || ' に当たる要素がない')) ORDER BY k) FROM 分 WHERE 撮れない IS NOT NULL OR json_array_length(r, '$.masksMissing') > 0)
  UNION ALL SELECT '環境', (SELECT r -> '$.environment' FROM 分 WHERE 撮れない IS NULL AND json_type(r, '$.environment') = 'object' ORDER BY k LIMIT 1);
-- ■ 撮影の枚数.sql
-- 写真が 1 枚も撮れなかったときと、見本を作る途中のスクリプトが失敗したときに止める。見た目の差.mjs の run-capture と make-sample が使う
-- 入力: 撮影=<{ 枚数, 起動の誤り: null か文, 終了コード: 文, 末尾: 出力の末尾の文 }>。文は JSON の字の中身の書き方で受け取り、理由も同じ書き方で返す(NUL と片方だけのサロゲートを変えないため)。make-sample は、撮影=<{ スクリプト: 名前, 終了コード: 文, 標準エラー: 文 }> を渡す。compare-shots.mjs の終了コード 1 は失敗にしない
-- 終了コード: 0 は 1 枚以上あるか、スクリプトが成功した。2 は 1 枚もないか、スクリプトが失敗した
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('撮影');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '撮影', CASE WHEN 中身 ->> '$."起動の誤り"' IS NOT NULL THEN 'e2e を実行できなかった(' || (中身 ->> '$."起動の誤り"') || ')'
      ELSE 'e2e の実行が写真を 1 枚も書かずに終わった(終了コード ' || (中身 ->> '$."終了コード"') || '。' || (中身 ->> '$."末尾"') || ')' END,
    'Claude Code のサンドボックスの中で、ブラウザの起動かサーバーの待ち受けが止められたときは、同じコマンドを、コマンドを実行するツールの許可の確認でユーザーの承認を受けてから、サンドボックスの外で 1 回だけ実行する。それ以外は、e2e/ の準備(setting-up-e2e-test-harness の準備の確かめ)が通るかを確かめてから、もう一度実行する', 2
    FROM ファイル WHERE 名前 = '撮影' AND 中身 ->> '$."枚数"' = 0
  UNION ALL SELECT '撮影', (中身 ->> '$."スクリプト"') || ' が終了コード ' || (中身 ->> '$."終了コード"') || ' で終わった(' || (中身 ->> '$."標準エラー"') || ')', 'スクリプトの不具合なので、作者に伝える', 2
    FROM ファイル WHERE 名前 = '撮影' AND 中身 ->> '$."終了コード"' <> '0' AND 中身 ->> '$."スクリプト"' IS NOT NULL AND NOT (中身 ->> '$."スクリプト"' = 'compare-shots.mjs' AND 中身 ->> '$."終了コード"' = '1');
-- ■ 撮影の計画.sql
-- 目的: 確定した依頼と、アプリのリポジトリの e2e/ の準備と、既にある基準の記録から、撮る写真の一覧(plan.json)と、e2e/ の準備の情報(kit.json)を書き、計画を表示する
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/撮影の計画.sql 一時:="<一時フォルダ>"
-- 終了: 0 は計画を書いた。1 は利用者の名前が準備の利用者の一覧にない。2 は引数の誤りか、e2e/ の準備がない、画面の一覧が決まらない。127 は、e2e/ の準備のうち node_modules の中だけがない
-- 2 つ以上の step が使う理由: 手順の進め方
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 引 AS SELECT ifnull((SELECT 値 FROM 値 WHERE 名前 = '一時'), '') AS tmp, (SELECT 値 FROM 値 WHERE 名前 = 'スキルのフォルダ') AS skill;
CREATE TABLE 依 AS SELECT tmp, skill, 道(tmp, 'confirmed-request.json') AS cf, 道(tmp, 'masks.json') AS mf, 読み解く(全文(道(tmp, 'confirmed-request.json'))) AS c FROM 引;
CREATE TABLE 本 AS SELECT *, 道(c ->> '$.repo', 'e2e') AS e2e, 読み解く(全文(道(道(道(c ->> '$.repo', 'e2e'), 'info'), '準備情報.json'))) AS info, 読み解く(全文(mf)) AS m,
  -- 利用者の名前だけを読む。e2e/lib/users.mjs がないときと読めないときは、空の一覧にする
  (SELECT json_group_array(名 ORDER BY 位) FROM (SELECT value ->> 'name' AS 名, min(key) AS 位 FROM json_each(モジュールの欄(道(道(道(c ->> '$.repo', 'e2e'), 'lib'), 'users.mjs'), '["loginUsers","users"]', '["name"]'), '$.行')
    WHERE json_type(value, '$.name') = 'text' AND value ->> 'name' <> '' GROUP BY 名)) AS users FROM 依;
CREATE VIEW 無い物 AS SELECT n.value AS f, n.key AS k FROM 本, json_each('["e2e.config.ts","lib/run-e2e.mjs","info/準備情報.json","node_modules/e2e/package.json","node_modules/@e2e-dev/web/package.json"]') n WHERE NOT 在るか(道(e2e, n.value));
-- 無い物が node_modules の中だけのときは、仕組みはできているので、終了コード 127 で返し、step 2-4 が、入れてよいかを 1 回だけ聞く
CREATE VIEW 入れれば続く AS SELECT count(*) > 0 AND min(f GLOB 'node_modules/*') = 1 AS か FROM 無い物;
-- 画面: 依頼にあるならそのまま、ないなら準備情報の、値の入る区切り(:名前)を持たない url
CREATE TABLE 画面(順 INTEGER PRIMARY KEY, url TEXT);
INSERT INTO 画面(url) SELECT s.value FROM 本, json_each(本.c, '$.screens') s ORDER BY s.key;
INSERT INTO 画面(url) SELECT u FROM (SELECT r.value ->> '$.url' AS u, min(r.key) AS k FROM 本, json_each(本.info, '$.categories.画面.screens') r
    WHERE json_type(r.value, '$.url') = 'text' AND substr(r.value ->> '$.url', 1, 1) = '/' AND NOT (r.value ->> '$.url') REGEXP ':[A-Za-z_]' GROUP BY u) WHERE NOT EXISTS(SELECT 1 FROM 本, json_each(本.c, '$.screens')) ORDER BY k;
-- 画面の名前: URL の文字と数字を - でつないだ 40 字(空なら root)に、URL の SHA-256 の先頭 6 字
CREATE TABLE 名 AS SELECT 順, url, substr(ifnull((SELECT substr(group_concat(value, '-' ORDER BY key), 1, 40) FROM json_each(分ける(url, '[^\p{L}\p{N}]+')) WHERE value <> ''), ''), 1) AS slug FROM 画面;
CREATE TABLE 画 AS SELECT 順, url, ifnull(nullif(slug, ''), 'root') || '-' || substr(sha256(url), 1, 6) AS screen FROM 名;
CREATE TABLE 記 AS SELECT 順, url, screen, 道(道(道(道(e2e, 'screens'), screen), 'vrt'), '基準.json') AS f FROM 画, 本;
CREATE TABLE 録 AS SELECT *, CASE WHEN 在るか(f) THEN 読み解く(全文(f)) END AS o, CASE WHEN 在るか(f) THEN 形の外れ(道(skill, 'references/基準の記録.schema.json'), f) END AS 形 FROM 記, 本;
CREATE TABLE 利 AS SELECT CASE c ->> '$.user' WHEN '既定' THEN ifnull(users ->> '$[0]', 'なし') ELSE c ->> '$.user' END AS u FROM 本;
CREATE VIEW 写 AS SELECT r.順, w.key AS wk, s.key AS sk, r.url, r.screen, w.value AS width, s.value AS scheme, r.o,
    sha256(r.url || char(10) || w.value || char(10) || s.value) AS identity
  FROM 録 r, 本, json_each(本.c, '$.widths') w, json_each(本.c, '$.schemes') s;
CREATE VIEW 隠す(順, 次, sel) AS
  SELECT r.順, m.key, m.value ->> '$.selector' FROM 録 r, json_each(r.o, '$.masks') m
  UNION ALL SELECT r.順, 1000000 + e.key, e.value ->> '$.selector' FROM 録 r, 本, json_each(本.m, '$.masks') e WHERE e.value ->> '$.url' = r.url;
CREATE VIEW 計画 AS SELECT json_object('mode', c ->> '$.mode', 'e2eDir', e2e, 'repeats', CASE c ->> '$.mode' WHEN '比べる' THEN 1 ELSE 2 END,
    'captures', json((SELECT json_group_array(json_object('id', screen || '-' || width || 'px-' || scheme, 'identity', identity, 'screen', screen, 'url', url, 'width', width, 'scheme', scheme, 'user', (SELECT u FROM 利),
        'baselineFile', 'screens/' || screen || '/vrt/' || width || 'px-' || scheme || '.png', 'hasBaseline', json(CASE WHEN EXISTS(SELECT 1 FROM json_each(x.o, '$.items') i WHERE i.value ->> '$.identity' = x.identity) THEN 'true' ELSE 'false' END),
        'masks', json((SELECT json_group_array(sel ORDER BY 次) FROM (SELECT sel, min(次) AS 次 FROM 隠す h WHERE h.順 = x.順 GROUP BY sel)))) ORDER BY 順, wk, sk) FROM 写 x))) AS j FROM 本;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 終了 FROM (
  SELECT 1 a, '引数' 場所, '引数が足りない' 理由, '書き方: 決まり/まとめ.sql/撮影の計画.sql 一時:="<一時フォルダ>"' 直し方, 2 終了 FROM 引 WHERE tmp = ''
  UNION ALL SELECT 2, cf, cf || ' がない', '依頼を読み取る手順を先に行ってから、もう一度実行する', 2 FROM 本 WHERE NOT 在るか(cf)
  UNION ALL SELECT 3, cf, 'confirmed-request.json が形(確定した依頼)に合わない(' || (形の外れ(道(skill, 'references/確定した依頼.schema.json'), cf) ->> '$.lines[0]') || ')', 'confirmed-request.json を書いた手順をやり直す', 2 FROM 本 WHERE 形の外れ(道(skill, 'references/確定した依頼.schema.json'), cf) ->> '$.code' <> 0
  UNION ALL SELECT 4, e2e, e2e || ' がない(E2E テストの準備がない)', 'setting-up-e2e-test-harness で、アプリのリポジトリの e2e/ に E2E テストを実行する仕組みを作ってから、もう一度実行する', 2 FROM 本 WHERE NOT 在るか(e2e)
  UNION ALL SELECT 5, e2e, e2e || ' に ' || (SELECT group_concat(f, '、' ORDER BY k) FROM 無い物) || ' がない', iif((SELECT か FROM 入れれば続く), 'AI が、step 2-4 で、入れてよいかを 1 回だけ聞き、入れてから、この step を続ける', 'setting-up-e2e-test-harness で、アプリのリポジトリの e2e/ に E2E テストを実行する仕組みを作ってから、もう一度実行する'), iif((SELECT か FROM 入れれば続く), 127, 2) FROM 本 WHERE EXISTS(SELECT 1 FROM 無い物)
  UNION ALL SELECT 6, '画面', '撮る画面が決まらない(依頼に画面のパスがなく、e2e/info/準備情報.json の画面の一覧も空)', '依頼に、撮りたい画面のパス(例: /orders)を書いてから、もう一度実行する', 2 WHERE NOT EXISTS(SELECT 1 FROM 画面)
  UNION ALL SELECT 7, '利用者', '外れ: user: 「' || u || '」が e2e/lib/users.mjs の利用者の一覧にない。直し方: ' || (SELECT group_concat(value, '、' ORDER BY k) FROM (SELECT 'なし' AS value, -1 AS k UNION ALL SELECT value, key FROM 本, json_each(本.users))) || ' のどれかにする', NULL, 1 FROM 利, 本 WHERE u <> 'なし' AND NOT EXISTS(SELECT 1 FROM json_each(本.users) WHERE value = u)
  UNION ALL SELECT 8 + 順, f, f || ' が基準の記録の形に合わない(' || (形 ->> '$.lines[0]') || ')', '基準の記録を直すか、消してから、もう一度実行する', 2 FROM 録 WHERE 形 ->> '$.code' <> 0
  UNION ALL SELECT 100000, mf, 'masks.json が形(隠す箇所の記入)に合わない(' || (形の外れ(道(skill, 'references/隠す箇所の記入.schema.json'), mf) ->> '$.lines[0]') || ')', 'masks.json を書いた手順をやり直す', 2 FROM 本 WHERE 在るか(mf) AND 形の外れ(道(skill, 'references/隠す箇所の記入.schema.json'), mf) ->> '$.code' <> 0
) ORDER BY a;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', json_array(
    json_object('先', 解く(道(tmp, 'kit.json')), '形', '../references/準備の情報.schema.json', 'json', json_object('e2eDir', e2e, 'runScript', 'lib/run-e2e.mjs', 'users', json(users), 'screens', json((SELECT json_group_array(url ORDER BY 順) FROM 画面)))),
    json_object('先', 解く(道(tmp, 'plan.json')), '形', '../references/撮影の計画.schema.json', 'json', json(j))) FROM 本, 計画
  UNION ALL SELECT '形の外れ', json_object('理由', '{先} が形に合わない({最初})', '次', 'スクリプトの不具合なので、作者に伝える')
  UNION ALL SELECT '表示', json_array(json(j)) FROM 計画;
-- ■ 比べの件数.sql
-- 比べた写真の状態の並びから、同じ、差あり、そのほかの件数と、compare-shots の終了コード(すべての写真が「同じ」なら 0、ほかは 1)を決める。見た目の差.mjs の compareAll が judgeSync で動かす。入力: 状態(写真ごとの状態の字の並び)。次の手順の名前も決めるときは、動作({字: 動作の JSON の字の書き方})を追加する。動作が「比べる」なら報告、ほかは、安定しない写真があれば隠す箇所の決め、ないなら書く一覧の決め(nextStep が使う)
CREATE TABLE 要る入力 AS SELECT '状態' AS 名前;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 数 AS SELECT count(*) AS total, count(*) FILTER (WHERE value = '同じ') AS same, count(*) FILTER (WHERE value IN ('差あり', '大きさが違う')) AS diff FROM ファイル, json_each(中身) WHERE 名前 = '状態';
CREATE VIEW 出す物(名前, 中身) AS SELECT '件数', json_object('total', total, 'same', same, 'diff', diff, 'other', total - same - diff) FROM 数 UNION ALL SELECT '終了', iif(same = total, 0, 1) FROM 数
  UNION ALL SELECT '次の手順', json_quote(CASE
    WHEN (SELECT 中身 ->> '$.字' FROM ファイル WHERE 名前 = '動作') = '"比べる"' THEN '報告を書く'
    WHEN EXISTS (SELECT 1 FROM ファイル, json_each(中身) WHERE 名前 = '状態' AND value = '安定しない') THEN '隠す箇所を決める'
    ELSE '書く一覧を決める' END);
-- ■ 結果を書く.sql
-- 目的: 比べた結果のフォルダ(<一時>/result/)を、アプリのリポジトリの e2e/reports/見た目の差/ に書く。中身が同じなら書かず、違うときは、上書きの許しがあるときだけ、今回の中身に置き換える
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/まとめ.sql/結果を書く.sql --形 計画=../references/撮影の計画.schema.json:2:2 一時:="<一時フォルダ>" e2e:="<e2e のフォルダ>" 計画="<一時フォルダ>/plan.json" [上書き:=はい]
-- 終了: 0 は書いた。3 は、中身が同じで書かなかった。4 は、中身が違い、上書き:=はい がないので書かなかった(「違う:」の行)。2 は引数の誤りか、読むファイルがない
-- 消してよい: {"フォルダ":"{e2e}/reports/見た目の差","名前":"*.json"}
-- 消してよい: {"フォルダ":"{e2e}/reports/見た目の差","名前":"*.html"}
-- 消してよい: {"フォルダ":"{e2e}/reports/見た目の差","名前":".DS_Store"}
-- 消してよい: {"フォルダ":"{e2e}/reports/見た目の差/今の写真","名前":"*.png","空なら消す":true}
-- 消してよい: {"フォルダ":"{e2e}/reports/見た目の差/今の写真","名前":".DS_Store","空なら消す":true}
-- 消してよい: {"フォルダ":"{e2e}/reports/見た目の差/差の画像","名前":"*.png","空なら消す":true}
-- 消してよい: {"フォルダ":"{e2e}/reports/見た目の差/差の画像","名前":".DS_Store","空なら消す":true}
-- 2 つ以上の step が使う理由: 引数の違い
-- 案内: {"名": ["計画"], "ない": "報告の HTML を書く手順を先に行ってから、もう一度実行する"}
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE 引 AS SELECT ifnull((SELECT 値 FROM 値 WHERE 名前 = '一時'), '') AS tmp, ifnull((SELECT 値 FROM 値 WHERE 名前 = 'e2e'), '') AS e2e, (SELECT 値 FROM 値 WHERE 名前 = '上書き') IS 'はい' AS 上書き;
CREATE TABLE 本 AS SELECT tmp, e2e, 上書き, 道(tmp, 'result') AS src, 道(道(e2e, 'reports'), '見た目の差') AS dest FROM 引;
CREATE TABLE 今回 AS SELECT n.value AS rel, ハッシュ(道(src, n.value)) AS h FROM 本, json_each(一覧(src, 1)) n WHERE ファイルか(道(src, n.value));
-- 前: このスキルが書く形の名前(下の「消してよい」と同じ)のファイルだけを見る。ほかのファイルは、比べず、消さない
CREATE TABLE 前 AS SELECT rel, ハッシュ(道(dest, rel)) AS h FROM (SELECT dest, n.value AS rel, CASE WHEN instr(n.value, '/') THEN substr(n.value, 1, instr(n.value, '/') - 1) ELSE '' END AS d, substr(n.value, instr(n.value, '/') + 1) AS name FROM 本, json_each(一覧(dest, 1)) n)
  WHERE ((d = '' AND (name GLOB '*.json' OR name GLOB '*.html' OR name = '.DS_Store')) OR (d IN ('今の写真', '差の画像') AND instr(name, '/') = 0 AND (name GLOB '*.png' OR name = '.DS_Store'))) AND ファイルか(道(dest, rel));
CREATE VIEW 違い AS SELECT rel FROM (SELECT rel, h FROM 今回 EXCEPT SELECT rel, h FROM 前) UNION SELECT rel FROM (SELECT rel, h FROM 前 EXCEPT SELECT rel, h FROM 今回);
-- 状: 0 は書く、3 は同じ、4 は違うのに許しがない
CREATE VIEW 状 AS SELECT CASE WHEN NOT 在るか(dest) THEN 0 WHEN NOT EXISTS(SELECT 1 FROM 違い) THEN 3 WHEN NOT 上書き THEN 4 ELSE 0 END AS s FROM 本;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 2 FROM (
  SELECT 1 順, '引数' 場所, '引数が足りない' 理由, '書き方: 決まり/まとめ.sql/結果を書く.sql 一時:="<一時フォルダ>" e2e:="<e2e のフォルダ>" 計画="<一時フォルダ>/plan.json" [上書き:=はい]' 直し方 FROM 引 WHERE tmp = '' OR e2e = ''
  UNION ALL SELECT 2, src, src || ' に見た目の差のレポート.html か、' || 道(tmp, 'plan.json') || ' がない', '報告の HTML を書く手順を先に行ってから、もう一度実行する' FROM 本 WHERE NOT (在るか(道(src, '見た目の差のレポート.html')) AND 在るか(道(tmp, 'plan.json')))
  UNION ALL SELECT 3, 'e2e', 'e2e:= が、撮影の計画の e2eDir と違う', '撮影の計画の e2eDir を e2e:= に渡して、もう一度実行する' FROM 本 WHERE 解く(e2e) IS NOT 解く((SELECT 読み解く(中身) ->> '$.e2eDir' FROM ファイル WHERE 名前 = '計画'))
) ORDER BY 順;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', (SELECT json_group_array(json_object('先', 解く(道(dest, rel)), '元', 解く(道(src, rel)), '読み直す', json('true'))) FROM (SELECT rel FROM 今回 ORDER BY rel), 本) FROM 状 WHERE s = 0
  UNION ALL SELECT '消す', (SELECT json_group_array(解く(道(dest, rel))) FROM (SELECT rel FROM 前 WHERE rel NOT IN (SELECT rel FROM 今回) ORDER BY rel), 本) FROM 状 WHERE s = 0
  UNION ALL SELECT '書けない', json_object('理由', '{先} を書けない', '次', '書く先に書けるかを確かめてから、もう一度実行する')
  UNION ALL SELECT '表示', CASE s WHEN 0 THEN json_array('書いた: ' || dest || '(' || (SELECT count(*) FROM 今回) || ' ファイル)') WHEN 3 THEN json_array('変更なし: ' || dest)
      ELSE (SELECT json_group_array('違う: ' || rel) FROM (SELECT rel FROM 違い ORDER BY rel)) END FROM 状, 本
  UNION ALL SELECT '終了', s FROM 状 WHERE s > 0;
-- ■ 隠す箇所の確かめ.sql
-- 目的: 実行者が書いた隠す箇所の記入 masks-answer.json を、安定しない画面すべてへの答え、根拠の引用(リポジトリのファイルの行にある)、セレクタの字で確かめ、合うときは masks.json と masks-rounds.json を書く(形は --形 で確かめる)
-- 使い方: node ../共通/scripts/shared/確かめる.mjs 決まり/まとめ.sql/隠す箇所の確かめ.sql --基準 <アプリのリポジトリ> --任意 記入 --任意 結果 --任意 回数 --形 記入=<隠す箇所の記入.schema.json> --形 結果=<比べた結果.schema.json> --形 回数=<隠す箇所の決めの回数.schema.json> --終了 結果=2,2 --終了 回数=2,2 記入=<tmp>/masks-answer.json 結果=<tmp>/result/結果.json 回数=<tmp>/masks-rounds.json --出す masks=<tmp>/masks.json --出す rounds=<tmp>/masks-rounds.json
-- 終了: 0 は合った。1 は直せる外れ。2 は引数の誤りか、ファイルがないか読めない。3 は、答えが「いいえ」か「決まらない」か、隠す箇所を 2 回決めても安定しない画面が残る(中止)
CREATE TABLE 要る入力(名前 TEXT, 理由 TEXT, 直し方 TEXT);
INSERT INTO 要る入力 VALUES('記入', '引数が足りない', 'SKILL.md の step のコマンドの形で実行する'), ('結果', '引数が足りない', 'SKILL.md の step のコマンドの形で実行する'), ('回数', '引数が足りない', 'SKILL.md の step のコマンドの形で実行する');
CREATE TABLE 回 AS SELECT ifnull((SELECT 中身 ->> '$.rounds' FROM ファイル WHERE 名前 = '回数'), 0) n;
CREATE TABLE 不安定 AS SELECT min(i.key) k, i.value ->> 'url' url FROM ファイル f, json_each(f.中身, '$.items') i WHERE f.名前 = '結果' AND i.value ->> 'status' = '安定しない' GROUP BY 2;
CREATE TABLE 答え AS SELECT a.key k, a.value ->> 'url' url, a.value ->> 'answer' answer FROM ファイル f, json_each(f.中身, '$.answers') a WHERE f.名前 = '記入';
CREATE TABLE 隠す AS SELECT m.key k, m.value ->> 'url' url, m.value ->> 'selector' s, m.value ->> 'file' f, m.value ->> 'line' n, m.value ->> 'quote' q FROM ファイル x, json_each(x.中身, '$.masks') m WHERE x.名前 = '記入';
CREATE TABLE 外れ(a INTEGER, b INTEGER, c INTEGER, 場所 TEXT, 理由 TEXT, 直し方 TEXT);
INSERT INTO 外れ SELECT 1, k, 0, 'answers', '安定しない画面 ' || url || ' への答えが ' || (SELECT count(*) FROM 答え a WHERE a.url = u.url) || ' 件', '1 件にする' FROM 不安定 u WHERE (SELECT count(*) FROM 答え a WHERE a.url = u.url) <> 1;
INSERT INTO 外れ SELECT 2, k, 0, 'answers', url || ' は安定しない画面でない', '答えを消す' FROM 答え WHERE url NOT IN (SELECT url FROM 不安定);
INSERT INTO 外れ SELECT 3, k, 0, 'masks', url || ' の答えが「はい」なのに、隠す箇所がない', '隠す要素のセレクタと根拠を追加する' FROM 答え a WHERE answer = 'はい' AND NOT EXISTS(SELECT 1 FROM 隠す m WHERE m.url = a.url);
INSERT INTO 外れ SELECT 3, k, 0, 'masks', url || ' の答えが「' || answer || '」なのに、隠す箇所がある', '隠す箇所を消す' FROM 答え a WHERE answer <> 'はい' AND EXISTS(SELECT 1 FROM 隠す m WHERE m.url = a.url);
-- CSS の規則を壊す字を持つセレクタ。一時のテストが CSS に差し込むため
INSERT INTO 外れ SELECT 4, k, 0, 'masks', 'セレクタ ' || s || ' が、CSS の規則を壊す文字を持つ', '要素を指す CSS のセレクタだけにする' FROM 隠す WHERE s REGEXP '[{};@\\]|/\*' OR s REGEXP '^\s|\s$';
-- 根拠の引用(共有の まとめ.sql/つながり.sql の引用と同じ分け方。基準はアプリのリポジトリ)
INSERT INTO 外れ SELECT 5, k, 0, '/masks/' || k || CASE 種 WHEN 1 THEN '/quote' WHEN 2 THEN '/file' WHEN 3 THEN '/line' ELSE '/quote' END,
    CASE 種 WHEN 1 THEN '引用の欄がないか、空' WHEN 2 THEN 'ファイル ' || f || ' がない' WHEN 3 THEN f || ' は ' || 字(行の数(基準内(f))) || ' 行で、' || 字(n) || ' 行がない' ELSE f || ' の ' || 字(n) || ' 行に引用がない' END,
    CASE 種 WHEN 1 THEN '行にある文を書く' WHEN 2 THEN 'パスを直す' WHEN 3 THEN '行の番号を直す' ELSE '行の番号か引用を直す' END
  FROM (SELECT 隠す.*, CASE WHEN そろえ(q) = '' THEN 1 WHEN 全文(基準内(f)) IS NULL THEN 2 WHEN n > 行の数(基準内(f)) THEN 3 WHEN instr(そろえ(行の文(基準内(f), n)), そろえ(q)) = 0 THEN 4 END 種 FROM 隠す) WHERE 種 IS NOT NULL;
CREATE TABLE 止める AS SELECT group_concat(url || '(' || answer || ')', '、') 画面 FROM (SELECT url, answer FROM 答え WHERE answer <> 'はい' ORDER BY k);
CREATE TABLE ある AS SELECT (SELECT count(*) FROM ファイル WHERE 名前 IN ('記入', '結果')) = 2 ok;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 終了 FROM (
  SELECT '引数' 場所, 'masks-answer.json か result/結果.json がない' 理由, '隠す箇所の記入を書いてから、もう一度実行する' 直し方, 2 終了, 0 a, 0 b FROM ある WHERE NOT ok
  UNION ALL SELECT '回数', '隠す箇所を 2 回決めても、写真が安定しない画面が残る', '結果.json の、状態が「安定しない」の項目の備考を読み、動き続ける部品、書体の読み込みの遅れ、外部の画像の読み込みの遅れのどれが原因かを確かめて直してから、もう一度実行する', 3, 0, 0 FROM ある, 回 WHERE ok AND n >= 2
  UNION ALL SELECT '基準', '基準フォルダ(アプリのリポジトリ)がない', 'フォルダのパスを直す', 2, 0, 0 FROM ある, 回 WHERE ok AND n < 2 AND NOT フォルダか('.')
  UNION ALL SELECT 場所, 理由, 直し方, 1, a, b FROM 外れ, ある, 回 WHERE ok AND n < 2 AND フォルダか('.')
  UNION ALL SELECT '答え', '安定しない画面 ' || 画面 || ' に、実行のたびに値が変わる表示を描く要素を見つけられない(動きや書体や読み込みの遅れが原因の恐れ)', 'その画面の写真が揺れる原因を、画面のコードと e2e/work/.e2e の記録で確かめ、直してから、もう一度実行する', 3, 0, 0
    FROM 止める, ある, 回 WHERE 画面 IS NOT NULL AND ok AND n < 2 AND フォルダか('.') AND NOT EXISTS(SELECT 1 FROM 外れ)
) ORDER BY a, b;
-- 書くのは、問題がないときだけ
CREATE VIEW 出す物(名前, 中身) AS SELECT 'masks', 中身 FROM ファイル WHERE 名前 = '記入' AND NOT EXISTS(SELECT 1 FROM 問題)
  UNION ALL SELECT 'rounds', json_object('rounds', n + 1) FROM 回 WHERE NOT EXISTS(SELECT 1 FROM 問題);
