#!/usr/bin/env node
// 目的: 実行役の返り値が 5 つの見出しを持つかを確かめ、実行の記録の書く中身(返り値の文字のまま)を一時フォルダに作り、書くパス(実行日時のフォルダの実行の記録)と一時フォルダの中のパスの組を書く一覧に出し、中止した step が上限を超えたときはその実行を、中断する step の番号のどれかと一致したときは実行の一覧の残りの実行を、未実施の実行の一覧に入れる。実行の記録は、実行者が SKILL.md の step 5-5 でファイルを書くツールで書く
// 引数: "<一時フォルダのパス>" "<シナリオの番号>-<何回目か>"(いま処理している実行)
// 読むもの: <一時フォルダのパス>/実行役の返り値.md、実行の一覧.json、テスト計画書の内容.json、書くパスにファイルがあるか
// 書くもの: <一時フォルダのパス>/書く中身/<シナリオの番号>-<何回目か>-実行の記録.md、<一時フォルダのパス>/書く一覧.json({"書く一覧": [{"書くパス", "一時フォルダの中のパス"}], "中断の基準に当たった": true か false}。パスは絶対パス)、<一時フォルダのパス>/実行の一覧.json(欄「未実施の実行の一覧」)。実行日時のフォルダには書かない。標準出力に、書く一覧.json と同じ JSON。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は書く中身を作った(次の実行へ進む)。3 は書く中身を作り、中断の基準に当たった(残りの実行を未実施にした)。1 は中止(返り値の形が違う、実行の記録が既にある、書く中身を作れない)。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';

const HEADINGS = ['通った step', 'チャットへの表示', '書いたファイル', '中止した step', 'step ごとの記述'];
const [tmp, current] = process.argv.slice(2);
const m = /^(.+)-(\d+)$/.exec(current ?? '');
if (!tmp || !m || !fs.existsSync(path.join(tmp, '実行の一覧.json'))) {
  process.stderr.write('呼び出しの誤り: node scripts/record-run.mjs "<一時フォルダのパス>" "<シナリオの番号>-<何回目か>" の形で、実行の一覧.json がある一時フォルダを渡して実行してください。\n');
  process.exit(2);
}
const stop = (reason, todo) => {
  process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${todo}\n`);
  process.exit(1);
};
const listFile = path.join(tmp, '実行の一覧.json');
const list = JSON.parse(fs.readFileSync(listFile, 'utf8'));
const plan = JSON.parse(fs.readFileSync(path.join(tmp, 'テスト計画書の内容.json'), 'utf8'));
const [, scenario, nthText] = m;
const nth = Number(nthText);
const index = list.実行の一覧.findIndex((r) => r.シナリオ === scenario && r.何回目 === nth);
if (index < 0) {
  process.stderr.write(`呼び出しの誤り: ${current} が実行の一覧にない。実行の一覧の 1 件の「<シナリオの番号>-<何回目か>」を渡してください。\n`);
  process.exit(2);
}
let answer = '';
try {
  answer = fs.readFileSync(path.join(tmp, '実行役の返り値.md'), 'utf8');
} catch {
  answer = '';
}
const lines = answer.split(/\r?\n/);
if (!HEADINGS.every((h) => lines.some((l) => l.trim() === `## ${h}`))) {
  stop(`実行役の返り値が決めた形と違う(${lines.find((l) => l.trim() !== '') ?? '返り値がない'})。`, 'サブエージェントを起動するツールが最終の報告を返すかを確かめてから、もう一度実行する。');
}
const name = `${scenario}-${nth}-実行の記録.md`;
const recordPath = path.resolve(list.実行日時のフォルダ, name);
// ファイルを書くツールは既にあるファイルを上書きするので、既にあるときは、書く中身を作らずに止める
if (fs.existsSync(recordPath)) stop(`${recordPath} が既にある。`, '実行日時のフォルダの中身を確かめてから、もう一度実行する。');
const staged = path.resolve(tmp, '書く中身', name);
try {
  fs.mkdirSync(path.dirname(staged), { recursive: true });
  fs.writeFileSync(staged, answer);
} catch {
  stop(`${staged} を書けない。`, '一時フォルダに書けるかを確かめてから、もう一度実行する。');
}

// 見出し「中止した step」の下の、最初の空でない行
const at = lines.findIndex((l) => l.trim() === '## 中止した step');
const stopped = (lines.slice(at + 1).find((l) => l.trim() !== '') ?? '').trim();
let code = 0;
if (stopped.startsWith('上限を超えた')) {
  // 上限を超えた実行は、流し直さずに未実施とする
  list.未実施の実行の一覧.push({ シナリオ: scenario, 何回目: nth, 理由: '実行役がツールの呼び出しの上限を超えた' });
} else if (plan['中断する step の番号'].includes(stopped.replace(/^step\s*/, ''))) {
  for (const r of list.実行の一覧.slice(index + 1)) list.未実施の実行の一覧.push({ シナリオ: r.シナリオ, 何回目: r.何回目, 理由: '中断の基準に当たった' });
  code = 3;
}
fs.writeFileSync(listFile, JSON.stringify(list, null, 2) + '\n');
const out = `${JSON.stringify({ 書く一覧: [{ 書くパス: recordPath, 一時フォルダの中のパス: staged }], 中断の基準に当たった: code === 3 }, null, 2)}\n`;
fs.writeFileSync(path.join(tmp, '書く一覧.json'), out);
process.stdout.write(out);
process.exit(code);
