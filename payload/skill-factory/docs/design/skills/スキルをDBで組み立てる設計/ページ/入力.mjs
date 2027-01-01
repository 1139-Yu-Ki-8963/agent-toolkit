// 目的: 確かめのスクリプトが共通で使う、agent-toolkit の写しの読み込みと、DB の用意を持つ。
// 読むもの: 引数で受け取った agent-toolkit の写しのフォルダ
// 書くもの: なし(メモリの上の DB にだけ書く)
import fs from 'node:fs';
import path from 'node:path';
import { loadAll, readOne } from '../確かめ/共通.mjs';
import { importList } from './一覧のデータ.mjs';

export const DATA_FILES = ['種類', '出どころ', '工程', 'カテゴリー', '観点', '物', '目的', 'スキルの関連', 'スキルの出力', '規約の説明', '置き場所', '目的の絵'].map((n) => `${n}.json`);
export const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
// agent-toolkit の写しの、一覧のデータと、配布フォルダの全スキルを読む
export function readToolkit(root) {
  const data = Object.fromEntries(DATA_FILES.map((n) => [n, readJson(path.join(root, 'catalog/データ', n))]));
  const conf = readJson(path.join(root, 'scripts/skill-catalog.json'));
  const skills = conf.folders.flatMap((f) => f.skills.map((s) => readOne(path.join(root, 'payload', f.dir, '.claude/skills', s.name), s.name)));
  return { data, conf, skills };
}
// スキルと一覧のデータを、1 つの DB に入れる。雛形の型として取り込めないスキル(最終出力の表を持たない)は、一覧の上では、置き場の DB にないスキルと同じに扱い、行を元の形のまま持つ
export function buildDb(tk) {
  const { db } = loadAll(tk.skills); db.exec('BEGIN');
  const stat = importList(db, tk.data, tk.conf, new Set(tk.skills.filter((s) => !s.model).map((s) => s.name))); db.exec('COMMIT');
  return { db, stat };
}
// 値を比べる。違う所の場所を返す(同じなら空)
export function diffValue(a, b, at = '', out = [], skip = () => false) {
  if (skip(at)) return out;
  if (a === b) return out;
  if (a && b && typeof a === 'object' && typeof b === 'object' && Array.isArray(a) === Array.isArray(b)) {
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) diffValue(a[k], b[k], `${at}/${k}`, out, skip);
    return out;
  }
  out.push(`${at}: 値が違う`); return out;
}
