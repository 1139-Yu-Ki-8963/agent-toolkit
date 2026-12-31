-- 目的: collect-inventory.mjs が、ファイルの中を読まずに保留の「読めないファイル」に入れるかと、そのなぜと、人が渡すものを決める
-- 入力: 中身の ファイル({読み方: 文、宣言、クラスの定義、文書のどれか, 大きさ(バイト), バイトの0(読んだあとだけ), 拡張子(宣言のときだけ)})
-- 出す物: 保留({種類, なぜ, 人が渡すもの}。読めるときは null)
CREATE TABLE 要る入力 AS SELECT 'ファイル' AS 名前;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 事 AS SELECT 中身 ->> '$."読み方"' AS 読み方, 中身 ->> '$."大きさ"' AS 大きさ, 中身 ->> '$."バイトの0"' AS ゼロ, 中身 ->> '$."拡張子"' AS 拡張子 FROM ファイル WHERE 名前 = 'ファイル';
CREATE VIEW 外れ(順, なぜ, 人が渡すもの) AS
  SELECT 1, '2 MB を超える', 'ファイルの中の見た目の値と部品' FROM 事 WHERE 読み方 = '文' AND 大きさ > 2 * 1024 * 1024
  UNION ALL SELECT 2, 'バイトの 0 を持つので、文として読めない', 'ファイルの中の見た目の値と部品' FROM 事 WHERE 読み方 = '文' AND ゼロ = 1
  UNION ALL SELECT 3, '字下げで書く sass は、宣言に分けられない', 'ファイルの中の見た目の値' FROM 事 WHERE 読み方 = '宣言' AND 拡張子 = '.sass'
  UNION ALL SELECT 4, '8 MB を超える', 'ファイルの中のクラスの定義' FROM 事 WHERE 読み方 = 'クラスの定義' AND 大きさ > 8 * 1024 * 1024
  UNION ALL SELECT 5, '2 MB を超える', 'ファイルの中のデザインの語' FROM 事 WHERE 読み方 = '文書' AND 大きさ > 2 * 1024 * 1024;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '保留', ifnull((SELECT json_object('種類', '読めないファイル', 'なぜ', なぜ, '人が渡すもの', 人が渡すもの) FROM 外れ ORDER BY 順 LIMIT 1), 'null');
