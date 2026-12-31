-- 既にある spec.db を開けるかと、版がスキルの版と同じかを決める。台帳の部品.mjs の openLedger が、開いて調べた事実だけを渡す。値「道」(理由に出すパス)、「あるか」(ファイルがあれば 1)、「版の正」(スキルの版)、「版」(db_meta の schema_version の字。行がなければ渡さない)、「誤り」(開くか読むときの誤りの文の 1 行目)を受ける。「道」「版」「誤り」は、NUL と片方だけのサロゲートが SQL で変わらないように、JSON の字の中身の書き方で渡す
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 道(p) AS SELECT 値 FROM 値 WHERE 名前 = '道';
CREATE VIEW 開けない(訳) AS
  SELECT 値 FROM 値 WHERE 名前 = '誤り'
  UNION ALL SELECT '版がない' WHERE NOT EXISTS (SELECT 1 FROM 値 WHERE 名前 IN ('版', '誤り'));
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT 'spec.db', p || ' がない', 'spec.db のパスを確かめてから、もう一度実行する', 1 FROM 道 WHERE NOT EXISTS (SELECT 1 FROM 値 WHERE 名前 = 'あるか' AND 値 = '1')
  UNION ALL SELECT 'spec.db', p || ' を spec.db として開けない(' || 訳 || ')', 'spec.db のパスと中身を確かめてから、もう一度実行する', 1
    FROM 道, 開けない WHERE EXISTS (SELECT 1 FROM 値 WHERE 名前 = 'あるか' AND 値 = '1')
  UNION ALL SELECT 'spec.db', p || ' の版(schema_version ' || v.値 || ')が、スキルの版(' || s.値 || ')と違う', 'この spec.db を作ったスキルの版に合わせるか、別の仕様管理のフォルダを指定してから、もう一度実行する', 1
    FROM 道, 値 v, 値 s WHERE v.名前 = '版' AND s.名前 = '版の正' AND v.値 <> s.値;
