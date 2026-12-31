-- つながりの一覧の形の外れの文と終了コード。確かめる.mjs の runLinks が流す。材料は {外れ: [{道, 文}]}(Ajv の instancePath と message)
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE VIEW 出す物(名前, 中身)
AS SELECT '行', json_group_array(iif(x.value ->> '$."道"' = '', '/', x.value ->> '$."道"') || ': つながりの一覧の形が違う(' || (x.value ->> '$."文"') || ')。直し方: 一覧の欄を内蔵の形に合わせる' ORDER BY x.key)
  FROM ファイル f, json_each(f.中身, '$."外れ"') x WHERE f.名前 = '材料'
UNION ALL SELECT '終了', '2'
-- つながりの一覧の形(JSON Schema)。欄の順は、外れの順になる。配列 と 先の欄 の pattern は、欄の名前だけを書いた誤りを先に見つけるため、「/」で始まる JSON のパスだけを受ける
UNION ALL SELECT '形', '{"type":"object","additionalProperties":false,"required":["つながり"],"properties":{"外れの案内":{"type":"object","additionalProperties":false,"required":["理由","次にすること"],"properties":{"理由":{"type":"string","minLength":1},"次にすること":{"type":"string","minLength":1}}},"つながり":{"type":"array","items":{"type":"object","oneOf":[{"type":"object","additionalProperties":false,"required":["種類","配列","欄","先のファイル","先の形式"],"properties":{"種類":{"const":"番号"},"配列":{"type":"string","pattern":"^/"},"欄":{"type":"string","minLength":1},"先のファイル":{"type":"string","minLength":1},"先の形式":{"enum":["text","json"]},"先の欄":{"type":"string","pattern":"^/"}}},{"type":"object","additionalProperties":false,"required":["種類","配列","ファイルの欄","行の欄","引用の欄"],"properties":{"種類":{"const":"引用"},"配列":{"type":"string","pattern":"^/"},"ファイルの欄":{"type":"string","minLength":1},"行の欄":{"type":"string","minLength":1},"引用の欄":{"type":"string","minLength":1}}}],"discriminator":{"propertyName":"種類"}}}}}';
