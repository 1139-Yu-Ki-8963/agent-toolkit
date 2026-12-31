-- ほかの決まりが「-- 先に:」で読む部品。書き出す.mjs の --確かめ で渡した JSON を、読めるか、形に合うかで確かめる
-- 使う決まりは、表「読む物」(順, 名, 書く元, 形, 形の終了, 任意)を作り、ビュー「読めない物」の行を「問題」に入れる。任意が 1 の物は、ファイルがないときに飛ばす
CREATE VIEW 読めない物(順, 場所, 理由, 直し方, 終了) AS
  SELECT 順, 路, CASE WHEN 誤り IS NOT NULL THEN 路 || ' を読めない(' || 誤り || ')。' ELSE 路 || ' が形のファイル ' || 形 || '.schema.json に合わない(' || 点 || ')。' END,
    書く元 || ' で ' || 名前(路) || ' を書き直してから、もう一度実行する。', CASE WHEN 誤り IS NOT NULL THEN 2 ELSE 形の終了 END
  FROM (SELECT 順, 書く元, 形, 形の終了, 任意, (SELECT 値 FROM 値 WHERE 名前 = 名 || 'のパス') AS 路, (SELECT 値 FROM 値 WHERE 名前 = 名 || 'の誤り') AS 誤り,
    (SELECT group_concat(CASE WHEN e.key < 5 THEN replace(e.value, '中身 の ', '') ELSE 'ほか ' || (json_array_length(f.中身) - 5) || ' 件' END, ' / ' ORDER BY e.key) FROM ファイル f, json_each(f.中身) e WHERE f.名前 = 名 || 'の外れ' AND e.key < 6) AS 点 FROM 読む物)
  WHERE (誤り IS NOT NULL AND NOT (任意 AND NOT 在るか(路))) OR (誤り IS NULL AND 点 IS NOT NULL);
