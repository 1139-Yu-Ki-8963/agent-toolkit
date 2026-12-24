#!/usr/bin/env node
// 目的: check-end-conditions.mjs の終わりの条件ごとの合否と終了コードを、見本の e2e のフォルダで確かめる
// 引数: なし
// 読むもの: このテストの 1 つ上の check-end-conditions.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { caseJsonTextFromMd, jsonFixture } from './case-fixture.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'check-end-conditions.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'check-end-'));
let failed = 0;
const check = (name, ok, diff) => { if (ok) console.log(`合格: ${name}`); else { failed++; console.log(`失敗: ${name}: ${diff}`); } };
// 見本の文は、古い形(表の md)で書き、md のファイルと、JSON のファイル(スクリプトが読む)の両方に書く。
const at = (dir, p) => { const m = p.match(/^元\/(テストケース-.+\.md)$/); return m ? path.join(`${dir}-docs`, m[1]) : path.join(dir, p); };
const w = (dir, p, s) => {
  const to = at(dir, p);
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.writeFileSync(to, s);
  // 元のテストケースの md のパスを見分け、工程の名前を取り出すため
  const m = p.match(/^元\/テストケース-(.+)\.md$/);
  if (m) {
    // 書いた md と同じ名前で、拡張子が .json の書き先を作るため
    const json = to.replace(/\.md$/, '.json');
    fs.writeFileSync(json, caseJsonTextFromMd(s, m[1]));
    fs.mkdirSync(path.join(dir, 'cases', m[1]), { recursive: true });
    fs.writeFileSync(path.join(dir, 'cases', m[1], 'テストケースの場所.json'), `${JSON.stringify({ 'テストケースの JSON': json })}\n`);
    return;
  }
  // cases/<工程>/ のパスから工程の名前を取り、JSON の形の見本に直すため
  const [jp, js] = jsonFixture(p, s, p.match(/^cases\/([^/]+)\//)?.[1]);
  if (jp !== p) fs.writeFileSync(path.join(dir, jp), js);
};
// 元のテストケースの JSON を写し、結果の欄を全件「合格」にした、結果入りのテストケースの JSON を書く。
const writeResults = (dir, env = 'chromium 120.0 / e2e 1.2.0') => {
  // 拡張子の .md を .json に置き換え、元のテストケースの JSON を読むため
  const obj = JSON.parse(fs.readFileSync(at(dir, '元/テストケース-結合.json'.replace('.json', '.md')).replace(/\.md$/, '.json'), 'utf8'));
  obj.テスト環境 = env;
  for (const c of obj.テストケース) c.結果 = { 結果: '合格', 実際の結果: ['期待どおりに出た'], 判定: '期待どおり', 実施日: '2026-12-05', 実施者: 'AI', 実施した環境: env, 証跡: [], 保留の理由: '', 修正の提案: [] };
  fs.writeFileSync(path.join(dir, 'cases/結合/テストケース-結果-2.json'), `${JSON.stringify(obj, null, 2)}\n`);
};
const run = (cwd, ...a) => spawnSync(process.execPath, [script, ...a], { cwd, encoding: 'utf8' });
// 出力から「終わりの条件 <名前>: 終了コード <数>」の数を取り、条件ごとの終了コードを比べるため。
const code = (out, name) => out.match(new RegExp(`^終わりの条件 ${name}: 終了コード (\\d)$`, 'm'))?.[1];
// 中止の 2 行を確かめるため、標準エラーが「理由: 」で始まる行と「ユーザーが次にすること: 」で始まる行を持つかを返す。
const aborts = (r) => /^理由: .+/m.test(r.stderr) && /^ユーザーが次にすること: .+/m.test(r.stderr);
const SECRET = 'example-value-123';
// secrets/ のファイルの、利用者 1 人の 3 行(<名前>、ID、_ROLE の呼び名、パスワード)。
const user = (key, id, role, pw) => `E2E_USER_${key}_ID=${id}\nE2E_USER_${key}_ROLE=${role}\nE2E_USER_${key}_PASSWORD=${pw}\n`;
const IDS = ['TC-001', 'TC-002'];
const PASS4 = '操作する人 通った、事前データと場面 通った、手順のとおり 通った、確かめる文 通った';
const AFTER = "await expect(screen.getByRole('row', { name: '注文の行' })).toHaveText('受付')";
const BEFORE = "await expect(screen.getByText('受付')).toBeVisible()";

// report.json を書く。status を渡すと、1 件目のテストとその実行を落ちた形にする。
function report(dir, out, ids, status = 'passed') {
  const results = ids.map((id, i) => ({ kind: 'test', selected: true, file: `cases/結合/結合-${id}.e2e.ts`, status: i === 0 ? status : 'passed' }));
  const bad = status === 'passed' ? 0 : 1;
  w(dir, `${out}/report.json`, JSON.stringify({ run: { status: bad ? 'failed' : 'passed', startedAt: '2026-12-05T00:00:00Z', summary: { selected: ids.length, passed: ids.length - bad, failed: bad, interrupted: 0, flaky: 0, skipped: 0 }, errors: [], results } }));
}
// 仕分けの表を作る。行は、列 ID から直したかまでの 9 つの値と、変える前と後の確かめる文(渡さないときは「なし」)の配列。
const SORT_HEAD = '| ID | 落ちた実行 | 分類 | 原因 | 4 点の点検 | 判定(はいの数/人数) | 根拠 | 直したファイル | 直したか | 変える前の確かめる文 | 変えた後の確かめる文 |\n|---|---|---|---|---|---|---|---|---|---|---|\n';
// 9 つの値だけを渡した行は、変える前と後の確かめる文を「なし」で埋め、行ごとに 11 の列を書かずに済むようにするため。
const sortMd = (...rows) => `# 結合の失敗の仕分け\n\n${SORT_HEAD}${rows.map((r) => `| ${[...r, ...['なし', 'なし'].slice(r.length - 9)].join(' | ')} |\n`).join('')}`;
const PROPOSAL = '## テストケースの修正の提案\n\n| ID | 元の文 | 直す案 | 根拠 | 承認 |\n|---|---|---|---|---|\n';
// 終わりの条件がすべて合格する e2e のフォルダを作る。
function makeOk(dir) {
  w(dir, '元/テストケース-結合.md', '# 結合のテストケース\n\n| ID | 前提条件 | 期待結果 |\n|---|---|---|\n| TC-001 | だれ: 店員。画面: 注文の一覧(/orders)。データ: 注文が 1 件ある。 | 1. 「注文の行」に「受付」と出る。 |\n| TC-002 | だれ: 店員。画面: 注文の一覧(/orders)。データ: なし。 | 1. 「合計」が「1,200 円」と出る。 |\n');
  w(dir, 'cases/結合/結合-TC-001.e2e.ts', `import { expect } from 'e2e';\nawait app.open('/orders');\n// 期待結果 1. 「注文の行」に「受付」と出る。\n${AFTER};\n`);
  w(dir, 'cases/結合/結合-TC-002.e2e.ts', "import { expect } from 'e2e';\nawait app.open('/orders');\n// 期待結果 1. 「合計」が「1,200 円」と出る。\nawait expect(screen.getByLabel('合計')).toHaveText('1,200 円');\n");
  w(dir, 'e2e.config.ts', "export default { cache: 'off' };\n");
  writeResults(dir);
  report(dir, 'work/results/all-1', IDS);
  report(dir, 'work/results/all-2', IDS);
  for (const id of IDS) report(dir, `work/results/single/結合-${id}`, [id]);
  w(dir, 'cases/結合/仕分け.md', sortMd(['TC-001', 'work/results/all-1', 'コードの誤り', '部品の取り方', '操作する人 通った、事前データと場面 通った、手順のとおり 通った、確かめる文 外れた', 'なし', 'cases/結合/結合-TC-001.e2e.ts:2', 'cases/結合/結合-TC-001.e2e.ts', 'はい', `期待結果 1: ${BEFORE}`, `期待結果 1: ${AFTER}`]));
  w(dir, 'cases/結合/突き合わせ.md', `# 結合の突き合わせ\n\n| ID | 種類 |\n|---|---|\n| TC-001 | 一致 |\n\n${PROPOSAL}`);
  w(dir, 'secrets/generated.env', user('E2E_ADMIN', 'e2e-admin', '店員', SECRET));
  w(dir, 'info/準備情報.json', JSON.stringify({ categories: { ログイン: { urls: { loginUrl: { value: '/login' }, homeUrl: { value: '/orders' } } }, 画面: { screens: [{ id: 'orders', name: '注文の一覧', url: '/orders', howToReach: 'メニューの「注文」' }] }, アカウント: { usages: [] }, データ: { kinds: [] } } }));
}
const NAMES = ['all-1 の report', 'all-1 の rows', 'all-2 の report', 'all-2 の rows', 'single の report', 'single の rows', '仕分け', '静的な確かめ', '秘密の値', '結果の JSON', '試しのファイル'];

try {
  // 正常: 11 本の条件がすべて 0。確かめる文を変えた行は、変えた後の文がテストのファイルにある。
  const ok = path.join(tmp, 'ok');
  makeOk(ok);
  const r0 = run(ok, '結合');
  check('すべて合格なら 0', r0.status === 0, `終了コード ${r0.status}、出力 ${r0.stdout.trim()}`);
  check('条件ごとに終了コード 0 を出す', NAMES.every((n) => code(r0.stdout, n) === '0'), r0.stdout.trim());

  // 正常: 仕分けが 0 行の表でも合格する。
  w(ok, 'cases/結合/仕分け.md', SORT_HEAD);
  const r1 = run(ok, '結合');
  check('0 行の仕分けは合格', code(r1.stdout, '仕分け') === '0', r1.stdout.trim());

  // ほかの工程の試しのファイルは、残っていても合格する。
  const otherTry = path.join(tmp, 'other-try');
  makeOk(otherTry);
  w(otherTry, 'work/.e2e/try-files/試し-単体-TC-001.e2e.ts', 'export {};\n');
  const rOther = run(otherTry, '結合');
  check('ほかの工程の試しのファイルが残っていても、試しのファイルは 0', code(rOther.stdout, '試しのファイル') === '0', rOther.stdout.trim());

  // try-files の、試し- で始まるフォルダは読まずに案内し、.ts でないこの工程の試しのファイルは、移す案内を付けて出す。
  fs.mkdirSync(path.join(otherTry, 'work/.e2e/try-files/試し-結合-TC-002.e2e.ts'), { recursive: true });
  const rDir = run(otherTry, '結合');
  check('試し- で始まるフォルダがあっても落ちず、案内を出して 0', code(rDir.stdout, '試しのファイル') === '0' && rDir.stdout.includes('試し-結合-TC-002.e2e.ts: フォルダは試しのファイルでない'), rDir.stdout.trim() + rDir.stderr);
  w(otherTry, 'work/.e2e/try-files/試し-結合-TC-001.e2e.js', '');
  const rJs = run(otherTry, '結合');
  check('.ts でないこの工程の試しのファイルは、移す案内を付けて 1', code(rJs.stdout, '試しのファイル') === '1' && rJs.stdout.includes('.ts でないので、このスキルは消さない'), rJs.stdout.trim());

  // 指摘あり: all-2 が落ち、仕分けが直していない行を持ち、expect がなく、秘密の値があり、試しのファイルの置き場が残る。
  const ng = path.join(tmp, 'ng');
  makeOk(ng);
  report(ng, 'work/results/all-2', IDS, 'failed');
  w(ng, 'cases/結合/仕分け.md', sortMd(['TC-001', 'work/results/all-2', 'わからない', 'a', '操作する人 通る', '3', 'a.ts:1', 'なし', 'いいえ']));
  w(ng, 'cases/結合/結合-TC-002.e2e.ts', `const p = '${SECRET}';\n`);
  w(ng, 'cases/結合/結合-TC-009.e2e.ts', "expect(1);\n");
  fs.mkdirSync(path.join(ng, 'work/.e2e/try-files'), { recursive: true });
  fs.writeFileSync(path.join(ng, 'work/.e2e/try-files/試し-結合-TC-001.e2e.ts'), '');
  const r2 = run(ng, '結合');
  check('不合格があれば 1', r2.status === 1, `終了コード ${r2.status}`);
  check('all-2 の report と rows は 1', code(r2.stdout, 'all-2 の report') === '1' && code(r2.stdout, 'all-2 の rows') === '1', r2.stdout.trim());
  check('all-1 の report は 0', code(r2.stdout, 'all-1 の report') === '0', r2.stdout.trim());
  // md にない行のテストのファイルを、ファイル名を挙げて出すことを確かめるため
  check('表にない行のファイルを出す', /結合-TC-009\.e2e\.ts: テストケースの md にない行のファイル/.test(r2.stdout), r2.stdout.trim());
  check('仕分けは 1', code(r2.stdout, '仕分け') === '1', r2.stdout.trim());
  // 終了コードが 0 でなかった条件の名前を、出力の行から集め、理由の行の一覧と比べる。
  const badNames = [...r2.stdout.matchAll(/^終わりの条件 (.+): 終了コード [12]$/gm)].map((m) => m[1]);
  check('終了コード 1 の中止は、標準エラーに、0 でなかった条件の名前の一覧を持つ理由と、ユーザーが次にすることの 2 行を出す', aborts(r2) && r2.stderr.includes(`理由: 終わりの条件 ${badNames.join('、')} の終了コードが 0 でない。`) && !badNames.includes('all-1 の report') && !r2.stderr.includes(SECRET), r2.stderr);
  // expect のないテストのファイルを、静的な確かめが違反にすることを確かめるため
  check('静的な確かめは 1 で、違反の行を出す', code(r2.stdout, '静的な確かめ') === '1' && /結合-TC-002\.e2e\.ts: expect がない/.test(r2.stdout), r2.stdout.trim());
  check('秘密の値は 1 で、値を出さない', code(r2.stdout, '秘密の値') === '1' && !r2.stdout.includes(SECRET), r2.stdout.trim());
  check('試しのファイルは 1', code(r2.stdout, '試しのファイル') === '1', r2.stdout.trim());
  // 4 点の点検と判定の欄の形の違いを、行の ID と値で出すことを確かめるため
  check('4 点の点検と判定の形が違えば出す', /TC-001: 4 点の点検が「操作する人 通る」/.test(r2.stdout) && /TC-001: 判定が「3」/.test(r2.stdout), r2.stdout.trim());

  // 指摘あり(例 8: 注文の一覧と詳細。既にある利用者): secrets/users.env の利用者のパスワードと ID がテストのファイルにある。値は出さない。
  // users.env は node:util の parseEnv で読む(注記の行と引用符を外す)。この一時フォルダは git のリポジトリの外。
  const PW = 'Sentinel-PW-9f3a';
  const SHOP_ID = 'shop-admin-77';
  const USERS = `# 既にある利用者\nE2E_USER_SHOP_ID=${SHOP_ID}\nE2E_USER_SHOP_ROLE=店の管理者\nE2E_USER_SHOP_PASSWORD="${PW}" # 店の管理者\n`;
  const pw = path.join(tmp, 'pw-users');
  makeOk(pw);
  w(pw, 'secrets/users.env', USERS);
  const rp0 = run(pw, '結合');
  check('users.env の値がどこにもないときは、秘密の値が 0', code(rp0.stdout, '秘密の値') === '0', rp0.stdout.trim());
  w(pw, 'cases/結合/結合-TC-002.e2e.ts', `const p = '${PW}';\nconst u = '${SHOP_ID}';\n`);
  const rp = run(pw, '結合');
  check('users.env のパスワードと ID の漏れは、秘密の値が 1 で、ファイルの名前と種類の数を出し、値を出さない', code(rp.stdout, '秘密の値') === '1' && rp.stdout.includes('cases/結合/結合-TC-002.e2e.ts: 秘密の値が 2 種類ある') && !`${rp.stdout}${rp.stderr}`.includes(PW) && !`${rp.stdout}${rp.stderr}`.includes(SHOP_ID), `${rp.stdout}${rp.stderr}`.trim().replaceAll(PW, '<見張りの値>'));
  // 秘密の値の探し方は、setting-up-e2e-test-data の準備の検査 9 と同じ: ID が利用者の名前と同じ字のときは探さず、同じ利用者の ID と役割の字を除いてから探す。
  const own = path.join(tmp, 'pw-own');
  makeOk(own);
  w(own, 'secrets/users.env', 'E2E_USER_SHOP_ID=shop-admin-77\nE2E_USER_SHOP_ROLE=shop_keeper\nE2E_USER_SHOP_PASSWORD=keeper\n');
  w(own, 'secrets/generated.env', 'E2E_USER_E2E_ADMIN_ID=e2e-admin\nE2E_USER_E2E_ADMIN_ROLE=管理者\nE2E_USER_E2E_ADMIN_PASSWORD=Gen-Pw-4821\n');
  w(own, 'lib/roles.mjs', "export const role = 'shop_keeper';\nexport const name = 'e2e-admin';\n");
  const ro0 = run(own, '結合');
  check('秘密の値は、同じ利用者の役割の字の中のパスワードと、利用者の名前と同じ字の ID を、違反にしない', code(ro0.stdout, '秘密の値') === '0', ro0.stdout.trim());
  w(own, 'lib/roles.mjs', "export const role = 'shop_keeper';\nexport const p = 'keeper';\n");
  const ro1 = run(own, '結合');
  check('秘密の値は、同じ利用者の役割の字を除いたあとの字に出たパスワードを、違反にし、値を出さない', code(ro1.stdout, '秘密の値') === '1' && ro1.stdout.includes('lib/roles.mjs: 秘密の値が 1 種類ある') && !`${ro1.stdout}${ro1.stderr}`.includes('Gen-Pw-4821'), ro1.stdout.trim());
  // 指摘あり(例 8 の続き): users.env を読めないとき(フォルダ)は、秘密の値が 2。
  const pwBad = path.join(tmp, 'pw-bad');
  makeOk(pwBad);
  fs.mkdirSync(path.join(pwBad, 'secrets/users.env'), { recursive: true });
  const rpb2 = run(pwBad, '結合');
  check('secrets/users.env を読めないときは、秘密の値が 2', code(rpb2.stdout, '秘密の値') === '2' && rpb2.stdout.includes('secrets/users.env を読めない(EISDIR)'), rpb2.stdout.trim());
  // 指摘あり(例 8 の続き): 準備の検査 9 と同じく、lib/ と reports/ と info/ の中の値も探し、同じ <名前> が 2 つのファイルの両方にあれば、名前だけを出す。
  const wide = path.join(tmp, 'pw-wide');
  makeOk(wide);
  w(wide, 'secrets/users.env', USERS);
  w(wide, 'lib/seed.mjs', `export const p = '${PW}';\n`);
  w(wide, 'reports/準備情報.html', `<p>${SECRET}</p>\n`);
  w(wide, 'info/記録.md', `${PW}\n`);
  const rwd = run(wide, '結合');
  check('秘密の値は、lib/ と reports/ と info/ の値の漏れを出し、値を出さない', code(rwd.stdout, '秘密の値') === '1' && rwd.stdout.includes('lib/seed.mjs: 秘密の値が 1 種類ある') && rwd.stdout.includes('reports/準備情報.html: 秘密の値が 1 種類ある') && rwd.stdout.includes('info/記録.md: 秘密の値が 1 種類ある') && !rwd.stdout.includes(PW) && !rwd.stdout.includes(SECRET), rwd.stdout.trim());
  const dup = path.join(tmp, 'pw-dup');
  makeOk(dup);
  w(dup, 'secrets/users.env', user('E2E_ADMIN', 'admin-login', '管理者', PW));
  const rdp = run(dup, '結合');
  check('同じ <名前> が 2 つのファイルの両方にあると、秘密の値が 1 で、名前だけを出す', code(rdp.stdout, '秘密の値') === '1' && rdp.stdout.includes('利用者 E2E_ADMIN: secrets/users.env と secrets/generated.env の両方にある') && !rdp.stdout.includes(PW) && !rdp.stdout.includes(SECRET), rdp.stdout.trim());
  // 指摘あり(例 8 の続き): 元の md が字のまま書いたパスワード(users.env にある値)が、テストのファイルの注記と結果のファイルに写っていると、秘密の値が 1。
  // 元の md そのものは、e2e のフォルダの中にあっても(実のパスで比べて)探さない。
  const given = path.join(tmp, 'pw-given');
  makeOk(given);
  w(given, 'secrets/users.env', USERS);
  const mdIn = path.join(given, 'cases', '結合', 'テストケース-結合.json');
  // 元のテストケースの JSON の期待結果に、パスワードを字のまま書いた見本を作るため。
  fs.writeFileSync(mdIn, caseJsonTextFromMd(fs.readFileSync(path.join(`${given}-docs`, 'テストケース-結合.md'), 'utf8').replace('| 1. 「合計」が「1,200 円」と出る。 |', `| 1. 「合計」が「1,200 円」と出る。パスワードは「${PW}」。 |`)));
  fs.writeFileSync(path.join(given, 'cases/結合/テストケースの場所.json'), `${JSON.stringify({ 'テストケースの JSON': mdIn })}\n`);
  const rgv0 = run(given, '結合');
  // 失敗のときに出す出力にも、パスワードの値を出さないため。
  check('元の md が字のまま書いたパスワードは、元の md そのものでは探さず、秘密の値が 0', code(rgv0.stdout, '秘密の値') === '0', rgv0.stdout.trim().replaceAll(PW, '<見張りの値>'));
  w(given, 'cases/結合/結合-TC-001.e2e.ts', `${fs.readFileSync(path.join(given, 'cases/結合/結合-TC-001.e2e.ts'), 'utf8')}// 1. パスワードの欄に「${PW}」を入れる。\n`);
  w(given, 'cases/結合/結果-2.md', `# 結合の結果\n\n| ID | 実際の結果 |\n|---|---|\n| TC-002 | パスワード「${PW}」で入った |\n`);
  const rgv = run(given, '結合');
  check('元の md が字のまま書いたパスワードがテストの注記と結果のファイルに写っていると、秘密の値が 1 で、値を出さない', code(rgv.stdout, '秘密の値') === '1' && rgv.stdout.includes('cases/結合/結合-TC-001.e2e.ts: 秘密の値が 1 種類ある') && rgv.stdout.includes('cases/結合/結果-2.md: 秘密の値が 1 種類ある') && !rgv.stdout.includes(PW), rgv.stdout.trim().replaceAll(PW, '<見張りの値>'));

  // 正常(実行しない行。例 1: 注文の合計の、2 つのブラウザの手順。承認が空): TC-002 はテストのファイルと実行した結果を持たないが、根拠の決まった提案の行を持つ。
  const NR = 'テストケースの手順を、この e2e の道具ではそのまま行えない';
  const skip = path.join(tmp, 'skip');
  makeOk(skip);
  fs.rmSync(path.join(skip, 'cases/結合/結合-TC-002.e2e.ts'));
  fs.rmSync(path.join(skip, 'work/results/single/結合-TC-002'), { recursive: true });
  for (const out of ['work/results/all-1', 'work/results/all-2']) report(skip, out, ['TC-001']);
  w(skip, 'cases/結合/突き合わせ.md', `# 結合の突き合わせ\n\n| ID | 種類 |\n|---|---|\n| TC-001 | 一致 |\n\n${PROPOSAL}| TC-002 | だれ: 店員。 | <決める値: 1 つのブラウザで行える手順> | ${NR}(別のブラウザを 2 つ持つ機能がない) | |\n`);
  const rs = run(skip, '結合');
  check('実行しない行はファイルと実行した結果がなくても、すべて 0', rs.status === 0 && NAMES.every((n) => code(rs.stdout, n) === '0'), rs.stdout.trim());
  // 正常(実行しない行。例 3: 予約の確認の、画面の仮-番号。承認が空): 根拠が「テストケースが画面の URL を決めていない」の提案の行も、実行しない行にする。
  w(skip, 'cases/結合/突き合わせ.md', `# 結合の突き合わせ\n\n| ID | 種類 |\n|---|---|\n| TC-001 | 一致 |\n\n${PROPOSAL}| TC-002 | 画面: 予約の確認(仮-2)。 | 画面: 予約の確認(<決める値: 予約の確認の画面の URL>)。 | テストケースが画面の URL を決めていない(仮-2)。決める値がない | |\n`);
  const rsu = run(skip, '結合');
  check('画面の URL を決めていない提案を持つ行は、ファイルと実行した結果がなくても、すべて 0', rsu.status === 0 && NAMES.every((n) => code(rsu.stdout, n) === '0'), rsu.stdout.trim());
  // 正常(実行しない行。例 5: 注文の一覧の、「だれ:」の呼び名の仮-番号): 前提条件の「だれ:」の呼び名か「データ:」が仮-番号の行は、根拠が
  // 「テストケースが値を決めていない」の提案だけを持っていても、実行しない行にする。ファイルが残っていれば、rows は 1。
  const who = path.join(tmp, 'who');
  makeOk(who);
  const whoMd = at(who, '元/テストケース-結合.md');
  // 「だれ:」の呼び名を仮-番号に変え、テストケースが利用者を決めていない行を作るため。
  w(who, '元/テストケース-結合.md', fs.readFileSync(whoMd, 'utf8').replace('だれ: 店員。画面: 注文の一覧(/orders)。データ: なし。', 'だれ: 仮-1 の店員。画面: 注文の一覧(/orders)。データ: なし。'));
  w(who, 'cases/結合/突き合わせ.md', `# 結合の突き合わせ\n\n| ID | 種類 |\n|---|---|\n| TC-001 | 一致 |\n\n${PROPOSAL}| TC-002 | だれ: 仮-1 の店員。 | だれ: <決める値: 店員の所属>の店員。 | テストケースが値を決めていない(仮-1) | |\n`);
  writeResults(who);
  const rwh1 = run(who, '結合');
  // 呼び名が仮-番号の行に残るテストのファイルを、rows が違反にすることを確かめるため
  check('「だれ:」の呼び名が仮-番号の行のテストのファイルが残っていれば、rows は 1 で出す', code(rwh1.stdout, 'all-1 の rows') === '1' && /TC-002: 実行しない行\([^\n]*「だれ:」の呼び名か「データ:」が仮-番号を持つ行か、[^\n]*\)なのに、cases\/結合\/結合-TC-002\.e2e\.ts がある/.test(rwh1.stdout), rwh1.stdout.trim());
  fs.rmSync(path.join(who, 'cases/結合/結合-TC-002.e2e.ts'));
  fs.rmSync(path.join(who, 'work/results/single/結合-TC-002'), { recursive: true });
  for (const out of ['work/results/all-1', 'work/results/all-2']) report(who, out, ['TC-001']);
  const rwh = run(who, '結合');
  check('「だれ:」の呼び名が仮-番号の行は、ファイルと実行した結果がなくても、すべて 0', rwh.status === 0 && NAMES.every((n) => code(rwh.stdout, n) === '0'), rwh.stdout.trim());
  // 指摘あり(例 2: 返却の、同時に送る手順。承認が「しない」): 実行しない行のファイルが残っていれば、rows は 1。
  w(skip, 'cases/結合/突き合わせ.md', `# 結合の突き合わせ\n\n| ID | 種類 |\n|---|---|\n| TC-001 | 一致 |\n\n${PROPOSAL}| TC-001 | 1. 「注文の行」に「受付」と出る。 | 1. 2 人が同時に返却を押す。 | ${NR}(2 つのブラウザから同時に送れない) | しない |\n| TC-002 | だれ: 店員。 | <決める値: 1 つのブラウザで行える手順> | ${NR} | |\n`);
  const rs2 = run(skip, '結合');
  // 指摘あり(例 4: 会議室の予約の、承認が「する」の提案): step 2-6 で中止するはずの提案が突き合わせに残っていれば、rows は 1 で出す。
  w(skip, 'cases/結合/突き合わせ.md', `# 結合の突き合わせ\n\n| ID | 種類 |\n|---|---|\n| TC-001 | 一致 |\n\n${PROPOSAL}| TC-002 | だれ: 社員。 | <決める値: 1 つのブラウザで行える手順> | ${NR}(別のブラウザを 2 つ持つ機能がない) | する |\n`);
  const rs3 = run(skip, '結合');
  // 承認が「する」の提案が残ると、rows が出すことを確かめるため
  check('承認が「する」の提案が残っていれば、rows は 1 で出す', code(rs3.stdout, 'all-1 の rows') === '1' && /TC-002: cases\/結合\/突き合わせ\.json の表「テストケースの修正の提案」に、承認が「する」の提案がある/.test(rs3.stdout), rs3.stdout.trim());
  // 実行しない行のテストのファイルが残ると、rows が出すことを確かめるため
  check('実行しない行のテストのファイルが残っていれば、rows は 1 で出す', code(rs2.stdout, 'all-1 の rows') === '1' && /TC-001: 実行しない行\([^\n]*\)なのに、cases\/結合\/結合-TC-001\.e2e\.ts がある/.test(rs2.stdout), rs2.stdout.trim());

  // 正常(例 1: 注文の一覧と詳細): TC-001 は、どの実行でも落ちるが、仕分けの最後の行がアプリの不具合。
  const bug = path.join(tmp, 'bug');
  makeOk(bug);
  for (const out of ['work/results/all-1', 'work/results/all-2']) report(bug, out, IDS, 'failed');
  report(bug, 'work/results/single/結合-TC-001', ['TC-001'], 'failed');
  w(bug, 'cases/結合/仕分け.md', sortMd(['TC-001', 'work/results/all-1', 'コードの誤り', 'ボタンの名前の誤り', '操作する人 通った、事前データと場面 通った、手順のとおり 外れた、確かめる文 見ていない', 'なし', 'cases/結合/結合-TC-001.e2e.ts:5', 'cases/結合/結合-TC-001.e2e.ts', 'はい'], ['TC-001', 'work/results/all-1', 'アプリの不具合', '取り消した注文が一覧に残る', PASS4, '2/2', 'src/orders.ts:40', 'なし', '不要']));
  const r5 = run(bug, '結合');
  check('落ちたテストの最後の行がアプリの不具合なら、すべて 0', r5.status === 0 && NAMES.every((n) => code(r5.stdout, n) === '0'), r5.stdout.trim());

  // 正常(例 2: 図書の貸し出しと返却): TC-002 は single だけで落ち、最後の行が保留(設計書への質問)。
  // TC-001 は保留(テストケースの修正の提案)で、提案の表に同じ ID の行を持つ。
  const held = path.join(tmp, 'held');
  makeOk(held);
  report(held, 'work/results/single/結合-TC-002', ['TC-002'], 'failed');
  w(held, 'cases/結合/突き合わせ.md', `# 結合の突き合わせ\n\n| ID | 種類 |\n|---|---|\n| TC-001 | 一致 |\n\n${PROPOSAL}| TC-001 | 1. 本の状態が「棚にある」と出る。 | 1. 本の状態が「返却済み」と出る。 | docs/設計/貸し出し.md:61 | |\n`);
  w(held, 'cases/結合/仕分け.md', sortMd(['TC-002', 'work/results/single/結合-TC-002', '保留(設計書への質問)', '返却の期限の日数が設計書に書かれていない', PASS4, 'なし', 'docs/設計/貸し出し.md:30', 'なし', '不要'], ['TC-001', 'work/results/all-1', '保留(テストケースの修正の提案)', '本の状態が「棚にある」と出る', PASS4, '0/2', 'docs/設計/貸し出し.md:61', 'なし', '不要']));
  const r6 = run(held, '結合');
  check('落ちたテストの最後の行が保留で、提案の行を持てば、すべて 0', r6.status === 0, r6.stdout.trim());

  // 判定が割れたまま(例 3: 予約の確定。判定 1/2 の行が、根拠が「判定が割れたまま」の提案を持つ): すべて 0。
  w(held, 'cases/結合/突き合わせ.md', `# 結合の突き合わせ\n\n| ID | 種類 |\n|---|---|\n| TC-001 | 一致 |\n\n${PROPOSAL}| TC-001 | 1. 予約の状態が「確定」と出る。 | 1. 予約の状態が「<決める値: 確定のあとの状態の名前>」と出る。 | 判定が割れたまま(判定者 1: はい、判定者 2: いいえ、判定者 3: 数えない)。docs/設計/予約.md:40 | |\n`);
  w(held, 'cases/結合/仕分け.md', sortMd(['TC-002', 'work/results/single/結合-TC-002', '保留(設計書への質問)', '返却の期限の日数が設計書に書かれていない', PASS4, 'なし', 'docs/設計/貸し出し.md:30', 'なし', '不要'], ['TC-001', 'work/results/all-1', '保留(テストケースの修正の提案)', '予約の状態が「仮押さえ」のまま', PASS4, '1/2', '判定者 1: docs/設計/予約.md:40、判定者 2: docs/設計/予約.md:52、判定者 3: 数えない', 'なし', '不要']));
  const rt = run(held, '結合');
  check('判定が同数のまま残った行が、保留(テストケースの修正の提案)で、根拠が「判定が割れたまま」の提案を持てば、すべて 0', rt.status === 0, rt.stdout.trim());
  // 指摘あり(例 4: 会議室の予約。判定 2/4 の行が、アプリの不具合のままか、根拠の違う提案だけを持つ)。
  w(held, 'cases/結合/突き合わせ.md', `# 結合の突き合わせ\n\n| ID | 種類 |\n|---|---|\n| TC-001 | 一致 |\n\n${PROPOSAL}| TC-001 | データ: 取り消した予約が 1 件ある。 | データ: 確定した予約が 1 件ある。 | docs/設計/会議室.md:31 | |\n`);
  w(held, 'cases/結合/仕分け.md', sortMd(['TC-002', 'work/results/single/結合-TC-002', 'アプリの不具合', '取り消しの欄が出ない', PASS4, '2/4', 'docs/設計/会議室.md:20', 'なし', '不要'], ['TC-001', 'work/results/all-1', '保留(テストケースの修正の提案)', '取り消しのボタンが出ない', PASS4, '2/4', 'docs/設計/会議室.md:31', 'なし', '不要']));
  const rt2 = run(held, '結合');
  // 判定が割れたまま(例 5: 図書の返却。2 人の答えが数えない答えで、数えた答えが 1 つの 1/1): 保留で、割れたままの提案を持てば仕分けは 0、アプリの不具合なら 1。
  w(held, 'cases/結合/突き合わせ.md', `# 結合の突き合わせ\n\n| ID | 種類 |\n|---|---|\n| TC-001 | 一致 |\n\n${PROPOSAL}| TC-001 | 1. 本の状態が「返却済み」と出る。 | 1. 本の状態が「<決める値: 返却のあとの本の状態>」と出る。 | 判定が割れたまま(判定者 1: 数えない、判定者 2: 数えない、判定者 3: はい)。docs/設計/返却.md:8 | |\n`);
  w(held, 'cases/結合/仕分け.md', sortMd(['TC-002', 'work/results/single/結合-TC-002', '保留(設計書への質問)', '期限が違う', PASS4, 'なし', 'docs/設計/貸し出し.md:30', 'なし', '不要'], ['TC-001', 'work/results/all-1', '保留(テストケースの修正の提案)', '本の状態が「貸し出し中」のまま', PASS4, '1/1', '判定者 3: docs/設計/返却.md:8', 'なし', '不要']));
  const rt3 = run(held, '結合');
  check('数えた答えが 2 つより少ない行が、保留で、根拠が「判定が割れたまま」の提案を持てば、仕分けは 0', code(rt3.stdout, '仕分け') === '0', rt3.stdout.trim());
  w(held, 'cases/結合/仕分け.md', sortMd(['TC-002', 'work/results/single/結合-TC-002', '保留(設計書への質問)', '期限が違う', PASS4, 'なし', 'docs/設計/貸し出し.md:30', 'なし', '不要'], ['TC-001', 'work/results/all-1', 'アプリの不具合', '本の状態が「貸し出し中」のまま', PASS4, '1/1', '判定者 3: docs/設計/返却.md:8', 'なし', '不要']));
  const rt4 = run(held, '結合');
  // 人数が 1 の判定でアプリの不具合にした行を、違反にすることを確かめるため
  check('数えた答えが 1 つの判定で、アプリの不具合にした行は、仕分けは 1', code(rt4.stdout, '仕分け') === '1' && /TC-001: 判定が「1\/1」/.test(rt4.stdout), rt4.stdout.trim());
  // 役割か所属を決めていない行(例 6: 注文の詳細。前提条件「だれ: 店員。」で、店で画面が分かれ、1 点目が外れた): 根拠が「テストケースが役割か所属を決めていない」の提案を持てば仕分けは 0。
  const ROLEP = `${PROPOSAL}| TC-001 | だれ: 店員。 | だれ: 北店の店員。 | テストケースが役割か所属を決めていない。docs/設計/注文.md:30 | |\n`;
  w(held, 'cases/結合/突き合わせ.md', `# 結合の突き合わせ\n\n| ID | 種類 |\n|---|---|\n| TC-001 | 一致 |\n\n${ROLEP}`);
  const OUT1 = '操作する人 外れた、事前データと場面 見ていない、手順のとおり 見ていない、確かめる文 見ていない';
  w(held, 'cases/結合/仕分け.md', sortMd(['TC-002', 'work/results/single/結合-TC-002', '保留(設計書への質問)', '期限が違う', PASS4, 'なし', 'docs/設計/貸し出し.md:30', 'なし', '不要'], ['TC-001', 'work/results/all-1', '保留(テストケースの修正の提案)', '注文の詳細で「この店の注文ではありません」と出る', OUT1, 'なし', 'docs/設計/注文.md:30', 'なし', '不要']));
  const rr = run(held, '結合');
  check('1 点目が外れた保留(テストケースの修正の提案)の行が、役割か所属を決めていない提案を持てば、仕分けは 0', code(rr.stdout, '仕分け') === '0', rr.stdout.trim());
  // 指摘あり(例 7: 予約の取り消し。1 点目が外れた保留の行が、ほかの根拠の提案だけを持つ)。
  w(held, 'cases/結合/突き合わせ.md', `# 結合の突き合わせ\n\n| ID | 種類 |\n|---|---|\n| TC-001 | 一致 |\n\n${PROPOSAL}| TC-001 | 1. 予約の一覧に「取り消し」と出る。 | 1. 予約の一覧に「取り消し済み」と出る。 | docs/設計/会議室.md:31 | |\n`);
  const rr2 = run(held, '結合');
  // 保留の行に役割か所属の提案がないと、違反にすることを確かめるため
  check('1 点目が外れた保留の行が、役割か所属を決めていない提案を持たないと、仕分けは 1', code(rr2.stdout, '仕分け') === '1' && /TC-001: 分類が「保留\(テストケースの修正の提案\)」で、4 点の点検が「操作する人 外れた/.test(rr2.stdout), rr2.stdout.trim());
  // 同数の判定の行は、分類と提案の根拠が決まった形でないと違反にすることを確かめるため
  check('判定が同数のまま残った行が、アプリの不具合のままか、根拠が「判定が割れたまま」の提案を持たないと、仕分けは 1', code(rt2.stdout, '仕分け') === '1' && /TC-002: 判定が「2\/4」で同数のまま、分類が「アプリの不具合」/.test(rt2.stdout) && /TC-001: 判定が「2\/4」で同数のまま、分類が「保留\(テストケースの修正の提案\)」か、/.test(rt2.stdout), rt2.stdout.trim());

  // 指摘あり(例 2): 保留の行の 4 点の点検が外れているか「なし」で、保留(提案)の行が提案の表に同じ ID の行を持たない。
  w(held, 'cases/結合/突き合わせ.md', `# 結合の突き合わせ\n\n| ID | 種類 |\n|---|---|\n| TC-001 | 一致 |\n\n${PROPOSAL}| TC-009 | a | b | c.md:1 | |\n`);
  w(held, 'cases/結合/仕分け.md', sortMd(['TC-001', 'work/results/all-1', '保留(テストケースの修正の提案)', '返却の画面に本が出ない', '操作する人 通った、事前データと場面 外れた、手順のとおり 見ていない、確かめる文 見ていない', 'なし', 'lib/data.ts:14', 'なし', '不要'], ['TC-002', 'work/results/single/結合-TC-002', '保留(設計書への質問)', '期限が違う', 'なし', 'なし', 'docs/設計/貸し出し.md:30', 'なし', '不要']));
  const r9 = run(held, '結合');
  // 保留の行で 4 点の点検が外れか「なし」なら、違反にすることを確かめるため
  check('保留の行の 4 点の点検が外れているか「なし」なら、仕分けは 1', code(r9.stdout, '仕分け') === '1' && /TC-001: 分類が「保留\(テストケースの修正の提案\)」で、4 点の点検が「操作する人 通った、事前データと場面 外れた/.test(r9.stdout) && /TC-002: 分類が「保留\(設計書への質問\)」で、4 点の点検が「なし」/.test(r9.stdout), r9.stdout.trim());
  // 提案の表に同じ ID の行がない保留の行を、挙げることを確かめるため
  check('保留(テストケースの修正の提案)の行が提案の表に同じ ID の行を持たないと出す', /TC-001: 分類が保留\(テストケースの修正の提案\)で、cases\/結合\/突き合わせ\.json の欄「テストケースの修正の提案」にこの ID の行がない/.test(r9.stdout), r9.stdout.trim());

  // 指摘あり(例 1): 最後の行がコードの誤りのまま落ちている。保留の行の直したかが「はい」。
  w(bug, 'cases/結合/仕分け.md', sortMd(['TC-001', 'work/results/all-1', 'コードの誤り', 'ボタンの名前の誤り', '操作する人 通った、事前データと場面 通った、手順のとおり 外れた、確かめる文 見ていない', 'なし', 'cases/結合/結合-TC-001.e2e.ts:5', 'cases/結合/結合-TC-001.e2e.ts', 'はい'], ['TC-002', 'work/results/all-2', '保留(テストケースの修正の提案)', 'a', PASS4, '0/2', 'b.md:1', 'なし', 'はい']));
  const r7 = run(bug, '結合');
  // コードの誤りのまま落ちている行を、仕分けと report と rows が違反にすることを確かめるため
  check('最後の行がコードの誤りのまま落ちていると、仕分けと report は 1', code(r7.stdout, '仕分け') === '1' && code(r7.stdout, 'all-1 の report') === '1' && code(r7.stdout, 'all-1 の rows') === '1' && /TC-001: 同じ回の行の分類が「コードの誤り」のまま、work\/results\/all-1\/report\.json で落ちている/.test(r7.stdout), r7.stdout.trim());
  // 保留の行の直したかが「はい」のときに、挙げることを確かめるため
  check('保留の行の直したかが「はい」なら出す', /TC-002: 分類が「保留\(テストケースの修正の提案\)」で、直したかが「はい」/.test(r7.stdout), r7.stdout.trim());

  // 指摘あり(例 1): アプリの不具合の行で、4 点の点検が外れているか、判定のはいが多数でない。
  w(bug, 'cases/結合/仕分け.md', sortMd(['TC-001', 'work/results/all-1', 'アプリの不具合', '取り消した注文が一覧に残る', '操作する人 通った、事前データと場面 外れた、手順のとおり 通った、確かめる文 通った', '2/2', 'src/orders.ts:40', 'なし', '不要'], ['TC-002', 'work/results/all-1', 'アプリの不具合', '合計が違う', PASS4, '1/2', 'src/orders.ts:9', 'なし', '不要']));
  const r8 = run(bug, '結合');
  // 4 点を通っていない行と、はいが多数でない行のアプリの不具合を、違反にすることを確かめるため
  check('アプリの不具合の行が 4 点を通っていないか、はいが多数でないと、仕分けは 1', code(r8.stdout, '仕分け') === '1' && /TC-001: 分類がアプリの不具合で、4 点の点検が/.test(r8.stdout) && /TC-002: 分類がアプリの不具合で、[^\n]*判定が「1\/2」/.test(r8.stdout), r8.stdout.trim());

  // 指摘あり(例 3: 在庫の引き当てと決済の順): 変える前と後の確かめる文の形が違い、変えた後の文がテストのファイルになく、
  // 変える前の文が残り、番号が期待結果にない。確かめる文を変えた行の分類がアプリの不具合。
  const chg = path.join(tmp, 'chg');
  makeOk(chg);
  w(chg, 'cases/結合/結合-TC-001.e2e.ts', `import { expect } from 'e2e';\nawait app.open('/orders');\n// 期待結果 1. 「注文の行」に「受付」と出る。\n${BEFORE};\n`);
  w(chg, 'cases/結合/仕分け.md', sortMd(
    ['TC-001', 'work/results/all-1', 'コードの誤り', '引き当ての数の部品の取り方', '操作する人 通った、事前データと場面 通った、手順のとおり 通った、確かめる文 外れた', 'なし', 'cases/結合/結合-TC-001.e2e.ts:4', 'cases/結合/結合-TC-001.e2e.ts', 'はい', `期待結果 1: ${BEFORE} / 期待結果 3: x`, `期待結果 1: ${AFTER}`],
    ['TC-002', 'work/results/all-1', 'アプリの不具合', '合計が違う', PASS4, '2/2', 'src/pay.ts:9', 'なし', '不要', '期待結果 1: a', '期待結果 1: b'],
    ['TC-002', 'work/results/all-2', 'コードの誤り', '決済の待ち方', '操作する人 通った、事前データと場面 通った、手順のとおり 外れた、確かめる文 見ていない', 'なし', 'cases/結合/結合-TC-002.e2e.ts:3', 'cases/結合/結合-TC-002.e2e.ts', 'はい', 'なし', '期待結果 1: c'],
  ));
  const r10 = run(chg, '結合');
  check('変えた後の文がファイルになく、変える前の文が残ると、仕分けは 1', code(r10.stdout, '仕分け') === '1' && r10.stdout.includes(`TC-001: 変えた後の確かめる文「${AFTER}」が cases/結合/結合-TC-001.e2e.ts にない`) && r10.stdout.includes(`TC-001: 変える前の確かめる文「${BEFORE}」が cases/結合/結合-TC-001.e2e.ts に残っている`), r10.stdout.trim());
  // 確かめる文の変更の書き方の誤りを、3 通りとも挙げることを確かめるため
  check('期待結果にない番号と、コードの誤りでない行の変更と、片方が「なし」の形を出す', /TC-001: 確かめる文の「期待結果 3」が、テストケースの期待結果の番号にない/.test(r10.stdout) && /TC-002: 確かめる文を変えたのに、分類が「アプリの不具合」/.test(r10.stdout) && /TC-002: 変える前の確かめる文が「なし」、変えた後の確かめる文が「期待結果 1: c」/.test(r10.stdout), r10.stdout.trim());

  // 指摘あり(例 4: 在庫の引き当てと決済の順): 仕分けの列の並びが違い(列「ID」が 1 列目でない)、提案の表のほかの列の値が保留の ID と同じでも、
  // 列「ID」に同じ ID がなければ出す。提案の行の元の文か直す案が空なら出す。4 点目が外れた行の、変える前と後の文が「なし」なら出す。
  const col4 = path.join(tmp, 'col4');
  makeOk(col4);
  report(col4, 'work/results/all-1', IDS, 'failed');
  w(col4, 'cases/結合/突き合わせ.md', `# 結合の突き合わせ\n\n| ID | 種類 |\n|---|---|\n| TC-001 | 一致 |\n\n${PROPOSAL}| TC-209 | TC-001 | 1. 在庫が 1 減る。 | docs/在庫.md:4 | |\n| TC-208 |  | 1. 在庫が 2 減る。 | docs/在庫.md:5 | |\n`);
  w(col4, 'cases/結合/仕分け.md', `# 結合の失敗の仕分け\n\n| 落ちた実行 | ID | 分類 | 原因 | 4 点の点検 | 判定(はいの数/人数) | 根拠 | 直したファイル | 直したか | 変える前の確かめる文 | 変えた後の確かめる文 |\n|---|---|---|---|---|---|---|---|---|---|---|\n| work/results/all-1 | TC-001 | 保留(テストケースの修正の提案) | 引き当てが残る | ${PASS4} | 0/2 | docs/在庫.md:4 | なし | 不要 | なし | なし |\n| work/results/all-1 | TC-002 | コードの誤り | 引き当ての数を見出しから読んだ | 操作する人 通った、事前データと場面 通った、手順のとおり 通った、確かめる文 外れた | なし | cases/結合/結合-TC-002.e2e.ts:4 | cases/結合/結合-TC-002.e2e.ts | はい | なし | なし |\n`);
  const r12 = run(col4, '結合');
  // 提案の表を列「ID」だけで引き、ほかの列の一致を数えないことを確かめるため
  check('列「ID」で提案の表を引き、ほかの列の値に当たっても出す', /cases\/結合\/仕分け\.json: TC-001: 分類が保留\(テストケースの修正の提案\)で、cases\/結合\/突き合わせ\.json の欄「テストケースの修正の提案」にこの ID の行がない/.test(r12.stdout), r12.stdout.trim());
  // 元の文が空の提案の行を、ID を挙げて出すことを確かめるため
  check('提案の行の元の文が空なら出す', /cases\/結合\/突き合わせ\.json: 表「テストケースの修正の提案」の TC-208 の行の、元の文か直す案が空/.test(r12.stdout), r12.stdout.trim());
  // 4 点目が外れた行で文が「なし」のときに、挙げることを確かめるため
  check('4 点目が外れた行の、変える前と後の文が「なし」なら出す', /cases\/結合\/仕分け\.json: TC-002: 4 点の点検の確かめる文が「外れた」で、変える前か後の確かめる文が「なし」/.test(r12.stdout), r12.stdout.trim());

  // 指摘あり(例 5: 予約と確定): 変えた後の確かめる文が、その番号の期待結果の「」の値をすべては持たない(値を持たない形に弱めた)。
  const weak = path.join(tmp, 'weak');
  makeOk(weak);
  w(weak, 'cases/結合/結合-TC-002.e2e.ts', "import { expect } from 'e2e';\nawait app.open('/orders');\n// 期待結果 1. 「合計」が「1,200 円」と出る。\nawait expect(screen.getByLabel('合計')).toBeVisible();\n");
  w(weak, 'cases/結合/仕分け.md', sortMd(['TC-002', 'work/results/all-1', 'コードの誤り', '合計の部品の取り方', '操作する人 通った、事前データと場面 通った、手順のとおり 通った、確かめる文 外れた', 'なし', 'cases/結合/結合-TC-002.e2e.ts:4', 'cases/結合/結合-TC-002.e2e.ts', 'はい', "期待結果 1: await expect(screen.getByText('合計')).toHaveText('1,200 円')", "期待結果 1: await expect(screen.getByLabel('合計')).toBeVisible()"]));
  const r13 = run(weak, '結合');
  // 期待結果の「」の値を落とした文だけを、挙げることを確かめるため
  check('変えた後の確かめる文が、期待結果の「」の値を持たないと出す', /TC-002: 変えた後の確かめる文「await expect\(screen\.getByLabel\('合計'\)\)\.toBeVisible\(\)」が、期待結果 1 の「1,200 円」を持たない/.test(r13.stdout) && !/期待結果 1 の「合計」を持たない/.test(r13.stdout), r13.stdout.trim());

  // 指摘あり(例 6: 図書の返却): 期待結果が 2 つの番号を持つ行で、変えた後の確かめる文の 2 つ目だけが、その番号の「」の値を落とす。
  const weak2 = path.join(tmp, 'weak2');
  makeOk(weak2);
  w(weak2, '元/テストケース-結合.md', '# 結合のテストケース\n\n| ID | 前提条件 | 期待結果 |\n|---|---|---|\n| TC-001 | だれ: 店員。画面: 注文の一覧(/orders)。データ: 注文が 1 件ある。 | 1. 「注文の行」に「受付」と出る。 |\n| TC-002 | だれ: 利用者。画面: 返却の一覧(/returns)。データ: 本が 1 冊ある。 | 1. 「返却日」が出る。 2. 「延滞料」が「0 円」と出る。 |\n');
  const A1 = "await expect(screen.getByText('返却日')).toBeVisible()";
  const A2 = "await expect(screen.getByLabel('延滞料')).toBeVisible()";
  w(weak2, 'cases/結合/結合-TC-002.e2e.ts', `import { expect } from 'e2e';\nawait app.open('/returns');\n// 期待結果 1. 「返却日」が出る。\n${A1};\n// 期待結果 2. 「延滞料」が「0 円」と出る。\n${A2};\n`);
  w(weak2, 'cases/結合/仕分け.md', sortMd(['TC-002', 'work/results/all-1', 'コードの誤り', '延滞料の部品の取り方', '操作する人 通った、事前データと場面 通った、手順のとおり 通った、確かめる文 外れた', 'なし', 'cases/結合/結合-TC-002.e2e.ts:6', 'cases/結合/結合-TC-002.e2e.ts', 'はい', "期待結果 2: await expect(screen.getByText('延滞料')).toHaveText('0 円')", `期待結果 1: ${A1} / 期待結果 2: ${A2}`]));
  const r14 = run(weak2, '結合');
  // 番号が 2 つの文では、値を落とした番号だけを挙げることを確かめるため
  check('2 つの番号の変えた後の文のうち、「」の値を落とした番号だけを出す', /TC-002: 変えた後の確かめる文「await expect\(screen\.getByLabel\('延滞料'\)\)\.toBeVisible\(\)」が、期待結果 2 の「0 円」を持たない/.test(r14.stdout) && !/期待結果 1 の「返却日」を持たない/.test(r14.stdout) && !/期待結果 2 の「延滞料」を持たない/.test(r14.stdout), r14.stdout.trim());

  // 呼び出しの誤り: 工程がない。
  const r3 = run(ok);
  check('工程がないと 2', r3.status === 2 && r3.stderr.split('\n')[0].startsWith('呼び出しの誤り') && r3.stdout === '', `終了コード ${r3.status}`);
  check('引数の誤りの中止は、標準エラーに理由とユーザーが次にすることの 2 行を出す', aborts(r3), r3.stderr);

  // 読むファイルがない: all-1 の report.json と、1 ファイルずつ実行した結果。
  const miss = path.join(tmp, 'miss');
  makeOk(miss);
  fs.rmSync(path.join(miss, 'work/results/all-1'), { recursive: true });
  fs.rmSync(path.join(miss, 'work/results/single'), { recursive: true });
  fs.mkdirSync(path.join(miss, 'work/results/single'));
  const r4 = run(miss, '結合');
  const first = r4.stderr.split('\n')[0];
  check('report.json がないと 2 で、1 行目に理由', r4.status === 2 && first.includes('all-1 の report') && first.includes('work/results/all-1/report.json'), `終了コード ${r4.status}、1 行目 ${first}`);
  // 中止の理由が、条件の名前と読めなかったファイルを持つことを確かめるため
  check('終了コード 2 の中止は、理由に、0 でなかった条件の名前と、読めなかった理由を持つ', aborts(r4) && /^理由: 終わりの条件 all-1 の report、.*single の report.* の終了コードが 0 でない\(終わりの条件 all-1 の report: .*work\/results\/all-1\/report\.json/m.test(r4.stderr), r4.stderr);
  check('1 ファイルずつの結果が 0 件なら 2', code(r4.stdout, 'single の report') === '2' && code(r4.stdout, 'single の rows') === '2', r4.stdout.trim());
  check('ほかの条件は 0', code(r4.stdout, 'all-2 の report') === '0' && code(r4.stdout, '仕分け') === '0', r4.stdout.trim());

  // 読むファイルがない: 突き合わせ。
  fs.rmSync(path.join(ok, 'cases/結合/突き合わせ.json'));
  const r11 = run(ok, '結合');
  // 突き合わせの JSON がないときに、その名前を 1 行目に出すことを確かめるため
  check('突き合わせがないと、仕分けは 2', code(r11.stdout, '仕分け') === '2' && /cases\/結合\/突き合わせ\.json/.test(r11.stderr.split('\n')[0]), r11.stdout.trim());
  // 「A か B」の行(例 1: 注文の店員か店長): 1 つのファイルの役割ごとのテストがすべて合格なら rows は 0。例 2(図書の司書か館長): 館長だけが落ち、仕分けがない行は、落ちた役割の題名を出す。
  const roles = path.join(tmp, 'roles');
  makeOk(roles);
  const rolesReport = (statuses) => JSON.stringify({ run: { status: statuses.every((x) => x === 'passed') ? 'passed' : 'failed', startedAt: '2026-12-05T00:00:00Z', summary: {}, errors: [], results: [
    { kind: 'test', selected: true, file: 'cases/結合/結合-TC-001.e2e.ts', titlePath: ['結合-TC-001'], status: 'passed' },
    ...statuses.map((st, k) => ({ kind: 'test', selected: true, file: 'cases/結合/結合-TC-002.e2e.ts', titlePath: [`結合-TC-002 合計(${['司書', '館長'][k]})`], status: st })),
  ] } });
  w(roles, 'work/results/all-1/report.json', rolesReport(['passed', 'passed']));
  const r20 = run(roles, '結合');
  check('役割ごとの 2 件のテストがすべて合格なら、all-1 の rows は 0', code(r20.stdout, 'all-1 の rows') === '0', r20.stdout.trim());
  w(roles, 'work/results/all-1/report.json', rolesReport(['passed', 'failed']));
  const r21 = run(roles, '結合');
  // 落ちた役割のテストの題名を、rows が出すことを確かめるため
  check('役割ごとのテストの 1 つが落ち、仕分けのない行は、all-1 の rows を 1 にし、落ちた役割の題名を出す', code(r21.stdout, 'all-1 の rows') === '1' && /TC-002: failed\(結合-TC-002 合計\(館長\)\)/.test(r21.stdout), r21.stdout.trim());

  // 候補 A の同じ回の行(例 3: 注文の店員か店長): 原因が「役割 <役割>: 」で続く同じ ID の行のすべてがアプリの不具合か保留なら、落ちても rows を止めない。
  // 例 4(図書の司書か館長): 同じ回の行の 1 つがコードの誤りのまま残れば、rows と仕分けを止める。前の回の行(役割のない行)は同じ回に入れない。
  const round = path.join(tmp, 'round');
  makeOk(round);
  const P4 = '操作する人 通った、事前データと場面 通った、手順のとおり 通った、確かめる文 通った';
  const failTwo = JSON.stringify({ run: { status: 'failed', startedAt: '2026-12-05T00:00:00Z', summary: {}, errors: [], results: [
    { kind: 'test', selected: true, file: 'cases/結合/結合-TC-001.e2e.ts', titlePath: ['結合-TC-001'], status: 'passed' },
    { kind: 'test', selected: true, file: 'cases/結合/結合-TC-002.e2e.ts', titlePath: ['結合-TC-002 合計(店員)'], status: 'failed' },
    { kind: 'test', selected: true, file: 'cases/結合/結合-TC-002.e2e.ts', titlePath: ['結合-TC-002 合計(店長)'], status: 'failed' },
  ] } });
  w(round, 'work/results/all-1/report.json', failTwo);
  const sortWith = (a, b) => sortMd(['TC-002', 'work/results/all-1', 'コードの誤り', '前の回の原因', P4, 'なし', 'なし', 'cases/結合/結合-TC-002.e2e.ts', 'はい'], ['TC-002', 'work/results/all-1', a, '役割 店員: 合計が違う', P4, '2/2', 'src/total.ts:3', 'なし', '不要'], ['TC-002', 'work/results/all-1', b, '役割 店長: 合計が違う', P4, '2/2', 'src/total.ts:3', 'なし', '不要']);
  w(round, 'cases/結合/仕分け.md', sortWith('アプリの不具合', 'アプリの不具合'));
  const r30 = run(round, '結合');
  // 前の回の行を見ずに、同じ回の行がアプリの不具合だけなら違反にしないことを確かめるため
  check('同じ回の行のすべてがアプリの不具合なら、役割ごとのテストが落ちても all-1 の rows は 0 で、前の回のコードの誤りの行を見ない', code(r30.stdout, 'all-1 の rows') === '0' && !/TC-002: 同じ回の行の分類が/.test(r30.stdout), r30.stdout.trim());
  w(round, 'cases/結合/仕分け.md', sortWith('アプリの不具合', 'コードの誤り'));
  const r31 = run(round, '結合');
  // 同じ回にコードの誤りが 1 行でも残れば、違反にすることを確かめるため
  check('同じ回の行の 1 つがコードの誤りのまま残れば、all-1 の rows と仕分けは 1', code(r31.stdout, 'all-1 の rows') === '1' && code(r31.stdout, '仕分け') === '1' && /TC-002: 同じ回の行の分類が「コードの誤り」のまま/.test(r31.stdout), r31.stdout.trim());


  // 結果の JSON(cases/<工程>/テストケース-結果-<番号>.json): 結果の入った行の実施した環境が空なら 1、元の JSON と中身が違えば 1、ファイルがなければ 2。
  const envEmpty = path.join(tmp, 'env-empty');
  makeOk(envEmpty);
  writeResults(envEmpty, '');
  const re1 = run(envEmpty, '結合');
  // 実施した環境が空の行を、結果と ID を挙げて出すことを確かめるため
  check('結果の入った行の実施した環境が空なら、結果の JSON は 1 で、ID を出す', code(re1.stdout, '結果の JSON') === '1' && /テストケース-結果-2\.json: TC-001: 結果が 合格 なのに、実施した環境が空/.test(re1.stdout), re1.stdout.trim());
  const envBlank = path.join(tmp, 'env-blank');
  makeOk(envBlank);
  const rj = path.join(envBlank, 'cases/結合/テストケース-結果-2.json');
  const ro = JSON.parse(fs.readFileSync(rj, 'utf8'));
  ro.テストケース[0].結果 = { ...ro.テストケース[0].結果, 結果: '保留', 実際の結果: [], 判定: '', 実施日: '', 実施者: '', 実施した環境: '  ', 保留の理由: '文言が決まっていない' };
  fs.writeFileSync(rj, JSON.stringify(ro));
  const re2 = run(envBlank, '結合');
  // 実施した環境が空白だけの行も、空として出すことを確かめるため
  check('保留の行でも、実施した環境が空白だけなら出す', code(re2.stdout, '結果の JSON') === '1' && /TC-001: 結果が 保留 なのに、実施した環境が空/.test(re2.stdout), re2.stdout.trim());
  const changed = path.join(tmp, 'res-changed');
  makeOk(changed);
  const cj = path.join(changed, 'cases/結合/テストケース-結果-2.json');
  const co = JSON.parse(fs.readFileSync(cj, 'utf8'));
  co.テストケース[0].確かめること = '書き換えた';
  fs.writeFileSync(cj, JSON.stringify(co));
  const re3 = run(changed, '結合');
  // 結果の欄のほかを変えた JSON を、違反にすることを確かめるため
  check('結果の欄のほかの中身が元の JSON と違えば、結果の JSON は 1', code(re3.stdout, '結果の JSON') === '1' && /結果の欄のほかの中身が、元のテストケースの JSON と違う/.test(re3.stdout), re3.stdout.trim());
  // build-results-json.mjs と同じく、元の JSON の「テスト環境」は空で、結果入りの JSON の「テスト環境」は環境の字。通る、空にすると 1、手順を変えると 1。
  const topEnv = path.join(tmp, 'top-env');
  makeOk(topEnv);
  const re5 = run(topEnv, '結合');
  check('元の JSON の「テスト環境」が空で、結果入りの JSON の「テスト環境」が環境の字なら、結果の JSON は 0', code(re5.stdout, '結果の JSON') === '0', re5.stdout.trim());
  const topEmpty = path.join(tmp, 'top-env-empty');
  makeOk(topEmpty);
  const tj = path.join(topEmpty, 'cases/結合/テストケース-結果-2.json');
  const to = JSON.parse(fs.readFileSync(tj, 'utf8'));
  to.テスト環境 = '';
  fs.writeFileSync(tj, JSON.stringify(to));
  const re6 = run(topEmpty, '結合');
  // 最上位の欄「テスト環境」が空のときに、欄の名前を出すことを確かめるため
  check('結果入りの JSON の「テスト環境」が空なら、結果の JSON は 1', code(re6.stdout, '結果の JSON') === '1' && /テストケース-結果-2\.json: 最上位の欄「テスト環境」が空/.test(re6.stdout), re6.stdout.trim());
  const stepChanged = path.join(tmp, 'step-changed');
  makeOk(stepChanged);
  const sj = path.join(stepChanged, 'cases/結合/テストケース-結果-2.json');
  const so = JSON.parse(fs.readFileSync(sj, 'utf8'));
  so.テストケース[0].手順[0].操作 = '書き換えた操作';
  fs.writeFileSync(sj, JSON.stringify(so));
  const re7 = run(stepChanged, '結合');
  // 環境の字があっても、手順を変えた JSON は違反にすることを確かめるため
  check('結果入りの JSON の手順を変えれば、「テスト環境」が環境の字でも、結果の JSON は 1', code(re7.stdout, '結果の JSON') === '1' && /結果の欄のほかの中身が、元のテストケースの JSON と違う/.test(re7.stdout), re7.stdout.trim());
  const noRes = path.join(tmp, 'res-none');
  makeOk(noRes);
  fs.rmSync(path.join(noRes, 'cases/結合/テストケース-結果-2.json'));
  const re4 = run(noRes, '結合');
  check('結果の JSON がなければ、結果の JSON は 2', code(re4.stdout, '結果の JSON') === '2' && aborts(re4), re4.stdout.trim());
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
process.exit(failed > 0 ? 1 : 0);
