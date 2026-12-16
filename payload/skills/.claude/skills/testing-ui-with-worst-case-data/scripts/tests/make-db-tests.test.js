#!/usr/bin/env node
// 目的: make-db-tests.js のテスト。雛形の取り出しと値の入れ方、記入(kit.json と kit-db.json)の確かめ(形が違う、引用がその行にない、決まらない(終了コード 4 で調べて合わせるに回す)、選択肢の外、2 回直しても外れる)、
// 引数: なし(node で直接実行する)
// 読むもの: scripts/ の対象のスクリプトと、scripts/tests/.fixtures/ の架空の見本
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格、1 は不合格あり
// 準備の一式の見分けと中止、一意の列の連番の桁、書くファイル、準備の一式を書き換えないこと、--clean、共通の部品(行の組み立て、親から先に入れる、受け付けなかった行、消す順、絞り込み)、ログインした人の値を DB から引く記入 login.lookup、目印の列の選び方(項目の列を使わず、子の表になければ親の表の列にし、どちらにもなければ null)、目印の列がないときの主キーの控え(書く、消す、前の実行の控えを初めに消す、主キーを返さない insertRows、--plan-only と --clean)、親の表の一意の列 parent.unique と、項目の一意の列の行ごとに違う値と、絞り込みが一覧の部品の押せる状態を待つことを確かめる。
// 使い方: node make-db-tests.test.js(終了コード 0 はすべて合格、1 は不合格あり)。見本の画面を測る件(項目にない見出しの列と、絞り込みの部品の待ち)が、ツールのフォルダの Chromium を使う(サンドボックスの外で実行する)。
'use strict';
const assert = require('assert');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const M = require('../make-db-tests.js');
const checkKitDb = (d, base) => require('../facts.js').checkFacts('kit-db', d, { baseDir: base });

const SCRIPT = path.join(__dirname, '..', 'make-db-tests.js');
const M_FILE = SCRIPT;
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir() || '/tmp', 'make-db-tests-test-'));
let failed = 0;
function t(name, fn) { try { fn(); process.stdout.write('合格: ' + name + '\n'); } catch (e) { failed++; process.stdout.write('不合格: ' + name + '(' + String(e.message).split('\n')[0] + ')\n'); } }
const w = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); };
const run = (args, opt) => spawnSync(process.execPath, [SCRIPT, ...args], Object.assign({ encoding: 'utf8' }, opt));
const hashes = dir => {
  const out = {};
  const go = p => { for (const n of fs.readdirSync(p)) { const f = path.join(p, n); if (fs.statSync(f).isDirectory()) go(f); else out[path.relative(dir, f)] = crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex'); } };
  go(dir);
  return out;
};

// 架空の準備の一式(取引先の一覧)。o.legacy のときは前の形(直下の 準備情報.json、tests/、services/)、ほかは新しい形(info/、lib/)で書く。
function makeKit(name, o = {}) {
  const dir = path.join(tmp, name);
  const ops = o.ops || M.OPS;
  const L = o.legacy ? { info: '準備情報.json', auth: 'tests/auth.setup.e2e.ts', svc: 'services' } : { info: 'info/準備情報.json', auth: 'lib/auth.setup.e2e.ts', svc: 'lib/services' };
  w(path.join(dir, 'e2e.config.ts'), "import { defineConfig } from 'e2e';\nimport { web } from '@e2e-dev/web';\nimport { db } from './" + L.svc + "/db.ts';\nexport default defineConfig({\n  services: { db },\n  targets: [\n    {\n      name: 'web',\n      engine: web({ browser: 'chromium' }),\n    },\n" + (o.twoTargets ? "    {\n      name: 'mobile',\n    },\n" : '') + '  ],\n});\n');
  w(path.join(dir, 'package.json'), JSON.stringify({ devDependencies: { e2e: '0.26.1', '@e2e-dev/web': '0.17.2' } }));
  w(path.join(dir, 'node_modules', 'e2e', 'package.json'), '{}');
  w(path.join(dir, L.auth), "test.setup('admin でログインする', { sessions: ['admin'] }, async ({ session }) => {\n  await session.save('admin');\n});\n");
  if (!o.legacy) w(path.join(dir, 'lib', 'users.mjs'), "export const users = [];\nexport function userFor(role) { return role; }\n");
  w(path.join(dir, L.svc, 'db.ts'), "import { defineService } from 'e2e';\nexport const db = defineService({\n  async *start() {\n    yield {\n" + ops.map(n => '      ' + n + ': () => 1,\n').join('') + '    };\n  },\n});\n');
  w(path.join(dir, L.info), '{ "categories": {\n  "画面": { "screens": [{ "id": "clients", "name": "取引先の一覧", "url": "/clients" }] },\n  "アカウント": ' + (o.legacy ? '{ "accounts": [{ "id": "admin", "name": "管理者", "e2eName": "admin" }] }' : '{ "usersFile": "e2e/secrets/users.env", "addMethod": "e2e の seed で足す", "roles": [{ "id": "role-1", "name": "管理者", "canDo": "取引先を見る", "evidence": [] }] }') + ' } }\n');
  w(path.join(dir, 'client.html'), '<input id="q">\n<tbody id="rows">\nCREATE TABLE clients (code, memo)\nSELECT * FROM clients JOIN groups ON clients.group_id = groups.gid WHERE clients.owner_id = $1\nINSERT INTO users (id, name) VALUES (42, \'admin\')\n  AND clients.code LIKE $2\nSELECT clients.id, groups.gname\nFROM clients\nJOIN groups ON clients.group_id = groups.gid\nWHERE groups.gname = $3\n');
  w(path.join(dir, 'groups.sql'), 'SELECT gid FROM groups WHERE gid = 1\n');
  return dir;
}
const ev = (file, line, quote) => ({ file, line, quote });
// 準備の一式 kit1 の info/準備情報.json の 3 行目(役割の名前を持つ行)の全文。役割の答えの根拠の引用は、list-role-evidence.js の候補と同じ全文にする。
const roleLine = () => fs.readFileSync(path.join(tmp, 'kit1', 'info', '準備情報.json'), 'utf8').split('\n')[2].trim();
const goodKit = () => ({
  screenPath: { value: '/clients', evidence: ev('info/準備情報.json', 2, '"url": "/clients"') },
  authState: { value: '管理者', evidence: ev('lib/users.mjs', 2, 'export function userFor'), roleAnswers: [{ role: '管理者', answer: 'はい', evidence: ev('info/準備情報.json', 3, roleLine()) }] },
  filter: { inputSelector: '#q', submit: 'enter', buttonSelector: 'ない', evidence: ev('client.html', 1, '<input id="q">') },
  readyCheck: { waitFor: 'visible', selector: '#rows tr', evidence: ev('client.html', 2, '<tbody id="rows">') },
});
const goodDb = () => ({
  service: { name: 'db', evidence: ev('e2e.config.ts', 5, 'services: { db }') },
  child: { table: 'clients', primaryKey: 'id', unique: [], evidence: ev('client.html', 3, 'CREATE TABLE clients') },
  parent: 'ない',
  login: 'ない',
  filterColumn: { table: 'clients', column: 'code', evidence: ev('client.html', 6, 'clients.code LIKE $2') },
});
// 画面の行を読む問い合わせで、ログインした人の行に絞り、親の表に結ぶ記入。
const loginDb = () => Object.assign(goodDb(), {
  parent: { table: 'groups', primaryKey: 'gid', joinColumn: 'group_id', unique: [], evidence: ev('client.html', 4, 'FROM clients JOIN groups') },
  login: { column: 'owner_id', value: 42, evidence: ev('client.html', 4, 'clients.owner_id = $1'), valueEvidence: ev('client.html', 5, 'VALUES (42,') },
});
function setTmp(name, kit, db, opt) {
  const d = path.join(tmp, name);
  fs.mkdirSync(d, { recursive: true });
  if (kit) w(path.join(d, 'kit.json'), JSON.stringify(kit));
  // list-role-evidence.js の出力(役割の答えの根拠の候補を選び直すための、読んだファイルの一覧)。
  if (!opt || opt.roleEvidence !== false) w(path.join(d, 'role-evidence.json'), JSON.stringify({ base: path.join(tmp, 'kit1'), files: ['info/準備情報.json'], candidates: [] }));
  if (db) w(path.join(d, 'kit-db.json'), JSON.stringify(db));
  // 1,000 件の状態の行の数を、本番の点検と同じ 1,000 行にするため。
  if (!opt || opt.values !== false) w(path.join(d, 'values.json'), JSON.stringify({ sets: { sample: [{}, {}, {}], worst: [{}, {}], empty: [], one: [{}], many: new Array(1000).fill({}), stop: [{}] } }));
  return d;
}

try {
  t('雛形は、8 つの見出しの下に、ts のコードブロックを 1 つずつ持つ', () => {
    const x = M.templates();
    assert.deepStrictEqual(M.FILES.map(f => f[1]), ['e2e.config.ts', 'auth.setup.e2e.ts', 'worst-case-lib.ts', 'normal-row.e2e.ts', 'measure.e2e.ts', 'photos.e2e.ts', 'probe.e2e.ts', 'adapter.ts']);
    for (const [h] of M.FILES) assert.ok(x[h].length > 10, h);
  });
  t('雛形の印 ⟦名前⟧ は、値で置き換わり、置き残しがあると誤りを投げる', () => {
    assert.strictEqual(M.render('const A = ⟦A⟧;', { A: '"<&>"' }), 'const A = "<&>";');
    // 誤りの文の言い回しが 2 通りのどちらでも、入れ残しの誤りとして合格にするため。
    assert.throws(() => M.render('const A = ⟦B⟧;', {}), /置き残し|入れ残した/);
  });
  t('設定の雛形は、テストの場所と出力の置き場を work/worst-case/ の中にし、準備の一式の設定を読み込み、画面のサーバーの起動のフォルダを直す。ログインの setup は、一式の形で決まるパスを読み込む', () => {
    const c = M.templates()['設定のファイルの雛形'];
    assert.ok(c.includes("import base from '../../e2e.config.ts'") && c.includes("tests: ['*.e2e.ts']") && c.includes("output: 'out'") && c.includes('cwd: cwd(c.cwd)') && c.includes("log: 'logs/app.log'"));
    assert.strictEqual(M.templates()['ログインの setup のファイルの雛形'].trim(), "import '⟦AUTH_SETUP⟧';");
  });
  t('測る条件は 5 つで、zoom と deviceScaleFactor を持たず、結果は facts.json と photos.json に書く', () => {
    const all = Object.values(M.templates()).join('\n');
    assert.ok(all.includes("['normal', 'narrow', 'wide', 'text', 'dark']"));
    // 画面の拡大と縮小に当たる語のどれかが雛形にあれば、見つけるため。
    assert.ok(!/zoom|deviceScaleFactor|worst-case-zoom/.test(all));
    assert.deepStrictEqual([M.FACTS_FILE, M.PHOTOS_FILE], ['facts.json', 'photos.json']);
  });
  t('行を入れる、読む、消す、数える処理は、DB のサービスの 4 つの操作を呼び、テストは DB に直接触らない', () => {
    const all = Object.values(M.templates()).join('\n');
    for (const n of ['insertRows', 'selectRows', 'deleteRows', 'countWhere']) assert.ok(all.includes('svc.' + n), n);
    // DB のライブラリを直に使う語のどれかが雛形にあれば、見つけるため。
    assert.ok(!/node:sqlite|psql|better-sqlite|from 'pg'/.test(all));
  });
  t('目印、待ち、件数の比べ、半分の止まりの決まりを持つ(目印の頭 WC、waitRows、countDiff、rejectedFor、db: true)', () => {
    const all = Object.values(M.templates()).join('\n');
    for (const s of ["'WC'", 'waitRows', 'M.countDiff', 'M.rejectedFor', 'db: true', 'M.measureWith', 'P.photosWith', 'leftover']) assert.ok(all.includes(s), s);
  });

  const kit = makeKit('kit1');
  t('記入が合うとき、kit-db.json は合格し、決まらないを持たない', () => {
    const r = checkKitDb(goodDb(), kit);
    assert.deepStrictEqual([r.ok, r.violations, r.undecided], [true, [], []]);
  });
  t('形が違う記入(足す項目、足りない項目、型の違い)は、外れとして道と理由を出す', () => {
    const a = goodDb(); a.extra = 1;
    const b = goodDb(); delete b.child.primaryKey;
    const c = goodDb(); c.service.name = '1 db';
    for (const x of [a, b, c]) { const r = checkKitDb(x, kit); assert.ok(!r.ok || r.violations.length, JSON.stringify(x)); assert.ok(r.violations.length > 0 && r.violations.every(v => v.path && v.reason)); }
  });
  t('引用がその行にない記入は、外れとして出す', () => {
    const a = goodDb(); a.child.evidence.quote = 'ほかの文字ではない';
    const r = checkKitDb(a, kit);
    // 引用の中身によらず、引用がない外れを見つけるため。
    assert.ok(r.violations.some(v => v.path === 'child.evidence' && /引用「.*」がない/.test(v.reason)), JSON.stringify(r.violations));
  });
  t('4 文字未満の引用と、ファイルにない行は、外れとして出す', () => {
    const a = goodDb(); a.service.evidence.quote = 'db';
    // 根拠の行の番号をファイルの行の数より大きくして、行がない外れを作るため。
    const b = goodDb(); b.service.evidence.line = 99;
    assert.ok(checkKitDb(a, kit).violations.length > 0);
    assert.ok(checkKitDb(b, kit).violations.some(v => /行目がない/.test(v.reason)));
  });
  t('決まらないを書いた記入は、場所を出して、外れにしない', () => {
    const a = goodDb(); a.parent = '決まらない';
    const r = checkKitDb(a, kit);
    assert.deepStrictEqual([r.violations.length, r.undecided], [0, ['parent']]);
  });
  t('選択肢の外の値(親の表の形、一意の列の長さ)は、外れとして出す', () => {
    const a = goodDb(); a.parent = 'あり';
    const b = goodDb(); b.child.unique = [{ column: 'code', maxLength: 0, evidence: ev('client.html', 3, 'code') }];
    assert.ok(checkKitDb(a, kit).violations.length > 0);
    assert.ok(checkKitDb(b, kit).violations.length > 0);
  });

  t('準備の一式が合うとき、見分けは通る', () => M.preflight(kit, 'db'));
  t('DB の操作を 1 つ持たないサービスは、「setting-up-e2e-test-harness で、テスト用の DB の操作を用意してから、もう一度実行する」で中止する', () => {
    const k = makeKit('kit-noops', { ops: ['insertRows', 'selectRows', 'deleteRows'] });
    // 理由の行の頭から始まり、足りない操作名を含む中止の文だけを合格にするため。
    assert.throws(() => M.preflight(k, 'db'), e => /^理由: .*countWhere/.test(e.message) && e.message.includes('ユーザーが次にすること: setting-up-e2e-test-harness で、テスト用の DB の操作を用意してから、もう一度実行する'));
  });
  t('設定の targets が 2 つ以上のときと、setup がないときは中止する', () => {
    assert.throws(() => M.preflight(makeKit('kit-two', { twoTargets: true }), 'db'), /targets が 1 つに決まらない/);
    const k = makeKit('kit-nosetup'); fs.rmSync(path.join(k, 'lib', 'auth.setup.e2e.ts'));
    assert.throws(() => M.preflight(k, 'db'), /auth\.setup/);
  });
  t('一意の列の連番の桁は、min(6, 長さ - 9) で、長さがないときは 6。3 より小さい列は、項目が決まったあとに、項目でない列のときだけ中止する(項目の列は中止しない)', () => {
    const k = goodKit();
    const kitOf = (len) => { const x = goodDb(); x.child.unique = [{ column: 'code', maxLength: len, evidence: ev('client.html', 3, 'code') }]; return M.buildKit(k, x); };
    // 連番の桁が上限の 6、5、境目の 3、足りない 2 になる長さを並べるため。
    assert.deepStrictEqual([kitOf('ない'), kitOf(100), kitOf(14), kitOf(12), kitOf(11)].map(x => x.child.unique[0].digits), [6, 6, 5, 3, 2]);
    // 長さ 11 で桁が 2 になり、長さの上限も KIT に残ることを確かめるため。
    assert.deepStrictEqual(kitOf(11).child.unique[0], { column: 'code', digits: 2, maxLength: 11 });
    const T = path.join(tmp, 'tdigits'); w(path.join(T, 'items.json'), JSON.stringify({ items: [{ name: 'name' }] }));
    // 桁が 3 に足りない長さ 11 で、中止の理由の行が行の頭から出ることを確かめるため。
    assert.throws(() => M.markStop(T, kitOf(11)), e => /^理由: 一意の列 code の長さが 11 文字で、1,000 行の連番が入らない/.test(e.message));
    w(path.join(T, 'items.json'), JSON.stringify({ items: [{ name: 'code' }] }));
    // 桁が 3 に足りない長さ 11 でも、項目の列なら止まらないことを確かめるため。
    M.markStop(T, kitOf(11));
    // 桁が 3 に足りない長さ 11 でも、項目が決まる前は止まらないことを確かめるため。
    M.markStop(path.join(tmp, 'tdigits-none'), kitOf(11));
  });
  t('buildKit は、画面のパス、ログインの状態、絞り込み、待ち、表を、テストの値にする(enter のとき button は null)。新しい形は authState を呼び名 role に、前の形はログインの状態の名前 session にする', () => {
    const k = M.buildKit(goodKit(), goodDb());
    assert.deepStrictEqual([k.screen, k.session, k.role, k.service, k.filter, k.ready, k.parent], ['/clients', null, '管理者', 'db', { field: '#q', submit: 'enter', button: null }, { kind: 'visible', selector: '#rows tr' }, null]);
    const old = M.buildKit(goodKit(), goodDb(), '前の形');
    assert.deepStrictEqual([old.session, old.role], ['管理者', null]);
    const c = goodKit(); c.filter = { inputSelector: '#q', submit: 'click', buttonSelector: '#go', evidence: c.filter.evidence };
    assert.strictEqual(M.buildKit(c, goodDb()).filter.button, '#go');
  });

  // コマンド全体
  const before = hashes(kit);
  t('目印の列は、記入に書かない(kit-db.json の child に markColumn を持たなくても合格し、書いた値は使われない)', () => {
    assert.ok(!('markColumn' in goodDb().child));
    // コメントの行を除いてから語を探し、コードだけに目印の列の記入がないことを確かめるため。
    assert.ok(!/markColumn: *\{|"markColumn"/.test(fs.readFileSync(M_FILE, 'utf8').replace(/\/\/.*$/gm, '')));
  });
  t('絞り込みの欄がない記入(3 つとも ない)は合格し、buildKit は filter を null にする。一部だけ ない、は外れ', () => {
    const k = goodKit(); k.filter = { inputSelector: 'ない', submit: 'ない', buttonSelector: 'ない', evidence: ev('info/準備情報.json', 2, '"url": "/clients"') };
    const F = require('../facts.js');
    assert.deepStrictEqual(F.checkFacts('kit', k, { baseDir: kit }).violations, []);
    assert.strictEqual(M.buildKit(k, goodDb()).filter, null);
    for (const bad of [{ inputSelector: 'ない', submit: 'enter', buttonSelector: 'ない' }, { inputSelector: '#q', submit: 'ない', buttonSelector: 'ない' }, { inputSelector: 'ない', submit: 'ない', buttonSelector: '#go' }]) {
      const x = goodKit(); x.filter = Object.assign({ evidence: x.filter.evidence }, bad);
      assert.ok(F.checkFacts('kit', x, { baseDir: kit }).violations.length > 0, JSON.stringify(bad));
    }
  });
  const T1 = setTmp('t1', goodKit(), goodDb());
  const r1 = run(['--tmp', T1, '--kit', kit]);
  t('合う記入で、8 つのファイルを work/worst-case/ に書き、db-run.json に 4 つのコマンドを書く(終了コード 0)', () => {
    assert.strictEqual(r1.status, 0, r1.stdout + r1.stderr);
    const dir = path.join(kit, 'work', 'worst-case');
    // 読み出す順によらず、ファイルの一覧を比べるため。
    assert.deepStrictEqual(fs.readdirSync(dir).sort(), ['adapter.ts', 'auth.setup.e2e.ts', 'e2e.config.ts', 'measure.e2e.ts', 'normal-row.e2e.ts', 'photos.e2e.ts', 'probe.e2e.ts', 'worst-case-lib.ts']);
    for (const n of fs.readdirSync(dir)) assert.ok(!/⟦/.test(fs.readFileSync(path.join(dir, n), 'utf8')), n);
    const j = JSON.parse(fs.readFileSync(path.join(T1, 'db-run.json'), 'utf8'));
    assert.ok(j.measure.includes('npm run e2e -- run --config work/worst-case/e2e.config.ts measure.e2e.ts') && j.measure.includes('WORST_CASE_SKILL=') && j.measure.includes('WORST_CASE_OUT="' + path.resolve(T1) + '"'));
    assert.ok(j.probe.startsWith('WORST_CASE_PROBE="1" ') && j.probe.endsWith(' probe.e2e.ts'), j.probe);
  });
  t('書いた共通の部品は、記入の値(画面のパス、ログインの状態、サービスの名前、表、絞り込み)を持つ', () => {
    const lib = fs.readFileSync(path.join(kit, 'work', 'worst-case', 'worst-case-lib.ts'), 'utf8');
    for (const s of ['"screen": "/clients"', '"session": null', '"role": "管理者"', '"service": "db"', '"table": "clients"', '"field": "#q"']) assert.ok(lib.includes(s), s);
    assert.strictEqual(fs.readFileSync(path.join(kit, 'work', 'worst-case', 'auth.setup.e2e.ts'), 'utf8').trim(), "import '../../lib/auth.setup.e2e.ts';");
  });
  t('準備の一式のファイル(work/worst-case/ を除く)は、書く前と同じ', () => {
    const after = hashes(kit);
    for (const k of Object.keys(after)) if (!k.startsWith(path.join('work', 'worst-case'))) assert.strictEqual(after[k], before[k], k);
    // 読み出す順によらず、前とあとのファイルの一覧を比べるため。
    assert.deepStrictEqual(Object.keys(before).sort(), Object.keys(after).filter(k => !k.startsWith(path.join('work', 'worst-case'))).sort());
  });
  t('2 回書くと、同じ中身になる(同じ入力から同じファイル)', () => {
    const dir = path.join(kit, 'work', 'worst-case');
    const h1 = hashes(dir);
    assert.strictEqual(run(['--tmp', T1, '--kit', kit]).status, 0);
    assert.deepStrictEqual(hashes(dir), h1);
  });
  t('db-plan.json を書く: 入れる表(子の表のみ)、行の数(sets の全部の状態の合計 1007)、使う環境、足すファイル(8 つ、結果は「なし」)、採番(入れる表)。旧方式の欄 collideTables を持たない', () => {
    const p = JSON.parse(fs.readFileSync(path.join(T1, 'db-plan.json'), 'utf8'));
    assert.deepStrictEqual([p.tables, p.rowCount, p.env, p.seqTables], [['clients'], 1007, '準備の一式の準備情報が決めるテスト用の DB', ['clients']]);
    assert.deepStrictEqual(p.files.map(f => path.basename(f.path)), M.FILES.map(f => f[1]));
    assert.ok(p.files.every(f => f.result === 'なし' && f.path.includes('work/worst-case/')));
    assert.ok(!('collideTables' in p));
  });
  t('親の表があるときは、入れる表と採番に親の表を足す', () => {
    const d = goodDb(); d.parent = { table: 'teams', primaryKey: 'id', joinColumn: 'team_id', unique: [], evidence: d.child.evidence };
    const T = setTmp('t8', goodKit(), d);
    M.writePlan(T, kit, M.buildKit(goodKit(), d));
    const p = JSON.parse(fs.readFileSync(path.join(T, 'db-plan.json'), 'utf8'));
    assert.deepStrictEqual([p.tables, p.seqTables], [['clients', 'teams'], ['clients', 'teams']]);
  });
  t('通常の実行は、values.json がないときは db-plan.json を書かずに、テストのファイルと db-run.json を書いて終了コード 0 で進む。そのあと values.json を足して --plan-only をすると db-plan.json を書く', () => {
    const kit3 = makeKit('kitv');
    const T = setTmp('t9', goodKit(), goodDb(), { values: false });
    const r = run(['--tmp', T, '--kit', kit3]);
    assert.strictEqual(r.status, 0, r.stdout + r.stderr);
    assert.ok(!fs.existsSync(path.join(T, 'db-plan.json')));
    assert.ok(fs.existsSync(path.join(T, 'db-run.json')));
    assert.strictEqual(fs.readdirSync(path.join(kit3, 'work', 'worst-case')).length, 8);
    const p0 = run(['--plan-only', '--tmp', T, '--kit', kit3]);
    assert.strictEqual(p0.status, 2); assert.ok(p0.stderr.includes('values.json'), p0.stderr);
    assert.ok(!fs.existsSync(path.join(T, 'db-plan.json')));
    w(path.join(T, 'values.json'), JSON.stringify({ sets: { normal: [{ a: 1 }], zero: [] } }));
    const p1 = run(['--plan-only', '--tmp', T, '--kit', kit3]);
    assert.strictEqual(p1.status, 0, p1.stdout + p1.stderr);
    assert.strictEqual(JSON.parse(fs.readFileSync(path.join(T, 'db-plan.json'), 'utf8')).rowCount, 1);
  });
  t('values.json があって sets がないときは、通常の実行も --plan-only も、db-plan.json もテストのファイルも書かずに止まる(終了コード 2)', () => {
    const kit4 = makeKit('kitw');
    const T = setTmp('t9b', goodKit(), goodDb(), { values: false });
    w(path.join(T, 'values.json'), '{}');
    const a = run(['--tmp', T, '--kit', kit4]);
    assert.strictEqual(a.status, 2); assert.ok(a.stderr.includes('sets'), a.stderr);
    assert.strictEqual(run(['--plan-only', '--tmp', T, '--kit', kit4]).status, 2);
    assert.ok(!fs.existsSync(path.join(T, 'db-plan.json')) && !fs.existsSync(path.join(kit4, 'work', 'worst-case')));
  });
  t('--plan-only は、db-plan.json だけを書き、準備の一式に work/worst-case/ を書かず、db-run.json も書かない(終了コード 0)。そのあとの通常の実行は、今までどおり 8 つのファイルを書く', () => {
    const kit2 = makeKit('kitp');
    const hb = hashes(kit2);
    const T = setTmp('tp', goodKit(), goodDb());
    const r = run(['--plan-only', '--tmp', T, '--kit', kit2]);
    assert.strictEqual(r.status, 0, r.stdout + r.stderr);
    assert.strictEqual(r.stdout, '書いた: ' + path.join(T, 'db-plan.json') + '\n');
    assert.ok(fs.existsSync(path.join(T, 'db-plan.json')) && !fs.existsSync(path.join(T, 'db-run.json')));
    assert.ok(!fs.existsSync(path.join(kit2, 'work', 'worst-case')));
    assert.deepStrictEqual(hashes(kit2), hb);
    const p = JSON.parse(fs.readFileSync(path.join(T, 'db-plan.json'), 'utf8'));
    assert.strictEqual(p.rowCount, 1007);
    assert.strictEqual(run(['--tmp', T, '--kit', kit2]).status, 0);
    assert.strictEqual(fs.readdirSync(path.join(kit2, 'work', 'worst-case')).length, 8);
    assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(T, 'db-plan.json'), 'utf8')), p);
  });
  t('--plan-only も、引用がその行にない記入は終了コード 0 と「外れ:」の行、準備の一式が足りないときは終了コード 2 で止まり、どちらも準備の一式に何も書かない。--clean との組み合わせは使い方の誤り(終了コード 2)', () => {
    const kit2 = makeKit('kitq');
    const bad = goodKit(); bad.screenPath.evidence.quote = 'この文字は行にない';
    const a = run(['--plan-only', '--tmp', setTmp('tq1', bad, goodDb()), '--kit', kit2]);
    // 複数行の出力から、行の頭が「外れ: screenPath」の行を見つけるため。
    assert.strictEqual(a.status, 0); assert.ok(/^外れ: screenPath/m.test(a.stdout), a.stdout);
    const k = makeKit('kitr', { ops: ['insertRows'] });
    const b = run(['--plan-only', '--tmp', setTmp('tq2', goodKit(), goodDb()), '--kit', k]);
    assert.strictEqual(b.status, 2);
    assert.ok(!fs.existsSync(path.join(kit2, 'work', 'worst-case')) && !fs.existsSync(path.join(k, 'work', 'worst-case')));
    assert.strictEqual(run(['--plan-only', '--clean', '--kit', kit2]).status, 2);
  });
  t('--clean は work/worst-case/ を消し、work/ は残す', () => {
    const r = run(['--clean', '--kit', kit]);
    assert.strictEqual(r.status, 0);
    assert.ok(!fs.existsSync(path.join(kit, 'work', 'worst-case')) && fs.existsSync(path.join(kit, 'work')));
    assert.deepStrictEqual(hashes(kit), before);
  });
  t('前の形の一式(直下の 準備情報.json、tests/auth.setup.e2e.ts、./services/ の読み込み)も、止めずに、前の形のパスで確かめて、work/worst-case/ に書き、ログインの setup は tests/ を読み込み、KIT はログインの状態の名前を session に持つ', () => {
    const k = makeKit('kit-legacy', { legacy: true });
    const lk = goodKit(); lk.screenPath.evidence.file = '準備情報.json'; lk.authState = { value: 'admin', evidence: ev('準備情報.json', 3, '"e2eName": "admin"') };
    const T = setTmp('tlegacy', lk, goodDb());
    const r = run(['--tmp', T, '--kit', k]);
    assert.strictEqual(r.status, 0, r.stdout + r.stderr);
    assert.strictEqual(M.layoutOf(k), '前の形');
    assert.strictEqual(fs.readFileSync(path.join(k, 'work', 'worst-case', 'auth.setup.e2e.ts'), 'utf8').trim(), "import '../../tests/auth.setup.e2e.ts';");
    const lib = fs.readFileSync(path.join(k, 'work', 'worst-case', 'worst-case-lib.ts'), 'utf8');
    assert.ok(lib.includes('"session": "admin"') && lib.includes('"role": null'));
    assert.strictEqual(run(['--verify', '--tmp', T, '--kit', k]).status, 0);
    fs.rmSync(path.join(k, 'tests', 'auth.setup.e2e.ts'));
    assert.throws(() => M.preflight(k, 'db'), /tests\/auth\.setup\.e2e\.ts がない/);
    // 新しい形の一式を、サービスを前の形のフォルダから読み込む設定に変えて、読み込みの外れを作るため。
    const ks = makeKit('kit-svc-old'); w(path.join(ks, 'e2e.config.ts'), fs.readFileSync(path.join(ks, 'e2e.config.ts'), 'utf8').replace('./lib/services/', './services/'));
    assert.throws(() => M.preflight(ks, 'db'), /\.\/lib\/services\/ から読み込んでいない/);
  });
  t('根拠のファイルが secrets/ の下か .env のファイルのときは、ファイルを読まずに外れにする', () => {
    const k = makeKit('kit-secret');
    w(path.join(k, 'secrets', 'users.env'), 'E2E_USER_ADMIN_ROLE=管理者\n');
    const bad = goodKit(); bad.authState.evidence = ev('secrets/users.env', 1, 'E2E_USER_ADMIN_ROLE=管理者');
    const d = goodDb(); d.service.evidence = ev('.env.local', 1, 'services');
    const r = run(['--tmp', setTmp('tsecret', bad, d), '--kit', k]);
    assert.strictEqual(r.status, 0, r.stdout + r.stderr);
    // 2 つの根拠の外れの行を、複数行の出力の行の頭で見つけるため。
    assert.ok(/^外れ: authState\.evidence: 根拠のファイル secrets\/users\.env が secrets\/ の下か \.env のファイル/m.test(r.stdout) && /^外れ: service\.evidence: 根拠のファイル \.env\.local が/m.test(r.stdout), r.stdout);
    assert.deepStrictEqual(M.secretEvidence({ a: { file: 'lib/data.ts' }, b: [{ file: 'x/secrets/a.json' }] }).map(x => x.path), ['b[0]']);
  });
  t('引用がその行にない記入は、外れの行を出して終了コード 0、2 回直しても外れたときは「進展なし:」の行を足して終了コード 0', () => {
    const bad = goodKit(); bad.screenPath.evidence.quote = 'この文字は行にない';
    const T = setTmp('t2', bad, goodDb());
    const a = run(['--tmp', T, '--kit', kit]), b = run(['--tmp', T, '--kit', kit]), c = run(['--tmp', T, '--kit', kit]);
    // 複数行の出力から、行の頭が「外れ: screenPath」の行を見つけるため。
    assert.strictEqual(a.status, 0); assert.ok(/^外れ: screenPath/m.test(a.stdout) && !a.stdout.includes('進展なし:'), a.stdout);
    assert.strictEqual(b.status, 0); assert.ok(!b.stdout.includes('進展なし:'), b.stdout);
    assert.strictEqual(c.status, 0); assert.ok(/^外れ: screenPath/m.test(c.stdout) && /^進展なし: kit を 2 回直しても外れた$/m.test(c.stdout), c.stdout);
    assert.ok(!fs.existsSync(path.join(kit, 'work', 'worst-case')));
  });
  t('kit-db.json の外れも、「外れ: <道>: <理由>」で出す', () => {
    const bad = goodDb(); bad.service.evidence.quote = 'この文字は行にない';
    const r = run(['--tmp', setTmp('t3', goodKit(), bad), '--kit', kit]);
    // 複数行の出力から、行の頭が「外れ: service.evidence」の行を見つけるため。
    assert.strictEqual(r.status, 0); assert.ok(/^外れ: service\.evidence: /m.test(r.stdout), r.stdout);
  });
  t('決まらないを書いた記入(外れはない)は、中止せずに、「回す: 調べて合わせる」と「理由:」と「決まらない: <場所>」の行で終了コード 4 になり、ファイルを書かない', () => {
    const bad = goodKit(); bad.authState.value = '決まらない';
    const r = run(['--tmp', setTmp('t4', bad, goodDb()), '--kit', kit]);
    assert.strictEqual(r.status, 4, r.stdout + r.stderr);
    assert.deepStrictEqual(r.stdout.trim().split('\n'), ['回す: 調べて合わせる', '理由: 準備の記入(kit.json か kit-db.json)に、事実が決まらない欄がある(authState.value)', '決まらない: authState.value']);
    assert.ok(!fs.existsSync(path.join(kit, 'work', 'worst-case')));
  });
  t('役割の答えの「はい」より前に「決まらない」があるときは、終了コード 2 で止まり、理由に役割の名前を挙げ、worst-case/ を残さない', () => {
    const bad = goodKit(); bad.authState.roleAnswers = [{ role: '管理者', answer: '決まらない' }];
    const r = run(['--tmp', setTmp('r1', bad, goodDb()), '--kit', kit]);
    assert.strictEqual(r.status, 2, r.stdout + r.stderr);
    assert.ok(/^理由: 画面を開ける役割が決まらない\(役割「管理者」/m.test(r.stderr) && /^ユーザーが次にすること: /m.test(r.stderr), r.stderr);
    assert.ok(!fs.existsSync(path.join(kit, 'work', 'worst-case')));
  });
  t('役割の答えの順が準備情報の役割の一覧と違うときと、初めの値が答えと違うときは、外れの行を出す', () => {
    const order = goodKit(); order.authState.roleAnswers = [{ role: '店員', answer: 'はい', evidence: ev('info/準備情報.json', 3, roleLine()) }];
    const r1 = run(['--tmp', setTmp('r2', order, goodDb()), '--kit', kit]);
    assert.strictEqual(r1.status, 0, r1.stderr); assert.ok(/^外れ: authState\.roleAnswers\[0\]: /m.test(r1.stdout), r1.stdout);
    const val = goodKit(); val.authState.value = M.FIRST_USER; val.authState.evidence = ev('lib/users.mjs', 1, 'export const users');
    const r2 = run(['--tmp', setTmp('r3', val, goodDb()), '--kit', kit]);
    assert.ok(/^外れ: authState\.value: /m.test(r2.stdout), r2.stdout);
    const noEv = goodKit(); delete noEv.authState.roleAnswers[0].evidence;
    const r3 = run(['--tmp', setTmp('r4', noEv, goodDb()), '--kit', kit]);
    assert.ok(/^外れ: authState\.roleAnswers\[0\]\.evidence: /m.test(r3.stdout), r3.stdout);
  });
  t('「はい」と「いいえ」の根拠は、role-evidence.json の files から選び直した候補と、ファイルと行と引用のどれもが同じにする。role-evidence.json がないときと、target.json の serverScripts が files にないときは外れ', () => {
    const d = setTmp('r7', goodKit(), goodDb());
    const bad = goodKit(); bad.authState.roleAnswers[0].evidence = ev('info/準備情報.json', 2, '"url": "/clients"');
    const d2 = setTmp('r7b', bad, goodDb());
    const r = run(['--tmp', d2, '--kit', kit]);
    assert.ok(/^外れ: authState\.roleAnswers\[0\]\.evidence: 根拠 info\/準備情報\.json:2 が、list-role-evidence\.js の候補/m.test(r.stdout), r.stdout);
    const part = goodKit(); part.authState.roleAnswers[0].evidence = ev('info/準備情報.json', 3, '"name": "管理者"');
    assert.ok(/^外れ: authState\.roleAnswers\[0\]\.evidence: 根拠 /m.test(run(['--tmp', setTmp('r7c', part, goodDb()), '--kit', kit]).stdout), '引用が行の一部だけのときは外れ');
    assert.ok(!/^外れ: authState/m.test(run(['--tmp', d, '--kit', kit]).stdout));
    const none = setTmp('r7d', goodKit(), goodDb(), { roleEvidence: false });
    assert.ok(/^外れ: authState\.roleAnswers: role-evidence\.json を読めない/m.test(run(['--tmp', none, '--kit', kit]).stdout));
    w(path.join(d, 'target.json'), JSON.stringify({ serverScripts: ['server/orders.js'] }));
    assert.ok(/^外れ: authState\.roleAnswers: role-evidence\.json の files に、target\.json の serverScripts のファイル\(server\/orders\.js\)がない/m.test(run(['--tmp', d, '--kit', kit]).stdout));
  });
  t('どの答えも根拠を持つ。「いいえ」の答えに根拠がないときは外れ。前の実行の 開く役割.json があるときは、値がその役割で、roleAnswers がなく、role-evidence.json も要らない', () => {
    const k = makeKit('kit-prev');
    const line = roleLine();
    const ans = Object.assign(goodKit(), { authState: { value: M.FIRST_USER, evidence: ev('lib/users.mjs', 1, 'export const users'), roleAnswers: [{ role: '管理者', answer: 'いいえ' }] } });
    const kx = M.kitExtra(ans, '新しい形', k, setTmp('p1', ans, goodDb(), { roleEvidence: false }));
    assert.ok(kx.some(x => x.path === 'authState.roleAnswers[0].evidence' && /根拠/.test(x.reason)), JSON.stringify(kx));
    const d = setTmp('p2', null, goodDb(), { roleEvidence: false });
    w(path.join(d, 'target.json'), JSON.stringify({ componentName: '取引先の一覧' }));
    w(path.join(k, 'screens', '取引先の一覧', '開く役割.json'), JSON.stringify({ screen: '取引先の一覧', role: '管理者' }));
    const prev = Object.assign(goodKit(), { authState: { value: '管理者' } });
    assert.deepStrictEqual(M.kitExtra(prev, '新しい形', k, d).map(x => x.path).filter(x => x.startsWith('authState')), []);
    const wrong = Object.assign(goodKit(), { authState: { value: '店員' } });
    assert.deepStrictEqual(M.kitExtra(wrong, '新しい形', k, d).map(x => x.path).filter(x => x.startsWith('authState')), ['authState.value']);
    const withAns = Object.assign(goodKit(), { authState: { value: '管理者', roleAnswers: [{ role: '管理者', answer: 'はい', evidence: ev('info/準備情報.json', 3, line) }] } });
    assert.ok(M.kitExtra(withAns, '新しい形', k, d).some(x => x.path === 'authState.roleAnswers'));
  });
  t('「決まらない」の中止は、開く役割.json に役割を書くように案内する(置き場のパスと書き方を挙げる)', () => {
    const bad = goodKit(); bad.authState.roleAnswers = [{ role: '管理者', answer: '決まらない', evidence: ev('info/準備情報.json', 3, roleLine()) }];
    const d = setTmp('r9', bad, goodDb()); w(path.join(d, 'target.json'), JSON.stringify({ componentName: '取引先の一覧' }));
    const r = run(['--tmp', d, '--kit', kit]);
    assert.strictEqual(r.status, 2, r.stdout + r.stderr);
    assert.ok(/^ユーザーが次にすること: .*screens\/取引先の一覧\/開く役割\.json に、画面を開ける役割を/m.test(r.stderr), r.stderr);
  });
  t('最初の「はい」より下の答えは見ない(「決まらない」でも、外れにも止まりにもならない)', () => {
    const ok = goodKit(); ok.authState.roleAnswers.push({ role: '存在しない役割', answer: '決まらない' });
    const r = run(['--tmp', setTmp('r5', ok, goodDb()), '--kit', kit]);
    assert.ok(!/^外れ: authState/m.test(r.stdout) && r.status !== 2 && r.status !== 4, r.stdout + r.stderr);
  });
  t('screen-user.json があるときは、その役割が点検のテストの利用者(KIT.role)になり、ないときは初めの値になる', () => {
    const d = setTmp('r6', goodKit(), goodDb());
    const SU = require('../screen-user.js');
    assert.strictEqual(M.buildKit(goodKit(), goodDb(), '新しい形', SU.fixedRole(d, kit, goodKit())).role, '管理者');
    w(path.join(d, 'screen-user.json'), JSON.stringify({ role: '店長', source: 'ユーザーの指定' }));
    assert.strictEqual(M.buildKit(goodKit(), goodDb(), '新しい形', SU.fixedRole(d, kit, goodKit())).role, '店長');
  });
  t('画面のパスは、公開パスの頭と、引用の中の前後が区切られた道を合わせた字(道が 2 つ以上のときは、どれかの道と合わせた字)で、引用は、受けた画面の名前を含む行(根拠が受けた画面のファイルのときは見ない)', () => {
    const d = path.join(tmp, 'headkit'); w(path.join(d, 'info', '準備情報.json'), JSON.stringify({ categories: { 画面: { facts: [{ id: 'path-head', name: '公開パスの頭', value: '/shop', evidence: [] }] } } }));
    const sp = (value, quote, file) => ({ screenPath: { value, evidence: ev(file || 'a', 1, quote) } });
    assert.deepStrictEqual(M.screenExtra(sp('/shop/orders', 'path: "/orders"'), '新しい形', d), []);
    assert.deepStrictEqual(M.screenExtra(sp('/orders', 'path: "/orders"'), '新しい形', d).map(x => x.path), ['screenPath.value']);
    assert.deepStrictEqual(M.screenExtra(sp('/shop/orders', 'path: "/shop/orders"'), '新しい形', d), []);
    assert.deepStrictEqual(M.screenExtra(sp('/shop/clients', 'path: "/client"'), '新しい形', d).map(x => x.path), ['screenPath.value']);
    assert.deepStrictEqual(M.screenExtra(sp('/shop/client', 'path: "/client"'), '新しい形', d), []);
    assert.deepStrictEqual(M.screenExtra(sp('/shop/x', 'name: x'), '新しい形', d).map(x => x.path), ['screenPath.evidence']);
    assert.deepStrictEqual(M.screenExtra(sp('/orders', 'x'), '前の形', d), []);
    assert.deepStrictEqual(M.pathsIn('{ "path": "/clients", "screen": "client_list", "back": "/clients/new" }'), ['/clients', '/clients/new']);
    assert.deepStrictEqual(M.screenExtra(sp('/shop/clients/new', '{ "path": "/clients", "back": "/clients/new" }'), '新しい形', d), []);
    assert.deepStrictEqual(M.screenExtra(sp('/shop/clients', '{ "path": "/clients", "back": "/clients/new" }'), '新しい形', d), []);
    assert.deepStrictEqual(M.screenExtra(sp('/shop/other', '{ "path": "/clients", "back": "/clients/new" }'), '新しい形', d).map(x => x.path), ['screenPath.value']);
    // 頭が /app、引用が { "path": "/clients", "screen": "client_list" } なら、value は /app/clients。
    const app = path.join(tmp, 'appkit'); w(path.join(app, 'info', '準備情報.json'), JSON.stringify({ categories: { 画面: { facts: [{ id: 'path-head', name: '公開パスの頭', value: '/app', evidence: [] }] } } }));
    const q = '{ "path": "/clients", "screen": "client_list" }';
    assert.deepStrictEqual(M.screenExtra(sp('/app/clients', q), '新しい形', app), []);
    assert.deepStrictEqual(M.screenExtra(sp('/clients', q), '新しい形', app).map(x => x.path), ['screenPath.value']);
    // 頭なし(行がないか「なし」)のときは、道そのまま。
    const none = path.join(tmp, 'nohead'); w(path.join(none, 'info', '準備情報.json'), JSON.stringify({ categories: { 画面: { facts: [{ id: 'path-head', name: '公開パスの頭', value: 'なし', evidence: [] }] } } }));
    assert.deepStrictEqual(M.screenExtra(sp('/clients', q), '新しい形', none), []);
    assert.deepStrictEqual(M.screenExtra(sp('/app/clients', q), '新しい形', none).map(x => x.path), ['screenPath.value']);
    // 受けた画面の名前(target.json の componentName)を含む行か。根拠が受けた画面のファイル(targetFiles)のときは見ない。
    const tj = path.join(tmp, 'screen-tmp'); w(path.join(tj, 'target.json'), JSON.stringify({ componentName: 'client_list', targetFiles: ['src/client_list.tsx'] }));
    assert.deepStrictEqual(M.screenExtra(sp('/app/clients', q, 'src/routes.ts'), '新しい形', app, tj), []);
    const other = '{ "path": "/clients", "screen": "member_list" }';
    assert.deepStrictEqual(M.screenExtra(sp('/app/clients', other, 'src/routes.ts'), '新しい形', app, tj).map(x => x.path), ['screenPath.evidence']);
    assert.deepStrictEqual(M.screenExtra(sp('/app/clients', other, 'src/client_list.tsx'), '新しい形', app, tj), []);
    assert.deepStrictEqual(M.screenExtra(sp('/app/clients', other, './src/client_list.tsx'), '新しい形', app, tj), []);
    assert.strictEqual(M.withHead('/orders?page=2', '/shop'), '/shop/orders?page=2');
    assert.strictEqual(M.withHead('/shop?x=1', '/shop'), '/shop?x=1');
    assert.strictEqual(M.withHead('/shopping', '/shop'), '/shop/shopping');
    assert.strictEqual(M.withHead('/orders', ''), '/orders');
    for (const u of ['/shop', '/shop#top', '//cdn.example.com/x', 'https://app.example.com/orders']) assert.strictEqual(M.withHead(u, '/shop'), u);
    for (const h of ['/shop/', 'shop', '/ shop', '/', ' /shop', 'なし']) assert.strictEqual(M.withHead('/orders', h), '/orders');
  });
  t('決まらないと外れが一緒にあるときは、調べて合わせるに回さずに、外れ(終了コード 0 と「外れ:」の行だけ)を先に直させる', () => {
    const bad = goodKit(); bad.authState.value = '決まらない';
    const d = goodDb(); d.service.evidence.quote = 'この文字は行にない';
    const r = run(['--tmp', setTmp('t4b', bad, d), '--kit', kit]);
    assert.strictEqual(r.status, 0, r.stdout);
    // 複数行の出力から、行の頭が「外れ: service.evidence」の行を見つけるため。
    assert.ok(!r.stdout.includes('回す:') && !r.stdout.includes('決まらない:') && /^外れ: service\.evidence: /m.test(r.stdout), r.stdout);
  });
  t('選択肢の外(submit が enter と click のどちらでもない)は、外れとして出す', () => {
    const k = goodKit(); k.filter.submit = 'tab';
    const r = run(['--tmp', setTmp('t5', k, goodDb()), '--kit', kit]);
    // 複数行の出力から、行の頭が「外れ: filter.submit」の行を見つけるため。
    assert.strictEqual(r.status, 0); assert.ok(/^外れ: filter\.submit/m.test(r.stdout), r.stdout);
  });
  t('準備の一式が DB の操作を持たないときは、中止の 3 行を出して終了コード 2 になり、ファイルを書かない', () => {
    const k = makeKit('kit-noops2', { ops: ['selectRows'] });
    const r = run(['--tmp', setTmp('t6', goodKit(), goodDb()), '--kit', k]);
    assert.strictEqual(r.status, 2);
    // 中止の 2 行が、それぞれ 1 行として出ることを、行の頭と行の終わりで確かめるため。
    assert.ok(/^理由: /m.test(r.stderr) && /^ユーザーが次にすること: setting-up-e2e-test-harness で、テスト用の DB の操作を用意してから、もう一度実行する$/m.test(r.stderr) && !r.stdout.includes("理由: "), r.stderr);
    assert.ok(!fs.existsSync(path.join(k, 'work', 'worst-case')));
  });
  t('呼び出しの誤り(引数が足りない、知らない引数、kit-db.json がない)は、終了コード 2', () => {
    assert.strictEqual(run([]).status, 2);
    assert.strictEqual(run(['--tmp', T1]).status, 2);
    assert.strictEqual(run(['--tmp', T1, '--kit', kit, '--x']).status, 2);
    assert.strictEqual(run(['--tmp', setTmp('t7', goodKit(), null), '--kit', kit]).status, 2);
  });

  // 共通の部品(親と一意の列を持つ記入で書き、偽の DB のサービスで確かめる)
  const kit2 = goodKit();
  const db2 = goodDb();
  // 長さ 14 で連番の桁が 5 になる一意の列を作るため。
  db2.child.unique = [{ column: 'code', maxLength: 14, evidence: ev('client.html', 3, 'code') }];
  db2.parent = { table: 'groups', primaryKey: 'gid', joinColumn: 'group_id', unique: [], evidence: ev('client.html', 3, 'memo') };
  db2.filterColumn = 'ない';
  // 共通の部品と、同じフォルダの何もしないアダプタを書く。共通の部品は、アダプタを読み込む。KIT は前の形(session を持ち、lib/users.mjs を読み込まない)で作る。
  const writeLib = (file, kitJson, adapter) => { w(file, M.render(M.templates()['共通の部品の雛形'], { KIT: kitJson, FACTS_FILE: '"facts.json"', PHOTOS_FILE: '"photos.json"' })); w(path.join(path.dirname(file), 'adapter.ts'), adapter || M.templates()['アダプタの雛形']); };
  const libFile = path.join(tmp, 'lib', 'worst-case-lib.ts');
  writeLib(libFile, JSON.stringify(M.buildKit(kit2, db2, '前の形'), null, 2));
  w(path.join(tmp, 'lib', 'values.json'), '{"sets":{}}');
  const probe = String.raw`
const lib = await import(process.argv[2]);
const tables = { clients: [], groups: [] };
let seq = 0;
const svc = {
  insertRows: async (t, rows) => { const inserted = [], failed = []; rows.forEach((r, index) => { if (r.name === 'BAD' || r.gname === 'BAD') { failed.push({ index, row: r, reason: '入らない' }); return; } const row = { ...r, [t === 'groups' ? 'gid' : 'id']: ++seq }; tables[t].push(row); inserted.push(row); }); return { inserted, failed }; },
  selectRows: async (t, where) => tables[t].filter((r) => !where || Object.entries(where).every(([k, v]) => r[k] === v)),
  deleteRows: async (t, wheres) => { const deleted = []; for (const w of wheres) { const before = tables[t].length; tables[t] = tables[t].filter((r) => !Object.entries(w).every(([k, v]) => (v && typeof v === 'object' ? String(r[k]).startsWith(v.prefix) : r[k] === v))); deleted.push(before - tables[t].length); } return { deleted, failed: [] }; },
  countWhere: async (t, where) => (await svc.selectRows(t, where)).length,
  listColumns: async () => ({ clients: [{ name: 'id', type: 'INTEGER', primaryKey: true }, { name: 'memo', type: 'TEXT' }, { name: 'name', type: 'varchar(20)' }, { name: 'code', type: 'TEXT' }, { name: 'group_id', type: 'INTEGER' }], groups: [] }),
};
const out = {};
tables.groups.push({ gid: 100, gname: 'G' });
tables.clients.push({ id: 7, name: '最小', code: 'A', memo: 'x', group_id: 100 });
tables.clients.push({ id: 9, name: '次', code: 'B', memo: 'y', group_id: 100 });
const normal = await lib.normalRow(svc);
out.normal = normal;
out.mark = lib.newMark();
out.markColumn = await lib.markColumnOf(svc);
const parentIds = [];
out.rejected = await lib.insertState(svc, normal, [{ name: '長い名前', gname: 'ＡＢＣ' }, { name: 'BAD' }, { gname: 'BAD' }, { name: '四' }], out.mark, parentIds);
out.clients = tables.clients.filter((r) => String(r.memo).startsWith(out.mark));
out.groups = tables.groups;
out.parentIds = [...parentIds];
out.counts = await lib.counts(svc);
await lib.removeMarked(svc, out.mark, parentIds);
out.after = [tables.clients.length, tables.groups.length, parentIds.length];
try { await lib.insertState(svc, normal, [{ nothing: 1 }], out.mark, []); } catch (e) { out.unknownKey = e.message; }
try { await lib.leftover({ countWhere: async () => 2, listColumns: async () => ({ clients: [{ name: 'memo', type: 'TEXT' }] }) }); } catch (e) { out.leftover = e.message; }
try { lib.dbOf({ db: { insertRows() {} } }); } catch (e) { out.ops = e.message; }
console.log(JSON.stringify(out));
`;
  w(path.join(tmp, 'lib', 'probe.mjs'), probe);
  const pr = spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings', path.join(tmp, 'lib', 'probe.mjs'), libFile], { encoding: 'utf8', env: Object.assign({}, process.env, { WORST_CASE_OUT: path.join(tmp, 'lib') }) });
  let P = null;
  try { P = JSON.parse(pr.stdout); } catch (e) { /* 下のテストが不合格になる */ }
  t('共通の部品を、偽の DB のサービスで実行できる', () => assert.ok(P, pr.stdout + pr.stderr));
  if (P) {
    t('ふだんの 1 行は、子の表の主キーが最小の行と、その行が結ぶ親の行', () => assert.deepStrictEqual([P.normal.child.id, P.normal.parent.gid], [7, 100]));
    t('目印は、頭 WC と values.json から決めた 6 桁の 16 進で、同じ入力から同じ値になる', () => assert.strictEqual(P.mark, 'WC' + crypto.createHash('sha256').update('{"sets":{}}').digest('hex').slice(0, 6)));
    t('親を先に入れ、返った主キーを子の joinColumn に入れ、DB が受け付けなかった行は、行の番号と理由を返す', () => {
      assert.deepStrictEqual(P.rejected.map(r => [r.index, r.reason]), [[1, '入らない'], [2, '入らない']]);
      // 前からある親の行(gid 100)を除き、入れた親の行だけを見るため。
      const gids = P.groups.filter(g => g.gid !== 100).map(g => g.gid);
      assert.ok(P.clients.every(c => gids.includes(c.group_id)) && P.clients.length === 2);
    });
    t('値の組にない列は、ふだんの 1 行の値を使い、目印の列に目印を入れ、一意の列に 目印-連番(桁数どおり)を入れる', () => {
      assert.deepStrictEqual(P.clients.map(c => [c.name, c.memo]), [['長い名前', P.mark], ['四', P.mark]]);
      assert.deepStrictEqual(P.clients.map(c => c.code), [P.mark + '-00001', P.mark + '-00004']);
      assert.strictEqual(P.groups.find(g => g.gname === 'ＡＢＣ').gname, 'ＡＢＣ');
      // 前からある親の行(gid 100)を除き、入れた親の行だけを見るため。
      assert.ok(P.groups.filter(g => g.gid !== 100).some(g => g.gname === 'G'));
    });
    t('目印の列は、主キー、一意の列、親に結ぶ列を除いた文字の型の列のうち、表の定義で最初の子の表の列', () => assert.deepStrictEqual(P.markColumn, { side: 'child', column: 'memo', name: 'memo' }));
    t('行を入れる表ごとの件数は、子の表と親の表の件数', () => assert.deepStrictEqual(P.counts, { clients: 4, groups: 4 }));
    t('消すときは、目印の子の行を消してから、入れた親の行だけを消す', () => assert.deepStrictEqual([P.after, P.parentIds.length], [[2, 1, 0], 3]));
    t('表にない項目、頭が WC の行の残り、DB の操作の抜けは、止まる', () => {
      assert.ok(/項目 nothing が、表の列にない/.test(P.unknownKey), P.unknownKey);
      assert.ok(/頭が WC の行が 2 行残っている/.test(P.leftover), P.leftover);
      // 足りない操作がどれでも、その名前が止まりの文にあることを確かめるため。
      assert.ok(/countWhere\b|deleteRows|selectRows/.test(P.ops) && P.ops.includes('setting-up-e2e-test-harness で、テスト用の DB の操作を用意してから、もう一度実行する'), P.ops);
    });
  }
  // 1 回目の絞り込みのあとに一覧を初めの表示に戻す画面で、2 回目の絞り込みで行が出る(待ちの 5 秒は、テストの中で短くする)
  const probe5 = String.raw`
const lib = await import(process.argv[2]);
const make = (okAt) => {
  const st = { narrows: 0, shown: false };
  return {
    st,
    app: { open: async () => {} },
    browser: { evaluate: async (fn, arg) => {
      if (arg !== null && typeof arg === "object") { st.narrows++; st.shown = st.narrows >= okAt; return true; }
      if (String(fn).includes('innerText')) return st.shown ? '極端な行' : '初めの表示';
      return true;
    } },
  };
};
const out = {};
const rows = [{ name: '極端' }];
const a = make(2); out.retry = [await lib.show(a.app, a.browser, 'WCabc', rows), a.st.narrows];
const b = make(99); out.never = [await lib.show(b.app, b.browser, 'WCabc', rows), b.st.narrows];
const c = make(1); out.first = [await lib.show(c.app, c.browser, 'WCabc', rows), c.st.narrows];
const d = make(99); const t0 = Date.now(); out.waitFalse = [await lib.waitRows(d.browser, rows, 400), Date.now() - t0 < 3000];
const e = make(1); e.st.shown = true; out.waitTrue = await lib.waitRows(e.browser, rows, 400);
console.log(JSON.stringify(out));
`;
  w(path.join(tmp, 'lib', 'probe5.mjs'), probe5);
  const lib5 = path.join(tmp, 'lib', 'worst-case-lib-short.ts');
  const src5 = fs.readFileSync(libFile, 'utf8');
  assert.ok(src5.includes('const RETRY_MS = 5_000;'));
  // テストを短い時間で終えるため。
  w(lib5, src5.replace('const RETRY_MS = 5_000;', 'const RETRY_MS = 700;'));
  const pr5 = spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings', path.join(tmp, 'lib', 'probe5.mjs'), lib5], { encoding: 'utf8', env: Object.assign({}, process.env, { WORST_CASE_OUT: path.join(tmp, 'lib') }) });
  let P5 = null;
  try { P5 = JSON.parse(pr5.stdout); } catch (e) { /* 下のテストが不合格になる */ }
  t('1 回目の絞り込みのあとに一覧が初めの表示に戻る画面で、2 回目の絞り込みで行が出る', () => {
    assert.ok(P5, pr5.stdout + pr5.stderr);
    assert.deepStrictEqual(P5.retry, [true, 2]);
    assert.deepStrictEqual(P5.first, [true, 1]);
  });
  t('行が出ない画面は、絞り込みを最初の 1 回とやり直し 3 回の 4 回で止め、waitRows は出たら true、出なければ false を返す', () => {
    assert.ok(P5, pr5.stdout + pr5.stderr);
    assert.deepStrictEqual(P5.never, [true, 4]);
    assert.deepStrictEqual(P5.waitFalse, [false, true]);
    assert.strictEqual(P5.waitTrue, true);
  });

  // 目印の列を選ぶ決まり(values.json の項目に使われている列を避ける、候補がないと止まる)
  const probe2 = String.raw`
const lib = await import(process.argv[2]);
const cols = JSON.parse(process.argv[3]);
const pcols = JSON.parse(process.argv[4]);
const out = {};
try { out.col = await lib.markColumnOf({ listColumns: async () => ({ clients: cols, groups: pcols }) }); } catch (e) { out.err = e.message; }
console.log(JSON.stringify(out));
`;
  w(path.join(tmp, 'lib', 'probe2.mjs'), probe2);
  const pick = (values, cols, pcols = [{ name: 'gid', type: 'integer', primaryKey: true }, { name: 'gname', type: 'text' }]) => {
    w(path.join(tmp, 'lib2', 'values.json'), JSON.stringify(values));
    const lib2 = path.join(tmp, 'lib2', 'worst-case-lib.ts'); fs.copyFileSync(libFile, lib2); fs.copyFileSync(path.join(tmp, 'lib', 'adapter.ts'), path.join(tmp, 'lib2', 'adapter.ts'));
    const r = spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings', path.join(tmp, 'lib', 'probe2.mjs'), lib2, JSON.stringify(cols), JSON.stringify(pcols)], { encoding: 'utf8', env: Object.assign({}, process.env, { WORST_CASE_OUT: path.join(tmp, 'lib2') }) });
    return JSON.parse(r.stdout);
  };
  const C = [{ name: 'id', type: 'integer', primaryKey: true }, { name: 'name', type: 'character varying' }, { name: 'code', type: 'text' }, { name: 'memo', type: 'text' }, { name: 'group_id', type: 'integer' }];
  t('目印の列は、項目の列を避け、子の表の一意でない列、子の表の一意の列、親の表の列の順に選ぶ。項目の列は、ほかに候補がなくても目印の列にせず、null を返す(主キーの控えで見分ける)', () => {
    assert.strictEqual(pick({ sets: { worst: [{ name: 'a' }] } }, C).col.column, 'memo');
    assert.deepStrictEqual(pick({ sets: { worst: [{ name: 'a', memo: 'b' }] } }, C).col, { side: 'child', column: 'code', name: 'code' });
    assert.deepStrictEqual(pick({ sets: { worst: [{ name: 'a', memo: 'b', code: 'c' }] } }, C).col, { side: 'parent', column: 'gname', name: 'gname' });
    const P = pick({ sets: { worst: [{ name: 'a', memo: 'b', code: 'c', gname: 'd' }] } }, C);
    assert.strictEqual(P.err, undefined);
    assert.strictEqual(P.col, null);
  });
  t('子の表の文字の型の候補がないときは、一意の文字の列を使い、子の表にも親の表にもないときは、止まらずに null を返す', () => {
    const only = [{ name: 'id', type: 'integer', primaryKey: true }, { name: 'code', type: 'text' }, { name: 'n', type: 'integer' }, { name: 'group_id', type: 'integer' }];
    assert.strictEqual(pick({ sets: {} }, only).col.column, 'code');
    const P = pick({ sets: {} }, only.filter(c => c.name !== 'code'), []);
    assert.strictEqual(P.err, undefined);
    assert.strictEqual(P.col, null);
  });
  t('測るテストの雛形は、絞り込みの欄がないときと、目印で絞り込めないとき(canNarrow が偽)の 0 件と 1 件を、測らずに「作れない」にし、作れない状態の印と、ログインした人に結ぶかで分けた、使う人が読む理由の文を付ける', () => {
    const m = M.templates()['測るテストの雛形'];
    for (const x of ['await markColumnOf(svc);', 'const unmakeable = !canNarrow()', 'M.unmakeableFor(VALUES, st, KIT.filter ? ', 'この画面の絞り込む欄は、点検用の行だけを選び出せない', ': KIT.login ? ', 'この画面は、ログインした人に結ぶ行をすべて出し、絞り込む欄もないので', 'この画面は、表の行をすべて出し、絞り込む欄もないので', '絞り込む欄で点検用の行だけに絞り込めず', "['empty', 'one']", 'if (unmakeable.includes(state)) return null;', '.filter((r: unknown) => r !== null)', '0 件と 1 件の状態は作れない']) assert.ok(m.includes(x), x);
  });

  // login と parent の引用、login と親に結ぶ列が同じとき(依頼の 2 と 3)
  const checkExtra = (d, k) => require('../facts.js').checkFacts('kit-db', d, { baseDir: kit, extra: x => M.dbExtra(x, k || goodKit(), kit) });
  t('login と parent の引用が、列の名前、その人の値、2 つの表の名前を含む記入は合格し、buildKit は login を列と値にする', () => {
    assert.deepStrictEqual(checkExtra(loginDb()).violations, []);
    assert.deepStrictEqual(M.buildKit(goodKit(), loginDb()).login, { column: 'owner_id', value: 42 });
    assert.strictEqual(M.buildKit(goodKit(), goodDb()).login, null);
  });
  t('login がない記入と、login の引用が列の名前かその人の値を含まない記入は、外れ', () => {
    const a = goodDb(); delete a.login;
    assert.ok(checkKitDb(a, kit).violations.some(v => v.path === 'login' && /欄「login」がない/.test(v.reason)));
    const b = loginDb(); b.login.evidence = ev('client.html', 4, 'FROM clients JOIN groups');
    const c = loginDb(); c.login.valueEvidence = ev('client.html', 4, 'clients.owner_id');
    assert.deepStrictEqual(checkExtra(b).violations.map(v => v.path), ['login.evidence']);
    assert.match(checkExtra(c).violations[0].reason, /ログインした人の値「42」を含まない/);
  });
  t('parent の引用が、子の表と親の表の両方の名前を含まない(表の定義の行を引いた)記入は、外れ', () => {
    const a = loginDb(); a.parent.evidence = ev('client.html', 3, 'CREATE TABLE clients');
    const r = checkExtra(a);
    assert.deepStrictEqual(r.violations.map(v => v.path), ['parent.evidence']);
    assert.match(r.violations[0].reason, /表の名前「groups」を含まない/);
  });
  t('CLI: login の引用の外れは「外れ: login.evidence」の行で終了コード 0、合う記入は「外れ:」の行を持たずに終了コード 0', () => {
    const b = loginDb(); b.login.evidence = ev('client.html', 4, 'FROM clients JOIN groups');
    const k = makeKit('kit-login');
    const r = run(['--plan-only', '--tmp', setTmp('tlog1', goodKit(), b), '--kit', k]);
    // 複数行の出力から、行の頭が「外れ: login.evidence」の行を見つけるため。
    assert.strictEqual(r.status, 0, r.stdout); assert.ok(/^外れ: login\.evidence: /m.test(r.stdout), r.stdout);
    assert.strictEqual(run(['--plan-only', '--tmp', setTmp('tlog2', goodKit(), loginDb()), '--kit', k]).status, 0);
  });
  t('login.column が parent.joinColumn と同じときは、DB の道では扱えないとして終了コード 2 で止まり、何も書かない', () => {
    const d = loginDb(); d.login.column = 'group_id'; d.login.evidence = ev('client.html', 4, 'clients.group_id');
    const k = makeKit('kit-same');
    const r = run(['--tmp', setTmp('tsame', goodKit(), d), '--kit', k]);
    assert.strictEqual(r.status, 2, r.stdout + r.stderr);
    // 中止の 2 行を、行の頭と行の終わりで確かめるため(理由の行は、列 group_id と扱えない理由を含む)。
    assert.ok(/^理由: .*group_id.*DB の道では扱えない$/m.test(r.stderr) && /^ユーザーが次にすること: /m.test(r.stderr) && !r.stdout.includes("理由: "), r.stderr);
    assert.ok(!fs.existsSync(path.join(k, 'work', 'worst-case')) && !fs.existsSync(path.join(path.join(tmp, 'tsame'), 'db-plan.json')));
  });

  // 親の表の根拠(複数の行に書いた問い合わせ、スキーマ付きの名前)と、絞り込みの欄が探す列(filterColumn)
  const joinDb = () => { const d = loginDb(); d.parent.evidence = ev('client.html', 9, 'JOIN groups ON'); return d; };
  t('parent の引用は、親の表の名前を含む行(JOIN の行)でよく、そのファイルが子の表の名前を含めば合格する。ファイルが子の表の名前を含まないときは外れ', () => {
    assert.deepStrictEqual(checkExtra(joinDb()).violations, []);
    const a = joinDb(); a.parent.evidence = ev('groups.sql', 1, 'FROM groups');
    const r = checkExtra(a);
    assert.deepStrictEqual(r.violations.map(v => v.path), ['parent.evidence']);
    assert.match(r.violations[0].reason, /子の表の名前「clients」を含まない/);
  });
  t('「<スキーマ>.<表>」の名前は、表の名前の部分で照らし合わせる(親の表 app.groups、子の表 public.clients でも、JOIN groups の行が合う)', () => {
    const a = joinDb(); a.parent.table = 'app.groups'; a.child.table = 'public.clients';
    assert.deepStrictEqual(checkExtra(a).violations, []);
    const b = joinDb(); b.parent.table = 'app.teams';
    assert.match(checkExtra(b).violations[0].reason, /表の名前「teams」を含まない/);
  });
  t('filterColumn: 絞り込みの欄がある(filter の inputSelector が ない でない)のに「ない」と書いたら外れ、ないのに書いたら外れ、食い違わなければ合格', () => {
    const none = goodKit(); none.filter = { inputSelector: 'ない', submit: 'ない', buttonSelector: 'ない', evidence: none.filter.evidence };
    const a = goodDb(); a.filterColumn = 'ない';
    assert.deepStrictEqual(checkExtra(a).violations.map(v => v.path), ['filterColumn']);
    assert.match(checkExtra(a).violations[0].reason, /絞り込みの欄がある/);
    assert.deepStrictEqual(checkExtra(goodDb(), none).violations.map(v => v.path), ['filterColumn']);
    assert.match(checkExtra(goodDb(), none).violations[0].reason, /絞り込みの欄がない/);
    assert.deepStrictEqual(checkExtra(goodDb()).violations, []);
    assert.deepStrictEqual(checkExtra(a, none).violations, []);
    assert.strictEqual(M.buildKit(none, a).filterColumn, null);
  });
  t('filterColumn: 表が子の表でも親の表でもない記入、引用が列の名前か比べる式を含まない記入、ファイルが子の表の名前を含まない記入は外れ', () => {
    const a = goodDb(); a.filterColumn.table = 'users';
    assert.deepStrictEqual(checkExtra(a).violations.map(v => v.path), ['filterColumn.table']);
    const b = goodDb(); b.filterColumn.column = 'memo';
    assert.deepStrictEqual(checkExtra(b).violations.map(v => v.path), ['filterColumn.evidence']);
    assert.match(checkExtra(b).violations[0].reason, /列の名前「memo」を含まない/);
    const c = goodDb(); c.filterColumn.evidence = ev('client.html', 3, 'CREATE TABLE clients'); c.filterColumn.column = 'clients';
    assert.match(checkExtra(c).violations[0].reason, /比べる式/);
    const d = goodDb(); d.filterColumn.evidence = ev('groups.sql', 1, 'WHERE gid = 1'); d.filterColumn.column = 'gid';
    assert.match(checkExtra(d).violations[0].reason, /子の表の名前「clients」を含まない/);
    // 比べる式の正規表現が、大文字と小文字によらず、IN、<、>、=、like に当たることを確かめるため。
    for (const q of ['IN (', 'x < 3', 'x > 3', 'x = 3', 'x like 3']) assert.ok(/=|<|>|\bLIKE\b|\bIN\b/i.test(q), q);
  });
  t('filterColumn: 親の表の列を書けて、buildKit は side を parent にする。子の表の列は side が child。filterColumn がない記入は、形の外れ', () => {
    const p = joinDb(); p.filterColumn = { table: 'groups', column: 'gname', evidence: ev('client.html', 10, 'WHERE groups.gname = $3') };
    assert.deepStrictEqual(checkExtra(p).violations, []);
    assert.deepStrictEqual(M.buildKit(goodKit(), p).filterColumn, { side: 'parent', column: 'gname' });
    assert.deepStrictEqual(M.buildKit(goodKit(), goodDb()).filterColumn, { side: 'child', column: 'code' });
    const n = goodDb(); delete n.filterColumn;
    assert.ok(checkKitDb(n, kit).violations.some(v => v.path === 'filterColumn' && /欄「filterColumn」がない/.test(v.reason)), JSON.stringify(checkKitDb(n, kit).violations));
  });
  t('CLI: filterColumn の食い違いは「外れ: filterColumn」の行で終了コード 0', () => {
    const a = goodDb(); a.filterColumn = 'ない';
    const r = run(['--plan-only', '--tmp', setTmp('tfc1', goodKit(), a), '--kit', makeKit('kit-fc')]);
    // 複数行の出力から、行の頭が「外れ: filterColumn」の行を見つけるため。
    assert.strictEqual(r.status, 0, r.stdout); assert.ok(/^外れ: filterColumn: /m.test(r.stdout), r.stdout);
  });

  // 点検用の行の絞り込みの列と、同じ名前の列の親の名前(偽の DB のサービスで確かめる)
  const probe4 = String.raw`
const lib = await import(process.argv[2]);
const tables = JSON.parse(process.argv[3]);
const cols = JSON.parse(process.argv[4]);
const values = JSON.parse(process.argv[5]);
let seq = 100;
const match = (r, w) => !w || Object.entries(w).every(([k, v]) => (v && typeof v === 'object' ? String(r[k]).startsWith(v.prefix) : r[k] === v));
const svc = {
  insertRows: async (t, rows) => { const inserted = [], failed = []; rows.forEach((r) => { const row = { ...r, [t === 'groups' ? 'gid' : 'id']: ++seq }; tables[t].push(row); inserted.push(row); }); return { inserted, failed }; },
  selectRows: async (t, where) => tables[t].filter((r) => match(r, where)),
  countWhere: async (t, where) => tables[t].filter((r) => match(r, where)).length,
  listColumns: async () => cols,
};
const out = {};
const normal = await lib.normalRow(svc);
out.flat = lib.flatRow(normal);
out.columns = await lib.columnsOf(svc);
try { out.leftover = await lib.leftover(svc) ?? 'なし'; } catch (e) { out.leftover = e.message; }
const mark = 'WCabc123';
try { out.rejected = await lib.insertState(svc, normal, values, mark, []); } catch (e) { out.err = e.message; }
out.tables = tables;
console.log(JSON.stringify(out));
`;
  w(path.join(tmp, 'lib', 'probe4.mjs'), probe4);
  const CC = { clients: [{ name: 'id', type: 'INTEGER', primaryKey: true }, { name: 'name', type: 'TEXT', nullable: false }, { name: 'code', type: 'TEXT' }, { name: 'memo', type: 'TEXT' }, { name: 'group_id', type: 'INTEGER' }], groups: [{ name: 'gid', type: 'INTEGER', primaryKey: true }, { name: 'name', type: 'TEXT', nullable: false }, { name: 'label', type: 'TEXT' }] };
  const T0 = () => ({ clients: [{ id: 1, name: '子', code: 'c', memo: 'm', group_id: 5 }], groups: [{ gid: 5, name: '親', label: 'l' }] });
  const probeOf = (db, tables, values, name) => {
    const dir = path.join(tmp, 'lib-' + name); const lib = path.join(dir, 'worst-case-lib.ts');
    writeLib(lib, JSON.stringify(M.buildKit(goodKit(), db, '前の形'), null, 2));
    w(path.join(dir, 'values.json'), '{"sets":{"s":[{"name":1,"code":1}]}}');
    const r = spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings', path.join(tmp, 'lib', 'probe4.mjs'), lib, JSON.stringify(tables), JSON.stringify(CC), JSON.stringify(values)], { encoding: 'utf8', env: Object.assign({}, process.env, { WORST_CASE_OUT: dir }) });
    try { return JSON.parse(r.stdout); } catch (e) { throw new Error(r.stdout + r.stderr); }
  };
  const sameDb = (fc) => { const d = loginDb(); d.login = 'ない'; d.filterColumn = fc; return d; };
  t('子の表と親の表に同じ名前の列があるとき、row と columns は、親の表の列を「<親の表の名前>__<列>」で、子の表の列と並べ、子の表の値を上書きしない', () => {
    const P = probeOf(sameDb('ない'), T0(), [], 'same1');
    assert.strictEqual(P.flat.name, '子'); assert.strictEqual(P.flat.groups__name, '親');
    assert.deepStrictEqual([P.flat.gid, P.flat.id, P.flat.label, P.flat.group_id], [5, 1, 'l', 5]);
    assert.deepStrictEqual([P.columns.name, P.columns.groups__name, P.columns.gid], [{ nullable: false, primaryKey: false, type: 'TEXT' }, { nullable: false, primaryKey: false, type: 'TEXT' }, { nullable: false, primaryKey: true, type: 'INTEGER' }]);
  });
  t('値の組の「<親の表の名前>__<列>」の値は親の行のその列に入り、子の表の列の値は子の行に入る。親の名前のない値は、親のふだんの 1 行の値を使う', () => {
    const P = probeOf(sameDb('ない'), T0(), [{ name: '子の極端', groups__name: '親の極端' }, { name: '子 2' }], 'same2');
    assert.ok(!P.err, P.err);
    // 入れる行の主キーは 100 の次から振るので、100 より大きい行を入れた行として選ぶため。
    const g = P.tables.groups.filter(x => x.gid > 100), c = P.tables.clients.filter(x => x.id > 100);
    assert.deepStrictEqual(g.map(x => x.name), ['親の極端', '親']);
    assert.deepStrictEqual(c.map(x => x.name), ['子の極端', '子 2']);
    assert.deepStrictEqual(c.map(x => x.group_id), g.map(x => x.gid));
  });
  t('表の列にない項目(親の名前の形を含む)は、止まり、使える列に親の名前を挙げる', () => {
    const P = probeOf(sameDb('ない'), T0(), [{ groups__nothing: 1 }], 'same3');
    assert.match(P.err, /項目 groups__nothing が、表の列にない/); assert.ok(P.err.includes('groups__name'), P.err);
  });
  t('絞り込みの欄が探す列が子の表の列のとき、点検用の行のその列に「目印-行の番号(4 桁)」を入れる', () => {
    const P = probeOf(sameDb({ table: 'clients', column: 'code', evidence: ev('client.html', 6, 'clients.code LIKE $2') }), T0(), [{}, {}], 'fcc');
    // 入れる行の主キーは 100 の次から振るので、100 より大きい行を入れた行として選ぶため。
    assert.deepStrictEqual(P.tables.clients.filter(x => x.id > 100).map(x => x.code), ['WCabc123-0001', 'WCabc123-0002']);
  });
  t('絞り込みの欄が探す列が親の表の列のとき、親の行のその列に「目印-行の番号(4 桁)」を入れ、子の行には入れない', () => {
    const P = probeOf(sameDb({ table: 'groups', column: 'label', evidence: ev('client.html', 10, 'WHERE groups.gname = $3') }), T0(), [{}, {}], 'fcp');
    // 入れる行の主キーは 100 の次から振るので、100 より大きい行を入れた行として選ぶため。
    assert.deepStrictEqual(P.tables.groups.filter(x => x.gid > 100).map(x => x.label), ['WCabc123-0001', 'WCabc123-0002']);
    // 入れる行の主キーは 100 の次から振るので、100 より大きい行を入れた行として選ぶため。
    assert.ok(P.tables.clients.filter(x => x.id > 100).every(x => x.code === 'c'));
  });
  t('残りの行の確かめは、親の表の絞り込みの列の頭が WC の行も数え、子の表の絞り込みの列も数える', () => {
    const fp = sameDb({ table: 'groups', column: 'label', evidence: ev('client.html', 10, 'WHERE groups.gname = $3') });
    const t1 = T0(); t1.groups.push({ gid: 6, name: 'x', label: 'WC000000-0001' });
    assert.match(probeOf(fp, t1, [], 'lo1').leftover, /頭が WC の行が 1 行残っている/);
    assert.strictEqual(probeOf(fp, T0(), [], 'lo2').leftover, 'なし');
    const fc = sameDb({ table: 'clients', column: 'id', evidence: ev('client.html', 6, 'clients.code LIKE $2') });
    const t2 = T0(); t2.clients.push({ id: 'WC000000-0001', name: 'n', code: 'c', memo: 'm', group_id: 5 });
    assert.match(probeOf(fc, t2, [], 'lo3').leftover, /頭が WC の行が 1 行残っている/);
  });
  t('normal-row の雛形は、row を flatRow で作る', () => {
    const n = M.templates()['ふだんの 1 行を読むテストの雛形'];
    assert.ok(n.includes('row: flatRow(n)') && n.includes('flatRow'));
  });

  // db-plan.json の足すファイルのパス(依頼の 6)
  t('db-plan.json の足すファイルは、準備の一式と一時フォルダを絶対パスで渡しても、相対パスで渡しても、work/worst-case/<名前> で書く', () => {
    const k = makeKit('kit-paths');
    const T = setTmp('tpaths', goodKit(), goodDb());
    const want = M.FILES.map(f => 'work/worst-case/' + f[1]);
    assert.strictEqual(run(['--plan-only', '--tmp', T, '--kit', k], { cwd: os.homedir() }).status, 0);
    assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(T, 'db-plan.json'), 'utf8')).files.map(f => f.path), want);
    assert.strictEqual(run(['--plan-only', '--tmp', 'tpaths', '--kit', 'kit-paths'], { cwd: tmp }).status, 0);
    assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(T, 'db-plan.json'), 'utf8')).files.map(f => f.path), want);
  });

  // ふだんの 1 行を読む処理(依頼の 1、2、5)。記入ごとに共通の部品を書き、偽の DB のサービスで確かめる。
  const probe3 = String.raw`
const lib = await import(process.argv[2]);
const tables = JSON.parse(process.argv[3]);
const cols = JSON.parse(process.argv[4]);
const svc = {
  selectRows: async (t, where) => (tables[t] ?? []).filter((r) => !where || Object.entries(where).every(([k, v]) => r[k] === v)),
  countWhere: async (t, where) => (await svc.selectRows(t, where)).length,
  listColumns: async () => cols,
};
const out = {};
try { out.normal = await lib.normalRow(svc); } catch (e) { out.err = e.message; }
out.columns = await lib.columnsOf(svc);
out.shown = await lib.shownCount(svc);
console.log(JSON.stringify(out));
`;
  w(path.join(tmp, 'lib', 'probe3.mjs'), probe3);
  const normalOf = (db, tables, cols, name) => {
    const dir = path.join(tmp, 'lib-' + name);
    const lib = path.join(dir, 'worst-case-lib.ts');
    writeLib(lib, JSON.stringify(M.buildKit(goodKit(), db, '前の形'), null, 2));
    const r = spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings', path.join(tmp, 'lib', 'probe3.mjs'), lib, JSON.stringify(tables), JSON.stringify(cols)], { encoding: 'utf8', env: Object.assign({}, process.env, { WORST_CASE_OUT: dir }) });
    try { return JSON.parse(r.stdout); } catch (e) { throw new Error(r.stdout + r.stderr); }
  };
  const COLS = { clients: [{ name: 'id', type: 'INTEGER', nullable: true }, { name: 'name', type: 'TEXT', nullable: false }, { name: 'point', type: 'numeric(5,2)', nullable: false }, { name: 'active', type: 'boolean', nullable: false }, { name: 'memo', type: 'TEXT', nullable: true }, { name: 'owner_id', type: 'INTEGER', nullable: false }, { name: 'group_id', type: 'INTEGER', nullable: true }], groups: [{ name: 'gid', type: 'INTEGER', nullable: false, primaryKey: true }, { name: 'gname', type: 'TEXT', nullable: false }] };
  const noParentLogin = () => { const d = loginDb(); d.parent = 'ない'; return d; };
  t('子の表が 0 行のときは、列の一覧からふだんの 1 行を作る(主キーと値なしを許す列は null、数は 0、真偽は false、ほかは空の文字、login の列はその人の値)。built は true', () => {
    const P1 = normalOf(noParentLogin(), { clients: [] }, COLS, 'built');
    assert.deepStrictEqual(P1.normal, { child: { id: null, name: '', point: 0, active: false, memo: null, owner_id: 42, group_id: null }, parent: null, built: true });
    const P2 = normalOf(goodDb(), { clients: [] }, COLS, 'built2');
    assert.strictEqual(P2.normal.child.owner_id, 0);
  });
  t('ほかの人の行だけがあるときも、画面に出る行がないので作る。その人の行があるときは、その人の行のうち主キーが最小の行を読み、built を持たない', () => {
    const other = [{ id: 1, name: '他人', owner_id: 7 }];
    assert.strictEqual(normalOf(noParentLogin(), { clients: other }, COLS, 'other').normal.built, true);
    const P = normalOf(noParentLogin(), { clients: other.concat([{ id: 9, name: '本人 2', owner_id: 42 }, { id: 5, name: '本人', owner_id: 42 }]) }, COLS, 'mine');
    assert.deepStrictEqual([P.normal.child.id, P.normal.built, P.shown], [5, undefined, 2]);
  });
  t('子の表が 0 行で、親の表があるときは、結ぶ親の行を決められないとして止まる', () => {
    assert.match(normalOf(loginDb(), { clients: [], groups: [] }, COLS, 'parent').err, /親の表 groups があるので、ふだんの 1 行が結ぶ親の行を決められない/);
  });
  t('0 件と 1 件を作れるかの数は、表の全部の件数でなく、画面に出る子の表の行(login があればその人の行)の数', () => {
    const rows = { clients: [{ id: 1, owner_id: 7 }, { id: 2, owner_id: 7 }] };
    assert.strictEqual(normalOf(noParentLogin(), rows, COLS, 'cnt1').shown, 0);
    assert.strictEqual(normalOf(goodDb(), rows, COLS, 'cnt2').shown, 2);
    const m = M.templates()['測るテストの雛形'];
    assert.ok(m.includes('const shown = await shownCount(svc);') && m.includes('!canNarrow() && shown > 0') && !m.includes('Object.values(before).some'));
  });
  t('columns は、列ごとの nullable と primaryKey を持つ(主キーは listColumns の primaryKey か kit-db.json の primaryKey で見分け、親の列に子の列を重ねる)', () => {
    const c = normalOf(loginDb(), { clients: [{ id: 1, owner_id: 42, group_id: 3 }], groups: [{ gid: 3, gname: 'G' }] }, COLS, 'cols').columns;
    assert.deepStrictEqual([c.id, c.memo, c.name, c.gid, c.gname], [{ nullable: true, primaryKey: true, type: 'INTEGER' }, { nullable: true, primaryKey: false, type: 'TEXT' }, { nullable: false, primaryKey: false, type: 'TEXT' }, { nullable: false, primaryKey: true, type: 'INTEGER' }, { nullable: false, primaryKey: false, type: 'TEXT' }]);
  });
  t('ふだんの 1 行を読むテストの雛形は、kit-rows.json に built と columns と目印の列の候補 marks を書く。測るテストの雛形は、測る道具に rowProbes の値の文字を渡す', () => {
    const n = M.templates()['ふだんの 1 行を読むテストの雛形'];
    assert.ok(n.includes('built: n.built === true') && n.includes('columns: await columnsOf(svc)') && n.includes('marks: await markCandidates(svc)'));
    assert.ok(M.templates()['測るテストの雛形'].includes('rows: rowProbes(VALUES, NORMAL)'));
  });

  // 調べて合わせる部品(合わせ方 adjust.json、アダプタの 4 つの差し込み口、失敗の種類、調べる道具)を、偽の DB のサービスと偽の画面で確かめる。
  const probe6 = String.raw`
const lib = await import(process.argv[2]);
const mode = process.argv[3];
const tables = { clients: [{ id: 'A-1', name: '子', memo: 'm', note: 'n' }] };
const cols = { clients: [{ name: 'id', type: 'TEXT', primaryKey: true }, { name: 'name', type: 'TEXT', nullable: false }, { name: 'memo', type: 'TEXT' }, { name: 'note', type: 'TEXT', nullable: false }, { name: 'num', type: 'INTEGER', nullable: true }] };
let lists = 0;
const match = (r, w) => !w || Object.entries(w).every(([k, v]) => (v && typeof v === 'object' ? String(r[k]).startsWith(v.prefix) : r[k] === v));
const svc = {
  insertRows: async (t, rows) => { const inserted = [], failed = []; rows.forEach((r, index) => { if (r.id == null) { failed.push({ index, reason: 'id がない' }); return; } tables[t].push(r); inserted.push(r); }); return { inserted, failed }; },
  selectRows: async (t, where) => tables[t].filter((r) => match(r, where)),
  deleteRows: async (t, wheres) => { for (const w of wheres) tables[t] = tables[t].filter((r) => !match(r, w)); return { deleted: [], failed: [] }; },
  countWhere: async (t, where) => tables[t].filter((r) => match(r, where)).length,
  listColumns: async () => { lists++; return cols; },
};
const out = {};
const normal = { child: tables.clients[0], parent: null };
if (mode === 'keys') {
  tables.clients.push({ id: 'WCabc123-0001', name: '残り', memo: 'x', note: 'y' });
  out.rejected = await lib.insertState(svc, normal, [{ name: '一' }, { name: '二' }], 'WCabc123', []);
  out.ids = tables.clients.slice(2).map((r) => r.id);
  out.notes = tables.clients.slice(2).map((r) => r.note);
  out.lists = lists;
  out.markKey = [lib.markKey('WCabc123', 7, null), lib.markKey('WCabc123', 7, 9), lib.markKey('WCabc123', 7, 13)];
  try { lib.markKey('WCabc123', 7, 4); } catch (e) { out.short = e.message; }
  out.max = await lib.maxKey({ selectRows: async () => [{ id: 3 }, { id: 11 }, { id: 'x' }] }, 'clients', 'id');
  out.maxOf = await lib.maxKey({ maxOf: async () => 20 }, 'clients', 'id');
}
if (mode === 'patch') {
  try { out.ok = await lib.insertState(svc, normal, [{ name: '一' }], 'WCabc123', []); out.okNote = tables.clients.at(-1).note; } catch (e) { out.okErr = e.message; }
  process.env.PATCH_ITEM = '1';
  try { await lib.insertState(svc, normal, [{ name: '二' }], 'WCabc123', []); } catch (e) { out.itemErr = e.message; }
}
if (mode === 'rejected') {
  out.columns = await lib.probeRejected(svc, normal, [{ name: '一', note: null }], 'WCabc123');
  const svc2 = Object.assign({}, svc, { listColumns: async () => ({ clients: cols.clients.map((c) => (c.name === 'id' ? Object.assign({}, c, { hasDefault: true }) : c)) }) });
  out.withDefault = await lib.probeRejected(svc2, normal, [{ name: '一', note: null }], 'WCabc123');
  out.none = lib.allRejectedError('worst', 2, [{ index: 0, reason: 'x' }]);
  const e = lib.allRejectedError('worst', 2, [{ index: 0, reason: 'x' }, { index: 1, reason: 'y' }]);
  out.all = [e.message, lib.failureOf(e)];
  out.skip = [lib.allRejectedError('stop', 1, [{ index: 0, reason: 'x' }]), lib.allRejectedError('empty', 0, [])];
  out.untagged = lib.failureOf(new Error('ほかの失敗'));
  out.tagged = lib.failureOf(Object.assign(new Error('x'), { tag: 'not-shown', detail: { state: 'worst' } }));
}
if (mode === 'shown') {
  // 1 回目の絞り込みのあとに一覧が初めの表示に戻る画面。2 回目の絞り込みで行が出る。
  const st = { opens: 0, narrows: 0, hooks: [] };
  const app = { open: async () => { st.opens++; st.narrows = 0; } };
  const browser = { evaluate: async (fn, arg) => {
    if (arg !== null && typeof arg === 'object' && 'field' in arg) { st.narrows++; return true; }
    if (String(fn).includes('innerText')) return st.narrows >= 2 ? '一' : '初めの表示';
    return true;
  } };
  out.tries = (await lib.probeShown(app, browser, 'WCabc', [{ name: '一' }], 300)).map((x) => [x.way, x.shown]);
  out.opens = st.opens;
  out.show = [await lib.show(app, browser, 'WCabc', [{ name: '一' }]), st.narrows];
  out.hooks = globalThis.__hooks;
}
if (mode === 'reopen') {
  // 開き直した画面でだけ、絞り込みで行が出る画面。
  const st = { opens: 0, narrows: 0 };
  const app = { open: async () => { st.opens++; } };
  const browser = { evaluate: async (fn, arg) => {
    if (arg !== null && typeof arg === 'object' && 'field' in arg) { st.narrows++; return true; }
    if (String(fn).includes('innerText')) return st.opens >= 2 ? '一' : '初めの表示';
    return true;
  } };
  out.show = [await lib.show(app, browser, 'WCabc', [{ name: '一' }]), st.opens, st.narrows];
}
console.log(JSON.stringify(out));
`;
  w(path.join(tmp, 'lib', 'probe6.mjs'), probe6);
  // 何もしない形のほかに、呼ばれた差し込み口を記録し、PATCH_ITEM のときに項目の列を変えるアダプタ。
  const spyAdapter = "type Row = Record<string, any>;\n(globalThis as any).__hooks = [];\nexport async function afterOpen(ctx: any): Promise<void> { (globalThis as any).__hooks.push('afterOpen'); }\nexport async function narrow(ctx: any): Promise<boolean | undefined> { (globalThis as any).__hooks.push('narrow'); return undefined; }\nexport async function waitShown(ctx: any): Promise<boolean | undefined> { (globalThis as any).__hooks.push('waitShown'); return undefined; }\nexport async function patchRow(row: Row, ctx: any): Promise<Row | undefined> { if (process.env.PATCH_ITEM) return { ...row, name: '変えた' }; return { ...row, note: '直した' }; }\n";
  const keyDb = () => { const d = goodDb(); d.child.primaryKey = 'id'; d.filterColumn = 'ない'; return d; };
  const noFilter = () => { const k = goodKit(); k.filter = { inputSelector: 'ない', submit: 'ない', buttonSelector: 'ない', evidence: k.filter.evidence }; return k; };
  let runs6 = 0;
  const run6 = (mode, files, adapter, kitVals) => {
    const dir = path.join(tmp, 'lib6-' + mode + '-' + (++runs6)); const lib = path.join(dir, 'worst-case-lib.ts');
    writeLib(lib, JSON.stringify(M.buildKit(kitVals || noFilter(), keyDb(), '前の形'), null, 2), adapter);
    w(path.join(dir, 'values.json'), '{"sets":{}}');
    for (const [n, v] of Object.entries(files || {})) w(path.join(dir, n), JSON.stringify(v));
    const r = spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings', path.join(tmp, 'lib', 'probe6.mjs'), lib, mode], { encoding: 'utf8', env: Object.assign({}, process.env, { WORST_CASE_OUT: dir }) });
    try { return JSON.parse(r.stdout); } catch (e) { throw new Error(r.stdout + r.stderr); }
  };
  t('合わせ方の keys が mark のとき、採番なしの文字の主キーに「目印-行の番号(4 桁)」を入れ、同じ値の行があれば番号を進める。fill は値なしの列だけに入る。列の一覧は 1 回だけ読む', () => {
    const P = run6('keys', { 'adjust.json': { keys: { child: 'mark' }, fill: [{ side: 'child', column: 'note', value: '埋めた' }] } });
    assert.deepStrictEqual(P.rejected, []);
    assert.deepStrictEqual(P.ids, ['WCabc123-0002', 'WCabc123-0003']);
    assert.deepStrictEqual(P.notes, ['n', 'n']);
    assert.strictEqual(P.lists, 1);
    assert.deepStrictEqual(P.markKey, ['WCabc123-0007', 'Wabc10007', 'WCabc123-0007']);
    assert.match(P.short, /主キーの長さの上限 4 文字/);
    assert.deepStrictEqual([P.max, P.maxOf], [11, 20]);
  });
  t('合わせ方がないときは主キーを入れず(DB が振る)、採番なしの表では DB が受け付けない', () => {
    const P = run6('keys', {});
    assert.strictEqual(P.rejected.length, 2);
  });
  t('アダプタの patchRow は、項目でない列を直せ、項目の列(items.json の name)の値を変えたら止まる', () => {
    const P = run6('patch', { 'adjust.json': { keys: { child: 'mark' } }, 'items.json': { items: [{ name: 'name' }] } }, spyAdapter);
    assert.deepStrictEqual([P.ok, P.okNote, P.okErr], [[], '直した', undefined]);
    assert.match(P.itemErr, /変えてはいけない列 clients\.name の値を変えた/);
  });
  t('失敗の種類: DB が 1 行も受け付けない状態は all-rejected(処理が止まる値と 0 件の状態は見ない)、tag のない Error は failure.json に書かない', () => {
    const P = run6('rejected', {});
    assert.strictEqual(P.none, null);
    assert.match(P.all[0], /状態 worst の点検用の行を 1 行も受け付けなかった/);
    assert.deepStrictEqual(P.all[1], { tag: 'all-rejected', detail: { state: 'worst', reason: 'x' } });
    assert.deepStrictEqual(P.skip, [null, null]);
    assert.deepStrictEqual([P.untagged, P.tagged], [null, { tag: 'not-shown', detail: { state: 'worst' } }]);
  });
  t('調べる道具(DB が受け付けない): 採番なしの文字の主キーと、値なしを許さない列の値なしを挙げる。既定の値を持つ主キーは挙げない', () => {
    const P = run6('rejected', {});
    assert.deepStrictEqual(P.columns, [{ table: 'clients', column: 'id', why: '採番なしの主キー', type: 'TEXT' }, { table: 'clients', column: 'note', why: '値なし', type: 'TEXT' }]);
    assert.deepStrictEqual(P.withDefault, [{ table: 'clients', column: 'note', why: '値なし', type: 'TEXT' }]);
  });
  t('調べる道具(行が出ない): 1 回目の絞り込みのあとに一覧が初めの表示に戻る見本の画面で、2 回目に出たことを書く。アダプタの 3 つの差し込み口を呼ぶ', () => {
    const P = run6('shown', {}, spyAdapter, goodKit());
    assert.deepStrictEqual(P.tries, [['narrow', false], ['narrow', true]]);
    assert.strictEqual(P.opens, 1);
    assert.deepStrictEqual(P.show, [true, 2]);
    for (const h of ['afterOpen', 'narrow', 'waitShown']) assert.ok(P.hooks.includes(h), h);
  });
  t('合わせ方の narrow の reopen が真のとき、やり直しで出なければ開き直す', () => {
    const P = run6('reopen', { 'adjust.json': { narrow: { tries: 0, waitMs: 300, reopen: true } } }, null, goodKit());
    assert.deepStrictEqual(P.show, [true, 2, 2]);
    const Q = run6('reopen', { 'adjust.json': { narrow: { tries: 1, waitMs: 300, reopen: false } } }, null, goodKit());
    assert.deepStrictEqual(Q.show, [true, 1, 2]);
  });
  // 調べる道具(項目にない見出し): アイコンだけの列を持つ見本の画面を、ツールのフォルダの Chromium で開き、列ごとの holdsRowValue を確かめる。
  const probe7 = String.raw`
import { createRequire } from 'node:module';
const lib = await import(process.argv[2]);
const pw = createRequire(import.meta.url)(process.argv[3]);
const browser = await pw.chromium.launch({ headless: true });
const out = {};
try {
  const page = await browser.newPage();
  await page.setContent('<table id="list"><thead><tr><th>名前</th><th>メモ</th><th>操作</th></tr></thead><tbody id="rows"><tr><td>山田</td><td>見本の説明</td><td><button aria-label="消す">🗑</button></td></tr></tbody></table>');
  const app = { open: async () => {} };
  const fake = { evaluate: (fn, arg) => (arg === undefined ? page.evaluate(fn) : page.evaluate(fn, arg)) };
  out.columns = await lib.probeHeadings(app, fake, 'WCabc', [{ name: '山田' }], { name: '山田', memo: '見本の説明', id: 1 }, '#list');
} finally { await browser.close(); }
console.log(JSON.stringify(out));
`;
  w(path.join(tmp, 'lib', 'probe7.mjs'), probe7);
  t('調べる道具(項目にない見出し): アイコンだけの列を持つ見本の画面で、その列だけ holdsRowValue が false になる', () => {
    const dir = path.join(tmp, 'lib7'); const lib = path.join(dir, 'worst-case-lib.ts');
    writeLib(lib, JSON.stringify(M.buildKit(noFilter(), keyDb(), '前の形'), null, 2));
    w(path.join(dir, 'values.json'), '{"sets":{}}');
    const pw = path.join(__dirname, '..', '..', '.tools', 'node_modules', 'playwright');
    const r = spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings', path.join(tmp, 'lib', 'probe7.mjs'), lib, pw], { encoding: 'utf8', env: Object.assign({}, process.env, { WORST_CASE_OUT: dir }) });
    let P = null; try { P = JSON.parse(r.stdout); } catch (e) { throw new Error(r.stdout + r.stderr); }
    assert.deepStrictEqual(P.columns, [{ heading: '名前', holdsRowValue: true }, { heading: 'メモ', holdsRowValue: true }, { heading: '操作', holdsRowValue: false }]);
  });
  // 一覧の部品が遅れて出る見本の画面(入れる欄と検索のボタンが 0.6 秒後に出て、ボタンは 1.2 秒後に押せる状態になる)を、ツールのフォルダの Chromium で開き、narrow が部品を待ってから目印を入れて押すかを確かめる。
  const probeWait = String.raw`
import { createRequire } from 'node:module';
const lib = await import(process.argv[2]);
const pw = createRequire(import.meta.url)(process.argv[3]);
const browser = await pw.chromium.launch({ headless: true });
const out = {};
try {
  const page = await browser.newPage();
  await page.setContent('<div id="box"></div><ul id="rows"></ul><script>setTimeout(() => { document.getElementById("box").innerHTML = "<input id=q><button id=go disabled>検索</button>"; document.getElementById("go").onclick = () => { document.getElementById("rows").innerHTML = "<li>" + document.getElementById("q").value + "</li>"; }; }, 600); setTimeout(() => { document.getElementById("go").disabled = false; }, 1200);</script>');
  const fake = { evaluate: (fn, arg) => (arg === undefined ? page.evaluate(fn) : page.evaluate(fn, arg)) };
  const t0 = Date.now();
  out.narrowed = await lib.narrow(fake, 'WCabc');
  out.waited = Date.now() - t0 >= 1000;
  out.rows = await page.evaluate(() => document.getElementById('rows').innerText);
  const page2 = await browser.newPage();
  await page2.setContent('<p>部品のない画面</p>');
  const fake2 = { evaluate: (fn, arg) => (arg === undefined ? page2.evaluate(fn) : page2.evaluate(fn, arg)) };
  out.never = await lib.waitControls(fake2, '#q', '#go', 700);
} finally { await browser.close(); }
console.log(JSON.stringify(out));
`;
  w(path.join(tmp, 'lib', 'probe-wait.mjs'), probeWait);
  t('narrow は、入れる欄と検索のボタンが遅れて出る画面でも、出て押せる状態になってから目印を入れて押し、出ない画面は待ちの上限で false を返す', () => {
    const dir = path.join(tmp, 'lib8'); const lib = path.join(dir, 'worst-case-lib.ts');
    const k = goodKit(); k.filter = { inputSelector: '#q', submit: 'click', buttonSelector: '#go', evidence: k.filter.evidence };
    writeLib(lib, JSON.stringify(M.buildKit(k, goodDb(), '前の形'), null, 2));
    w(path.join(dir, 'values.json'), '{"sets":{}}');
    const pw = path.join(__dirname, '..', '..', '.tools', 'node_modules', 'playwright');
    const r = spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings', path.join(tmp, 'lib', 'probe-wait.mjs'), lib, pw], { encoding: 'utf8', env: Object.assign({}, process.env, { WORST_CASE_OUT: dir }) });
    let P = null; try { P = JSON.parse(r.stdout); } catch (e) { throw new Error(r.stdout + r.stderr); }
    assert.deepStrictEqual(P, { narrowed: true, waited: true, rows: 'WCabc', never: false });
  });
  t('測るテストの雛形は、前の failure.json を消し、3 つの種類の失敗だけを failure.json に書く。調べるテストの雛形は、WORST_CASE_PROBE が 1 のときだけ動き、入れた行を必ず消す', () => {
    const m = M.templates()['測るテストの雛形'];
    for (const x of ["rmSync(join(OUT, 'failure.json'), { force: true })", 'const f = failureOf(e);', "writeFileSync(join(OUT, 'failure.json')", 'allRejectedError(state']) assert.ok(m.includes(x), x);
    const p = M.templates()['調べるテストの雛形'];
    for (const x of ["process.env.WORST_CASE_PROBE !== '1'", 'probeRejected', 'probeShown', 'probeHeadings', "join(OUT, 'probe.json')", 'finally', 'removeMarked']) assert.ok(p.includes(x), x);
  });
  t('--verify: 書いたままなら合格、雛形と違うファイルと、雛形にないテストのファイルは外れ。アダプタは書き換えても外れにしない。一時フォルダの adapter.ts は写す', () => {
    const k = makeKit('kit-verify');
    const T = setTmp('tverify', goodKit(), goodDb());
    w(path.join(T, 'adapter.ts'), spyAdapter);
    assert.strictEqual(run(['--tmp', T, '--kit', k]).status, 0);
    const dir = path.join(k, 'work', 'worst-case');
    assert.strictEqual(fs.readFileSync(path.join(dir, 'adapter.ts'), 'utf8'), spyAdapter);
    const ok = run(['--verify', '--tmp', T, '--kit', k]);
    assert.strictEqual(ok.status, 0, ok.stdout + ok.stderr); assert.ok(ok.stdout.startsWith('確かめた: '));
    fs.appendFileSync(path.join(dir, 'adapter.ts'), '\n// 直した\n');
    assert.strictEqual(run(['--verify', '--tmp', T, '--kit', k]).status, 0);
    fs.appendFileSync(path.join(dir, 'worst-case-lib.ts'), '\n// 直した\n');
    w(path.join(dir, 'ai-probe.e2e.ts'), '');
    const bad = run(['--verify', '--tmp', T, '--kit', k]);
    assert.strictEqual(bad.status, 1);
    // 2 つの外れの行を、行の頭と行の終わりで確かめるため。
    assert.ok(/^外れ: worst-case-lib\.ts: 雛形から書いた中身と違う$/m.test(bad.stdout) && /^外れ: ai-probe\.e2e\.ts: /m.test(bad.stdout), bad.stdout);
    assert.strictEqual(run(['--verify', '--clean', '--kit', k]).status, 2);
  });

  // ログインした人の値を、テストを実行するときに DB から引く記入(login.lookup)
  w(path.join(kit, 'prep', 'data.ts'), "INSERT INTO team (name) VALUES ('e2e-team-a') RETURNING id\n");
  const lookupDb = () => Object.assign(goodDb(), { login: { column: 'owner_id', lookup: { table: 'team', where: { name: 'e2e-team-a' }, pick: 'id' }, evidence: ev('client.html', 4, 'clients.owner_id = $1'), valueEvidence: ev('prep/data.ts', 1, "'e2e-team-a'") } });
  t('lookup の記入は、where の値を含む行を根拠に合格し、buildKit は login を列と lookup(table、where、pick)にする', () => {
    assert.deepStrictEqual(checkExtra(lookupDb()).violations, []);
    assert.deepStrictEqual(checkExtra(lookupDb()).undecided, []);
    assert.deepStrictEqual(M.buildKit(goodKit(), lookupDb()).login, { column: 'owner_id', lookup: { table: 'team', where: { name: 'e2e-team-a' }, pick: 'id' } });
  });
  t('lookup の where の値を含まない引用は「外れ: login.valueEvidence」、value と lookup の両方を書いた記入と、どちらもない記入は外れ', () => {
    const a = lookupDb(); a.login.valueEvidence = ev('prep/data.ts', 1, 'INSERT INTO team');
    assert.deepStrictEqual(checkExtra(a).violations.map(v => v.path), ['login.valueEvidence']);
    assert.match(checkExtra(a).violations[0].reason, /where の列「name」の値「e2e-team-a」を含まない/);
    const b = lookupDb(); b.login.value = 42;
    assert.ok(checkKitDb(b, kit).violations.some(v => v.path === 'login.value' && /一緒に書けない/.test(v.reason)), JSON.stringify(checkKitDb(b, kit).violations));
    const c = lookupDb(); delete c.login.lookup;
    assert.ok(checkKitDb(c, kit).violations.some(v => v.path === 'login.value' && /欄「value」がない/.test(v.reason)), JSON.stringify(checkKitDb(c, kit).violations));
  });
  t('lookup の形の外れ(where が空、pick がない、知らない欄、名前に空白)は外れで、where の値の「決まらない」は決まらないとして出す', () => {
    const bad = [d => { d.login.lookup.where = {}; }, d => { delete d.login.lookup.pick; }, d => { d.login.lookup.extra = 1; }, d => { d.login.lookup.table = 'te am'; }, d => { d.login.lookup.where = { 'na me': 'x' }; }];
    for (const f of bad) { const d = lookupDb(); f(d); assert.ok(checkKitDb(d, kit).violations.length > 0, f.toString()); }
    const e = lookupDb(); e.login.lookup.where = {}; assert.ok(checkKitDb(e, kit).violations.some(v => /欄を 1 個以上持たない/.test(v.reason)));
    const u = lookupDb(); u.login.lookup.where.name = '決まらない'; u.login.valueEvidence = ev('prep/data.ts', 1, 'INSERT INTO team');
    const r = checkExtra(u);
    assert.deepStrictEqual([r.violations, r.undecided], [[], ['login.lookup.where.name']]);
  });
  t('CLI: lookup の記入で 8 つのファイルを書き、共通の部品は lookup を持ち、--verify は合格する。where の値の決まらない(ログインした人の値が決まらない)は、終了コード 4 で調べて合わせるに回す', () => {
    const k = makeKit('kit-lookup'); w(path.join(k, 'prep', 'data.ts'), "INSERT INTO team (name) VALUES ('e2e-team-a') RETURNING id\n");
    const T = setTmp('tlookup', goodKit(), lookupDb());
    const r = run(['--tmp', T, '--kit', k]);
    assert.strictEqual(r.status, 0, r.stdout + r.stderr);
    const lib = fs.readFileSync(path.join(k, 'work', 'worst-case', 'worst-case-lib.ts'), 'utf8');
    assert.ok(lib.includes('"lookup": {') && lib.includes('"pick": "id"') && lib.includes('"name": "e2e-team-a"'), lib.slice(0, 400));
    const v = run(['--verify', '--tmp', T, '--kit', k]);
    assert.strictEqual(v.status, 0, v.stdout + v.stderr);
    const u = lookupDb(); u.login.lookup.where.name = '決まらない'; u.login.valueEvidence = ev('prep/data.ts', 1, 'INSERT INTO team');
    const x = run(['--tmp', setTmp('tlookup3', goodKit(), u), '--kit', k]);
    // 2 つの行が、それぞれ 1 行としてそのまま出ることを確かめるため。
    assert.strictEqual(x.status, 4, x.stdout); assert.ok(/^回す: 調べて合わせる$/m.test(x.stdout) && /^決まらない: login\.lookup\.where\.name$/m.test(x.stdout), x.stdout);
  });
  // 共通の部品が lookup で引いた値を、画面に出る行の数、ふだんの 1 行、点検用の行の login の列に使うかを、偽の DB のサービスで確かめる。
  const probe8 = String.raw`
const lib = await import(process.argv[2]);
const tables = JSON.parse(process.argv[3]);
const cols = JSON.parse(process.argv[4]);
let seq = 100, selects = 0;
const match = (r, w) => !w || Object.entries(w).every(([k, v]) => (v && typeof v === 'object' ? String(r[k]).startsWith(v.prefix) : r[k] === v));
const svc = {
  insertRows: async (t, rows) => { const inserted = rows.map((r) => ({ ...r, id: ++seq })); tables[t].push(...inserted); return { inserted, failed: [] }; },
  selectRows: async (t, where) => { if (t === 'team') selects++; return (tables[t] ?? []).filter((r) => match(r, where)); },
  deleteRows: async () => ({ deleted: [], failed: [] }),
  countWhere: async (t, where) => (tables[t] ?? []).filter((r) => match(r, where)).length,
  listColumns: async () => cols,
};
const out = {};
try {
  out.value = await lib.loginValue(svc);
  out.shown = await lib.shownCount(svc);
  const normal = await lib.normalRow(svc);
  out.normalId = normal.child.id;
  const stale = { child: { ...normal.child, owner_id: 999 }, parent: null };
  out.rejected = await lib.insertState(svc, stale, [{ name: '一' }, { name: '二' }], 'WCabc123', []);
  out.inserted = tables.clients.filter((r) => r.id > 100).map((r) => r.owner_id);
  out.selects = selects;
} catch (e) { out.err = e.message; out.tag = e.tag ?? null; }
console.log(JSON.stringify(out));
`;
  w(path.join(tmp, 'lib', 'probe8.mjs'), probe8);
  const LC = { clients: [{ name: 'id', type: 'INTEGER', primaryKey: true }, { name: 'name', type: 'TEXT' }, { name: 'memo', type: 'TEXT' }, { name: 'owner_id', type: 'INTEGER' }], team: [{ name: 'id', type: 'INTEGER', primaryKey: true }, { name: 'name', type: 'TEXT' }] };
  const LT = () => ({ team: [{ id: 7, name: 'e2e-team-a' }, { id: 8, name: 'other' }], clients: [{ id: 1, name: '他', memo: 'm', owner_id: 8 }, { id: 3, name: '本人', memo: 'm', owner_id: 7 }, { id: 2, name: '本人 2', memo: 'm', owner_id: 7 }] });
  const lookupOf = (tables, cols, name) => {
    const dir = path.join(tmp, 'lib8-' + name); const lib = path.join(dir, 'worst-case-lib.ts');
    writeLib(lib, JSON.stringify(M.buildKit(goodKit(), lookupDb(), '前の形'), null, 2));
    w(path.join(dir, 'values.json'), '{"sets":{"s":[{"name":"x"}]}}');
    const r = spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings', path.join(tmp, 'lib', 'probe8.mjs'), lib, JSON.stringify(tables), JSON.stringify(cols)], { encoding: 'utf8', env: Object.assign({}, process.env, { WORST_CASE_OUT: dir }) });
    try { return JSON.parse(r.stdout); } catch (e) { throw new Error(r.stdout + r.stderr); }
  };
  t('lookup: selectRows で引いた 1 行の pick の値を、画面に出る行の数とふだんの 1 行に使い、点検用の行の login の列に入れる(ふだんの 1 行の古い値を使わない)。DB からは 1 回だけ引く', () => {
    const P = lookupOf(LT(), LC, 'ok');
    assert.ok(!P.err, P.err);
    assert.deepStrictEqual([P.value, P.shown, P.normalId, P.rejected, P.inserted, P.selects], [7, 2, 2, [], [7, 7], 1]);
  });
  t('lookup: 引けた行が 0 行か 2 行のとき、表が listColumns にないとき、where か pick の列がその表にないときは、失敗の種類 tag を持たない失敗で止まる', () => {
    const zero = LT(); zero.team = [];
    // e2e-team-a の行を 2 行にして、引ける行が 1 行に決まらない場面を作るため。
    const two = LT(); two.team.push({ id: 9, name: 'e2e-team-a' });
    const noTable = Object.assign({}, LC); delete noTable.team;
    const noCol = Object.assign({}, LC, { team: [{ name: 'id', type: 'INTEGER' }] });
    const noPick = Object.assign({}, LC, { team: [{ name: 'name', type: 'TEXT' }] });
    const cases = [[zero, LC, /合う行が 1 行でない\(0 行\)/], [two, LC, /合う行が 1 行でない\(2 行\)/], [LT(), noTable, /表 team が、準備の一式の listColumns が返す表にない/], [LT(), noCol, /列 name が、表 team の列にない/], [LT(), noPick, /列 id が、表 team の列にない/]];
    cases.forEach(([tb, cl, re], i) => { const P = lookupOf(tb, cl, 'bad' + i); assert.match(P.err || '', re); assert.strictEqual(P.tag, null); });
  });

  // lookup の where の語「ログインする利用者の ID」。ID とパスワードは架空の値で、出力、失敗の文、書くファイルに出ないことを確かめる。
  const LOGIN_ID = 'ログインする利用者の ID';
  const FAKE_ID = 'Kakuu.Taro';
  const FAKE_PW = 'kakuu-pass-9z8y7x';
  const idDb = () => Object.assign(goodDb(), { login: { column: 'owner_id', lookup: { table: 'team', where: { login_name: LOGIN_ID }, pick: 'id' }, evidence: ev('client.html', 4, 'clients.owner_id = $1'), valueEvidence: ev('prep/login.sql', 1, 'WHERE login_name = $1') } });
  const usersWith = (body) => "export const users = [];\nexport function userFor(role) { return 'admin'; }\n" + body;
  const withCredentials = usersWith("export function credentialsFromSecrets() { return { admin: { username: '" + FAKE_ID + "', password: '" + FAKE_PW + "' } }; }\n");
  const idKit = (name, users) => {
    const k = makeKit(name);
    w(path.join(k, 'prep', 'login.sql'), 'SELECT id FROM team WHERE login_name = $1\n');
    if (users) w(path.join(k, 'lib', 'users.mjs'), users);
    return k;
  };
  const checkId = (d, k) => require('../facts.js').checkFacts('kit-db', d, { baseDir: k, extra: x => M.dbExtra(x, goodKit(), k) });
  const leaks = (text) => [FAKE_ID, FAKE_ID.toLowerCase(), FAKE_PW].filter((s) => text.includes(s));
  t('lookup の where の語「ログインする利用者の ID」は、列の名前を含む引用で合格し、pick がその列、引用に列の名前がない、value に書いた、users.mjs に credentialsFromSecrets がない、前の形の一式は外れ', () => {
    const k = idKit('kit-id', withCredentials);
    assert.deepStrictEqual(checkId(idDb(), k).violations, []);
    assert.deepStrictEqual(M.buildKit(goodKit(), idDb()).login, { column: 'owner_id', lookup: { table: 'team', where: { login_name: LOGIN_ID }, pick: 'id' } });
    const pick = idDb(); pick.login.lookup.pick = 'login_name';
    assert.deepStrictEqual(checkId(pick, k).violations.map(v => v.path), ['login.lookup.pick']);
    const quote = idDb(); quote.login.valueEvidence = ev('prep/login.sql', 1, 'SELECT id FROM team');
    assert.deepStrictEqual(checkId(quote, k).violations.map(v => v.path), ['login.valueEvidence']);
    const value = idDb(); delete value.login.lookup; value.login.value = LOGIN_ID;
    assert.deepStrictEqual(checkId(value, k).violations.map(v => v.path), ['login.value']);
    assert.deepStrictEqual(checkId(idDb(), idKit('kit-id-nocred')).violations.map(v => v.path), ['login.lookup.where']);
    const old = idKit('kit-id-old', withCredentials); fs.rmSync(path.join(old, 'info'), { recursive: true });
    assert.deepStrictEqual(checkId(idDb(), old).violations.map(v => v.path), ['login.lookup.where']);
  });
  const probeId = String.raw`
const lib = await import(process.argv[2]);
const mode = process.argv[3];
const where = [];
const svc = {
  selectRows: async (t, w) => {
    where.push(w);
    if (mode === 'throws') throw new Error('query failed: ' + JSON.stringify(w), { cause: new Error(JSON.stringify(w)) });
    if (mode === 'zero') return [];
    return [{ id: mode === 'same' ? w.login_name.toLowerCase() : 7 }];
  },
  listColumns: async () => ({ team: [{ name: 'id', type: 'INTEGER', primaryKey: true }, { name: 'login_name', type: 'TEXT' }] }),
};
try {
  const value = await lib.loginValue(svc);
  console.log(JSON.stringify({ value, asked: where.length === 1 && where[0].login_name.length > 0 && where[0].login_name !== 'ログインする利用者の ID' }));
} catch (e) {
  console.log(JSON.stringify({ err: e.message }));
  console.error(e);
}
`;
  w(path.join(tmp, 'lib', 'probe-id.mjs'), probeId);
  // 共通の部品は ../../lib/users.mjs を読むので、架空の一式の下の 2 階層に置く。
  const runId = (name, users, mode) => {
    const k = idKit('kit-run-' + name, users);
    const dir = path.join(k, 'work', 'worst-case'); const lib = path.join(dir, 'worst-case-lib.ts');
    writeLib(lib, JSON.stringify(M.buildKit(goodKit(), idDb()), null, 2));
    const r = spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings', path.join(tmp, 'lib', 'probe-id.mjs'), lib, mode], { encoding: 'utf8', env: Object.assign({}, process.env, { WORST_CASE_OUT: dir }) });
    let out = null; try { out = JSON.parse(r.stdout); } catch (e) { throw new Error(r.stdout + r.stderr); }
    return { out, all: r.stdout + r.stderr };
  };
  t('ログインする利用者の ID は、users.mjs の credentialsFromSecrets から引いて selectRows の条件にし、pick の値を使う。ID とパスワードは出力に出ない', () => {
    const r = runId('ok', withCredentials, 'ok');
    assert.deepStrictEqual(r.out, { value: 7, asked: true });
    assert.deepStrictEqual(leaks(r.all), []);
  });
  t('ID で引く lookup が失敗するとき(selectRows の例外、0 行、pick の値が ID と同じ、credentialsFromSecrets の例外、利用者がない)は、ID もパスワードも失敗の文に出さずに止まる', () => {
    const broken = usersWith("export function credentialsFromSecrets() { throw new Error('" + FAKE_ID + ' ' + FAKE_PW + "'); }\n");
    const nobody = usersWith('export function credentialsFromSecrets() { return {}; }\n');
    const cases = [['throws', withCredentials, 'throws', /selectRows で読めない/], ['zero', withCredentials, 'zero', /ログインする利用者の ID"\} に合う行が 1 行でない\(0 行\)/], ['same', withCredentials, 'same', /値が、ログインする利用者の ID と同じ/], ['broken', broken, 'ok', /ID を引けない/], ['nobody', nobody, 'ok', /利用者 admin の ID がない/]];
    for (const [name, users, mode, re] of cases) {
      const r = runId(name, users, mode);
      assert.match(r.out.err || '', re, name);
      assert.deepStrictEqual(leaks(r.all), [], name);
    }
  });
  t('ID で引いた値で、画面に出る行の数、ふだんの 1 行、点検用の行を作っても、出力と書くファイルに ID とパスワードは出ない', () => {
    const k = idKit('kit-run-rows', withCredentials);
    const dir = path.join(k, 'work', 'worst-case'); const lib = path.join(dir, 'worst-case-lib.ts');
    writeLib(lib, JSON.stringify(M.buildKit(goodKit(), idDb()), null, 2));
    w(path.join(dir, 'values.json'), '{"sets":{"s":[{"name":"x"}]}}');
    const tables = LT(); tables.team = [{ id: 7, login_name: FAKE_ID }];
    const cols = Object.assign({}, LC, { team: [{ name: 'id', type: 'INTEGER', primaryKey: true }, { name: 'login_name', type: 'TEXT' }] });
    const r = spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings', path.join(tmp, 'lib', 'probe8.mjs'), lib, JSON.stringify(tables), JSON.stringify(cols)], { encoding: 'utf8', env: Object.assign({}, process.env, { WORST_CASE_OUT: dir }) });
    const P = JSON.parse(r.stdout);
    assert.ok(!P.err, P.err);
    assert.deepStrictEqual([P.value, P.shown, P.inserted], [7, 2, [7, 7]]);
    const texts = [r.stdout, r.stderr, ...Object.keys(hashes(dir)).map(f => fs.readFileSync(path.join(dir, f), 'utf8'))];
    assert.deepStrictEqual(leaks(texts.join('\n')), []);
  });
  t('CLI: ID で引く記入で書いたファイルと標準出力に、ID とパスワードは出ない', () => {
    const k = idKit('kit-id-cli', withCredentials);
    const T = setTmp('tid', goodKit(), idDb());
    const r = run(['--tmp', T, '--kit', k]);
    assert.strictEqual(r.status, 0, r.stdout + r.stderr);
    assert.ok(!/^外れ: /m.test(r.stdout), r.stdout);
    const texts = [r.stdout, r.stderr];
    for (const d of [path.join(k, 'work'), T]) for (const f of Object.keys(hashes(d))) texts.push(fs.readFileSync(path.join(d, f), 'utf8'));
    assert.deepStrictEqual(leaks(texts.join('\n')), []);
    assert.ok(fs.readFileSync(path.join(k, 'work', 'worst-case', 'worst-case-lib.ts'), 'utf8').includes('"login_name": "' + LOGIN_ID + '"'));
  });

  // 子の表に項目でない文字の列がなく、親の表の一意の列が項目の列の画面(子の表 members の項目 role に CHECK の制約、親の表 players の項目 player_name が一意)。偽の DB のサービスは、CHECK の制約と一意の制約で行を拒む。
  const probe9 = String.raw`
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
const lib = await import(process.argv[2]);
const tables = JSON.parse(process.argv[3]);
const cols = JSON.parse(process.argv[4]);
const values = JSON.parse(process.argv[5]);
const mode = process.argv[6];
let seq = 100;
const match = (r, w) => !w || Object.entries(w).every(([k, v]) => (v && typeof v === 'object' ? String(r[k]).startsWith(v.prefix) : r[k] === v));
const svc = {
  insertRows: async (t, rows) => {
    const inserted = [], failed = [];
    rows.forEach((r, index) => {
      if (t === 'members' && !['ボス', '幹部', 'メンバー'].includes(r.role)) { failed.push({ index, row: r, reason: 'CHECK の制約' }); return; }
      if (t === 'players' && tables.players.some((p) => p.player_name === r.player_name)) { failed.push({ index, row: r, reason: 'player_name が重なる' }); return; }
      const row = { ...r, id: ++seq }; tables[t].push(row);
      // STRIP が 1 のときは、主キーを返さない insertRows にする。
      inserted.push(process.env.STRIP === '1' ? Object.fromEntries(Object.entries(row).filter(([k]) => k !== 'id')) : row);
    });
    return { inserted, failed };
  },
  selectRows: async (t, where) => tables[t].filter((r) => match(r, where)),
  deleteRows: async (t, wheres) => { const deleted = []; for (const w of wheres) { const n = tables[t].length; tables[t] = tables[t].filter((r) => !match(r, w)); deleted.push(n - tables[t].length); } return { deleted, failed: [] }; },
  countWhere: async (t, where) => tables[t].filter((r) => match(r, where)).length,
  listColumns: async () => cols,
};
const out = {};
// 主キーの控えは、共通の部品と同じフォルダの inserted-keys.json。
const keysFile = join(dirname(process.argv[2]), 'inserted-keys.json');
const parentIds = [];
try {
  if (mode === 'leftover') { await lib.leftover(svc); out.leftover = 'なし'; out.tables = tables; out.keys = lib.readKeys(); }
  else {
    const normal = await lib.normalRow(svc);
    out.marks = await lib.markCandidates(svc);
    out.markColumn = await lib.markColumnOf(svc);
    if (mode === 'probe') out.columns = await lib.probeRejected(svc, normal, values, 'WCabc123');
    else {
      const before = await lib.counts(svc);
      out.before = before;
      out.rejected = await lib.insertState(svc, normal, values, 'WCabc123', parentIds);
      out.players = tables.players.filter((p) => p.id > 100);
      out.members = tables.members.filter((m) => m.id > 100);
      out.kept = existsSync(keysFile) ? lib.readKeys() : null;
      out.canNarrow = lib.canNarrow();
      await lib.removeMarked(svc, 'WCabc123', parentIds);
      out.keptAfter = existsSync(keysFile) ? lib.readKeys() : null;
      out.same = JSON.stringify(before) === JSON.stringify(await lib.counts(svc));
      out.probes = lib.rowProbes(JSON.parse(process.argv[7]), normal);
    }
  }
} catch (e) {
  out.err = e.message;
  // 止まったときの主キーの控えと、その控えで消したあとの表。
  out.keptOnErr = existsSync(keysFile) ? lib.readKeys() : null;
  try { await lib.removeMarked(svc, 'WCabc123', parentIds); out.afterErr = { players: tables.players.length, members: tables.members.length }; } catch (e2) { out.cleanErr = e2.message; }
  out.tablesOnErr = tables;
}
console.log(JSON.stringify(out));
`;
  w(path.join(tmp, 'lib', 'probe9.mjs'), probe9);
  const mDb = (maxLen) => Object.assign(goodDb(), {
    child: { table: 'members', primaryKey: 'id', unique: [], evidence: goodDb().child.evidence },
    parent: { table: 'players', primaryKey: 'id', joinColumn: 'player_id', unique: [{ column: 'player_name', maxLength: maxLen, evidence: goodDb().child.evidence }], evidence: goodDb().child.evidence },
    filterColumn: 'ない',
  });
  const MC = (extra) => ({ members: [{ name: 'id', type: 'integer', primaryKey: true }, { name: 'player_id', type: 'integer', nullable: false }, { name: 'role', type: 'text', nullable: false }], players: [{ name: 'id', type: 'integer', primaryKey: true }, { name: 'player_name', type: 'varchar(10)', maxLength: 10 }].concat(extra || []) });
  // 置き換えた値と重なる e2e-me0001 を前からある行に置き、一意の列の値がぶつかる場面を作るため。
  const MT = () => ({ players: [{ id: 1, player_name: 'e2e-member-a', nickname: 'n' }, { id: 2, player_name: 'e2e-me0001', nickname: 'x' }], members: [{ id: 1, player_id: 1, role: 'ボス' }] });
  const MV = [{ role: 'ボス', player_name: 'e2e-member-a' }, { role: 'メンバー', player_name: 'e2e-member-a' }, { role: '幹部', player_name: 'e2e-member-a' }];
  // opt.kit は kit.json(ないときは絞り込みの欄がない記入)、opt.keys は前の実行が残した主キーの控え、opt.strip は主キーを返さない insertRows にするか。
  const run9 = (name, db, tables, cols, mode, values, items, valuesDoc, opt = {}) => {
    const dir = path.join(tmp, 'lib9-' + name); const lib = path.join(dir, 'worst-case-lib.ts');
    writeLib(lib, JSON.stringify(M.buildKit(opt.kit || noFilter(), db, '前の形'), null, 2));
    w(path.join(dir, 'values.json'), JSON.stringify({ sets: { sample: values || MV } }));
    if (items) w(path.join(dir, 'items.json'), JSON.stringify({ items }));
    if (opt.keys) w(path.join(dir, 'inserted-keys.json'), JSON.stringify(opt.keys));
    const r = spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings', path.join(tmp, 'lib', 'probe9.mjs'), lib, JSON.stringify(tables), JSON.stringify(cols), JSON.stringify(values || MV), mode, JSON.stringify(valuesDoc || { sets: { worst: [] }, values: [] })], { encoding: 'utf8', env: Object.assign({}, process.env, { WORST_CASE_OUT: dir, STRIP: opt.strip ? '1' : '' }) });
    try { return JSON.parse(r.stdout); } catch (e) { throw new Error(r.stdout + r.stderr); }
  };
  const ITEMS = [{ name: 'role', label: '役割' }, { name: 'player_name', label: '名前' }];
  const P9 = run9('parent', mDb(10), MT(), MC([{ name: 'nickname', type: 'text' }]), 'insert', null, ITEMS, { sets: { worst: [{ role: 'ボス', player_name: 'ＡＢＣＤＥＦＧ' }, { role: 'ボス', player_name: 42 }, { role: 'ボス', player_name: 'あ' }] }, values: [{ state: 'worst', row: 0, item: '名前', search: ['ＡＢＣＤＥＦＧ'] }, { state: 'worst', row: 0, item: '役割', search: ['ボス'] }, { state: 'worst', row: 1, item: '名前', search: ['42'] }, { state: 'worst', row: 2, item: '名前', search: ['あ'] }] });
  t('子の表に項目でない文字の列がないときは、親の表の項目でも一意でも主キーでもない文字の列を目印の列にし、子の表の項目の列(role)には目印を入れない', () => {
    assert.ok(!P9.err, P9.err);
    assert.deepStrictEqual(P9.markColumn, { side: 'parent', column: 'nickname', name: 'nickname' });
    assert.deepStrictEqual(P9.marks.map(m => m.side + '.' + m.column), ['child.role', 'parent.nickname', 'parent.player_name']);
    assert.deepStrictEqual(P9.rejected, []);
    assert.deepStrictEqual(P9.members.map(m => m.role), ['ボス', 'メンバー', '幹部']);
    assert.ok(P9.players.every(p => p.nickname === 'WCabc123'));
    assert.deepStrictEqual(P9.members.map(m => m.player_id), P9.players.map(p => p.id));
  });
  t('親の表の一意の項目の列は、状態の値の末尾 4 文字を行ごとの番号に置き換え、長さの上限を超えず、テスト用の DB にすでにある値(e2e-me0001)と重ならない', () => {
    assert.deepStrictEqual(P9.players.map(p => p.player_name), ['e2e-me0002', 'e2e-me0003', 'e2e-me0004']);
    assert.ok(P9.players.every(p => [...p.player_name].length <= 10));
  });
  t('一意の項目の列の値は、同じ状態の前の行か DB と重なるときだけ置き換え、重ならない極端な値(長い全角、空の文字、1 文字)は状態の値のまま入れる', () => {
    const V = [{ role: 'ボス', player_name: 'ＡＢＣＤＥＦＧ' }, { role: 'ボス', player_name: '' }, { role: 'ボス', player_name: 'あ' }, { role: 'ボス', player_name: 'e2e-member-a' }, { role: 'ボス', player_name: 'ＡＢＣＤＥＦＧ' }];
    const P = run9('keep', mDb(10), MT(), MC([{ name: 'nickname', type: 'text' }]), 'insert', V, ITEMS);
    assert.ok(!P.err, P.err);
    assert.deepStrictEqual(P.rejected, []);
    assert.deepStrictEqual(P.players.map(p => p.player_name), ['ＡＢＣＤＥＦＧ', '', 'あ', 'e2e-me0002', 'ＡＢＣ0003']);
  });
  t('目印が親の表にあるときは、目印を持つ親の行に結ぶ子の行を消してから、親の行を消し、件数が入れる前と同じになる', () => assert.strictEqual(P9.same, true));
  t('測る道具に渡す値の文字は、一意の項目の列の文字の値だけを、置き換えない頭の文字にする(頭が 3 文字に足りない短い値と、数の値と、ほかの項目はそのまま)', () => assert.deepStrictEqual(P9.probes, [['ＡＢＣ', 'ボス'], ['42'], ['あ']]));
  t('目印の列があるときは、今までどおり目印で見分け、主キーの控えを書かない', () => {
    assert.strictEqual(P9.kept, null);
    assert.strictEqual(P9.keptAfter, null);
  });
  t('目印の列がないとき(子の表にも親の表にも文字の列がない): ふだんの 1 行を読む前の確かめ(leftover)で止まらない', () => {
    const none = MC(); none.members = none.members.filter(c => c.name !== 'role'); none.players = none.players.filter(c => c.name !== 'player_name');
    const a = run9('none', mDb(10), MT(), none, 'leftover');
    assert.ok(!a.err, a.err);
    assert.strictEqual(a.leftover, 'なし');
  });
  // 目印の列の候補(子の表の role、親の表の player_name)がすべて項目の列の画面(MembersPage と同じ形)。
  const PK = run9('keys', mDb(10), MT(), MC(), 'insert', null, ITEMS);
  const EMPTY_KEYS = { child: [], parent: [], rows: { child: [], parent: [] } };
  t('目印の列がないとき(候補がすべて項目の列): 中止せずに、入った行の主キーを子の表と親の表ごとに主キーの控えに書き、項目の値は状態の値のまま入れる', () => {
    assert.ok(!PK.err, PK.err);
    assert.strictEqual(PK.markColumn, null);
    assert.deepStrictEqual(PK.rejected, []);
    assert.deepStrictEqual(PK.members.map(m => m.role), ['ボス', 'メンバー', '幹部']);
    assert.ok(PK.players.every(p => !String(p.player_name).startsWith('WC')));
    assert.deepStrictEqual(PK.kept, { child: PK.members.map(m => m.id), parent: PK.players.map(p => p.id), rows: { child: PK.members, parent: PK.players } });
    assert.deepStrictEqual(PK.members.map(m => m.player_id), PK.players.map(p => p.id));
  });
  t('目印の列がないとき: 控えの主キーで子から親の順に消し、控えを空にし、表ごとの件数が入れる前と同じになる', () => {
    assert.deepStrictEqual(PK.keptAfter, EMPTY_KEYS);
    assert.strictEqual(PK.same, true);
  });
  t('目印の列がないとき: 前の実行の控えが残っていれば、初めの確かめ(leftover)が、その主キーの行(子の表と親の表)を消し、控えを空にする。ほかの行は残す', () => {
    const tb = MT(); tb.players.push({ id: 201, player_name: '残り' }); tb.members.push({ id: 202, player_id: 201, role: 'ボス' }, { id: 203, player_id: 201, role: 'メンバー' });
    const P = run9('left', mDb(10), tb, MC(), 'leftover', null, ITEMS, null, { keys: { child: [202], parent: [201] } });
    assert.ok(!P.err, P.err);
    assert.deepStrictEqual(P.tables.players.map(p => p.id), [1, 2]);
    assert.deepStrictEqual(P.tables.members.map(m => m.id), [1]);
    assert.deepStrictEqual(P.keys, EMPTY_KEYS);
  });
  t('目印の列がないとき: 前の実行の控えの主キーの行が、控えに書いた行の値と違う(テスト用の DB を立て直した)ときは、消さずに止まる。値が同じときは消す', () => {
    const tb = MT(); tb.players.push({ id: 201, player_name: '別の人', nickname: 'x' });
    const P = run9('left-bad', mDb(10), tb, MC(), 'leftover', null, ITEMS, null, { keys: { child: [], parent: [201], rows: { child: [], parent: [{ id: 201, player_name: '前の行' }] } } });
    assert.match(P.err || '', /players\.id が 201 の行が、控えに書いた点検用の行と違う/);
    assert.deepStrictEqual(P.tablesOnErr.players.map(p => p.id), [1, 2, 201]);
    const Q = run9('left-ok', mDb(10), tb, MC(), 'leftover', null, ITEMS, null, { keys: { child: [], parent: [201], rows: { child: [], parent: [{ id: 201, player_name: '別の人' }] } } });
    assert.ok(!Q.err, Q.err);
    assert.deepStrictEqual(Q.tables.players.map(p => p.id), [1, 2]);
  });
  t('目印の列がないとき: insertRows が主キーを返さなくても、1 行の状態は、入れる前とあとの selectRows の主キーの差で控えに書いて消せる', () => {
    const P = run9('strip1', mDb(10), MT(), MC(), 'insert', MV.slice(0, 1), ITEMS, null, { strip: true });
    assert.ok(!P.err, P.err);
    assert.deepStrictEqual([P.kept.child, P.kept.parent], [P.members.map(m => m.id), P.players.map(p => p.id)]);
    assert.strictEqual(P.members[0].player_id, P.players[0].id);
    assert.strictEqual(P.same, true);
  });
  t('目印の列がないとき: 主キーを返り値から取れず、2 行以上の子の行をどの親の行に結ぶかが決まらないときだけ止まり、止まる前に親の行の主キーを控えに書くので、その控えで消せる', () => {
    const P = run9('strip3', mDb(10), MT(), MC(), 'insert', null, ITEMS, null, { strip: true });
    // 行の頭から、子の行の結び先が決まらない理由で止まったことを確かめるため。
    assert.match(P.err || '', /^親の表 players に入れた点検用の行の主キー id を insertRows の返り値から取れず、子の行をどの親の行に結ぶかが決まらない/);
    assert.strictEqual(P.keptOnErr.parent.length, 3);
    assert.deepStrictEqual(P.afterErr, { players: 2, members: 1 });
  });
  t('目印の列がなく、絞り込みの欄が探す列が項目の列のときは、その列に目印-行の番号を入れず、画面を絞り込まない(canNarrow が偽)', () => {
    const db = mDb(10); db.filterColumn = { table: 'players', column: 'player_name', evidence: goodDb().child.evidence };
    const P = run9('filter', db, MT(), MC(), 'insert', null, ITEMS, null, { kit: goodKit() });
    assert.ok(!P.err, P.err);
    assert.strictEqual(P.canNarrow, false);
    assert.ok(P.players.every(p => !String(p.player_name).startsWith('WC')), JSON.stringify(P.players));
    const Q = run9('filter2', db, MT(), MC([{ name: 'nickname', type: 'text' }]), 'insert', null, ITEMS, null, { kit: goodKit() });
    assert.strictEqual(Q.canNarrow, true);
  });
  t('調べる道具(DB が受け付けない)は、子の表の親に結ぶ列を値なしに数えず、一意の列で DB に同じ値がある列を「一意の重なり」として挙げる', () => {
    const db = mDb(10); db.parent.unique.push({ column: 'no', maxLength: 'ない', evidence: goodDb().child.evidence });
    const tb = MT(); tb.players[0].no = 5;
    const P = run9('probe', db, tb, MC([{ name: 'nickname', type: 'text' }, { name: 'no', type: 'integer' }]), 'probe', [{ role: 'ボス', player_name: 'x', no: 5 }], ITEMS.concat([{ name: 'no', label: '番号' }]));
    assert.ok(!P.err, P.err);
    assert.deepStrictEqual(P.columns, [{ table: 'players', column: 'no', why: '一意の重なり', type: 'integer' }]);
  });
  t('make-db-tests.js --plan-only: 目印の列の候補 marks がすべて項目の列か空でも、ふだんの 1 行が子の表と親の表の主キーの列を持てば(主キーの控えを使える)、終了コード 0', () => {
    const k = makeKit('kit-marks0');
    const T = setTmp('tmarks0', goodKit(), joinDb());
    w(path.join(T, 'items.json'), JSON.stringify({ items: [{ name: 'name' }, { name: 'gname' }] }));
    const rows = { child: { table: 'clients', row: { id: 1, name: 'a', group_id: 3 } }, parent: { table: 'groups', row: { gid: 3, gname: 'g' } }, marks: [{ side: 'child', column: 'name', name: 'name' }, { side: 'parent', column: 'gname', name: 'gname' }] };
    w(path.join(T, 'kit-rows.json'), JSON.stringify(rows));
    const r = run(['--plan-only', '--tmp', T, '--kit', k]);
    assert.strictEqual(r.status, 0, r.stdout + r.stderr);
    const files = () => JSON.parse(fs.readFileSync(path.join(T, 'db-plan.json'), 'utf8')).files.map(f => f.path);
    assert.deepStrictEqual(files().slice(8), ['work/worst-case/inserted-keys.json']);
    w(path.join(T, 'kit-rows.json'), JSON.stringify(Object.assign(rows, { marks: [] })));
    assert.strictEqual(run(['--plan-only', '--tmp', T, '--kit', k]).status, 0);
    assert.strictEqual(files().length, 9);
    w(path.join(T, 'items.json'), JSON.stringify({ items: [{ name: 'name' }] }));
    w(path.join(T, 'kit-rows.json'), JSON.stringify(Object.assign(rows, { marks: [{ side: 'parent', column: 'gname', name: 'gname' }] })));
    assert.strictEqual(run(['--plan-only', '--tmp', T, '--kit', k]).status, 0);
    assert.ok(files().length === 8 && !files().includes('work/worst-case/inserted-keys.json'));
  });
  t('make-db-tests.js --plan-only: 目印の列の候補 marks がすべて項目の列で、ふだんの 1 行が主キーの列を持たない(目印の列も主キーの控えも使えない)ときだけ、中止せずに、「回す: 調べて合わせる」と「理由:」の 2 行で終了コード 0 にし、worst-case/ を消す。項目でない候補があれば「回す:」の行を出さずに 0', () => {
    const k = makeKit('kit-marks');
    const T = setTmp('tmarks', goodKit(), joinDb());
    w(path.join(k, 'work', 'worst-case', 'old.txt'), 'x');
    w(path.join(T, 'items.json'), JSON.stringify({ items: [{ name: 'name' }, { name: 'gname' }] }));
    w(path.join(T, 'kit-rows.json'), JSON.stringify({ child: { table: 'clients', row: { id: 1, name: 'a' } }, marks: [{ side: 'child', column: 'name', name: 'name' }, { side: 'parent', column: 'gname', name: 'gname' }] }));
    const r = run(['--plan-only', '--tmp', T, '--kit', k]);
    assert.strictEqual(r.status, 0, r.stdout + r.stderr);
    assert.deepStrictEqual(r.stdout.trim().split('\n'), ['回す: 調べて合わせる', '理由: 目印を入れられる文字の列(clients.name、groups.gname)が、すべて項目の列か、なく、kit-rows.json のふだんの 1 行が主キーの列(groups.gid)を持たないので、主キーの控えでも点検用の行を見分けられない']);
    assert.strictEqual(fs.existsSync(path.join(k, 'work', 'worst-case')), false);
    w(path.join(T, 'items.json'), JSON.stringify({ items: [{ name: 'name' }] }));
    const r2 = run(['--plan-only', '--tmp', T, '--kit', k]);
    assert.strictEqual(r2.status, 0); assert.ok(!r2.stdout.includes('回す:'), r2.stdout);
  });
  t('CLI: 親の表の一意の列 parent.unique を持つ記入で 8 つのファイルを書き、共通の部品は parent.unique を持ち、--verify は合格する', () => {
    const k = makeKit('kit-punique');
    const d = joinDb(); d.parent.unique = [{ column: 'gname', maxLength: 30, evidence: ev('client.html', 10, 'groups.gname') }];
    const T = setTmp('tpunique', goodKit(), d);
    assert.strictEqual(run(['--tmp', T, '--kit', k]).status, 0);
    assert.ok(fs.readFileSync(path.join(k, 'work', 'worst-case', 'worst-case-lib.ts'), 'utf8').includes('"column": "gname",\n        "digits": 6,\n        "maxLength": 30'));
    const v = run(['--verify', '--tmp', T, '--kit', k]);
    assert.strictEqual(v.status, 0, v.stdout + v.stderr);
  });

  t('新しい形の共通の部品は、KIT.role の呼び名から、一式の lib/users.mjs の userFor でログインの状態の名前 SESSION を引く', () => {
    const base = path.join(tmp, 'kit-session');
    const lib = path.join(base, 'work', 'worst-case', 'worst-case-lib.ts');
    writeLib(lib, JSON.stringify(M.buildKit(goodKit(), goodDb()), null, 2));
    w(path.join(base, 'lib', 'users.mjs'), "export function userFor(r) { return 'name-for-' + r; }\n");
    w(path.join(base, 'session.mjs'), 'const lib = await import(process.argv[2]);\nprocess.stdout.write(lib.SESSION);\n');
    const r = spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings', path.join(base, 'session.mjs'), lib], { encoding: 'utf8', env: Object.assign({}, process.env, { WORST_CASE_OUT: base }) });
    assert.strictEqual(r.stdout, 'name-for-管理者', r.stderr);
  });
  t('新しい形の authState の「最初の利用者」は、lib/users.mjs の users の行を根拠に通り(決まらないにならない)、SESSION は users[0]?.name で、利用者が 0 人のときは止まる', () => {
    const first = () => Object.assign(goodKit(), { authState: { value: M.FIRST_USER, evidence: ev('lib/users.mjs', 1, 'export const users'), roleAnswers: [{ role: '管理者', answer: 'いいえ', evidence: ev('info/準備情報.json', 3, roleLine()) }] } });
    const k = makeKit('kit-first');
    const r = run(['--tmp', setTmp('tfirst', first(), goodDb()), '--kit', k]);
    assert.strictEqual(r.status, 0, r.stdout + r.stderr);
    assert.ok(fs.readFileSync(path.join(k, 'work', 'worst-case', 'worst-case-lib.ts'), 'utf8').includes('"role": "最初の利用者"'));
    const sample = path.join(__dirname, '.fixtures', 'read-target-samples', 'kit-app', 'e2e');
    const f = require('../facts.js').checkFacts('kit', Object.assign(first(), { authState: { value: M.FIRST_USER, evidence: ev('lib/users.mjs', 2, 'export const users') } }), { baseDir: sample, extra: d => M.kitExtra(d, M.layoutOf(sample)) });
    assert.deepStrictEqual([f.violations.filter(v => v.path.startsWith('authState')), f.undecided], [[], []]);
    assert.deepStrictEqual(M.kitExtra(first(), '前の形').map(x => x.path), ['authState.value']);
    const bad = first(); bad.authState.evidence = ev('lib/users.mjs', 2, 'export function userFor');
    assert.deepStrictEqual(M.kitExtra(bad, '新しい形').map(x => x.path), ['authState.evidence']);
    const base = path.join(tmp, 'kit-first-session');
    const lib = path.join(base, 'work', 'worst-case', 'worst-case-lib.ts');
    writeLib(lib, JSON.stringify(M.buildKit(first(), goodDb()), null, 2));
    w(path.join(base, 'session.mjs'), 'const lib = await import(process.argv[2]);\nprocess.stdout.write(lib.SESSION);\n');
    const runSession = () => spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings', path.join(base, 'session.mjs'), lib], { encoding: 'utf8', env: Object.assign({}, process.env, { WORST_CASE_OUT: base }) });
    w(path.join(base, 'lib', 'users.mjs'), "export const users = [{ name: 'admin', role: '管理者' }, { name: 'e2e-x', role: '店員' }];\nexport function userFor() { throw new Error('呼ばない'); }\n");
    assert.strictEqual(runSession().stdout, 'admin');
    w(path.join(base, 'lib', 'users.mjs'), 'export const users = [];\nexport function userFor() {}\n');
    const none = runSession();
    assert.ok(none.status !== 0 && none.stderr.includes('利用者がいない: secrets/users.env か secrets/generated.env を置く'), none.stderr);
  });

  // 片付け
  t('前からほかのファイルがある work/ は、--clean が worst-case/ だけを消し、ほかのファイル(ほかのスキルの results/ など)を残す', () => {
    const k = makeKit('kit-other'); w(path.join(k, 'work', 'results', 'keep.txt'), 'x');
    assert.strictEqual(run(['--tmp', setTmp('toth', goodKit(), goodDb()), '--kit', k]).status, 0);
    assert.ok(fs.existsSync(path.join(k, 'work', 'worst-case', 'measure.e2e.ts')));
    assert.strictEqual(run(['--clean', '--kit', k]).status, 0);
    assert.deepStrictEqual(fs.readdirSync(path.join(k, 'work')), ['results']);
  });
  t('書いている途中で止まる(終了コード 2)と、スクリプトが自分で片付け、work/worst-case/ を残さない', () => {
    const k = makeKit('kit-stop');
    const T = setTmp('tstop', goodKit(), goodDb()); fs.mkdirSync(path.join(T, 'db-run.json'));
    const r = run(['--tmp', T, '--kit', k]);
    assert.strictEqual(r.status, 2, r.stdout + r.stderr);
    assert.ok(!fs.existsSync(path.join(k, 'work', 'worst-case')));
  });
  t('--clean は、主キーの控えに主キーが残っているときは、控えのファイルだけを残して「残した:」を出し、空の控えのときは work/worst-case/ を消す', () => {
    const k = makeKit('kit-keys');
    assert.strictEqual(run(['--tmp', setTmp('tkeys', goodKit(), goodDb()), '--kit', k]).status, 0);
    const dir = path.join(k, 'work', 'worst-case');
    w(path.join(dir, 'inserted-keys.json'), JSON.stringify({ child: [5], parent: [] }));
    const r = run(['--clean', '--kit', k]);
    assert.strictEqual(r.status, 0, r.stdout + r.stderr);
    // 行の頭が「残した:」で、控えのパスを挙げる行かを確かめるため。
    assert.match(r.stdout, /^残した: .*\/work\/worst-case\/inserted-keys\.json/);
    // 読み出す順によらず、フォルダの中身を比べるため。
    assert.deepStrictEqual(fs.readdirSync(dir).sort(), ['inserted-keys.json']);
    w(path.join(dir, 'inserted-keys.json'), JSON.stringify({ child: [], parent: [] }));
    // 行の頭が「消した:」の行かを確かめるため。
    assert.match(run(['--clean', '--kit', k]).stdout, /^消した: /);
    assert.ok(!fs.existsSync(path.join(k, 'work', 'worst-case')));
  });
  t('決まらない(終了コード 4 で調べて合わせるに回す)で止まるときも、前の実行が書いた worst-case/ を消し、work/ は残る', () => {
    const k = makeKit('kit-stop3'); w(path.join(k, 'work', 'worst-case', 'old.txt'), 'x');
    const d = goodDb(); d.parent = '決まらない';
    const r = run(['--tmp', setTmp('tstop3', goodKit(), d), '--kit', k]);
    assert.strictEqual(r.status, 4, r.stdout);
    assert.deepStrictEqual([fs.existsSync(path.join(k, 'work')), fs.existsSync(path.join(k, 'work', 'worst-case'))], [true, false]);
  });
  t('2 回直しても外れた(「進展なし:」の行)ときは、調べて合わせるに回さずに終え、worst-case/ を消す', () => {
    const k = makeKit('kit-stop3b'); w(path.join(k, 'work', 'worst-case', 'old.txt'), 'x');
    const d = goodDb(); d.service.evidence.quote = 'この文字は行にない';
    const T = setTmp('tstop3b', goodKit(), d);
    // 2 回までの外れでは止まらず、3 回目で止まる境目を作るため。
    for (let i = 0; i < 2; i++) assert.strictEqual(run(['--tmp', T, '--kit', k]).status, 0);
    const r = run(['--tmp', T, '--kit', k]);
    assert.strictEqual(r.status, 0, r.stdout);
    // 進展なしの行が、1 行としてそのまま出ることを確かめるため。
    assert.ok(/^進展なし: kit-db を 2 回直しても外れた$/m.test(r.stdout) && !r.stdout.includes('回す:'), r.stdout);
    assert.strictEqual(fs.existsSync(path.join(k, 'work', 'worst-case')), false);
  });
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
