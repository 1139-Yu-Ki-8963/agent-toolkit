-- 依頼の文の引用から値を取り出す共通(決まり/read-request.sql と 決まり/declare.sql が「-- 後に:」で流す)。取り出せないときは NULL
-- 使う決まりが作る物: 引用(k, q)。k は欄の名前、q は引用
-- パスは、「/」を持つ最初の語か、なければ 1〜5 字の拡張子で終わる最初の語(文末のピリオドは除く)。URL は最初の http(s) の URL。幅は最初の「<数>px」の数。範囲は、`でくくった語か、なければ引用の全体
CREATE VIEW パスの語 AS SELECT k, j.key AS i, rtrim(j.value, '.') AS w FROM 引用, json_each(全部の語('[^\s"''`、。，,;；:：()（）「」『』<>]+', q)) j;
CREATE VIEW 取り出し(k, 道, URL, 幅, 範囲) AS SELECT k,
  COALESCE((SELECT w FROM パスの語 p WHERE p.k = 引用.k AND instr(w, '/') > 0 ORDER BY i LIMIT 1), (SELECT w FROM パスの語 p WHERE p.k = 引用.k AND regexp('\.[A-Za-z0-9]{1,5}$', w) ORDER BY i LIMIT 1)),
  rtrim(全部の語('https?://[^\s"''`、。，)）」』<>]+', q) ->> '$[0]', '.,;'),
  CAST(全部の語('(\d{2,5})\s*[pP][xX]', q) ->> '$[0]' AS INTEGER),
  刈る(COALESCE(全部の語('`([^`]+)`', q) ->> '$[0]', q)) FROM 引用;
