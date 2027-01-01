#!/usr/bin/env node
// 目的: read-masked.mjs が、伏せる形のどれでも見張りの値(Sentinel か Fake で始まる字)を出力に出さず、伏せない形を残し、出力の形と --lines、--grep、--stdin、--secrets の扱いと、秘密の値を持つファイルを断ることを確かめる。
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の read-masked.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
// .env の形の見本は、名前を sample-env.txt にする(名前が .env で始まるファイルは、スクリプトが断るため)。
import '../../../共通/scripts/tests/テストの準備.js';
import fs from 'node:fs';
import path from 'node:path';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { maskText, maskLines, MASK } from '../../../共通/scripts/read-masked.mjs';
// 接続の URL は、部品から組み立てる(このファイルに、完成した接続文字列を書かない)
const dbUrl = (scheme, name, value, rest) => `${scheme}://${name}:${value}@${rest}`;

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '../../共通/scripts/read-masked.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'masked-test-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const AT = '@';
const S1 = 'Sentinel1-Pw9f';
const S2 = 'Sentinel2-Qx7k';
const run = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8' });
const write = (name, text) => { const f = path.join(tmp, name); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); return f; };
// 見張りの値の字 Sentinel と Fake- が、標準出力にも標準エラーにも出ないことを確かめるため
const quiet = (r) => assert.ok(!/Sentinel|Fake-/.test(r.stdout) && !/Sentinel|Fake-/.test(r.stderr), `見張りの値が出力に出た:\n${r.stdout}`);
// 行の番号 n の、伏せたあとの字を返す。
const lineOf = (r, n) => (r.stdout.split('\n').find((l) => l.startsWith(`${String(n).padStart(6)}\t`)) ?? '').split('\t').slice(1).join('\t');
const masked = (name, text, n = 1) => { const r = run(write(name, text)); assert.equal(r.status, 0, r.stdout); quiet(r); return lineOf(r, n); };
// ファイルのパスの字を、正規表現の特別な字として読まずにそのままの字で当てるため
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
  assert.equal(masked('kv2.md', `| 項目 | 値 |\n|---|---|\n| 初期パスワード | ${S1} |\n| メール | desk${AT}example.com |\n`, 3), `| 初期パスワード | ${MASK} |`);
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
  assert.equal(masked('url.md', `接続: ${dbUrl('postgres', 'postgres', S1, '127.0.0.1:5432/db')}\n`), `接続: ${dbUrl('postgres', 'postgres', MASK, '127.0.0.1:5432/db')}`);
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
  // コードのファイルの型と変数の名前を伏せないことを、伏せた行の一覧で確かめるため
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
    "await screen.getByLabel('メール').fill('desk" + AT + "example.com');",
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
  // 2 つのファイルを通して、同じ値に同じ番号を付けることを確かめるため
  assert.match(r.stdout, new RegExp(`伏せた行: ${esc(a)}: 1\\(値 1\\)、3\\(値 2\\)`));
  // 2 つ目のファイルの値にも、1 つ目のファイルと同じ番号を付けることを確かめるため
  assert.match(r.stdout, new RegExp(`伏せた行: ${esc(b)}: 2\\(値 1\\)`));
});

test('--lines は範囲の行だけを出し、--grep は伏せたあとの行が当たる行だけを出す(伏せた行の一覧はファイル全体)', () => {
  const f = write('range.md', `a\nパスワード: ${S1}\nc\nd\n`);
  const r1 = run('--lines', '3-4', f);
  quiet(r1);
  assert.ok(!r1.stdout.includes('\ta\n') && r1.stdout.includes('     3\tc') && r1.stdout.includes('     4\td'), r1.stdout);
  // --lines の範囲の外の行も、伏せた行の一覧に入ることを確かめるため
  assert.match(r1.stdout, /: 2\(値 1\)/);
  const r2 = run('--grep', 'パスワード', f);
  quiet(r2);
  assert.ok(r2.stdout.includes(`     2\tパスワード: ${MASK}`) && !r2.stdout.includes('     1\ta'), r2.stdout);
});

test('--secrets の 2 つのファイルの _ID と _PASSWORD の 4 字以上の値を、語のない行でも伏せる。_ROLE と、利用者の名前と同じ ID は伏せない', () => {
  const e2e = path.join(tmp, 'app', 'e2e');
  write('app/e2e/secrets/users.env', 'E2E_USER_DESK_ID=Fake-Desk-Id\nE2E_USER_DESK_ROLE=受付\nE2E_USER_DESK_PASSWORD="Fake-Known-01"\n');
  write('app/e2e/secrets/generated.env', 'E2E_USER_E2E_CLERK_ID=e2e-clerk\nE2E_USER_E2E_CLERK_ROLE=店員\nE2E_USER_E2E_CLERK_PASSWORD=Fake-Known-03\n');
  const tr = write('trace.md', '- fill "Fake-Known-01" into textbox\n- fill "Fake-Desk-Id" into user\n- type Fake-Known-03\n- 受付 で e2e-clerk でログインする\n');
  const r = run('--secrets', e2e, tr);
  quiet(r);
  assert.equal(r.status, 0, r.stdout);
  assert.equal(lastLine(r), `伏せた行: ${tr}: 1(値 1)、2(値 2)、3(値 3)`);
  assert.equal(lineOf(r, 4), '- 受付 で e2e-clerk でログインする');
});

test('--secrets のファイルがないときは飛ばし、--secrets のあとにフォルダがないときは終了コード 2', () => {
  const tr = write('trace2.md', '- fill "Fake-Known-02" into textbox\n');
  const r = run('--secrets', path.join(tmp, 'no-app', 'e2e'), tr);
  assert.ok(r.status === 0 && lastLine(r) === `伏せた行: ${tr}: なし`, r.stdout);
  assert.equal(run('--secrets').status, 2);
});

test('secrets/ の下のファイルと、名前が .env で始まり見本でないファイルと、名前が .env で終わるファイルは、どのファイルも読まずに終了コード 2', () => {
  const ok = write('ok.md', 'ok\n');
  const cases = [
    // 名前が .env で始まり見本でないファイルを止める理由の字を確かめるため
    [path.join(tmp, '.env.local'), /2 番目のファイルは、名前が \.env で始まり/],
    // パスの段に secrets を持つファイルを止める理由の字を確かめるため
    [write('app/e2e/secrets/memo.txt', 'x\n'), /2 番目のファイルは、パスの段に secrets/],
    // 名前が .env で終わるファイルを止める理由の字を確かめるため
    [write('app/e2e/users.env', 'x\n'), /2 番目のファイルは、名前が \.env で終わる/],
  ];
  for (const [f, re] of cases) {
    const r = run(ok, f);
    assert.equal(r.status, 2, r.stderr);
    assert.ok(!r.stdout.includes('==>') && r.stdout === '', r.stdout);
    assert.match(r.stderr, re);
    assert.match(r.stderr, /。直し方: /);
  }
  const ex = run(write('env-example/.env.example', 'API_URL=http://localhost:3000\n'));
  assert.equal(ex.status, 0, '名前が .env で始まる見本のファイルは読む');
});

test('ないファイルは「読めない」を出して終了コード 1、引数がないときは終了コード 2', () => {
  const r = run(path.join(tmp, 'none.md'));
  assert.equal(r.status, 1);
  // ないファイルを、読めないことを知らせる行で出すことを確かめるため
  assert.match(r.stderr, /^読めない: .+。直し方: /);
  assert.equal(run().status, 2);
  // 引数の誤りも、理由と直し方の両方を持つ行で知らせることを確かめるため
  assert.match(run().stderr, /呼び出しの誤り: .+。直し方: /);
  assert.equal(run('--lines', 'x', 'a.md').status, 2);
});

test('--out のフォルダと --run の一時フォルダに書けないときは、理由と次にすることを出して終了コード 2', () => {
  // フォルダの権限で書き込みを止められない環境(管理者での実行、Windows)でも同じ結果になるように、消せないフォルダと、ないフォルダを使う
  const outDir = path.join(tmp, 'out-ng');
  fs.mkdirSync(path.join(outDir, '伏せて読んだ中身-001.txt'), { recursive: true });
  const out = run('--out', outDir, write('out-ng.md', `パスワード: ${S1}\n`));
  const noTmp = spawnSync(process.execPath, [script, '--run', process.execPath, '-e', '0'], { encoding: 'utf8', env: { ...process.env, TMPDIR: path.join(tmp, 'ない一時フォルダ') } });
  for (const [r, reason] of [[out, '--out のフォルダに書けない'], [noTmp, '一時フォルダを作れない']]) {
    quiet(r);
    assert.equal(r.status, 2, r.stderr);
    assert.equal(r.stdout, '');
    for (const word of [reason, '理由: ', 'ユーザーが次にすること: ']) assert.ok(r.stderr.includes(word), r.stderr);
  }
});

test('2 周目: md の列「準備」で伏せた値を、同じ行の列「手順」の「パスワードの欄に <値> を入れる。」でも伏せる', () => {
  const r = run(write('row.md', `| ID | 準備 | 手順 |\n|---|---|---|\n| TC-002 | パスワードの欄に入れる値: ${S1}。 | 1. パスワードの欄に ${S1} を入れる。 |\n`));
  quiet(r);
  assert.equal(lineOf(r, 3), `| TC-002 | パスワードの欄に入れる値: ${MASK}。 | 1. パスワードの欄に ${MASK} を入れる。 |`);
});

test('2 周目: 「1 回目は…、2 回目は <値>」の値を、同じファイルとほかのファイルで伏せた値から伏せる', () => {
  const twice = `| TC-021 | パスワードの欄に入れる値: 1 回目は仮-9、2 回目は ${S2}。 | 1. パスワードの欄を ${S2} に入れ直す。 |\n`;
  const same = run(write('twice.md', `| ID | 準備 | 手順 |\n|---|---|---|\n| TC-001 | パスワード: ${S2} | x |\n${twice}`));
  quiet(same);
  assert.ok(lineOf(same, 4).includes(`2 回目は ${MASK}。`) && lineOf(same, 4).includes(`欄を ${MASK} に`), same.stdout);
  const base = write('base2.md', `管理者のパスワード: ${S2}\n`);
  const cases = write('twice2.md', twice);
  const r = run(cases, base);
  quiet(r);
  // 2 周目で、ほかのファイルの値も同じ番号で伏せることを確かめるため
  assert.match(r.stdout, new RegExp(`伏せた行: ${esc(cases)}: 1\\(値 1、値 2\\)`));
  // 1 周目の値を、ファイルをまたいで同じ番号で伏せることを確かめるため
  assert.match(r.stdout, new RegExp(`伏せた行: ${esc(base)}: 1\\(値 2\\)`));
  const alone = run(cases);
  assert.ok(alone.stdout.includes(S2), '別に渡すと 2 周目は効かない(1 回の呼び出しにまとめて渡す決まりの根拠)');
});

test('2 周目: コードの囲みの中の語のない形("[管理者] <名前> / <値>")を、ほかの行で伏せた値から伏せる', () => {
  const r = run(write('fence.md', `初期パスワード: ${S1}\n\`\`\`text\ndiv — "[管理者] admin / ${S1}"\n\`\`\`\n`));
  quiet(r);
  assert.equal(lineOf(r, 3), `div — "[管理者] admin / ${MASK}"`);
});

test('2 周目は、4 字より短い値と型の語を広げず、英数字の中の字の並び(xDbpass9xy)を伏せない', () => {
  const { lines } = maskLines(`パスワード: Ab1\nAb1 は残る\nDB: ${dbUrl('postgres', 'app', 'Dbpass9x', '127.0.0.1/db')}\nkind xDbpass9xy と Dbpass9x\n`);
  assert.equal(lines[1], 'Ab1 は残る');
  assert.equal(lines[2], `DB: ${dbUrl('postgres', 'app', MASK, '127.0.0.1/db')}`);
  assert.equal(lines[3], `kind xDbpass9xy と ${MASK}`);
});

test('URL の名前と同じ字のパスワード(postgres:postgres@)は、その場で伏せ、2 周目で広げない。_ でつないだ名前も広げない', () => {
  const { lines } = maskLines('DB: ' + dbUrl('postgresql', 'postgres', 'postgres', '127.0.0.1:54322/postgres') + '\nkind: \'postgres\'\npassword_requirements = "lower_upper_letters_digits"\n# `letters_digits`, `lower_upper_letters_digits`\n');
  assert.equal(lines[0], `DB: ${dbUrl('postgresql', 'postgres', MASK, '127.0.0.1:54322/postgres')}`);
  assert.equal(lines[1], "kind: 'postgres'");
  assert.equal(lines[3], '# `letters_digits`, `lower_upper_letters_digits`');
});

test('JSX と HTML の要素の中身の「PW:」「パスワード:」のあとの語を伏せ、式とラベルは残す', () => {
  const r = run(write('Login.tsx', [
    `        <div>PW: ${S1}</div>`,
    `        <p className="hint">パスワード: ${S2}</p>`,
    '        <span>パスワード: {pw}</span>',
    '        <label>パスワード</label>',
  ].join('\n') + '\n'));
  quiet(r);
  assert.equal(lineOf(r, 1), `        <div>PW: ${MASK}</div>`);
  assert.equal(lineOf(r, 2), `        <p className="hint">パスワード: ${MASK}</p>`);
  assert.equal(lineOf(r, 3), '        <span>パスワード: {pw}</span>');
  assert.equal(lineOf(r, 4), '        <label>パスワード</label>');
});

test('--stdin は、CLI の出力の URL の「://名前:値@」と鍵の欄と鍵の形の字を伏せ、ファイルと一緒に渡せる', () => {
  const out = [
    `│ URL │ ${dbUrl('postgresql', 'postgres', 'Sentinel3-Db', '127.0.0.1:55522/postgres')} │`,
    '│ Secret      │ sb_secret_Sentinel4abcdef │',
    '│ Publishable │ sb_publishable_Sentinel5x │',
    'anon key: eyJSentinel6abcdefgh.eyJzz.sig',
    'JWT secret: Sentinel7-jwt-long',
    'SERVICE_ROLE_KEY="Sentinel8-role"',
    '│ Access Key │ Sentinel9abcdef │',
    'API URL: http://127.0.0.1:54321',
    '│ 🔑 Authentication Keys │',
  ].join('\n') + '\n';
  const f = write('notes.md', '接続のパスワードは Sentinel3-Db と同じ\n');
  const r = spawnSync(process.execPath, [script, '--stdin', f], { input: out, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stdout);
  quiet(r);
  assert.ok(r.stdout.startsWith('==> <標準入力> <==\n'), r.stdout);
  assert.equal(lineOf(r, 8), 'API URL: http://127.0.0.1:54321');
  assert.equal(lineOf(r, 9), '│ 🔑 Authentication Keys │');
  // 標準入力の値を、伏せた行の一覧に入れることを確かめるため
  assert.match(r.stdout, /伏せた行: <標準入力>: 1\(値 1\)/);
  // 標準入力で伏せた値を、ファイルでも同じ番号で伏せることを確かめるため
  assert.match(r.stdout, new RegExp(`伏せた行: ${esc(f)}: 1\\(値 1\\)`));
  const none = spawnSync(process.execPath, [script, '--stdin'], { input: 'ok\n', encoding: 'utf8' });
  assert.equal(none.status, 0);
  assert.equal(lastLine(none), '伏せた行: <標準入力>: なし');
});

test('2 周目は、変数の名前(E2E_USER_ADMIN_PASSWORD)と . でつないだ名前(process.env.X)を広げない', () => {
  const { lines } = maskLines('"passwordVar": "E2E_USER_ADMIN_PASSWORD"\nconst p = process.env.E2E_USER_ADMIN_PASSWORD;\npassword: process.env.PW_X\nfoo(process.env.PW_X)\n');
  assert.equal(lines[1], 'const p = process.env.E2E_USER_ADMIN_PASSWORD;');
  assert.equal(lines[3], 'foo(process.env.PW_X)');
});

// パスワードの語を持つ式と比べる文字列を、同じ値がファイルのほかのところになくても伏せる形(js、py、java、txt、sql、md の 6 種)
for (const [ext, left, right, role] of [
  ['js', `if (req.user.password === '${S1}') ok();`, `if ('${S2}' !== req.user.password) ok();`, "if (user.role === 'admin') ok();"],
  ['py', `if user.password == "${S1}":`, `if "${S2}" != user.password:`, 'if user.role == "admin":'],
  ['java', `if (user.password.equals("x") || password == "${S1}") ok();`, `if ("${S2}" != password) ok();`, 'if (user.role == "admin") ok();'],
  ['txt', `password == '${S1}' のとき通す`, `'${S2}' eq password のとき通す`, "role == 'admin' のとき通す"],
  ['sql', `SELECT * FROM users WHERE password <> '${S1}';`, `SELECT * FROM users WHERE '${S2}' != password;`, "SELECT * FROM users WHERE role != 'admin';"],
  ['md', `- 条件: \`user.password === '${S1}'\``, `- 条件: \`'${S2}' !== user.password\``, "- 条件: `user.role === 'admin'`"],
]) {
  test(`${ext}: パスワードの語を持つ式と比べる文字列は、記号の右にあっても左にあっても、値だけを伏せる`, () => {
    const r = run(write(`cmp/a.${ext}`, `${left}\n${right}\n${role}\n`));
    assert.equal(r.status, 0, r.stdout);
    quiet(r);
    assert.ok(lineOf(r, 1).includes(MASK), `右側の文字列を伏せる: ${lineOf(r, 1)}`);
    assert.ok(lineOf(r, 2).includes(MASK), `左側の文字列を伏せる: ${lineOf(r, 2)}`);
    assert.equal(lineOf(r, 3), role, 'パスワードの語を持たない式と比べる文字列は残す');
    // 伏せる処理が、値と一緒に比べる記号を消していないかを見るため
    assert.ok(/(===|!==|==|!=|<>|eq)/.test(lineOf(r, 1) + lineOf(r, 2)), '比べる記号は残す');
  });
}

test('比べる記号と := を値として伏せず、文字列でない相手と空の文字列とエラーの文言は伏せない', () => {
  for (const ext of ['js', 'txt']) {
    const r = run(write(`cmp2/a.${ext}`, [
      'if (password == input) ok();',
      "if (password === '') ok();",
      "if (password === 'Wrong value here') throw new Error('bad');",
      `password := "${S1}"`,
      `if (pw !== '${S2}') ok();`,
    ].join('\n')));
    quiet(r);
    assert.equal(lineOf(r, 1), 'if (password == input) ok();');
    assert.equal(lineOf(r, 2), "if (password === '') ok();");
    assert.equal(lineOf(r, 3), "if (password === 'Wrong value here') throw new Error('bad');");
    assert.equal(lineOf(r, 4), `password := "${MASK}"`);
    assert.equal(lineOf(r, 5), `if (pw !== '${MASK}') ok();`);
  }
});
