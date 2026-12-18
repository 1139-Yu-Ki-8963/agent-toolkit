#!/usr/bin/env node
// 目的: 1 組のつながりの案が、組の対象の上流の記載をすべて 1 つの分け方(つながりの案、下流に無い、人が決める)に持ち、指した上流と下流のキーが材料にあり、下流の記載の工程が上流の次の工程であるかを確かめる
// 引数: "<一時フォルダ>" <組の番号>
// 読むもの: <一時フォルダ>/案-<組の番号>.json、<一時フォルダ>/案の材料-<組の番号>.json
// 書くもの: なし(外れを 1 件 1 行で標準エラーに出す)
// 終了コード: 0 は合う。1 は外れ。2 は引数の誤り
import path from 'node:path';
import { LAYERS, checkShape, fail, readJson } from './ledger-lib.mjs';

if (process.argv.length !== 4 || !/^[0-9]+$/.test(process.argv[3])) fail('引数が合わない', 'node "<SKILL.md があるフォルダ>/scripts/check-proposal.mjs" "<一時フォルダ>" <組の番号> の形で実行する', 2);
const [tmp, n] = process.argv.slice(2);
checkShape('案の材料', path.join(tmp, `案の材料-${n}.json`));
checkShape('つながりの案', path.join(tmp, `案-${n}.json`));
const mat = readJson(path.join(tmp, `案の材料-${n}.json`));
const plan = readJson(path.join(tmp, `案-${n}.json`));
const errs = [];
if (plan.組の番号 !== Number(n)) errs.push(`/組の番号: ${plan.組の番号} が組の番号 ${n} と違う。直し方: ${n} にする`);
const target = new Map(mat.対象.map((e) => [e.キー, e]));
const cand = new Map(mat.下流の候補.map((e) => [e.キー, e]));
const seen = new Map();
const mark = (k, kind) => { if (!target.has(k)) errs.push(`${kind}: 上流のキー ${k} が組の対象にない。直し方: 対象のキーに直す`); else seen.set(k, [...(seen.get(k) ?? []), kind]); };
plan.つながりの案.forEach((x) => { mark(x.上流のキー, 'つながりの案'); if (!cand.has(x.下流のキー)) errs.push(`つながりの案: 下流のキー ${x.下流のキー} が材料の下流の候補にない。直し方: 候補のキーに直す`); else if (target.has(x.上流のキー) && LAYERS.indexOf(cand.get(x.下流のキー).工程) !== LAYERS.indexOf(target.get(x.上流のキー).工程) + 1) errs.push(`つながりの案: ${x.上流のキー} と ${x.下流のキー} の工程が隣り合わない。直し方: 次の工程の記載にする`); });
plan.下流に無い.forEach((x) => mark(x.上流のキー, '下流に無い'));
plan.人が決める.forEach((x) => mark(x.上流のキー, '人が決める'));
for (const k of target.keys()) {
  const kinds = [...new Set(seen.get(k) ?? [])];
  if (kinds.length === 0) errs.push(`上流のキー ${k} が案にない。直し方: つながりの案、下流に無い、人が決めるのどれかに足す`);
  if (kinds.length > 1) errs.push(`上流のキー ${k} が ${kinds.join(' と ')} の両方にある。直し方: 1 つの分け方だけにする`);
}
if (errs.length) fail(`案が材料と合わない(${errs.join(' / ')})`, '外れの行を直して案を書き直してから、もう一度実行する', 1);
