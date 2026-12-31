-- 使い方: node 確かめる.mjs 道具 "<SKILL.md があるフォルダ>" [--prepare|--installed|--installed-again](この決まりは 道具 が読む)
-- 道具が足りないか、版が違うかを決める。事実は 確かめる.mjs が書く(道具、道具のファイル、ブラウザ)
CREATE VIEW 足りない(順, 名前) AS
  SELECT t.順, t.名前 FROM 道具 t
  WHERE (t.区分 = '前提' AND t.コマンド IS NOT 1)
     OR (t.区分 <> '前提' AND (
          t.見つかった版 IS NOT t.要る版
          OR NOT EXISTS (SELECT 1 FROM 道具のファイル f WHERE f.順 = t.順 AND f.在る = 1)
          -- ブラウザの本体を要るのは、ブラウザのパッケージと、そのパッケージが表にないときの playwright
          OR ((t.名前 = '@playwright/browser-chromium' OR (t.名前 = 'playwright' AND NOT EXISTS (SELECT 1 FROM 道具 b WHERE b.名前 = '@playwright/browser-chromium')))
              AND NOT EXISTS (SELECT 1 FROM ブラウザ w WHERE w.順 = t.順 AND w.本体 = 1 AND (t.名前 <> '@playwright/browser-chromium' OR w.画面なし = 1)))
        ));
-- 断るのは 合格.sql のトリガー。ビュー「問題」に行があるあいだ、表「合格」に行は入らない
CREATE VIEW 問題(順, 理由) AS SELECT 順, '道具が足りないか、版が違う' FROM 足りない;
