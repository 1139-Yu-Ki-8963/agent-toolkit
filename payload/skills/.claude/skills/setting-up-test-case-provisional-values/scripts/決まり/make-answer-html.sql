-- 仮の材料を見る画面。入力は 仮ごとの材料の一覧.json(形は、定義の 形の確かめ で先に確かめる)
CREATE TABLE m AS SELECT key AS i, value AS v, value ->> '$."仮の番号"' AS n FROM 入力, json_each(j, '$."材料"');
CREATE TABLE fresh AS SELECT d.value ->> '$."仮の番号"' AS n, d.value ->> '$."決めた値"' AS x, d.key AS i FROM ファイル, json_each(本文, '$."決めた値"') d WHERE 名='決めた値' AND 本文 IS NOT NULL AND d.value ->> '$."由来"'='今回の答え';
CREATE VIEW card AS SELECT i, '<section class="card so-card" data-n="'||n||'">
<h2>仮-'||n||'</h2>
<dl>
<dt>テストベースのどこが読めなかったか</dt><dd>'||esc(v ->> '$."テストベースのどこが読めなかったか"')||'</dd>
<dt>今の仮に決めた中身</dt><dd>'||esc(v ->> '$."仮に決めた中身"')||'</dd>
<dt>確かめる相手</dt><dd>'||esc(v ->> '$."確かめる相手"')||'</dd>
<dt>使うテストケースの ID</dt><dd>'||coalesce(nullif((SELECT group_concat('<span class="tcid">'||esc(value)||'</span>', '、' ORDER BY key) FROM json_each(v, '$."使うテストケースの ID"')),''),'なし')||'</dd>
<dt>値が入る文</dt><dd>'||esc(v ->> '$."値が入る文"')||'</dd>'||CASE WHEN v ->> '$."前の決定"' IS NOT NULL THEN '
<dt>前の回に決めた値</dt><dd>'||esc(v ->> '$."前の決定"."決めた値"')||'</dd>
<dt>今回の新しい値</dt><dd>'||esc(coalesce((SELECT x FROM fresh f WHERE f.n=m.n ORDER BY f.i DESC LIMIT 1),'まだない'))||'</dd>' ELSE '' END||'
</dl>
</section>' AS h FROM m;
CREATE VIEW 出力 AS SELECT json_object(
  '中止', CASE WHEN NOT EXISTS (SELECT 1 FROM m) THEN json_object('理由','仮ごとの材料が 0 件である','次','聞く仮がないときは、この HTML を作らず次へ進む') END,
  'n', (SELECT count(*) FROM m),
  'cards', (SELECT group_concat(h, char(10) ORDER BY i) FROM card),
  'css', (SELECT rtrim(本文, ' '||char(9,10,13)) FROM ファイル WHERE 名='css'),
  'js', (SELECT rtrim(本文, ' '||char(9,10,13)) FROM ファイル WHERE 名='js')
) AS json;
