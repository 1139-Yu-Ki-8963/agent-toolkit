// 目的: 高い計算(スキルを読む、事実を集める、ない状態で動かす、部品の中身を調べる)の結果を、控えのフォルダに残し、入る物が 1 つも変わっていないときだけ、使い回す。1 本だけを直して登録するときに、変わっていない 32 本の計算をやり直さないための部品。
// 引数: なし(部品)。keep.dir が控えのフォルダ(null のときは、控えを読まず、書かない)。keep.use が真のときだけ、控えを読む(全部の入れ直しは、前の回の控えを読まない。同じ回の中で書いた控え(keep.fresh)だけを読む。関所、版を入れる直前、取り込みのあとの 3 か所が、同じ中身を調べるため)
// 読むもの: 控えのフォルダ、スクリプトと決まりのファイル(試し/、確かめ/、設計のフォルダの .sql)。書くもの: 控えのフォルダ
// 使い回してよいかは、名前でなく、中身で決める: (1) スクリプトと決まりのファイルの全部、node の版、PATH から見つかるツール(node、git など)の場所、ツールの場所の環境変数、呼ぶ側が渡した入力の値が、同じ。(2) 計算の中で DB に聞いた文の全部を、今の DB に聞き直して、答えが、1 つ残らず同じ。どちらかが違えば、書いた行を取り消して、計算し直す
// 控えを使った記録の日時(表 scan_run の ran_at)は、本当に動かした日時のまま
import crypto from 'node:crypto'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import v8 from 'node:v8'; import { fileURLToPath } from 'node:url';
export const keep = { dir: null, use: false, used: {}, made: {}, fresh: new Set() };
const digest = (x) => crypto.createHash('sha256').update(x).digest('hex'); const hashOf = (v) => digest(v8.serialize(v));
const HERE = fileURLToPath(new URL('../', import.meta.url)); let code = null;
// スクリプトと決まりの全部の値。スクリプト、SQL、一覧(.tsv、.json)のどれが変わっても、控えは全部、使わない
const codeOf = () => (code ??= digest(JSON.stringify([process.version, os.userInfo().username, process.cwd(), ...['sh', 'env', 'uname', 'node', 'npm', 'npx', 'git'].map((n) => (process.env.PATH ?? '').split(path.delimiter).map((d) => path.join(d, n)).find((f) => fs.existsSync(f)) ?? ''), ...['TEXTLINT_BIN', 'TEXTLINT_CONFIG', 'SKILL_OUTPUT_CSS', 'SKILL_EXTENSION', 'SKILL_DATA_CHECK_TOOLS', 'SENTENCE_FORMS', 'QUALITY_CHECK_PART', 'TEST_TOOLS_LIST'].map((k) => { const v = process.env[k] ?? ''; return [k, v, v && !v.includes(':') && fs.existsSync(v) && fs.statSync(v).isFile() ? digest(fs.readFileSync(v)) : '']; }),
  ...['', '試し', '確かめ'].flatMap((d) => fs.readdirSync(path.join(HERE, d)).filter((f) => /\.(mjs|sql|tsv|json)$/.test(f)).sort().map((f) => [d, f, digest(fs.readFileSync(path.join(HERE, d, f)))]))])));
const fileOf = (kind, name) => path.join(keep.dir, kind, `${name}.控え`);
const count = (o, kind) => { o[kind] = (o[kind] ?? 0) + 1; };
export function load(kind, name, input) {
  if (!keep.dir || !(keep.use || keep.fresh.has(fileOf(kind, name))) || !fs.existsSync(fileOf(kind, name))) return null;
  const got = v8.deserialize(fs.readFileSync(fileOf(kind, name))); return got.key === hashOf([codeOf(), input]) ? got : null;
}
export function save(kind, name, input, got) {
  count(keep.made, kind); if (!keep.dir) return; const f = fileOf(kind, name); fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(`${f}.書き中`, v8.serialize({ ...got, key: hashOf([codeOf(), input]) })); fs.renameSync(`${f}.書き中`, f); keep.fresh.add(f);
}
export const hit = (kind) => count(keep.used, kind);
// 計算 fn(db) を動かす。DB に聞いた文と答えの値、書いた文を、順に控える。控えがあれば、同じ順にたどって、聞く文は答えを比べ、書く文は書く
export function memo(db, kind, name, input, fn) {
  if (!keep.dir) return fn(db);
  const old = load(kind, name, input);
  if (old) { db.exec('SAVEPOINT keep_replay'); let same = true;
    try { for (const [how, sql, args, want] of old.events) { if (how === 'exec') db.exec(sql); else { const r = db.prepare(sql)[how](...args); if (how !== 'run' && hashOf(r) !== want) { same = false; break; } } } } catch { same = false; }
    if (same) { db.exec('RELEASE keep_replay'); hit(kind); return old.value; } db.exec('ROLLBACK TO keep_replay; RELEASE keep_replay'); }
  const events = []; const watch = { exec: (sql) => { events.push(['exec', sql]); return db.exec(sql); }, prepare: (sql) => { const st = db.prepare(sql); const call = (how) => (...args) => { const r = st[how](...args); events.push([how, sql, args, how === 'run' ? null : hashOf(r)]); return r; }; return { all: call('all'), get: call('get'), run: call('run') }; } };
  const value = fn(watch); save(kind, name, input, { events, value }); return value;
}
// 部品の中身を調べた行(表 need_scan。部品を入れたトリガーが、1 行ずつ調べて作る)。部品の名前と中身の値、調べるトリガーの文、語の一覧が同じ部品は、控えの行を入れる。違う部品は、調べる。
// 部品を入れる間(fn)だけ、入れた時のトリガーを外し、同じ定義で戻してから、入れた部品の全部について、控えの行を入れるか、調べるトリガーを動かす
export function scanned(db, name, fn) {
  if (!keep.dir) return fn(); const all = (s, ...a) => db.prepare(s).all(...a);
  const defs = all("SELECT name, sql FROM sqlite_master WHERE type = 'trigger' AND name IN ('need_scan_insert', 'need_rescan_run') ORDER BY name"); const input = [defs.map((d) => ({ ...d })), all('SELECT * FROM need_word ORDER BY class, how, word')]; const old = load('必要な物', name, input); const before = new Set(all('SELECT name FROM component').map((r) => r.name));
  const mine = defs.find((d) => d.name === 'need_scan_insert'); db.exec('DROP TRIGGER need_scan_insert'); const out = fn(); db.exec(mine.sql);
  const cols = all("SELECT name FROM pragma_table_info('need_scan')").map((r) => r.name); const ins = db.prepare(`INSERT INTO need_scan(${cols.join(', ')}) VALUES(${cols.map(() => '?').join(', ')})`); const run = db.prepare('INSERT INTO need_rescan(name, hash) VALUES(?, ?)'); const of = db.prepare('SELECT * FROM need_scan WHERE component = ?');
  const left = db.prepare('SELECT 1 FROM need_test_part WHERE component = ?'); const now = new Map();
  for (const p of all('SELECT name, hash FROM component ORDER BY name')) { if (before.has(p.name)) continue; const k = `${p.name}\n${p.hash}`; const rows = old?.rows.get(k); if (rows && !left.get(p.name) && !of.get(p.name)) { for (const r of rows) ins.run(...r); hit('必要な物'); now.set(k, rows); continue; } run.run(p.name, p.hash); count(keep.made, '必要な物'); now.set(k, of.all(p.name).map((r) => cols.map((c) => r[c]))); }
  save('必要な物', name, input, { rows: now }); return out;
}
