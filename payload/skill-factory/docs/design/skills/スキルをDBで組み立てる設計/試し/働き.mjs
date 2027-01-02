#!/usr/bin/env node
// 目的: 本文を書く前に使える step を探す。ユーザーが「同じ」と指摘した組を登録する
//   node 働き.mjs 探す <置き場> --動作 <語> --対象 <語> [--狙い <文>]   (狙いを渡すと、対象が違っても、動作が同じで狙いが近い物も出す)
//   node 働き.mjs 語 <置き場> <語> [--加える]   (表にない語の、近い 3 つを出す。--加える で、出したうえで加える)
//   node 働き.mjs 探す <置き場> --狙い <文>        (環境変数 SKILL_DATA_CHECK_TOOLS の kuromojin が要る)
//   node 働き.mjs 同じ <置き場> <語か skill/step_key> <語か skill/step_key> [--動作 <語>]
// 終了コード: 0 は成功(0 件を含む)。1 は失敗。2 は引数の誤り
import { edit, open } from './置き場.mjs';
import { nearWords } from './働きの行.mjs';
import { similarity, vectors } from '../確かめ/似た文の比べ.mjs';
const [cmd, home, ...rest] = process.argv.slice(2);
const opt = {}; const free = [];
for (let i = 0; i < rest.length; i++) if (rest[i] === '--加える') continue; else if (rest[i].startsWith('--')) opt[rest[i].slice(2)] = rest[++i]; else free.push(rest[i]);
const usage = () => { console.error('使い方: 働き.mjs 探す <置き場> (--動作 語 --対象 語 | --狙い 文) / 働き.mjs 同じ <置き場> A B [--動作 語] / 働き.mjs 語 <置き場> 語 [--加える]'); process.exit(2); };
if (!home) usage();
try {
  if (cmd === '語') {
    if (free.length !== 1) usage();
    const db = open(home); let near; let has;
    try { near = nearWords(db, free[0]); has = db.prepare('SELECT 1 FROM target_word WHERE target = ?').get(free[0]); } finally { db.close(); }
    console.log(has ? `「${free[0]}」は表にある` : `「${free[0]}」は表にない。近い語: ${near.join('、') || 'なし'}`);
    if (!has && rest.includes('--加える')) for (const l of edit(home, [{ op: '対象の語を加える', 語: free[0], 見た近い語: near, reason: '対象の語を加える' }])) console.log(l);
  } else if (cmd === '同じ') {
    if (free.length !== 2) usage();
    for (const l of edit(home, [{ op: '同じと登録する', same: free, 動作: opt.動作, reason: '同じ働きの指摘' }])) console.log(l);
  } else if (cmd === '探す' && (opt.狙い || (opt.動作 && opt.対象))) {
    const db = open(home);
    try {
      let rows = db.prepare(`SELECT w.*, coalesce(c.name, s.name) name, k.common_key, c.name common_name FROM step_work w JOIN step s ON s.skill = w.skill AND s.step_key = w.step_key
        LEFT JOIN step_common k ON k.skill = w.skill AND k.step_key = w.step_key LEFT JOIN common_step c ON c.common_key = k.common_key`).all();
      const canon = (t) => db.prepare('SELECT coalesce(same_as, target) c FROM target_word WHERE target = ?').get(t)?.c;
      let near = () => 0;
      if (opt.狙い) { const { words } = await import('../確かめ/重複.mjs'); const v = vectors(new Map([opt.狙い, ...rows.map((r) => r.purpose)].map((t) => [t, words(t)]))); near = (r) => similarity(v.get(opt.狙い), v.get(r.purpose)); }
      const want = opt.対象 && canon(opt.対象);
      if (opt.対象 && !want) console.log(`対象の語「${opt.対象}」は表にない。近い語: ${nearWords(db, opt.対象).join('、') || 'なし'}`);
      // 対象が同じ物を先に。対象が違っても、動作が同じで狙いが近い物(近さ NEAR 以上)を足す。--狙い だけのときは、狙いの近い順
      const NEAR = 0.4;
      const score = (r) => {
        const v = near(r);
        if (!opt.動作) return v;
        if (want && canon(r.target) === want) return (r.action === opt.動作 ? 3 : 2) + v;
        return r.action === opt.動作 && v >= NEAR ? 1 + v : 0;
      };
      // 同じ共通の step は 1 つにまとめ、使っているスキルを並べる
      const groups = [...Map.groupBy(rows.map((r) => ({ ...r, score: score(r) })).filter((r) => r.score > 0), (r) => r.common_key ?? `${r.skill}/${r.step_key}`).values()]
        .sort((a, b) => b[0].score - a[0].score || (b[0].common_key ? 1 : 0) - (a[0].common_key ? 1 : 0)).slice(0, 10);
      if (!groups.length) console.log('使える物は見つからない');
      for (const g of groups) {
        const r = g[0]; const text = db.prepare('SELECT text FROM (SELECT seq, text FROM step_line_all WHERE skill = ?1 AND step_key = ?2 UNION ALL SELECT line_seq, text FROM step_question_all WHERE skill = ?1 AND step_key = ?2) WHERE text IS NOT NULL ORDER BY seq').all(r.skill, r.step_key).map((x) => x.text).join(' ');
        console.log(`${r.common_name ? `共通の step「${r.common_name}」` : `step「${r.name}」(${r.skill}/${r.step_key})`} | ${r.action} / ${r.target} | 近さ ${r.score.toFixed(2)}\n  狙い: ${r.purpose}\n  文: ${text.slice(0, 300)}\n  使っているスキル: ${[...new Set(g.map((x) => x.skill))].join('、')}`);
      }
    } finally { db.close(); }
  } else usage();
} catch (e) { console.error(`止まった: ${e.message}`); process.exit(1); }
