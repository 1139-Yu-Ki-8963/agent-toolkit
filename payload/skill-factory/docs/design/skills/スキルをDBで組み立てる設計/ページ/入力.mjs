// 目的: 確かめのスクリプトが共通で使う、agent-toolkit の写しの読み込みと、DB の用意を持つ。
// 読むもの: 引数で受け取った agent-toolkit の写しのフォルダ
// 書くもの: なし(メモリの上の DB にだけ書く)
import fs from 'node:fs';
import path from 'node:path';
import { loadAll, readOne } from '../確かめ/共通.mjs';
import { importList } from './一覧のデータ.mjs';

export const DATA_FILES = ['種類', '出どころ', '工程', 'カテゴリー', '観点', '物', '目的', 'スキルの関連', 'スキルの出力', '規約の説明', '置き場所', '目的の絵', '分類', '外部ツール'].map((n) => `${n}.json`);
export const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
// 紹介動画(名前 → 動画、表紙、秒数。外部ツールは、説明の note も持つ)。scripts/goal-videos.json は、目的の動画と、外部ツールの動画を、同じ並びに持つ。DB の表 sf_goal_video に入れるのは目的の動画だけなので、2 つに分けて返す。目的にも外部ツールにもない名前は、名前の誤りなので止まる
function readVideos(root) {
  const file = path.join(root, 'scripts/goal-videos.json'); if (!fs.existsSync(file)) return { goals: {}, tools: {} };
  const names = (n, key) => { const p = path.join(root, 'catalog/データ', n); return new Set(fs.existsSync(p) ? readJson(p)[key].map((x) => x.name) : []); }; const goals = names('目的.json', 'goals'); const tools = names('外部ツール.json', 'items');
  const all = Object.entries(readJson(file).videos); const none = all.filter(([n]) => !goals.has(n) && !tools.has(n)).map(([n]) => n); if (none.length) throw new Error(`goal-videos.json の名前が、目的.json にも 外部ツール.json にもない: ${none.join('、')}`);
  return { goals: Object.fromEntries(all.filter(([n]) => goals.has(n))), tools: Object.fromEntries(all.filter(([n]) => !goals.has(n))) };
}
export const goalVideos = (root) => readVideos(root).goals;
export const toolVideos = (root) => readVideos(root).tools;
// agent-toolkit の写しの、一覧のデータと、配布フォルダの全スキルを読む
export function readToolkit(root) {
  const data = Object.fromEntries(DATA_FILES.map((n) => [n, readJson(path.join(root, 'catalog/データ', n))]));
  const conf = readJson(path.join(root, 'scripts/skill-catalog.json'));
  const skills = conf.folders.flatMap((f) => f.skills.map((s) => readOne(path.join(root, 'payload', f.dir, '.claude/skills', s.name), s.name)));
  return { data, conf, skills };
}
// スキルと一覧のデータを、1 つの DB に入れる。雛形の型として取り込めないスキル(最終出力の表を持たない)は、一覧の上では、置き場の DB にないスキルと同じに扱い、行を元の形のまま持つ
// DB は、前提のツールの下限の版を、ツールごとに 1 つだけ持つ。写しの中で、いちばん多いスキルが書く版と違う版を書くスキル(skill-factory の一部)も、同じように、行を元の形のまま持つ
export function buildDb(tk) {
  const needs = (s) => (s.model?.tools ?? []).filter((t) => t.class === '前提').map((t) => [t.tool, JSON.stringify([t.min_version ?? null, t.series ?? []])]);
  const count = new Map(); for (const s of tk.skills) for (const [tool, v] of needs(s)) { const c = count.get(tool) ?? count.set(tool, new Map()).get(tool); c.set(v, (c.get(v) ?? 0) + 1); }
  const main = new Map([...count].map(([tool, c]) => [tool, [...c].sort((a, b) => b[1] - a[1])[0][0]]));
  for (const s of tk.skills) { const off = needs(s).filter(([tool, v]) => v !== main.get(tool)).map(([tool]) => tool); if (off.length) { s.model = null; s.why = `前提のツール ${off.join('、')} の下限の版が、ほかのスキルと違う`; } }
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
