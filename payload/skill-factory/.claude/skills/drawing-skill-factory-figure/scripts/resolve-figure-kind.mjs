#!/usr/bin/env node
// 目的: 図の種類を図の種類の対応表で、元の成果物のファイル名を元の成果物と段階の番号の対応表で引き、雛形の章、段階の番号、図のファイルの名前、元の成果物と添える成果物のパスを「図の描き方」に書く(step 3-1)
// 引数: "<一時フォルダのパス>" "<図の種類>" "<元の成果物のパス>" "<作る順の番号>"(相対パスは、カレントのフォルダからのパスとする)
// 読むもの: <元の成果物のパス> と、雛形の章が添える成果物を持つときの添える成果物(読めるかだけを見る)
// 書くもの: <一時フォルダのパス>/図の描き方.json({"図の種類", "雛形の章", "段階の番号", "図のファイルの名前", "元の成果物のパス", "添える成果物": [{"名前", "パス"}]}。パスは絶対パス)。止まるときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は書いた。1 は中止(描けない図の種類、対応表にない元の成果物のファイル名、読めない元の成果物か添える成果物、一時フォルダに書けない)。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';
import { FIGURE_KINDS, SOURCE_STAGES, COMPANIONS } from './lib-figure.mjs';

const stop = (code, reason, next) => {
  console.error(`理由: ${reason}`);
  console.error(`ユーザーが次にすること: ${next}`);
  process.exit(code);
};

const [tmp, kind, source, order, ...extra] = process.argv.slice(2);
if (!tmp || !kind || !source || !order || extra.length > 0 || !/^[1-9][0-9]*$/.test(order)) {
  stop(2, '図の種類を引くスクリプトの引数が、"<一時フォルダのパス>" "<図の種類>" "<元の成果物のパス>" "<作る順の番号>"(作る順の番号は 1 以上の整数)の 4 つでない。', 'node "<SKILL.md があるフォルダ>/scripts/resolve-figure-kind.mjs" "<一時フォルダのパス>" "<図の種類>" "<元の成果物のパス>" "<作る順の番号>" の形で、もう一度実行する。');
}
const row = FIGURE_KINDS.find(([name]) => name === kind);
if (!row || row[1] === null) {
  stop(1, `図の種類「${kind}」は、まだ描けない図か、15 種類にない。`, 'phase と step の流れ図、シナリオテストが受け持つテストケース、シナリオの経路の図、判定の結果の図のどれかを選んでから、もう一度実行する。');
}
const template = row[1];
const fileName = path.basename(source);
const stage = SOURCE_STAGES[fileName];
if (stage === undefined) {
  stop(1, `元の成果物のファイル名「${fileName}」が、元の成果物と段階の番号の対応表にない。`, '段階の成果物のパスを渡してから、もう一度実行する。');
}
const sourcePath = path.resolve(source);
try { fs.accessSync(sourcePath, fs.constants.R_OK); } catch {
  stop(1, `${source} を読めない。`, 'パスを直して、もう一度実行する。');
}
const companions = (COMPANIONS[template] || []).map(([name, rel]) => ({ 名前: name, パス: path.resolve(path.dirname(sourcePath), rel) }));
for (const c of companions) {
  try { fs.accessSync(c.パス, fs.constants.R_OK); } catch {
    stop(1, `添える成果物 ${c.パス} を読めない。`, '元の成果物が、スキルのフォルダの tests/ の下のテスト計画書かを確かめ、添える成果物を置いてから、もう一度実行する。');
  }
}
const result = {
  図の種類: kind,
  雛形の章: template,
  段階の番号: stage,
  図のファイルの名前: `${stage}-${order}-${kind}.svg`,
  元の成果物のパス: sourcePath,
  添える成果物: companions,
};
try {
  fs.writeFileSync(path.join(tmp, '図の描き方.json'), JSON.stringify(result, null, 2) + '\n');
} catch {
  stop(1, `${tmp} に図の描き方を書けない。`, '一時ファイルを置くフォルダ(環境変数 TMPDIR のフォルダ)に書けるかを確かめてから、もう一度実行する。');
}
process.stdout.write(JSON.stringify(result) + '\n');
process.exit(0);
