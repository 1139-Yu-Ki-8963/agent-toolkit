#!/usr/bin/env node
// write-db-crud.mjs のテスト。一時ファイルは TMPDIR の下に作り、終わりに消す。
// 書き出した prep/data.ts を実際に import し、sqlite は node:sqlite の一時のファイルで、postgres は受けた SQL を記録して決まった出力を返す偽の psql で確かめる。
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', 'write-db-crud.mjs');
const checker = path.join(here, '..', 'check-e2e-setup.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'crud-test-'));
const failures = [];
const check = (name, ok, out = '') => { if (!ok) failures.push(`${name}${out ? `\n${out}` : ''}`); };
const run = (dir, kind) => spawnSync(process.execPath, [script, dir, kind], { encoding: 'utf8' });
const BEGIN = '// ── 汎用の DB の操作(write-db-crud.mjs が書く。手で直さない) ──';
const END = '// ── 汎用の DB の操作、ここまで ──';
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
let n = 0;
// e2e のフォルダを作り、prep/data.ts を書き出して import する(同じパスの import は前の部品を返すので、毎回別のフォルダにする)。
const load = async (kind, start) => {
  const dir = path.join(tmp, `e2e-${kind}-${n++}`);
  fs.mkdirSync(path.join(dir, 'prep'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'package.json'), '{ "type": "module" }\n');
  if (start !== undefined) fs.writeFileSync(path.join(dir, 'prep', 'data.ts'), start);
  const r = run(dir, kind);
  check(`${kind} の書き出しが終了コード 0`, r.status === 0, r.stdout);
  return { dir, mod: await import(pathToFileURL(path.join(dir, 'prep', 'data.ts')).href), r };
};
try {
  // 呼び出しの誤り
  check('DB の種類が sqlite か postgres でないと 2', run(tmp, 'mysql').status === 2);
  check('フォルダがないと 2', run(path.join(tmp, 'ない'), 'sqlite').status === 2);

  // 書く場所: ないファイルは作り、印のないファイルは末尾に足し、印のあるファイルは間だけを書き換える。
  const USER = "// 例 1(注文の一覧と詳細)のアプリごとの処理。\nimport { DatabaseSync } from 'node:sqlite';\nexport const newTestId = (s: string): string => 'E2E-' + s + '-';\nexport function createOrder(id: string): string { return id + typeof DatabaseSync; }";
  const s0 = await load('sqlite');
  const text0 = fs.readFileSync(path.join(s0.dir, 'prep', 'data.ts'), 'utf8');
  check('ないファイルを作り、印の 1 組で始まり終わる', text0.startsWith(BEGIN) && text0.endsWith(`${END}\n`) && /作った|足した/.test(s0.r.stdout));
  const s1 = await load('sqlite', USER);
  const text1 = fs.readFileSync(path.join(s1.dir, 'prep', 'data.ts'), 'utf8');
  check('印のないファイルは、元の行をそのまま残して末尾に足す', text1.startsWith(`${USER}\n\n${BEGIN}`) && s1.r.stdout.includes('末尾に足した'));
  check('同じ名前を import する元の行があっても読み込めて、元の関数が残る', typeof s1.mod.createOrder === 'function' && typeof s1.mod.insertRows === 'function' && s1.mod.newTestId('土台-T1') === 'E2E-土台-T1-');
  const f1 = path.join(s1.dir, 'prep', 'data.ts');
  fs.writeFileSync(f1, text1.replace(BEGIN, `${BEGIN}\n// 手で書いた行`) + '\nexport const after = 1;\n');
  const r2 = run(s1.dir, 'postgres');
  const text2 = fs.readFileSync(f1, 'utf8');
  check('印のあるファイルは、間だけを書き換え、印の外の行を変えない', r2.status === 0 && r2.stdout.includes('印の間を書き換えた') && text2.startsWith(`${USER}\n\n${BEGIN}`) && text2.endsWith(`${END}\n\nexport const after = 1;\n`) && !text2.includes('手で書いた行') && text2.includes("kind: 'postgres'") && !text2.includes('node:sqlite\';\nexport type DbTarget'), text2.slice(-200));
  const r3 = run(s1.dir, 'postgres');
  check('2 回流しても同じ中身になる', r3.status === 0 && fs.readFileSync(f1, 'utf8') === text2);
  fs.writeFileSync(f1, `${USER}\n${BEGIN}\n`);
  check('印が片方だけのときは書かずに 2', run(s1.dir, 'sqlite').status === 2 && fs.readFileSync(f1, 'utf8') === `${USER}\n${BEGIN}\n`);
  fs.writeFileSync(f1, `${END}\n${BEGIN}\n`);
  check('印の順が逆のときは 2', run(s1.dir, 'sqlite').status === 2);
  check('書いた TypeScript は enum、namespace、テンプレートの文字列、eval を持たない', !/\benum\b|\bnamespace\b|`|\beval\b|new Function|\bexec\b|shell:/.test(text0 + text2));

  // 書いた prep/data.ts は、関門 urls の画面を開く呼び出しと import の確かめを通る。
  fs.writeFileSync(path.join(s1.dir, '手引き.md'), '## ログインの仕方\n\n- ログインの画面の URL: /login\n- ログインのあとの最初の画面の URL: /home\n');
  fs.writeFileSync(f1, text2);
  const ur = spawnSync(process.execPath, [checker, s1.dir, 'urls', '-', '手引き.md'], { encoding: 'utf8' });
  check('書いた prep/data.ts は関門 urls を通る', ur.status === 0, ur.stdout);

  // sqlite: 例 2(図書の貸し出しと返却)の表 notes に、目印のない行を先に入れておく。
  const { mod: q } = s0;
  const dbFile = path.join(tmp, 'test.db');
  const raw = new DatabaseSync(dbFile);
  raw.prepare('CREATE TABLE notes (id INTEGER PRIMARY KEY, title TEXT NOT NULL UNIQUE, body TEXT, flag INTEGER)').run();
  raw.prepare("INSERT INTO notes (title, body) VALUES ('本の一覧', 'あ'), ('E2E', '目印の頭に似た行'), ('e2e-土台-T1-x', '小文字の行')").run();
  raw.close();
  const db = { kind: 'sqlite', file: dbFile };
  const M = 'E2E-土台-T1-';
  const before = q.countWhere(db, 'notes');
  const long = 'あ'.repeat(10000);
  const rows = [
    { title: `${M}長い`, body: long, flag: true },
    { title: `${M}絵文字😀👍🏽`, body: '😀👍🏽', flag: false },
    { title: null, body: 'NOT NULL 違反' },
    { title: `${M}引用符`, body: 'it\'s "quoted" $$ \\ ;--' },
    { title: '本の一覧', body: 'UNIQUE 違反' },
    { title: `${M}改行`, body: '1 行目\n2 行目\r\n3 行目' },
    { title: `${M}値なし`, body: null, flag: null },
  ];
  // 作成
  const ins = q.insertRows(db, 'notes', rows);
  check('作成: 受け付けた 5 行を DB が返した行で返す', ins.inserted.length === 5 && ins.inserted.every((r) => typeof r.id === 'number') && ins.inserted[0].flag === 1 && ins.inserted[1].flag === 0, JSON.stringify(ins.inserted.map((r) => r.title)));
  check('誤り: NOT NULL と UNIQUE の違反の行が、番号と行と DB の理由を持って failed に入る', ins.failed.length === 2 && ins.failed[0].index === 2 && /NOT NULL/.test(ins.failed[0].reason) && ins.failed[0].row === rows[2] && ins.failed[1].index === 4 && /UNIQUE/.test(ins.failed[1].reason), JSON.stringify(ins.failed));
  // 読み取り
  const got = q.selectRows(db, 'notes', { title: { prefix: M } });
  const byTitle = Object.fromEntries(got.map((r) => [r.title, r]));
  check('読み取り: 目印の行だけを読み、極端な値(1 万字、絵文字、引用符、改行、値なし)が元のまま', got.length === 5 && byTitle[`${M}長い`].body === long && byTitle[`${M}絵文字😀👍🏽`].body === '😀👍🏽' && byTitle[`${M}引用符`].body === rows[3].body && byTitle[`${M}改行`].body === rows[5].body && byTitle[`${M}値なし`].body === null, JSON.stringify(got.map((r) => r.title)));
  check('読み取り: 値なしの where は IS NULL で読む', q.selectRows(db, 'notes', { title: { prefix: M }, body: null }).length === 1);
  check('読み取り: 数える', q.countWhere(db, 'notes', { title: { prefix: M } }) === 5 && q.countWhere(db, 'notes') === before + 5);
  const cols = q.listColumns(db);
  check('読み取り: 表と列の一覧を、型と値なしの可否とともに返す', same(Object.keys(cols), ['notes']) && same(cols.notes.map((c) => c.name), ['id', 'title', 'body', 'flag']) && cols.notes[1].nullable === false && cols.notes[2].nullable === true && cols.notes[1].type === 'TEXT', JSON.stringify(cols));
  // 更新
  const up = q.updateRows(db, 'notes', [
    { where: { title: `${M}絵文字😀👍🏽` }, values: { body: '変えた "値" \'と\'\n改行', flag: 7 } },
    { where: {}, values: { body: 'すべての行' } },
    { where: { title: `${M}改行` }, values: { title: null } },
    { where: { title: `${M}長い` }, values: {} },
  ]);
  check('更新: 行の値を変えて読める', up.changed[0] === 1 && q.selectRows(db, 'notes', { title: `${M}絵文字😀👍🏽` })[0].body === '変えた "値" \'と\'\n改行');
  check('更新: 空の where と空の values を受け付けず、NOT NULL 違反を理由付きで返し、ほかの変更を続ける', same(up.changed, [1, 0, 0, 0]) && same(up.failed.map((f) => f.index), [1, 2, 3]) && /空の where/.test(up.failed[0].reason) && /NOT NULL/.test(up.failed[1].reason) && /values が空/.test(up.failed[2].reason) && q.countWhere(db, 'notes', { body: 'すべての行' }) === 0, JSON.stringify(up));
  // 削除
  const del = q.deleteRows(db, 'notes', [{}, { title: { prefix: '' } }, { title: { prefix: M } }]);
  check('削除: 空の where と空の prefix を受け付けず、目印の行だけを消す', same(del.deleted, [0, 0, 5]) && same(del.failed.map((f) => f.index), [0, 1]) && /空の where/.test(del.failed[0].reason) && /prefix/.test(del.failed[1].reason), JSON.stringify(del));
  check('削除: 件数が前と同じに戻り、目印に似た行(頭だけ同じ、小文字)は残る', q.countWhere(db, 'notes') === before && q.countWhere(db, 'notes', { title: 'E2E' }) === 1 && q.countWhere(db, 'notes', { title: 'e2e-土台-T1-x' }) === 1);
  check('誤り: 値の形の誤り(配列、NaN)を受け付けない', q.insertRows(db, 'notes', [{ title: [1] }, { title: `${M}x`, flag: Number.NaN }]).failed.length === 2 && q.countWhere(db, 'notes') === before);
  check('誤り: ない表の操作を DB の理由で返す', /no such table/.test(q.insertRows(db, 'ない表', [{ a: 1 }]).failed[0]?.reason ?? ''));
  check('db の形が違うと止める', (() => { try { q.selectRows({ kind: 'postgres', psql: ['x'] }, 'notes'); return false; } catch (e) { return /sqlite/.test(e.message); } })());

  // postgres: 偽の psql は、受けた引数と SQL を記録し、SQL の形ごとに決まった出力を返す。
  const log = path.join(tmp, 'psql-log.jsonl');
  const fake = path.join(tmp, 'fake-psql.mjs');
  fs.writeFileSync(fake, [
    "import fs from 'node:fs';",
    "const sql = fs.readFileSync(0, 'utf8');",
    'fs.appendFileSync(process.env.FAKE_PSQL_LOG, JSON.stringify({ args: process.argv.slice(2), sql }) + "\\n");',
    "if (sql.includes('FAIL_ROW')) { process.stderr.write('ERROR:  duplicate key value violates unique constraint \"notes_title_key\"\\n'); process.exit(3); }",
    "if (sql.includes('count(*) AS n')) process.stdout.write('[{\"n\":3}]\\n');",
    "else if (sql.includes('information_schema.columns')) process.stdout.write('[{\"tbl\":\"notes\",\"name\":\"id\",\"type\":\"integer\",\"nullable\":false}, \\n {\"tbl\":\"notes\",\"name\":\"body\",\"type\":\"text\",\"nullable\":true}]\\n');",
    "else if (sql.includes('INSERT INTO')) process.stdout.write('[{\"id\":1,\"title\":\"E2E-土台-T2-a\"}]\\n');",
    "else if (sql.includes('RETURNING 1 AS one')) process.stdout.write('[{\"one\":1}, \\n {\"one\":1}]\\n');",
    "else process.stdout.write('[]\\n');",
  ].join('\n'));
  process.env.FAKE_PSQL_LOG = log;
  const { mod: p } = await load('postgres');
  const pg = { kind: 'postgres', psql: [process.execPath, fake] };
  const calls = () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
  const tricky = 'a $$ b $e2e_ c " d \' e\n😀';
  const pi = p.insertRows(pg, 'we"ird', [{ 'ti"tle': tricky, n: 5, ok: true, none: null }, { 'ti"tle': 'FAIL_ROW' }, {}]);
  const c1 = calls();
  check('postgres: psql に -X -A -t -q -v ON_ERROR_STOP=1 を足して、行ごとに 1 回流す', c1.length === 3 && c1.every((c) => same(c.args, ['-X', '-A', '-t', '-q', '-v', 'ON_ERROR_STOP=1'])), JSON.stringify(c1.map((c) => c.args)));
  const sql0 = c1[0]?.sql ?? '';
  const tag = sql0.match(/\$e2e_[0-9a-f]{16}\$/)?.[0];
  check('postgres: 結果を JSON で読む形で送る', sql0.includes("SELECT coalesce(json_agg(t), '[]'::json) FROM (SELECT * FROM x) t;") && sql0.startsWith("SET client_encoding = 'UTF8';\nWITH x AS (INSERT INTO "), sql0);
  check('postgres: 表と列の名前を二重引用符で囲み、中の " を "" にする', sql0.includes('INSERT INTO "we""ird" ("ti""tle", "n", "ok", "none")'), sql0);
  check('postgres: 文字の値を、値の中にない乱数の印のドル引用にし、数と真偽と値なしはそのまま書く', Boolean(tag) && !tricky.includes(tag) && sql0.includes(`VALUES (${tag}${tricky}${tag}, 5, true, NULL)`), sql0);
  check('postgres: 値のない行は DEFAULT VALUES で足す', (c1[2]?.sql ?? '').includes('INSERT INTO "we""ird" DEFAULT VALUES RETURNING *'));
  check('postgres: 受け付けなかった行は psql の標準エラーを理由に持ち、ほかの行を続ける', pi.inserted.length === 2 && pi.inserted[0].title === 'E2E-土台-T2-a' && pi.failed.length === 1 && pi.failed[0].index === 1 && /duplicate key value/.test(pi.failed[0].reason), JSON.stringify(pi));
  fs.rmSync(log);
  check('postgres: 数えるは JSON の件数を数で返す', p.countWhere(pg, 'notes', { title: { prefix: 'E2E-土台-T2-' } }) === 3 && /WHERE strpos\("title"::text, \$e2e_[0-9a-f]{16}\$E2E-土台-T2-\$e2e_[0-9a-f]{16}\$\) = 1/.test(calls()[0].sql), calls()[0]?.sql);
  check('postgres: 読み取りは行の配列を返し、値なしは IS NULL にする', same(p.selectRows(pg, 'notes', { body: null }), []) && calls()[1].sql.includes('SELECT * FROM "notes" WHERE "body" IS NULL'));
  const pc = p.listColumns(pg);
  check('postgres: 表と列の一覧を、改行をまたぐ JSON から作る', same(pc, { notes: [{ name: 'id', type: 'integer', nullable: false }, { name: 'body', type: 'text', nullable: true }] }), JSON.stringify(pc));
  const pu = p.updateRows(pg, 'notes', [{ where: { title: { prefix: 'E2E-' } }, values: { body: 'x' } }, { where: {}, values: { body: 'x' } }]);
  check('postgres: 更新は変えた行の数を返し、空の where を psql に送らない', same(pu.changed, [2, 0]) && pu.failed.length === 1 && /空の where/.test(pu.failed[0].reason) && calls().length === 4, JSON.stringify(pu));
  const pd = p.deleteRows(pg, 'notes', [{ title: { prefix: 'E2E-' } }, {}]);
  check('postgres: 削除は消した行の数を返し、空の where を psql に送らない', same(pd.deleted, [2, 0]) && pd.failed.length === 1 && calls().length === 5 && calls()[4].sql.includes('DELETE FROM "notes" WHERE strpos('), JSON.stringify(pd));
  check('postgres: 値の中の NUL の字を受け付けない', /NUL/.test(p.insertRows(pg, 'notes', [{ title: 'a\u0000b' }]).failed[0]?.reason ?? '') && calls().length === 5);
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
for (const f of failures) console.log(`失敗: ${f}`);
console.log(failures.length > 0 ? `失敗の数: ${failures.length}` : '成功');
process.exit(failures.length > 0 ? 1 : 0);
