#!/usr/bin/env node
// 目的: build-preparation-info.mjs が、準備情報.json を形で確かめ、合わない欄ごとに 1 行を出して止まり、合うときだけ準備情報の HTML を書くことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の build-preparation-info.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
// HTML を作るテストは、このスキルのツールのフォルダ .tools/node_modules に eta と minisearch があるときだけ実行する。
import '../../../共通/scripts/tests/テストの準備.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { CATEGORY_NAMES, SCHEMA, validate } from '../../../共通/scripts/build-preparation-info.mjs';
import { AJV_SKIP } from './ajv-skip.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '../../共通/scripts/build-preparation-info.mjs');
const MODULES = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '.tools', 'node_modules');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'build-info-test-'));
const failures = [];
const check = (name, ok, out = '') => { if (!ok) failures.push(`${name}${out ? `\n${out}` : ''}`); };
const run = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8' });

// 準備情報.json の最小の形(架空のアプリ「注文の店」)。SCHEMA に合い、info の確かめも通る値を持つ。
const EV = [{ source: { file: 'README.md', line: 1 } }];
const v = (value) => ({ value, evidence: EV });
const PART_KINDS = ['マウスを重ねると出る操作', '確認のダイアログ', '遅れて出る表示', '表示し終わったことの見分け方', '一覧を絞り込む操作'];
const minimal = () => ({
  meta: { title: '注文の店 E2E テスト準備情報', subtitle: SCHEMA.properties.meta.properties.subtitle.enum[0], app: '注文の店', sources: ['README.md'] },
  プロジェクトが持つ部品: [{ file: 'lib/users.mjs', template: 'lib/users.mjs の雛形', version: '1.0.0', wrote: '利用者を管理の API で追加する形に書いた', lastCheck: '合格' }],
  categories: {
    環境: { shape: { shape: v('実行のたびに立てて止める'), runningUrl: v('なし') }, facts: [], processes: [] },
    ログイン: { urls: { loginUrl: v('/login'), homeUrl: v('/orders') }, facts: [], elements: [] },
    アカウント: { usersFile: v('e2e/secrets/users.env'), addMethod: v('e2e の seed で追加する'), roles: [{ id: 'role-1', name: '店員', description: '注文を扱う', evidence: EV }] },
    画面: { language: { locale: v('ja-JP'), configSpec: v("web({ browser: 'chromium', locale: 'ja-JP' })") }, facts: [{ id: 'path-head', name: '公開パスの頭', value: 'なし', evidence: EV }], screens: [], caseScreens: [] },
    画面の部品: { components: PART_KINDS.map((k, i) => ({ id: `c${i}`, name: k, structure: '画面の中の部品', locator: "getByRole('button')", wait: '出るまで待つ', quirk: 'なし', evidence: EV })) },
    データ: {
      kinds: [],
      db: { kind: v('sqlite'), command: v('sqlite3 work/.e2e-db/test.db'), checkColumn: v('orders: note'), marker: v('E2E-') },
      counting: { listQuery: v("SELECT name FROM sqlite_master WHERE type = 'table'"), dbFile: v('なし') },
      cleanupRows: [], dbAccess: [], states: [], requiredData: [],
    },
    アプリの前提: { premises: [] },
    テストの実行: { commands: [{ id: 'run-all', name: 'すべてのテストを実行する', command: 'npm run e2e', cwd: 'e2e', status: '確かめていない', evidence: EV }], rules: [], outsideSandbox: [] },
    根拠: { files: [{ id: 'readme', name: 'README.md', what: '起動の手順', ref: 'README.md', evidence: EV }] },
    情報の置き場所: { locations: [] },
    初回の準備: { prerequisites: [], steps: [] },
    依存と外部サービス: { deps: [] },
    既知の初期状態: { facts: [] },
    確認の方法: { checks: [{ id: 'login', name: 'ログインできる', status: 'まだ', result: 'まだ実行していない', evidence: EV }], next: [] },
    つまずきやすい点: { pitfalls: [] },
    用語: { terms: [] },
  },
});
// e2e のフォルダを作り、info/準備情報.json を書いて、e2e のフォルダのパスを返す。
let n = 0;
const e2eDir = (data) => {
  const dir = path.join(tmp, `app-${n++}`, 'e2e');
  fs.mkdirSync(path.join(dir, 'info'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'package.json'), '{ "private": true }\n');
  fs.writeFileSync(path.join(dir, 'info', '準備情報.json'), typeof data === 'string' ? data : JSON.stringify(data, null, 2));
  return dir;
};

test('準備情報の形の確かめと、HTML の書き出しのすべての確かめが合格する', { skip: AJV_SKIP }, async () => {
try {
  // validate
  const ok = validate(minimal());
  check('validate は最小の準備情報で空の配列を返す', Array.isArray(ok) && ok.length === 0, ok.join('\n'));
  check('最小の準備情報は 16 のカテゴリーを持つ', Object.keys(minimal().categories).length === 16 && CATEGORY_NAMES.length === 16);
  const d1 = minimal();
  delete d1.categories.画面.language.configSpec;
  delete d1.meta.app;
  const e1 = validate(d1);
  // 欠けた欄を、欄の道と名前を持つ違反の文で返すことを確かめるため
  check('validate は欄が欠けると違反を返す', e1.some((x) => /\$\.categories\.画面\.language: 欄 configSpec がない/.test(x)) && e1.some((x) => /\$\.meta: 欄 app がない/.test(x)), e1.join('\n'));
  const d2 = minimal();
  d2.categories.テストの実行.commands[0].status = '通った';
  d2.categories.確認の方法.checks[0].status = '作らない';
  const e2 = validate(d2);
  // 決まっていない状態の値を、選べる値を並べた違反の文で返すことを確かめるため
  check('validate は状態が「できている」「まだ」「確かめていない」のほかだと違反を返す', e2.some((x) => /commands\[0\]\.status: "通った" は できている、まだ、確かめていない のどれでもない/.test(x)) && e2.some((x) => /checks\[0\]\.status: "作らない"/.test(x)), e2.join('\n'));
  const d3 = minimal();
  d3.meta.title = '注文の店の準備';
  const e3 = validate(d3);
  // 題名の違反を、今の題名と求める題名を持つ 1 件の文で返すことを確かめるため
  check('validate は題名が「<app> E2E テスト準備情報」でないと違反を返す', e3.length === 1 && /\$\.meta\.title: 「注文の店の準備」が「注文の店 E2E テスト準備情報」でない/.test(e3[0]), e3.join('\n'));

  // DB に入るコマンドの形(postgres、mysql、sqlserver は JSON の配列)
  const dbOf = (kind, command) => { const d = minimal(); d.categories.データ.db.kind = v(kind); d.categories.データ.db.command = v(command); return validate(d); };
  const single = dbOf('postgres', "['docker', 'exec', '-i', 'shop-e2e-db', 'psql']");
  // 単引用符の配列を渡すと、二重引用符で直すことを書いた行が出るのを確かめるため
  check('validate は、データ.db.command が単引用符の配列のとき、直し方を添えて出す', single.length === 1 && /db\.command\.value: .*JSON の配列として読めない。直し方: .*二重引用符の JSON の配列/.test(single[0]), single.join('\n'));
  const json = dbOf('mysql', JSON.stringify(['docker', 'exec', '-i', 'rooms-e2e-db', 'mariadb', '-u', 'root', 'rooms']));
  check('validate は、データ.db.command が二重引用符の JSON の配列のとき合格にする', json.length === 0, json.join('\n'));
  check('validate は、データ.db.command が空の配列か文字でない要素を持つときを出す', dbOf('sqlserver', '[]').length === 1 && dbOf('sqlserver', '["sqlcmd", 1]').length === 1);
  const file = dbOf('sqlite', 'work/.e2e-db/test.db');
  check('validate は、kind が sqlite のとき、db.command を JSON の配列として求めない', file.length === 0, file.join('\n'));

  // 公開パスの頭と画面のパス
  const headed = (head, change) => { const d = minimal(); d.categories.画面.facts[0].value = head; if (change) change(d.categories); return validate(d); };
  const noHead = minimal();
  noHead.categories.画面.facts = [];
  const eh0 = validate(noHead);
  // 「公開パスの頭」の行がないと、行の数と直し方が出ることを確かめるため
  check('validate は、画面.facts に行「公開パスの頭」がないときを出す', eh0.length === 1 && /画面\.facts: 行「公開パスの頭」が 0 行ある.*直し方:/.test(eh0[0]), eh0.join('\n'));
  const eh1 = headed('/app', (c) => { c.ログイン.urls.loginUrl = v('/login'); c.ログイン.urls.homeUrl = v('/orders'); });
  check('validate は、公開パスの頭が /app のとき、/app で始まらない ログイン.urls の 2 つの URL を、直し方を添えて出す', eh1.length === 2 && eh1.some((x) => /loginUrl\.value: 「\/login」が、公開パスの頭 \/app で始まらない。直し方: /.test(x)) && eh1.some((x) => /homeUrl\.value: /.test(x)), eh1.join('\n'));
  const eh2 = headed('/app', (c) => { c.ログイン.urls.loginUrl = v('/app/login'); c.ログイン.urls.homeUrl = v('/app?tab=home'); });
  check('validate は、公開パスの頭で始まる画面のパスを合格にする', eh2.length === 0, eh2.join('\n'));
  const eh3 = headed('なし', (c) => { c.ログイン.urls.loginUrl = v('/rooms'); });
  check('validate は、公開パスの頭が「なし」のとき、url の頭を求めない', eh3.length === 0, eh3.join('\n'));
  const eh4 = headed('/app/');
  // 公開パスの頭が / で終わると、その値と正しい形が出ることを確かめるため
  check('validate は、公開パスの頭が / で終わるときを出す', eh4.length === 1 && /「\/app\/」が、\/ で始まり \/ で終わらないパス/.test(eh4[0]), eh4.join('\n'));

  // 画面の一覧(画面.screens): 形に残す欄で、公開パスの頭で始まらない url を出す。# のあとの字は、頭のあとの / と ? と同じに扱う
  const scrRow = (url) => ({ id: 'screen-1', name: '部屋の一覧', url, howToReach: 'メニュー', paramSource: 'なし', opened: 'できている', evidence: EV });
  const es1 = headed('/app', (c) => { c.ログイン.urls.loginUrl = v('/app/login'); c.ログイン.urls.homeUrl = v('/app/rooms'); c.画面.screens = [scrRow('/rooms')]; });
  // 公開パスの頭を持たない url が、欄の場所と直し方つきで出ることを確かめるため
  check('validate は、公開パスの頭で始まらない 画面.screens の url を、直し方を添えて出す', es1.length === 1 && /画面\.screens\[0\]\.url: 「\/rooms」が、公開パスの頭 \/app で始まらない。直し方: /.test(es1[0]), es1.join('\n'));
  const es2 = headed('/app', (c) => { c.ログイン.urls.loginUrl = v('/app#/login'); c.ログイン.urls.homeUrl = v('/app/rooms'); c.画面.screens = [scrRow('/app#/rooms'), scrRow('/app/rooms/:id')]; });
  check('validate は、頭のあとが # の url と、頭で始まる 画面.screens の url を合格にする', es2.length === 0, es2.join('\n'));
  const es3 = headed('/app', (c) => { c.ログイン.urls.loginUrl = v('/apps/login'); c.ログイン.urls.homeUrl = v('/app/rooms'); });
  // /apps は /app の下と数えず、違反に出ることを確かめるため
  check('validate は、/apps/login を、頭 /app で始まらない url として出す', es3.length === 1 && /loginUrl\.value: 「\/apps\/login」/.test(es3[0]), es3.join('\n'));
  const noScreens = minimal();
  delete noScreens.categories.画面.screens;
  check('validate は、画面.screens の欄がないときを出す', validate(noScreens).some((x) => /\$\.categories\.画面: 欄 screens がない/.test(x)));
  const roleOld = minimal();
  roleOld.categories.アカウント.roles = [{ id: 'role-1', name: '店員', canDo: '注文を扱う', evidence: EV }];
  check('validate は、役割の行の欄 description がなく canDo があるときを出す', validate(roleOld).some((x) => /roles\[0\]: 欄 description がない/.test(x)) && validate(roleOld).some((x) => /決まっていない欄 canDo/.test(x)));
  const roleRef = minimal();
  roleRef.categories.アカウント.roles = [{ id: 'role-1', name: '店員', description: '注文を扱う', ref: 'src/auth/roles.ts', evidence: EV }];
  check('validate は、役割の行の ref(任意)を合格にする', validate(roleRef).length === 0, validate(roleRef).join('\n'));

  // 起動済みの環境をテストに使う許し
  const running = (allowed) => { const d = minimal(); d.categories.環境.shape.shape = v('起動済みのテスト専用の環境を使う'); d.categories.環境.shape.runningUrl = v('http://127.0.0.1:4100/health'); if (allowed) d.categories.環境.facts = [{ id: 'running-allowed', name: '起動済みの環境をテストに使う許し', value: allowed, evidence: EV }]; return validate(d); };
  const er0 = running(null);
  // 起動済みの環境の許しの行がないと、直し方つきで出ることを確かめるため
  check('validate は、起動済みの環境を使う形で、許しの行がないときを出す', er0.length === 1 && /環境\.facts: 起動済みのテスト専用の環境を使う形なのに.*直し方:/.test(er0[0]), er0.join('\n'));
  check('validate は、許しの行が引用かユーザーの答えを持たないときを出す', running('許されていると思う').length === 1);
  check('validate は、依頼の文、決まりのファイルの行、会話、ユーザーの答えの許しを合格にする', running('依頼の文: 「テストには、立ち上がっている検証用の環境を使って」').length === 0 && running('docs/開発の手順.md:20: 「E2E テストは、検証用の環境を使ってよい」').length === 0 && running('会話: 「立ち上がっている検証用の環境で E2E を流して」').length === 0 && running('ユーザーの答え: 使う').length === 0);
  const d4 = minimal();
  d4.categories.根拠.files[0].evidence = [{ source: { file: 'README.md', line: 1 }, verified: { command: 'npm ci', exitCode: 0, at: '2026-12-01' } }];
  const e4 = validate(d4);
  // 根拠の形の違反を、根拠の道を持つ文で返すことを確かめるため
  check('validate は根拠が source と verified の両方を持つと違反を返す', e4.some((x) => /files\[0\]\.evidence\[0\]: source か verified のどちらか 1 つだけを持つ形に合わない/.test(x)), e4.join('\n'));

  const d5 = minimal();
  d5.categories.確認の方法.checks[0].result = 'まだ(step 5-1 で確かめる)';
  const e5 = validate(d5);
  // 手順書の番号を、見つけた番号を持つ 1 件の違反の文で返すことを確かめるため
  check('validate は文字の欄に「step <数>-<数>」があると違反を返す', e5.length === 1 && /checks\[0\]\.result: 人が読む欄に手順書の番号「step 5-1」がある/.test(e5[0]), e5.join('\n'));

  // アカウントは usersFile と addMethod だけを持ち、利用者の ID、役割、変数の名前を持たない。
  const d6 = minimal();
  delete d6.categories.アカウント.usersFile;
  delete d6.categories.アカウント.addMethod;
  const e6 = validate(d6);
  // アカウントの 2 つの欄の欠けを、欄ごとの違反の文で返すことを確かめるため
  check('validate は アカウント.usersFile と アカウント.addMethod の欠けを違反にする', e6.some((x) => /\$\.categories\.アカウント: 欄 usersFile がない/.test(x)) && e6.some((x) => /\$\.categories\.アカウント: 欄 addMethod がない/.test(x)), e6.join('\n'));
  const d7 = minimal();
  d7.categories.アカウント.accounts = [{ id: 'clerk', name: '店員', e2eName: 'clerk', evidence: EV }];
  d7.categories.アカウント.passwordFile = v('ない');
  const e7 = validate(d7);
  // 前の形の欄を、決まっていない欄の違反の文で返すことを確かめるため
  check('validate は前の形の欄 accounts と passwordFile を違反にする', e7.some((x) => /決まっていない欄 accounts/.test(x)) && e7.some((x) => /決まっていない欄 passwordFile/.test(x)), e7.join('\n'));
  for (const p of ['secrets/users.env', '/srv/someone/e2e-passwords.txt', 'e2e/secrets/generated.env']) {
    const d = minimal();
    d.categories.アカウント.usersFile = v(p);
    // usersFile の値の違反を、選べる値を並べた文で返すことを確かめるため
    check(`validate は e2e/secrets/users.env でない usersFile「${p}」を違反にする`, validate(d).some((x) => /usersFile\.value: .* のどれでもない/.test(x)));
  }
  for (const [m, ok] of [['サービスが起動のときに、管理の API で追加する', true], ['テストの中で作る', true], ['追加できない: アプリの標準の文書が利用者を追加することを禁じる', true], ['追加できない: ', false], ['手で追加する', false], ['', false]]) {
    const d = minimal();
    d.categories.アカウント.addMethod = v(m);
    const e = validate(d);
    // addMethod の値の違反を、形の違反の文で返すことを確かめるため
    check(`validate は addMethod「${m}」を${ok ? '受け付ける' : '違反にする'}`, ok ? e.length === 0 : e.some((x) => /addMethod\.value: 形 .* に合わない/.test(x)), e.join('\n'));
  }

  const d8 = minimal();
  d8.プロジェクトが持つ部品[0].lastCheck = 'たぶん合格';
  d8.プロジェクトが持つ部品[0].version = '1.0';
  const e8 = validate(d8);
  // lastCheck と version の形の違反を、欄ごとの文で返すことを確かめるため
  check('validate はプロジェクトが持つ部品の lastCheck と version の形の違反を返す', e8.some((x) => /lastCheck: 形/.test(x)) && e8.some((x) => /version: 形/.test(x)), e8.join('\n'));
  const d9 = minimal();
  delete d9.プロジェクトが持つ部品;
  // プロジェクトが持つ部品の欠けを、欄の違反の文で返すことを確かめるため
  check('validate はプロジェクトが持つ部品の欠けを違反にする', validate(d9).some((x) => /欄 プロジェクトが持つ部品 がない/.test(x)));

  // スクリプトの実行
  check('引数なしで実行すると終了コード 2', run().status === 2);
  const bad = minimal();
  delete bad.categories.用語;
  const r1 = run(e2eDir(bad));
  // 違反の欄の文と、違反の件数の行を出すことを確かめるため
  check('形に合わない準備情報.json のフォルダで終了コード 1', r1.status === 1 && /欄 用語 がない/.test(r1.stderr) && /問題あり: 準備情報\.json が形に合わない欄 1 件。直し方: /.test(r1.stderr) && r1.stdout === '', r1.stdout + r1.stderr);
  const r2 = run(e2eDir('{ "meta": '));
  // JSON として読めない入力で、標準エラーに直し方が出ることを確かめるため
  check('JSON でない準備情報.json のフォルダで終了コード 1 と、標準エラーの直し方', r2.status === 1 && /直し方: /.test(r2.stderr) && r2.stdout === '', r2.stdout + r2.stderr);

  // HTML の書き出し
  if (fs.existsSync(path.join(MODULES, 'eta')) && fs.existsSync(path.join(MODULES, 'minisearch'))) {
    const abs = path.join(tmp, 'outside-app', 'src', 'main.ts');
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, 'a\nb\nc\n');
    const data = minimal();
    data.categories.根拠.files[0].evidence = [{ source: { file: abs, line: 2 } }];
    data.categories.根拠.files.push({ id: 'main', name: abs, what: 'アプリのコード', ref: abs, evidence: [{ source: { file: abs, line: 1 } }] });
    data.categories.画面の部品.components[0].ref = '/no/such/where.ts';
    const dir = e2eDir(data);
    const r3 = run(dir);
    const htmlPath = path.join(dir, 'reports', '準備情報.html');
    check('HTML を書くと終了コード 0', r3.status === 0, r3.stdout + r3.stderr);
    // e2e のフォルダの直下の名前を、並びの順によらずに比べるため
    check('書くのは reports/準備情報.html の 1 ファイルだけ(e2e のフォルダの直下に HTML を置かない)', fs.readdirSync(dir).sort().join(',') === 'info,package.json,reports' && fs.readdirSync(path.join(dir, 'reports')).join(',') === '準備情報.html', fs.readdirSync(dir).join(' '));
    const html = fs.existsSync(htmlPath) ? fs.readFileSync(htmlPath, 'utf8') : '';
    check('HTML は題名と検索の欄「キーワードで探す」を持つ', html.includes('注文の店 E2E テスト準備情報') && html.includes('キーワードで探す'));
    check('HTML は利用者の定義のファイルのパスとテスト専用の利用者の追加の仕方の節を持ち、前の形の欄の名前を持たない', ['利用者の定義のファイル', 'e2e/secrets/users.env', 'テスト専用の利用者の追加の仕方'].every((x) => html.includes(x)) && !['パスワードのファイルの場所', 'パスワードの変数'].some((x) => html.includes(x)));
    check('相対パスの ref は、リンクにせず、リポジトリの中のパスを文字で出す', html.includes('<code class="so-code">README.md</code>') && !html.includes('href="../../'));
    // HTML を別のフォルダに写して開いても、壊れたリンクが 0 件(すべての href と索引の url が、ページの中の id を指す #…)になることを確かめるため
    {
      const moved = path.join(tmp, 'moved', 'どこか');
      fs.mkdirSync(moved, { recursive: true });
      fs.copyFileSync(htmlPath, path.join(moved, '準備情報.html'));
      const m = fs.readFileSync(path.join(moved, '準備情報.html'), 'utf8');
      // 作った HTML の id を集め、リンクの行き先があるかを調べるため
      const ids = new Set([...m.matchAll(/\sid="([^"]+)"/g)].map((x) => x[1]));
      // HTML の href の値を集めるため。画面の側で組み立てる値は除く
      const hrefs = [...m.matchAll(/\shref="([^"]*)"/g)].map((x) => x[1]).filter((h) => !h.includes('esc(h.url)'));
      // 検索の索引の url の値を集め、行き先があるかを調べるため
      const urls = [...m.matchAll(/"url":"([^"]*)"/g)].map((x) => x[1]);
      // #<カテゴリー> は page-<カテゴリー> の画面を、#<カテゴリー>--… は行か節の id を指す
      const broken = [...hrefs, ...urls].filter((h) => !(h.startsWith('#') && (ids.has(h.slice(1)) || ids.has(`page-${h.slice(1)}`))));
      check('HTML を別のフォルダに写しても、壊れたリンクが 0 件', hrefs.length > 0 && urls.length > 0 && broken.length === 0, broken.slice(0, 5).join(' '));
    }
    // HTML が、外のファイルを読む script、link、@import、url( を持たないことを確かめるため
    check('HTML は外のファイルを読まない(script src、link href、@import、url(http を持たない)', !/<script[^>]*\ssrc=/i.test(html) && !/<link[^>]*\shref=/i.test(html) && !/@import|url\(\s*['"]?https?:/i.test(html));
    check('HTML は minisearch と索引と切り替えの JS を中に持つ', html.includes('MiniSearch') && html.includes('window.SEARCH_INDEX') && html.includes('hashchange'));
    // 読む人が明るい表示と暗い表示を選べるように、切り替えの JS の写しが <head> の中にあることを確かめるため
    check('HTML は <head> の中の </style> のあとに、明るい表示と暗い表示の切り替えの JS(assets/skill-output-theme.js の全文)を持つ', html.slice(0, html.indexOf('</head>')).includes(`</style>\n<script>\n${fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'assets', 'skill-output-theme.js'), 'utf8')}\n</script>\n`));
    // 画面の id を、HTML の page の div から集めるため
    const pageIds = [...html.matchAll(/<div class="page" id="page-([a-z-]+)"/g)].map((m) => m[1]);
    // 「はじめに」のほかの 16 の画面が、hidden で始まることを数えるため
    check('HTML は「はじめに」と 16 のカテゴリーの画面を持ち、「はじめに」以外は hidden で始まる', pageIds.length === 17 && (html.match(/<div class="page"[^>]*\shidden>/g) || []).length === 16, pageIds.join(' '));
    // HTML のすべての id を集め、重なりを数えるため
    const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
    check('HTML の id は重ならない', ids.length === new Set(ids).size, ids.filter((x, i) => ids.indexOf(x) !== i).join(' '));
    check('絶対パスの根拠と ref は、絶対パスのまま文字で出て、リンクにしない', html.includes(`${abs}:2`) && html.includes(`<code class="so-code">${abs}</code>`) && !html.includes('href="file:'));
    check('絶対パスのファイルがあるときは警告を出さず、ない ref には警告を出す', !r3.stdout.includes(`根拠のファイルがない: ${abs}`) && r3.stdout.includes('警告: ref の行き先がない: /no/such/where.ts'), r3.stdout);
    // 索引の当たりの URL(#<カテゴリー>--...)が、HTML の中の行の id を指す
    const searchJs = html.match(/<script>\n(window\.SEARCH_TOKENIZE[\s\S]*?)<\/script>/);
    const sandbox = { window: {} };
    vm.runInNewContext(searchJs ? searchJs[1] : '', sandbox);
    const stored = Object.values(sandbox.window.SEARCH_INDEX?.storedFields || {});
    check('索引の当たりの URL は、すべて HTML の中の行の id を指す', stored.length > 0 && stored.every((f) => ids.includes(f.url.slice(1))));
    // 切り替えの JS を最小の DOM の代わりで実行する: アンカーで 1 つの画面だけが出る
    const appJs = [...html.matchAll(/<script>\n([\s\S]*?)<\/script>/g)].map((m) => m[1]).find((s) => s.includes('hashchange'));
    const mkEl = (attrs, extra = {}) => ({ hidden: false, scrolled: false, attrs, getAttribute(k) { return this.attrs[k] ?? null; }, setAttribute(k, v) { this.attrs[k] = v; }, removeAttribute(k) { delete this.attrs[k]; }, classList: { toggle() {} }, scrollIntoView() { this.scrolled = true; }, ...extra });
    const pageEls = pageIds.map((s) => mkEl({ 'data-page': s }, { hidden: s !== 'intro' }));
    const linkEls = pageIds.map((s) => mkEl({ 'data-page': s }));
    const row = mkEl({});
    const listeners = {};
    const win = { location: { hash: '' }, scrollTo() {}, addEventListener: (t, f) => { listeners[t] = f; }, matchMedia: () => ({ matches: false }) };
    const doc = {
      getElementById: (i) => (i === 'toc' ? { open: true } : i === 'sources--files-readme' ? row : null),
      querySelectorAll: (s) => (s === '.page' ? pageEls : linkEls),
      addEventListener() {},
    };
    vm.runInNewContext(appJs || '', { window: win, document: doc, location: win.location, decodeURIComponent });
    const shown = () => pageEls.filter((p) => !p.hidden).map((p) => p.attrs['data-page']).join(',');
    check('開いた直後は「はじめに」だけが出る', shown() === 'intro', shown());
    win.location.hash = '#accounts'; listeners.hashchange();
    check('#accounts で「アカウント」の画面だけが出る', shown() === 'accounts', shown());
    win.location.hash = '#sources--files-readme'; listeners.hashchange();
    check('#<カテゴリー>--<行> でそのカテゴリーだけが出て、その行へ移る', shown() === 'sources' && row.scrolled, shown());
    win.location.hash = '#no-such'; listeners.hashchange();
    check('知らないアンカーは「はじめに」を出す', shown() === 'intro', shown());
    check('HTML はプロジェクトが持つ部品の一覧を出し、部品のファイルは名前だけを本文に、場所を「詳しい記録」の中に出す', html.includes('プロジェクトが持つ部品') && html.includes('<code class="so-code">users.mjs</code>') && html.includes('<details class="rec"><summary>詳しい記録</summary><code class="so-code">lib/users.mjs</code>') && html.includes('最後に確かめた結果: 合格'));

    // 共通の見た目の決まり: 本文のすべての節が白い枠(.so-card)に入り、題と説明を本文の頭で繰り返さず、根拠と場所は「詳しい記録」の中、値なしは「なし」
    const intro = (html.match(/<div class="page" id="page-intro"[\s\S]*?\n    <\/div>/) || [''])[0];
    // はじめにの画面の本文に、題と説明の要素がないことを確かめるため
    check('「はじめに」の画面は、題(h1)と説明(lead、subtitle)を持たない(上の帯に出すため)', intro.length > 0 && !/<h1[ >]/.test(intro) && !intro.includes('class="lead"') && !intro.includes('class="subtitle'), intro.slice(0, 200));
    // 白い枠を持たない節がなく、すべての節が .so-card を持つことを確かめるため
    check('すべての節が .so-card の白い枠に入り、枠の外に置く節がない', (html.match(/<section class="section(?! so-card)/g) || []).length === 0 && (html.match(/<section class="section so-card/g) || []).length >= 5);
    // 折りたたみを取り除いた残りに、根拠の要素がないことを確かめるため
    check('根拠は「詳しい記録」の折りたたみの中にあり、本文に出さない', !/<span class="evidence[^>]*>/.test(html.replace(/<details class="rec"><summary>詳しい記録<\/summary><span class="evidence[\s\S]*?<\/details>/g, '')));
    // 値のない欄に「—」の表示が残っていないことを確かめるため
    check('値が無い欄は「なし」と出し、「—」と「行なし」を出さない', html.includes('<p class="empty">なし</p>') && !/<span class="none">—/.test(html) && !html.includes('行なし'));
    check('サイドバーと上の帯は data-so-chrome を持つ', html.includes('<header class="top" data-so-chrome>') && html.includes('id="toc" data-so-chrome'));

    // 見た目の確かめ(幅 1280px と 375px、明るい表示と暗い表示)。ブラウザを起動できないときは、飛ばしたと出し、成功と見なさない
    {
      const { auditFile, launch, loadPlaywright } = await import('./visual-check.mjs');
      const pw = loadPlaywright();
      let browser = null;
      let why = pw ? '' : 'Playwright がない(NODE_PATH に playwright-core の置き場を入れる)';
      if (pw) { try { browser = await launch(pw); } catch (e) { why = `ブラウザを起動できない(${e.message})`; } }
      if (!browser) console.log(`飛ばした: 準備情報の HTML の見た目の確かめ(${why})`);
      else {
        try {
          const violations = await auditFile(pw, browser, htmlPath);
          check('準備情報の HTML は、幅 1280px と 375px、明るい表示と暗い表示で、共通の見た目の決まりの違反が 0 件', violations.length === 0, violations.slice(0, 10).map((x) => `[${x.width}px ${x.scheme}] ${x.check} ${x.where} ${x.text}`).join('\n'));
        // サイドバーの項目の文字は、ページの背景(--so-bg)でなく、白い地(--so-surface)の上にある
        try {
          const bad = [];
          for (const scheme of ['light', 'dark']) {
            for (const w of [1280, 375]) {
              const ctx = await browser.newContext({ viewport: { width: w, height: 900 }, colorScheme: scheme });
              const pg = await ctx.newPage();
              await pg.goto('file://' + path.resolve(htmlPath));
              const r = await pg.evaluate(() => {
                const probe = (v) => { const d = document.createElement('div'); d.style.cssText = 'position:absolute;visibility:hidden;background:var(' + v + ')'; document.body.appendChild(d); const c = getComputedStyle(d).backgroundColor; d.remove(); return c; };
                const surface = probe('--so-surface'), page = probe('--so-bg'), soft = probe('--so-accent-soft');
                const out = { surface, page, items: 0, wrong: [] };
                if (getComputedStyle(document.querySelector('.toc')).backgroundColor !== surface) out.wrong.push('.toc の地が白でない');
                document.querySelectorAll('.toc nav a, .toc nav .group').forEach((e) => {
                  out.items++;
                  let p = e, found = null;
                  // 透明でない背景色を持つ親を見つけ、実際に見える地の色を知るため
                  for (; p; p = p.parentElement) { const c = getComputedStyle(p).backgroundColor; if (!/rgba\(.*, 0\)|transparent/.test(c)) { found = c; break; } }
                  // 選んでいる項目と、マウスを載せた項目は、白い地の上に薄い色の地を持つので、その地の外側まで、白い地が続くことを見る
                  if (found === soft) { for (p = p.parentElement; p; p = p.parentElement) { const c = getComputedStyle(p).backgroundColor; if (!/rgba\(.*, 0\)|transparent/.test(c)) { found = c; break; } } }
                  if (found !== surface) out.wrong.push((e.textContent || '').trim() + ' ' + found);
                });
                return out;
              });
              if (r.items < 10 || r.wrong.length) bad.push(w + 'px ' + scheme + ' 項目 ' + r.items + ' 件、白い地でないもの: ' + r.wrong.slice(0, 3).join(' / '));
              await ctx.close();
            }
          }
          check('準備情報のサイドバーの項目の文字は、ページの背景でなく白い地の上にある(幅 1280px と 375px、明るい表示と暗い表示)', bad.length === 0, bad.join('; '));
        } catch (e) { check('サイドバーの地の確かめがブラウザで動く', false, String(e.message)); }
        } finally { await browser.close(); }
      }
    }

    // --compare --from が、下書きを形で確かめ、書かずに、準備情報.json と HTML を今の中身と比べることを確かめるため
    const infoPath = path.join(dir, 'info', '準備情報.json');
    const draft = path.join(tmp, '下書き.json');
    const mtime = (p) => fs.statSync(p).mtimeMs;
    const before = [fs.readFileSync(infoPath, 'utf8'), html, mtime(infoPath), mtime(htmlPath)];
    fs.writeFileSync(draft, JSON.stringify(data));
    const c1 = run('--compare', '--from', draft, dir);
    check('--compare --from は、同じ下書きなら 2 つとも「同じ」を出し、何も書かない', c1.status === 0 && c1.stdout.includes(`同じ: ${infoPath}`) && c1.stdout.includes(`同じ: ${htmlPath}`) && fs.readFileSync(infoPath, 'utf8') === before[0] && fs.readFileSync(htmlPath, 'utf8') === before[1] && mtime(infoPath) === before[2] && mtime(htmlPath) === before[3], c1.stdout + c1.stderr);
    const changed = structuredClone(data);
    changed.categories.根拠.files[0].what = '変えた説明';
    fs.writeFileSync(draft, JSON.stringify(changed));
    const c2 = run('--compare', '--from', draft, dir);
    check('--compare --from は、中身の違う下書きなら「違う」を出し、書かない', c2.status === 0 && c2.stdout.includes(`違う: ${infoPath}`) && fs.readFileSync(infoPath, 'utf8') === before[0], c2.stdout + c2.stderr);
    const fresh = path.join(tmp, 'fresh-e2e');
    fs.mkdirSync(fresh);
    const c3 = run('--compare', '--from', draft, fresh);
    // 書く先がないときに、「ない」の行が 2 行出ることを確かめるため
    check('--compare --from は、書く先がないときに 2 つとも「ない」を出し、作らない', c3.status === 0 && (c3.stdout.match(/^ない: /gm) || []).length === 2 && fs.readdirSync(fresh).length === 0, c3.stdout + c3.stderr);
    const badDraft = structuredClone(data);
    delete badDraft.categories.用語;
    fs.writeFileSync(draft, JSON.stringify(badDraft));
    const c4 = run('--compare', '--from', draft, dir);
    // 形に合わない下書きで、足りない欄の名前が標準エラーに出ることを確かめるため
    check('--compare --from は、形に合わない下書きで終了コード 1 と欄の行を出す', c4.status === 1 && /欄 用語 がない/.test(c4.stderr), c4.stdout + c4.stderr);
    check('--compare に --from がないと終了コード 2', run('--compare', dir).status === 2);
  } else {
    console.log(`飛ばした: HTML の書き出しのテスト(${MODULES} に eta と minisearch がない。SKILL.md の章「前提ツール」のコマンドで入れる)`);
  }
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
assert.equal(failures.length, 0, failures.map((f) => `失敗: ${f}`).join('\n'));
});
