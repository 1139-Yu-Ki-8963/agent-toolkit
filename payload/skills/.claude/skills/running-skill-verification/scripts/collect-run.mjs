#!/usr/bin/env node
// 目的: 流した回の会話の記録と、skillが書いたファイルを検証用のフォルダの回のフォルダに写し、機械の条件を採点して、判定者への指示文を作る
// 引数: "<一時フォルダのパス>" "<流す担当の ID>" [時間超過]
// 読むもの: <一時フォルダのパス>/計画.json と 回.json と 回の状況.json と 回の開始の一覧.json、流す担当の会話の記録、題材、references/判定者への指示.md
// 書くもの: <検証用のフォルダ>/runs/<回の番号>/(会話の記録.jsonl、出力/、機械の採点.json ほか)、<一時フォルダのパス>/判定者への指示文.md と 回の状況.json
// 終了コード: 0 は写して採点した。1 は中止(会話の記録がない)。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertPlain, copiedDir, fillArgs, fillInstruction, findTranscript, print, readJson, runCommand, runDir, skillCalled, snapshot, stop, usage, work, writeJson, writeText } from './plan.mjs';

const [, , tmp, agentId, over] = process.argv;
if (!agentId || (over !== undefined && over !== '時間超過')) usage('node scripts/collect-run.mjs "<一時フォルダのパス>" "<流す担当の ID>" [時間超過] の形で実行してください。');
const { plan, file } = work(tmp);
const run = readJson(file('回.json'));
const situation = readJson(file('回の状況.json'));
const dir = runDir(plan, run.番号);
const record = path.join(dir, '会話の記録.jsonl');
const transcript = findTranscript(agentId);
if (transcript) fs.copyFileSync(transcript, record);
else if (over) writeText(record, '');
else stop('流す担当 ' + agentId + ' の会話の記録がない。', 'サブエージェントの会話の記録が残る実行環境で、もう一度依頼する。');
if (over) situation.止まりの外れ.push('流す担当が時間の目安を超えた。');

const secret = (rel) => plan.写さないパス.some((p) => rel === p || rel.startsWith(p + '/'));
const before = readJson(file('回の開始の一覧.json'));
const after = snapshot(plan.題材);
// 写す順と一覧の並びを、実行ごとに同じにするために並べる
const changed = Object.keys(after).filter((k) => before[k] !== after[k] && !secret(k)).sort();
for (const rel of changed) {
  const to = path.join(dir, '出力', rel);
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(assertPlain(plan.題材, rel), to);
}
// 一覧の並びを、実行ごとに同じにするために並べる
writeJson(path.join(dir, '出力の一覧.json'), { 書いたか変えたファイル: changed, 消えたファイル: Object.keys(before).filter((k) => !(k in after)).sort() });

const values = { 題材: plan.題材, 検証用のフォルダ: plan.検証用のフォルダ, 回のフォルダ: dir, 会話の記録: record };
if (plan.外の状態を調べるコマンド) writeText(path.join(dir, '外の状態-後.txt'), runCommand(fillArgs(plan.外の状態を調べるコマンド, values), plan.題材).stdout);
const scores = {};
for (const c of plan.条件.filter((x) => x.キー === run.キー && x.決まり方 === '機械')) {
  if (c.コマンド[0] === 'skill-called') {
    const name = c.コマンド[1] ?? c.skill[0];
    const ok = skillCalled(record, name);
    scores[c.番号] = { 合否: ok ? 'はい' : 'いいえ', 根拠: '会話の記録に、Skill のツールで ' + name + ' を呼んだ行が' + (ok ? 'ある' : 'ない') };
  } else {
    const argv = fillArgs(c.コマンド, values);
    const r = runCommand(argv, plan.題材);
    scores[c.番号] = { 合否: r.status === 0 ? 'はい' : 'いいえ', 根拠: JSON.stringify(argv) + ' の終了コード ' + r.status + ' ' + (r.stderr || r.stdout).trim().slice(0, 500) };
  }
}
writeJson(path.join(dir, '機械の採点.json'), scores);
writeJson(file('回の状況.json'), situation);

// 前の回の判定が、この回の票に混ざらないように消す
for (const name of fs.readdirSync(file('.'))) if (/^判定-\d+\.json$/.test(name)) fs.rmSync(file(name));
const asks = plan.条件.filter((x) => x.キー === run.キー && x.決まり方 === 'AI の判断');
const reference = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'references', '判定者への指示.md');
writeText(file('判定者への指示文.md'), fillInstruction(reference, {
  回のフォルダ: dir,
  コピーしたskillのフォルダの一覧: run.skill.map((n) => copiedDir(plan, n)).join('、'),
  写さないパスの一覧: plan.写さないパス.join('、') || 'なし',
  判定する条件の一覧: asks.map((c) => '番号 ' + c.番号 + ': ' + c.合否の条件).join('\n') || 'なし',
}));
print({ 回のフォルダ: dir, 写したファイルの数: changed.length, 機械の採点: scores, 指示文のパス: file('判定者への指示文.md') });
