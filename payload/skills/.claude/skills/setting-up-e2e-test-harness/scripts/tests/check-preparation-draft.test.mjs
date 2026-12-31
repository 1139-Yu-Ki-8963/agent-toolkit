#!/usr/bin/env node
// 目的: 決まり/順に動かす.json の行 check-preparation-draft が、警告がないときに 0、警告を初めて出したときに 5、直したあとも同じ警告が残るときに 6、一部が消えたときに 0、形に合わないときに 1、引数の誤りで 2 になるかと、環境.shape.shape が「許す文がない」ときに、形と警告を確かめずに 0 で shape を出すかを確かめる。
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の 決まり/順に動かす.json の行 check-preparation-draft と build-preparation-info.mjs、2 つ上の assets/準備情報.json
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', '../../共通/scripts/shared', '順に動かす.mjs');
const sample = JSON.parse(fs.readFileSync(path.join(here, '..', '..', 'assets', '準備情報.json'), 'utf8'));
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-preparation-draft-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const run = (...a) => spawnSync(process.execPath, [script, 'check-preparation-draft', ...a], { encoding: 'utf8' });
const hasTools = fs.existsSync(path.join(here, '..', '..', '.tools', 'node_modules', 'minisearch'));

function setup(name, withReadme) {
  const repo = path.join(tmp, name);
  fs.mkdirSync(path.join(repo, 'e2e'), { recursive: true });
  if (withReadme) fs.writeFileSync(path.join(repo, 'README.md'), Array.from({ length: 50 }, (_, i) => `行 ${i}`).join('\n'));
  const draft = path.join(repo, '下書き.json');
  fs.writeFileSync(draft, JSON.stringify(sample));
  return { e2e: path.join(repo, 'e2e'), draft, warned: path.join(repo, '警告.json') };
}

test('警告がないときは 0 で、比べた結果を JSON で出す', { skip: AJV_SKIP || !hasTools }, () => {
  const s = setup('ok', true);
  const r = run(s.draft, s.e2e, s.warned);
  assert.equal(r.status, 0, r.stderr);
  const j = JSON.parse(r.stdout);
  assert.deepEqual(j.warnings, []);
  assert.deepEqual(j.compared.map((c) => c.state), ['ない', 'ない']);
  assert.equal(j.shape, '実行のたびに立てて止める');
});

test('警告を初めて出すと 5、同じ警告が残ると 6、一部が消えると 0', { skip: AJV_SKIP || !hasTools }, () => {
  const s = setup('warn', false);
  assert.equal(run(s.draft, s.e2e, s.warned).status, 5);
  assert.ok(fs.readFileSync(s.warned, 'utf8').includes('警告:'));
  assert.equal(run(s.draft, s.e2e, s.warned).status, 6);
  fs.writeFileSync(s.warned, JSON.stringify([...JSON.parse(fs.readFileSync(s.warned, 'utf8')), '警告: 根拠のファイルがない: 消えた.md']));
  const r = run(s.draft, s.e2e, s.warned);
  assert.equal(r.status, 0);
  assert.ok(JSON.parse(r.stdout).warnings.length > 0);
});

test('形に合わない下書きは 1 で、理由とユーザーが次にすることを出す', { skip: AJV_SKIP }, () => {
  const s = setup('bad', true);
  fs.writeFileSync(s.draft, JSON.stringify({ meta: {} }));
  const r = run(s.draft, s.e2e, s.warned);
  assert.equal(r.status, 1);
  // 「理由: 」の行が出ることを確かめるため
  assert.match(r.stderr, /^理由: /m);
  // 「ユーザーが次にすること: 」の行が出ることを確かめるため
  assert.match(r.stderr, /^ユーザーが次にすること: /m);
});

test('環境.shape.shape が「許す文がない」の下書きは、形と警告を確かめずに 0 で、shape と起動済みの環境の URL を JSON で出す', () => {
  const s = setup('not-allowed', false);
  const d = structuredClone(sample);
  d.categories.環境.shape.shape.value = '許す文がない';
  d.categories.環境.shape.runningUrl.value = 'http://127.0.0.1:4100/health';
  fs.writeFileSync(s.draft, JSON.stringify(d));
  const r = run(s.draft, s.e2e, s.warned);
  assert.equal(r.status, 0, r.stderr);
  const j = JSON.parse(r.stdout);
  assert.equal(j.shape, '許す文がない');
  assert.equal(j.runningUrl, 'http://127.0.0.1:4100/health');
  assert.deepEqual(j.warnings, []);
  assert.equal(fs.existsSync(s.warned), false);
});

test('引数が足りないときは 2', () => {
  assert.equal(run('a').status, 2);
});

// 役割の一覧(アカウント.roles)の書き直しと、役割の警告
const roleRow = (name, description) => ({ id: 'x', name, description, evidence: [{ source: { file: 'README.md', line: 1 } }] });
const withUsers = (s, roles, rows) => {
  fs.mkdirSync(path.join(s.e2e, 'secrets'), { recursive: true });
  fs.writeFileSync(path.join(s.e2e, 'secrets', 'users.env'), roles.map((r, i) => `E2E_USER_U${i}_ID=u${i}\nE2E_USER_U${i}_ROLE=${r}\nE2E_USER_U${i}_PASSWORD=Fake-pw-${i}000\n`).join(''));
  const d = JSON.parse(fs.readFileSync(s.draft, 'utf8'));
  d.categories.アカウント.roles = rows;
  fs.writeFileSync(s.draft, JSON.stringify(d));
};

test('アカウント.roles は users.env の順に並べ直し、id を role-1 から振り直し、users.env にない行を消して、下書きを書き直す', { skip: AJV_SKIP || !hasTools }, () => {
  const s = setup('roles', true);
  withUsers(s, ['店長', '店員'], [roleRow('店員', '注文を扱う'), roleRow('誰か', '何か'), roleRow('店長', '注文を取り消せる')]);
  const r = run(s.draft, s.e2e, s.warned);
  assert.equal(r.status, 0, r.stderr);
  const rows = JSON.parse(fs.readFileSync(s.draft, 'utf8')).categories.アカウント.roles;
  assert.deepEqual(rows.map((x) => [x.id, x.name]), [['role-1', '店長'], ['role-2', '店員']]);
});

test('users.env の役割の行が下書きにないときは、理由とユーザーが次にすることを出して 1', () => {
  const s = setup('roles-missing', true);
  withUsers(s, ['店長', '店員'], [roleRow('店員', '注文を扱う')]);
  const before = fs.readFileSync(s.draft, 'utf8');
  const r = run(s.draft, s.e2e, s.warned);
  assert.equal(r.status, 1);
  // 理由に、役割の名前「店長」が出ることを確かめるため
  assert.match(r.stderr, /店長/);
  // 失敗のときも、次にすることの行が出ることを確かめるため
  assert.match(r.stderr, /^ユーザーが次にすること: /m);
  assert.equal(fs.readFileSync(s.draft, 'utf8'), before);
});

test('できる仕事が「リポジトリに書かれていない」の役割の名前がアプリのファイルにあるときは、ファイルと行の番号の警告にし、パスワードを持つファイルと .env は飛ばす', { skip: AJV_SKIP || !hasTools }, () => {
  const s = setup('roles-warn', true);
  const repo = path.dirname(s.e2e);
  fs.mkdirSync(path.join(repo, 'src'), { recursive: true });
  fs.writeFileSync(path.join(repo, 'src', 'menu.ts'), 'const a = 1;\nif (user.kind === "店長") {}\n');
  fs.writeFileSync(path.join(repo, 'src', 'seed.ts'), 'const u = { role: "副店長", password: "Zq9-example-value" };\n');
  fs.writeFileSync(path.join(repo, '.env.local'), 'ROLE=副店長\n');
  withUsers(s, ['店長', '副店長'], [roleRow('店長', 'リポジトリに書かれていない'), roleRow('副店長', 'リポジトリに書かれていない')]);
  const r = run(s.draft, s.e2e, s.warned);
  assert.equal(r.status, 5, r.stderr);
  const w = JSON.parse(r.stdout).warnings;
  assert.ok(w.some((x) => x.includes('店長') && x.includes('src/menu.ts:2')), w.join('\n'));
  assert.ok(!w.some((x) => x.includes('seed.ts') || x.includes('.env.local') || x.includes('Zq9')), w.join('\n'));
});
