#!/usr/bin/env node
// read-masked.mjs のテスト。一時ファイルは TMPDIR の下に作り、終わりに消す。setting-up-e2e-testing と automating-e2e-test-execution が同じ中身を持つ。
// 見張りの値(Sentinel か Fake で始まる字)が、伏せる形のどれでも、出力に出ないことを確かめる。.env の形の見本は、名前を sample-env.txt にする。
import fs from 'node:fs';
import path from 'node:path';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { maskText, maskLines, MASK } from '../read-masked.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'read-masked.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'masked-test-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const S1 = 'Sentinel1-Pw9f';
const S2 = 'Sentinel2-Qx7k';
const run = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8' });
const write = (name, text) => { const f = path.join(tmp, name); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); return f; };
const quiet = (r) => assert.ok(!/Sentinel|Fake-/.test(r.stdout) && !/Sentinel|Fake-/.test(r.stderr), `見張りの値が出力に出た:\n${r.stdout}`);
// 行の番号 n の、伏せたあとの字を返す。
const lineOf = (r, n) => (r.stdout.split('\n').find((l) => l.startsWith(`${String(n).padStart(6)}\t`)) ?? '').split('\t').slice(1).join('\t');
const masked = (name, text, n = 1) => { const r = run(write(name, text)); assert.equal(r.status, 0, r.stdout); quiet(r); return lineOf(r, n); };
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const lastLine = (r) => r.stdout.trim().split('\n').pop();

test('md の表の、列の名前が「パスワード」の列のセルを伏せ、ほかの列は残す', () => {
  const r = run(write('table.md', `| ユーザー名 | パスワード | 役割 |\n|---|---|---|\n| dev-user | ${S1} | 通常 |\n`));
  quiet(r);
  assert.equal(lineOf(r, 3), `| dev-user | ${MASK} | 通常 |`);
  assert.equal(lineOf(r, 1), '| ユーザー名 | パスワード | 役割 |');
});

test('md の表の、語だけのセル(| パスワード | 値 |、| 初期パスワード | 値 |)の右のセルを伏せる', () => {
  assert.equal(masked('kv.md', `| 項目 | 値 |\n|---|---|\n| Password | ${S1} |\n`, 3), `| Password | ${MASK} |`);
  assert.equal(masked('kv2.md', `| 項目 | 値 |\n|---|---|\n| 初期パスワード | ${S1} |\n| メール | desk@example.test |\n`, 3), `| 初期パスワード | ${MASK} |`);
});

test('コードの囲みの中の行は、表として読まない', () => {
  const { lines, masked: m } = maskLines(['```text', '| パスワード | dev-value-x1 |', '|---|---|', '| admin | dev-value-x2 |', '```'].join('\n'));
  assert.equal(lines[3], '| admin | dev-value-x2 |');
  assert.deepEqual(m, []);
});

test('語のあとの「:」「：」「=」に続く値を伏せる(テストケースのセルの中の形)', () => {
  assert.equal(masked('colon.md', `| TC-002 | パスワードの欄に入れる値: ${S1} | 1. 押す |\n`), `| TC-002 | パスワードの欄に入れる値: ${MASK} | 1. 押す |`);
  assert.equal(masked('fw.md', `初期パスワード：${S1}。\n`), `初期パスワード：${MASK}。`);
  assert.equal(masked('eq.txt', `password = ${S1}\n`), `password = ${MASK}`);
});

test('語のあとの「は」と is に続く引用符の中の字と英数字の値を伏せ、説明の文は残す', () => {
  assert.equal(masked('wa.md', `DEV のパスワードは「${S1}」です。\n`), `DEV のパスワードは「${MASK}」です。`);
  assert.equal(masked('wa2.md', `パスワードは ${S1} とする\n`), `パスワードは ${MASK} とする`);
  assert.equal(masked('wa3.md', 'パスワードは、使う人がパスワードのファイルに書く。\n'), 'パスワードは、使う人がパスワードのファイルに書く。');
  assert.equal(masked('wa4.md', "パスワードは credentials.user('<e2e の名前>').password で入れる。\n"), "パスワードは credentials.user('<e2e の名前>').password で入れる。");
  assert.equal(masked('is.md', `The password is ${S1} for dev.\n`), `The password is ${MASK} for dev.`);
});

test('語のあとの最初の引用符の中の字を伏せる(手順の「パスワードの欄に「…」を入れる」)', () => {
  assert.equal(masked('step.md', `1. パスワードの欄に「${S1}」を入れ、「ログイン」を押す。\n`), `1. パスワードの欄に「${MASK}」を入れ、「ログイン」を押す。`);
  assert.equal(masked('step2.md', `1. 「パスワード」に「${S1}」を入力する。\n`), `1. 「パスワード」に「${MASK}」を入力する。`);
  assert.equal(masked('step3.md', `パスワード「${S1}」で入れる。\n`), `パスワード「${MASK}」で入れる。`);
});

test('md の文の伏せる形(区切りのあとの値、行の途中の .env の形、JSON)', () => {
  const cases = [
    ['パスワード: Fake-Val-01', `パスワード: ${MASK}`],
    ['パスワード：「Fake-Val-02」', `パスワード：「${MASK}」`],
    ['password=Fake-Val-03', `password=${MASK}`],
    ['passwd: "Fake-Val-06"', `passwd: "${MASK}"`],
    ['pwd = Fake-Val-07', `pwd = ${MASK}`],
    ['暗証番号: Fake-Val-08', `暗証番号: ${MASK}`],
    ['`E2E_USER_ADMIN_PASSWORD=Fake-Val-11`', `\`E2E_USER_ADMIN_PASSWORD=${MASK}\``],
    ['API_SECRET="Fake-Val-12"', `API_SECRET="${MASK}"`],
    ['"password": "Fake-Val-14"', `"password": "${MASK}"`],
  ];
  for (const [src, want] of cases) assert.equal(maskText(src), want);
});

test('コードの password: \'…\'、password = "…"、JSON の "password": "…" の字を伏せる', () => {
  assert.equal(masked('a.ts', `const user = { username: 'dev', password: '${S1}' };\n`), `const user = { username: 'dev', password: '${MASK}' };`);
  assert.equal(masked('b.ts', `export const DEV_PASSWORD = "${S1}";\n`), `export const DEV_PASSWORD = "${MASK}";`);
  assert.equal(masked('c.json', `{ "password": "${S1}", "name": "x" }\n`), `{ "password": "${MASK}", "name": "x" }`);
  assert.equal(masked('d.py', `client.login(username="dev", password="${S1}")\n`), `client.login(username="dev", password="${MASK}")`);
  assert.equal(maskText("const newPassword = 'Fake-Code-06';", { code: true }), `const newPassword = '${MASK}';`);
});

test('パスワードの欄への fill と type の字を伏せる', () => {
  assert.equal(masked('e.ts', `await page.getByLabel('パスワード').fill('${S1}');\n`), `await page.getByLabel('パスワード').fill('${MASK}');`);
  assert.equal(masked('f.ts', `await page.fill('input[type="password"]', '${S1}');\n`), `await page.fill('input[type="password"]', '${MASK}');`);
  assert.equal(masked('g.ts', `await page.locator('#pw').type("${S1}");\n`), `await page.locator('#pw').type("${MASK}");`);
  assert.equal(maskText("await page.getByRole('textbox', { name: 'Password' }).type('Fake-Code-05');", { code: true }), `await page.getByRole('textbox', { name: 'Password' }).type('${MASK}');`);
});

test('.env の形の *_PASSWORD=、*_SECRET=、*_TOKEN=、*_KEY= の値を伏せる(名前でなく中身で見分ける)', () => {
  const r = run(write('sample-env.txt', `DB_HOST=127.0.0.1\nDB_PASSWORD=${S1}\nexport JWT_SECRET="${S2}"\nAPI_TOKEN=${S1}x\nSERVICE_ROLE_KEY=${S2}y\n`));
  quiet(r);
  assert.equal(lineOf(r, 1), 'DB_HOST=127.0.0.1');
  assert.equal(lineOf(r, 2), `DB_PASSWORD=${MASK}`);
  assert.equal(lineOf(r, 3), `export JWT_SECRET="${MASK}"`);
  assert.equal(lineOf(r, 4), `API_TOKEN=${MASK}`);
  assert.equal(lineOf(r, 5), `SERVICE_ROLE_KEY=${MASK}`);
});

test('SQL の seed の crypt(\'…\', gen_salt(…)) と、URL の「://名前:値@」の値を伏せる', () => {
  assert.equal(masked('seed.sql', `  crypt('${S1}', gen_salt('bf')),\n`), `  crypt('${MASK}', gen_salt('bf')),`);
  assert.equal(masked('url.md', `接続: postgres://postgres:${S1}@127.0.0.1:5432/db\n`), `接続: postgres://postgres:${MASK}@127.0.0.1:5432/db`);
});

test('伏せない形: ラベルの字、日本語の文言、型の注釈、説明の文、パスワードの語を持たない行', () => {
  const r = run(write('keep.tsx', [
    "<input type=\"password\" aria-label=\"パスワード\" />",
    "await page.getByLabel('パスワード').click();",
    "setError('パスワードが違います');",
    'type Form = { username: string; password: string };',
    "const username = 'dev-user';",
  ].join('\n') + '\n'));
  assert.equal(r.status, 0);
  assert.ok(!r.stdout.includes(MASK), r.stdout);
  assert.match(r.stdout, /伏せた行: .*keep\.tsx: なし/);
  const md = run(write('keep.md', [
    '| 5 | パスワード | テキスト入力(type=password、id=login-password) |',
    '| メール・パスワード不一致 | `Invalid login credentials` |',
    'パスワード不一致のときは Invalid login credentials を出す。',
  ].join('\n') + '\n'));
  assert.ok(!md.stdout.includes(MASK), md.stdout);
});

test('伏せない形: 画面に出る文言(「…」と出る、が表示)、欄の名前、値を指さない語、式で入れるパスワード', () => {
  const keepMd = [
    "getByLabel('パスワード')",
    '1. 「パスワード」欄に「必須です」と出る。',
    '「パスワード」は「ERR-01」と出る。',
    'パスワード：「ERR-02」が表示される。',
    'パスワードを忘れた方',
    '「パスワード」「確認用パスワード」の欄が出る。',
    '- passwordFile: /abs/path/secrets.txt',
    'パスワードのファイル: /abs/path/secrets.txt',
    'BASE_URL=http://localhost:3000',
    `パスワード: ${MASK}`,
  ];
  for (const s of keepMd) assert.equal(maskText(s), s);
  const keepCode = [
    "await screen.getByLabel('パスワード').fill(credentials.user('member').password);",
    "const x = { password: credentials.user('member').password };",
    '// <input type="password">',
    `await screen.getByLabel('パスワード').fill('${MASK}');`,
    'const API_TOKEN = readToken();',
    "await screen.getByLabel('メール').fill('desk@example.test');",
  ];
  for (const s of keepCode) assert.equal(maskText(s, { code: true }), s);
});

test('maskLines は、伏せた行の番号と値を返し、伏せた出力をもう一度伏せても変わらない', () => {
  const text = `# 見出し\nパスワード: ${S1}\nなし\n| 利用者 | パスワード |\n|---|---|\n| admin | ${S2} |\n`;
  const a = maskLines(text);
  assert.deepEqual(a.masked, [2, 6]);
  assert.deepEqual(a.values.get(2), [S1]);
  const b = maskLines(a.lines.join('\n'));
  assert.deepEqual(b.lines, a.lines);
  assert.deepEqual(b.masked, []);
});

test('行の番号は cat -n と同じ形で、ファイルごとに見出しの行を持ち、末尾の改行のあとの空の行は数えない', () => {
  const f = write('plain.md', '1 行目\n2 行目\n');
  const r = run(f);
  assert.equal(r.status, 0);
  assert.ok(r.stdout.startsWith(`==> ${f} <==\n     1\t1 行目\n     2\t2 行目\n`), r.stdout);
  assert.ok(!r.stdout.includes('     3\t'), r.stdout);
  assert.equal(lastLine(r), `伏せた行: ${f}: なし`);
});

test('伏せた行の一覧は、行の番号と値の番号を持ち、渡したファイルを通して同じ値に同じ番号を付ける', () => {
  const a = write('base.md', `パスワード: ${S1}\nなし\npassword: ${S2}\n`);
  const b = write('case.md', `x\nパスワードの欄に「${S1}」を入れる\n`);
  const r = run(a, b);
  quiet(r);
  assert.ok(r.stdout.includes(`==> ${a} <==`) && r.stdout.includes(`==> ${b} <==`), r.stdout);
  assert.match(r.stdout, new RegExp(`伏せた行: ${esc(a)}: 1\\(値 1\\)、3\\(値 2\\)`));
  assert.match(r.stdout, new RegExp(`伏せた行: ${esc(b)}: 2\\(値 1\\)`));
});

test('--lines は範囲の行だけを出し、--grep は伏せたあとの行が当たる行だけを出す(伏せた行の一覧はファイル全体)', () => {
  const f = write('range.md', `a\nパスワード: ${S1}\nc\nd\n`);
  const r1 = run('--lines', '3-4', f);
  quiet(r1);
  assert.ok(!r1.stdout.includes('\ta\n') && r1.stdout.includes('     3\tc') && r1.stdout.includes('     4\td'), r1.stdout);
  assert.match(r1.stdout, /: 2\(値 1\)/);
  const r2 = run('--grep', 'パスワード', f);
  quiet(r2);
  assert.ok(r2.stdout.includes(`     2\tパスワード: ${MASK}`) && !r2.stdout.includes('     1\ta'), r2.stdout);
});

test('--password-file のファイルの 4 字以上の値を、語のない行でも伏せる', () => {
  const pw = write('secrets/desk.txt', 'E2E_USER_DESK_PASSWORD="Fake-Known-01"\n');
  const tr = write('trace.md', '- fill "Fake-Known-01" into textbox\n');
  const r = run('--password-file', pw, tr);
  quiet(r);
  assert.equal(r.status, 0);
  assert.equal(lastLine(r), `伏せた行: ${tr}: 1(値 1)`);
  const r2 = run('--password-file', `\`${pw}\``, tr);
  assert.ok(r2.status === 0 && !r2.stdout.includes('Fake-Known-01'), r2.stdout);
});

test('--password-file が空か「ない」のときは、パスワードのファイルを読まない。絶対のパスでないときと、読めないときは終了コード 2', () => {
  const tr = write('trace2.md', '- fill "Fake-Known-02" into textbox\n');
  for (const v of ['ない', '']) { const r = run('--password-file', v, tr); assert.equal(r.status, 0); assert.equal(lastLine(r), `伏せた行: ${tr}: なし`); }
  const r3 = run('--password-file', 'secrets/desk.txt', tr);
  assert.ok(r3.status === 2 && r3.stdout.includes('絶対のパスでない') && !r3.stdout.includes('==>'), r3.stdout);
  const r4 = run('--password-file', path.join(tmp, 'secrets', 'none.txt'), tr);
  assert.ok(r4.status === 2 && r4.stdout.includes('ENOENT'), r4.stdout);
  assert.equal(run('--password-file').status, 2);
});

test('名前が .env で始まり見本でないファイルは、どのファイルも読まずに終了コード 2', () => {
  const ok = write('ok.md', 'ok\n');
  const r = run(ok, path.join(tmp, '.env.local'));
  assert.equal(r.status, 2);
  assert.ok(!r.stdout.includes('==>'), r.stdout);
  assert.match(r.stdout, /2 番目のファイル/);
});

test('ないファイルは「読めない」を出して終了コード 1、引数がないときは終了コード 2', () => {
  const r = run(path.join(tmp, 'none.md'));
  assert.equal(r.status, 1);
  assert.match(r.stdout, /^読めない: /);
  assert.equal(run().status, 2);
  assert.equal(run('--lines', 'x', 'a.md').status, 2);
});
