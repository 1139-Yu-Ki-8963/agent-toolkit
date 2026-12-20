#!/usr/bin/env node
// 目的: ユーザーのチャットの答えの文のファイルを読み、案ごとの承認か却下を、承認の記録.json に追記する。案の内容のハッシュを一緒に残す
// 引数: "<記録の置き場>" "<書き戻しの案.json>" "<答えの文のファイル>"... [--決めた日 <YYYY-MM-DD。既定は今日>]
// 読むもの: 書き戻しの案.json、答えの文のファイル(1 つ以上)、<記録の置き場>/承認の記録.json(あるときだけ)
// 書くもの: <記録の置き場>/承認の記録.json(追記だけ。同じ案の識別と内容のハッシュと答えの組は、2 回書かない)。標準出力に、記録した件数と、答えのなかった案の番号の JSON
// 終了コード: 0 は書いたか、書く答えがなかった。1 は答えの文を読めない行がある(その行を標準エラーに出す)。2 は引数の誤りか、読めないファイル
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { StopError, guardLinks, guardShape, main, parseArgs, readShaped, readText, sha256, writeJson } from './common.mjs';

// 答えの文の書き方(1 つの答えの文のファイルごとに読む): 「承認: 1、2、4」「却下: 3」「すべて承認」「すべて却下」。番号は、P001 か 1 か、1-3 の範囲で書く
export function parseAnswers(text, planNumbers) {
  const answers = new Map();
  const unreadable = [];
  // 番号は、P001 の形にそろえて、案の番号と突き合わせる(数字だけの 1 も、P001 も同じ案を指すため)
  const numberOf = (t) => { const m = t.trim().match(/^P?0*(\d+)$/i); return m ? `P${String(Number(m[1])).padStart(3, '0')}` : null; };
  // 「1、2、4」「P001 P002」「1-3」の並びを、案の番号の並びにする。読めない語があるときは null
  const expand = (spec) => {
    const out = [];
    for (const part of spec.split(/[、,\s]+/).filter(Boolean)) {
      const range = part.match(/^P?0*(\d+)[-〜~]P?0*(\d+)$/i);
      if (range) { for (let i = Number(range[1]); i <= Number(range[2]); i += 1) out.push(`P${String(i).padStart(3, '0')}`); continue; }
      const n = numberOf(part);
      if (!n) return null;
      out.push(n);
    }
    return out;
  };
  for (const raw of text.split('\n')) {
    const line = raw.trim().replace(/[。]$/, '');
    if (!line) continue;
    let m;
    if ((m = line.match(/^(?:すべて|全部|全て)(承認|却下)$/))) { for (const n of planNumbers) answers.set(n, m[1]); continue; }
    if ((m = line.match(/^(承認|却下)\s*[:：]\s*(.+)$/))) {
      const nums = expand(m[2]);
      if (!nums) { unreadable.push(line); continue; }
      for (const n of nums) answers.set(n, m[1]);
      continue;
    }
    unreadable.push(line);
  }
  return { answers, unreadable };
}

const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

// texts は、答えの文のファイルの中身の並び。2 つ以上のときは、k 番目が k 番目の組(10 件ずつ)の答えで、「すべて承認」はその組の案だけに当たる。text は、1 つの答えの文
export function record({ plan, approvals, text, texts, day }) {
  const byNumber = new Map(plan.案.map((p) => [p.番号, p]));
  const list = texts ?? [text];
  const answers = new Map();
  const unreadable = [];
  list.forEach((t, k) => {
    const numbers = list.length > 1 ? plan.案.slice(k * 10, k * 10 + 10).map((p) => p.番号) : plan.案.map((p) => p.番号);
    const r = parseAnswers(t, numbers);
    for (const [n, a] of r.answers) answers.set(n, a);
    unreadable.push(...r.unreadable);
  });
  const unknown = [...answers.keys()].filter((n) => !byNumber.has(n));
  if (unreadable.length || unknown.length) {
    throw new StopError(1, `答えの文を読めない: ${[...unreadable.map((l) => `「${l}」`), ...unknown.map((n) => `案 ${n} はない`)].join('、')}`, '「承認: 1、2」「却下: 3」「すべて承認」の形で、もう一度答えてもらう');
  }
  let added = 0;
  const addedList = [];
  for (const [n, answer] of answers) {
    const p = byNumber.get(n);
    if (approvals.承認.some((a) => a.案の識別 === p.識別 && a.内容のハッシュ === p.内容のハッシュ && a.答え === answer)) continue;
    approvals.承認.push({
      識別: `appr-${sha256(`${p.識別}|${p.内容のハッシュ}|${answer}`).slice(0, 16)}`, 番号: `A${String(approvals.承認.length + 1).padStart(3, '0')}`,
      案の識別: p.識別, 内容のハッシュ: p.内容のハッシュ, 答え: answer, 決めた日: day,
    });
    addedList.push(approvals.承認.at(-1));
    added += 1;
  }
  return { 追加分: addedList, 記録した件数: added, 答えのなかった案: plan.案.filter((p) => !answers.has(p.番号)).map((p) => p.番号) };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main(() => {
    const { positional, named } = parseArgs(process.argv.slice(2));
    if (positional.length < 3) throw new StopError(2, '引数が足りない', 'node record-approval.mjs "<記録の置き場>" "<書き戻しの案.json>" "<答えの文のファイル>"... の形で実行する');
    const day = named['決めた日']?.[0] ?? today();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new StopError(2, `--決めた日 の値 ${day} が YYYY-MM-DD の形でない`, '日付を YYYY-MM-DD の形で渡す');
    const [recordDir, planPath, ...answerFiles] = positional.map((p) => path.resolve(p));
    const plan = readShaped('書き戻しの案', planPath, '書き戻しの案');
    const target = path.join(recordDir, '承認の記録.json');
    const approvals = fs.existsSync(target) ? readShaped('承認の記録', target, '承認の記録') : { 承認: [] };
    const texts = answerFiles.map((f) => readText(f, '答えの文のファイル'));
    const { 追加分, ...result } = record({ plan, approvals, texts, day });
    // 今回追加した承認は、今回の案を指す。前の回の承認は、前の回の案を指すので、つながりの確かめに入れない
    const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'record-approval-'));
    try {
      const tmpFile = path.join(tmp, '承認の記録.json');
      writeJson(tmpFile, { 承認: 追加分 });
      guardLinks('承認の記録', tmpFile, path.dirname(planPath));
    } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
    writeJson(target, approvals);
    guardShape('承認の記録', target);
    console.log(JSON.stringify(result));
  });
}
