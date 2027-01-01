// 目的: 新しい定型文に似た定型文の上位(省くと 3 件)を、重複.mjs の比べ方で、値を〔〕にした文どうしで 1 文ずつ測る。引数: なし(部品)。似方の関数を 型.mjs の hook に入れる
import { hook, shapeOf } from './型.mjs'; import { words } from './重複.mjs'; import { similarity, vectors } from './似た文の比べ.mjs';
const seen = new Map(); const wordsOf = (s, syn, key) => { const k = `${key}\n${s}`; return seen.get(k) ?? seen.set(k, words(s.replace(/[〔〕]/g, ' '), syn)).get(k); };
export function nearTypes(db, form, count = 3) {
  const rows = db.prepare('SELECT word, head FROM dup_synonym ORDER BY word').all(); const syn = new Map(rows.map((r) => [r.word, r.head])); const key = rows.length;
  const types = db.prepare('SELECT id, form FROM sentence_type ORDER BY id').all(); const toks = new Map(types.map((t) => [t.id, wordsOf(shapeOf(t.form), syn, key)])); toks.set('新', wordsOf(shapeOf(form), syn, key));
  const v = vectors(toks); const me = v.get('新');
  return types.map((t) => ({ ...t, score: similarity(me, v.get(t.id)) })).sort((a, b) => b.score - a.score || a.id - b.id).slice(0, count);
}
// 2 つ以上の定型文の、似た上位を、重みを 1 回だけ作って返す。list の行に id があるとき(一覧の行)は、それより前の番号の行だけと比べる
export function nearMany(db, list, count = 3) {
  if (!list.length) return []; const rows = db.prepare('SELECT word, head FROM dup_synonym ORDER BY word').all(); const syn = new Map(rows.map((r) => [r.word, r.head])); const key = rows.length;
  const types = db.prepare('SELECT id, form FROM sentence_type ORDER BY id').all(); const toks = new Map(types.map((t) => [t.id, wordsOf(shapeOf(t.form), syn, key)])); list.forEach((x, i) => { if (!x.id) toks.set(`新${i}`, wordsOf(shapeOf(x.form), syn, key)); });
  const v = vectors(toks); return list.map((x, i) => { const me = v.get(x.id ?? `新${i}`); return types.filter((t) => t.id !== x.id && (!x.id || t.id < x.id || t.id > 9000)).map((t) => ({ ...t, score: Math.min(1, similarity(me, v.get(t.id))) })).sort((a, b) => b.score - a.score || a.id - b.id).slice(0, count); });
}
hook.near = nearTypes; hook.nearMany = nearMany;
