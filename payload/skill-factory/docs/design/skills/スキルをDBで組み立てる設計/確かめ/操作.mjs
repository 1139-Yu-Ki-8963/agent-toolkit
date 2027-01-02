// 目的: 同じ操作を、決まった文でない言い方で書いた文を見つけて、使う決まった文と値を示す(表は ../型.sql の sentence_op)。操作を一覧に加える。引数: なし(部品)
// 書くもの: DB の表 sentence_op_use(refreshOps)、sentence_op、sentence_op_form、sentence_type、sentence_type_param、sentence_op_reason(addOp)
import { resolver } from './lib.mjs';
import { similarity } from './似た文の比べ.mjs';
import { addParams, addType, hook, opReader, opTrim, readLines, shapeOf, split, useForms } from './型.mjs';
const all = (db, s, ...a) => db.prepare(s).all(...a);
const bare = (s) => opTrim(s).replace(/⟦\d+⟧/g, '⟦⟧');
const HOLE = /⟦([^⟧]+)⟧/g; const shown = (form) => form.replace(HOLE, '〔$1〕');
// 決まった文でない文から、入れる値の候補を読み取る。決まった文の、値の前後の字の手がかり(値のすぐ後ろの助詞)で区切れた所だけを出す
const PICK = {
  パス: [/^[^((]*?(`[^`]+`(?:\/[^\s、。]+)?|<[^<>]+>(?:\/(?:<[^<>]+>|[^\s<>`、。])+)?)/u, /: (.+?) ?(?:に|を|の権限|が)/u], 'パスかファイル': [/: (.+?) ?の(?:パスと)?権限/u], '出力の 1 行目': [/[((]<([^<>]+)>[))]/u], 外れの行の出どころ: [/[((]<([^<>]+)>[))]/u, /、(.+?) ?を(?:読んで|見て|直して|直し)/u],
  ファイルか結果の名前: [/: (.+?) ?(?:が|は|を)/u], 役割の名前: [/: (.+?) ?の返り値/u, /: (.+?) ?(?:が|から)/u], すること: [/: (.+?[てで])から/u], 直す物: [/(?:読んで|見て) ?(.+?) ?を(?:直|修正)/u],
  読む物の並び: [/^(.+?) ?の(?:中の)?文(?:章)?(?:は|を)/u, /^(.+?) ?(?:は|を|に)/u], 値の出どころ: [/(?:山かっこ|<>) ?を ?(.+?) ?の(?:同じ名前の)?値/u], 一覧: [/「([^」]+)」/u], いま処理している物: [/「((?:いま|今)処理している[^」]*)」/u], 番号: [/step (\d+-\d+(?:(?: から |、)\d+-\d+)*)/u], 項目の並び: [/(?:から|読んで)、?(.+?) ?を、?[^を]*$/u] };
function suggest(db, o) {
  const forms = all(db, 'SELECT t.id, t.form FROM sentence_op_form f JOIN sentence_type t ON t.id = f.type_id WHERE f.op = ? ORDER BY f.seq', o.op.name);
  // 形が 2 つ以上ある操作は、値の外の字が、いちばん似た形を示す
  const grams = (s) => new Set(Array.from({ length: Math.max(s.length - 1, 1) }, (_, i) => s.slice(i, i + 2))); const g = grams(o.body); const score = (f) => { const x = [...grams(f.form.replace(HOLE, ''))]; return x.filter((v) => g.has(v)).length / x.length; };
  const f = forms.reduce((a, b) => (score(b) > score(a) + 1e-9 ? b : a));
  const values = all(db, 'SELECT name, fit FROM sentence_type_param WHERE type_id = ? ORDER BY pos', f.id).map((p) => { let v; for (const r of PICK[p.name] ?? []) { v = r.exec(o.body)?.[1]?.trim(); if (v) break; }
    if (v && p.name === '項目の並び') v = v.replace(/と、/g, '、').replace(/^([^、と]+)と([^、と]+)$/, '$1、$2');
    return `${p.name}=${v && (!p.fit || new RegExp(p.fit, 'u').test(v)) ? v : '(文から読み取れない。自分で決める)'}`; });
  return `操作「${o.op.name}」の決まった文「${shown(f.form)}」を使い、${values.length ? `値に ${values.join('、')} を入れる` : '値は入れない'}(欄 文 に {"操作": "${o.op.name}"${forms.length > 1 ? `, "形": ${forms.indexOf(f) + 1}` : ''}, "値": {…}} と書く)。使えないときは、表 sentence_op_reason に、理由の行を入れる`;
}
hook.suggest = suggest;
// 今の文から、操作の条件に当たる文の一覧を作り直す
export function refreshOps(db) {
  db.exec('DELETE FROM sentence_op_use'); const op = opReader(db); const un = new Map(); const put = db.prepare('INSERT OR IGNORE INTO sentence_op_use(skill, place, body, op, fit, fix) VALUES(?,?,?,?,?,?)');
  for (const l of readLines(db)) { if (!un.has(l.skill)) un.set(l.skill, resolver(db, l.skill).un);
    for (const s of split(l.text)) { const o = op(un.get(l.skill)(s)); if (o) put.run(l.skill, l.step_key ?? `${l.section}#`, bare(s), o.op.name, o.type ? 1 : 0, o.type ? null : suggest(db, o)); } }
  db.exec('DELETE FROM calc_dirty');
}
// 字の並びが近い操作の 3 つ(名前と、決まった文と、すること)
const pairs = (s) => { const p = new Set(Array.from({ length: Math.max(s.length - 1, 1) }, (_, i) => s.slice(i, i + 2))); return new Map([...p].map((x) => [x, 1 / Math.sqrt(p.size)])); };
export function nearOps(db, text) {
  return all(db, 'SELECT o.name, t.form FROM sentence_op o JOIN sentence_op_form f ON f.op = o.name JOIN sentence_type t ON t.id = f.type_id WHERE f.seq = 1').map((r) => ({ ...r, v: similarity(pairs(text.replace(/〔[^〕]*〕/g, '')), pairs(r.form.replace(HOLE, ''))) })).sort((a, b) => b.v - a.v || (a.name < b.name ? -1 : 1)).slice(0, 3);
}
// 操作を一覧に加える。op は { 名前, すること, 文(値を入れる所は〔名前〕), 条件(正規表現), 見た近い操作 }。前からある文は、理由の行を付けて通し、次に来る文から止める
export function addOp(db, op) {
  for (const k of ['名前', 'すること', '文', '条件']) if (!String(op[k] ?? '').trim()) throw new Error(`直し「操作を加える」に、欄 ${k} がない`);
  if (all(db, 'SELECT 1 FROM sentence_op WHERE name = ?', op.名前).length) throw new Error(`操作「${op.名前}」は、もう一覧にある`);
  const sample = op.文.replace(/〔[^〕]*〕/g, '見本'); let cond; try { cond = new RegExp(op.条件, 'u'); } catch (e) { throw new Error(`条件が正規表現でない: ${e.message}`); }
  if (split(op.文).filter((s) => s.trim()).length !== 1) throw new Error('決まった文は、1 つの文で書く');
  if (!cond.test(sample)) throw new Error(`条件が、決まった文に当たらない: ${op.文}`);
  const was = opReader(db)(sample); if (was) throw new Error(`この文は、もうある操作「${was.op.name}」に当たる。その操作の決まった文を使う`);
  for (const r of all(db, 'SELECT o.name, t.form FROM sentence_op o JOIN sentence_op_form f ON f.op = o.name JOIN sentence_type t ON t.id = f.type_id')) if (cond.test(r.form.replace(HOLE, '見本'))) throw new Error(`条件が、もうある操作「${r.name}」の決まった文にも当たる。条件を狭める`);
  const near = nearOps(db, op.文); const list = near.map((n) => `「${n.name}」(${shown(n.form)})`).join('、');
  if (near.some((n) => !(op.見た近い操作 ?? []).includes(n.name))) throw new Error(`操作「${op.名前}」は一覧にない。近い操作: ${list}。同じ操作があれば、それを使う。新しい操作として加えるときは、この 3 つの名前を欄 見た近い操作 に入れる`);
  const names = [...op.文.matchAll(/〔([^〕]+)〕/g)].map((m) => m[1]); if (new Set(names).size !== names.length) throw new Error('値を入れる所の名前が、重なっている');
  const form = op.文.replace(/〔([^〕]+)〕/g, '⟦$1⟧');
  // 同じ定型文が、もうあるときは、その行を使う。値を入れる所の名前だけが違う定型文は、増やさない
  const same = db.prepare('SELECT id, form FROM sentence_type WHERE form = ? OR shape = ?').get(form, shapeOf(form)); if (same && same.form !== form) throw new Error(`値を入れる所の名前だけが違う定型文 ${same.id}「${shown(same.form)}」がある。その名前を使う`);
  const type = same?.id ?? addType(db, form, { shared: 1, origin: '操作' }); if (same) db.prepare('UPDATE sentence_type SET shared = 1 WHERE id = ?').run(type); else addParams(db, type, form);
  names.forEach((n, i) => db.prepare('UPDATE sentence_type_param SET name = ? WHERE type_id = ? AND pos = ?').run(n, type, i + 1)); // 操作の値は、決まった文に書いた名前のままで受ける(重なる名前は、上で断った)
  db.prepare('INSERT INTO sentence_op(name, seq, what, cond) SELECT ?, max(seq) + 1, ?, ? FROM sentence_op').run(op.名前, op.すること, op.条件); db.prepare('INSERT INTO sentence_op_form(op, seq, type_id) VALUES(?, 1, ?)').run(op.名前, type);
  useForms(db); refreshOps(db);
  const n = db.prepare("INSERT INTO sentence_op_reason(skill, place, body, op, reason) SELECT skill, place, body, op, '操作を加えた時点で、もうあった文(そろえていない)' FROM sentence_op_use WHERE op = ? AND fit = 0").run(op.名前).changes;
  return `操作「${op.名前}」を加えた(近い操作: ${list})。前からある文 ${n} 件に、理由の行を付けた`;
}
