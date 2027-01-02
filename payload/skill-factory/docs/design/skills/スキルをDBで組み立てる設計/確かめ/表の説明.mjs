// 目的: 表を作る SQL(schema.sql と、続けて流す .sql)の、表とビューの定義のすぐ上のコメント(か、定義の行の末尾のコメント)を、表とビューの説明として取り出す。
// 引数: なし(部品として読み込む)。 読むもの: 呼び出し側が渡した .sql。 書くもの: なし。 終了コード: なし。
// 表とビューの説明は、schema.sql のコメントの 1 か所だけに書く。SQLite は、表の説明を持てないので、表の作りを調べるコマンド tbls には、ここから作った設定ファイルで渡す。
import fs from 'node:fs';
export function tableDocs(...sqlPaths) {
  const L = sqlPaths.flatMap((p) => fs.readFileSync(p, 'utf8').split('\n')); const out = new Map();
  L.forEach((line, i) => {
    const m = /^CREATE (TABLE|VIEW) ([a-z_0-9]+)/.exec(line); if (!m) return;
    const tail = /--\s*(.+)$/.exec(line)?.[1]; const above = [];
    for (let k = i - 1; k >= 0 && /^-- /.test(L[k]) && !/^-- =+/.test(L[k]); k--) above.unshift(L[k].slice(3).trim());
    out.set(m[2], { kind: m[1] === 'TABLE' ? '表' : 'ビュー', text: (above.length ? above.join(' ') : tail ?? '').trim() });
  });
  return out;
}
