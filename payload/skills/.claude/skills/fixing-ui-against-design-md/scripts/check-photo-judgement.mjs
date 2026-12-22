#!/usr/bin/env node
// 目的: 写真の判定.json(直す前と直したあとの写真を比べた、実行者の判定)が、形のファイルに合い、直したあとの写真がある画面ごとに判定を 1 件ずつ持ち、直した指摘のすべての番号がいずれかの判定の指摘の番号に入り、判定「崩れている」が指摘の番号を 1 件以上持つことを確かめる。確かめる前に、直す前と直したあとの写真が同じ画面の「崩れている」は「決まらない」に置き換える
// 引数: "<一時フォルダのパス>"
// 読むもの: <一時フォルダのパス>/写真の判定.json、写真の一覧.json と、その画面の前の写真と後の写真、直しの案.json
// 書くもの: <一時フォルダのパス>/写真の判定.json(判定を置き換えたときだけ。外れを 1 件 1 行で標準エラーに出す)
// 終了コード: 0 は合う。1 は外れ。2 は呼び出しの誤りか、読めない
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { run as checkShape } from './check-shape.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));

// 直した指摘の番号(直しの案の files のうち、status が「書く」のファイルの fixes の番号)を、小さい順に返す
export function fixedNumbers(plan) {
  const out = new Set();
  for (const f of plan.files ?? []) if (f.status === '書く') for (const x of f.fixes ?? []) out.add(x.number);
  return [...out].sort((a, b) => a - b);
}

// 後の写真があり、前と後の写真が同じ(same が真)画面の「崩れている」を「決まらない」に置き換えた判定を返す。置き換えがないときは null
export function settleSame(judgement, list, same) {
  const shots = new Set(list.画面.filter((s) => s.後の写真 && same(s)).map((s) => s.画面のパス));
  let changed = false;
  const 判定 = judgement.判定.map((j) => {
    if (j.判定 !== '崩れている' || !shots.has(j.画面のパス)) return j;
    changed = true;
    return { ...j, 判定: '決まらない', 理由: '直す前と直したあとの写真が同じで、直しが画面に出ていない' };
  });
  return changed ? { ...judgement, 判定 } : null;
}

// 外れの一覧を返す。空のとき合格
export function problems(judgement, list, plan) {
  const out = [];
  const withAfter = list.画面.filter((s) => s.後の写真).map((s) => s.画面のパス);
  const fixed = new Set(fixedNumbers(plan));
  const seen = new Map();
  judgement.判定.forEach((j, i) => {
    seen.set(j.画面のパス, (seen.get(j.画面のパス) ?? 0) + 1);
    if (!withAfter.includes(j.画面のパス)) out.push(`/判定/${i}/画面のパス ${j.画面のパス} が、直したあとの写真がある画面にない。直し方: 写真の一覧.json の画面の画面のパスにする`);
    j.指摘の番号.forEach((n) => { if (!fixed.has(n)) out.push(`/判定/${i}/指摘の番号 ${n} が、直した指摘にない(直した指摘: ${[...fixed].join('、') || 'なし'})。直し方: 直した指摘の番号にする`); });
    if (j.判定 === '崩れている' && j.指摘の番号.length === 0) out.push(`/判定/${i} が「崩れている」なのに指摘の番号が空である。直し方: 崩れた原因と考える直した指摘の番号を書く。決まらないときは、判定を「決まらない」にする`);
  });
  for (const s of withAfter) {
    const n = seen.get(s) ?? 0;
    if (n === 0) out.push(`画面 ${s} の判定がない。直し方: 判定に 1 件書く`);
    if (n > 1) out.push(`画面 ${s} の判定が ${n} 件ある。直し方: 1 件にする`);
  }
  const judged = new Set(judgement.判定.flatMap((j) => j.指摘の番号));
  for (const n of fixed) if (!judged.has(n)) out.push(`直した指摘 ${n} が、どの判定の指摘の番号にもない。直し方: その指摘の直したあとの見た目を確かめた判定の指摘の番号に入れる`);
  return out;
}

function main(argv) {
  const stop = (code, reason, next) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`); return code; };
  if (argv.length !== 1) return stop(2, 'check-photo-judgement.mjs の引数が 1 つでない。', 'node "<SKILL.md があるフォルダ>/scripts/check-photo-judgement.mjs" "<一時フォルダのパス>" の形で、もう一度実行する。');
  const [tmp] = argv;
  const shape = checkShape(path.join(HERE, '..', 'references', '写真の判定.schema.json'), path.join(tmp, '写真の判定.json'));
  if (shape.code !== 0) {
    for (const l of shape.lines) process.stderr.write(`${l}\n`);
    return stop(shape.code === 2 ? 2 : 1, '写真の判定.json が形のファイルに合わない(上の行)。', '上の行の直し方に沿って、写真の判定.json を直す。');
  }
  let judgement; let list; let plan;
  try {
    judgement = JSON.parse(fs.readFileSync(path.join(tmp, '写真の判定.json'), 'utf8'));
    list = JSON.parse(fs.readFileSync(path.join(tmp, '写真の一覧.json'), 'utf8'));
    plan = JSON.parse(fs.readFileSync(path.join(tmp, '直しの案.json'), 'utf8'));
  } catch (e) { return stop(2, `読めない(${String(e.message).split('\n')[0]})。`, '一時フォルダの 写真の一覧.json と 直しの案.json を確かめてから、もう一度実行する。'); }
  // 写真を読めない画面は、同じでないとする
  const same = (s) => { try { return fs.readFileSync(path.resolve(tmp, s.前の写真)).equals(fs.readFileSync(path.resolve(tmp, s.後の写真))); } catch { return false; } };
  const settled = settleSame(judgement, list, same);
  if (settled) {
    judgement = settled;
    fs.writeFileSync(path.join(tmp, '写真の判定.json'), JSON.stringify(judgement));
  }
  const list2 = problems(judgement, list, plan);
  for (const p of list2) process.stderr.write(`${p}\n`);
  if (list2.length) return stop(1, '写真の判定.json が確かめに外れた(上の行)。', '上の行の直し方に沿って、写真の判定.json を直す。');
  return 0;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) process.exitCode = main(process.argv.slice(2));
