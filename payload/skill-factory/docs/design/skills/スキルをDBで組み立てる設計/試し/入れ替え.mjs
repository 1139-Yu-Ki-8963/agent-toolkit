// 目的: 前に取り込んだスキルのうち、1 本だけを直して登録する(op「1 本を入れ替える」)ための、置き場の側の部品。新しい置き場を隣のフォルダに作り、関所を通ったときだけ、今の置き場と入れ替える。
// 引数: なし(部品。登録する.mjs が使う)。読むもの: 置き場の 控え/一覧.json、今の DB。書くもの: 置き場の 控え/一覧.json、.入れ替え中/(作る間)、.前の置き場/(入れ替える前の中身)
import fs from 'node:fs'; import path from 'node:path'; import { PLACE_DIR } from '../確かめ/lib.mjs'; import { openForms } from '../確かめ/文の形.mjs'; import { OUT, dbPath, handEdits, handLines, open, stop } from './置き場.mjs';
export const KEEP = '控え'; const NEXT = '.入れ替え中'; const PREV = '.前の置き場'; const base = (d) => path.basename(d).normalize('NFC');
// 最後に取り込んだフォルダの一覧。1 本の入れ替えが断られたときは、書き換えない(次の入れ替えも、前の並びから始める)
// root は、共通のフォルダと、並びのスキルのフォルダがある所。差し替えた 1 本が、別の所にあっても、共通は root の隣から読む
// places は、いつもの置き場でないスキルの、フォルダ → 置き場
export function rememberDirs(home, dirs, root, skip, places = {}) { if (skip) return; const f = path.join(home, KEEP, '一覧.json'); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify({ root, dirs: dirs.map((d) => path.resolve(d)), ...(Object.keys(places).length ? { 置き場: Object.fromEntries(Object.entries(places).map(([d, p]) => [path.resolve(d), p])) } : {}) }, null, 1) + '\n'); }
// 入れ替えてよいかを見て、op に dirs(前の並びの、1 本だけを差し替えた物)を入れ、作る先のフォルダを返す
export function prepareOne(home, op) {
  const f = path.join(home, KEEP, '一覧.json'); if (!op.dir) stop('「1 本を入れ替える」に、欄 dir(スキルのフォルダ)がない'); if (!fs.existsSync(f)) stop(`${f} がない。先に「旧のスキルを取り込む」で、全部のスキルを 1 回取り込む`);
  const { root, dirs, 置き場: places = {} } = JSON.parse(fs.readFileSync(f, 'utf8'));
  // 同じ名前のスキルが 2 つ以上の置き場にあるときは、欄 置き場 か、前と同じフォルダで、どの 1 本かを決める。いつもの置き場は、空の字で書く
  const same = dirs.map((d, i) => i).filter((i) => base(dirs[i]) === base(op.dir)); const exact = same.filter((i) => (op.置き場 !== undefined ? (places[dirs[i]] ?? '') === op.置き場 : same.length < 2 || dirs[i] === path.resolve(op.dir))); if (same.length && exact.length !== 1) stop(`${base(op.dir)} は、${same.map((i) => `置き場「${places[dirs[i]] ?? ''}」`).join('、')} にある。どれを入れ替えるかを、欄 置き場 に書く(空の字は、いつもの置き場)`); const at = exact[0] ?? -1; if (at < 0) stop(`前に取り込んだスキルに、${base(op.dir)} がない`);
  const next = path.join(home, NEXT); if (path.resolve(dbPath(next)) === path.resolve(dbPath(home))) stop('設定ファイルが DB の場所を決めている(ほかの表を持つ DB)ときは、「1 本を入れ替える」を使えない');
  // 取り込みのあとに DB の側で直した行は、スキルのフォルダにない。作り直すと消えるので、1 件でもあれば止まる
  if (fs.existsSync(dbPath(home))) { const db = openForms(dbPath(home), { readOnly: true }); try { const r = db.prepare("SELECT skill FROM skill_version WHERE version > 1 UNION SELECT skill FROM skill_switch ORDER BY 1").all(); if (r.length) stop(`取り込んだあとに DB の側で直したスキルがある(${r.map((x) => x.skill).join('、')})。フォルダから入れ替えると、その直しが消えるので、直しの JSON で直す`); } finally { db.close(); } }
  const place = places[dirs[at]]; const at1 = place ? path.posix.join(PLACE_DIR, place, base(op.dir)) : base(op.dir); // 書き出しの中の、このスキルのフォルダ
  // 書き出しと保存用の手の直しは、入れ替えると消えるので、止まる(渡されたフォルダが、書き出しのそのスキルのフォルダのときは、その中の直しは使うので、除く)。表の形の版が違う DB は比べられないので、前の置き場の写し(.前の置き場/)だけが残る
  if (fs.existsSync(dbPath(home))) { let db = null; try { db = open(home); } catch { console.log(`前の DB と、書き出しを比べられなかった(表の形の版が違うなど)。前の中身は ${path.join(home, PREV)} に残る`); }
    if (db) { try { const own = path.resolve(op.dir) === path.resolve(home, OUT, at1) ? `${at1}/` : null; const lost = handEdits(home, db).filter((x) => !(own && x.name === OUT && x.p.startsWith(own))); if (lost.length) stop(`DB の中身と違うファイルが ${lost.length} 個ある。入れ替えると、その中身が消えるので、止めた:\n${handLines(lost)}`); } finally { db.close(); } } }
  op.root = root; op.dirs = dirs.map((d, i) => (i === at ? path.resolve(op.dir) : d)); op.置き場 = Object.fromEntries(op.dirs.map((d, i) => [d, places[dirs[i]]]).filter(([, p]) => p)); fs.rmSync(next, { recursive: true, force: true }); return next;
}
// 通った新しい置き場を、今の置き場と入れ替える。途中で失敗したら、前に戻す。前の中身は .前の置き場/ に 1 回分だけ残す
export function swapHome(home, next) {
  const prev = path.join(home, PREV); fs.rmSync(prev, { recursive: true, force: true }); fs.mkdirSync(prev); const moved = []; const move = (a, b) => { fs.renameSync(a, b); moved.push([a, b]); };
  try { for (const n of fs.readdirSync(home)) if (![KEEP, NEXT, PREV].includes(n)) move(path.join(home, n), path.join(prev, n)); for (const n of fs.readdirSync(next)) move(path.join(next, n), path.join(home, n)); } catch (e) { for (const [a, b] of moved.reverse()) fs.renameSync(b, a); throw e; }
  fs.rmdirSync(next);
}
