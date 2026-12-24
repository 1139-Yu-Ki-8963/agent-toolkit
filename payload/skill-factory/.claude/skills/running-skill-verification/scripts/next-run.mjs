#!/usr/bin/env node
// 目的: 次に流す回(段階、skill、範囲、回の番号)を、検証用のフォルダの状態から決める
// 引数: "<一時フォルダのパス>"
// 読むもの: <一時フォルダのパス>/計画.json、<検証用のフォルダ>/状態.json と runs/、references/ の、読み書きする JSON の形のファイルと 状態.つながり.json
// 書くもの: <一時フォルダのパス>/回.json、止める条件に当たったときは <検証用のフォルダ>/状態.json の止めた理由
// 終了コード: 0 は次の回がある。1 は中止。2 は引数の誤り。5 は流す回がない(全段階が合格したか、止める条件に当たった)
import fs from 'node:fs';
import path from 'node:path';
import { latestStatus, loadState, print, saveState, work, writeJson } from './plan.mjs';

const { plan, file } = work(process.argv[2]);
const state = loadState(plan);
const end = (reason) => {
  if (reason) {
    state.止めた理由 = reason;
    saveState(plan, state);
  }
  print({ 結果: reason ? '止める' : '全段階が合格', 理由: reason ?? 'なし' });
  process.exit(5);
};
if (state.止めた理由) end(state.止めた理由);
const next = latestStatus(plan, state).find((s) => s.合否 !== '合格');
if (!next) end(null);
const name = '段階 ' + next.段階 + '(' + next.skill.join('、') + ')';
if (state.回.filter((r) => r.キー === next.キー).length >= plan.上限.段階ごとの流す回数) end(name + ' が、段階ごとの流す回数の上限 ' + plan.上限.段階ごとの流す回数 + ' に達した。');
if (next.合否 === '外れ' && state.直し.length >= plan.上限.直して流し直す回数) end(name + ' の外れが残り、直して流し直す回数の上限 ' + plan.上限.直して流し直す回数 + ' に達した。');
const runs = path.join(plan.検証用のフォルダ, 'runs');
const used = fs.existsSync(runs) ? fs.readdirSync(runs).map(Number).filter(Number.isInteger) : [];
const run = { 番号: Math.max(0, ...used, ...state.回.map((r) => r.番号)) + 1, キー: next.キー, 段階: next.段階, skill: next.skill, 範囲: next.範囲 };
writeJson(file('回.json'), run);
print(run);
