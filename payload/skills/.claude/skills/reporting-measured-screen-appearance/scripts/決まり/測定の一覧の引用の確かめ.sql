-- 目的: 測定の一覧の、利用者の根拠の引用が、アプリのリポジトリのファイルのその行にあるかを確かめる(引用の合否は、共有の つながり.sql が決める)。measure-screens.mjs が、書いた直後に流す
-- 引数: スキルのフォルダ:=<SKILL.md があるフォルダ> プロジェクト:=<アプリのリポジトリ> 一覧=<測定の一覧.json>
-- 終了コード: 2 は、引用がファイルの行と合わない
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('スキルのフォルダ'), ('プロジェクト'), ('一覧');
CREATE TABLE 場 AS SELECT (SELECT 値 FROM 値 WHERE 名前 = 'スキルのフォルダ') AS skill, (SELECT 値 FROM 値 WHERE 名前 = 'プロジェクト') AS project;
-- つながりの一覧の配列は、画面ごとの根拠を指すので、1 つの配列に集めてから渡し、外れの場所を元の場所に戻す。根拠が null の画面には引用がない
CREATE TABLE 根拠 AS SELECT row_number() OVER (ORDER BY s.key) - 1 AS i, s.key AS 画面, s.value -> '$.利用者.根拠' AS v FROM ファイル, json_each(中身, '$.測った画面') s WHERE 名前 = '一覧' AND json_type(s.value, '$.利用者.根拠') = 'object';
CREATE TABLE 結果 AS SELECT 決まりの結果(skill || '/scripts/shared/つながり.sql', json_object('一覧', json_object('中身', json(json_set(全文(skill || '/references/測定の一覧.つながり.json'), '$.つながり[0].配列', '/行'))),
  '中身', json_object('中身', json_object('行', json((SELECT json_group_array(json(v) ORDER BY i) FROM 根拠))))), project) AS r FROM 場;
CREATE TABLE 外れ AS SELECT p.key AS k, '/測った画面/' || 画面 || '/利用者/根拠' || substr(p.value ->> '場所', length('/行/' || i) + 1) || ': ' || (p.value ->> '理由') || '。直し方: ' || (p.value ->> '直し方') AS 文
  FROM 結果, json_each(r, '$.問題') p JOIN 根拠 ON (p.value ->> '場所') LIKE '/行/' || i || '/%';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT パス, 名前(パス) || ' の引用が、アプリのリポジトリのファイルの行と合わない(' || (SELECT group_concat(文, '、') FROM (SELECT 文 FROM 外れ ORDER BY k LIMIT 3)) || ')。',
  'アプリのリポジトリの文書を、実行の間に変えずに、もう一度依頼する。', 2 FROM ファイル WHERE 名前 = '一覧' AND EXISTS (SELECT 1 FROM 外れ);
