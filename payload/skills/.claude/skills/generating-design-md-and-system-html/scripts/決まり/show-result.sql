-- 成果物の表示を出す。spec は npm の新しい版の仕様の確かめの結果、result は DESIGN.md とデザインシステムの HTML の作成の結果。
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/show-result.sql mode:=spec latest:=<版> form-version:=<版> differs:=<true|false>
--         node ../共通/scripts/shared/書き出す.mjs 決まり/show-result.sql mode:=result status:=<書く|変更なし> design:=<DESIGN.md> html:=<HTML> excluded:=<件数> [banned-line:=<禁止語の確かめの行>]
-- 2 つ以上の step が使う理由: 引数の違い
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW v AS SELECT
  ifnull((SELECT 値 FROM 値 WHERE 名前 = 'mode'), '') AS mode,
  ifnull((SELECT 値 FROM 値 WHERE 名前 = 'latest'), '') AS latest,
  ifnull((SELECT 値 FROM 値 WHERE 名前 = 'form-version'), '') AS form,
  ifnull((SELECT 値 FROM 値 WHERE 名前 = 'differs'), '') AS differs,
  ifnull((SELECT 値 FROM 値 WHERE 名前 = 'status'), '') AS status,
  ifnull((SELECT 値 FROM 値 WHERE 名前 = 'design'), '') AS design,
  ifnull((SELECT 値 FROM 値 WHERE 名前 = 'html'), '') AS html,
  ifnull((SELECT 値 FROM 値 WHERE 名前 = 'excluded'), '') AS excluded,
  ifnull((SELECT 値 FROM 値 WHERE 名前 = 'banned-line'), '') AS banned;
CREATE VIEW 共通(cmd) AS SELECT 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/show-result.sql" ';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '引数 ' || 値 || ' を読めない。', 'assets/手順の進め方/結果の表示.md の形で、もう一度実行する。', 2 FROM 値 WHERE 名前 = '余り'
  UNION ALL SELECT '引数', 'spec の引数が足りない。', cmd || 'mode:=spec latest:=<最新版> form-version:=<形の版> differs:=<true|false> の形で、もう一度実行する。', 2 FROM v, 共通 WHERE mode = 'spec' AND (latest = '' OR form = '' OR differs NOT IN ('true', 'false'))
  UNION ALL SELECT '引数', '表示の 1 つ目の引数 mode が spec か result でない。', cmd || 'mode:=spec か mode:=result の形で、もう一度実行する。', 2 FROM v, 共通 WHERE mode NOT IN ('spec', 'result')
  UNION ALL SELECT '引数', 'status(書く か 変更なし)、design、html、excluded(件数)がそろっていない。', cmd || 'mode:=result status:=<書く|変更なし> design:="<DESIGN.md のパス>" html:="<HTML のパス>" excluded:=<件数> の形で、もう一度実行する。', 2 FROM v, 共通
    WHERE mode = 'result' AND (status NOT IN ('書く', '変更なし') OR design = '' OR html = '' OR NOT excluded REGEXP '^\d+$')
  UNION ALL SELECT design, design || ' を読めない。', 'DESIGN.md のパスを確かめてから、もう一度実行する。', 2 FROM v WHERE mode = 'result' AND 全文(design) IS NULL
  UNION ALL SELECT '引数', 'banned-line(決まり/check-written-files.sql の標準出力の「禁止語の確かめ:」で始まる行)がないか、決めた形でない。', '決まり/check-written-files.sql の標準出力の「禁止語の確かめ:」で始まる行を、1 字も変えずに banned-line:= に渡して、もう一度実行する。', 2 FROM v
    WHERE mode = 'result' AND status = '書く' AND NOT banned REGEXP '^禁止語の確かめ: (?:通った|飛ばした\(.+\)|対象なし\(.+\))$';
CREATE VIEW 規則(n) AS SELECT count(*) FROM v, json_each(分ける(全文(design), '\n')) AS l
  WHERE mode = 'result' AND l.value REGEXP '^### (Colors|Typography|Layout|Elevation|Shapes|Motion|Components|Accessibility)-\d{2,}: ' AND instr(l.value, '(消した規則)') = 0;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '表示', CASE
    WHEN mode = 'spec' AND latest = form THEN '[]'
    WHEN mode = 'spec' AND differs = 'true' THEN json_array('npm の @google/design.md の新しい版 ' || latest || ' は、仕様が DESIGN.md の形を作った版 ' || form || ' と違います。' || form || ' の道具で検査して進めます。新しい版の仕様に合わせるには、スキルの更新が要ります。')
    WHEN mode = 'spec' THEN json_array('npm に @google/design.md の新しい版 ' || latest || ' がありますが、仕様は DESIGN.md の形を作った版 ' || form || ' と同じです。' || form || ' のまま進めます。')
    ELSE json_array(
      CASE WHEN status = '書く' THEN 'DESIGN.md を書きました。規則は ' || (SELECT n FROM 規則) || ' 件です。DESIGN.md: ' || design ELSE 'DESIGN.md は、決定の記録から変わる箇所がなく、書き換えませんでした。DESIGN.md: ' || design END,
      'デザインシステムの HTML: ' || html,
      'DESIGN.md に入れなかった決まり: ' || excluded || ' 件',
      CASE WHEN status = '書く' THEN banned ELSE '禁止語の確かめ: 対象なし(DESIGN.md を書き換えなかった)' END,
      '次は、checking-ui-against-design-md で、この DESIGN.md と画面を突き合わせできます。')
    END FROM v;
