#!/usr/bin/env node
// 目的: 一時フォルダの判定者の返り値が JSON の配列だけの文かを確かめ、すべて合えば、判定者の返り値の書く中身(返り値の文字のまま)を一時フォルダに作り、書くパス(実行日時のフォルダの判定者の返り値-<番号>.json)と一時フォルダの中のパスの組を書く一覧に出す。判定者の返り値は、実行者が SKILL.md の step 6-5 と 6-11 でファイルを書くツールで書く
// 引数: "<一時フォルダのパス>" <判定者の番号>...(1 2 か 3)
// 読むもの: <一時フォルダのパス>/判定者の返り値-<番号>.json、実行の一覧.json(欄「実行日時のフォルダ」)、書くパスにファイルがあるか
// 書くもの: <一時フォルダのパス>/書く中身/判定者の返り値-<番号>.json、<一時フォルダのパス>/書く一覧.json({"書く一覧": [{"書くパス", "一時フォルダの中のパス"}]}。パスは絶対パス)。実行日時のフォルダには書かない。標準出力に、書く一覧.json と同じ JSON。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は書く中身を作った。1 は中止(返り値がないか、JSON の配列だけの文でない、判定者の返り値が既にある、書く中身を作れない)。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';

const [tmp, ...numbers] = process.argv.slice(2);
if (!tmp || numbers.length === 0 || numbers.some((n) => !/^[123]$/.test(n)) || !fs.existsSync(path.join(tmp, '実行の一覧.json'))) {
  process.stderr.write('呼び出しの誤り: node scripts/save-answers.mjs "<一時フォルダのパス>" <判定者の番号>... の形で、番号を 1 から 3 で渡して実行してください。\n');
  process.exit(2);
}
const stop = (reason, todo) => {
  process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${todo}\n`);
  process.exit(1);
};
const runDir = JSON.parse(fs.readFileSync(path.join(tmp, '実行の一覧.json'), 'utf8')).実行日時のフォルダ;
const texts = numbers.map((n) => {
  let text = null;
  try {
    text = fs.readFileSync(path.join(tmp, `判定者の返り値-${n}.json`), 'utf8');
  } catch {
    text = null;
  }
  let ok = false;
  try {
    ok = text !== null && Array.isArray(JSON.parse(text));
  } catch {
    ok = false;
  }
  if (!ok) {
    const who = n === '3' ? '3 体目の判定者' : '判定者';
    const first = text === null ? '返り値がない' : (text.split(/\r?\n/).find((l) => l.trim() !== '') ?? '返り値が空');
    stop(`${who}の返り値が決めた形と違う(${first})。`, 'サブエージェントを起動するツールが最終の報告を返すかを確かめてから、もう一度実行する。');
  }
  return [n, text];
});
// ファイルを書くツールは既にあるファイルを上書きするので、1 つでも既にあるときは、書く中身を 1 つも作らずに止める
const targets = texts.map(([n, text]) => ({ name: `判定者の返り値-${n}.json`, text, target: path.resolve(runDir, `判定者の返り値-${n}.json`) }));
for (const { target } of targets) if (fs.existsSync(target)) stop(`${target} が既にある。`, '実行日時のフォルダの中身を確かめてから、もう一度実行する。');
const list = [];
for (const { name, text, target } of targets) {
  const staged = path.resolve(tmp, '書く中身', name);
  try {
    fs.mkdirSync(path.dirname(staged), { recursive: true });
    fs.writeFileSync(staged, text);
  } catch {
    stop(`${staged} を書けない。`, '一時フォルダに書けるかを確かめてから、もう一度実行する。');
  }
  list.push({ 書くパス: target, 一時フォルダの中のパス: staged });
}
const out = `${JSON.stringify({ 書く一覧: list }, null, 2)}\n`;
fs.writeFileSync(path.join(tmp, '書く一覧.json'), out);
process.stdout.write(out);
