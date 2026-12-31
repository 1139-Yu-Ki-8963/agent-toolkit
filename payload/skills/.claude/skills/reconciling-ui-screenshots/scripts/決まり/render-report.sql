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
  || '<p class="so-sub">このページは見るだけで、承認はチャットで答える。</p>' || char(10) || '<div class="cards">' || char(10) || coalesce((SELECT group_concat(s, char(10) ORDER BY k) FROM 書く字), '') || char(10) || '</div>' AS body FROM 元 WHERE 確認;

CREATE VIEW 出力 AS SELECT json_object('題', CASE WHEN 確認 THEN '基準の画像の確認' ELSE '見た目の差のレポート' END,
  'body', CASE WHEN 確認 THEN (SELECT body FROM 確認の本体) ELSE (SELECT body FROM 結果の本体) END) AS json FROM 元;
