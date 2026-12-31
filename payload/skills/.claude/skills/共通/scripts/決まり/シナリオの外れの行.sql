-- ../shared/シナリオ.sql のあとに並べる。シナリオの外れの行(形の外れがあるときは形の外れだけ)を、ビュー「シの文」(順, 行)にする
CREATE VIEW シの文(順, 行) AS SELECT row_number() OVER (ORDER BY g, a, i, b, c), 行 FROM (
  SELECT 0 AS g, e.key AS a, 0 AS i, 0 AS b, 0 AS c, substr(e.value, length('中身 の ') + 1) || '。直し方: ' || CASE WHEN e.value GLOB '*: 必須の欄がない' THEN '欄を足す' WHEN e.value GLOB '*: 形にない欄がある' THEN '欄を消す(欄の名前が形と合うかも確かめる)'
      WHEN e.value GLOB '*: 値が空' OR e.value GLOB '*: 文字列が * 文字未満' THEN '値を直す(空にしない)' WHEN e.value GLOB '*: 配列の要素が * 件未満' THEN '要素を足す' ELSE '値を直す' END AS 行
    FROM 呼び名 n, ファイル f, json_each(f.中身) e WHERE f.名前 = n.名 || 'の外れ'
  UNION ALL SELECT 1, a, i, b, c, 文 FROM 外れ WHERE NOT EXISTS (SELECT 1 FROM 呼び名 n, ファイル f WHERE f.名前 = n.名 || 'の外れ' AND json_array_length(f.中身) > 0));
