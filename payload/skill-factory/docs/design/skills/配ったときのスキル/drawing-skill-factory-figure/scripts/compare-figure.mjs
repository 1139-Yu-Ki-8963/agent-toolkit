#!/usr/bin/env node
// 目的: 「SVG の中身」を、出力先のフォルダの今の図のファイルと比べ、書くかどうかと、書くパスと一時フォルダの中のパスの組の一覧(書く一覧)を出す(図のファイルには書かない。書くのは step 4-4 の実行者)(step 4-2)
// 引数: "<一時フォルダのパス>" "<出力先のフォルダ>"(相対パスは、カレントのフォルダからのパスとする)
// 読むもの: <一時フォルダのパス>/図の描き方.json、<一時フォルダのパス>/SVG の中身.svg、<出力先のフォルダ>/<図のファイルの名前>(あるときだけ)
// 書くもの: <一時フォルダのパス>/書く一覧.json。標準出力に JSON {"書き換えの有無": "書く" か "変更なし", "書く一覧": [{"書くパス", "一時フォルダの中のパス"}], "変更なし": [<パス>], "上書き": [<上書きするパス>]}(パスは絶対パス)。止まるときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は出力先に図のファイルがなく、新しく書く。4 は出力先の図のファイルと中身が違い、上書きする(上書きするパスを欄「上書き」に出す)。3 は中身が同じで、書かない(書く一覧は 0 件)。1 は中止(SVG の中身か出力先の図のファイルを読めない、一時フォルダに書けない)。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';

const stop = (code, reason, next) => {
  console.error(`理由: ${reason}`);
  console.error(`ユーザーが次にすること: ${next}`);
  process.exit(code);
};

const [tmp, outDir, ...extra] = process.argv.slice(2);
if (!tmp || !outDir || extra.length > 0) {
  stop(2, '図のファイルを比べるスクリプトの引数が、"<一時フォルダのパス>" "<出力先のフォルダ>" の 2 つでない。', 'node "<SKILL.md があるフォルダ>/scripts/compare-figure.mjs" "<一時フォルダのパス>" "<出力先のフォルダ>" の形で、もう一度実行する。');
}
const staged = path.resolve(tmp, 'SVG の中身.svg');
let name;
let want;
try {
  name = JSON.parse(fs.readFileSync(path.join(tmp, '図の描き方.json'), 'utf8')).図のファイルの名前;
  want = fs.readFileSync(staged);
} catch {
  stop(1, `${tmp} の 図の描き方.json か SVG の中身.svg を読めない。`, 'step 4-1 から、もう一度実行する。');
}
const target = path.resolve(outDir, name);
let now = null;
if (fs.existsSync(target)) {
  try { now = fs.readFileSync(target); } catch {
    stop(1, `${target} を読めない。`, 'そのファイルの権限を確かめてから、もう一度実行する。');
  }
}
// 中身は、バイトの並びで比べる。行末の改行の違いも、違う中身とする
const same = now !== null && now.equals(want);
const result = {
  書き換えの有無: same ? '変更なし' : '書く',
  書く一覧: same ? [] : [{ 書くパス: target, 一時フォルダの中のパス: staged }],
  変更なし: same ? [target] : [],
  上書き: now !== null && !same ? [target] : [],
};
try {
  fs.writeFileSync(path.join(tmp, '書く一覧.json'), JSON.stringify(result, null, 2) + '\n');
} catch {
  stop(1, `${tmp} に書く一覧を書けない。`, '一時ファイルを置くフォルダ(環境変数 TMPDIR のフォルダ)に書けるかを確かめてから、もう一度実行する。');
}
process.stdout.write(JSON.stringify(result) + '\n');
process.exit(same ? 3 : now !== null ? 4 : 0);
