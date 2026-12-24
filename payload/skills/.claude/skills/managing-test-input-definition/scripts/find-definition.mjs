#!/usr/bin/env node
// 目的: この定義のファイルがファイル名だけのときに、作業フォルダの下から同じ名前のファイルを探し、使う定義のパスを決める
// 引数: <確かめる|新しく作る|直す|画面を作り直す> <この定義のファイル>
// 読むもの: 作業フォルダの下のファイルとフォルダの名前(.git と node_modules を除く)
// 書くもの: なし(使う定義のパス、定義のフォルダ、定義のファイルの名前を持つ JSON か、定義の候補の一覧を持つ JSON を標準出力に出す)
// 終了コード: 0 は決まった(同じ名前が 1 件もないときと、新しく作るときは、渡された値のまま)。2 は引数の誤りか、フォルダを読めない。5 は同じ名前の定義が 2 件以上あり、決まらない
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ACTIONS } from './field-names.mjs';

export function findDefinition(action, defPath, cwd = process.cwd()) {
  // 区切りの文字を持つ指定は、フォルダまで決まっているので、探さない。新しく作るときは、渡された場所に作るので、探さない
  if (action === '新しく作る' || /[\\/]/.test(defPath)) return [defPath];
  const hits = [];
  // Windows の区切りの文字でも、受け渡すパスの区切りを / にそろえる
  const slash = (p) => p.split(path.sep).join('/');
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.name === '.git' || e.name === 'node_modules') continue;
      const full = path.join(dir, e.name);
      if (e.isDirectory()) walk(full);
      // macOS のファイルの名前は、濁点を別の文字に分けた形で返ることがあるので、合わせた形にそろえてから比べる
      else if (e.name.normalize('NFC') === defPath.normalize('NFC')) hits.push(slash(path.relative(cwd, full)));
    }
  };
  walk(cwd);
  // 並びは、ファイルを読む順によらず同じ候補の一覧にするためにそろえる。作業フォルダの直下の候補は、選んだあとにもう一度探さないように、先頭に ./ を付けて、フォルダを含む指定にする
  return hits.length > 1 ? hits.sort().map((p) => (p.includes('/') ? p : `./${p}`)) : hits.length ? hits : [defPath];
}

// リンクを通ったパスで実行しても直接の実行と分かるように、実体のパスで比べる
if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [action, defPath, ...rest] = process.argv.slice(2);
  if (!ACTIONS.includes(action) || !defPath || rest.length) {
    console.error(`理由: 引数が、node find-definition.mjs <${ACTIONS.join('|')}> <この定義のファイル> の形でない\nユーザーが次にすること: することとこの定義のファイルを添えて、もう一度依頼する`);
    process.exit(2);
  }
  try {
    const found = findDefinition(action, defPath);
    if (found.length > 1) {
      console.log(JSON.stringify({ '定義の候補の一覧': found }, null, 2));
      console.error(['同じ名前の定義が 2 件以上あるので、使う定義が決まらない。次の候補から 1 つを選ぶ', ...found.map((p) => `- ${p}`)].join('\n'));
      process.exitCode = 5;
    } else {
      const file = path.resolve(found[0]);
      // Windows の区切りの文字でも、受け渡すパスの区切りを / にそろえる
      const folder = path.relative(process.cwd(), path.dirname(file)).split(path.sep).join('/') || '.';
      console.log(JSON.stringify({ '使う定義のパス': found[0], '定義のフォルダ': folder, '定義のファイルの名前': path.basename(file) }, null, 2));
    }
  } catch (e) {
    console.error(`理由: 作業フォルダの下を探せない(${e.message})\nユーザーが次にすること: この定義のファイルを、フォルダを含むパスで書いて、もう一度依頼する`);
    process.exit(2);
  }
}
