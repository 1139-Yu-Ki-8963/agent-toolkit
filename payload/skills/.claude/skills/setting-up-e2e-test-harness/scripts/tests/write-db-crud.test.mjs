#!/usr/bin/env node
// 目的: 決まり/まとめ.sql/write-db-crud.sql が書いた lib/data.ts を import し、4 つの DB の汎用の操作が動くことと、プロジェクトが持つ lib/data.ts を上書きしないことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の 決まり/まとめ.sql/write-db-crud.sql、決まり/まとめ.sql/lib-data.sql、shared/書き出す.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
// 書き出した lib/data.ts を実際に import し、sqlite は node:sqlite の一時のファイルで、postgres、mysql、sqlserver は、受けた SQL を記録して決まった出力を返す偽の psql、mysql、sqlcmd で確かめる。
import '../../../共通/scripts/tests/テストの準備.js';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', '../../共通/scripts/shared', '書き出す.mjs');
const checker = [path.join(here, '..', '../../共通/scripts/shared/e2eを動かす.mjs'), path.join(here, '..', '決まり/e2eを動かす.json'), 'check'];
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'crud-test-'));
const failures = [];
const check = (name, ok, out = '') => { if (!ok) failures.push(`${name}${out ? `\n${out}` : ''}`); };
const run = (dir, kind) => spawnSync(process.execPath, [script, '決まり/まとめ.sql/write-db-crud.sql', `フォルダ:=${dir}`, `種類:=${kind}`], { encoding: 'utf8' });
// 書いたファイルの頭の 2 行。
const HEAD = '// 雛形: lib/data.ts(write-db-crud.mjs) 2.0.0\n// スキルが作り直す。';
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
// 4 つの DB の listColumns の列が、同じキーの並びと同じ値の型を持つかを確かめる。
const COLUMN_KEYS = ['name', 'type', 'nullable', 'primaryKey', 'hasDefault', 'maxLength'];
const sameShape = (cols) => Object.values(cols).flat().length > 0 && Object.values(cols).flat().every((c) => same(Object.keys(c), COLUMN_KEYS) && typeof c.name === 'string' && typeof c.type === 'string' && typeof c.nullable === 'boolean' && typeof c.primaryKey === 'boolean' && typeof c.hasDefault === 'boolean' && (c.maxLength === null || (Number.isInteger(c.maxLength) && c.maxLength > 0)));
const shapes = {};
let n = 0;
// e2e のフォルダを作り、lib/data.ts を書き出して import する(同じパスの import は前の部品を返すので、毎回別のフォルダにする)。
const load = async (kind, start) => {
  const dir = path.join(tmp, `e2e-${kind}-${n++}`);
  fs.mkdirSync(path.join(dir, 'lib'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'package.json'), '{ "type": "module" }\n');
  if (start !== undefined) fs.writeFileSync(path.join(dir, 'lib', 'data.ts'), start);
  const r = run(dir, kind);
  check(`${kind} の書き出しが終了コード 0`, r.status === 0, r.stdout);
  return { dir, mod: await import(pathToFileURL(path.join(dir, 'lib', 'data.ts')).href), r };
};
try {
  // 呼び出しの誤り
  check('DB の種類が sqlite、postgres、mysql、sqlserver のどれでもないと 2', run(tmp, 'oracle').status === 2);
  check('フォルダがないと 2', run(path.join(tmp, 'ない'), 'sqlite').status === 2);

  // 書く場所: lib/data.ts の全体を作り直す。プロジェクトが持つファイルは上書きせずに 5 で終わる。
  const USER = "// 例 1(注文の一覧と詳細)の、前の形の手で書いた行。\nexport const old = 1;\n";
  const s0 = await load('sqlite');
  const text0 = fs.readFileSync(path.join(s0.dir, 'lib', 'data.ts'), 'utf8');
  // 全体を作り直したことを、出力の字で確かめるため
  check('ないファイルを作り、頭の 2 行(雛形の名前と版、持ち主)で始まる', text0.startsWith(HEAD) && /全体を作り直した/.test(s0.r.stdout), text0.slice(0, 200));
  const s1 = await load('sqlite', USER);
  const f1 = path.join(s1.dir, 'lib', 'data.ts');
  const text1 = fs.readFileSync(f1, 'utf8');
  check('スキルが作り直すファイルは、前の行を残さずに全体を作り直す', text1 === text0 && !text1.includes('export const old'));
  const r2 = run(s1.dir, 'postgres');
  const text2 = fs.readFileSync(f1, 'utf8');
  check('DB の種類を変えると、その種類の中身で全体を作り直す', r2.status === 0 && text2.startsWith(HEAD) && text2.includes("kind: 'postgres'") && !text2.includes("kind: 'sqlite'"), text2.slice(0, 300));
  const r3 = run(s1.dir, 'postgres');
  // 中身が同じときに書かなかったことを、出力の字で確かめるため
  check('2 回実行しても同じ中身になり、変更なしと出す', r3.status === 0 && fs.readFileSync(f1, 'utf8') === text2 && /変更なし/.test(r3.stdout));
  const PROJECT = "// 雛形: lib/data.ts(write-db-crud.mjs) 2.0.0\n// プロジェクトが持つ。スキルは上書きしない\nexport const mine = 1;\n";
  fs.writeFileSync(f1, PROJECT);
  const r4 = run(s1.dir, 'sqlite');
  // プロジェクトが持つファイルを書かなかったことを、出力の字で確かめるため
  check('頭にプロジェクトの行があるファイルは、書かずに 5 で終わる', r4.status === 5 && fs.readFileSync(f1, 'utf8') === PROJECT && /プロジェクトが持つ/.test(r4.stderr), r4.stderr);
  // 前の版の印と、印の外の架空の関数 createOrder を持つファイルは、書かずに 6 で終わり、ファイルが変わらない
  const OLD = "import { x } from './x';\n// ── 汎用の DB の操作(write-db-crud.mjs が書く。手で直さない) ──\nexport function insertRows() {}\n// ── 汎用の DB の操作、ここまで ──\nexport function createOrder() { return 1; }\n";
  fs.writeFileSync(f1, OLD);
  const r5 = run(s1.dir, 'sqlite');
  check('前の版の印があるファイルは、書かずに 6 で終わり、ファイルが変わらない', r5.status === 6 && fs.readFileSync(f1, 'utf8') === OLD, r5.stderr);
  check('前の版の印の行と、移す先を出す', r5.stderr.includes('前の版が書いた行: // ── 汎用の DB の操作(write-db-crud.mjs が書く。手で直さない) ──。そのほかの行を lib/services/app-data.ts に移してから流し直す'), r5.stderr);
  // 決定の中身を書く前の比べ(決まり/まとめ.sql/write-prep-decision-files.sql)が、lib/data.ts を書かずに、今の中身と比べることを確かめるため
  const emptyDecision = path.join(tmp, '中身なし.json');
  fs.writeFileSync(emptyDecision, '{"中身":{}}');
  let listNo = 0;
  const cmp = (kind) => spawnSync(process.execPath, [script, '決まり/まとめ.sql/write-prep-decision-files.sql', `決定=${emptyDecision}`, `フォルダ:=${s1.dir}`, `種類:=${kind}`, `控え:=${path.join(tmp, `控え-${listNo++}.json`)}`], { encoding: 'utf8' });
  const c5 = cmp('sqlite');
  check('前の版の印を持つファイルは、移し方がなければ、書かずに 6 で終わる', c5.status === 6 && /^前の版が書いた行: lib\/data\.ts$/m.test(c5.stdout) && fs.readFileSync(f1, 'utf8') === OLD, c5.stdout + c5.stderr);
  fs.writeFileSync(f1, PROJECT);
  const c4 = cmp('sqlite');
  check('プロジェクトが持つファイルは「同じ」とし、書かない', c4.status === 0 && JSON.parse(c4.stdout).compared['lib/data.ts'] === '同じ' && fs.readFileSync(f1, 'utf8') === PROJECT, c4.stdout);
  fs.writeFileSync(f1, text2);
  const c2 = cmp('postgres');
  const c3 = cmp('sqlite');
  // 中身が同じときは「同じ」、DB の種類が違うときは上書きの行が出ることを確かめるため
  check('中身が同じなら「同じ」、DB の種類が違えば上書きを聞き、書かない', c2.status === 0 && JSON.parse(c2.stdout).compared['lib/data.ts'] === '同じ' && c3.status === 4 && /^上書き: lib\/data\.ts$/m.test(c3.stdout) && fs.readFileSync(f1, 'utf8') === text2, c2.stdout + c3.stdout);
  // node が型を外してそのまま実行できない書き方と、コマンドを動かす書き方がないことを確かめるため
  check('書いた TypeScript は enum、namespace、テンプレートの文字列、eval を持たない', !/\benum\b|\bnamespace\b|`|\beval\b|new\s+Function|\bexec\b|shell:/.test(text0 + text2));

  // 書いた lib/data.ts は、準備の検査 urls の画面を開く呼び出しと import の確かめを通る。
  const ev = [{ source: { file: 'README.md', line: 1 } }];
  fs.mkdirSync(path.join(s1.dir, 'info'), { recursive: true });
  fs.writeFileSync(path.join(s1.dir, 'info', '準備情報.json'), JSON.stringify({ categories: { ログイン: { urls: { loginUrl: { value: '/login', evidence: ev }, homeUrl: { value: '/home', evidence: ev } } } } }));
  fs.writeFileSync(f1, text2);
  const ur = spawnSync(process.execPath, [...checker, s1.dir, 'urls', '-', 'info/準備情報.json'], { encoding: 'utf8' });
  check('書いた lib/data.ts は準備の検査 urls を通る', ur.status === 0, ur.stdout);

  // sqlite: 例 2(図書の貸し出しと返却)の表 notes に、目印のない行を先に入れておく。
  const { mod: q } = s0;
  const dbFile = path.join(tmp, 'test.db');
  const raw = new DatabaseSync(dbFile);
  raw.prepare('CREATE TABLE notes (id INTEGER PRIMARY KEY, title TEXT NOT NULL UNIQUE, body TEXT, flag INTEGER)').run();
  raw.prepare("INSERT INTO notes (title, body) VALUES ('本の一覧', 'あ'), ('E2E', '目印の頭に似た行'), ('e2e-t1-x', '小文字の行')").run();
  raw.close();
  const db = { kind: 'sqlite', file: dbFile };
  const M = 'E2E-T1-';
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
  // NOT NULL と UNIQUE の違反を、DB の理由の字で見分けるため
  check('誤り: NOT NULL と UNIQUE の違反の行が、番号と行と DB の理由を持って failed に入る', ins.failed.length === 2 && ins.failed[0].index === 2 && /NOT NULL/.test(ins.failed[0].reason) && ins.failed[0].row === rows[2] && ins.failed[1].index === 4 && /UNIQUE/.test(ins.failed[1].reason), JSON.stringify(ins.failed));
  // 読み取り
  const got = q.selectRows(db, 'notes', { title: { prefix: M } });
  const byTitle = Object.fromEntries(got.map((r) => [r.title, r]));
  check('読み取り: 目印の行だけを読み、極端な値(1 万字、絵文字、引用符、改行、値なし)が元のまま', got.length === 5 && byTitle[`${M}長い`].body === long && byTitle[`${M}絵文字😀👍🏽`].body === '😀👍🏽' && byTitle[`${M}引用符`].body === rows[3].body && byTitle[`${M}改行`].body === rows[5].body && byTitle[`${M}値なし`].body === null, JSON.stringify(got.map((r) => r.title)));
  check('読み取り: 値なしの where は IS NULL で読む', q.selectRows(db, 'notes', { title: { prefix: M }, body: null }).length === 1);
  check('読み取り: 数える', q.countWhere(db, 'notes', { title: { prefix: M } }) === 5 && q.countWhere(db, 'notes') === before + 5);
  const cols = q.listColumns(db);
  check('読み取り: 表と列の一覧を、型と値なしの可否と主キーかとともに返す', same(Object.keys(cols), ['notes']) && same(cols.notes.map((c) => c.name), ['id', 'title', 'body', 'flag']) && cols.notes[1].nullable === false && cols.notes[2].nullable === true && cols.notes[1].type === 'TEXT' && same(cols.notes.map((c) => c.primaryKey), [true, false, false, false]), JSON.stringify(cols));
  const raw2 = new DatabaseSync(dbFile);
  raw2.prepare("CREATE TABLE codes (code TEXT PRIMARY KEY, n INTEGER NOT NULL DEFAULT 0, label VARCHAR(20), wide nvarchar( 30 ), memo CLOB(500), price DECIMAL(10,2))").run();
  raw2.prepare("INSERT INTO codes (code, n) VALUES ('a', 3), ('b', 11)").run();
  raw2.close();
  const cols2 = q.listColumns(db);
  shapes.sqlite = cols2;
  check('読み取り: sqlite の既定の値は、整数の主キーと DEFAULT の列で真、文字の主キーとほかの列で偽', same(cols2.notes.map((c) => c.hasDefault), [true, false, false, false]) && same(cols2.codes.map((c) => [c.name, c.hasDefault]), [['code', false], ['n', true], ['label', false], ['wide', false], ['memo', false], ['price', false]]), JSON.stringify(cols2));
  check('読み取り: sqlite の長さの上限は、文字の型(CHAR、CLOB、TEXT を含む型)の「(<数>)」から読み、数のないか文字でない型は null', same(cols2.codes.map((c) => [c.name, c.maxLength]), [['code', null], ['n', null], ['label', 20], ['wide', 30], ['memo', 500], ['price', null]]) && same(cols2.notes.map((c) => c.maxLength), [null, null, null, null]), JSON.stringify(cols2.codes));
  const raw3 = new DatabaseSync(dbFile);
  raw3.prepare('CREATE TABLE tags (id INTEGER PRIMARY KEY, name TEXT) WITHOUT ROWID').run();
  raw3.close();
  check('読み取り: sqlite の WITHOUT ROWID の表の INTEGER の主キーは、DB が値を振らないので、既定の値を偽にする', q.listColumns(db).tags[0].hasDefault === false, JSON.stringify(q.listColumns(db).tags));
  check('読み取り: maxOf は列の最大の値を数で返し、行がない表と数でない値は null', q.maxOf(db, 'codes', 'n') === 11 && q.maxOf(db, 'codes', 'code') === null && (() => { q.deleteRows(db, 'codes', [{ code: 'a' }, { code: 'b' }]); return q.maxOf(db, 'codes', 'n') === null; })());
  check('読み取り: sqlite の整数の主キーは、値なしを許す列として返り、主キーかで見分けられる', cols.notes[0].nullable === true && cols.notes[0].primaryKey === true, JSON.stringify(cols.notes[0]));
  // 更新
  const up = q.updateRows(db, 'notes', [
    { where: { title: `${M}絵文字😀👍🏽` }, values: { body: '変えた "値" \'と\'\n改行', flag: 7 } },
    { where: {}, values: { body: 'すべての行' } },
    { where: { title: `${M}改行` }, values: { title: null } },
    { where: { title: `${M}長い` }, values: {} },
  ]);
  check('更新: 行の値を変えて読める', up.changed[0] === 1 && q.selectRows(db, 'notes', { title: `${M}絵文字😀👍🏽` })[0].body === '変えた "値" \'と\'\n改行');
  // 受け付けなかった変更ごとの理由を、理由の字で見分けるため
  check('更新: 空の where と空の values を受け付けず、NOT NULL 違反を理由付きで返し、ほかの変更を続ける', same(up.changed, [1, 0, 0, 0]) && same(up.failed.map((f) => f.index), [1, 2, 3]) && /空の where/.test(up.failed[0].reason) && /NOT NULL/.test(up.failed[1].reason) && /values が空/.test(up.failed[2].reason) && q.countWhere(db, 'notes', { body: 'すべての行' }) === 0, JSON.stringify(up));
  // 削除
  const del = q.deleteRows(db, 'notes', [{}, { title: { prefix: '' } }, { title: { prefix: M } }]);
  // 空の where と空の prefix の理由を、理由の字で見分けるため
  check('削除: 空の where と空の prefix を受け付けず、目印の行だけを消す', same(del.deleted, [0, 0, 5]) && same(del.failed.map((f) => f.index), [0, 1]) && /空の where/.test(del.failed[0].reason) && /prefix/.test(del.failed[1].reason), JSON.stringify(del));
  check('削除: 件数が前と同じに戻り、目印に似た行(頭だけ同じ、小文字)は残る', q.countWhere(db, 'notes') === before && q.countWhere(db, 'notes', { title: 'E2E' }) === 1 && q.countWhere(db, 'notes', { title: 'e2e-t1-x' }) === 1);
  check('誤り: 値の形の誤り(配列、NaN)を受け付けない', q.insertRows(db, 'notes', [{ title: [1] }, { title: `${M}x`, flag: Number.NaN }]).failed.length === 2 && q.countWhere(db, 'notes') === before);
  // ない表の操作の理由が、DB の理由の字であることを確かめるため
  check('誤り: ない表の操作を DB の理由で返す', /no such table/.test(q.insertRows(db, 'ない表', [{ a: 1 }]).failed[0]?.reason ?? ''));
  // db の形の誤りを、sqlite の形を求める理由の字で確かめるため
  check('db の形が違うと止める', (() => { try { q.selectRows({ kind: 'postgres', psql: ['x'] }, 'notes'); return false; } catch (e) { return /sqlite/.test(e.message); } })());

  // 雛形 assets/app-data.ts の removeLoginRows を、時刻の列が日時の型(DATETIME)の表と文字の型(TEXT)の表の、2 つの見本の表で確かめる。
  // 雛形の印「ログインが書いた行の片づけ」から後ろを、書いた lib/data.ts の隣の lib/services/app-data.ts に写し、LOGIN_ROWS の山かっこだけを架空の値で埋める。
  {
    const tpl = fs.readFileSync(path.join(here, '..', '..', 'assets', 'app-data.ts'), 'utf8');
    const block = tpl.slice(tpl.indexOf('// ── ログインが書いた行の片づけ(removeLoginRows) ──'));
    // 生成したファイルの LOGIN_ROWS の配列の定義を、閉じ括弧の行まで見つけるため
    const rowsLine = /export const LOGIN_ROWS[\s\S]*?\n\];\n/;
    check('雛形 app-data.ts が removeLoginRows の区間と LOGIN_ROWS を持つ', block.length > 100 && rowsLine.test(block));
    const filled = block.replace(rowsLine, `export const LOGIN_ROWS = [
  { table: 'login_dt', userColumn: 'user_name', timeColumn: 'created_at', naiveZone: 'Z' },
  { table: 'login_tx', userColumn: 'user_name', timeColumn: 'logged_at', naiveZone: '+09:00' },
];\n`);
    fs.mkdirSync(path.join(s0.dir, 'lib', 'services'), { recursive: true });
    const appData = path.join(s0.dir, 'lib', 'services', 'app-data.ts');
    fs.writeFileSync(appData, `import { deleteRows, listColumns, selectRows, type Db, type Value } from '../data.ts';\n${filled}`);
    const { removeLoginRows } = await import(pathToFileURL(appData).href);
    const loginFile = path.join(tmp, 'login.db');
    const lr = new DatabaseSync(loginFile);
    lr.exec('CREATE TABLE login_dt (id INTEGER PRIMARY KEY, user_name TEXT, created_at DATETIME)');
    lr.exec('CREATE TABLE login_tx (id INTEGER PRIMARY KEY, user_name TEXT, logged_at TEXT)');
    // 起動の時刻は 2026-01-02T03:00:00Z。日時の型の表の字は、時差を持たない UTC の字(SQLite の CURRENT_TIMESTAMP の形)。
    lr.exec(`INSERT INTO login_dt (id, user_name, created_at) VALUES
      (1, 'e2e-clerk', '2026-01-01 00:00:00'), (2, 'clerk01', '2026-01-02 02:59:59'), (3, 'clerk01', '2026-01-02 03:00:01.500'), (4, 'stranger', '2026-01-02 04:00:00')`);
    // 文字の型の表は、アプリが書いた字。時差を持たない字は +09:00 で読む(3 の 11:59 は 02:59Z で、Z で読むと後になってしまう)。
    lr.exec(`INSERT INTO login_tx (id, user_name, logged_at) VALUES
      (1, 'clerk01', '2026-01-02T02:59:00Z'), (2, 'clerk01', '2026-01-02 12:00:30'), (3, 'clerk01', '2026-01-02 11:59:00'), (4, 'clerk01', '${Date.parse('2026-01-02T03:10:00Z')}'), (5, 'e2e-x', 'あとで')`);
    lr.close();
    const ldb = { kind: 'sqlite', file: loginFile };
    const got = await removeLoginRows(ldb, '2026-01-02T03:00:00.000Z', ['clerk01', 'e2e-clerk']);
    // 行が返る順によらず比べるため、ID を小さい順に並べる
    const ids = (t) => q.selectRows(ldb, t).map((r) => Number(r.id)).sort();
    check('removeLoginRows は日時の型の表で、e2e- の行と起動の時刻より後の行だけを消す', got.login_dt === 2 && same(ids('login_dt'), [2, 4]), JSON.stringify({ got, left: ids('login_dt') }));
    check('removeLoginRows は文字の型の表で、ISO の字、時差のない字、ミリ秒の字を比べて消す', got.login_tx === 3 && same(ids('login_tx'), [1, 3]), JSON.stringify({ got, left: ids('login_tx') }));
    // 日時の型でも文字の型でもない時刻の列は、消す行を決められないので、片づけを止めて知らせることを、理由の字で確かめるため
    const { timeOf } = await import(pathToFileURL(appData).href);
    // 例外の文が、列の型が合わないことを伝えるかを確かめるため
    check('timeOf は日時の型でも文字の型でもない列を例外にする', (() => { try { timeOf(1767322800, 'INTEGER', 'Z'); return false; } catch (e) { return /日時の型でも文字の型でもない/.test(e.message); } })());
    check('timeOf は日時の型の時差付きの字(PostgreSQL の +00 の形)を読む', timeOf('2026-01-02 03:00:00.123456+00', 'timestamp with time zone', '+09:00') === Date.parse('2026-01-02T03:00:00.123Z'));
  }

  // postgres: 偽の psql は、受けた引数と SQL を記録し、SQL の形ごとに決まった出力を返す。
  const log = path.join(tmp, 'psql-log.jsonl');
  const fake = path.join(tmp, 'fake-psql.mjs');
  fs.writeFileSync(fake, [
    "import fs from 'node:fs';",
    "const sql = fs.readFileSync(0, 'utf8');",
    'fs.appendFileSync(process.env.FAKE_PSQL_LOG, JSON.stringify({ args: process.argv.slice(2), sql }) + "\\n");',
    "if (sql.includes('FAIL_ROW')) { process.stderr.write('ERROR:  duplicate key value violates unique constraint \"notes_title_key\"\\n'); process.exit(3); }",
    "if (sql.includes('max(\"n\") AS m')) process.stdout.write(sql.includes('\"empty\"') ? '[{\"m\":null}]\\n' : '[{\"m\":42}]\\n');",
    "else if (sql.includes('count(*) AS n')) process.stdout.write('[{\"n\":3}]\\n');",
    "else if (sql.includes('information_schema.columns')) process.stdout.write('[{\"tbl\":\"notes\",\"name\":\"id\",\"type\":\"integer\",\"nullable\":false,\"pk\":true,\"dflt\":true,\"len\":null}, \\n {\"tbl\":\"notes\",\"name\":\"body\",\"type\":\"text\",\"nullable\":true,\"pk\":false,\"dflt\":false,\"len\":40}]\\n');",
    "else if (sql.includes('INSERT INTO')) process.stdout.write('[{\"id\":1,\"title\":\"E2E-T2-a\"}]\\n');",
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
  check('postgres: psql に -X -A -t -q -v ON_ERROR_STOP=1 を追加して、行ごとに 1 回実行する', c1.length === 3 && c1.every((c) => same(c.args, ['-X', '-A', '-t', '-q', '-v', 'ON_ERROR_STOP=1'])), JSON.stringify(c1.map((c) => c.args)));
  const sql0 = c1[0]?.sql ?? '';
  // psql に送った SQL から、文字の値を囲む乱数のドル引用の印を取り出すため
  const tag = sql0.match(/\$e2e_[0-9a-f]{16}\$/)?.[0];
  check('postgres: 結果を JSON で読む形で送る', sql0.includes("SELECT coalesce(json_agg(t), '[]'::json) FROM (SELECT * FROM x) t;") && sql0.startsWith("SET client_encoding = 'UTF8';\nWITH x AS (INSERT INTO "), sql0);
  check('postgres: 表と列の名前を二重引用符で囲み、中の " を "" にする', sql0.includes('INSERT INTO "we""ird" ("ti""tle", "n", "ok", "none")'), sql0);
  check('postgres: 文字の値を、値の中にない乱数の印のドル引用にし、数と真偽と値なしはそのまま書く', Boolean(tag) && !tricky.includes(tag) && sql0.includes(`VALUES (${tag}${tricky}${tag}, 5, true, NULL)`), sql0);
  check('postgres: 値のない行は DEFAULT VALUES で追加する', (c1[2]?.sql ?? '').includes('INSERT INTO "we""ird" DEFAULT VALUES RETURNING *'));
  // 受け付けなかった行の理由が、psql の標準エラーの字であることを確かめるため
  check('postgres: 受け付けなかった行は psql の標準エラーを理由に持ち、ほかの行を続ける', pi.inserted.length === 2 && pi.inserted[0].title === 'E2E-T2-a' && pi.failed.length === 1 && pi.failed[0].index === 1 && /duplicate key value/.test(pi.failed[0].reason), JSON.stringify(pi));
  fs.rmSync(log);
  // 頭の一致を、ドル引用で囲んだ値の strpos(…) = 1 で psql に送ったことを確かめるため
  check('postgres: 数えるは JSON の件数を数で返す', p.countWhere(pg, 'notes', { title: { prefix: 'E2E-T2-' } }) === 3 && /WHERE strpos\("title"::text, \$e2e_[0-9a-f]{16}\$E2E-T2-\$e2e_[0-9a-f]{16}\$\) = 1/.test(calls()[0].sql), calls()[0]?.sql);
  check('postgres: 読み取りは行の配列を返し、値なしは IS NULL にする', same(p.selectRows(pg, 'notes', { body: null }), []) && calls()[1].sql.includes('SELECT * FROM "notes" WHERE "body" IS NULL'));
  const pc = p.listColumns(pg);
  shapes.postgres = pc;
  check('postgres: 既定の値は column_default のある列か is_identity が YES の列で真、長さの上限は character_maximum_length', calls().some((c) => c.sql.includes("(c.column_default IS NOT NULL OR c.is_identity = 'YES'") && c.sql.includes('c.character_maximum_length AS len')));
  check('postgres: 表と列の一覧を、改行をまたぐ JSON から、主キーの制約で主キーかを決めて作る', same(pc, { notes: [{ name: 'id', type: 'integer', nullable: false, primaryKey: true, hasDefault: true, maxLength: null }, { name: 'body', type: 'text', nullable: true, primaryKey: false, hasDefault: false, maxLength: 40 }] }) && calls().some((c) => c.sql.includes("constraint_type = 'PRIMARY KEY'")), JSON.stringify(pc));
  const pu = p.updateRows(pg, 'notes', [{ where: { title: { prefix: 'E2E-' } }, values: { body: 'x' } }, { where: {}, values: { body: 'x' } }]);
  // 空の where の理由を、理由の字で見分けるため
  check('postgres: 更新は変えた行の数を返し、空の where を psql に送らない', same(pu.changed, [2, 0]) && pu.failed.length === 1 && /空の where/.test(pu.failed[0].reason) && calls().length === 4, JSON.stringify(pu));
  const pd = p.deleteRows(pg, 'notes', [{ title: { prefix: 'E2E-' } }, {}]);
  check('postgres: 削除は消した行の数を返し、空の where を psql に送らない', same(pd.deleted, [2, 0]) && pd.failed.length === 1 && calls().length === 5 && calls()[4].sql.includes('DELETE FROM "notes" WHERE strpos('), JSON.stringify(pd));
  // 値の中の NUL の字を受け付けない理由を、理由の字で見分けるため
  check('postgres: 値の中の NUL の字を受け付けない', /NUL/.test(p.insertRows(pg, 'notes', [{ title: 'a\u0000b' }]).failed[0]?.reason ?? '') && calls().length === 5);
  check('postgres: maxOf は列の最大の値を数で返し、行がない表は null', p.maxOf(pg, 'notes', 'n') === 42 && p.maxOf(pg, 'empty', 'n') === null && calls().some((c) => c.sql.includes('SELECT max("n") AS m FROM "notes"')));
  // postgres: 今のスキーマのほかのスキーマの表を、「<スキーマ>.<表>」で、スキーマと表を別々に二重引用符で囲んで扱う。
  fs.rmSync(log);
  p.insertRows(pg, 'sales.we"ird', [{ 'a.b': 1 }, {}]);
  p.selectRows(pg, 'sales.orders', { 'a.b': 1 });
  p.countWhere(pg, 'sales.orders');
  p.updateRows(pg, 'sales.orders', [{ where: { id: 1 }, values: { n: 2 } }]);
  p.deleteRows(pg, 'sales.orders', [{ id: 1 }]);
  p.listColumns(pg);
  const qs = calls().map((c) => c.sql);
  check('postgres: 「<スキーマ>.<表>」を、スキーマと表を別々に二重引用符で囲んで追加する(列の名前の「.」は分けない)', qs[0].includes('INSERT INTO "sales"."we""ird" ("a.b") VALUES (1) RETURNING *') && qs[1].includes('INSERT INTO "sales"."we""ird" DEFAULT VALUES RETURNING *'), qs[0]);
  check('postgres: 読む、数える、更新、削除も、「"sales"."orders"」の名前で送る', qs[2].includes('SELECT * FROM "sales"."orders" WHERE "a.b" = 1') && qs[3].includes('count(*) AS n FROM "sales"."orders"') && qs[4].includes('UPDATE "sales"."orders" SET "n" = 2 WHERE "id" = 1') && qs[5].includes('DELETE FROM "sales"."orders" WHERE "id" = 1'), qs.join('\n'));
  check('postgres: 表の名前の「.」の前か後が空のときは受け付けない', p.insertRows(pg, 'sales.', [{ a: 1 }]).failed.length === 1 && calls().length === 7);
  check('postgres: 表と列の一覧の問い合わせは、システムのスキーマを除くすべてのスキーマを読み、今のスキーマ以外の表を「<スキーマ>.<表>」にする', qs[6].includes("NOT IN ('pg_catalog', 'information_schema', 'pg_toast')") && qs[6].includes("CASE WHEN c.table_schema = current_schema() THEN c.table_name ELSE c.table_schema || '.' || c.table_name END") && !qs[6].includes('c.table_schema = current_schema() ORDER'), qs[6]);
  // mysql: 偽の mysql は、受けた引数と SQL を記録し、SQL の形ごとに決まった XML を返す。
  const mlog = path.join(tmp, 'mysql-log.jsonl');
  const fakeMysql = path.join(tmp, 'fake-mysql.mjs');
  const xml = (rows) => '<?xml version="1.0"?>\n\n<resultset statement="x" xmlns:xsi="http:/' + '/www.w3.org/2001/XMLSchema-instance">\n' + rows.map((r) => '  <row>\n' + Object.entries(r).map(([k, v]) => (v === null ? '\t<field name="' + k + '" xsi:nil="true" />\n' : '\t<field name="' + k + '">' + v + '</field>\n')).join('') + '  </row>\n').join('') + '</resultset>\n';
  fs.writeFileSync(fakeMysql, [
    "import fs from 'node:fs';",
    "const sql = fs.readFileSync(0, 'utf8');",
    'fs.appendFileSync(process.env.FAKE_MYSQL_LOG, JSON.stringify({ args: process.argv.slice(2), sql }) + "\\n");',
    "process.stderr.write('mysql: [Warning] Using a password on the command line interface can be insecure.\\n');",
    "if (sql.includes(\"CONVERT(X'4641494c5f524f57' USING utf8mb4)\")) { process.stderr.write('--------------\\nINSERT INTO\\n--------------\\n\\nERROR 1062 (23000) at line 1: Duplicate entry\\n'); process.exit(1); }",
    `if (sql.startsWith('SHOW COLUMNS FROM ')) process.stdout.write(${JSON.stringify(xml([{ Field: 'id', Type: 'int', Null: 'NO', Key: 'PRI', Default: null, Extra: 'auto_increment' }, { Field: 'body', Type: 'varchar(255)', Null: 'YES', Key: '', Default: null, Extra: '' }]))});`,
    `else if (sql.includes('max(\`n\`) AS m')) process.stdout.write(sql.includes('\`empty\`') ? ${JSON.stringify(xml([{ m: null }]))} : ${JSON.stringify(xml([{ m: '11' }]))});`,
    `else if (sql.includes('information_schema.COLUMNS c')) process.stdout.write(${JSON.stringify(xml([{ tbl: 'notes', name: 'id', type: 'int', nullable: '0', pk: '1', dflt: '1', len: null }, { tbl: 'notes', name: 'body', type: 'varchar(255)', nullable: '1', pk: '0', dflt: '0', len: '255' }]))});`,
    `else if (sql.includes('@e2e_n AS n')) process.stdout.write(${JSON.stringify(xml([{ n: '2' }]))});`,
    `else if (sql.includes('count(*) AS n')) process.stdout.write(${JSON.stringify(xml([{ n: '3' }]))});`,
    `else if (sql.includes('INSERT INTO')) process.stdout.write(${JSON.stringify(xml([{ id: '7', body: '&lt;a&gt;&amp;&quot;\'\n😀', none: null }]))});`,
    "else process.stdout.write('');",
  ].join('\n'));
  process.env.FAKE_MYSQL_LOG = mlog;
  const { mod: my, dir: myDir } = await load('mysql');
  const mdb = { kind: 'mysql', mysql: [process.execPath, fakeMysql] };
  const mcalls = () => (fs.existsSync(mlog) ? fs.readFileSync(mlog, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
  const hex = (s) => Buffer.from(s, 'utf8').toString('hex');
  const mi = my.insertRows(mdb, 'we`ird', [{ 'ti`tle': tricky, n: 5, ok: true, none: null }, { 'ti`tle': 'FAIL_ROW' }]);
  const mc = mcalls();
  check('mysql: クライアントに --batch --xml --default-character-set=utf8mb4 を追加して実行する', mc.length > 0 && mc.every((c) => same(c.args, ['--batch', '--xml', '--default-character-set=utf8mb4'])), JSON.stringify(mc.map((c) => c.args)));
  check('mysql: 主キーの列を 1 回だけ調べ、表ごとに覚える', mc.filter((c) => c.sql.startsWith('SHOW COLUMNS FROM ')).length === 1, JSON.stringify(mc.map((c) => c.sql.slice(0, 60))));
  const mIns = mc.find((c) => c.sql.startsWith('INSERT INTO'))?.sql ?? '';
  check('mysql: 名前を逆引用符で囲み、中の逆引用符を 2 つにし、文字の値を UTF-8 の 16 進の字にする', mIns.includes('INSERT INTO `we``ird` (`ti``tle`, `n`, `ok`, `none`) VALUES (CONVERT(X\'' + hex(tricky) + '\' USING utf8mb4), 5, TRUE, NULL)'), mIns);
  check('mysql: 追加した行を、自動の番号の主キーで読み直す', mIns.includes('SELECT * FROM `we``ird` WHERE `id` = LAST_INSERT_ID()'), mIns);
  check('mysql: XML の行を、文字の参照を戻し、xsi:nil を null にして返す', mi.inserted.length === 1 && same(mi.inserted[0], { id: '7', body: '<a>&"\'\n😀', none: null }), JSON.stringify(mi.inserted));
  check('mysql: 受け付けなかった行は、ERROR の行だけを理由に持ち、ほかの行を続ける', mi.failed.length === 1 && mi.failed[0].index === 1 && mi.failed[0].reason === 'ERROR 1062 (23000) at line 1: Duplicate entry', JSON.stringify(mi.failed));
  fs.rmSync(mlog);
  check('mysql: 数えるは、頭の一致を、utf8mb4 のバイトの INSTR で比べる', my.countWhere(mdb, 'notes', { body: { prefix: 'E2E-' } }) === 3 && mcalls()[0].sql.includes('WHERE INSTR(CAST(CONVERT(`body` USING utf8mb4) AS BINARY), CAST(CONVERT(X\'' + hex('E2E-') + '\' USING utf8mb4) AS BINARY)) = 1'), mcalls()[0]?.sql);
  // 書いた lib/data.ts の問い合わせが、MariaDB の既定の値の字 NULL を除き、長さの上限を char と varchar だけで読むことを確かめるため
  check('mysql: 既定の値の字 NULL(MariaDB)を既定の値としない。長さの上限は char と varchar だけ(TEXT の上限は byte の数なので読まない)', /c\.COLUMN_DEFAULT <> \\?'NULL\\?'/.test(fs.readFileSync(path.join(myDir, 'lib', 'data.ts'), 'utf8')) && /WHEN c\.DATA_TYPE IN \(\\?'char\\?', \\?'varchar\\?'\) THEN c\.CHARACTER_MAXIMUM_LENGTH/.test(fs.readFileSync(path.join(myDir, 'lib', 'data.ts'), 'utf8')));
  check('mysql: 表と列の一覧の 1 と 0 を真偽にし、主キーを返す', same(my.listColumns(mdb), { notes: [{ name: 'id', type: 'int', nullable: false, primaryKey: true, hasDefault: true, maxLength: null }, { name: 'body', type: 'varchar(255)', nullable: true, primaryKey: false, hasDefault: false, maxLength: 255 }] }));
  const mu = my.updateRows(mdb, 'notes', [{ where: { body: null }, values: { body: 'x' } }, { where: {}, values: { body: 'x' } }]);
  const mUp = mcalls()[2]?.sql ?? '';
  check('mysql: 更新は、先に条件に合う行を数えた数を返し、空の where を送らない', same(mu.changed, [2, 0]) && mu.failed.length === 1 && mUp.startsWith('SELECT count(*) INTO @e2e_n FROM `notes` WHERE `body` IS NULL;\nUPDATE `notes` SET `body` = ') && mcalls().length === 3, mUp);
  const md = my.deleteRows(mdb, 'notes', [{ body: 'x' }]);
  check('mysql: 削除は、先に数えた数を返す', same(md.deleted, [2]) && mcalls()[3].sql.includes('DELETE FROM `notes` WHERE `body` = '), JSON.stringify(md));
  shapes.mysql = my.listColumns(mdb);
  check('mysql: 既定の値は COLUMN_DEFAULT のある列か EXTRA が auto_increment を含む列で真', mcalls().some((c) => c.sql.includes("(c.COLUMN_DEFAULT IS NOT NULL AND c.COLUMN_DEFAULT <> 'NULL') OR c.EXTRA LIKE '%auto_increment%'")));
  check('mysql: maxOf は、文字で返る最大の値を数にし、行がない表は null', my.maxOf(mdb, 'notes', 'n') === 11 && my.maxOf(mdb, 'empty', 'n') === null && mcalls().some((c) => c.sql.includes('SELECT max(`n`) AS m FROM `notes`')));

  // mysql: ほかのデータベースの表を「<データベース>.<表>」で扱う。
  fs.rmSync(mlog);
  my.insertRows(mdb, 'shop.we`ird', [{ id: 1 }]);
  my.countWhere(mdb, 'shop.orders');
  my.updateRows(mdb, 'shop.orders', [{ where: { id: 1 }, values: { n: 2 } }]);
  my.deleteRows(mdb, 'shop.orders', [{ id: 1 }]);
  my.listColumns(mdb);
  const mq = mcalls().map((c) => c.sql);
  check('mysql: 「<データベース>.<表>」を、別々に逆引用符で囲み、主キーの調べと追加した行の読み直しもそのデータベースで行う', mq[0].startsWith('SHOW COLUMNS FROM `shop`.`we``ird`') && mq[1].startsWith('INSERT INTO `shop`.`we``ird` (`id`)') && mq[1].includes('SELECT * FROM `shop`.`we``ird` WHERE'), mq.slice(0, 2).join('\n'));
  check('mysql: 数える、更新、削除も、`shop`.`orders` の名前で送る', mq[2].includes('count(*) AS n FROM `shop`.`orders`') && mq[3].includes('INTO @e2e_n FROM `shop`.`orders` WHERE') && mq[3].includes('UPDATE `shop`.`orders` SET') && mq[4].includes('DELETE FROM `shop`.`orders` WHERE'), mq.slice(2).join('\n'));
  check('mysql: 表の名前が 3 つ以上の部分を持つときは受け付けない', my.insertRows(mdb, 'a.b.c', [{ id: 1 }]).failed.length === 1);
  check('mysql: 表と列の一覧の問い合わせは、システムのデータベースを除くすべてを読み、今のデータベース以外の表を「<データベース>.<表>」にする', mq[5].includes("NOT IN ('mysql', 'information_schema', 'performance_schema', 'sys')") && mq[5].includes("IF(c.TABLE_SCHEMA = DATABASE(), c.TABLE_NAME, CONCAT(c.TABLE_SCHEMA, '.', c.TABLE_NAME))"), mq[5]);
  // sqlserver: 偽の sqlcmd は、受けた引数と SQL を記録し、SQL の形ごとに、FOR JSON の 1 つの値を、見出しの行と区切りの行のあとに返す。
  const slog = path.join(tmp, 'sqlcmd-log.jsonl');
  const fakeSqlcmd = path.join(tmp, 'fake-sqlcmd.mjs');
  const out = (v) => 'j\n----\n' + v + '\n';
  fs.writeFileSync(fakeSqlcmd, [
    "import fs from 'node:fs';",
    "const sql = fs.readFileSync(0, 'utf8');",
    'fs.appendFileSync(process.env.FAKE_SQLCMD_LOG, JSON.stringify({ args: process.argv.slice(2), sql }) + "\\n");',
    "if (sql.includes(\"N'FAIL_ROW'\")) { process.stderr.write(\"Msg 2627, Level 14, State 1, Server s, Line 4\\nViolation of UNIQUE KEY constraint.\\n\"); process.exit(1); }",
    `if (sql.includes('max([n]) AS m')) process.stdout.write(sql.includes('[empty]') ? ${JSON.stringify(out('[{"m":null}]'))} : ${JSON.stringify(out('[{"m":7}]'))});`,
    `else if (sql.includes('INFORMATION_SCHEMA.COLUMNS c')) process.stdout.write(${JSON.stringify(out('[{"tbl":"notes","name":"id","type":"int","nullable":false,"pk":true,"dflt":true,"len":null},{"tbl":"notes","name":"body","type":"nvarchar","nullable":true,"pk":false,"dflt":false,"len":200},{"tbl":"notes","name":"memo","type":"nvarchar","nullable":true,"pk":false,"dflt":false,"len":-1}]'))});`,
    `else if (sql.includes('@e2e_n AS n')) process.stdout.write(${JSON.stringify(out('[{"n":2}]'))});`,
    `else if (sql.includes('count(*) AS n')) process.stdout.write(${JSON.stringify(out('[{"n":3}]'))});`,
    `else if (sql.includes('INTO #e2e_x')) process.stdout.write(${JSON.stringify(out('[{"id":1,"body":"a\\nb","none":null}]'))});`,
    `else process.stdout.write(${JSON.stringify(out('NULL'))});`,
  ].join('\n'));
  process.env.FAKE_SQLCMD_LOG = slog;
  const { mod: ss, dir: ssDir } = await load('sqlserver');
  const text4 = [myDir, ssDir].map((d) => fs.readFileSync(path.join(d, 'lib', 'data.ts'), 'utf8')).join('\n');
  // 書いた lib/data.ts の問い合わせが、rowversion と timestamp の列を既定の値を持つ列とすることを確かめるため
  check('sqlserver: rowversion と timestamp の列は、DB が値を入れる列として既定の値を真にする', /CASE WHEN c\.DATA_TYPE IN \(\\?'timestamp\\?', \\?'rowversion\\?'\)/.test(fs.readFileSync(path.join(ssDir, 'lib', 'data.ts'), 'utf8')));
  // node が型を外してそのまま実行できない書き方と、コマンドを動かす書き方がないことを確かめるため
  check('mysql と sqlserver の書いた TypeScript も、enum、namespace、テンプレートの文字列、eval を持たない', !/\benum\b|\bnamespace\b|`|\beval\b|new\s+Function|\bexec\b|shell:/.test(text4));
  const sdb = { kind: 'sqlserver', sqlcmd: [process.execPath, fakeSqlcmd] };
  const scalls = () => (fs.existsSync(slog) ? fs.readFileSync(slog, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
  const longText = 'あ'.repeat(450);
  const si = ss.insertRows(sdb, 'we]ird', [{ 'ti]tle': "it's\nok", n: 5, ok: true, none: null, long: longText }, { 'ti]tle': 'FAIL_ROW' }, {}]);
  const sc = scalls();
  check('sqlserver: sqlcmd に -b -r 1 -x -I -y 0 -f 65001 を追加して、行ごとに 1 回実行する', sc.length === 3 && sc.every((c) => same(c.args, ['-b', '-r', '1', '-x', '-I', '-y', '0', '-f', '65001'])), JSON.stringify(sc.map((c) => c.args)));
  const sIns = sc[0]?.sql ?? '';
  check('sqlserver: 文の前に SET NOCOUNT ON と SET XACT_ABORT ON を置く', sIns.startsWith('SET NOCOUNT ON;\nSET XACT_ABORT ON;\n'), sIns.slice(0, 80));
  check('sqlserver: 名前を角かっこで囲み、中の ] を ]] にし、OUTPUT INSERTED.* を自動の番号を持たない一時の表に入れる', sIns.includes('SELECT TOP 0 * INTO #e2e_x FROM [we]]ird] UNION ALL SELECT TOP 0 * FROM [we]]ird];\nINSERT INTO [we]]ird] ([ti]]tle], [n], [ok], [none], [long]) OUTPUT INSERTED.* INTO #e2e_x VALUES (') && sIns.includes('SELECT (SELECT * FROM #e2e_x FOR JSON PATH, INCLUDE_NULL_VALUES) AS j'), sIns);
  check('sqlserver: 文字の値の改行を NCHAR(10) にし、引用符を 2 つにし、真偽を 1 と 0 にする', sIns.includes("VALUES ((CAST(N'' AS nvarchar(max))\n+ N'it''s'\n+ NCHAR(10)\n+ N'ok'), 5, 1, NULL, "), sIns);
  check('sqlserver: 長い文字の値を 200 字ごとの N\'…\' に分けて、行を変えてつなぐ', sIns.includes("(CAST(N'' AS nvarchar(max))\n+ N'" + 'あ'.repeat(200) + "'\n+ N'" + 'あ'.repeat(200) + "'\n+ N'" + 'あ'.repeat(50) + "')"), sIns.slice(-2000, -1700));
  check('sqlserver: 値のない行は DEFAULT VALUES で追加する', (sc[2]?.sql ?? '').includes('INSERT INTO [we]]ird] OUTPUT INSERTED.* INTO #e2e_x DEFAULT VALUES'));
  // 受け付けなかった行の理由が、sqlcmd の標準エラーの字であることを確かめるため
  check('sqlserver: 見出しの行のあとの JSON の値を行にし、受け付けなかった行は標準エラーを理由に持つ', si.inserted.length === 2 && same(si.inserted[0], { id: 1, body: 'a\nb', none: null }) && si.failed.length === 1 && si.failed[0].index === 1 && /Violation of UNIQUE KEY/.test(si.failed[0].reason), JSON.stringify(si));
  fs.rmSync(slog);
  check('sqlserver: 数えるは、頭の一致を、Latin1_General_BIN2 の CHARINDEX で比べる', ss.countWhere(sdb, 'notes', { body: { prefix: 'E2E-' } }) === 3 && scalls()[0].sql.includes("WHERE CHARINDEX(N'E2E-', CAST([body] AS nvarchar(max)) COLLATE Latin1_General_BIN2) = 1 FOR JSON PATH, INCLUDE_NULL_VALUES) AS j"), scalls()[0]?.sql);
  check('sqlserver: 読み取りは、NULL の値を 0 行にする', same(ss.selectRows(sdb, 'notes', { body: null }), []) && scalls()[1].sql.includes('SELECT * FROM [notes] WHERE [body] IS NULL FOR JSON'));
  check('sqlserver: 表と列の一覧を、主キーとともに返す', same(ss.listColumns(sdb), { notes: [{ name: 'id', type: 'int', nullable: false, primaryKey: true, hasDefault: true, maxLength: null }, { name: 'body', type: 'nvarchar', nullable: true, primaryKey: false, hasDefault: false, maxLength: 200 }, { name: 'memo', type: 'nvarchar', nullable: true, primaryKey: false, hasDefault: false, maxLength: null }] }));
  const su = ss.updateRows(sdb, 'notes', [{ where: { body: 'a' }, values: { body: 'x' } }, { where: {}, values: { body: 'x' } }]);
  check('sqlserver: 更新は @@ROWCOUNT を変えた行の数にし、空の where を送らない', same(su.changed, [2, 0]) && su.failed.length === 1 && scalls()[3].sql.includes("UPDATE [notes] SET [body] = N'x' WHERE [body] = N'a';\nSET @e2e_n = @@ROWCOUNT;") && scalls().length === 4, scalls()[3]?.sql);
  check('sqlserver: 削除は @@ROWCOUNT を消した行の数にする', same(ss.deleteRows(sdb, 'notes', [{ body: 'a' }]).deleted, [2]) && scalls()[4].sql.includes("DELETE FROM [notes] WHERE [body] = N'a';"));
  // NUL の字と名前の中の改行を受け付けない理由を、理由の字で見分けるため
  check('sqlserver: 値の中の NUL の字と、名前の中の改行を受け付けない', /NUL/.test(ss.insertRows(sdb, 'notes', [{ body: 'a\u0000b' }]).failed[0]?.reason ?? '') && /名前/.test(ss.insertRows(sdb, 'no\ntes', [{ body: 'a' }]).failed[0]?.reason ?? '') && scalls().length === 5);
  shapes.sqlserver = ss.listColumns(sdb);
  check('sqlserver: 既定の値は COLUMN_DEFAULT のある列か IsIdentity が 1 の列で真、長さの上限の -1(max)は null', scalls().some((c) => c.sql.includes("OR c.COLUMN_DEFAULT IS NOT NULL OR COLUMNPROPERTY(OBJECT_ID(QUOTENAME(c.TABLE_SCHEMA) + '.' + QUOTENAME(c.TABLE_NAME)), c.COLUMN_NAME, 'IsIdentity') = 1") && c.sql.includes('CASE WHEN c.CHARACTER_MAXIMUM_LENGTH > 0 THEN c.CHARACTER_MAXIMUM_LENGTH END AS len')) && shapes.sqlserver.notes[2].maxLength === null, JSON.stringify(shapes.sqlserver));
  check('sqlserver: maxOf は列の最大の値を数で返し、行がない表は null', ss.maxOf(sdb, 'notes', 'n') === 7 && ss.maxOf(sdb, 'empty', 'n') === null && scalls().some((c) => c.sql.includes('SELECT max([n]) AS m FROM [notes]')));
  check('4 つの DB の listColumns の列は、同じキー(name、type、nullable、primaryKey、hasDefault、maxLength)と同じ値の型で返る', ['sqlite', 'postgres', 'mysql', 'sqlserver'].every((k) => shapes[k] && sameShape(shapes[k])), JSON.stringify(shapes));
  // sqlserver: ほかのスキーマの表を「<スキーマ>.<表>」で扱う。
  fs.rmSync(slog);
  ss.insertRows(sdb, 'sales.we]ird', [{ id: 1 }]);
  ss.countWhere(sdb, 'sales.orders');
  ss.updateRows(sdb, 'sales.orders', [{ where: { id: 1 }, values: { n: 2 } }]);
  ss.deleteRows(sdb, 'sales.orders', [{ id: 1 }]);
  ss.listColumns(sdb);
  const sq = scalls().map((c) => c.sql);
  check('sqlserver: 「<スキーマ>.<表>」を、別々に角かっこで囲んで追加する', sq[0].includes('FROM [sales].[we]]ird] UNION ALL SELECT TOP 0 * FROM [sales].[we]]ird];\nINSERT INTO [sales].[we]]ird] ([id]) OUTPUT INSERTED.* INTO #e2e_x'), sq[0]);
  check('sqlserver: 数える、更新、削除も、[sales].[orders] の名前で送る', sq[1].includes('count(*) AS n FROM [sales].[orders]') && sq[2].includes('UPDATE [sales].[orders] SET') && sq[3].includes('DELETE FROM [sales].[orders] WHERE'), sq.slice(1).join('\n'));
  check('sqlserver: 表の名前が 3 つ以上の部分を持つときは受け付けない', ss.insertRows(sdb, 'a.b.c', [{ id: 1 }]).failed.length === 1);
  check('sqlserver: 表と列の一覧の問い合わせは、システムのスキーマを除くすべてを読み、今のスキーマ以外の表を「<スキーマ>.<表>」にする', sq[4].includes("NOT IN ('INFORMATION_SCHEMA', 'sys')") && sq[4].includes("CASE WHEN c.TABLE_SCHEMA = SCHEMA_NAME() THEN c.TABLE_NAME ELSE c.TABLE_SCHEMA + '.' + c.TABLE_NAME END"), sq[4]);
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
for (const f of failures) console.log(`失敗: ${f}`);
console.log(failures.length > 0 ? `失敗の数: ${failures.length}` : '成功');
process.exit(failures.length > 0 ? 1 : 0);
