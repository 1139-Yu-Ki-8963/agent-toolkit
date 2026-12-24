#!/usr/bin/env node
// 目的: 当たる利用者のいない呼び名の行を、その行だけ欄「保留にした行」に書いて残りの行を進める動きと、呼び名を利用者の呼び名.json で役割に引く動きが、check-test-file-plan.mjs、write-case-files.mjs、check-test-files.mjs、check-preparation-gates.mjs で通ることを、架空の資料で確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の check-test-file-plan.mjs、write-case-files.mjs、check-test-files.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { writeCaseSet, writeIdCaseSet, writeMatch, writePlan } from './case-fixture.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'held-rows-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const w = (p, s) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, s); };
const runScript = (name, cwd, ...a) => spawnSync(process.execPath, [path.join(here, '..', name), ...a], { cwd, encoding: 'utf8' });
const NO_MAP = '呼び名の対応が無い';
const file = (id) => ({ ID: id, パス: `cases/結合/結合-${id}.e2e.ts`, 全文: `// 結合-${id}: x\n` });
const planOf = (e2e, extra) => ({ 工程: '結合', 戻ったとき: false, テストのファイル: [], 部品: [], 実行しない行: [], 実行しない行の提案: [], 決まらない: [], ...extra });
const runPlan = (e2e, mode, obj) => {
  const json = path.join(e2e, 'work', 'logs', `${mode}-案.json`);
  w(json, JSON.stringify(obj));
  return spawnSync(process.execPath, [path.join(here, '..', mode === 'check' ? 'check-test-file-plan.mjs' : 'write-case-files.mjs'), ...(mode === 'check' ? [e2e, json] : [mode, '結合', json])], { cwd: e2e, encoding: 'utf8' });
};
// 架空の図書館の資料。TC-01 と TC-02 と TC-03 を持ち、計画の欄「保留にした行」は heldRows で決める。
const make = (heldRows) => {
  const e2e = fs.mkdtempSync(path.join(tmp, 'e2e-'));
  writeIdCaseSet(e2e, ['TC-01', 'TC-02', 'TC-03']);
  writeMatch(e2e, '結合', {});
  const plan = writePlan(e2e, '結合', []);
  if (heldRows) w(plan, JSON.stringify({ 工程: '結合', 行: [], 保留にした行: heldRows }));
  return e2e;
};

test('check-test-file-plan: 案の欄「保留にした行」の行が実行しない行にあるときは通り、ないときは外れる', () => {
  const e2e = make();
  const ok = runPlan(e2e, 'check', planOf(e2e, { テストのファイル: [file('TC-01'), file('TC-03')], 実行しない行: ['TC-02'], 保留にした行: [{ ID: 'TC-02', 理由: NO_MAP }] }));
  assert.equal(ok.status, 0, ok.stderr);
  const ng = runPlan(e2e, 'check', planOf(e2e, { テストのファイル: [file('TC-01'), file('TC-03')], 実行しない行: ['TC-02'], 保留にした行: [{ ID: 'TC-03', 理由: NO_MAP }] }));
  assert.equal(ng.status, 1);
  // 保留にした TC-03 が実行しない行にない外れを確かめる
  assert.match(ng.stderr, /保留にした行\[0\]\(TC-03\): ID「TC-03」が実行しない行にない/);
});

test('check-test-file-plan: 計画の今の欄「保留にした行」にある行は、案が実行しない行に入れていないと外れる(理由が「呼び名の対応が無い」で始まる行は、この実行が決め直すので外れない)', () => {
  const e2e = make([{ ID: 'TC-02', 理由: '事前のデータを追加できない' }, { ID: 'TC-03', 理由: NO_MAP }]);
  const r = runPlan(e2e, 'check', planOf(e2e, { テストのファイル: [file('TC-01'), file('TC-02'), file('TC-03')] }));
  assert.equal(r.status, 1);
  // 今の欄で保留の TC-02 が、案の実行しない行にない外れを確かめる
  assert.match(r.stderr, /保留にした行\(TC-02\): 欄「保留にした行」にあるのに、実行しない行にない/);
  // 呼び名の理由で保留だった TC-03 は、外れに出ないことを確かめる
  assert.doesNotMatch(r.stderr, /保留にした行\(TC-03\)/);
});

test('check-test-file-plan: すべての行が実行しない行の案も、形としては通る(実行するテストがないかは step 3-5 が決める)', () => {
  const e2e = make();
  const r = runPlan(e2e, 'check', planOf(e2e, { 実行しない行: ['TC-01', 'TC-02', 'TC-03'], 保留にした行: ['TC-01', 'TC-02', 'TC-03'].map((ID) => ({ ID, 理由: NO_MAP })) }));
  assert.equal(r.status, 0, r.stderr);
});

test('write-case-files: proposals は、案の欄「保留にした行」を計画に足し、今の行の理由を置き換えず、前の実行が書いた「呼び名の対応が無い」の行のうち案にない ID を外す', () => {
  const e2e = make([{ ID: 'TC-01', 理由: '事前のデータを追加できない' }, { ID: 'TC-03', 理由: NO_MAP }]);
  const x = runPlan(e2e, 'proposals', planOf(e2e, { テストのファイル: [file('TC-03')], 実行しない行: ['TC-01', 'TC-02'], 保留にした行: [{ ID: 'TC-01', 理由: NO_MAP }, { ID: 'TC-02', 理由: NO_MAP }] }));
  assert.equal(x.status, 0, x.stderr);
  const got = JSON.parse(fs.readFileSync(path.join(e2e, 'cases/結合/テストデータの計画.json'), 'utf8')).保留にした行;
  assert.deepEqual(got, [{ ID: 'TC-01', 理由: '事前のデータを追加できない' }, { ID: 'TC-02', 理由: NO_MAP }]);
});

test('write-case-files: compare は、計画の欄「保留にした行」が変わるときに計画を上書きの一覧に出し、変わらないときは出さない', () => {
  const e2e = make([{ ID: 'TC-02', 理由: NO_MAP }]);
  const same = runPlan(e2e, 'compare', planOf(e2e, { 実行しない行: ['TC-02'], 保留にした行: [{ ID: 'TC-02', 理由: NO_MAP }] }));
  assert.equal(same.status, 0, same.stderr);
  const changed = runPlan(e2e, 'compare', planOf(e2e, { 実行しない行: ['TC-01'], 保留にした行: [{ ID: 'TC-01', 理由: NO_MAP }] }));
  assert.equal(changed.status, 4);
  // 保留の行が変わると、テストデータの計画の上書きが出ることを確かめる
  assert.match(changed.stdout, /上書き: cases\/結合\/テストデータの計画\.json/);
});

// 利用者の呼び名.json で役割に引く: 準備情報と secrets と、テストのファイルを持つ e2e のフォルダ
const ROWS = ['TC-01', 'TC-02'].map((id, k) => `| ${id} | 対象 | 観点 | こと | なし | だれ: ${['図書係', '来館者'][k]}。画面: 一覧(/list)。データ: 本が 1 冊ある。 | なし | 値 | 1. 押す。 | 1. 「完了」と出る。 |  |  |  |  |  |`);
const body = (id, who) => `// 結合-${id}: こと\nimport { expect } from 'e2e';\n\ntest('結合-${id} こと', { session: userFor('${who}') }, async ({ app, page }) => {\n  await app.open('/list');\n  // 1. 押す。\n  // 期待結果 1. 「完了」と出る。\n  await expect(page.getByText('完了')).toBeVisible();\n});\n`;
const EV = [{ source: { file: 'src/a.ts', line: 1 } }];
function makeRoles({ withMap, who1 = '司書', who2 = '来館者' }) {
  const e2e = fs.mkdtempSync(path.join(tmp, 'e2e-roles-'));
  writeCaseSet(e2e, ROWS, { stage: '結合' });
  w(path.join(e2e, 'info', '準備情報.json'), JSON.stringify({ meta: { title: 't', subtitle: 's', app: 'a', sources: ['x'] }, categories: { ログイン: { urls: { loginUrl: { value: '/login', evidence: EV }, homeUrl: { value: '/home', evidence: EV } } }, 画面: { screens: [] }, アカウント: { usersFile: { value: 'e2e/secrets/users.env', evidence: EV }, addMethod: { value: 'e2e の seed で追加する', evidence: EV } }, データ: { kinds: [] } } }));
  w(path.join(e2e, 'e2e.config.ts'), "import { credentialsFromSecrets } from './lib/users.mjs';\nexport default { credentials: credentialsFromSecrets() };\n");
  w(path.join(e2e, 'secrets', 'users.env'), 'E2E_USER_LIB_ID=lib01\nE2E_USER_LIB_ROLE=司書\nE2E_USER_LIB_PASSWORD=Pw-4821-xyz\n');
  if (withMap) w(path.join(e2e, 'info', '利用者の呼び名.json'), JSON.stringify({ 持ち主: 'プロジェクトが持つ。スキルは上書きしない', 対応: [{ 呼び名: '図書係', 役割: '司書' }] }));
  w(path.join(e2e, 'cases', '結合', '結合-TC-01.e2e.ts'), body('TC-01', who1));
  w(path.join(e2e, 'cases', '結合', '結合-TC-02.e2e.ts'), body('TC-02', who2));
  return e2e;
}
const sessionLines = (e2e) => runScript('check-test-files.mjs', e2e, '結合').stdout.split('\n').filter((l) => /session|userFor/.test(l));

test('check-test-files: 対応のファイルで引いた役割の名前の session は通り、呼び名のままの session は外れる', () => {
  assert.deepEqual(sessionLines(makeRoles({ withMap: true })), []);
  const v = sessionLines(makeRoles({ withMap: true, who1: '図書係' }));
  assert.equal(v.length, 1);
  assert.ok(v[0].includes("役割「司書」に引くので、session を userFor('司書') にする"));
});

test('check-test-files: 対応のファイルがないときは、呼び名のままの session を通す(今までどおり)', () => {
  assert.deepEqual(sessionLines(makeRoles({ withMap: false, who1: '図書係' })), []);
});
