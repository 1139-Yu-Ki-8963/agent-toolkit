// 目的: 登録データと直しの文を、設計担当の定型文(表 sentence_type)に結ぶ。当たる定型文がない文は、似た定型文と、どれも当たらない理由を持つ行にして登録する。理由を書くのは人か AI で、この部品は作らない
// 読むもの: 渡された DB、雛形の定型文.json(登録データが決めて入れる文の理由)、作業フォルダの 新しい定型文.json(書き手の文の理由)。 書くもの: 渡された DB、新しい定型文.json(理由の空いた行を足す)
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { designFile, dup, lib, steps, types } from './設計.mjs';
const { q, resolver } = lib; const { formOf, hook, loadForms, newType, readLines, shapeOf, split, trim, useForms } = types;
export const REASONS = '新しい定型文.json'; const HERE = path.dirname(fileURLToPath(import.meta.url));
const read = (f) => (fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : []);

// 雛形が持つ共通の step の文。1 字も変えられないので、当たる定型文がない文は、この理由で登録する
const SEED_WHY = '雛形が持つ共通の step の文で、全スキルが同じ文を使うので、似た定型文に合わせて変えられない';
const seedTexts = () => steps.SEEDS.flatMap((s) => [...s.line.map((l) => l.text), ...s.route.flatMap((r) => [r.cond_note, r.target_note]), ...s.question.flatMap((x) => [x.text, x.other_answer]), ...s.choice.flatMap((c) => [c.name, c.action_note, c.reason, c.next_action])])
  .filter(Boolean).flatMap((t) => split(t.replaceAll('⟦#⟧', 'references/全スキル共通の決まり.md').replaceAll('⟦フォルダ名⟧', 'making-sample'))).map(trim).filter(Boolean);
// 空の DB に、設計担当の定型文の一覧と、雛形が持つ共通の step を入れる。旧のスキルの取り込みと同じ手順で、取り込みの印がある間に入れる。
// 近い定型文の計算は同義語で変わるので、取り込みと同じく、同義語を一覧より前に入れる(入れないと、取り込みでは通る一覧を、ここだけが断る)
export function loadTypeList(db) { db.exec('BEGIN; INSERT INTO legacy_load(id) VALUES(1)'); try { dup.loadSynonyms(db); loadForms(db); steps.foldSteps(db); db.exec('DELETE FROM legacy_load; COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; } }

// スキルの文の全部を見る。定型文に当たる行は、op.型から に書く。当たらない文は、理由があれば登録し、なければ、新しい定型文.json に行を足して、その一覧を返す
export function bindTypes(db, skill, op, dir) {
  useForms(db); const un = resolver(db, skill).un; const file = dir && path.join(dir, REASONS); const own = file ? read(file) : [];
  const have = () => new Set(q(db, 'SELECT form FROM sentence_type').map((t) => t.form)); const reasons = new Map([...seedTexts().map((文) => ({ 文, 理由: SEED_WHY })), ...read(path.join(HERE, '雛形の定型文.json')), ...own].filter((r) => String(r.理由 ?? '').trim()).map((r) => [formOf(r.文), r.理由]));
  const lines = readLines(db).filter((l) => l.skill === skill); let known = have(); const missing = []; const seen = new Set();
  for (const l of lines) for (const s of split(l.text)) {
    const text = trim(un(s)); const form = formOf(text); if (known.has(form) || seen.has(form)) continue; seen.add(form);
    const near = hook.near(db, form); const reason = reasons.get(form);
    if (!reason) { missing.push({ 文: text, 似た定型文: near.map((x) => shapeOf(x.form)), 理由: '' }); continue; }
    newType(db, { 定型文: text, 似た定型文: near.map((x) => x.id), 理由: reason }, (m) => { throw new Error(m); }); known = have(); }
  for (const l of lines) if (split(l.text).every((s) => known.has(formOf(un(s))))) (op.型から ??= []).push(JSON.stringify([l.skill, l.tbl, l.step_key ?? null, l.section ?? null, l.seq, ...(['reason', 'next_action'].includes(l.col) ? [l.col] : [])]));
  if (missing.length && file) fs.writeFileSync(file, `${JSON.stringify([...own.filter((r) => String(r.理由 ?? '').trim()), ...missing], null, 2)}\n`);
  return missing;
}
// 直しで変えた文だけを見る。前からある文と、設計担当の一覧の文のどちらにも当たらない文は、理由を書いてから登録する。理由のない文の一覧を返す
export function newForms(db, skill, before, dir) {
  const un = resolver(db, skill).un; const old = new Set(before.flatMap((l) => split(l.text).map((s) => formOf(un(s))))); const fresh = [...new Set(readLines(db).filter((l) => l.skill === skill).flatMap((l) => split(l.text)).map((s) => trim(un(s))))].filter((t) => !old.has(formOf(t)));
  if (!fresh.length) return [];
  const mem = new Set(fs.readFileSync(designFile('確かめ/定型文.tsv'), 'utf8').split('\n').slice(1).flatMap((l) => split(l.split('\t')[1] ?? '').map((t) => formOf(trim(t)))));
  const file = path.join(dir, REASONS); const own = read(file); const done = new Set(own.filter((r) => String(r.理由 ?? '').trim().length >= 10).map((r) => formOf(r.文)));
  const missing = fresh.filter((t) => !mem.has(formOf(t)) && !done.has(formOf(t))).map((t) => ({ 文: t, 理由: '' }));
  if (missing.length) fs.writeFileSync(file, `${JSON.stringify([...own.filter((r) => String(r.理由 ?? '').trim()), ...missing], null, 2)}\n`);
  return missing;
}
