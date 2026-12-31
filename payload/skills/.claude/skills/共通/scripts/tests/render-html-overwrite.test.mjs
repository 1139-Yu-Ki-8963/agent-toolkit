#!/usr/bin/env node
// 目的: render-html.js が、書く前に今ある HTML と書く中身を比べ、ファイルがないときは書き、同じ中身のときは書かず終了コード 3 と「変更なし: <パス>」を出し、違う中身のときは --yes がなければ終了コード 4 と「上書き: <パス>」を出して書かず、--yes があれば上書きすることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../render-html.js、../shared/まとめ.sql/テストケース.sql、スキルの samples か scripts/tests の見本の JSON
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わるときに消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
// 流し方: node --test scripts/tests/render-html-overwrite.test.mjs
// このファイルは、designing-black-box-test-cases と automating-e2e-test-execution と setting-up-test-case-provisional-values の scripts/tests に、同じ字で置く
import '../../../共通/scripts/tests/テストの準備.js';
import スキル from '../../../共通/scripts/スキル.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const here = path.dirname(fileURLToPath(import.meta.url));
const skill = path.join(here, '..', '..');
const { validate: validateRules, assignIdentities } = createRequire(import.meta.url)('./テストケースの確かめ.js');
// 見本を書き換えた JSON でも、識別の食い違いでなく、書き換えた中身だけを見るため、識別を作り直してから確かめる
const fresh = (o) => { const c = JSON.parse(JSON.stringify(o)); if (Array.isArray(c['テストケース'])) { const ids = assignIdentities(c['テストケース'], 'テストケース'); c['テストケース'].forEach((t, i) => { t['識別'] = ids[i]; }); } return c; };
const validate = (o) => { const c = JSON.parse(JSON.stringify(o)); if (Array.isArray(c['テストケース'])) { const ids = assignIdentities(c['テストケース'], 'テストケース'); c['テストケース'].forEach((t, i) => { t['識別'] = ids[i]; }); } return validateRules(c); };
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'render-overwrite-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const files = [path.join(skill, 'samples'), path.join(here, '見本の JSON'), path.join(here, 'black-box-samples')].filter((d) => fs.existsSync(d)).flatMap((d) => fs.readdirSync(d).filter((n) => n.endsWith('.json')).map((n) => path.join(d, n)));
const base = files.map((p) => { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) { return null; } })
  .find((d) => d && validate(d).length === 0);
const json = path.join(tmp, 'in.json');
fs.writeFileSync(json, JSON.stringify(fresh(base)));
const run = (out, ...extra) => spawnSync(process.execPath, [path.join(here, '..', '../../共通/scripts/shared/HTMLを作る.mjs'), path.join(here, '..', 'shared/テスト仕様書/画面.json'), json, out, ...extra], { encoding: 'utf8' });

test('ファイルがないときは、書いて終了コード 0 で「書いた:」を出す', () => {
  const out = path.join(tmp, 'a.html');
  const r = run(out);
  assert.equal(r.status, 0, r.stderr);
  assert.ok(r.stdout.startsWith('書いた: '), r.stdout);
  assert.ok(fs.existsSync(out));
  // 明るい表示と暗い表示の切り替えの JS(assets/skill-output-theme.js)が、</style> のあとの head の中に入る
  const js = fs.readFileSync(スキル.part(path.join(skill, 'assets', 'skill-output-theme.js')), 'utf8');
  assert.ok(fs.readFileSync(out, 'utf8').includes('</style>\n<script>\n' + js + '\n</script></head>'), '切り替えの JS が head の中にある');
});

test('同じ中身のファイルがあるときは、書き直さず、終了コード 3 で「変更なし:」を出す', () => {
  const out = path.join(tmp, 'b.html');
  assert.equal(run(out).status, 0);
  const old = new Date(2020, 0, 1);
  fs.utimesSync(out, old, old);
  const r = run(out);
  assert.equal(r.status, 3, r.stderr);
  assert.equal(r.stdout, `変更なし: ${out}\n`);
  assert.equal(fs.statSync(out).mtimeMs, old.getTime(), '更新日時が変わっている');
});

test('違う中身のファイルがあるときは、--yes がなければ書かず、終了コード 4 で「上書き:」を出す', () => {
  const out = path.join(tmp, 'c.html');
  fs.writeFileSync(out, '<p>手で書いた中身</p>');
  const r = run(out);
  assert.equal(r.status, 4, r.stderr);
  assert.equal(r.stdout, `上書き: ${out}\n`);
  assert.equal(fs.readFileSync(out, 'utf8'), '<p>手で書いた中身</p>');
});

test('違う中身のファイルがあるときは、--yes があれば上書きして終了コード 0 で「書いた:」を出す', () => {
  const out = path.join(tmp, 'd.html');
  fs.writeFileSync(out, '<p>手で書いた中身</p>');
  const r = run(out, '--yes');
  assert.equal(r.status, 0, r.stderr);
  assert.ok(r.stdout.startsWith('書いた: '), r.stdout);
  assert.notEqual(fs.readFileSync(out, 'utf8'), '<p>手で書いた中身</p>');
});
