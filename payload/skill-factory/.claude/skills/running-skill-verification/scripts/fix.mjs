#!/usr/bin/env node
// 目的: 直しの案を読み、直したあとの中身を作り、写しと前の回の出力で確かめ、直したコピーが元のスキルと直しの箇所だけ違うかを確かめる部品
// 引数: なし
// 読むもの: 呼んだスクリプトが渡すパスのファイル
// 書くもの: <一時フォルダのパス>/確かめ/
// 終了コード: なし
import fs from 'node:fs';
import path from 'node:path';
import { answerOf, assertPlain, CHAPTERS, chapterRanges, copiedDir, copyTree, fillArgs, isInside, listFiles, parsePlan, PlanError, runCommand, runDir, skillCalled } from './plan.mjs';
import { skipped } from './prompt.mjs';

export const PLAN_NAME = '検証計画書';
const PLAN_CAUSES = ['題材', '検証の準備', '期待値'];

export const giveUp = (state, reason) => {
  state.止めた理由 = reason;
};

// 外れの一覧と原因と直しの間の食い違いを、全件集める
export function fixProblems(plan, run, entry, fix) {
  const problems = entry.外れ.filter((m) => !fix.外れ.some((r) => r.番号 === m.番号)).map((m) => '/外れ: 番号 ' + m.番号 + ' の行を追加し、原因を書く。');
  const causes = fix.外れ.map((r) => r.原因);
  if (causes.includes('skill') && !fix.直し.some((f) => f.ファイル !== PLAN_NAME)) problems.push('/直し: 原因が skill の外れがあるので、欄「ファイル」がコピーしたskillのファイルの直しを追加する。');
  if (causes.some((c) => PLAN_CAUSES.includes(c)) && !fix.直し.some((f) => f.ファイル === PLAN_NAME)) problems.push('/直し: 原因が題材、検証の準備、期待値の外れがあるので、欄「ファイル」が検証計画書の直しを追加する。');
  fix.外れ.forEach((r, i) => isInside(runDir(plan, run.番号), r.パス) || problems.push('/外れ/' + i + '/パス: 回のフォルダ ' + runDir(plan, run.番号) + ' の下のファイルの絶対パスにする。'));
  return problems;
}

// 直すファイルの名前は「検証計画書」か「<skillの名前>/<skillのフォルダからの相対パス>」とする
export function targetOf(plan, name) {
  if (name === PLAN_NAME) return { full: plan.検証計画書のパス, skill: null };
  const [skill, ...rest] = name.split('/');
  if (!plan.skills.some((s) => s.名前 === skill) || rest.length === 0) throw new PlanError(name + ' は、対象のskillのファイルでも検証計画書でもない。');
  const full = assertPlain(copiedDir(plan, skill), rest.join('/'));
  assertPlain(plan.題材, full);
  if (!fs.existsSync(full)) throw new PlanError(full + ' がない。');
  return { full, skill, rel: rest.join('/') };
}

// ファイルごとの直したあとの中身。前の文は、そのファイルに 1 回だけあることを求める
export function newContents(plan, fix) {
  const result = new Map();
  for (const [i, f] of fix.直し.entries()) {
    let target;
    try {
      target = targetOf(plan, f.ファイル);
    } catch (e) {
      throw new PlanError('/直し/' + i + '/ファイル: 直す先の一覧.json の値から選ぶ(' + e.message + ')。');
    }
    const before = fs.readFileSync(target.full, 'utf8');
    const current = result.get(f.ファイル)?.中身 ?? before;
    if (current.split(f.前の文).length !== 2) throw new PlanError('/直し/' + i + '/前の文: ' + f.ファイル + ' に 1 回だけある文にする。');
    // 後の文の中の「$」を置き換えの記号にしないために、関数で置き換える
    result.set(f.ファイル, { ...target, 前の中身: before, 中身: current.replace(f.前の文, () => f.後の文) });
    if (result.get(f.ファイル).中身 === before) throw new PlanError('/直し/' + i + '/後の文: ' + f.ファイル + ' の中身が変わる文にする。');
  }
  return result;
}

// 元のスキルに、状態に記録した直しだけを当てた中身と、フォルダ dir の中身が違うファイルのパスを返す。直しの記録がないときは、元のスキルとの一致を見る
export function copyProblems(plan, state, skill, dir) {
  const read = (full) => (fs.existsSync(full) ? fs.readFileSync(full, 'latin1') : null);
  // 文字でないファイルも、中身を変えずに比べるために、1 バイトを 1 文字にして読む
  const latin = (text) => Buffer.from(text, 'utf8').toString('latin1');
  const fixes = state.直し.flatMap((f) => f.直し);
  return [...new Set([...listFiles(skill.元の置き場, skipped), ...listFiles(dir, skipped)])].filter((rel) => {
    // 後の文の中の「$」を置き換えの記号にしないために、関数で置き換える
    const fixed = fixes.filter((d) => d.ファイル === skill.名前 + '/' + rel).reduce((text, d) => text?.replace(latin(d.前の文), () => latin(d.後の文)) ?? null, read(path.join(skill.元の置き場, rel)));
    return fixed !== read(path.join(dir, rel));
  }).map((rel) => path.join(dir, rel));
}

// 直しで変えてよい検証計画書の章は、段階、期待値と合否の条件、依頼の文と回答の文の 3 つ
function fixedChapters(text) {
  // 改行の形が違っても、章の行を同じに数える
  const lines = text.split(/\r?\n/);
  const ranges = chapterRanges(lines);
  const open = ['段階', '期待値と合否の条件', '依頼の文と回答の文', '計画の直しの記録'];
  return ranges.map((range, i) => (open.includes(CHAPTERS[i]) ? '' : lines.slice(...range).join('\n'))).join('\n');
}

export function checkFix(plan, run, entry, fix, tmp) {
  const problems = [];
  let contents;
  try {
    contents = newContents(plan, fix);
  } catch (e) {
    return [e.message];
  }
  // 外れを直す所が分かるように、そのファイルの直しの番号を、外れの文の先頭に置く
  const at = (match, field) => fix.直し.flatMap((f, i) => (match(f.ファイル) ? ['/直し/' + i + '/' + field] : [])).join('、') + ': ';
  const inPlan = (name) => name === PLAN_NAME;
  const planFix = contents.get(PLAN_NAME);
  if (planFix) {
    try {
      if (fixedChapters(fs.readFileSync(plan.検証計画書のパス, 'utf8')) !== fixedChapters(planFix.中身)) throw new PlanError('検証計画書の章 8、9、11 の中の文にする。');
      const next = parsePlan(planFix.中身);
      const dir = runDir(plan, run.番号);
      const record = path.join(dir, '会話の記録.jsonl');
      const values = { 題材: plan.題材, 検証用のフォルダ: plan.検証用のフォルダ, 回のフォルダ: dir, 会話の記録: record };
      for (const c of next.条件.filter((x) => x.キー === run.キー && x.決まり方 === '機械' && answerOf(entry, x.番号) === 'はい')) {
        const ok = c.コマンド[0] === 'skill-called' ? skillCalled(record, c.コマンド[1] ?? c.skill[0]) : runCommand(fillArgs(c.コマンド, values), plan.題材).status === 0;
        if (!ok) problems.push(at(inPlan, '後の文') + '前の回で合格した条件の番号 ' + c.番号 + ' が、前の回の出力で合格のまま残る文にする。');
      }
    } catch (e) {
      problems.push(at(inPlan, '前の文') + e.message);
    }
  }
  for (const skill of new Set([...contents.values()].map((c) => c.skill).filter(Boolean))) {
    const copy = path.join(tmp, '確かめ', skill);
    fs.rmSync(copy, { recursive: true, force: true });
    copyTree(copiedDir(plan, skill), copy);
    for (const c of contents.values()) if (c.skill === skill) fs.writeFileSync(path.join(copy, c.rel), c.中身);
    for (const test of listFiles(path.join(copy, 'scripts', 'tests')).filter((f) => f.endsWith('.test.mjs'))) {
      const r = runCommand(['node', path.join(copy, 'scripts', 'tests', test)], copy);
      if (r.status !== 0) problems.push(at((name) => name.startsWith(skill + '/'), '後の文') + skill + ' のテスト ' + test + ' が通る文にする(失敗の内容: ' + (r.stderr || r.stdout).trim().slice(0, 300) + ')。');
    }
  }
  return problems;
}
