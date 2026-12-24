#!/usr/bin/env node
// 目的: 一時フォルダの DESIGN.md の下書きを、プロジェクトの直下の DESIGN.md と比べ(--compare)、人の承認のあとに DESIGN.md に書く(--yes)。DESIGN.md を書くのは、このスクリプトだけとする。下書きが既にある DESIGN.md と同じときは、書かない
// 引数: --from "<一時フォルダのパス>" --design "<プロジェクトのフォルダ>/DESIGN.md" (--compare | --yes)
// 読むもの: <一時フォルダのパス>/DESIGN.mdの下書き.md、--design の DESIGN.md(あるときだけ)
// 書くもの: --yes のときだけ、--design の DESIGN.md。標準出力に JSON の 1 行({"書き換えの有無": "書く"か"変更なし", "上書きする DESIGN.md": パスか null})。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は、--compare では下書きが既にある DESIGN.md と違う(何も書かない)、--yes では書いた。3 は下書きが既にある DESIGN.md と同じ(何も書かない)。2 は呼び出しの誤りか、読めないか書けない
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DRAFT_NAME } from './build-design-md.mjs';

function main(argv) {
  const stop = (reason, next) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`); return 2; };
  const usage = 'node "<SKILL.md があるフォルダ>/scripts/write-outputs.mjs" --from "<一時フォルダのパス>" --design "<DESIGN.md のパス>" --compare か --yes の形で、もう一度実行する。';
  const a = { compare: false, yes: false };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--from') a.from = argv[++i];
    else if (argv[i] === '--design') a.design = argv[++i];
    else if (argv[i] === '--compare') a.compare = true;
    else if (argv[i] === '--yes') a.yes = true;
    else return stop(`知らない引数 ${argv[i]} を渡した。`, usage);
  }
  if (!a.from || !a.design || a.compare === a.yes) return stop('--from、--design と、--compare か --yes のどちらか 1 つがそろっていない。', usage);
  let draft;
  try { draft = fs.readFileSync(path.join(a.from, DRAFT_NAME), 'utf8'); } catch (e) { return stop(`${path.join(a.from, DRAFT_NAME)} を読めない(${e.code ?? e.message})。`, 'もう一度依頼する。DESIGN.md の下書きは、スキルが作り直す。'); }
  const exists = fs.existsSync(a.design);
  const same = exists && fs.readFileSync(a.design, 'utf8') === draft;
  const state = same ? '変更なし' : '書く';
  if (a.yes && !same) {
    try { fs.writeFileSync(a.design, draft); } catch (e) { return stop(`${a.design} を書けない(${e.code ?? e.message})。`, 'DESIGN.md の権限を確かめてから、もう一度依頼する。'); }
  }
  process.stdout.write(JSON.stringify({ 書き換えの有無: state, '上書きする DESIGN.md': exists && !same ? a.design : null }) + '\n');
  return same ? 3 : 0;
}

if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
