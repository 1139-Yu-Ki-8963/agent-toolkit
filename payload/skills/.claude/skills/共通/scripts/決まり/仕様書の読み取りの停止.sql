-- 仕様書をブラウザで測る.js が、JSON か HTML を読めないとき、HTML に埋めた欄がないか JSON でないときの止まる文を決める。道と誤りの字は、NUL を SQL に通さないため、{道} {HTML} {誤り} {欄} の印にして呼ぶ側が入れる
-- 入力: 種(値: JSON、HTML、欄なし、欄の字)
-- 出す物: 停止([文, 次にすること, 終了コード])
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 停止(種 TEXT, 文 TEXT, 次 TEXT, 終了 INTEGER DEFAULT 8);
INSERT INTO 停止(種, 文, 次) VALUES
  ('JSON', '{道} を読めない({誤り})', 'テストケースの JSON のパスと読む権限を確かめてから、もう一度実行する'),
  ('HTML', '{HTML} を読めない({誤り})', 'HTML のパスと読む権限を確かめてから、もう一度実行する'),
  ('欄なし', '{HTML} に {欄} の欄がない', 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/HTMLを作る.mjs" で HTML を作り直してから、もう一度実行する'),
  ('欄の字', '{HTML} の {欄} の欄を JSON として読めない', 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/HTMLを作る.mjs" で HTML を作り直してから、もう一度実行する');
CREATE VIEW 出す物(名前, 中身) AS SELECT '停止', json_array(文, 次, 終了) FROM 停止 WHERE 種 = (SELECT 値 FROM 値 WHERE 名前 = '種');
