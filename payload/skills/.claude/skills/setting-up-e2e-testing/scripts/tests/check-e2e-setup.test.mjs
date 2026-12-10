#!/usr/bin/env node
// check-e2e-setup.mjs のテスト。一時ファイルは TMPDIR の下に作り、終わりに消す。
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'check-e2e-setup.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'check-test-'));
const failures = [];
const check = (name, ok, out = '') => { if (!ok) failures.push(`${name}${out ? `\n${out}` : ''}`); };
const run = (...a) => spawnSync(process.execPath, [script, tmp, ...a], { encoding: 'utf8' });
const w = (p, s) => { fs.mkdirSync(path.dirname(path.join(tmp, p)), { recursive: true }); fs.writeFileSync(path.join(tmp, p), s); };
const rm = (p) => fs.rmSync(path.join(tmp, p), { recursive: true, force: true });
const PROPOSAL = '## テストケースの修正の提案\n\n| ID | 元の文 | 直す案 | 根拠 | 承認 |\n|---|---|---|---|---|\n';
const report = (results, startedAt = '2026-12-01T00:00:00.000Z') => JSON.stringify({ run: { status: 'passed', startedAt, summary: {}, errors: [], results: results.map(([titlePath, status]) => ({ selected: true, kind: 'test', titlePath, status })) } });

// ── 準備情報.json の作り方。build-preparation-info.mjs の SCHEMA に合う最小の形(架空のアプリ「注文の店」)を作り、テストごとに必要な欄だけを変える。──
const EV = [{ source: { file: 'README.md', line: 1 } }];
const v = (value) => ({ value, evidence: EV });
const pw = (e) => `E2E_USER_${String(e).toUpperCase().replaceAll('-', '_')}_PASSWORD`;
let seq = 0;
const nid = (p) => `${p}${seq++}`;
// アカウント.accounts の行(状態は「できている」)。
const acct = (e, o = {}) => ({ id: nid('a'), name: `${e} のアカウント`, e2eName: e, kind: 'テスト専用の利用者', use: '使う', role: '店員', team: 'なし', username: `e2e-${e}`, passwordVar: pw(e), howCreated: 'e2e の seed で足す', howToAdd: '管理の API で足す', status: 'できている', evidence: EV, ...o });
// アカウント.usages の行(状態は「できている」)。
const use = (caseName, e, role, team, caseIds, o = {}) => ({ id: nid('u'), name: `${caseName}の${role}`, caseName, e2eName: e, role, team, username: `e2e-${e}`, passwordVar: pw(e), howCreated: 'e2e の seed で足す', caseIds, status: 'できている', evidence: EV, ...o });
// データ.requiredData の行(状態は「できている」)。
const need = (name, caseIds, o = {}) => ({ id: nid('d'), name, caseIds, status: 'できている', evidence: EV, ...o });
const scr = (name, url) => ({ id: nid('s'), name, url, howToReach: 'メニュー', paramSource: 'なし', opened: 'できている', evidence: EV });
const PART_KINDS = ['マウスを重ねると出る操作', '確認のダイアログ', '遅れて出る表示', '表示し終わったことの見分け方', '一覧を絞り込む操作'];
const Q0 = "SELECT name FROM sqlite_master WHERE type = 'table'";
const infoBase = () => ({
  meta: { title: '注文の店 E2E テスト準備情報', subtitle: 'テスト用の環境、アカウント、画面、データ、実行の方法', app: '注文の店', sources: ['README.md'] },
  categories: {
    環境: { shape: { shape: v('実行のたびに立てて止める'), runningUrl: v('なし') }, facts: [], processes: [] },
    ログイン: { urls: { loginUrl: v('/login'), homeUrl: v('/home') }, facts: [], elements: [] },
    アカウント: { accounts: [acct('clerk')], passwordFile: v('ない'), usages: [], facts: [] },
    画面: { language: { locale: v('ja-JP'), configSpec: v("web({ browser: 'chromium', locale: 'ja-JP' })") }, facts: [], screens: [], caseScreens: [] },
    画面の部品: { components: PART_KINDS.map((k) => ({ id: nid('c'), name: `${k}(注文の一覧)`, structure: '画面の中の部品', locator: "getByRole('button')", wait: '出るまで待つ', quirk: 'なし', evidence: EV })) },
    データ: {
      kinds: [],
      db: { kind: v('sqlite'), command: v('sqlite3 .e2e-db/test.db'), checkColumn: v('orders: note'), marker: v('E2E-土台-') },
      counting: { listQuery: v(Q0), dbFile: v('なし') },
      cleanupRows: [], dbAccess: [], states: [], requiredData: [],
    },
    アプリの前提: { premises: [] },
    テストの実行: { commands: [], rules: [], outsideSandbox: [] },
    根拠: { files: [] },
    情報の置き場所: { locations: [] },
    初回の準備: { prerequisites: [], steps: [] },
    依存と外部サービス: { deps: [] },
    既知の初期状態: { facts: [] },
    確認の方法: { checks: [], next: [] },
    つまずきやすい点: { pitfalls: [] },
    用語: { terms: [] },
  },
});
// usages と requiredData を置き、accounts を usages の e2e の名前(notCreated を持つ行を除く)の行にする。
const people = (us, ds = []) => (d) => {
  const c = d.categories;
  c.アカウント.usages = us;
  c.データ.requiredData = ds;
  c.アカウント.accounts = [...new Set(us.filter((r) => r.notCreated === undefined).map((r) => r.e2eName))].map((e) => acct(e));
};
// 準備情報.json を書き、そのパスを返す。change は、最小の形の値を変える関数(1 つか配列)。
const wi = (p, ...changes) => { const d = infoBase(); for (const f of changes.flat()) if (f) f(d); w(p, JSON.stringify(d, null, 2)); return p; };
// URL の確かめだけを、元の md(e2e のフォルダの外に置く形で、名前は工程を持たない)と準備情報.json と、tests/ ほかのフォルダのファイルを作り直して実行する。
// 工程は、元の md の 1 行目の見出し「# <工程>のテストケース」から読む。change は準備情報.json の値を変える関数(ないときは、ログインの URL が /login と /home)。
const urls = (md, change, files, stage = '結合') => {
  for (const d of ['tests', 'prep', 'services', '.e2e/try-files']) rm(d);
  w('元/URL の元.md', `# ${stage}のテストケース\n\n${md}`);
  wi('準備情報-URL.json', change);
  for (const [p, s] of Object.entries(files)) w(p, s);
  return run('urls', '元/URL の元.md', '準備情報-URL.json');
};
// e2e.config.ts を書く。passwordFile が「ない」でないときは、準備のファイルの雛形のとおり、そのパスを文字列のリテラルと process.loadEnvFile で読む(accounts が確かめる)。
const conf = (passwordFile = 'ない') => w('e2e.config.ts', [
  "import { existsSync } from 'node:fs';",
  "const envFile = new URL('.env.local', import.meta.url);",
  'if (existsSync(envFile)) process.loadEnvFile(envFile);',
  ...(passwordFile === 'ない' ? [] : [`const passwordFile = ${JSON.stringify(passwordFile)};`, 'if (!existsSync(passwordFile)) throw new Error(`パスワードのファイルがない: ${passwordFile}`);', 'process.loadEnvFile(passwordFile);']),
  'export default {};',
].join('\n'));
try {
  conf();
  // 例 1(注文の一覧と詳細): 呼び名「店員か店長」を 1 語として引いて役割ごとに 2 行を持ち、店を書かない呼び名「店員」は所属を「なし」の 1 行にする。TC-004 は前提条件が形に合わない。
  const MD1 = '| ID | 前提条件 | つながる前の行 |\n|---|---|---|\n'
    + '| TC-001 | だれ: 店員か店長。画面: 注文の一覧(/orders?status=open)。データ: 注文が 1 件ある。 | なし |\n'
    + '| TC-002 | だれ: 店員。画面: 注文の詳細(https://shop.example.test/orders/:id、仮-1)。データ: 注文が 2 件ある。 | TC-001 |\n'
    + '| TC-003 | だれ: 店員。画面: 決済(仮-2)。データ: 注文が 2 件ある。 | TC-002 |\n'
    + '| TC-004 | 注文が 1 件ある | TC-003 |\n';
  w('元/テストケース-結合.md', MD1);
  w('突き合わせ-結合.md', `# 結合の突き合わせ\n\n| ID | 種類 | つながり |\n|---|---|---|\n| TC-001 | 一致 | なし |\n| TC-002 | 値を決めていない | 合う |\n| TC-003 | 一致 | 合う |\n| TC-004 | 不一致 | 合わない |\n\n${PROPOSAL}| TC-004 | 注文が 1 件ある | だれ: 店員。画面: 注文の一覧(/orders)。データ: 注文が 1 件ある。 | docs/設計.md:120 | |\n`);
  // 例 1 の準備情報.json: 呼び名「店員か店長」は役割ごとの 2 行、呼び名「店員」は所属を「なし」の 1 行。
  const US1 = () => [
    use('店員か店長', 'shop-clerk', '店員', 'なし', ['TC-001']),
    use('店員か店長', 'manager', '店長', 'なし', ['TC-001'], { name: '店長のアカウント' }),
    use('店員', 'clerk', '店員', 'なし', ['TC-002', 'TC-003'], { name: '店員のアカウント' }),
  ];
  const DS1 = () => [need('注文が 1 件ある', ['TC-001']), need('注文が 2 件ある', ['TC-002', 'TC-003'])];
  wi('準備情報.json', people(US1(), DS1()), (d) => { d.categories.画面.screens = [scr('注文の一覧', '/orders?status=open'), scr('決済', '/orders/:id/pay')]; });
  check('table の keys と正規表現が合う', run('table', '突き合わせ-結合.md', '-', '--keys', 'ID', '元/テストケース-結合.md', '-', 'ID', 'つながり=^(合う|なし|合わない)$').status === 0);
  check('table の正規表現が合わないと 1', run('table', '突き合わせ-結合.md', '-', '種類=^一致$').status === 1);
  check('table は 0 行の提案の表を --allow-empty で受け、列を確かめる', run('table', '突き合わせ-結合.md', 'テストケースの修正の提案', '--allow-empty', 'ID=.', '元の文=.', '直す案=.', '根拠=.').status === 0);
  check('link は「合わない」と提案の行の組を合格にする', run('link', '元/テストケース-結合.md', '突き合わせ-結合.md').status === 0);
  w('突き合わせ-単体.md', `| ID | 種類 | つながり |\n|---|---|---|\n| TC-001 | 一致 | なし |\n| TC-002 | 一致 | 合う |\n| TC-003 | 一致 | 合う |\n| TC-004 | 一致 | 合わない |\n\n${PROPOSAL}`);
  const ln = run('link', '元/テストケース-結合.md', '突き合わせ-単体.md');
  check('link は提案の行のない「合わない」を出す', ln.status === 1 && /TC-004: つながりが「合わない」/.test(ln.stdout));
  // link の「割れたまま」(例 1 の続き): 判定者を足しても同数のまま残った、つながりの件(TC-002)と不具合の候補の件(TC-003)。
  const SPLIT2 = '| TC-002 | データ: 注文が 2 件ある。 | データ: <決める値: TC-001 の期待結果のあとの注文の件数>。 | 判定が割れたまま(判定者 1: 合う、判定者 2: 数えない、判定者 3: 合わない)。判定者 1: docs/設計.md:10、判定者 3: docs/設計.md:12 | |\n';
  const SPLIT3 = '| TC-003 | 1. 決済に「支払い済み」と出る。 | 1. 決済に「<決める値: 支払いのあとの状態の名前>」と出る。 | 判定が割れたまま(判定者 1: はい、判定者 2: いいえ、判定者 3: 数えない)。判定者 1: docs/設計.md:20、判定者 2: docs/設計.md:22 | |\n';
  const splitMatch = (rows) => `| ID | 種類 | 不具合の候補 | つながり |\n|---|---|---|---|\n| TC-001 | 一致 | いいえ | なし |\n| TC-002 | 一致 | いいえ | 割れたまま |\n| TC-003 | 不一致 | 割れたまま | 合う |\n| TC-004 | 不一致 | いいえ | 合わない |\n\n${PROPOSAL}| TC-004 | 注文が 1 件ある | だれ: 店員。画面: 注文の一覧(/orders)。データ: 注文が 1 件ある。 | docs/設計.md:120 | |\n${rows}`;
  w('突き合わせ-割れ.md', splitMatch(SPLIT2 + SPLIT3));
  check('link は「割れたまま」のつながりと不具合の候補が、根拠が「判定が割れたまま」の提案を持つ突き合わせを合格にする', run('link', '元/テストケース-結合.md', '突き合わせ-割れ.md').status === 0);
  check('table は列「つながり」の「割れたまま」を受ける', run('table', '突き合わせ-割れ.md', '-', 'つながり=^(合う|なし|合わない|割れたまま)$', '不具合の候補=^(はい|いいえ|割れたまま)$').status === 0);
  w('突き合わせ-割れ-抜け.md', splitMatch(SPLIT2.replace('判定が割れたまま', 'docs/設計.md:10')));
  const sp = run('link', '元/テストケース-結合.md', '突き合わせ-割れ-抜け.md');
  check('link は根拠が「判定が割れたまま」の提案のない「割れたまま」を出す', sp.status === 1 && /TC-002: つながりが「割れたまま」で/.test(sp.stdout) && /TC-003: 不具合の候補が「割れたまま」で/.test(sp.stdout), sp.stdout);

  // accounts と needs
  check('accounts は「A か B」の呼び名の役割ごとの 2 行と、所属を「なし」にした 1 行の準備情報を合格にする', run('accounts', '元/テストケース-結合.md', '準備情報.json').status === 0);
  check('needs はテストケースの md から作った呼び名と要るデータに合い、形に合わない行が提案を持つ準備情報を合格にする', run('needs', '元/テストケース-結合.md', '準備情報.json', '突き合わせ-結合.md').status === 0);
  const nd0 = run('needs', '元/テストケース-結合.md', '準備情報.json', '突き合わせ-単体.md');
  check('needs は形に合わない前提条件の行で、提案の表にその ID の行がないと出す', nd0.status === 1 && /TC-004: 前提条件が「だれ: 〜。画面: 〜。データ: 〜。」の形でなく/.test(nd0.stdout));
  w('元/テストケース-単体.md', '| ID | 前提条件 |\n|---|---|\n| BK-01 | 本が 1 冊ある |\n| BK-02 | 利用者がいる |\n');
  w('突き合わせ-図書.md', `| ID | 種類 |\n|---|---|\n\n${PROPOSAL}| BK-01 | 本が 1 冊ある | だれ: 利用者。画面: 貸し出し(/loans)。データ: 本が 1 冊ある。 | docs/x.md:1 | |\n| BK-02 | 利用者がいる | だれ: 利用者。画面: 貸し出し(/loans)。データ: なし。 | docs/x.md:2 | |\n`);
  wi('準備情報-空.json', people([], []));
  const nd1 = run('needs', '元/テストケース-単体.md', '準備情報-空.json', '突き合わせ-図書.md');
  check('needs は形に合う前提条件の行が 0 行のテストケースの md を出す', nd1.status === 1 && /テストケースの md に、前提条件が「だれ: 〜。画面: 〜。データ: 〜。」の形の行がない/.test(nd1.stdout));
  wi('準備情報-重なり.json', people([...US1(), use('店員', 'clerk', '店員', 'なし', ['TC-002'], { name: '店員の 2 つ目' })], DS1()));
  const acc = run('accounts', '元/テストケース-結合.md', '準備情報-重なり.json');
  check('accounts は 1 つの ID を持つ同じ呼び名の 2 行と、同じ e2e の名前を出す', acc.status === 1 && /TC-002: 呼び名「店員」で、欄 caseIds にこの ID を持つ行が 2 行あり/.test(acc.stdout) && /e2e の名前「clerk」/.test(acc.stdout) && !/店員か店長/.test(acc.stdout), acc.stdout);
  // accounts の役割と所属(例 1 の続き): テストベースやアプリのコードから決めた、呼び名にない役割と所属を出す。
  wi('準備情報-所属.json', people(US1().map((r) => (r.e2eName === 'clerk' ? { ...r, role: '係', team: '北店' } : r)), DS1()));
  const af = run('accounts', '元/テストケース-結合.md', '準備情報-所属.json');
  check('accounts は呼び名の中の語でない役割と所属を出す', af.status === 1 && /呼び名「店員」の行の役割「係」が、呼び名の中の語でない/.test(af.stdout) && /呼び名「店員」の行の所属「北店」が、呼び名の中の語か「なし」でない/.test(af.stdout), af.stdout);
  // accounts の役割と所属(例 3: 図書の返却): 前提条件の呼び名が所属を書く行は、その語を所属にしてよい。
  w('元/テストケース-分館.md', '| ID | 前提条件 | つながる前の行 |\n|---|---|---|\n| BK-21 | だれ: 分館の司書。画面: 返却の一覧(/returns)。データ: 本が 1 冊ある。 | なし |\n');
  wi('準備情報-分館.json', people([use('分館の司書', 'branch-librarian', '司書', '分館', ['BK-21'])]));
  check('accounts は呼び名の中の語の役割と所属を合格にする', run('accounts', '元/テストケース-分館.md', '準備情報-分館.json').status === 0);
  wi('準備情報-抜け.json', people(US1().map((r) => (r.e2eName === 'clerk' ? { ...r, caseIds: ['TC-002'] } : r)), []));
  const nd = run('needs', '元/テストケース-結合.md', '準備情報-抜け.json', '突き合わせ-結合.md');
  check('needs は使う ID の抜けと、0 行のデータ.requiredData を出す', nd.status === 1 && /呼び名\(アカウント\.usages\)「店員」の欄 caseIds が TC-002 で、テストケースの md から作った TC-002、TC-003 と違う/.test(nd.stdout) && /要るデータの条件\(データ\.requiredData\)「注文が 2 件ある」の行がない/.test(nd.stdout), nd.stdout);
  // needs は「データ:」を、括弧と鉤括弧の外の「。」で文に分ける(step 4-1 と同じ分け方)。例 2(予約と確定): 2 つの文を持つ RS-01 と、括弧の中に「。」を持つ RS-02。
  w('元/テストケース-文.md', '| ID | 前提条件 | つながる前の行 |\n|---|---|---|\n'
    + '| RS-01 | だれ: 受付係。画面: 予約の一覧(/reservations)。データ: 部屋が 1 つある。確定前の予約が 1 件ある。 | なし |\n'
    + '| RS-02 | だれ: 受付係。画面: 予約の一覧(/reservations)。データ: 「済。」の印の予約が 1 件ある。 | なし |\n');
  w('突き合わせ-文.md', `| ID | 種類 |\n|---|---|\n\n${PROPOSAL}`);
  wi('準備情報-文.json', people([use('受付係', 'clerk', '受付係', 'なし', ['RS-01', 'RS-02'])], [need('部屋が 1 つある', ['RS-01']), need('確定前の予約が 1 件ある', ['RS-01']), need('「済。」の印の予約が 1 件ある', ['RS-02'])]));
  const ns = run('needs', '元/テストケース-文.md', '準備情報-文.json', '突き合わせ-文.md');
  check('needs は「データ:」の文ごとの データ.requiredData の行を合格にする(括弧の中の「。」では分けない)', ns.status === 0, ns.stdout);
  wi('準備情報-文-1行.json', people([use('受付係', 'clerk', '受付係', 'なし', ['RS-01', 'RS-02'])], [need('部屋が 1 つある。確定前の予約が 1 件ある', ['RS-01']), need('「済。」の印の予約が 1 件ある', ['RS-02'])]));
  const ns1 = run('needs', '元/テストケース-文.md', '準備情報-文-1行.json', '突き合わせ-文.md');
  check('needs は 2 つの文を 1 行にまとめた データ.requiredData を出す', ns1.status === 1 && /要るデータの条件\(データ\.requiredData\)「部屋が 1 つある」の行がない/.test(ns1.stdout), ns1.stdout);

  // accounts の「A か B」(例 1 の続き): 役割を 1 つに選んだ準備情報を出す。
  wi('準備情報-選んだ.json', people(US1().filter((r) => r.e2eName !== 'shop-clerk'), DS1()));
  const ch = run('accounts', '元/テストケース-結合.md', '準備情報-選んだ.json');
  check('accounts は「A か B」の呼び名で、役割の 1 つだけの行を持つ準備情報を出す', ch.status === 1 && /TC-001: 呼び名「店員か店長」で、欄 role が「店長」の 1 行だけがある/.test(ch.stdout), ch.stdout);
  // accounts の「A か B」(例 2: 図書の貸し出しと返却。3 つの役割をつないだ呼び名と、2 つの役割の呼び名)。
  w('元/テストケース-図書.md', '| ID | 前提条件 | つながる前の行 |\n|---|---|---|\n'
    + '| BK-11 | だれ: 利用者か司書か館長。画面: 本の一覧(/books)。データ: 棚にある本が 1 冊ある。 | なし |\n'
    + '| BK-12 | だれ: 司書か館長。画面: 貸し出しの一覧(/loans)。データ: 貸し出し中の本が 1 冊ある。 | なし |\n');
  const LIB = () => [
    use('利用者か司書か館長', 'reader', '利用者', 'なし', ['BK-11']),
    use('利用者か司書か館長', 'librarian', '司書', 'なし', ['BK-11']),
    use('利用者か司書か館長', 'director', '館長', 'なし', ['BK-11']),
    use('司書か館長', 'librarian-loan', '司書', 'なし', ['BK-12']),
    use('司書か館長', 'director-loan', '館長', 'なし', ['BK-12']),
  ];
  wi('準備情報-図書.json', people(LIB()));
  check('accounts は 3 つと 2 つの役割をつないだ呼び名の、役割ごとの行を合格にする', run('accounts', '元/テストケース-図書.md', '準備情報-図書.json').status === 0);
  wi('準備情報-図書-違う.json', people(LIB().map((r) => (r.e2eName === 'director-loan' ? { ...r, role: '利用者' } : r.e2eName === 'director' ? { ...r, e2eName: 'librarian', role: '司書' } : r))));
  const lb = run('accounts', '元/テストケース-図書.md', '準備情報-図書-違う.json');
  check('accounts は呼び名にない役割の行と、同じ役割の 2 行と、呼び名と役割と所属の組の重なりを出す', lb.status === 1 && /BK-12: 呼び名「司書か館長」で、欄 caseIds にこの ID を持つ行が 2 行あり、欄 role を「か」でつなぐと「司書か利用者」/.test(lb.stdout) && /BK-11: 呼び名「利用者か司書か館長」で、.*「利用者か司書か司書」/.test(lb.stdout) && /呼び名と役割と所属の組「利用者か司書か館長、司書、なし」の行が 2 行以上ある/.test(lb.stdout), lb.stdout);

  // undecided: 例 1(注文の一覧と詳細)は、準備の仮-番号と、文言のない期待結果の行が、種類「値を決めていない」と提案の行を持つ。
  const UND = '| ID | 前提条件 | 準備 | 手順 | 期待結果 |\n|---|---|---|---|---|\n'
    + '| TC-011 | だれ: 店長。画面: 注文の詳細(/orders/:id)。データ: 注文が 1 件ある。 | 注文の番号: 仮-2 | 1. 「取り消す」を押す。 | 1. 「取り消し」と出る。 |\n'
    + '| TC-012 | だれ: 店長。画面: 注文の一覧(/orders)。データ: 注文が 1 件ある。 | なし | 1. 「返金」を押す。 | 1. 注文の状態の表示が変わる。 |\n';
  w('元/テストケース-値.md', UND);
  const UNDP = `${PROPOSAL}| TC-011 | 注文の番号: 仮-2 | 注文の番号: E2E-0001 | テストケースが値を決めていない(仮-2)。テストケースの節「仮に決めた点」の仮-2 | |\n| TC-012 | 1. 注文の状態の表示が変わる。 | 1. 注文の状態が「返金済み」と出る。 | テストケースが値を決めていない(期待結果 1)。docs/設計/注文.md:91 | |\n`;
  w('突き合わせ-値.md', `| ID | 種類 |\n|---|---|\n| TC-011 | 値を決めていない |\n| TC-012 | 値を決めていない、不一致 |\n\n${UNDP}`);
  check('undecided は仮-番号と文言のない期待結果の行が、種類と提案の行を持てば合格にする', run('undecided', '元/テストケース-値.md', '突き合わせ-値.md').status === 0);
  w('突き合わせ-値-埋めた.md', `| ID | 種類 |\n|---|---|\n| TC-011 | 一致 |\n| TC-012 | 値を決めていない |\n\n${PROPOSAL}| TC-012 | 1. 注文の状態の表示が変わる。 | 1. 注文の状態が「返金済み」と出る。 | docs/設計/注文.md:91 | |\n`);
  const un1 = run('undecided', '元/テストケース-値.md', '突き合わせ-値-埋めた.md');
  check('undecided は仮-番号をアプリから埋めて種類を「一致」にした行と、根拠が「テストケースが値を決めていない」で始まらない提案を出す', un1.status === 1 && /TC-011: 列「準備」に、テストケースが決めていない値か画面の URL があり、種類が「値を決めていない」を持たない/.test(un1.stdout) && /TC-011: テストケースが値を決めていない行で/.test(un1.stdout) && /TC-012: テストケースが値を決めていない行で/.test(un1.stdout), un1.stdout);
  // undecided: 例 2(予約と確定)は、手順の仮-番号を古い種類「埋める」で持ち、提案の行を持たない。
  w('元/テストケース-予約.md', '| ID | 前提条件 | 準備 | 手順 | 期待結果 |\n|---|---|---|---|---|\n| RS-11 | だれ: 受付係。画面: 予約の一覧(/reservations)。データ: 部屋が 1 つある。 | なし | 1. 日付に 仮-1 を入れる。 2. 「予約する」を押す。 | 2. 「予約しました」と出る。 |\n');
  w('突き合わせ-予約-値.md', `| ID | 種類 |\n|---|---|\n| RS-11 | 埋める |\n\n${PROPOSAL}`);
  const un2 = run('undecided', '元/テストケース-予約.md', '突き合わせ-予約-値.md');
  check('undecided は手順の仮-番号を種類「埋める」で持ち、提案の行のない行を出す', un2.status === 1 && /RS-11: 列「手順」に、テストケースが決めていない値か画面の URL があり/.test(un2.stdout) && /RS-11: テストケースが値を決めていない行で/.test(un2.stdout), un2.stdout);

  // undecided: 前提条件の「画面:」の仮-番号。例 3(注文の決済)は、画面の URL の提案を持つ行と、値の根拠の提案しか持たない行。
  w('元/テストケース-画面.md', '| ID | 前提条件 | 準備 | 手順 | 期待結果 |\n|---|---|---|---|---|\n'
    + '| TC-021 | だれ: 店長。画面: 決済(仮-4)。データ: 注文が 1 件ある。 | なし | 1. 「支払う」を押す。 | 1. 「支払い済み」と出る。 |\n'
    + '| TC-022 | だれ: 店長。画面: 返金(https://shop.example.test/refunds、仮-5)。データ: 注文が 1 件ある。 | なし | 1. 「返金する」を押す。 | 1. 「返金済み」と出る。 |\n'
    + '| TC-023 | だれ: 店長。画面: 決済(仮-4)。データ: 注文が 1 件ある。 | なし | 1. 「支払う」を押す。 | 1. 「支払い済み」と出る。 |\n');
  w('突き合わせ-画面.md', `| ID | 種類 |\n|---|---|\n| TC-021 | 値を決めていない |\n| TC-022 | 一致 |\n| TC-023 | 値を決めていない |\n\n${PROPOSAL}| TC-021 | 画面: 決済(仮-4)。 | 画面: 決済(<決める値: 決済の画面の URL>)。 | テストケースが画面の URL を決めていない(仮-4)。決める値がない | |\n| TC-023 | 画面: 決済(仮-4)。 | 画面: 決済(/orders/:id/pay)。 | テストケースが値を決めていない(仮-4)。docs/設計/決済.md:5 | |\n`);
  const us = run('undecided', '元/テストケース-画面.md', '突き合わせ-画面.md');
  check('undecided は画面の URL の提案を持つ行を合格にし、括弧の頭が URL の行を見ず、画面の URL の根拠の提案のない行を出す', us.status === 1 && !/TC-021/.test(us.stdout) && !/TC-022/.test(us.stdout) && /TC-023: 前提条件の「画面:」の URL をテストケースが決めていない行で/.test(us.stdout), us.stdout);
  // undecided: 例 4(図書の返却)は、画面の仮-番号を種類「一致」で持ち、提案の行を持たない行と、前提条件の「データ:」の仮-番号。
  w('元/テストケース-返却.md', '| ID | 前提条件 | 準備 | 手順 | 期待結果 |\n|---|---|---|---|---|\n| BK-21 | だれ: 司書。画面: 返却の一覧(仮-1)。データ: 貸し出し中の本が 仮-2 冊ある。 | なし | 1. 「返す」を押す。 | 1. 「返却済み」と出る。 |\n');
  w('突き合わせ-返却.md', `| ID | 種類 |\n|---|---|\n| BK-21 | 一致 |\n\n${PROPOSAL}`);
  const ub = run('undecided', '元/テストケース-返却.md', '突き合わせ-返却.md');
  check('undecided は画面と「データ:」の仮-番号を種類「一致」で持ち、提案のない行を、値と画面の URL の両方で出す', ub.status === 1 && /BK-21: 列「前提条件」「前提条件の「画面:」」に、テストケースが決めていない値か画面の URL があり/.test(ub.stdout) && /BK-21: テストケースが値を決めていない行で/.test(ub.stdout) && /BK-21: 前提条件の「画面:」の URL をテストケースが決めていない行で/.test(ub.stdout), ub.stdout);

  // undecided: 括弧のない画面。例 5(注文の決済)は画面の URL の提案を持つので合格、例 6(図書の返却)は種類「一致」で提案を持たないので違反。
  w('元/テストケース-括弧.md', '| ID | 前提条件 | 準備 | 手順 | 期待結果 |\n|---|---|---|---|---|\n| TC-024 | だれ: 店長。画面: 決済。データ: 注文が 1 件ある。 | なし | 1. 「支払う」を押す。 | 1. 「支払い済み」と出る。 |\n| BK-22 | だれ: 司書。画面: 返却の一覧。データ: 貸し出し中の本が 1 冊ある。 | なし | 1. 「返す」を押す。 | 1. 「返却済み」と出る。 |\n| BK-23 | だれ: 司書。画面: なし(API: 返却の API)。データ: 貸し出し中の本が 1 冊ある。 | なし | 1. 返却の API を呼ぶ。 | 1. 「返却済み」が返る。 |\n');
  w('突き合わせ-括弧.md', `| ID | 種類 |\n|---|---|\n| TC-024 | 値を決めていない |\n| BK-22 | 一致 |\n| BK-23 | 一致 |\n\n${PROPOSAL}| TC-024 | 画面: 決済。 | 画面: 決済(<決める値: 決済の画面の URL>)。 | テストケースが画面の URL を決めていない。決める値がない | |\n`);
  const ubr = run('undecided', '元/テストケース-括弧.md', '突き合わせ-括弧.md');
  // undecided: 画面の URL を決めていない行の試しのテスト。例 7(注文の決済。仮-番号の画面の TC-021 に試しがある)は違反、
  // 例 8(図書の返却。括弧のない画面の BK-22 は試しを持たず、URL を決めた画面の TC-022 だけが試しを持つ)は違反なし。
  w('.e2e/try-files/試し-TC-021.e2e.ts', "await screen.getByRole('link', '決済').tap();\n");
  w('.e2e/try-files/試し-TC-022.e2e.ts', "await app.open('/refunds');\n");
  const ut = run('undecided', '元/テストケース-画面.md', '突き合わせ-画面.md');
  check('undecided は画面の URL を決めていない行の試しのテストのファイルを出し、URL を決めた行の試しは出さない', ut.status === 1 && /TC-021: 前提条件の「画面:」の URL をテストケースが決めていない行に、試しのテストのファイル \.e2e\/try-files\/試し-TC-021\.e2e\.ts がある/.test(ut.stdout) && !/TC-022: 前提条件/.test(ut.stdout), ut.stdout);
  rm('.e2e/try-files');
  w('tests/試し-BK-22.e2e.ts', "await screen.getByRole('link', '返却').tap();\n");
  const ut2 = run('undecided', '元/テストケース-括弧.md', '突き合わせ-括弧.md');
  check('undecided は括弧のない画面の行の、tests/ の下の試しのテストのファイルも出す', /BK-22: 前提条件の「画面:」の URL をテストケースが決めていない行に、試しのテストのファイル tests\/試し-BK-22\.e2e\.ts がある/.test(ut2.stdout), ut2.stdout);
  rm('tests');
  check('undecided は括弧のない画面の行に、画面の URL の提案を求め、API だけの行は見ない', ubr.status === 1 && !/TC-024/.test(ubr.stdout) && !/BK-23/.test(ubr.stdout) && /BK-22: 列「前提条件の「画面:」」に、テストケースが決めていない値か画面の URL があり/.test(ubr.stdout) && /BK-22: 前提条件の「画面:」の URL をテストケースが決めていない行で/.test(ubr.stdout), ubr.stdout);

  // proposals: 人が <決める値: …> を書き直した直す案は、元の文が同じなら残す。例 1(在庫の引き当て)と例 2(会議室の予約)。
  w('元/テストケース-在庫.md', '# 在庫のテストケース\n\n| ID | 準備 |\n|---|---|\n| ST-04 | 引き当てる数: 仮-3 |\n');
  w('元/テストケース-会議室.md', '# 会議室のテストケース\n\n| ID | 前提条件 |\n|---|---|\n| RM-06 | だれ: 社員。画面: 予約の一覧(/rooms)。データ: 会議室が 1 つある。 |\n| RM-07 | だれ: 社員。画面: 予約の確認(仮-2)。データ: 会議室が 1 つある。 |\n');
  w('.e2e/突き合わせ-在庫.前.md', `${PROPOSAL}| ST-04 | 引き当てる数: 仮-3 | 引き当てる数: 2 | テストケースが値を決めていない(仮-3)。決める値がない | する |\n`);
  w('突き合わせ-在庫.md', `${PROPOSAL}| ST-04 | 引き当てる数: 仮-3 | 引き当てる数: 2 | テストケースが値を決めていない(仮-3)。決める値がない | する |\n`);
  check('proposals は人が書き直した直す案と承認を残した行を合格にする', run('proposals', '突き合わせ-在庫.md', '.e2e/突き合わせ-在庫.前.md', '元/テストケース-在庫.md').status === 0);
  w('突き合わせ-在庫.md', `${PROPOSAL}| ST-04 | 引き当てる数: 仮-3 | 引き当てる数: <決める値: 引き当てる在庫の数> | テストケースが値を決めていない(仮-3)。決める値がない | |\n`);
  const ph1 = run('proposals', '突き合わせ-在庫.md', '.e2e/突き合わせ-在庫.前.md', '元/テストケース-在庫.md');
  check('proposals は人が書き直した直す案を <決める値: …> に戻した行を出す', ph1.status === 1 && /ST-04: 前の突き合わせで人が書き直した直す案「引き当てる数: 2」を/.test(ph1.stdout), ph1.stdout);
  w('.e2e/突き合わせ-会議室.前.md', `${PROPOSAL}| RM-06 | だれ: 社員。 | だれ: 総務部の社員。 | テストケースが役割か所属を決めていない。決める値がない | |\n| RM-07 | 画面: 予約の確認(仮-2)。 | 画面: 予約の確認(<決める値: 予約の確認の画面の URL>)。 | テストケースが画面の URL を決めていない(仮-2)。決める値がない | |\n`);
  w('突き合わせ-会議室.md', `${PROPOSAL}| RM-06 | だれ: 社員。 | だれ: <決める値: 会議室を持つ部>の社員。 | テストケースが役割か所属を決めていない。決める値がない | |\n| RM-07 | 画面: 予約の確認(仮-2)。 | 画面: 予約の確認(<決める値: 予約の確認の画面の URL>)。 | テストケースが画面の URL を決めていない(仮-2)。決める値がない | |\n`);
  const ph2 = run('proposals', '突き合わせ-会議室.md', '.e2e/突き合わせ-会議室.前.md', '元/テストケース-会議室.md');
  check('proposals は承認が空でも、人が書き直した直す案を戻した行を出し、書き直していない行は出さない', ph2.status === 1 && /RM-06: 前の突き合わせで人が書き直した直す案「だれ: 総務部の社員。」を/.test(ph2.stdout) && !/RM-07/.test(ph2.stdout), ph2.stdout);

  // verified: 例 1 は根拠のテストがすべて合格。例 2(図書の貸し出しと返却)は、根拠のないアカウントと、落ちた群と、名前の同じ 2 行を出す。
  w('results/setup/report.json', report([[['shop-clerk でログインする'], 'passed'], [['manager でログインする'], 'passed']]));
  w('results/prep/report.json', report([[['clerk でログインする'], 'passed'],[['[準備] 結合-TC-001', '手順の最初の画面に対象のデータが出る'], 'passed'], [['[準備] 結合-TC-002', '作ったデータを読める'], 'passed'], [['[準備] 結合-TC-002', '手順の最初の画面に対象のデータが出る'], 'passed'], [['[準備] 結合-TC-003', '読む手段で対象のデータを読める'], 'passed']]));
  check('verified は行ごとの根拠のテストが合格した準備情報を合格にする', run('verified', '準備情報.json', '結合', 'results/setup/report.json', 'results/prep/report.json').status === 0);
  {
    const i = JSON.parse(fs.readFileSync(path.join(tmp, '準備情報.json'), 'utf8'));
    const unused = acct('admin', { kind: '既にある利用者', use: '使わない: パスワードのファイルが渡されていない', username: 'admin', howCreated: '既にある(README.md)', status: 'まだ' });
    i.categories.アカウント.accounts.push(unused);
    w('準備情報-使わない.json', JSON.stringify(i));
    const vu = run('verified', '準備情報-使わない.json', '結合', 'results/setup/report.json', 'results/prep/report.json');
    check('verified は、欄 use が「使わない」の行に、ログインのテストと「できている」を求めない', vu.status === 0, vu.stdout);
    i.categories.アカウント.accounts[i.categories.アカウント.accounts.length - 1] = { ...unused, use: '使う' };
    w('準備情報-使う.json', JSON.stringify(i));
    const vk = run('verified', '準備情報-使う.json', '結合', 'results/setup/report.json', 'results/prep/report.json');
    check('verified は、欄 use が「使う」の行の、状態が「まだ」を出す', vk.status === 1 && /admin: 状態が「まだ」/.test(vk.stdout), vk.stdout);
  }
  // prep と verified: 使わないアカウント(既にある店長 boss)を アカウント.usages で指す ID(TC-002)の群を求めない。例 1(注文の一覧と詳細)。
  {
    const off = (o = {}) => (d) => {
      const c = d.categories;
      c.アカウント.accounts = [acct('clerk'), acct('boss', { kind: '既にある利用者', username: 'boss', howCreated: '既にある(README.md)', use: o.use ?? '使わない: パスワードのファイルが渡されていない', status: 'まだ' })];
      c.アカウント.usages = [use('店員', 'clerk', '店員', 'なし', ['TC-001']), use('店長', 'boss', '店長', 'なし', ['TC-002'], { status: 'まだ' })];
      c.データ.requiredData = o.data ?? [need('注文が 1 件ある', ['TC-001']), need('確定した注文が 1 件ある', ['TC-002'], { status: 'まだ' })];
    };
    wi('準備情報-使わない-群.json', off());
    w('テストデータの計画-使わない.md', '| ID | 作るデータ | 消し方 |\n|---|---|---|\n| TC-001 | 注文 1 件 | 目印で消す |\n| TC-002 | 確定した注文 1 件 | 目印で消す |\n');
    w('results/prep/report-使わない.json', report([[['clerk でログインする'], 'passed'], [['[準備] 結合-TC-001', '手順の最初の画面に対象のデータが出る'], 'passed']]));
    const p0 = run('prep', 'テストデータの計画-使わない.md', '結合', 'results/prep/report-使わない.json');
    check('prep は準備情報を渡さないとき、すべての行の群を求める', p0.status === 1 && /TC-002: 「\[準備\] 結合-TC-002」のテストがない/.test(p0.stdout), p0.stdout);
    const p1 = run('prep', 'テストデータの計画-使わない.md', '結合', 'results/prep/report-使わない.json', '準備情報-使わない-群.json');
    check('prep は使わないアカウントの ID の群を求めない', p1.status === 0, p1.stdout);
    w('results/prep/report-使わない-抜け.json', report([[['clerk でログインする'], 'passed']]));
    const p2 = run('prep', 'テストデータの計画-使わない.md', '結合', 'results/prep/report-使わない-抜け.json', '準備情報-使わない-群.json');
    check('prep は使うアカウントの ID の群がないと出す', p2.status === 1 && /TC-001: 「\[準備\] 結合-TC-001」のテストがない/.test(p2.stdout) && !/TC-002/.test(p2.stdout), p2.stdout);
    wi('準備情報-使う-群.json', off({ use: '使う' }));
    const p3 = run('prep', 'テストデータの計画-使わない.md', '結合', 'results/prep/report-使わない.json', '準備情報-使う-群.json');
    check('prep は use が使うのアカウントの ID の群を求める', p3.status === 1 && /TC-002:/.test(p3.stdout), p3.stdout);
    const v1 = run('verified', '準備情報-使わない-群.json', '結合', 'results/prep/report-使わない.json', 'results/prep/report-使わない.json');
    check('verified は使わないアカウントの ID だけの要るデータの行に、状態と群を求めない', v1.status === 0, v1.stdout);
    wi('準備情報-使わない-群-2.json', off({ data: [need('注文が 1 件ある', ['TC-001', 'TC-002'])] }));
    const v2 = run('verified', '準備情報-使わない-群-2.json', '結合', 'results/prep/report-使わない.json', 'results/prep/report-使わない.json');
    check('verified は要るデータの行の使わないアカウントの ID の群を求めず、ほかの ID の群を求める', v2.status === 0, v2.stdout);
    const v3 = run('verified', '準備情報-使う-群.json', '結合', 'results/prep/report-使わない.json', 'results/prep/report-使わない.json');
    check('verified は use が使うのアカウントの ID の要るデータの行の状態を求める', v3.status === 1 && /データ\.requiredData TC-002: 状態が「まだ」/.test(v3.stdout), v3.stdout);
    // 「データ:」の利用者(アカウント.usages に行がなく、accounts の行の欄 caseIds で ID を持つ既にある店長)が use「使わない」のときも、その ID の群を求めない。
    const offByData = (d) => {
      const c = d.categories;
      c.アカウント.accounts = [acct('clerk'), acct('boss', { kind: '既にある利用者', username: 'boss', howCreated: '既にある(README.md)', use: '使わない: パスワードのファイルが渡されていない', status: 'まだ', caseIds: ['TC-002'] })];
      c.アカウント.usages = [use('店員', 'clerk', '店員', 'なし', ['TC-001', 'TC-002'])];
      c.データ.requiredData = [need('注文が 1 件ある', ['TC-001']), need('店長が確定した注文が 1 件ある', ['TC-002'], { status: 'まだ' })];
    };
    wi('準備情報-使わない-データ.json', offByData);
    const p4 = run('prep', 'テストデータの計画-使わない.md', '結合', 'results/prep/report-使わない.json', '準備情報-使わない-データ.json');
    check('prep は「データ:」の利用者が使わないとき、accounts の行の caseIds の ID の群を求めない', p4.status === 0, p4.stdout);
    const v4 = run('verified', '準備情報-使わない-データ.json', '結合', 'results/prep/report-使わない.json', 'results/prep/report-使わない.json');
    check('verified は「データ:」の利用者が使わないとき、accounts の行の caseIds の ID の要るデータの行に状態を求めない', v4.status === 0, v4.stdout);
  }
  wi('準備情報-単体.json', people([
    use('利用者', 'reader', '利用者', 'なし', ['BK-01'], { name: '利用者のアカウント' }),
    use('利用者', 'reader', '利用者', '分館', ['BK-03'], { name: '利用者のアカウント' }),
    use('司書', 'librarian', '司書', 'なし', ['BK-02'], { status: 'まだ' }),
  ], [need('棚にある本が 1 冊ある', ['BK-01'])]));
  w('results/setup/report-単体.json', report([[['利用者のアカウント でログインする'], 'passed'], [['reader でログインする'], 'passed']]));
  w('results/prep/report-単体.json', report([[['[準備] 単体-BK-01', '作ったデータを読める'], 'passed'], [['[準備] 単体-BK-01', '手順の最初の画面に対象のデータが出る'], 'failed']]));
  const vf = run('verified', '準備情報-単体.json', '単体', 'results/setup/report-単体.json', 'results/prep/report-単体.json');
  check('verified は e2e の名前が同じ 2 行と、「まだ」と、落ちた群を出す', vf.status === 1 && /アカウント\.usages reader: e2e の名前が 2 行以上にあり/.test(vf.stdout) && /librarian: 状態が「まだ」/.test(vf.stdout) && /データ\.requiredData BK-01:/.test(vf.stdout), vf.stdout);
  w('results/setup/report-名前.json', report([[['店長のアカウント でログインする'], 'passed']]));
  const vn = run('verified', '準備情報.json', '結合', 'results/setup/report-名前.json', 'results/prep/report.json');
  check('verified は欄 name の題名のテストを、e2e の名前の行の根拠にしない', vn.status === 1 && /アカウント\.usages manager: 状態が「できている」で、合格した「manager でログインする」のテストが report にない/.test(vn.stdout), vn.stdout);

  // proposals: 例 1 は初回(見出しと列の行だけの前の写し)、例 2(予約と確定)は前の写しの承認を残すか、外したか、消したか。
  const np = run('proposals', '突き合わせ-結合.md', '.e2e/突き合わせ-結合.前.md', '元/テストケース-結合.md');
  check('proposals は前の写しがないと出す', np.status === 1 && /前の突き合わせの写しがない/.test(np.stdout));
  w('.e2e/突き合わせ-結合.前.md', '# 結合の突き合わせ\n\n| ID | 種類 |\n|---|---|\n');
  const nt = run('proposals', '突き合わせ-結合.md', '.e2e/突き合わせ-結合.前.md', '元/テストケース-結合.md');
  check('proposals は提案の表を持たない前の写しを出す', nt.status === 1 && /見出し「テストケースの修正の提案」の下に/.test(nt.stdout));
  w('.e2e/突き合わせ-結合.前.md', PROPOSAL);
  check('proposals は見出しと列の行だけの前の写しで、承認が空なら合格にする', run('proposals', '突き合わせ-結合.md', '.e2e/突き合わせ-結合.前.md', '元/テストケース-結合.md').status === 0);
  w('突き合わせ-承認.md', `${PROPOSAL}| TC-004 | 注文が 1 件ある | だれ: 店員。 | docs/設計.md:120 | する |\n`);
  const pr1 = run('proposals', '突き合わせ-承認.md', '.e2e/突き合わせ-結合.前.md', '元/テストケース-結合.md');
  check('proposals は前の写しにない行の承認を出す', pr1.status === 1 && /TC-004: 承認が「する」で、前の突き合わせに ID、元の文、直す案が同じ行がない/.test(pr1.stdout));
  const RS = `${PROPOSAL}| RS-03 | データ: 確定前の予約が 1 件ある。 | データ: 確定した予約が 1 件ある。 | docs/設計/予約.md:40 | しない |\n`;
  const RS4 = '| RS-04 | 2. 「確定」と出る。 | 2. 「確定済み」と出る。 | docs/設計/予約.md:52 | する |\n';
  const MD_RS = '# 予約のテストケース\n\n| ID | 前提条件 | 手順 | 期待結果 |\n|---|---|---|---|\n| RS-03 | だれ: 受付係。画面: 予約の一覧(/reservations)。データ: 確定前の予約が 1 件ある。 | 1. 押す。 | 1. 出る。 |\n| RS-04 | だれ: 受付係。画面: 予約の一覧(/reservations)。データ: 予約が 1 件ある。 | 1. 押す。 | 2. 「確定」と出る。 |\n| RS-05 | だれ: 受付係。画面: 予約の一覧(/reservations)。データ: 予約が 1 件ある。 | 1. 押す。 | 1. 出る。 |\n';
  w('元/テストケース-予約確定.md', MD_RS);
  w('.e2e/突き合わせ-予約.前.md', `${RS}${RS4}`);
  w('突き合わせ-予約.md', `${RS}${RS4}| RS-05 | 1. 押す。 | 1. 「確定」を押す。 | docs/設計/予約.md:60 | |\n`);
  check('proposals は前の写しと同じ行の承認を合格にする', run('proposals', '突き合わせ-予約.md', '.e2e/突き合わせ-予約.前.md', '元/テストケース-予約確定.md').status === 0);
  w('突き合わせ-予約.md', `${RS.replace('データ: 確定した予約が 1 件ある。', 'データ: 確定して 1 日たった予約が 1 件ある。')}${RS4}`);
  check('proposals は直す案が変わった行に残った承認を出す', run('proposals', '突き合わせ-予約.md', '.e2e/突き合わせ-予約.前.md', '元/テストケース-予約確定.md').status === 1);
  w('突き合わせ-予約.md', `${RS.replace('データ: 確定した予約が 1 件ある。', 'データ: 確定して 1 日たった予約が 1 件ある。').replace('| しない |', '| |')}${RS4}`);
  const pr2 = run('proposals', '突き合わせ-予約.md', '.e2e/突き合わせ-予約.前.md', '元/テストケース-予約確定.md');
  check('proposals は直す案が変わって承認が空になった行を、違反にせず「承認が外れた提案」に出す', pr2.status === 0 && /承認が外れた提案: RS-03/.test(pr2.stdout));
  w('突き合わせ-予約.md', `${RS.replace('| しない |', '| |')}`);
  const pr3 = run('proposals', '突き合わせ-予約.md', '.e2e/突き合わせ-予約.前.md', '元/テストケース-予約確定.md');
  check('proposals は承認を空に戻した行と、消した行を出す', pr3.status === 1 && /RS-03: 前の突き合わせの承認「しない」の行が、承認を空か別の値にして/.test(pr3.stdout) && /RS-04: 前の突き合わせの承認「する」の行が、消されて/.test(pr3.stdout));
  // proposals: 人が designing-black-box-test-cases で元の md を直したあとの実行し直し。例 2(予約と確定)は、承認が「する」の RS-04 を元の md に入れた。
  w('元/テストケース-予約確定-直した.md', MD_RS.replace('| 2. 「確定」と出る。 |', '| 2. 「確定済み」と出る。 |'));
  w('突き合わせ-予約.md', RS);
  const pr4 = run('proposals', '突き合わせ-予約.md', '.e2e/突き合わせ-予約.前.md', '元/テストケース-予約確定-直した.md');
  check('proposals は元の md で片づいた承認の行が消えたのを、違反にせず「元の md で片づいた提案」に出す', pr4.status === 0 && /元の md で片づいた提案: RS-04/.test(pr4.stdout), pr4.stdout);
  w('突き合わせ-予約.md', `${RS}${RS4}`);
  const pr5 = run('proposals', '突き合わせ-予約.md', '.e2e/突き合わせ-予約.前.md', '元/テストケース-予約確定-直した.md');
  check('proposals は元の md で片づいた提案に承認「する」を残した行を出す', pr5.status === 1 && /RS-04: 承認が「する」で、元の文が 元\/テストケース-予約確定-直した\.md の同じ ID の行にない/.test(pr5.stdout), pr5.stdout);
  // 例 3(在庫の引き当て)は、元の md から行 ST-04 を消したので、承認「する」の行が消えてよい。
  w('元/テストケース-在庫-消した.md', '# 在庫のテストケース\n\n| ID | 準備 |\n|---|---|\n| ST-05 | 引き当てる数: 1 |\n');
  w('突き合わせ-在庫.md', PROPOSAL);
  const pr6 = run('proposals', '突き合わせ-在庫.md', '.e2e/突き合わせ-在庫.前.md', '元/テストケース-在庫-消した.md');
  check('proposals は元の md から行を消した提案を「元の md で片づいた提案」に出す', pr6.status === 0 && /元の md で片づいた提案: ST-04/.test(pr6.stdout), pr6.stdout);
  // 例 4(図書の貸し出しと返却): 元の文のパスワードの字を「<パスワードの字>」に置き換えた提案は、元の md の同じ ID の行にあるものとして扱い、承認を残す。
  const MD_PW = '# 単体のテストケース\n\n| ID | 準備 |\n|---|---|\n| BK-05 | ユーザー名: librarian01、パスワード: Lib-Pass-77。 |\n';
  const PW_ROW = '| BK-05 | ユーザー名: librarian01、パスワード: <パスワードの字>。 | ユーザー名: librarian01、パスワード: <決める値: 司書のパスワード>。 | テストケースが 1 つのアカウントに違うパスワードを書いている。BK-02 | しない |\n';
  w('元/テストケース-字の提案.md', MD_PW);
  w('.e2e/突き合わせ-字の提案.前.md', `${PROPOSAL}${PW_ROW}`);
  w('突き合わせ-字の提案.md', `${PROPOSAL}${PW_ROW}`);
  const pw1 = run('proposals', '突き合わせ-字の提案.md', '.e2e/突き合わせ-字の提案.前.md', '元/テストケース-字の提案.md');
  check('proposals は元の文の <パスワードの字> を、元の md の字に当てて、承認の行を合格にする', pw1.status === 0 && !/片づいた/.test(pw1.stdout), pw1.stdout);
  w('元/テストケース-字の提案-直した.md', MD_PW.replace('ユーザー名: librarian01', 'ユーザー名: librarian02'));
  w('突き合わせ-字の提案.md', PROPOSAL);
  const pw2 = run('proposals', '突き合わせ-字の提案.md', '.e2e/突き合わせ-字の提案.前.md', '元/テストケース-字の提案-直した.md');
  check('proposals は <パスワードの字> のほかの字が元の md と違うとき、「元の md で片づいた提案」に出す', pw2.status === 0 && /元の md で片づいた提案: BK-05/.test(pw2.stdout), pw2.stdout);

  // urls: 例 1(注文の一覧と詳細)は合格の形。
  const GUIDE_URL = (d) => { d.categories.画面.screens = [scr('決済', '/orders/:id/pay')]; };
  const ok = urls(MD1, GUIDE_URL, {
    'tests/auth.setup.e2e.ts': "await app.open('/login');\nawait app.open('/home');\n",
    'tests/結合-TC-001.e2e.ts': "import { test } from './fixtures.ts';\nimport { make } from '../prep/data.ts';\n// app.open('/orders/9') はコメントなので拾わない\ntest('結合-TC-002 の名前を持つ題名', async () => {\n  await app.open('/orders?status=open');\n  await app.open(`/orders?status=open`);\n  await clearState();\n  await app.open('/login');\n});\n",
    '.e2e/try-files/試し-TC-002.e2e.ts': "import { test } from './fixtures.ts';\nawait page.goto(`https://shop.example.test/orders/${order.id}`);\n",
    'tests/準備の確かめ-結合.e2e.ts': "describe('[準備] 結合-TC-003', () => {\n  test('読む手段で対象のデータを読める', async ({ services }) => { await services.db.countRows(); });\n});\n",
    'tests/fixtures.ts': "export const f = async ({ request }) => { await request.post('/api/orders'); };\n",
  });
  check('urls は ID ごとの始まりの画面と、clearState のあとのログインの画面と、準備の確かめの群を合格にする', ok.status === 0, ok.stdout);
  // 前提条件の「画面:」が仮-番号の行は、準備情報の画面.screens に同じ名前の画面があっても、URL を開かせない。例 1(注文の決済、仮-2)と例 2(図書の貸し出しの一覧、仮-1)。
  const tmp1 = urls(MD1, GUIDE_URL, { 'tests/結合-TC-003.e2e.ts': "await app.open('/orders/5/pay');\n" });
  check('urls は「画面:」が仮-番号の行(決済(仮-2))が、準備情報の画面.screens の URL を開くと出し、URL を決められない行として出さない', tmp1.status === 1 && tmp1.stdout.includes('tests/結合-TC-003.e2e.ts:1: /orders/5/pay(TC-003 が開いてよい URL: なし)') && !/TC-003: 画面: .* の URL を決められない/.test(tmp1.stdout), tmp1.stdout);
  // 例 1 の違反: 途中で別の行の始まりの画面、クエリ、clearState のないログイン、共有の部品、注記と文字列の目印、helper。
  const u = urls(MD1, GUIDE_URL, {
    'tests/auth.setup.e2e.ts': "await app.open('/login');\n",
    'tests/結合-TC-001.e2e.ts': "await app.open('/orders?status=open');\nawait screen.tap();\nawait app.open('/orders/7');\nawait app.open('/orders?status=closed');\n// clearState() のあとに入り直す\nconst s = 'credentials.user(';\nawait app.open('/login');\n",
    'tests/fixtures.ts': "export const f = async ({ app }) => { await app.open('/orders?status=open'); };\n",
    'prep/nav.mts': "export const go = (app, id) => app.open('/orders/' + id);\n",
    'services/pay.js': "\nawait page.goto(`/orders/${id}/pay`);\n",
    'tests/helpers/nav.ts': "// 結合-TC-001 の部品\nconst title = '結合-TC-001';\nconst ui = app; export const go = () => ui.open('/orders?status=open');\nconst o = app.open;\nawait app['goto']('/x');\n",
    'tests/準備の確かめ-結合.e2e.ts': "// describe('[準備] 結合-TC-003'\nawait app.open('/orders/5/pay');\n",
  });
  check('urls は別のテストケースの始まりの画面を途中で開くと出す', u.status === 1 && u.stdout.includes('tests/結合-TC-001.e2e.ts:3: /orders/7(TC-001 が開いてよい URL: /orders?status=open)'));
  check('urls はクエリの違う URL と、注記と文字列の中の clearState と credentials.user のあとのログインの画面を出す', u.stdout.includes('tests/結合-TC-001.e2e.ts:4: /orders?status=closed') && u.stdout.includes('tests/結合-TC-001.e2e.ts:7: /login'));
  check('urls は共有の部品(fixtures、prep/、services/)が開く呼び出しを出す', ['tests/fixtures.ts:1:', "prep/nav.mts:1: '/orders/' + id", 'services/pay.js:2: /orders/${id}/pay(テストケースの ID を持たない部品は URL を開かない)'].every((x) => u.stdout.includes(x)));
  check('urls は注記と文字列の中の目印を ID にせず、tests/ の部品の呼び出しと参照と角括弧の呼び出しを出す', ['tests/helpers/nav.ts:3:', 'tests/helpers/nav.ts:4: const o = app.open;', 'tests/helpers/nav.ts:5: /x', 'tests/準備の確かめ-結合.e2e.ts:2: /orders/5/pay(テストケースの ID を持たない'].every((x) => u.stdout.includes(x)));
  // 例 2(図書の貸し出しと返却): 拾い方と比べ方と読むファイルの違反。
  const MD2 = '| ID | 前提条件 |\n|---|---|\n| BK-01 | だれ: 利用者。画面: 図書の一覧。データ: 本が 1 冊ある。 |\n| BK-02 | だれ: 利用者。画面: なし(API: 貸し出しの API)。データ: 本が 1 冊ある。 |\n| BK-03 | だれ: 利用者。画面: 貸し出し(/loans/:id)。データ: 本が 1 冊ある。 |\n';
  const u2 = urls(MD2.replace(/BK-/g, 'TC-'), (d) => { d.categories.画面.screens = [scr('返却', '/returns')]; }, {
    'tests/結合-TC-02.e2e.ts': "await app.open('/books');\n",
    'tests/結合-TC-03.e2e.ts': [
      "const { open: go } = app;",
      "const { goto: g } = page;",
      "await app[m]('/loans/1');",
      "location.href = '/returns';",
      "window.location.assign('/admin');",
      "await page.navigate('/admin');",
      "await page.visit('/admin');",
      "await app.open('https://other.example.test/loans/3');",
      "await app.open(`/loans/${a ? '1' : '2'}`);",
      "await app.open(`/loans/${id}?x=1&y=2`);",
      "await app.open('/loans/4', { wait: true });",
      "import { x } from '../tools/x.mjs';",
      "const y = await import(name);",
      "await app.open('/loans/5');",
    ].join('\n') + '\n',
    'tests/node_modules/pkg/index.js': "location.replace('/admin');\n",
    'tests/sessions/x.mjs': "await page.goto('/admin');\n",
  });
  const has = (x) => u2.stdout.includes(x);
  check('urls は括弧のない画面の行を、URL を決められない行として出さず、API だけの行が開く URL を出す', u2.status === 1 && !/TC-01: 画面:/.test(u2.stdout) && has('tests/結合-TC-02.e2e.ts:1: /books(TC-02 が開いてよい URL: なし)'));
  // 括弧のない画面(例 2 の図書の一覧)は、準備情報の画面.screens に同じ名前の画面があっても、その URL を開かせない。
  const bare = urls(MD2.replace(/BK-/g, 'TC-'), (d) => { d.categories.画面.screens = [scr('図書の一覧', '/books')]; }, { 'tests/結合-TC-01.e2e.ts': "await app.open('/books');\n" });
  check('urls は括弧のない画面の行が、準備情報の画面.screens の URL を開くと出す', bare.status === 1 && bare.stdout.includes('tests/結合-TC-01.e2e.ts:1: /books(TC-01 が開いてよい URL: なし)'), bare.stdout);
  check('urls は名前を変えた分割代入と、添字が文字列でない呼び出しを出す', [1, 2, 3].every((n) => has(`tests/結合-TC-03.e2e.ts:${n}:`)));
  check('urls は location.href、location.assign、.navigate、.visit を拾う', [4, 5, 6, 7].every((n) => has(`tests/結合-TC-03.e2e.ts:${n}:`)));
  check('urls は違う origin、${…} の中の引用符と ? と &、第 2 引数を出す', [8, 9, 10, 11].every((n) => has(`tests/結合-TC-03.e2e.ts:${n}:`)) && !has('tests/結合-TC-03.e2e.ts:14:'));
  check('urls は 4 つのフォルダの外の import と、文字列でない import を出す', has('tests/結合-TC-03.e2e.ts:12: import ../tools/x.mjs') && has('tests/結合-TC-03.e2e.ts:13:'));
  check('urls は tests/ の下の node_modules と sessions のファイルも読む', has('tests/node_modules/pkg/index.js:1:') && has('tests/sessions/x.mjs:1:'));

  // urls: 正しい入力は違反にしない(直下の設定の型だけの import、末尾のカンマ、オブジェクトの値の open、正規表現のリテラルの中の字)。
  const fine = urls(MD1, GUIDE_URL, {
    'tests/fixtures.ts': "import { test as base } from '@e2e-dev/web';\nimport type config from '../e2e.config.ts';\nimport { newTestId, type Order } from '../prep/data.ts';\nimport fs from 'node:fs';\n",
    'tests/結合-TC-001.e2e.ts': "import type config from '../e2e.config.ts';\nawait app.open(\n  '/orders?status=open',\n);\nawait expect(screen.getByRole('dialog', { open: true })).toBeVisible();\nconst re = /app.open('\\/admin')/;\nconst q = `${config.name}`;\n",
  });
  check('urls は直下の設定の型だけの import、末尾のカンマ、{ open: true }、正規表現のリテラルの中の字を違反にしない', fine.status === 0, fine.stdout);

  // urls: 雛形のとおりに作った e2e のフォルダは、準備の検査 11 を通る。例 1(注文の一覧と詳細。DB のサービスとアカウントを作る確かめ)。
  const PREP_DATA = "import { randomBytes } from 'node:crypto';\nexport type Conn = { url: string };\nexport type Order = { id: string };\nexport function newTestId(slug: string): string {\n  return `${slug}-${randomBytes(3).toString('hex')}`;\n}\nexport async function createOrder(conn: Conn, id: string): Promise<Order> { return { id }; }\nexport async function readOrder(conn: Conn, id: string) { return null; }\nexport async function removeOrder(conn: Conn, id: string): Promise<Record<string, number>> { return {}; }\nexport async function listTables(conn: Conn): Promise<string[]> { return []; }\nexport async function countRows(conn: Conn, tables: string[]): Promise<Record<string, number>> { return {}; }\nexport async function removeLoginRows(conn: Conn): Promise<Record<string, number>> { return {}; }\n";
  const SERVICE = "// テスト用の環境の DB を立てて止める。\nimport { defineService } from 'e2e';\nimport { countRows, createOrder, listTables, readOrder, removeLoginRows, removeOrder, type Conn } from '../prep/data.ts';\nimport { shared } from './state.ts';\nexport const db = defineService({\n  startupTimeout: 240_000,\n  async *start({ signal }) {\n    const conn: Conn = { url: 'http://127.0.0.1:54329' };\n    shared.conn = conn;\n    const startedAt = new Date().toISOString();\n    const tables = await listTables(conn);\n    const before = await countRows(conn, tables);\n    yield {\n      url: conn.url,\n      createOrder: (id: string) => createOrder(conn, id),\n      readOrder: (id: string) => readOrder(conn, id),\n      removeOrder: (id: string) => removeOrder(conn, id),\n      countRows: () => countRows(conn, tables),\n    };\n    await removeLoginRows(conn);\n  },\n});\n";
  const STATE = "import type { Conn } from '../prep/data.ts';\nexport const shared: { conn?: Conn } = {};\n";
  const FIXTURES = "// テストデータの fixture。\nimport { test as base } from '@e2e-dev/web';\nimport type config from '../e2e.config.ts';\nimport { newTestId, type Order } from '../prep/data.ts';\n\nexport const test = base.extend<{ oneOrder: Order }, {}, typeof config>({\n  /** 注文が 1 件ある。 */\n  oneOrder: async ({ services }, use) => {\n    const id = newTestId('結合-TC-001');\n    const data = await services.db.createOrder(id);\n    try {\n      await use(data);\n    } finally {\n      await services.db.removeOrder(id);\n    }\n  },\n});\n";
  const AUTH = "import { test } from '@e2e-dev/web';\nimport { credentials, expect } from 'e2e';\ntest.setup('manager でログインする', { sessions: ['manager'] }, async ({ app, screen, session }) => {\n  const user = credentials.user('manager');\n  await app.open('/login');\n  await screen.getByLabel('ユーザー名').fill(user.username);\n  await session.save('manager');\n});\ntest('店長のアカウント のログインの状態を戻すと最初の画面が出る', { session: 'manager' }, async ({ app, screen }) => {\n  await app.open('/home');\n});\n";
  const PREPCHECK = "// テストデータの計画の行ごとに、fixture でデータを作って消し、前とあとの件数が同じかを確かめる。\nimport { describe, expect } from 'e2e';\nimport { credentials } from 'e2e';\nimport { test } from './fixtures.ts';\n\ndescribe('[準備] 結合-TC-001', { tags: ['prep'] }, () => {\n  let before: Record<string, number> = {};\n  test.beforeAll(async ({ services }) => {\n    before = await services.db.countRows();\n  });\n  test('作ったデータを読める', { session: 'manager' }, async ({ services, oneOrder }) => {\n    expect(await services.db.readOrder(oneOrder.id)).toBeTruthy();\n  });\n  test('手順の最初の画面に対象のデータが出る', { session: 'manager' }, async ({ app, screen, oneOrder }) => {\n    await app.open('/orders?status=open');\n    await expect(screen.getByText(oneOrder.id)).toBeVisible();\n  });\n  test.afterAll(async ({ services }) => {\n    expect(await services.db.countRows()).toEqual(before);\n  });\n});\n\ndescribe('[準備] 結合-TC-003', { tags: ['prep'] }, () => {\n  test('読む手段で対象のデータを読める', { session: 'clerk-s' }, async ({ services }) => {\n    expect(await services.db.countRows()).toBeTruthy();\n  });\n  test('new-clerk でログインする', async ({ app, screen }) => {\n    const user = credentials.user('new-clerk');\n    await app.open('/login');\n    await screen.getByLabel('ユーザー名').fill(user.username);\n  });\n});\n";
  const TRY = "// 試し-TC-001: 注文の一覧を開くと、注文が出る\n// 突き合わせ: 種類 一致、扱い 期待結果のまま書く。根拠: src/pages/Orders.tsx:12\nimport { expect } from 'e2e';\nimport { test } from './fixtures.ts';\n\ntest('試し 結合-TC-001 注文の一覧を開くと、注文が出る', { tags: ['try'], session: 'manager' }, async ({ app, screen, oneOrder }) => {\n  // 前提条件の画面を開く。\n  await app.open('/orders?status=open');\n  // 1. 「注文」を押す。\n  await screen.getByRole('button', '注文').tap();\n  // 期待結果 1. 注文が出る。\n  await expect(screen.getByText(oneOrder.id)).toBeVisible();\n});\n";
  const t1 = urls(MD1, GUIDE_URL, {
    'prep/data.ts': PREP_DATA, 'services/db.ts': SERVICE, 'services/state.ts': STATE, 'tests/fixtures.ts': FIXTURES,
    'tests/auth.setup.e2e.ts': AUTH, 'tests/準備の確かめ-結合.e2e.ts': PREPCHECK, '.e2e/try-files/試し-TC-001.e2e.ts': TRY,
    'tests/結合-TC-002.e2e.ts': "import { expect } from 'e2e';\nimport { test } from './fixtures.ts';\ntest('結合-TC-002', { session: 'clerk-n' }, async ({ app, screen }) => {\n  await app.open('https://shop.example.test/orders/12');\n  await clearState();\n  await app.open('/login');\n});\n",
  });
  check('urls は雛形のとおりに作った e2e のフォルダ(例 1)を合格にする', t1.status === 0, t1.stdout);
  // 例 2(図書の貸し出しと返却。DB のサービスがなく、件数を数えるだけのサービスと、積み重ねた fixture と、API だけの行を持つ)。
  const MD3 = '| ID | 前提条件 |\n|---|---|\n| BK-01 | だれ: 利用者。画面: 貸し出しの一覧(仮-1)。データ: 本が 1 冊ある。 |\n| BK-02 | だれ: 利用者。画面: なし(API: 貸し出しの API)。データ: 本が 1 冊ある。 |\n| BK-03 | だれ: 司書。画面: 返却(https://lib.example.test/returns?shelf=a、仮-2)。データ: 貸し出し中の本が 1 冊ある。 |\n';
  const t2 = urls(MD3, (d) => { d.categories.画面.screens = [scr('貸し出しの一覧', '/loans')]; }, {
    'prep/data.ts': PREP_DATA.replace(/Order/g, 'Book'),
    'services/seed.ts': "import { defineService } from 'e2e';\nimport { countRows, listTables, type Conn } from '../prep/data.ts';\nexport const seed = defineService({\n  async *start() {\n    const conn: Conn = { url: 'file:.e2e-db/test.db' };\n    const tables = await listTables(conn);\n    yield { countRows: () => countRows(conn, tables) };\n  },\n});\n",
    'tests/fixtures.ts': "import { test as base } from '@e2e-dev/web';\nimport type config from '../e2e.config.ts';\nimport { newTestId, type Book } from '../prep/data.ts';\nexport const test = base.extend<{ oneBook: Book; lentBook: Book }, {}, typeof config>({\n  oneBook: async ({ services }, use) => { await use({ id: newTestId('単体-BK-01') }); },\n  lentBook: async ({ oneBook, request }, use) => { await request.post('/api/loans', { data: { id: oneBook.id } }); await use(oneBook); },\n});\n",
    'tests/準備の確かめ-単体.e2e.ts': "import { describe, expect } from 'e2e';\nimport { test } from './fixtures.ts';\ndescribe('[準備] 単体-BK-02', { tags: ['prep'] }, () => {\n  test('読む手段で対象のデータを読める', async ({ services, oneBook }) => {\n    expect(await services.seed.countRows()).toBeTruthy();\n  });\n});\ndescribe(\"[準備] 単体-BK-03\", { tags: ['prep'] }, () => {\n  test('手順の最初の画面に対象のデータが出る', { session: 'librarian' }, async ({ app, lentBook }) => {\n    await app.open('/returns?shelf=a');\n  });\n});\n",
    '.e2e/try-files/試し-BK-01.e2e.ts': TRY.replace(/結合-TC-001/g, '単体-BK-01').replace(/TC-001/g, 'BK-01').replace("  // 前提条件の画面を開く。\n  await app.open('/orders?status=open');\n", "  // 前提条件の画面は仮-1 で、テストケースが URL を決めていないので開かない。\n").replace(/oneOrder/g, 'oneBook'),
    '.e2e/try-files/試し-BK-03.e2e.ts': "import { test } from './fixtures.ts';\ntest('試し 単体-BK-03', async ({ app }) => {\n  await app.open('https://lib.example.test/returns?shelf=a');\n});\n",
  }, '単体');
  check('urls は雛形のとおりに作った e2e のフォルダ(例 2)を合格にする', t2.status === 0, t2.stdout);
  const tmp2 = urls(MD3, (d) => { d.categories.画面.screens = [scr('貸し出しの一覧', '/loans')]; }, { '.e2e/try-files/試し-BK-01.e2e.ts': "await app.open('/loans');\n" }, '単体');
  check('urls は「画面:」が仮-番号の行(貸し出しの一覧(仮-1))の試しのファイルが、準備情報の画面.screens の URL を開くと出す', tmp2.status === 1 && tmp2.stdout.includes('.e2e/try-files/試し-BK-01.e2e.ts:1: /loans(BK-01 が開いてよい URL: なし)'), tmp2.stdout);

  // urls: 言い換えの違反。例 1(注文の一覧と詳細)は、文字列とテンプレートと正規表現で隠す書き方と、画面を差し替える呼び出し。
  const p1 = urls(MD1, GUIDE_URL, {
    'tests/結合-TC-001.e2e.ts': [
      "const t = `${await app.open('/admin')}`;",
      "const r = /'/; await app.open('/admin2');",
      "await app['go' + 'to']('/admin');",
      "const f = page.goto;",
      "history.pushState({}, '', '/admin');",
      "location.pathname = '/admin';",
      "window['location'] = '/admin';",
      "globalThis.location = '/admin';",
      "const { location } = window;",
      "await page.evaluate(\"location.href = '/admin'\");",
      "await page.addInitScript('window.open(1)');",
      "await page.setContent('<p>注文</p>');",
      "await page.route('**/orders', (r) => r.fulfill({}));",
      "await page.evaluate(() => document.title);",
    ].join('\n') + '\n',
  });
  check('urls は ${…} の中と、正規表現のリテラルのあとの呼び出しと、組み立てた添字と、goto の参照を出す', p1.status === 1 && [1, 2, 3, 4].every((n) => p1.stdout.includes(`tests/結合-TC-001.e2e.ts:${n}:`)));
  check('urls は history と、location を左辺に持つ代入と、location の分割代入を出す', [5, 6, 7, 8, 9].every((n) => p1.stdout.includes(`tests/結合-TC-001.e2e.ts:${n}:`)));
  check('urls は字で画面を動かす evaluate と addInitScript と、setContent と route を出し、字を持たない evaluate を出さない', [10, 11, 12, 13].every((n) => p1.stdout.includes(`tests/結合-TC-001.e2e.ts:${n}:`)) && !p1.stdout.includes('tests/結合-TC-001.e2e.ts:14:'));
  // 例 2(図書の貸し出しと返却): 置き場の違うテストの名前のファイルと、テストのファイルの import と、読めないパスの import。
  const p2 = urls(MD3, (d) => { d.categories.画面.screens = [scr('貸し出しの一覧', '/loans')]; }, {
    'prep/単体-BK-01.e2e.ts': "await app.open('/loans');\n",
    'tests/sub/単体-BK-01.e2e.ts': "await app.open('/loans');\n",
    'tests/helpers/run.ts': "import './../単体-BK-01.e2e.ts';\nimport x from '/tmp/x.mjs';\nimport y from '#internal/y';\nimport { createRequire } from 'node:module';\nconst req = createRequire(import.meta.url);\nimport z from 'file:///tmp/z.mjs';\n",
    'tests/単体-BK-03.e2e.ts': "await app.open('https://lib.example.test/returns?shelf=a');\n",
  }, '単体');
  const h2 = (x) => p2.stdout.includes(x);
  check('urls は tests/ の直下でないテストの名前のファイルを、共有の部品として出す', p2.status === 1 && h2('prep/単体-BK-01.e2e.ts:1: /loans(テストケースの ID を持たない') && h2('tests/sub/単体-BK-01.e2e.ts:1: /loans(テストケースの ID を持たない') && !h2('tests/単体-BK-03.e2e.ts:1:'));
  check('urls はテストのファイルの import と、絶対のパスと # と file: の import と、createRequire を出す', [1, 2, 3, 5, 6].every((n) => h2(`tests/helpers/run.ts:${n}:`)) && h2('(テストのファイルを部品として読まない)'));
  // 確認の方法(レビュー 2 の 1): e2e のフォルダの直下のファイルと、node: と e2e と @e2e-dev/web のほかのパッケージを読むテストを、違反にする。
  // 例 1(注文の一覧と詳細): 直下の nav.ts で別の画面を開く。例 2(図書の貸し出しと返却): 直下の設定を型でなく読み、ほかのパッケージを読む。
  w('nav.ts', "export const go = (app) => app.open('/admin');\n");
  const r1 = urls(MD1, GUIDE_URL, { 'tests/結合-TC-001.e2e.ts': "import { go } from '../nav.ts';\nawait app.open('/orders?status=open');\nawait go(app);\n" });
  check('urls は直下の nav.ts を読むテストを出す', r1.status === 1 && r1.stdout.includes('tests/結合-TC-001.e2e.ts:1: import ../nav.ts(e2e のフォルダの直下は、e2e.config.ts の型だけを import type で読む)'), r1.stdout);
  rm('nav.ts');
  const r2 = urls(MD3, null, {
    'tests/単体-BK-03.e2e.ts': "import config from '../e2e.config.ts';\nimport { go } from 'nav-helper';\nimport { x } from '@scope/nav';\nimport fs from 'node:fs';\nimport { expect } from 'e2e';\nimport { web } from '@e2e-dev/web/engine';\n",
  }, '単体');
  check('urls は直下の設定を型でなく読む import と、ほかのパッケージの import を出し、node: と e2e と @e2e-dev/web を出さない', r2.status === 1 && [1, 2, 3].every((n) => r2.stdout.includes(`tests/単体-BK-03.e2e.ts:${n}:`)) && ![4, 5, 6].some((n) => r2.stdout.includes(`tests/単体-BK-03.e2e.ts:${n}:`)), r2.stdout);
  // 確認の方法(レビュー 2 の 2): auth.setup の最初に途中の画面を開く形を違反にし、ログインの画面は準備情報から取る。
  // 例 1(注文の一覧と詳細): auth.setup が決済の画面を最初に開き、テストが clearState のあとにその画面を開く。例 2(図書の貸し出しと返却): 準備情報のログインの画面が /signin。
  const a1 = urls(MD1, GUIDE_URL, {
    'tests/auth.setup.e2e.ts': "await app.open('/orders/5/pay');\nawait app.open('/login');\nawait app.open('/home');\n",
    'tests/結合-TC-001.e2e.ts': "await app.open('/orders?status=open');\nawait clearState();\nawait app.open('/orders/5/pay');\n",
  });
  check('urls は auth.setup が最初に開く途中の画面を出し、clearState のあとにその画面を開くテストも出す', a1.status === 1 && a1.stdout.includes('tests/auth.setup.e2e.ts:1: /orders/5/pay(auth.setup が開いてよい URL: /login、/home)') && a1.stdout.includes('tests/結合-TC-001.e2e.ts:3: /orders/5/pay') && !a1.stdout.includes('auth.setup.e2e.ts:2:') && !a1.stdout.includes('auth.setup.e2e.ts:3:'), a1.stdout);
  const LIB_LOGIN = (d) => { d.categories.ログイン.urls = { loginUrl: v('/signin'), homeUrl: v('/books') }; };
  const a2 = urls(MD3, LIB_LOGIN, {
    'tests/auth.setup.e2e.ts': "await page.goto('/signin');\nawait page.goto('/loans');\nawait page.goto('/books');\n",
    'tests/単体-BK-03.e2e.ts': "await app.open('https://lib.example.test/returns?shelf=a');\nawait credentials.user('librarian');\nawait app.open('/signin');\n",
  }, '単体');
  check('urls は準備情報のログインの画面(/signin)を、auth.setup とテストの入り直しに許し、auth.setup が開く途中の画面を出す', a2.status === 1 && a2.stdout.includes('tests/auth.setup.e2e.ts:2: /loans(auth.setup が開いてよい URL: /signin、/books)') && !/単体-BK-03/.test(a2.stdout), a2.stdout);
  const a3 = urls(MD1, (d) => { d.categories.ログイン.urls = {}; }, { 'tests/結合-TC-001.e2e.ts': "await app.open('/orders?status=open');\n" });
  check('urls は準備情報のログイン.urls の URL の欄の抜けを出す', a3.status === 1 && a3.stdout.includes('準備情報.json に、ログイン.urls.loginUrl の値がない') && a3.stdout.includes('準備情報.json に、ログイン.urls.homeUrl の値がない'), a3.stdout);
  // 確認の方法(レビュー 2 の 3): データの項目の名前の open と location、URL を開かない部品の関数、環境変数の頭を付けた URL は、違反にしない。
  // 例 1(注文の一覧と詳細): テストのファイルに 5 つの書き方。例 2(図書の貸し出しと返却): prep/ のファイルの DB を開く部品と、試しのファイルの、受付の場所の変数。
  const n1 = urls(MD1, GUIDE_URL, {
    'tests/結合-TC-001.e2e.ts': [
      "import fs from 'node:fs/promises';",
      "const isClosed = !order.open;",
      "const { open: isOpen } = order;",
      "const location = '受付';",
      "await services.account.open(order.id);",
      "const h = await fs.open(path, 'r');",
      "await app.open(process.env.E2E_BASE_URL + '/orders?status=open');",
      "await app.open(`${process.env.E2E_BASE_URL}/orders?status=open`);",
    ].join('\n') + '\n',
  });
  check('urls は order.open、{ open: isOpen }、const location、services.account.open、fs.open、環境変数の頭を付けた URL を違反にしない', n1.status === 0, n1.stdout);
  const n2 = urls(MD3, null, {
    'prep/db.ts': "export async function open(o: { filename: string }) { return o; }\n",
    'prep/data.ts': "import { open } from './db.ts';\nexport async function readBook(id: string) { const db = await open({ filename: '.e2e-db/test.db' }); return db; }\n",
    '.e2e/try-files/試し-BK-03.e2e.ts': "let location = '返却の受付';\nlocation = '貸し出しの受付';\nconst shelf = book.location.replace('棚', '');\nawait app.open(`${process.env.E2E_BASE_URL}/returns?shelf=a`);\n",
  }, '単体');
  check('urls はファイルの DB を開く部品の open({...}) と、本の場所の location と、ローカルの変数の location を違反にしない', n2.status === 0, n2.stdout);
  const n3 = urls(MD1, GUIDE_URL, { 'tests/結合-TC-001.e2e.ts': "await app.open(process.env.E2E_BASE_URL + '/admin');\nconst ui = page; await ui.goto('/admin');\nawait (await context.newPage()).goto('/admin');\n" });
  check('urls は環境変数の頭を外したパスで照らし、画面の受け手を別の名前で受けた呼び出しと、呼び出しの結果を受け手にする呼び出しを出す', n3.status === 1 && n3.stdout.includes('tests/結合-TC-001.e2e.ts:1: /admin') && n3.stdout.includes('tests/結合-TC-001.e2e.ts:2: /admin') && n3.stdout.includes('tests/結合-TC-001.e2e.ts:3: /admin'), n3.stdout);
  // 受け手の名前をリテラルでない値で宣言し直した形は、画面の受け手のままとする。例 1(注文の一覧と詳細): 新しいページを page で受ける。例 2(図書の貸し出しと返却): 起動した画面を app で受ける。
  const s1 = urls(MD1, GUIDE_URL, { 'tests/結合-TC-001.e2e.ts': "const page = await context.newPage();\nawait page.goto('/admin');\n" });
  check('urls は const page = await context.newPage() のあとの page.goto を出す', s1.status === 1 && s1.stdout.includes('tests/結合-TC-001.e2e.ts:2: /admin'), s1.stdout);
  const s2 = urls(MD3, null, { 'tests/単体-BK-03.e2e.ts': "const app = await start();\nawait app.open('/admin');\n" }, '単体');
  check('urls は const app = await start() のあとの app.open を出す', s2.status === 1 && s2.stdout.includes('tests/単体-BK-03.e2e.ts:2: /admin'), s2.stdout);
  // 確認の方法(レビュー 8 の 1): 同じ行の違反は 1 回だけ出す。例 1 は open の分割代入と呼び出し、例 2 は goto の名前を変えた分割代入と location の分割代入。
  const d1 = urls(MD1, GUIDE_URL, { 'tests/結合-TC-001.e2e.ts': "const { open } = app; open('/x');\nconst { goto: g, location } = page; await g('/y');\n" });
  const count = (out, key) => out.split('\n').filter((l) => l.startsWith(key)).length;
  check('urls は const { open } = app; open(...) の違反を 1 行に 1 回だけ出す', d1.status === 1 && count(d1.stdout, 'tests/結合-TC-001.e2e.ts:1:') === 1 && count(d1.stdout, 'tests/結合-TC-001.e2e.ts:2:') === 1, d1.stdout);
  // 確認の方法(レビュー 8 の 2): 準備の確かめのファイルで、describe の群を閉じたあとの最上段の呼び出しは、どの ID のものでもない。
  // 例 1(注文の一覧と詳細): 群のあとの呼び出し。例 2(図書の貸し出しと返却): 2 つの群の間の呼び出し。
  const g1 = urls(MD1, GUIDE_URL, { 'tests/準備の確かめ-結合.e2e.ts': "describe('[準備] 結合-TC-001', () => {\n  test('a', async () => { await app.open('/orders?status=open'); });\n});\nawait app.open('/orders?status=open');\n" });
  check('urls は群を閉じたあとの最上段の呼び出しを、ID を持たない呼び出しとして出す', g1.status === 1 && g1.stdout.includes('tests/準備の確かめ-結合.e2e.ts:4: /orders?status=open(テストケースの ID を持たない') && !g1.stdout.includes('準備の確かめ-結合.e2e.ts:2:'), g1.stdout);
  const g2 = urls(MD3, null, { 'tests/準備の確かめ-単体.e2e.ts': "describe('[準備] 単体-BK-03', () => {\n  test('a', async () => { await app.open('/returns?shelf=a'); });\n});\nawait app.open('/returns?shelf=a');\ndescribe('[準備] 単体-BK-02', () => {\n  test('b', async ({ services }) => { await services.seed.countRows(); });\n});\n" }, '単体');
  check('urls は 2 つの群の間の呼び出しを、前の群の ID のものとしない', g2.status === 1 && g2.stdout.includes('tests/準備の確かめ-単体.e2e.ts:4: /returns?shelf=a(テストケースの ID を持たない') && !g2.stdout.includes('準備の確かめ-単体.e2e.ts:2:'), g2.stdout);

  // 「画面: なし(外部: …)」の行(designing-black-box-test-cases の形)。テストケースが手順の「」か準備の「<名前>URL: <URL>。」で決めた URL を開いてよく、
  // URL を決めていない行は、画面の URL を決めていない行として扱う。例 1(図書の貸し出しと返却。アドレス欄から始める行)と、例 2(会員の登録。確認メールから始める行)。
  const EXT = '| ID | 前提条件 | 準備 | 手順 | 期待結果 |\n|---|---|---|---|---|\n'
    + '| BK-31 | だれ: ログインしていない。画面: なし(外部: ブラウザのアドレス欄)。データ: 本が 1 冊ある。 | なし | 1. ブラウザのアドレス欄に「/books」を入れて開く。 2. 本の一覧で「借りる」を押す。 | 2. ログインの画面が出る。 |\n'
    + '| BK-32 | だれ: 利用者。画面: なし(外部: ブラウザのアドレス欄)。データ: 本が 1 冊ある。 | 開く URL: /loans?state=open。 | 1. ブラウザのアドレス欄に、準備した URL を入れて開く。 2. ブラウザで開き直す。 | 2. 貸し出しの一覧が出る。 |\n'
    + '| MB-05 | だれ: ログインしていない。画面: なし(外部: 確認メール)。データ: 仮登録の会員が 1 人いる。 | 確認メールのリンク 1 つ(用意の仕方は仮-5)。 | 1. 準備した確認メールのリンクを押す。 | 1. 「登録しました」が出る。 |\n';
  const ex1 = urls(EXT, null, {
    '.e2e/try-files/試し-BK-31.e2e.ts': "await app.open('/books');\nawait screen.getByRole('button', '借りる').tap();\n",
    '.e2e/try-files/試し-BK-32.e2e.ts': "await app.open('/loans?state=open');\nawait app.open('/loans?state=open');\n",
  }, '単体');
  check('urls は「なし(外部: …)」の行が、手順の「」と準備の「開く URL: 」でテストケースが決めた URL を開くのを合格にする', ex1.status === 0, ex1.stdout);
  const ex2 = urls(EXT, null, { '.e2e/try-files/試し-BK-31.e2e.ts': "await app.open('/admin');\n", 'tests/単体-MB-05.e2e.ts': "await app.open('/members/confirm');\n" }, '単体');
  check('urls は「なし(外部: …)」の行が、テストケースが決めていない URL を開くと出し、URL を決めていない行(確認メール)にどの URL も許さない', ex2.status === 1 && ex2.stdout.includes('.e2e/try-files/試し-BK-31.e2e.ts:1: /admin(BK-31 が開いてよい URL: /books)') && ex2.stdout.includes('tests/単体-MB-05.e2e.ts:1: /members/confirm(MB-05 が開いてよい URL: なし)'), ex2.stdout);
  w('元/テストケース-外部.md', EXT);
  w('突き合わせ-外部.md', `| ID | 種類 |\n|---|---|\n| BK-31 | 一致 |\n| BK-32 | 一致 |\n| MB-05 | 値を決めていない |\n\n${PROPOSAL}| MB-05 | 確認メールのリンク 1 つ(用意の仕方は仮-5)。 | 確認メールのリンク 1 つ(<決める値: 確認メールのリンクの用意の仕方>)。 | テストケースが値を決めていない(仮-5)。決める値がない | |\n`);
  const ue1 = run('undecided', '元/テストケース-外部.md', '突き合わせ-外部.md');
  check('undecided は URL を決めた「なし(外部: …)」の行を見ず、URL を決めていない行に、画面の URL の根拠の提案を求める', ue1.status === 1 && !/BK-3[12]/.test(ue1.stdout) && /MB-05: 前提条件の「画面:」の URL をテストケースが決めていない行で/.test(ue1.stdout), ue1.stdout);
  w('突き合わせ-外部.md', `| ID | 種類 |\n|---|---|\n| BK-31 | 一致 |\n| BK-32 | 一致 |\n| MB-05 | 値を決めていない |\n\n${PROPOSAL}| MB-05 | 確認メールのリンク 1 つ(用意の仕方は仮-5)。 | 確認メールのリンク 1 つ(<決める値: 確認メールのリンクの用意の仕方>)。 | テストケースが値を決めていない(仮-5)。決める値がない | |\n| MB-05 | 1. 準備した確認メールのリンクを押す。 | 1. ブラウザのアドレス欄に「<決める値: 確認メールのリンクの URL>」を入れて開く。 | テストケースが画面の URL を決めていない(外部: 確認メール)。決める値がない | |\n`);
  w('.e2e/try-files/試し-MB-05.e2e.ts', "await screen.getByRole('link', '登録').tap();\n");
  const ue2 = run('undecided', '元/テストケース-外部.md', '突き合わせ-外部.md');
  check('undecided は URL を決めていない「なし(外部: …)」の行の試しのテストのファイルを出し、URL を決めた行の試しは出さない', ue2.status === 1 && /MB-05: 前提条件の「画面:」の URL をテストケースが決めていない行に、試しのテストのファイル \.e2e\/try-files\/試し-MB-05\.e2e\.ts がある/.test(ue2.stdout) && !/BK-3[12]/.test(ue2.stdout) && !/提案の行がない|行で、表/.test(ue2.stdout), ue2.stdout);
  rm('.e2e/try-files');

  // 「だれ:」の括弧の中の「、」は呼び名を分けない。例 1(注文の一覧と詳細。所属の説明を括弧に持つ呼び名)と、例 2(図書の貸し出しと返却。作り方が仮-番号の利用者)。
  const PAREN = '| ID | 前提条件 | 準備 | 手順 | 期待結果 |\n|---|---|---|---|---|\n'
    + '| TC-041 | だれ: 店員(北店の担当、レジを持たない)、店長。画面: 注文の一覧(/orders)。データ: 注文が 1 件ある。 | なし | 1. 押す。 | 1. 出る。 |\n'
    + '| BK-41 | だれ: 利用者(貸し出しを止められた利用者、作り方は仮-7)。画面: 本の一覧(/books)。データ: 本が 1 冊ある。 | なし | 1. 押す。 | 1. 出る。 |\n';
  w('元/テストケース-括弧の中.md', PAREN);
  const NC7 = 'テストケースが利用者を決めていない(仮-7)';
  const PG = () => people([
    use('店員(北店の担当、レジを持たない)', 'clerk-north', '店員', '北店', ['TC-041']),
    use('店長', 'manager', '店長', 'なし', ['TC-041']),
    use('利用者(貸し出しを止められた利用者、作り方は仮-7)', 'stopped-reader', '利用者', 'なし', ['BK-41'], { status: 'まだ', notCreated: NC7 }),
  ], [need('注文が 1 件ある', ['TC-041']), need('本が 1 冊ある', ['BK-41'])]);
  wi('準備情報-括弧の中.json', PG());
  w('突き合わせ-括弧の中.md', `| ID | 種類 |\n|---|---|\n\n${PROPOSAL}`);
  const pn = run('needs', '元/テストケース-括弧の中.md', '準備情報-括弧の中.json', '突き合わせ-括弧の中.md');
  check('needs は括弧の中の「、」で呼び名を分けず、括弧の外の「、」で分ける', pn.status === 0, pn.stdout);
  const pa = run('accounts', '元/テストケース-括弧の中.md', '準備情報-括弧の中.json');
  check('accounts は括弧の中の「、」を持つ呼び名の 1 行を合格にする', pa.status === 0, pa.stdout);
  // verified: 呼び名が仮-番号を持つ利用者(テストケースが決めていない利用者)は作らず、欄 notCreated を受ける。仮-番号のない行の notCreated は出す。
  w('results/setup/report-括弧.json', report([[['clerk-north でログインする'], 'passed'], [['manager でログインする'], 'passed']]));
  w('results/prep/report-括弧.json', report([[['[準備] 結合-TC-041', '手順の最初の画面に対象のデータが出る'], 'passed'], [['[準備] 結合-BK-41', '手順の最初の画面に対象のデータが出る'], 'passed']]));
  const pv = run('verified', '準備情報-括弧の中.json', '結合', 'results/setup/report-括弧.json', 'results/prep/report-括弧.json');
  check('verified は呼び名が仮-番号を持ち、notCreated を持つ行を受ける', pv.status === 0, pv.stdout);
  wi('準備情報-括弧の中-作らない.json', PG(), (d) => { d.categories.アカウント.usages[1].notCreated = 'テストケースが利用者を決めていない'; });
  const pv2 = run('verified', '準備情報-括弧の中-作らない.json', '結合', 'results/setup/report-括弧.json', 'results/prep/report-括弧.json');
  check('verified は呼び名が仮-番号を持たない行の notCreated を出す', pv2.status === 1 && /アカウント\.usages manager: 欄 notCreated を持ち、呼び名「店長」が仮-番号を持たない/.test(pv2.stdout), pv2.stdout);
  // untriedRows: 呼び名が仮-番号を持つ行は、試しを書かない。
  w('突き合わせ-括弧の中.md', `| ID | 種類 |\n|---|---|\n| TC-041 | 一致 |\n| BK-41 | 値を決めていない |\n\n${PROPOSAL}| BK-41 | だれ: 利用者(貸し出しを止められた利用者、作り方は仮-7)。 | だれ: 利用者(貸し出しを止められた利用者、作り方は<決める値: 貸し出しを止めた利用者の作り方>)。 | テストケースが値を決めていない(仮-7)。決める値がない | |\n`);
  w('.e2e/try-files/試し-BK-41.e2e.ts', "await app.open('/books');\n");
  w('.e2e/try-files/試し-TC-041.e2e.ts', "await app.open('/orders');\n");
  const pt = run('undecided', '元/テストケース-括弧の中.md', '突き合わせ-括弧の中.md');
  check('undecided は「だれ:」の呼び名が仮-番号を持つ行の試しのテストのファイルを出し、ほかの行の試しは出さない', pt.status === 1 && /BK-41: 前提条件の「だれ:」の呼び名か「データ:」が仮-番号を持つ行\(テストケースが利用者かデータを決めていない行\)に、試しのテストのファイル/.test(pt.stdout) && !/TC-041/.test(pt.stdout), pt.stdout);
  rm('.e2e/try-files');
  // 例 3(予約と確定): 「データ:」が仮-番号を持つ行も、試しを書かない。
  w('元/テストケース-データの仮.md', '| ID | 前提条件 | 準備 | 手順 | 期待結果 |\n|---|---|---|---|---|\n| RS-21 | だれ: 受付係。画面: 予約の一覧(/reservations)。データ: 確定前の予約が 仮-8 件ある。 | なし | 1. 押す。 | 1. 出る。 |\n');
  w('突き合わせ-データの仮.md', `| ID | 種類 |\n|---|---|\n| RS-21 | 値を決めていない |\n\n${PROPOSAL}| RS-21 | データ: 確定前の予約が 仮-8 件ある。 | データ: 確定前の予約が <決める値: 予約の件数> 件ある。 | テストケースが値を決めていない(仮-8)。決める値がない | |\n`);
  w('tests/試し-RS-21.e2e.ts', "await app.open('/reservations');\n");
  const pd = run('undecided', '元/テストケース-データの仮.md', '突き合わせ-データの仮.md');
  check('undecided は「データ:」が仮-番号を持つ行の試しのテストのファイルを出す', pd.status === 1 && /RS-21: 前提条件の「だれ:」の呼び名か「データ:」が仮-番号を持つ行/.test(pd.stdout), pd.stdout);
  rm('tests');

  for (const d of ['tests', 'prep', 'services', '.e2e/try-files']) rm(d);
  w('元/テストケース-結合.md', MD1);

  w('元/見出しなし.md', MD1);
  const nh = run('urls', '元/見出しなし.md', '準備情報-URL.json');
  check('urls は 1 行目が「# <工程>のテストケース」でない md を 2 にする', nh.status === 2 && /1 行目が「# <工程>のテストケース」でない/.test(nh.stdout));

  // counts: 例 1 は表の一覧と前と後が同じで、実行の中の時刻。例 2 は数の違う表と、一覧の抜けと、一覧にない表と、整数でない件数と、別の実行の時刻。
  // counts の準備情報.json と、listTables の問い合わせの文を持つ prep/data.ts。例 1(注文の一覧と詳細。サーバーの DB で、実行のあとに DB がない)。
  const T0 = '2026-12-01T00:00:00.000Z';
  const Q1 = "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'";
  const cleanup = (rows) => rows.map(([name, value]) => ({ id: nid('r'), name, value, evidence: EV }));
  const counting = (query, dbFile, rows) => (d) => {
    const x = d.categories.データ;
    x.counting = { listQuery: v(query), dbFile: v(dbFile) };
    x.cleanupRows = cleanup(rows);
  };
  wi('準備情報-数.json', counting(Q1, 'なし', [['sessions', 'ユーザー名の頭が e2e- の行'], ['login_logs', 'ユーザー名の頭が e2e- の行']]));
  w('prep/data.ts', `export const LIST_TABLES_QUERY = \`${Q1}\`;\n`);
  const C1 = { startedAt: '2026-12-01T00:00:01.000Z', tables: ['orders', 'order_items', 'jobs', 'sessions', 'login_logs'], listQuery: Q1, before: { orders: 3, order_items: 5, jobs: 0, sessions: 0, login_logs: 0 }, after: { orders: 3, order_items: 5, jobs: 0, sessions: 0, login_logs: 0 }, removed: { sessions: 4, login_logs: 4 } };
  w('results/try/report.json', report([], T0));
  w('results/try/counts.json', JSON.stringify(C1));
  const c1 = run('counts', 'results/try/counts.json', 'results/try/report.json', '準備情報-数.json');
  check('counts は実行の中の時刻で、表の一覧と前と後が同じで、問い合わせの文と消した行が準備情報に合えば合格', c1.status === 0, c1.stdout);
  w('results/try/counts.json', JSON.stringify({ ...C1, startedAt: '2026-11-30T00:00:00.000Z', tables: ['loans', 'books', 'stock_holds', 'notes', 'sessions', 'login_logs'], before: { loans: 1, books: 4, notes: -1, sessions: 0, login_logs: 0 }, after: { loans: 3, books: 4, audit_logs: 2, notes: -1, sessions: 0, login_logs: 0 } }));
  const cn = run('counts', 'results/try/counts.json', 'results/try/report.json', '準備情報-数.json');
  check('counts は数の違う表と、数えていない表と、一覧にない表と、整数でない件数と、実行の外の時刻を出す', cn.status === 1 && /loans: 前 1、後 3/.test(cn.stdout) && /stock_holds: 表の一覧にあり、before にない/.test(cn.stdout) && /audit_logs: before か after にあり、表の一覧にない/.test(cn.stdout) && /notes: before の件数「-1」が 0 以上の整数でない/.test(cn.stdout) && /startedAt「2026-11-30T00:00:00.000Z」が/.test(cn.stdout), cn.stdout);
  w('results/try/counts.json', JSON.stringify({ startedAt: '2026-12-01T00:00:01.000Z', before: { orders: 3 }, after: { orders: 3 } }));
  check('counts は表の一覧がないと 1', run('counts', 'results/try/counts.json', 'results/try/report.json', '準備情報-数.json').status === 1);
  check('counts は counts.json がないときも 1', run('counts', 'results/try/none.json', 'results/try/report.json', '準備情報-数.json').status === 1);
  check('counts は準備情報.json の引数がないと 2', run('counts', 'results/try/counts.json', 'results/try/report.json').status === 2);
  // 確認の方法(レビュー 3): 表 1 つだけを手で書いた counts.json を違反にする。例 1 は、サーバーの DB で、問い合わせの文と消した行の記録がない。
  w('results/try/counts.json', JSON.stringify({ startedAt: '2026-12-01T00:00:01.000Z', tables: ['orders'], before: { orders: 3 }, after: { orders: 3 } }));
  const ch1 = run('counts', 'results/try/counts.json', 'results/try/report.json', '準備情報-数.json');
  check('counts は表 1 つだけを手で書いた counts.json(サーバーの DB)を、問い合わせの文と消した行がないとして出す', ch1.status === 1 && /listQuery「」が、準備情報の データ\.counting\.listQuery と違う/.test(ch1.stdout) && /removed\(removeLoginRows が表ごとに消した行の数\)がない/.test(ch1.stdout) && /sessions: 準備情報の データ\.cleanupRows の表が/.test(ch1.stdout), ch1.stdout);
  // 例 2(図書の貸し出しと返却。ファイルの DB): 準備の検査が DB のファイルから表の一覧を読み、表 1 つだけの counts.json を出す。
  rm('prep');
  const { DatabaseSync } = await import('node:sqlite');
  fs.mkdirSync(path.join(tmp, '.e2e-db'), { recursive: true });
  const db = new DatabaseSync(path.join(tmp, '.e2e-db', 'test.db'));
  db.exec('CREATE TABLE books (id TEXT); CREATE TABLE loans (id TEXT); CREATE TABLE tokens (id TEXT);');
  db.close();
  const Q2 = "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'";
  wi('準備情報-数-図書.json', counting(Q2, '.e2e-db/test.db', [['tokens', 'テスト用アカウントの ID の行']]));
  w('prep/data.ts', `export const LIST_TABLES_QUERY = \`${Q2}\`;\n`);
  const C2 = { startedAt: '2026-12-01T00:00:01.000Z', tables: ['books', 'loans', 'tokens'], listQuery: Q2, before: { books: 2, loans: 0, tokens: 0 }, after: { books: 2, loans: 0, tokens: 0 }, removed: { tokens: 2 } };
  w('results/try/counts.json', JSON.stringify(C2));
  const c2 = run('counts', 'results/try/counts.json', 'results/try/report.json', '準備情報-数-図書.json');
  check('counts はファイルの DB の表の一覧と同じ tables を合格にする', c2.status === 0, c2.stdout);
  w('results/try/counts.json', JSON.stringify({ ...C2, tables: ['books'], before: { books: 2 }, after: { books: 2 }, removed: { tokens: 2, loans: 1 } }));
  const ch2 = run('counts', 'results/try/counts.json', 'results/try/report.json', '準備情報-数-図書.json');
  check('counts は表 1 つだけを手で書いた counts.json(ファイルの DB)と、準備情報にない表の removed を出す', ch2.status === 1 && /loans: DB のファイルにあり、/.test(ch2.stdout) && /tokens: DB のファイルにあり、/.test(ch2.stdout) && /loans: results\/try\/counts\.json の removed にあり、準備情報の データ\.cleanupRows にない/.test(ch2.stdout), ch2.stdout);
  // 準備情報の欄の抜けと、表の名前を書き並べた問い合わせと、コードにない問い合わせの文。例 3(在庫の引き当て)。
  rm('prep');
  wi('準備情報-数-抜け.json', counting("SELECT 'stocks' AS name UNION SELECT 'holds'", 'なし', []), (d) => { delete d.categories.データ.counting.dbFile; delete d.categories.データ.cleanupRows; });
  w('results/try/counts.json', JSON.stringify({ startedAt: '2026-12-01T00:00:01.000Z', tables: ['stocks', 'holds'], listQuery: "SELECT 'stocks' AS name UNION SELECT 'holds'", before: { stocks: 1, holds: 0 }, after: { stocks: 1, holds: 0 }, removed: {} }));
  const ch3 = run('counts', 'results/try/counts.json', 'results/try/report.json', '準備情報-数-抜け.json');
  check('counts は準備情報の欄の抜けと、表の名前を書き並べた問い合わせと、コードにない問い合わせの文を出す', ch3.status === 1 && /データ\.counting\.dbFile がない/.test(ch3.stdout) && /データ\.cleanupRows がない/.test(ch3.stdout) && /stocks: 準備情報の データ\.counting\.listQuery が、表の名前を書き並べている/.test(ch3.stdout) && /prep\/ と services\/ のコードの中にない/.test(ch3.stdout), ch3.stdout);
  rm('.e2e-db');

  // 書く先と準備の検査.md の準備の検査 5 と 6 の正規表現を、表の字のまま実行する。
  w('テストデータの計画-結合.md', '| ID | 作るデータ | 消し方 | 読むデータ | fixture |\n|---|---|---|---|---|\n| TC-001 | なし | なし | なし | なし |\n| TC-002 | 注文が 1 件 | 注文の明細、注文の順に消す | なし | oneOrder |\n');
  check('準備の検査 5 の消し方は空でない行を合格にする', run('table', 'テストデータの計画-結合.md', '-', '作るデータ=.', '消し方=.').status === 0);
  w('テストデータの計画-単体.md', '| ID | 作るデータ | 消し方 |\n|---|---|---|\n| BK-01 | 本が 1 冊 | |\n');
  check('準備の検査 5 の消し方は空の行を 1 にする', run('table', 'テストデータの計画-単体.md', '-', '消し方=.').status === 1);
  const KIND = '種類=^(一致|値を決めていない|できない|不一致)(、(値を決めていない|できない|不一致))*$';
  w('突き合わせ-種類.md', '| ID | 種類 | 扱い |\n|---|---|---|\n| TC-001 | 一致、値を決めていない | 期待結果のまま書く |\n| TC-002 | 値を決めていない、不一致 | 期待結果のまま書く |\n');
  check('準備の検査 6 の種類と扱いの正規表現が合う', run('table', '突き合わせ-種類.md', '-', KIND, '扱い=^期待結果のまま書く$').status === 0);
  w('突き合わせ-古い.md', '| ID | 種類 | 扱い |\n|---|---|---|\n| TC-001 | 食い違う | アプリの実際に合わせて書く |\n');
  const old = run('table', '突き合わせ-古い.md', '-', KIND, '扱い=^期待結果のまま書く$');
  check('準備の検査 6 は古い種類と扱いの値を 1 にする', old.status === 1 && /列「種類」/.test(old.stdout) && /列「扱い」/.test(old.stdout));
  w('突き合わせ-埋める.md', '| ID | 種類 | 扱い |\n|---|---|---|\n| ST-01 | 埋める | 期待結果のまま書く |\n| ST-02 | 一致、埋める | 期待結果のまま書く |\n');
  const fl = run('table', '突き合わせ-埋める.md', '-', KIND);
  check('準備の検査 6 は、アプリから値を埋めた種類「埋める」を 1 にする', fl.status === 1 && /ST-01/.test(fl.stdout) && /ST-02/.test(fl.stdout));

  w('package.json', JSON.stringify({ devDependencies: { e2e: '0.26.1', '@e2e-dev/web': '^0.17.2' } }));
  w('package-lock.json', JSON.stringify({ packages: { 'node_modules/e2e': { version: '0.26.1' }, 'node_modules/@e2e-dev/web': { version: '0.17.2' } } }));
  w('.npmrc', 'save-exact=true\n');
  const pins = run('pins');
  check('pins は ^ の版と .npmrc の足りない行を出す', pins.status === 1 && /\^0\.17\.2/.test(pins.stdout) && /engine-strict/.test(pins.stdout));
  // 環境に既に入っている e2e を使う形: node_modules が環境の node_modules へのリンクで、package-lock.json がない。リンク先の版を比べる。
  {
    w('環境/node_modules/e2e/package.json', JSON.stringify({ name: 'e2e', version: '0.26.1' }));
    w('環境/node_modules/@e2e-dev/web/package.json', JSON.stringify({ name: '@e2e-dev/web', version: '0.17.2' }));
    fs.renameSync(path.join(tmp, 'package-lock.json'), path.join(tmp, 'package-lock.json.保存'));
    fs.symlinkSync(path.join(tmp, '環境', 'node_modules'), path.join(tmp, 'node_modules'));
    w('package.json', JSON.stringify({ devDependencies: { e2e: '0.26.1', '@e2e-dev/web': '0.17.2' } }));
    w('.npmrc', 'save-exact=true\nengine-strict=true\n');
    const pl = run('pins');
    check('pins は node_modules が環境の node_modules へのリンクのとき、package-lock.json を求めず、リンク先の版が同じなら合格にする', pl.status === 0, pl.stdout);
    w('package.json', JSON.stringify({ devDependencies: { e2e: '0.26.2', '@e2e-dev/web': '0.17.2' } }));
    const pl2 = run('pins');
    check('pins は リンク先の版が package.json と違うと出す', pl2.status === 1 && /node_modules\(環境の node_modules へのリンク\): e2e の版が 0\.26\.1/.test(pl2.stdout), pl2.stdout);
    fs.unlinkSync(path.join(tmp, 'node_modules'));
    rm('環境');
    const pl3 = run('pins');
    check('pins は node_modules がリンクでないとき、package-lock.json がなければ終了コード 2 で止める', pl3.status === 2, pl3.stdout);
    fs.renameSync(path.join(tmp, 'package-lock.json.保存'), path.join(tmp, 'package-lock.json'));
  }
  w('results/setup/report.json', JSON.stringify({ run: { status: 'passed', summary: { selected: 2, passed: 2, failed: 0, interrupted: 0, flaky: 0, skipped: 0 }, errors: [], results: [] } }));
  check('report が合格', run('report', 'results/setup/report.json').status === 0);
  const value = randomBytes(12).toString('base64url');
  w('.env.local', `E2E_USER_ADMIN_PASSWORD=${value}\n`);
  w('tests/a.e2e.ts', `const p = '${value}';\n`);
  const sec = run('secrets');
  check('secrets は値を出さずにファイルを出す', sec.status === 1 && /a\.e2e\.ts/.test(sec.stdout) && !sec.stdout.includes(value));
  // テストケースが字のまま書いたパスワード(例 1: 注文の一覧と詳細の店員)も、秘密の値として探す。元の md そのものだけを探す先から外し、
  // 突き合わせか tests/ に写っていれば見つける(突き合わせの元の文は、パスワードの字を「<パスワードの字>」に置き換える)。
  w('元/テストケース-字.md', '# 結合のテストケース\n\n| ID | 準備 |\n|---|---|\n| TC-051 | パスワードの欄に入れる値: Shop-Pass-01。 |\n');
  w('.env.local', `E2E_USER_ADMIN_PASSWORD=${value}\nE2E_USER_CLERK_PASSWORD=Shop-Pass-01\n`);
  w('tests/a.e2e.ts', "// 1. パスワードの欄に Shop-Pass-01 を入れる。\n");
  w('突き合わせ-字.md', `${PROPOSAL}| TC-051 | パスワードの欄に入れる値: Shop-Pass-01。 | パスワードの欄に入れる値: <決める値: 店員のパスワード>。 | docs/x.md:1 | |\n`);
  const sm = run('secrets', '元/テストケース-字.md');
  check('secrets は元の md にある値が、突き合わせと tests/ に写っていれば出し、値は出さない', sm.status === 1 && /a\.e2e\.ts: 秘密の値が 1 種類ある/.test(sm.stdout) && /突き合わせ-字\.md: 秘密の値が 1 種類ある/.test(sm.stdout) && !sm.stdout.includes('Shop-Pass-01'), sm.stdout);
  w('tests/a.e2e.ts', "// 1. パスワードの欄に、credentials の値を入れる。\n");
  w('突き合わせ-字.md', `${PROPOSAL}| TC-051 | パスワードの欄に入れる値: <パスワードの字>。 | パスワードの欄に入れる値: <決める値: 店員のパスワード>。 | docs/x.md:1 | |\n`);
  check('secrets は元の md の値が、突き合わせでは <パスワードの字> に置き換わり、ほかに写っていないとき合格にする', run('secrets', '元/テストケース-字.md').status === 0);
  // 元の md が e2e のフォルダの直下にあるときも、元の md そのものは探さない。
  w('元-直下.md', '# 結合のテストケース\n\n| ID | 準備 |\n|---|---|\n| TC-051 | パスワードの欄に入れる値: Shop-Pass-01。 |\n');
  check('secrets は渡した元の md そのものを探す先から外す', run('secrets', '元-直下.md').status === 0);
  check('secrets は元の md を渡さないと、e2e のフォルダの直下の md の値を出す', /元-直下\.md: 秘密の値が 1 種類ある/.test(run('secrets').stdout));
  rm('元-直下.md');
  w('tests/b.e2e.ts', `const p = '${value}';\n`);
  const sm2 = run('secrets', '元/テストケース-字.md');
  check('secrets は元の md を渡しても、元の md にない値を出す', sm2.status === 1 && /b\.e2e\.ts: 秘密の値が 1 種類ある/.test(sm2.stdout) && !/a\.e2e\.ts/.test(sm2.stdout) && !/突き合わせ-字/.test(sm2.stdout), sm2.stdout);
  rm('tests'); rm('突き合わせ-字.md');
  // secrets は 準備情報.html の中の値を見つける
  w('.env.local', `E2E_USER_ADMIN_PASSWORD=${value}\n`);
  w('準備情報.html', `<html><body>${value}</body></html>`);
  const sh = run('secrets');
  check('secrets は 準備情報.html の中の値を出す', sh.status === 1 && /準備情報\.html: 秘密の値が 1 種類ある/.test(sh.stdout) && !sh.stdout.includes(value), sh.stdout);
  rm('準備情報.html');
  // accounts: テスト専用の利用者だけを書く
  { const i = infoBase(); i.categories.アカウント.accounts = [acct('clerk', { username: 'shop-clerk' }), acct('boss', { howCreated: 'seed にある' })]; w('準備情報-only.json', JSON.stringify(i)); }
  const onlyR = run('accounts', '-', '準備情報-only.json');
  check('accounts は、kind がテスト専用の利用者で、ユーザー名が e2e- で始まらない行と、作り方がテスト専用の利用者を足す作り方でない行を外す', onlyR.status === 1 && /clerk: kind が「テスト専用の利用者」で、ユーザー名が e2e- で始まらない/.test(onlyR.stdout) && /boss: kind が「テスト専用の利用者」で、作り方が/.test(onlyR.stdout), onlyR.stdout);
  // accounts の欄 kind と use(例 1 の続き: 注文の店の店員と、アプリの標準の文書が書く既にある店長)。
  const OLD_BOSS = { kind: '既にある利用者', username: 'boss', howCreated: '既にある(アプリの標準の文書の店長)' };
  // ku は、アカウント.accounts と アカウント.passwordFile を置いた準備情報.json と、そのパスを読む e2e.config.ts を書き、accounts - を実行する(終わりに e2e.config.ts を「ない」の形に戻す)。
  const ku = (name, rows, pwFile = 'ない', confFile = pwFile) => { const i = infoBase(); i.categories.アカウント.accounts = rows; i.categories.アカウント.passwordFile = v(pwFile); w(name, JSON.stringify(i)); conf(confFile); const r = run('accounts', '-', name); conf(); return r; };
  const kuMiss = (() => { const a = acct('clerk'); delete a.kind; delete a.use; return ku('準備情報-kind-欠け.json', [a]); })();
  check('accounts は欄 kind と use の欠けを出す', kuMiss.status === 1 && /clerk: 欄 kind が空か「<…>」のまま/.test(kuMiss.stdout) && /clerk: 欄 use が空か「<…>」のまま/.test(kuMiss.stdout), kuMiss.stdout);
  const kuBad = ku('準備情報-kind-未知.json', [acct('clerk', { kind: '事前準備の利用者' }), acct('boss', { ...OLD_BOSS, use: '使わない: ' })]);
  check('accounts は未知の kind と、理由が空の use を出す', kuBad.status === 1 && /clerk: 欄 kind が「事前準備の利用者」で、/.test(kuBad.stdout) && /boss: 欄 use が「使わない:」で、/.test(kuBad.stdout), kuBad.stdout);
  const kuName = ku('準備情報-kind-名前.json', [acct('clerk', { username: 'clerk01' })]);
  check('accounts は kind がテスト専用の利用者で、ユーザー名が e2e- で始まらない行を出す', kuName.status === 1 && /clerk: kind が「テスト専用の利用者」で、ユーザー名が e2e- で始まらない/.test(kuName.stdout), kuName.stdout);
  const kuNoFile = ku('準備情報-kind-ファイルなし.json', [acct('clerk'), acct('boss', { ...OLD_BOSS, use: '使う' })]);
  check('accounts は kind が既にある利用者で use が使うなのに、passwordFile が「ない」の行を出す', kuNoFile.status === 1 && /boss: パスワードのファイルから読む行\(既にある利用者か、作り方がユーザーが足したの行\)で use が「使う」なのに、アカウント\.passwordFile が「ない」/.test(kuNoFile.stdout) && !/clerk:/.test(kuNoFile.stdout), kuNoFile.stdout);
  const kuHow = ku('準備情報-kind-作り方.json', [acct('boss', { ...OLD_BOSS, use: '使わない: パスワードのファイルが渡されていない', howCreated: 'e2e の seed で足す' })]);
  check('accounts は kind が既にある利用者で、作り方が「既にある」で始まらない行を出す', kuHow.status === 1 && /boss: kind が「既にある利用者」で、作り方が「既にある」で始まらない/.test(kuHow.stdout), kuHow.stdout);
  const kuSkip = ku('準備情報-kind-使わない.json', [acct('clerk'), acct('boss', { ...OLD_BOSS, use: '使わない: パスワードのファイルが渡されていない' })]);
  check('accounts は kind が既にある利用者で use が使わないの行を合格にする(ユーザー名は e2e- でなくてよい)', kuSkip.status === 0, kuSkip.stdout);
  w('リポジトリの外-accounts/e2e-passwords.txt', 'E2E_USER_BOSS_PASSWORD=Sentinel-PW-9f3a\n');
  const kuUse = ku('準備情報-kind-使う.json', [acct('clerk'), acct('boss', { ...OLD_BOSS, use: '使う' })], path.join(tmp, 'リポジトリの外-accounts/e2e-passwords.txt'));
  check('accounts は kind が既にある利用者で use が使うで、passwordFile が絶対のパスの行を合格にし(テスト専用の環境だと書く行の引用を求めない)、パスワードの値を出さない', kuUse.status === 0 && !kuUse.stdout.includes('Sentinel-PW-9f3a'), kuUse.stdout);
  rm('リポジトリの外-accounts');
  const kuSkipFile = ku('準備情報-kind-使わない-パス.json', [acct('boss', { ...OLD_BOSS, use: '使わない: パスワードのファイルに E2E_USER_BOSS_PASSWORD がない' })], '/Users/someone/e2e-passwords.txt');
  check('accounts は 既にある利用者を使わないのに passwordFile がパスのとき、passwordFile を「ない」にすることを求め、use が使わないの行そのものは出さない', kuSkipFile.status === 1 && /passwordFile を「ない」にする/.test(kuSkipFile.stdout) && !/boss:/.test(kuSkipFile.stdout), kuSkipFile.stdout);
  check('accounts は 既にある利用者を 1 人も使わず passwordFile が「ない」のとき合格にする', ku('準備情報-kind-使わない-ない.json', [acct('boss', { ...OLD_BOSS, use: '使わない: パスワードのファイルが渡されていない' })]).status === 0);
  const kuOnlyNew = ku('準備情報-kind-テスト専用だけ-パス.json', [acct('clerk')], '/Users/someone/e2e-passwords.txt');
  check('accounts は テスト専用の利用者(乱数のパスワード)だけなのに passwordFile がパスのとき、「ない」にすることを求める', kuOnlyNew.status === 1 && /アカウント\.passwordFile が「\/Users\/someone\/e2e-passwords\.txt」なのに/.test(kuOnlyNew.stdout), kuOnlyNew.stdout);
  // テストケースが字のまま書いたパスワードの持ち主(例 2 の図書の貸し出しと返却の司書。DEV の通常のアカウント)は、既にある利用者とし、パスワードのファイルから読む。
  // 作り方「パスワードはテストケースの値」のテスト専用の利用者は、サービスが既にある利用者のパスワードを入れ直すおそれがあるので、違反にする。
  const CASE_PW = { kind: '既にある利用者', username: 'librarian01', howCreated: '既にある(BK-02 の準備がパスワードを字のまま書く)' };
  const kuCase = ku('準備情報-kind-テストケースの値.json', [acct('librarian', { ...CASE_PW, use: '使う' })]);
  check('accounts は テストケースが字のまま書いたパスワードの持ち主(既にある利用者)で use が使うなのに、passwordFile が「ない」の行を出す', kuCase.status === 1 && /librarian: パスワードのファイルから読む行.*アカウント\.passwordFile が「ない」/.test(kuCase.stdout), kuCase.stdout);
  check('accounts は テストケースが字のまま書いたパスワードの持ち主で use が使うで、passwordFile がパスの行を合格にする', ku('準備情報-kind-テストケースの値-あり.json', [acct('librarian', { ...CASE_PW, use: '使う' })], '/Users/someone/e2e-passwords.txt').status === 0);
  const kuOld = ku('準備情報-kind-テストケースの値-古い.json', [acct('librarian', { howCreated: 'パスワードはテストケースの値(BK-02 の準備)', use: '使う' })], '/Users/someone/e2e-passwords.txt');
  check('accounts は kind がテスト専用の利用者で作り方が「パスワードはテストケースの値」の行を出す(既にある利用者にする)', kuOld.status === 1 && /librarian: kind が「テスト専用の利用者」で、作り方が.*既にある利用者/.test(kuOld.stdout), kuOld.stdout);
  // accounts は e2e.config.ts が アカウント.passwordFile と同じパスを読むかを見る(例 1 の既にある店長)。
  const kuConf = ku('準備情報-kind-設定違い.json', [acct('boss', { ...OLD_BOSS, use: '使う' })], '/Users/someone/e2e-passwords.txt', '/Users/someone/other.txt');
  check('accounts は e2e.config.ts が passwordFile と違うパスを読むときに出す', kuConf.status === 1 && /e2e\.config\.ts が、アカウント\.passwordFile のパス「\/Users\/someone\/e2e-passwords\.txt」を/.test(kuConf.stdout), kuConf.stdout);
  const kuConfNone = ku('準備情報-kind-設定なし.json', [acct('boss', { ...OLD_BOSS, use: '使う' })], '/Users/someone/e2e-passwords.txt', 'ない');
  check('accounts は e2e.config.ts がパスワードのファイルを読まないときに出す', kuConfNone.status === 1 && /e2e\.config\.ts が、アカウント\.passwordFile のパス/.test(kuConfNone.stdout), kuConfNone.stdout);
  const kuConfExtra = ku('準備情報-kind-設定余り.json', [acct('clerk')], 'ない', '/Users/someone/e2e-passwords.txt');
  check('accounts は passwordFile が「ない」なのに e2e.config.ts がパスワードのファイルを読むときに出す', kuConfExtra.status === 1 && /アカウント\.passwordFile が「ない」なのに、\.env\.local のほかのファイルを/.test(kuConfExtra.stdout), kuConfExtra.stdout);
  rm('e2e.config.ts');
  const kuConfMissing = (() => { const i = infoBase(); w('準備情報-kind-設定ファイルなし.json', JSON.stringify(i)); return run('accounts', '-', '準備情報-kind-設定ファイルなし.json'); })();
  check('accounts は e2e.config.ts がないときに出す', kuConfMissing.status === 1 && /e2e\.config\.ts がない/.test(kuConfMissing.stdout), kuConfMissing.stdout);
  conf();
  // passwords
  const pwInfo = (e2eName, role, extra = {}) => { const i = infoBase(); i.categories.アカウント.accounts = [acct(e2eName, { role, ...(extra.use ? { use: extra.use } : {}) })]; i.meta.subtitle = extra.subtitle ?? i.meta.subtitle; return i; };
  w('.env.local', 'E2E_USER_CLERK_PASSWORD=shopper\n');
  w('準備情報-pw.json', JSON.stringify(pwInfo('shopper-a', '店員', { use: '使わない: パスワードのファイルが渡されていない' })));
  const pwr1 = run('passwords', '準備情報-pw.json');
  check('passwords は e2e の名前に含まれる値を、欄の道筋だけで出す(当たった字も値も出さない)', pwr1.status === 1 && /E2E_USER_CLERK_PASSWORD の値が、準備情報の アカウント\.accounts\[0\]\.e2eName\(e2e の名前\) に含まれる/.test(pwr1.stdout) && !/shopper/.test(pwr1.stdout), pwr1.stdout);
  w('準備情報-pw.json', JSON.stringify(pwInfo('clerk', 'shopper-role')));
  const pwr2 = run('passwords', '準備情報-pw.json');
  check('passwords はロール名に含まれる値を、欄の道筋だけで出す', pwr2.status === 1 && /準備情報の アカウント\.accounts\[0\]\.role\(ロール名\) に含まれる/.test(pwr2.stdout) && !/shopper/.test(pwr2.stdout), pwr2.stdout);
  w('準備情報-pw.json', JSON.stringify(pwInfo('clerk', '店員')));
  w('tests/p.e2e.ts', "import { test } from 'e2e';\ntest('shopper でログインする', async () => {});\n");
  const pwr3 = run('passwords', '準備情報-pw.json');
  check('passwords はテストの題名に含まれる値を、ファイルと行だけで出す', pwr3.status === 1 && /tests\/p\.e2e\.ts:2 のテストの題名 に含まれる/.test(pwr3.stdout) && !/shopper/.test(pwr3.stdout), pwr3.stdout);
  rm('tests');
  const i4 = pwInfo('clerk', '店員'); i4.meta.subtitle = 'shopper の画面';
  w('準備情報-pw.json', JSON.stringify(i4));
  const pwr4 = run('passwords', '準備情報-pw.json');
  check('passwords は準備情報の文字に含まれる値を、欄の道筋だけで出す', pwr4.status === 1 && /準備情報の文字 \$\.meta\.subtitle に含まれる/.test(pwr4.stdout) && !/shopper/.test(pwr4.stdout), pwr4.stdout);
  w('.env.local', 'E2E_USER_CLERK_PASSWORD=Zq9-unrelated-Xw7\n');
  w('準備情報-pw.json', JSON.stringify(pwInfo('clerk', '店員')));
  check('passwords はどこにも含まれないとき 0', run('passwords', '準備情報-pw.json').status === 0);
  // パスワードのファイル(リポジトリの外に置く形。例 1 の既にある店長)の値も探す。見張りの値は出力に出さない。
  const SENTINEL = 'Sentinel-PW-9f3a';
  const pwFile = path.join(tmp, 'リポジトリの外', 'e2e-passwords.txt');
  w('リポジトリの外/e2e-passwords.txt', `E2E_USER_BOSS_PASSWORD=${SENTINEL}\n`);
  const withFile = (i, p = pwFile) => { i.categories.アカウント.passwordFile = v(p); return i; };
  const i5 = withFile(pwInfo('clerk', '店員')); i5.meta.subtitle = `${SENTINEL} の画面`;
  w('準備情報-pw.json', JSON.stringify(i5));
  const pwr5 = run('passwords', '準備情報-pw.json');
  check('passwords はパスワードのファイルの値を準備情報の文字から見つけ、値を出さない', pwr5.status === 1 && /E2E_USER_BOSS_PASSWORD の値が、準備情報の文字 \$\.meta\.subtitle に含まれる/.test(pwr5.stdout) && !pwr5.stdout.includes(SENTINEL), pwr5.stdout);
  w('準備情報-pw.json', JSON.stringify(withFile(pwInfo('clerk', '店員'), path.join(tmp, 'リポジトリの外', 'ない.txt'))));
  const pwMissing = run('passwords', '準備情報-pw.json');
  check('passwords はパスワードのファイルがないとき、そのパスを出して不合格にする', pwMissing.status === 1 && /パスワードのファイル .*ない\.txt\(準備情報の アカウント\.passwordFile\)がない/.test(pwMissing.stdout), pwMissing.stdout);
  fs.mkdirSync(path.join(tmp, 'リポジトリの外', 'フォルダ'), { recursive: true });
  w('準備情報-pw.json', JSON.stringify(withFile(pwInfo('clerk', '店員'), path.join(tmp, 'リポジトリの外', 'フォルダ'))));
  const pwUnreadable = run('passwords', '準備情報-pw.json');
  check('passwords はパスワードのファイルを読めないとき、終了コード 2 で止める(空として進めない)', pwUnreadable.status === 2 && /を読めない/.test(pwUnreadable.stdout), pwUnreadable.stdout);
  w('準備情報-pw.json', JSON.stringify(withFile(pwInfo('clerk', '店員'), 'secret/pw.txt')));
  const pwRel = run('passwords', '準備情報-pw.json');
  check('passwords は passwordFile が絶対のパスでないとき、終了コード 2 で止める', pwRel.status === 2 && /絶対のパスでもない/.test(pwRel.stdout), pwRel.stdout);
  w('リポジトリの外/e2e-passwords.txt', `E2E_USER_BOSS_PASSWORD=${SENTINEL}\nE2E_USER_CLERK_PASSWORD=Other-PW-7k2m\n`);
  w('準備情報-pw.json', JSON.stringify(withFile(pwInfo('clerk', '店員'))));
  const pwr6 = run('passwords', '準備情報-pw.json');
  check('passwords は同じ変数の名前が .env.local とパスワードのファイルの両方にあると、名前だけを出す', pwr6.status === 1 && /変数 E2E_USER_CLERK_PASSWORD が、\.env\.local とパスワードのファイル/.test(pwr6.stdout) && !/Other-PW-7k2m|Zq9-unrelated-Xw7|Sentinel/.test(pwr6.stdout), pwr6.stdout);
  // secrets は、e2e のフォルダの 準備情報.json の アカウント.passwordFile が指すファイルの値も探す。
  w('リポジトリの外/e2e-passwords.txt', `E2E_USER_BOSS_PASSWORD=${SENTINEL}\n`);
  w('準備情報.json', JSON.stringify(withFile(infoBase())));
  w('tests/s.e2e.ts', `const p = '${SENTINEL}';\n`);
  const ss1 = run('secrets');
  check('secrets はパスワードのファイルの値をコードから見つけ、値を出さない', ss1.status === 1 && /tests\/s\.e2e\.ts: 秘密の値が 1 種類ある/.test(ss1.stdout) && !ss1.stdout.includes(SENTINEL), ss1.stdout);
  rm('tests');
  check('secrets はパスワードのファイルの値がどこにもないとき 0', run('secrets').status === 0);
  w('リポジトリの外/e2e-passwords.txt', `E2E_USER_BOSS_PASSWORD=${SENTINEL}\nE2E_USER_CLERK_PASSWORD=Other-PW-7k2m\n`);
  const ss2 = run('secrets');
  check('secrets は同じ変数の名前が .env.local とパスワードのファイルの両方にあると、名前だけを出す', ss2.status === 1 && /変数 E2E_USER_CLERK_PASSWORD が、\.env\.local とパスワードのファイル/.test(ss2.stdout) && !/Other-PW-7k2m|Zq9-unrelated-Xw7|Sentinel/.test(ss2.stdout), ss2.stdout);
  rm('準備情報.json'); rm('リポジトリの外');
  w('準備情報-pw.json', JSON.stringify(pwInfo('clerk', '店員')));
  rm('.env.local');
  const noEnv = run('passwords', '準備情報-pw.json');
  check('passwords は .env.local がないとき、use が使うのテスト専用の利用者の変数がないことを出す', noEnv.status === 1 && /変数 E2E_USER_CLERK_PASSWORD: use が「使う」/.test(noEnv.stdout), noEnv.stdout);
  { const i = pwInfo('clerk', '店員'); i.categories.アカウント.accounts[0].use = '使わない: アプリの標準の文書が利用者を足すことを禁じる'; w('準備情報-pw0.json', JSON.stringify(i)); w('準備情報.json', JSON.stringify(i)); }
  check('passwords は .env.local がなく、使うアカウントもないとき合格にする', run('passwords', '準備情報-pw0.json').status === 0);
  check('secrets は .env.local がなく、使うアカウントもないとき合格にする', run('secrets').status === 0);
  rm('準備情報-pw0.json'); rm('準備情報.json');
  rm('準備情報-pw.json');
  // passwords: use が「使う」の行の変数が、.env.local にもパスワードのファイルにもないか空の行(例 1 の店員と、既にある店長)。値は出さない。
  {
    const outFile = path.join(tmp, 'リポジトリの外', 'e2e-passwords.txt');
    const boss = acct('boss', { kind: '既にある利用者', username: 'boss', howCreated: '既にある(README.md)', use: '使う' });
    const pi = (rows, file = 'ない') => { const i = infoBase(); i.categories.アカウント.accounts = rows; i.categories.アカウント.passwordFile = v(file); w('準備情報-pw2.json', JSON.stringify(i)); return run('passwords', '準備情報-pw2.json'); };
    w('.env.local', 'E2E_USER_CLERK_PASSWORD=Zq9-unrelated-Xw7\n');
    w('リポジトリの外/e2e-passwords.txt', `E2E_USER_BOSS_PASSWORD=${SENTINEL}\n`);
    check('passwords は use が使うの変数が .env.local かパスワードのファイルにあれば合格にする', pi([acct('clerk'), boss], outFile).status === 0);
    const miss = pi([acct('clerk'), boss]);
    check('passwords は use が使うの変数がどこにもない行を、変数の名前だけで出す', miss.status === 1 && /変数 E2E_USER_BOSS_PASSWORD: use が「使う」のアカウント boss の変数が、\.env\.local にもパスワードのファイルにもないか、値が空/.test(miss.stdout) && !/CLERK_PASSWORD:/.test(miss.stdout) && !miss.stdout.includes(SENTINEL) && !miss.stdout.includes('Zq9-unrelated-Xw7'), miss.stdout);
    // 直し方は、行の種類に合う文にする(テスト専用の利用者を use「使わない」にして外す直し方を示さない)。
    check('passwords は既にある利用者の変数がないとき、パスワードのファイルに置く直し方を出す', /boss の変数が.*使う人が、パスワードのファイル/.test(miss.stdout) && !/use を「使わない/.test(miss.stdout), miss.stdout);
    w('.env.local', 'E2E_USER_OTHER_PASSWORD=Zq9-unrelated-Xw7\n');
    const missNew = pi([acct('clerk'), boss], outFile);
    check('passwords はテスト専用の利用者の変数がないとき、write-env-local.mjs で .env.local に足す直し方を出す', missNew.status === 1 && /clerk の変数が.*write-env-local\.mjs のコマンドに e2e の名前 clerk を入れて/.test(missNew.stdout) && !/use を「使わない/.test(missNew.stdout), missNew.stdout);
    w('.env.local', 'E2E_USER_CLERK_PASSWORD=Zq9-unrelated-Xw7\n');
    // kind の値の前後の空白と ` は外して比べる(bare)。
    const tracked2 = pi([acct('clerk'), { ...boss, kind: ' `既にある利用者` ' }]);
    check('passwords は kind の字を bare で比べ、既にある利用者の行の直し方を出す', /boss の変数が.*使う人が、パスワードのファイル/.test(tracked2.stdout), tracked2.stdout);
    check('passwords は use が使わないの行の変数がなくても合格にする', pi([acct('clerk'), { ...boss, use: '使わない: パスワードのファイルが渡されていない' }]).status === 0);
    w('リポジトリの外/e2e-passwords.txt', `E2E_USER_BOSS_PASSWORD=\n# ${SENTINEL}\n`);
    const empty = pi([acct('clerk'), boss], outFile);
    check('passwords は use が使うの変数の値が空の行を出し、値は出さない', empty.status === 1 && /変数 E2E_USER_BOSS_PASSWORD: use が「使う」/.test(empty.stdout) && !empty.stdout.includes(SENTINEL), empty.stdout);
    rm('リポジトリの外'); rm('準備情報-pw2.json');
    // パスワードのファイルが、e2e のフォルダを持つ git のリポジトリの下にあるとき(アプリのリポジトリ app-git と、その下の e2e のフォルダ)。
    const gitEnv = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' };
    const repo = path.join(tmp, 'app-git');
    const e2e = path.join(repo, 'e2e');
    fs.mkdirSync(path.join(repo, 'secret'), { recursive: true });
    fs.mkdirSync(e2e);
    spawnSync('git', ['init', '-q', repo], { env: gitEnv });
    fs.writeFileSync(path.join(repo, '.gitignore'), 'secret/\n');
    fs.writeFileSync(path.join(e2e, '.env.local'), 'E2E_USER_CLERK_PASSWORD=Zq9-unrelated-Xw7\n');
    const inRepo = (file) => {
      const i = infoBase(); i.categories.アカウント.accounts = [acct('clerk'), boss]; i.categories.アカウント.passwordFile = v(file);
      fs.writeFileSync(path.join(e2e, '準備情報.json'), JSON.stringify(i));
      return spawnSync(process.execPath, [script, e2e, 'passwords', '準備情報.json'], { encoding: 'utf8', env: gitEnv });
    };
    fs.writeFileSync(path.join(repo, 'pw.txt'), `E2E_USER_BOSS_PASSWORD=${SENTINEL}\n`);
    const tracked = inRepo(path.join(repo, 'pw.txt'));
    check('passwords はパスワードのファイルがリポジトリの下で git の除外にないとき違反にし、値は出さない', tracked.status === 1 && /リポジトリの下にあり、git の除外にない/.test(tracked.stdout) && !tracked.stdout.includes(SENTINEL), tracked.stdout);
    { const i = infoBase(); i.categories.アカウント.accounts = [acct('clerk'), { ...boss, use: '使わない: パスワードのファイルが git の除外にない' }]; i.categories.アカウント.passwordFile = v(path.join(repo, 'pw.txt')); fs.writeFileSync(path.join(e2e, '準備情報.json'), JSON.stringify(i)); }
    const trackedUnused = spawnSync(process.execPath, [script, e2e, 'passwords', '準備情報.json'], { encoding: 'utf8', env: gitEnv });
    check('passwords は git の除外にないパスワードのファイルでも、そこから読む使うアカウントがなければ合格にする(止めずに使わないで進む)', trackedUnused.status === 0 && !trackedUnused.stdout.includes(SENTINEL), trackedUnused.stdout);
    fs.writeFileSync(path.join(repo, 'secret', 'pw.txt'), `E2E_USER_BOSS_PASSWORD=${SENTINEL}\n`);
    const ignored = inRepo(path.join(repo, 'secret', 'pw.txt'));
    check('passwords はパスワードのファイルがリポジトリの下で git の除外にあるとき合格にする', ignored.status === 0 && !ignored.stdout.includes(SENTINEL), ignored.stdout);
    // passwordFile は絶対のパスだけを受ける(相対のパスと ~/ のパスは、解く元がスクリプトごとに違わないように、check-password-file.mjs が出す path に直す)。
    for (const rel of ['secret/pw.txt', '~/pw.txt']) {
      const r = inRepo(rel);
      check(`passwords は passwordFile「${rel}」(絶対のパスでない)を、終了コード 2 で止め、値は出さない`, r.status === 2 && /絶対のパスでもない/.test(r.stdout) && !r.stdout.includes(SENTINEL), r.stdout);
      const s = spawnSync(process.execPath, [script, e2e, 'secrets'], { encoding: 'utf8', env: gitEnv });
      check(`secrets は passwordFile「${rel}」(絶対のパスでない)を、終了コード 2 で止める`, s.status === 2, s.stdout);
    }
    rm('app-git');
    rm('.env.local');
  }
  w('tests/試し-TC-001.e2e.ts', '');
  check('tryfiles は試しのファイルを出す', run('tryfiles').status === 1);
  check('ない確かめの名前は 2', run('nothing').status === 2);

  // ── 土台の実行(md なし)と、確かめ info。例 1(注文の一覧と詳細)の準備情報.json を、最小の形に 2 つのアカウントを置いた形で作る。──
  const BASE = (d) => {
    d.categories.アカウント.accounts = [acct('clerk'), acct('store-manager', { name: '北店の店長', role: '店長', team: '北店', howCreated: 'サービスが起動のときに作る' })];
    d.categories.ログイン.urls.homeUrl = v('/orders');
  };
  wi('準備情報-土台.json', BASE);
  const gi = (name, ...changes) => run('info', wi(name, BASE, ...changes));

  // info
  const in0 = run('info', '準備情報-土台.json');
  check('info は SCHEMA の形に合う準備情報.json を合格にする(E2E-<…>- の目印を、山かっこのままとしない)', in0.status === 0, in0.stdout);
  const in1 = gi('準備情報-欄.json', (d) => { delete d.categories.画面.language.configSpec; delete d.meta.subtitle; delete d.categories.用語; });
  check('info は欄が欠けた準備情報.json を出す', in1.status === 1 && /欄 configSpec がない/.test(in1.stdout) && /欄 subtitle がない/.test(in1.stdout) && /欄 用語 がない/.test(in1.stdout), in1.stdout);
  const in2 = gi('準備情報-部品.json', (d) => { d.categories.画面の部品.components = d.categories.画面の部品.components.filter((r) => !r.name.startsWith('確認のダイアログ')); });
  check('info は部品の 5 つの行の欠けを出す', in2.status === 1 && /name が「確認のダイアログ」を持つ行がない/.test(in2.stdout) && !/「マウスを重ねると出る操作」を持つ行がない/.test(in2.stdout), in2.stdout);
  const in3 = gi('準備情報-言語.json', (d) => { d.categories.画面.language.locale = v('日本語'); });
  check('info は BCP 47 でない画面の言語を出す', in3.status === 1 && /画面\.language\.locale が「日本語」で、ja-JP のような BCP 47 の語でない/.test(in3.stdout), in3.stdout);
  const in4 = gi('準備情報-言語の指定.json', (d) => { d.categories.画面.language.configSpec = v("web({ browser: 'chromium', locale: 'en-US' })"); });
  check('info は configSpec が画面の言語の locale を持たないと出す', in4.status === 1 && /locale: 'ja-JP' を持たない/.test(in4.stdout), in4.stdout);
  const in5 = gi('準備情報-山.json', (d) => {
    d.categories.アプリの前提.premises = [{ id: 'p1', name: '非同期の処理', value: '<中身>', evidence: EV }];
    d.categories.環境.shape.runningUrl = v('<URL か「なし」>');
  });
  check('info は「<…>」の雛形の字のままの値を、欄の場所とともに出す', in5.status === 1 && /premises\[0\]\.value: 中身が「<…>」のまま/.test(in5.stdout) && /runningUrl\.value: 中身が「<…>」のまま/.test(in5.stdout), in5.stdout);
  const in6 = gi('準備情報-コード.json', (d) => {
    d.categories.アプリの前提.premises = [['画面の言語の設定', '<html lang="ja">'], ['入力の欄', '<input placeholder="名前">'], ['一覧の型', '<T>'], ['ログインのボタン', '<button>ログイン</button>']].map(([name, value], i) => ({ id: `p${i}`, name, value, evidence: EV }));
  });
  check('info は HTML のタグと型のようなコードの字の値を、「<…>」のままと見ない', in6.status === 0, in6.stdout);
  const in7 = gi('準備情報-状態.json', (d) => { d.categories.アカウント.accounts[0].status = '通った'; });
  check('info は状態が 3 つの値のほかの行を出す', in7.status === 1 && /accounts\[0\]\.status: "通った" は できている、まだ、確かめていない のどれでもない/.test(in7.stdout), in7.stdout);
  const in8 = gi('準備情報-値.json', (d) => { d.categories.データ.db.checkColumn = v('orders'); d.categories.データ.db.marker = v('TEST-'); });
  check('info は形に合わない確かめに使う表と列と、E2E- で始まらない目印を出す', in8.status === 1 && /checkColumn が「orders」/.test(in8.stdout) && /marker が「TEST-」で、E2E- で始まらない/.test(in8.stdout), in8.stdout);
  const in9 = gi('準備情報-選択肢.json', (d) => { d.categories.環境.shape.shape = v('その都度'); d.categories.データ.db.kind = v('oracle'); });
  check('info は閉じた選択肢に合わない形と DB の種類を出す', in9.status === 1 && /"その都度" は/.test(in9.stdout) && /"oracle" は sqlite、postgres、mysql、sqlserver のどれでもない/.test(in9.stdout), in9.stdout);
  for (const k of ['postgres', 'mysql', 'sqlserver']) { const g = gi(`準備情報-${k}.json`, (d) => { d.categories.データ.db.kind = v(k); }); check(`info は DB の種類の ${k} を受け付ける`, g.status === 0, g.stdout); }
  const in10 = gi('準備情報-題名.json', (d) => { d.meta.title = '注文の店の準備'; });
  check('info は題名が「<アプリの名前> E2E テスト準備情報」でないと出す', in10.status === 1 && /「注文の店 E2E テスト準備情報」でない/.test(in10.stdout), in10.stdout);
  const in11 = gi('準備情報-0行.json', (d) => { d.categories.アカウント.accounts = []; });
  check('info はアカウント.accounts が 0 行だと出す', in11.status === 1 && /アカウント\.accounts が 0 行/.test(in11.stdout), in11.stdout);
  w('準備情報-壊れ.json', '{ "meta": ');
  check('info は JSON でないファイルを 2 にする', run('info', '準備情報-壊れ.json').status === 2);
  check('info は準備情報.json の引数がないと 2', run('info').status === 2);

  // accounts の土台の実行(md なし)
  check('accounts - は、アカウント.accounts が埋まり、アカウント.usages が 0 行の準備情報を合格にする', run('accounts', '-', '準備情報-土台.json').status === 0);
  wi('準備情報-土台-違う.json', BASE, (d) => {
    const a = d.categories.アカウント.accounts;
    a[1] = acct('Store_Manager', { team: '', passwordVar: 'E2E_USER_MANAGER_PASSWORD' });
    a[0].howToAdd = '<足し方>';
    a.push(acct('clerk', { username: 'e2e-clerk2' }));
  });
  const ab = run('accounts', '-', '準備情報-土台-違う.json');
  check('accounts - は、空の欄と「<…>」のままの欄、形の違う e2e の名前、同じ e2e の名前、e2e の名前と合わないパスワードの変数を出す', ab.status === 1 && /Store_Manager: 欄 team が空か/.test(ab.stdout) && /clerk: 欄 howToAdd が空か「<…>」のまま/.test(ab.stdout) && /Store_Manager: e2e の名前が、英小文字と数字と - だけの字でない/.test(ab.stdout) && /clerk: e2e の名前が 2 行以上にある/.test(ab.stdout) && /Store_Manager: パスワードの変数が「E2E_USER_MANAGER_PASSWORD」で、E2E_USER_STORE_MANAGER_PASSWORD でない/.test(ab.stdout), ab.stdout);
  wi('準備情報-土台-呼び名.json', BASE, (d) => { d.categories.アカウント.usages = [use('店員', 'clerk-south', '店員', 'なし', ['TC-001'])]; });
  const an = run('accounts', '-', '準備情報-土台-呼び名.json');
  check('accounts - は、アカウント.usages の行の e2e の名前がアカウント.accounts にないと出す', an.status === 1 && /アカウント\.usages clerk-south: e2e の名前が、アカウント\.accounts にない/.test(an.stdout), an.stdout);
  wi('準備情報-土台-全体なし.json', BASE, (d) => { delete d.categories.アカウント.accounts; });
  const az = run('accounts', '-', '準備情報-土台-全体なし.json');
  check('accounts - は、配列 アカウント.accounts がないと出す', az.status === 1 && /配列 アカウント\.accounts がない/.test(az.stdout), az.stdout);
  // 呼び名が仮-番号で、欄 notCreated を持つ行(テストケースが利用者を決めていない行)は、アカウント.accounts に名前がなくてよい。
  wi('準備情報-土台-作らない.json', BASE, (d) => { d.categories.アカウント.usages = [use('仮-3 の利用者', 'kari-3', 'なし', 'なし', ['TC-009'], { status: 'まだ', notCreated: 'テストケースが利用者を決めていない(仮-3)' })]; });
  const ak = run('accounts', '-', '準備情報-土台-作らない.json');
  check('accounts は、呼び名が仮-番号で notCreated を持つ行を、アカウント.accounts の名前の確かめから除く', ak.status === 0, ak.stdout);
  wi('準備情報-土台-作らない-違う.json', BASE, (d) => { d.categories.アカウント.usages = [use('店員', 'kari-3', '店員', 'なし', ['TC-009'], { status: 'まだ', notCreated: 'テストケースが利用者を決めていない' })]; });
  const ak2 = run('accounts', '-', '準備情報-土台-作らない-違う.json');
  check('accounts は、呼び名が仮-番号でない notCreated の行は除かずに出す', ak2.status === 1 && /アカウント\.usages kari-3: e2e の名前が/.test(ak2.stdout), ak2.stdout);
  // accounts の md ありの実行(例 1 の続き): アカウント.usages の e2e の名前が、アカウント.accounts にあるかを見る。
  wi('準備情報-全体あり.json', people(US1(), DS1()));
  check('accounts は md ありで、アカウント.usages の e2e の名前がすべてアカウント.accounts にある準備情報を合格にする', run('accounts', '元/テストケース-結合.md', '準備情報-全体あり.json').status === 0);
  wi('準備情報-全体あり-抜け.json', people(US1(), DS1()), (d) => { d.categories.アカウント.accounts = d.categories.アカウント.accounts.filter((r) => r.e2eName !== 'manager'); });
  const am = run('accounts', '元/テストケース-結合.md', '準備情報-全体あり-抜け.json');
  check('accounts は md ありで、アカウント.accounts にない e2e の名前を出す', am.status === 1 && /アカウント\.usages manager: e2e の名前が、アカウント\.accounts にない/.test(am.stdout) && !/shop-clerk: e2e の名前が/.test(am.stdout), am.stdout);

  // verified の土台の実行と、アカウント.accounts
  const login = (names, extra = []) => report([...names.map((e) => [['ログイン', `${e} でログインする`], 'passed']), ...extra]);
  w('results/setup/report-土台.json', login(['clerk', 'store-manager']));
  w('results/prep/report-土台.json', report([]));
  check('verified は土台で、アカウント.accounts の行ごとのログインのテストが合格し、usages と requiredData が 0 行の準備情報を合格にする', run('verified', '準備情報-土台.json', '土台', 'results/setup/report-土台.json', 'results/prep/report-土台.json').status === 0);
  w('results/setup/report-土台-抜け.json', login(['clerk'], [[['ログイン', 'store-manager でログインする'], 'failed']]));
  wi('準備情報-土台-まだ.json', BASE, (d) => { d.categories.アカウント.accounts[0].status = 'まだ'; });
  const vb = run('verified', '準備情報-土台-まだ.json', '土台', 'results/setup/report-土台-抜け.json', 'results/prep/report-土台.json');
  check('verified は、アカウント.accounts の「まだ」と、落ちたログインのテストを根拠にした「できている」を出す', vb.status === 1 && /アカウント\.accounts clerk: 状態が「まだ」/.test(vb.stdout) && /アカウント\.accounts store-manager: 状態が「できている」で、合格した「store-manager でログインする」のテストが report にない/.test(vb.stdout), vb.stdout);
  wi('準備情報-土台-配列なし.json', BASE, (d) => { delete d.categories.アカウント.usages; delete d.categories.データ.requiredData; });
  const vt = run('verified', '準備情報-土台-配列なし.json', '土台', 'results/setup/report-土台.json', 'results/prep/report-土台.json');
  check('verified は、配列 アカウント.usages と データ.requiredData がないと出す', vt.status === 1 && /配列 アカウント\.usages がない/.test(vt.stdout) && /配列 データ\.requiredData がない/.test(vt.stdout), vt.stdout);
  check('verified は JSON でない準備情報を 2 にする', run('verified', '準備情報-壊れ.json', '土台', 'results/setup/report-土台.json', 'results/prep/report-土台.json').status === 2);
  const vm = run('verified', '準備情報-全体あり.json', '結合', 'results/setup/report.json', 'results/prep/report.json');
  check('verified は md ありで、アカウント.accounts の行のログインのテストがないと出す', vm.status === 1 && /アカウント\.accounts shop-clerk: 状態が「できている」で、合格した「shop-clerk でログインする」/.test(vm.stdout), vm.stdout);

  // urls の土台の実行(md なし): auth.setup は準備情報の 2 つの URL だけを開き、ほかのファイルは URL を開かない。
  for (const d of ['tests', 'prep', 'services', '.e2e/try-files']) rm(d);
  w('tests/auth.setup.e2e.ts', "import { test } from 'e2e';\ntest('clerk でログインする', async ({ app }) => {\n  await app.goto('/login');\n  await app.goto('/orders');\n});\n");
  w('prep/data.ts', "import { DatabaseSync as CrudDatabaseSync } from 'node:sqlite';\nexport const kind = typeof CrudDatabaseSync;\n");
  check('urls - は、auth.setup が準備情報の 2 つの URL だけを開く土台を合格にする', run('urls', '-', '準備情報-土台.json').status === 0);
  w('tests/準備の確かめ-土台.e2e.ts', "import { test } from 'e2e';\ntest.describe('[準備] テスト用の DB の操作', () => {\n  test('作成: 極端な値の行を足して読める', async ({ app }) => {\n    await app.goto('/orders');\n  });\n});\n");
  w('tests/auth.setup.e2e.ts', "import { test } from 'e2e';\ntest('clerk でログインする', async ({ app }) => {\n  await app.goto('/admin');\n});\n");
  const uu = run('urls', '-', '準備情報-土台.json');
  check('urls - は、テストのファイルが開く URL と、auth.setup が開く準備情報にない URL を出す', uu.status === 1 && /tests\/準備の確かめ-土台\.e2e\.ts:4: \/orders\(テストケースの ID を持たない部品は URL を開かない\)/.test(uu.stdout) && /tests\/auth\.setup\.e2e\.ts:3: \/admin\(auth\.setup が開いてよい URL: \/login、\/orders\)/.test(uu.stdout), uu.stdout);
  for (const d of ['tests', 'prep']) rm(d);

  // crud
  const CRUD = ['作成: 極端な値の行を足して読める', '読み取り: 行を読み、数え、表と列の一覧を調べられる', '更新: 行の値を変えて読める', '削除: 目印を持つ行だけを消し、件数が前と同じに戻る', '誤り: 受け付けなかった行と DB の理由を返し、ほかの行を続ける'];
  const G = '[準備] テスト用の DB の操作';
  w('results/prep/report-crud.json', report(CRUD.map((t) => [[G, t], 'passed'])));
  check('crud は群「[準備] テスト用の DB の操作」の 5 つのテストがすべて合格した report を合格にする', run('crud', 'results/prep/report-crud.json').status === 0);
  w('results/prep/report-crud-違う.json', report([...CRUD.slice(1).map((t, i) => [[G, t], i === 0 ? 'failed' : 'passed']), [['[準備] 結合-TC-001', CRUD[0]], 'passed']]));
  const cr = run('crud', 'results/prep/report-crud-違う.json');
  check('crud は、ないテスト(別の群の同じ題名は数えない)と、落ちたテストを出す', cr.status === 1 && /テスト「作成: 極端な値の行を足して読める」がない/.test(cr.stdout) && /読み取り: 行を読み、数え、表と列の一覧を調べられる: failed/.test(cr.stdout), cr.stdout);
  check('crud は report の引数がないと 2', run('crud').status === 2);
  const SIX = '作成: 値なしの行を作らない(値なしを許す列が、主キーと確かめに使う列とほかの必須の列のほかにない)';
  w('results/prep/report-crud-6.json', report([...CRUD.map((t) => [[G, t], 'passed']), [[G, SIX], 'passed']]));
  check('crud は、値なしを入れる列がないときの 6 つ目のテストが合格した report を合格にする', run('crud', 'results/prep/report-crud-6.json').status === 0);
  w('results/prep/report-crud-6-落ちた.json', report([...CRUD.map((t) => [[G, t], 'passed']), [[G, SIX], 'failed']]));
  const c6 = run('crud', 'results/prep/report-crud-6-落ちた.json');
  check('crud は、落ちた 6 つ目のテストを出す', c6.status === 1 && c6.stdout.includes(SIX), c6.stdout);

  // teardown: 雛形の順(利用者を作る → before → removeLoginRows → after → removeTestUsers → 写しを作って DB を消す)のサービスを、node:sqlite で実際に動かす。
  {
    const { DatabaseSync } = await import('node:sqlite');
    const SVC = `import { removeTestUsers, KEEP_USERS } from '../prep/data.ts';
const before = 1; /* logs/counts.json に before を書く */
const after = 1; /* logs/counts.json に after を書く */
writeCounts({ before, after });
await removeTestUsers(conn, KEEP_USERS);
docker(['compose', '-p', 'shop-e2e', 'down', '-v']);
`;
    // 雛形の prep/data.ts の KEEP_USERS と removeTestUsers の見本。ユーザー名の頭が e2e- の利用者のうち、keep にない利用者だけを消す(node:sqlite の DB を conn に受ける)。
    const PREP = `export const KEEP_USERS = ['admin', 'e2e-keeper'];
export async function removeTestUsers(conn, keep) {
  const gone = conn.prepare("SELECT username FROM users WHERE username LIKE 'e2e-%'").all().map((r) => r.username).filter((u) => !keep.includes(u));
  const del = conn.prepare('DELETE FROM users WHERE username = ?');
  for (const u of gone) del.run(u);
  return gone.length;
}
`;
    // 準備情報の アカウント.accounts: e2e が作る店員 e2e-clerk と店長 e2e-boss、既にある管理者 admin、ユーザーが足した e2e-keeper。
    const TD_ACCOUNTS = [
      acct('clerk'), acct('boss'),
      acct('admin', { kind: '既にある利用者', use: '使わない: パスワードのファイルが渡されていない', username: 'admin', howCreated: '既にある(README.md)' }),
      acct('keeper', { username: 'e2e-keeper', howCreated: 'ユーザーが足した(step 5-2)' }),
    ];
    const tdInfo = (o = {}) => { const i = infoBase(); i.categories.アカウント.accounts = o.accounts ?? TD_ACCOUNTS; i.categories.データ.db.command = v(o.live ?? '.e2e-db/test.db'); i.categories.データ.counting.dbFile = v(o.copy ?? 'logs/counts-db.sqlite'); if (o.kind) i.categories.データ.db.kind = v(o.kind); if (o.shape) i.categories.環境.shape.shape = v(o.shape); w('準備情報-td.json', JSON.stringify(i)); return '準備情報-td.json'; };
    rm('services'); rm('prep'); rm('.e2e-db'); rm('logs');
    w('prep/data.ts', PREP);
    w('services/db.ts', SVC);
    // 雛形のサービスの止まるときの処理を、ファイルの DB で実際に行う。removeTestUsers は、prep/data.ts と同じ字を .mjs に写して読み、実際に呼ぶ。
    w('prep-sample/data.mjs', PREP);
    const sample = await import(new URL(`file://${path.join(tmp, 'prep-sample/data.mjs')}`).href);
    fs.mkdirSync(path.join(tmp, '.e2e-db'), { recursive: true });
    fs.mkdirSync(path.join(tmp, 'logs'), { recursive: true });
    const live = path.join(tmp, '.e2e-db/test.db');
    const db = new DatabaseSync(live);
    db.exec("CREATE TABLE users (username TEXT PRIMARY KEY); INSERT INTO users VALUES ('admin');");
    // 利用者を作る(サービスの起動の 1)。
    db.exec("INSERT INTO users VALUES ('e2e-clerk'), ('e2e-boss'), ('e2e-keeper');");
    const made = db.prepare("SELECT count(*) AS n FROM users WHERE username LIKE 'e2e-%'").get().n;
    const removed = await sample.removeTestUsers(db, sample.KEEP_USERS);
    const left = db.prepare('SELECT username FROM users ORDER BY username').all().map((r) => r.username).join(',');
    db.close();
    check('teardown の見本: removeTestUsers は e2e- の利用者のうち KEEP_USERS にない 2 人を消し、KEEP_USERS の e2e-keeper と admin は残る', made === 3 && removed === 2 && left === 'admin,e2e-keeper', `${made} ${removed} ${left}`);
    const copy = path.join(tmp, 'logs/counts-db.sqlite');
    fs.copyFileSync(live, copy);
    const cdb = new DatabaseSync(copy);
    cdb.exec('DELETE FROM users');
    cdb.close();
    const tdMid = run('teardown', tdInfo());
    check('teardown は、止めたあとに DB のファイルが残っていると違反にする', tdMid.status === 1 && /テスト用の DB のファイルが、止めたあとに残っている/.test(tdMid.stdout), tdMid.stdout);
    fs.rmSync(live);
    const tdOk = run('teardown', tdInfo());
    check('teardown は、利用者を消し、写しを残して DB のファイルを消したサービスを合格にする', tdOk.status === 0, tdOk.stdout);
    check('teardown の見本: 表の写しは表を持ち、行を持たない', (() => { const x = new DatabaseSync(copy, { readOnly: true }); const t = x.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().length; const n = x.prepare('SELECT count(*) AS n FROM users').get().n; x.close(); return t === 1 && n === 0; })());
    const tdNoCopy = run('teardown', tdInfo({ copy: 'なし' }));
    check('teardown は、sqlite で表の写しを指さない dbFile を違反にする', tdNoCopy.status === 1 && /表の写し/.test(tdNoCopy.stdout), tdNoCopy.stdout);
    w('services/db.ts', 'const after = 1; /* after */\nwriteCounts({ after });\n');
    const tdNoCall = run('teardown', tdInfo());
    check('teardown は、removeTestUsers を呼ばないサービスを違反にする', tdNoCall.status === 1 && /removeTestUsers を呼ぶサービスがない/.test(tdNoCall.stdout), tdNoCall.stdout);
    w('services/db.ts', 'await removeTestUsers(conn);\nconst after = 1;\nwriteCounts({ after });\n');
    const tdEarly = run('teardown', tdInfo());
    check('teardown は、after を書く前に removeTestUsers を呼ぶサービスを違反にする', tdEarly.status === 1 && /書く前に呼んでいる/.test(tdEarly.stdout), tdEarly.stdout);
    rm('prep');
    w('services/db.ts', SVC);
    const tdNoFn = run('teardown', tdInfo());
    check('teardown は、prep/data.ts に removeTestUsers がないと違反にする', tdNoFn.status === 1 && /removeTestUsers がない/.test(tdNoFn.stdout), tdNoFn.stdout);
    w('prep/data.ts', PREP);
    check('teardown は、コンテナの DB で down -v を持つサービスを合格にする', run('teardown', tdInfo({ kind: 'postgres' })).status === 0);
    w('services/db.ts', SVC.replace("'down', '-v'", "'down'"));
    const tdKeep = run('teardown', tdInfo({ kind: 'postgres' }));
    check('teardown は、コンテナの DB をボリュームごと消さないサービスを違反にする', tdKeep.status === 1 && /ボリュームごと消す/.test(tdKeep.stdout), tdKeep.stdout);
    check('teardown は、起動済みのテスト専用の環境では DB を消すことを求めない', run('teardown', tdInfo({ kind: 'postgres', shape: '起動済みのテスト専用の環境を使う' })).status === 0);
    // supabase のテスト用の環境(例: 予約の受付)は、supabase stop --no-backup でボリュームごと消す。
    w('services/db.ts', SVC.replace("docker(['compose', '-p', 'shop-e2e', 'down', '-v']);", "run('npx', ['supabase', 'stop', '--project-id', 'shop-e2e', '--no-backup']);"));
    const tdSb = run('teardown', tdInfo({ kind: 'postgres' }));
    check('teardown は、supabase stop … --no-backup を持つサービスを合格にする', tdSb.status === 0, tdSb.stdout);
    w('services/db.ts', SVC.replace("docker(['compose', '-p', 'shop-e2e', 'down', '-v']);", "run('npx', ['supabase', 'stop', '--project-id', 'shop-e2e']);"));
    const tdSbKeep = run('teardown', tdInfo({ kind: 'postgres' }));
    check('teardown は、--no-backup のない supabase stop を違反にする', tdSbKeep.status === 1 && /ボリュームごと消す/.test(tdSbKeep.stdout), tdSbKeep.stdout);
    w('services/db.ts', SVC);
    // KEEP_USERS: 既にある利用者とユーザーが足した利用者のユーザー名を持つ。
    w('prep/data.ts', PREP.replace("['admin', 'e2e-keeper']", "['admin']"));
    const tdNoKeeper = run('teardown', tdInfo({ kind: 'postgres' }));
    check('teardown は、ユーザーが足した利用者のユーザー名が KEEP_USERS にないと違反にする', tdNoKeeper.status === 1 && /keeper のユーザー名「e2e-keeper」が、KEEP_USERS にない/.test(tdNoKeeper.stdout) && !/admin のユーザー名/.test(tdNoKeeper.stdout), tdNoKeeper.stdout);
    w('prep/data.ts', PREP.replace("['admin', 'e2e-keeper']", "['e2e-keeper']"));
    const tdNoAdmin = run('teardown', tdInfo({ kind: 'postgres' }));
    check('teardown は、既にある利用者のユーザー名が KEEP_USERS にないと違反にする(use が使わないの行も)', tdNoAdmin.status === 1 && /admin のユーザー名「admin」が、KEEP_USERS にない/.test(tdNoAdmin.stdout), tdNoAdmin.stdout);
    w('prep/data.ts', PREP);
    const tdUndecided = run('teardown', tdInfo({ kind: 'postgres', accounts: [...TD_ACCOUNTS, acct('dev', { kind: '既にある利用者', use: '使わない: パスワードのファイルが渡されていない', username: 'テストケースが決めていない: 仮-13', howCreated: '既にある(TC-004 の準備がパスワードを字のまま書く)' })] }));
    check('teardown は、ユーザー名が「テストケースが決めていない: <仮-番号>」の既にある利用者を KEEP_USERS に求めない', tdUndecided.status === 0, tdUndecided.stdout);
    w('prep/data.ts', PREP.replace("export const KEEP_USERS = ['admin', 'e2e-keeper'];", "export const KEEP_USERS: string[] = [\n  'admin', // 既にある管理者\n  \"e2e-keeper\",\n];"));
    const tdTyped = run('teardown', tdInfo({ kind: 'postgres' }));
    check('teardown は、型と改行とコメントを持つ KEEP_USERS の配列も読む', tdTyped.status === 0, tdTyped.stdout);
    w('prep/data.ts', PREP.replace("export const KEEP_USERS = ['admin', 'e2e-keeper'];\n", ''));
    const tdNoArr = run('teardown', tdInfo({ kind: 'postgres', accounts: [acct('clerk')] }));
    check('teardown は、prep/data.ts に KEEP_USERS がないと違反にする', tdNoArr.status === 1 && /KEEP_USERS\(export const KEEP_USERS = \[\.\.\.\]\)がない/.test(tdNoArr.stdout), tdNoArr.stdout);
    w('prep/data.ts', PREP);
    check('teardown は、準備情報の引数がないと 2', run('teardown').status === 2);
    rm('services'); rm('prep'); rm('.e2e-db'); rm('logs');
  }
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
for (const f of failures) console.log(`失敗: ${f}`);
console.log(failures.length > 0 ? `失敗の数: ${failures.length}` : '成功');
process.exit(failures.length > 0 ? 1 : 0);
