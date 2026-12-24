#!/usr/bin/env node
// 目的: 判定者の返り値を読み、条件ごとの多数の判定を数える
// 引数: "<一時フォルダのパス>"
// 読むもの: <一時フォルダのパス>/判定-<番号>.json と 回.json と 計画.json と 回の状況.json、回のフォルダの根拠のファイル、references/ の、読み書きする JSON の形のファイルと、判定者の返り値 と 判定の結果 のつながりの一覧
// 書くもの: <一時フォルダのパス>/判定の結果.json、前後のコードブロックの印を除いた 判定-<番号>.json(引用がその行にないときは消す)と、取り直した回数を足した 回の状況.json
// 終了コード: 0 は多数が決まった。1 は中止(返り値の形が違うか、引用がその行にない返り値が 3 回目)。2 は引数の誤り。5 は割れた(判定者を 1 人追加する)。6 は引用がその行にない返り値がある(その番号の返り値を取り直す)
import fs from 'node:fs';
import { judgeProblems, linkProblems, print, readJson, REDO_LIMIT, runDir, stop, usage, work, writeJson } from './plan.mjs';

const { plan, tmp, file } = work(process.argv[2]);
const run = readJson(file('回.json'));
// 票の並びが実行ごとに変わらないように、判定者の返り値を番号の順に読む
const names = fs.readdirSync(tmp).filter((n) => /^判定-\d+\.json$/.test(n)).sort();
if (names.length < 2) usage('判定-1.json と 判定-2.json を一時フォルダに書いてから実行してください。');
const asks = plan.条件.filter((x) => x.キー === run.キー && x.決まり方 === 'AI の判断');
const judges = names.map((name) => {
  const problems = judgeProblems(file(name), { 番号: tmp });
  const data = problems.length === 0 ? readJson(file(name)) : null;
  if (data) for (const c of asks) if (!data.判定.some((r) => r.番号 === c.番号)) problems.push('番号 ' + c.番号 + ' の判定がない。');
  if (problems.length > 0) stop('判定者の返り値 ' + name + ' が決めた形と違う(' + problems.join(' ') + ')。', file(name) + ' の、理由の行が指す欄を確かめてから、もう一度依頼する。');
  // 「決まらない」は挙げる行がなくてよいので、引用を持たない「決まらない」の行の外れだけを除く。外れの行は「/判定/<並びの番号>/」で始まる
  const quoted = (line) => {
    const row = data.判定[Number(line.split('/')[2])];
    return row.答え !== '決まらない' || row.引用 !== null;
  };
  const loose = linkProblems(file(name), { 引用: runDir(plan, run.番号) }).filter(quoted);
  if (loose.length > 0) {
    const situation = readJson(file('回の状況.json'));
    situation.判定の試行 += 1;
    writeJson(file('回の状況.json'), situation);
    if (situation.判定の試行 > REDO_LIMIT) stop('判定者の返り値の引用が、3 回続けて確かめに外れた(' + loose.join(' ') + ')。', '題材のフォルダで、もう一度依頼する。');
    process.stderr.write('直す箇所(' + name + '):\n' + loose.map((line) => '- ' + line).join('\n') + '\n');
    // 外れた返り値が次の数えに残らないように消し、同じ番号で書き直させる
    fs.rmSync(file(name));
    print({ 結果: '引用がその行にない', 判定者の数: names.length - 1, 次の番号: Number(name.match(/\d+/)[0]) });
    process.exit(6);
  }
  return data;
});
let split = false;
const answers = asks.map((c) => {
  const votes = judges.map((j) => j.判定.find((r) => r.番号 === c.番号).答え);
  const top = ['はい', 'いいえ', '決まらない'].find((v) => votes.filter((x) => x === v).length * 2 > votes.length);
  if (!top) split = true;
  return { 番号: c.番号, 答え: top ?? '決まらない', 票: votes };
});
if (split && judges.length < 5) {
  print({ 結果: '割れた', 判定者の数: judges.length, 次の番号: judges.length + 1 });
  process.exit(5);
}
writeJson(file('判定の結果.json'), { 条件: answers, 手順と違う動き: [...new Set(judges.flatMap((j) => j.手順と違う動き))] }, { 番号: tmp });
print({ 結果: '決まった', 判定者の数: judges.length, 次の番号: null });
