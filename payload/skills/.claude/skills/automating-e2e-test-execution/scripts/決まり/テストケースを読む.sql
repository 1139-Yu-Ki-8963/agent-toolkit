-- 場所のファイルが指すテストケースの JSON(か、道を直接渡した JSON)を読み、形の外れを出す。先頭の BOM は除いて読む。形は shared/テストケース.sql に確かめさせる
-- 使い方: 決まりの行「-- 先に: 決まり/テストケースを読む.sql」で読み、表「元を読む」に (置, 直, スキル) を 1 行入れる。置は場所のファイルの道(直を渡すときは NULL)
-- 表「元」の列: 道(テストケースの JSON の道)、j(中身)、置の理由(場所のファイルから道を得られない理由)、外れ(JSON を読めない理由か、形の外れの文の配列)
CREATE TABLE 元を読む(置 TEXT, 直 TEXT, スキル TEXT);
CREATE TABLE 元(置 TEXT, 道 TEXT, j TEXT, 置の理由 TEXT, 外れ TEXT);
CREATE VIEW 元の置 AS SELECT 置, 直, スキル, 全文(置) AS 置字, 読み解く(ltrim(全文(置), char(65279))) AS 置j FROM 元を読む;
CREATE VIEW 元の指 AS SELECT *, coalesce(直, CASE WHEN json_type(置j, '$."テストケースの JSON"') = 'text' THEN nullif(刈る(置j ->> '$."テストケースの JSON"'), '') END) AS 道 FROM 元の置;
CREATE VIEW 元の中 AS SELECT *, 全文(道) AS 字, 読み解く(ltrim(全文(道), char(65279))) AS j FROM 元の指;
CREATE TRIGGER 元を作る AFTER INSERT ON 元を読む BEGIN
  INSERT INTO 元 SELECT 置, 道, j,
    CASE WHEN 直 IS NOT NULL THEN NULL
      WHEN 置j IS NULL THEN 置 || ' を JSON として読めない(' || coalesce(読めない理由(置), JSONの誤り(置), 'ENOENT') || ')'
      WHEN 道 IS NULL THEN 置 || ' に、欄「テストケースの JSON」の値がない' END,
    CASE WHEN 道 IS NULL THEN NULL
      WHEN j IS NULL THEN json_array(道 || ' を JSON として読めない(' || coalesce(読めない理由(道), JSONの誤り(道), 'ENOENT') || ')')
      ELSE 決まりの結果(スキル || '/scripts/shared/テストケース.sql', json_object('元', json_object('中身', json(j)), '元のパス', json_object('値', 道), 'スキルのフォルダ', json_object('値', スキル)), '.') -> '$."出す物"."行"' END
  FROM 元の中;
END;
