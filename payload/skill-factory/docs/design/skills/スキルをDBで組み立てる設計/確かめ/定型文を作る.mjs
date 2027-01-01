#!/usr/bin/env node
// 目的: 定型文の一覧(定型文.tsv)を、今のスキルに合わせる。どの文も使わない行を除き、一覧にない文の候補の行(近い定型文の番号つき、違いは空)を、終わりに加えて書く
// 使い方: 候補の行は、まず、近い定型文を使う文に直せないかを見る。AI の動作が違うときだけ、列「違い」に、近い定型文と動作のどこが違うかを書いて残す。違いが空のままの行は、DB の制約が断る
// 引数: <skills のフォルダ> <書くファイル>(今の一覧を上書きするときは、このフォルダの 定型文.tsv を渡す)。終了コード: 0 は候補 0 行、1 は候補がある(違いを書く)、2 は引数の不足
import fs from 'node:fs'; import path from 'node:path';
import { loadAll, readCommon } from './共通.mjs'; import { readMany } from './並べて読む.mjs'; import { FORM_HEAD, formRow, readForms, shapeOf } from './型.mjs';
const [root, out] = process.argv.slice(2); if (!out) { console.error('引数が足りない: <skills のフォルダ> <書くファイル>'); process.exit(2); }
const dirs = fs.readdirSync(root, { withFileTypes: true }).filter((e) => e.isDirectory() && fs.existsSync(path.join(root, e.name, 'SKILL.md'))).map((e) => path.join(root, e.name)).sort(); const skills = await readMany(dirs); const ng = skills.filter((s) => !s.model); if (ng.length) { for (const s of ng) console.error(`${s.name} を読めない: ${s.why}`); process.exit(1); }
const { db, types } = loadAll(skills, undefined, { common: readCommon(root), stamp: false, near: true }); const rows = readForms(); const used = new Set(types.使った形);
// 近い定型文として、ほかの行が指す行は、使う文がなくても残す
const kept = new Set(rows.filter((r) => used.has(r.form)).map((r) => r.id)); for (const r of [...rows].reverse()) if (kept.has(r.id)) for (const x of r.near) kept.add(x); let next = Math.max(...rows.map((r) => r.id)) + 1;
const more = types.一覧にない文.map((form) => ({ id: next++, from: '追加', form, near: db.prepare('SELECT e.near_id id FROM sentence_type_near e JOIN sentence_type t ON t.id = e.type_id WHERE t.form = ? ORDER BY e.rank').all(form).map((x) => x.id) }));
fs.writeFileSync(out, [FORM_HEAD.join('\t'), ...rows.filter((r) => kept.has(r.id)).map(formRow), ...more.map(formRow)].join('\n') + '\n');
console.log(`一覧 ${rows.length} 行のうち、残した ${kept.size}、除いた ${rows.length - kept.size}。違いを書く候補 ${more.length} 行: ${out}`); const name = new Map(rows.map((r) => [r.id, shapeOf(r.form)]));
for (const m of more) console.log(`  - ${m.id}「${shapeOf(m.form)}」 近い定型文: ${m.near.map((x) => `${x}「${name.get(x) ?? '操作の決まった文'}」`).join('、')}`); process.exit(more.length ? 1 : 0);
