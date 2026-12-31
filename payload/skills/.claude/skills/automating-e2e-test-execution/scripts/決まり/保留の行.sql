-- 保留の行の確かめ(決まり/結果の書き出し.sql と 決まり/終わりの条件.sql が「先に」で読む)。保留の行は 4 点とも通る(役割か所属を決めていない提案を持つ保留(テストケースの修正の提案)の行だけは、1 点目が外れてもよい)。
-- 保留(テストケースの修正の提案)の行は、突き合わせ.json の提案に同じ ID の行を持つ。読む側が、表 保仕(仕分けの行)、保案(提案の ID と根拠)、保名(2 つのファイルの名前)に行を入れ、ビュー 保違 を読む
CREATE TABLE 保仕(n INTEGER, id TEXT, 分 TEXT, 点 TEXT);
CREATE TABLE 保案(id TEXT, 根拠 TEXT);
CREATE TABLE 保名(仕 TEXT, 突 TEXT);
CREATE VIEW 保違(n, k, 文) AS
  SELECT s.n, 1, x.仕 || ': ' || s.id || ': 分類が「' || s.分 || '」で、4 点の点検が「' || s.点 || '」' FROM 保仕 s, 保名 x
    WHERE s.分 GLOB '保留(*' AND s.点 <> '操作する人 通った、事前データと場面 通った、手順のとおり 通った、確かめる文 通った'
      AND NOT (s.分 = '保留(テストケースの修正の提案)' AND s.点 GLOB '操作する人 外れた、*'
        AND EXISTS (SELECT 1 FROM 保案 a WHERE a.id = s.id AND instr(a.根拠, 'テストケースが役割か所属を決めていない') = 1))
  UNION ALL SELECT s.n, 2, x.仕 || ': ' || s.id || ': 分類が保留(テストケースの修正の提案)で、' || x.突 || ' の欄「テストケースの修正の提案」にこの ID の行がない' FROM 保仕 s, 保名 x
    WHERE s.分 = '保留(テストケースの修正の提案)' AND NOT EXISTS (SELECT 1 FROM 保案 a WHERE a.id = s.id);
