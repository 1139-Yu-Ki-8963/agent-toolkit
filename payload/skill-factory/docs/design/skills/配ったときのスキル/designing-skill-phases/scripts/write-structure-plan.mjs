#!/usr/bin/env node
// 目的: 構成の案の下書きを、構成の案のパスの今の中身と比べ、中身が違うか、ファイルがないときだけ、書く中身を一時フォルダの下の 書く中身/構成の案.md に作り、構成の案のパス(書くパス)と一時フォルダの中のパスの組の一覧を出す。構成の案のパスには書かない。中身の違うファイルがあり、--overwrite がないときは、書く中身を作らずに上書きするパスを出す
// 引数: "<構成の案のパス>" "<構成の案の下書きのファイル>" "<一時フォルダのパス>" [--overwrite]
// 読むもの: <構成の案の下書きのファイル>、<構成の案のパス>(あるときだけ)、このスクリプトの 1 つ上の references/ の 書く一覧.schema.jsonと、共通の 確かめる.mjs
// 書くもの: <一時フォルダのパス>/書く中身/構成の案.md(終了コード 0 のときだけ)と <一時フォルダのパス>/書く一覧.json(終了コード 0 と 3 のとき)。標準出力に、終了コード 0 と 3 では JSON({"書く一覧": [{"書くパス", "一時フォルダの中のパス"}], "変更なし": [<パス>]}。パスは絶対パス)、終了コード 4 では上書きするパスの 1 行。止まるときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は書く中身を作った。1 は読めないか、一時フォルダに書けないか、書いた書く一覧が形に外れる。2 は引数の誤り。3 は中身が同じで書く中身を作らなかった。4 は --overwrite がなく、中身の違うファイルがあるので書く中身を作らなかった
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runShape as checkShape } from '../../共通/scripts/shared/確かめる.mjs';

const stop = (code, reason, next) => {
  console.error(`理由: ${reason}`);
  console.error(`ユーザーが次にすること: ${next}`);
  process.exit(code);
};

const args = process.argv.slice(2);
const overwrite = args.includes('--overwrite');
const [target, draft, tmp, ...extra] = args.filter((a) => a !== '--overwrite');
if (!target || !draft || !tmp || extra.length > 0) {
  stop(2, '構成の案の書く中身を作るスクリプトの引数が、"<構成の案のパス>" と "<構成の案の下書きのファイル>" と "<一時フォルダのパス>" の 3 つでない。', 'node "<SKILL.md があるフォルダ>/scripts/write-structure-plan.mjs" "<構成の案のパス>" "<構成の案の下書きのファイル>" "<一時フォルダのパス>" [--overwrite] の形で、もう一度実行する。');
}

let body;
try { body = fs.readFileSync(draft, 'utf8'); } catch (e) {
  stop(1, `構成の案の下書きのファイル ${draft} を読めない(${e.code ?? e.message})。`, 'step 7-1 で下書きをこのパスに書いたかを確かめてから、もう一度実行する。');
}

const abs = path.resolve(target);
const listFile = path.join(tmp, '書く一覧.json');
// 書く一覧を、標準出力と、書いたあとに比べるスクリプトが読むファイルの両方に出す
const emit = (list, same) => {
  const out = JSON.stringify({ 書く一覧: list, 変更なし: same }, null, 2) + '\n';
  try { fs.writeFileSync(listFile, out); } catch {
    stop(1, `${listFile} を書けない。`, '一時ファイルを置くフォルダ(環境変数 TMPDIR のフォルダ)に書けるかを確かめてから、もう一度実行する。');
  }
  // 書いた直後に、次に読むスクリプトが読める形になっているかを確かめる
  const shape = checkShape(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'references', '書く一覧.schema.json'), listFile);
  if (shape.code !== 0) stop(1, `${listFile} が形と違う(${shape.lines.join('。')})。`, '外れの行を確かめてから、もう一度実行する。');
  process.stdout.write(out);
};

if (fs.existsSync(abs)) {
  let now;
  try { now = fs.readFileSync(abs, 'utf8'); } catch {
    stop(1, `${target} を読めない。`, 'そのファイルの権限を確かめてから、もう一度実行する。');
  }
  if (now === body) {
    emit([], [abs]);
    process.exit(3);
  }
  if (!overwrite) {
    // 上書きを聞く step が、このパスを質問に出せるように、上書きするパスを 1 行で出す。
    console.log(target);
    process.exit(4);
  }
}

// 構成の案のパスには書かない。実行者が、この中身をファイルを書くツールで構成の案のパスに書く(step 9-2)
const staged = path.resolve(tmp, '書く中身', '構成の案.md');
try {
  fs.mkdirSync(path.dirname(staged), { recursive: true });
  fs.writeFileSync(staged, body);
} catch {
  stop(1, `${staged} を書けない。`, '一時ファイルを置くフォルダ(環境変数 TMPDIR のフォルダ)に書けるかを確かめてから、もう一度実行する。');
}
emit([{ 書くパス: abs, 一時フォルダの中のパス: staged }], []);
process.exit(0);
