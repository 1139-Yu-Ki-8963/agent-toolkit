#!/usr/bin/env node
// 目的: 写真の判定.json(直す前と直したあとの写真を比べた、実行者の判定)が、形のファイルに合い、直したあとの写真がある画面と幅の組ごとに判定を 1 件ずつ持ち、直した指摘のすべての番号(直す前に開けなかった画面だけに当たる番号を除く)がいずれかの判定の指摘の番号に入り、判定「崩れている」が指摘の番号を 1 件以上持つことを確かめる。確かめる前に、画面の記録が決めた結果で決まる判定(反映されていない疑いがあるとき、比べられない組、変わらない画面の「崩れている」)を「決まらない」に置き換える
// 引数: "<一時フォルダのパス>"
// 読むもの: <一時フォルダのパス>/写真の判定.json、写真の一覧.json、直しの案.json。形の確かめのための references/ の 写真の判定.schema.json、写真の一覧.schema.json、直しの案.schema.json(check-shape.mjs が、.tools/node_modules の Ajv 一式と一緒に読む)。部品の checked-json.js
// 書くもの: <一時フォルダのパス>/写真の判定.json(判定を置き換えたときだけ。書いた直後に形を確かめる。外れを 1 件 1 行で標準エラーに出す)。止まるときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は合う。1 は 写真の判定.json の外れ(形の外れを含む)。2 は呼び出しの誤りか、JSON を読めないか、写真の一覧.json か直しの案.json が形に合わないか、想定していない誤り
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { misfits, onUnexpected, parseJson, readChecked, stop, writeChecked } from './checked-json.js';

// 直した指摘の番号(直しの案の files のうち、status が「書く」のファイルの fixes の番号)を、小さい順に返す
export function fixedNumbers(plan) {
  const out = new Set();
  for (const f of plan.files ?? []) if (f.status === '書く') for (const x of f.fixes ?? []) out.add(x.number);
  // 番号の一覧を、外れの行で読みやすいように小さい順に並べる
  return [...out].sort((a, b) => a - b);
}

// 写真の一覧の画面と、写真の判定の 1 件を結び付ける組(画面のパスと幅)の書き方
export const placeOf = (x) => `${x.画面のパス}(幅 ${x.幅})`;

// 画面の記録の結果で決まる判定を「決まらない」に置き換えた判定を返す。置き換えがないときは null
export function settleByRecord(judgement, list) {
  const shots = new Map(list.画面.map((s) => [placeOf(s), s]));
  // 直しが 1 か所も画面に出ていないときと、写真が 2 回の撮影で違うときは、写真を見た判定を、直しの結果として使えない
  const why = (j, s) => {
    if (!s || !s.後の写真) return null;
    if (list.反映されていない疑い) return '直す前と直したあとで変わった画面がなく、直しが画面に反映されていない疑いがある';
    if (s.幅の結果 === '比べられない') return s.比べられない理由;
    if (j.判定 === '崩れている' && s.画面の結果 === '変わらない') return '直す前と直したあとの写真が同じで、直しが画面に出ていない';
    return null;
  };
  let changed = false;
  const 判定 = judgement.判定.map((j) => {
    const reason = why(j, shots.get(placeOf(j)));
    if (reason === null || (j.判定 === '決まらない' && j.理由 === reason)) return j;
    changed = true;
    return { ...j, 判定: '決まらない', 理由: reason };
  });
  return changed ? { ...judgement, 判定 } : null;
}

// 外れの一覧を返す。空のとき合格
export function problems(judgement, list, plan) {
  const out = [];
  const withAfter = list.画面.filter((s) => s.後の写真).map(placeOf);
  const fixed = new Set(fixedNumbers(plan));
  const seen = new Map();
  judgement.判定.forEach((j, i) => {
    const place = placeOf(j);
    seen.set(place, (seen.get(place) ?? 0) + 1);
    if (!withAfter.includes(place)) out.push(`/判定/${i}/画面のパス ${place} が、直したあとの写真がある画面と幅の組にない。直し方: 写真の一覧.json の画面の、画面のパスと幅にする`);
    j.指摘の番号.forEach((n) => { if (!fixed.has(n)) out.push(`/判定/${i}/指摘の番号 ${n} が、直した指摘にない(直した指摘: ${[...fixed].join('、') || 'なし'})。直し方: 直した指摘の番号にする`); });
    if (j.判定 === '崩れている' && j.指摘の番号.length === 0) out.push(`/判定/${i} が「崩れている」なのに指摘の番号が空である。直し方: 崩れた原因と考える直した指摘の番号を書く。決まらないときは、判定を「決まらない」にする`);
  });
  for (const s of withAfter) {
    const n = seen.get(s) ?? 0;
    if (n === 0) out.push(`画面 ${s} の判定がない。直し方: 判定に 1 件書く`);
    if (n > 1) out.push(`画面 ${s} の判定が ${n} 件ある。直し方: 1 件にする`);
  }
  const judged = new Set(judgement.判定.flatMap((j) => j.指摘の番号));
  for (const n of fixed) if (!judged.has(n) && !list.写真で確かめない番号.includes(n)) out.push(`直した指摘 ${n} が、どの判定の指摘の番号にもない。直し方: その指摘の直したあとの見た目を確かめた判定の指摘の番号に入れる`);
  return out;
}

function main(argv) {
  if (argv.length !== 1 || !argv[0]) stop(2, 'check-photo-judgement.mjs の引数が 1 つでない。', 'node "<SKILL.md があるフォルダ>/scripts/check-photo-judgement.mjs" "<一時フォルダのパス>" の形で、もう一度実行する。');
  const [tmp] = argv;
  const judgementPath = path.join(tmp, '写真の判定.json');
  const FIX = '上の行の直し方に沿って、写真の判定.json を直す。';
  let judgement = parseJson(judgementPath, { next: '写真の判定.json を、写真の判定の形の JSON で書き直してから、もう一度実行する。' });
  // 写真の判定は実行者が書くので、形の外れは、実行者が直せるように終了コード 1 で返す
  const shape = misfits(judgementPath, '写真の判定');
  if (shape.length) stop(1, '写真の判定.json が形のファイルに合わない(上の行)。', FIX, shape);
  const list = readChecked(path.join(tmp, '写真の一覧.json'), '写真の一覧', { next: 'もう一度返事をする。' });
  const plan = readChecked(path.join(tmp, '直しの案.json'), '直しの案', { next: 'step 3-2 から、もう一度返事をする。' });
  const settled = settleByRecord(judgement, list);
  if (settled) {
    judgement = settled;
    writeChecked(judgementPath, judgement, '写真の判定', { next: 'step 3-12 の写真の判定から、もう一度実行する。' });
  }
  const wrong = problems(judgement, list, plan);
  if (wrong.length) stop(1, '写真の判定.json が確かめに外れた(上の行)。', FIX, wrong);
}

if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  onUnexpected('check-photo-judgement.mjs');
  main(process.argv.slice(2));
}
