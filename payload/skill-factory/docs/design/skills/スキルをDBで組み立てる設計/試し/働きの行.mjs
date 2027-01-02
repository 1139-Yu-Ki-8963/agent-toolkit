// 目的: step の働き(狙い、動作、対象)の行を入れる部品と、「この 2 つは同じ」の指摘を 1 回で登録する部品。引数: なし(部品)
// 書くもの: DB の表 target_word、step_work、step_work_reason
import { similarity } from '../確かめ/似た文の比べ.mjs';
const get = (db, sql, ...a) => db.prepare(sql).get(...a);
const canon = (db, t) => get(db, 'SELECT coalesce(same_as, target) c FROM target_word WHERE target = ?', t)?.c;
// 字の 2 つ組 → 重み(長さ 1 にそろえる)。similarity は、Map どうしを比べる
const pairs = (s) => { const p = new Set(Array.from({ length: Math.max(s.length - 1, 1) }, (_, i) => s.slice(i, i + 2))); return new Map([...p].map((x) => [x, 1 / Math.sqrt(p.size)])); };
// 表にある語の、字の並びが近い順の 3 つ
export const nearWords = (db, t) => db.prepare('SELECT target FROM target_word').all().map((r) => ({ w: r.target, v: similarity(pairs(t), pairs(r.target)) })).sort((a, b) => b.v - a.v || (a.w < b.w ? -1 : 1)).slice(0, 3).map((r) => r.w);
const list = (near) => (near.length ? near.join('、') : 'なし(表が空)');
// 対象の語を加える。近い語を見たうえで加えることを、欄 見た近い語(出た 3 つの全部)で示す
export function addWord(db, op) {
  if (canon(db, op.語)) return `対象の語「${op.語}」は、もう表にある`;
  const near = nearWords(db, op.語);
  if (near.some((w) => !(op.見た近い語 ?? []).includes(w))) throw new Error(`対象の語「${op.語}」は表にない。近い語: ${list(near)}。合う語があれば、それを使う。新しい語として加えるときは、この語の全部を欄 見た近い語 に入れる`);
  db.prepare('INSERT INTO target_word(target) VALUES(?)').run(op.語);
  return `対象の語「${op.語}」を加えた(近い語: ${list(near)})`;
}

// w は { 狙い, 動作, 対象, 理由: [{ 相手: 'skill/step_key', 理由 }] }
export function addWork(db, skill, key, w) {
  if (!canon(db, w.対象)) throw new Error(`対象の語「${w.対象}」は表にない。近い語: ${list(nearWords(db, w.対象))}。表の語を使うか、先に op「対象の語を加える」で加える`);
  db.prepare('INSERT INTO step_work(skill, step_key, purpose, action, target) VALUES(?,?,?,?,?)').run(skill, key, w.狙い, w.動作, w.対象);
  for (const r of w.理由 ?? []) db.prepare('INSERT INTO step_work_reason(skill, step_key, other_skill, other_step_key, reason) VALUES(?,?,?,?,?)').run(skill, key, ...r.相手.split('/'), r.理由);
}

// op.same は 2 つ。それぞれ、対象の語か、働きの行を持つ 'skill/step_key'。step どうしで動作が違うときは、op.動作 に正しい語を渡す
export function teachSame(db, op) {
  if (op.same.length !== 2) throw new Error('same には、2 つを渡す');
  const items = op.same.map((x) => {
    if (!x.includes('/')) return { target: x };
    const w = get(db, 'SELECT * FROM step_work WHERE skill = ? AND step_key = ?', ...x.split('/'));
    if (!w) throw new Error(`${x} に、働きの行がない。先に、狙い、動作、対象の行を登録する`);
    return w;
  });
  const flagged = () => new Set(db.prepare("SELECT skill || '/' || target k FROM work_hit WHERE rule LIKE '同じ働き%'").all().map((r) => r.k));
  const before = flagged();
  // ユーザーが指した語が表になければ、近い語を知らせてから加える
  const added = [];
  const [a, b] = items.map((i) => { if (!canon(db, i.target)) added.push(addWord(db, { 語: i.target, 見た近い語: nearWords(db, i.target) })); return canon(db, i.target); });
  if (a !== b) { db.prepare('UPDATE target_word SET same_as = ? WHERE same_as = ?').run(a, b); db.prepare('UPDATE target_word SET same_as = ? WHERE target = ?').run(a, b); }
  if (items[0].action && items[1].action && items[0].action !== items[1].action) {
    if (!op.動作) throw new Error(`動作が違う(${items[0].action}、${items[1].action})。正しい動作を、欄 動作 に渡す`);
    for (const i of items) db.prepare('UPDATE step_work SET action = ? WHERE skill = ? AND step_key = ? AND action <> ?').run(op.動作, i.skill, i.step_key, op.動作);
  }
  // 指摘より前からある step は、理由の行を付けて通す(指摘した 1 回の登録が、今の step で止まらないようにする)。次に来る step は止まる
  const now = [...flagged()].filter((k) => !before.has(k));
  for (const k of now) {
    const [skill, key] = k.split('/');
    db.prepare('INSERT INTO step_work_reason SELECT skill, step_key, other_skill, other_step_key, ? FROM step_work_same WHERE skill = ? AND step_key = ? AND other_n < n LIMIT 1')
      .run('同じと指摘した時点で、もうあった step(まとめていない)', skill, key);
  }
  return `${added.map((x) => x + '。').join('')}「${op.same[0]}」と「${op.same[1]}」を同じ対象にした。前からある step ${now.length} 件に、理由の行を付けた`;
}
