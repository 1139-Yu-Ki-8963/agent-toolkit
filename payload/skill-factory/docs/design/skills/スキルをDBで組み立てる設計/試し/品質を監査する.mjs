#!/usr/bin/env node
// 目的: DB に登録したスキルが、スキルの作り方の規約に合うかを、機械で決まる条件だけで、この 1 本で全部調べて、スキルごとの合否を出す。AI は使わない。動かして確かめる条件は、動作確認が見る
// 引数: <置き場> [--公開 <スキルのフォルダが並ぶ場所>] [--json <書くファイル>] [スキルの名前 …]
// 読むもの: 置き場の skills.db(コピーを読む)。外れをどう合否に使うかは、表 audit_rule
// 書くもの: --json のファイル(スキルごとの結果。tools/catalog/skill-checks.mjs の欄 quality と同じ形)
// 終了コード: 0 は全部のスキルが合格。1 は不合格がある。2 は引数か DB の誤り
import fs from 'node:fs'; import path from 'node:path';
import { q } from '../確かめ/lib.mjs';
import { report, setup } from './安全性を監査する.mjs';

// DB の行と文で決まる条件。how が null の外れは、そのまま不合格にする
export function auditRows(db) {
  const list = q(db, 'SELECT rule, hit, how FROM audit_rule'); const glob = db.prepare('SELECT ?1 GLOB ?2 AS ok'); const cond = new Map(q(db, 'SELECT id, cond FROM must_check').map((r) => [r.id, r.cond]));
  const rows = [...q(db, 'SELECT rule, skill, target FROM violation'), ...q(db, "SELECT skill, item, hit FROM sf_fact_bad WHERE at IN ('版', '記録')").map((r) => ({ rule: `${r.item} 番 ${cond.get(r.item) ?? '調べた記録'}`, skill: r.skill, target: r.hit }))];
  const kind = new Map(rows.map((r) => [r.rule, null])); for (const k of kind.keys()) kind.set(k, list.filter((l) => glob.get(k, l.rule).ok));
  return rows.map((r) => ({ rule: r.rule, skill: r.skill, target: String(r.target), how: kind.get(r.rule).find((x) => x.hit === '*' || glob.get(String(r.target), x.hit).ok)?.how ?? null }));
}
if (path.basename(process.argv[1] ?? '').normalize('NFC') === '品質を監査する.mjs'.normalize('NFC')) {
  const start = Date.now(); const { opt, db, list, missing } = setup(process.argv.slice(2)); const rows = auditRows(db); const result = new Map();
  for (const skill of list) { if (missing.includes(skill)) continue; const mine = rows.filter((r) => r.skill === skill); const out = [...Map.groupBy(mine.filter((r) => r.how === null), (r) => r.rule)].map(([rule, l]) => ({ script: rule, exit: 1, pass: false, messages: l.map((x) => x.target) }));
    if (!out.length) out.push({ script: '規約に合うかを DB の行と文で決める条件', exit: 0, pass: true, messages: [] });
    if (opt.公開) { const miss = mine.filter((r) => r.how === '公開フォルダで見る').map((r) => r.target.split('(')[0]).filter((f) => !fs.existsSync(path.join(opt.公開, skill, f))); out.push({ script: '公開するフォルダに要るファイル', exit: miss.length ? 1 : 0, pass: !miss.length, messages: miss }); }
    result.set(skill, out); }
  const n = (how) => rows.filter((r) => r.how === how && list.includes(r.skill)).length; const shared = rows.filter((r) => r.how === null && !db.prepare('SELECT 1 FROM skill WHERE name = ?').get(r.skill)); for (const r of shared) console.log(`共通の外れ ${r.rule}: ${r.target.slice(0, 200)}`);
  console.log(`不合格にする外れ ${n(null)} か所。合否に使わず件数だけを出す物: 機械では言い切れない候補 ${n('候補')} か所、規約の原文が求めない物 ${n('一覧だけ')} か所`);
  db.close(); process.exitCode = report('品質', opt, result, missing, start) || (shared.length ? 1 : 0);
}
